import { describe, expect, it, vi } from 'vitest';
import { attach, canRoute, setEnabled, levelerStep } from '@/page/player/audio';

const videoWith = (src?: string, opts: { srcObject?: boolean; crossOrigin?: string } = {}) => {
  const v = document.createElement('video');
  if (src) v.setAttribute('src', src);
  if (opts.crossOrigin) v.setAttribute('crossorigin', opts.crossOrigin);
  if (opts.srcObject) Object.defineProperty(v, 'srcObject', { value: {} });
  return v;
};

describe('canRoute', () => {
  it('routes streams and VODs (Media Source)', () => {
    expect(canRoute(videoWith(undefined, { srcObject: true }))).toBe(true);
    expect(canRoute(videoWith('blob:https://www.twitch.tv/1234'))).toBe(true);
  });

  it("leaves clips alone: another site's media without CORS reaches Web Audio as silence", () => {
    expect(canRoute(videoWith('https://d1ndex63qxojbr.cloudfront.net/nauth/abc/landscape'))).toBe(false);
  });

  it('routes cross-site media loaded with CORS, and same-site media', () => {
    expect(canRoute(videoWith('https://cdn.example.com/a.mp4', { crossOrigin: 'anonymous' }))).toBe(true);
    expect(canRoute(videoWith(`${location.origin}/a.mp4`))).toBe(true);
  });

  it("waits while there's no source yet", () => {
    expect(canRoute(videoWith())).toBeNull();
  });
});

describe('attach', () => {
  it('never routes a clip, and picks the stream back up on the same <video>', () => {
    // No Web Audio in tests: count contexts instead. Routing starts by creating one.
    let contexts = 0;
    vi.stubGlobal('AudioContext', class {
      state = 'suspended';
      resume = () => Promise.resolve();
      constructor() {
        contexts++;
      }
    });
    setEnabled(true, null);
    attach(videoWith('https://d1ndex63qxojbr.cloudfront.net/nauth/abc/landscape'));
    expect(contexts).toBe(0);
    // A fresh <video> without a source waits for its first load instead of being routed blind.
    const v = videoWith();
    attach(v);
    expect(contexts).toBe(0);
    v.setAttribute('src', 'https://d1ndex63qxojbr.cloudfront.net/nauth/def/landscape');
    v.dispatchEvent(new Event('loadstart'));
    expect(contexts).toBe(0);
    // Twitch reuses the element for the next live stream: it's looked at again.
    v.removeAttribute('src');
    Object.defineProperty(v, 'srcObject', { value: {} });
    v.dispatchEvent(new Event('loadstart'));
    expect(contexts).toBe(1);
    setEnabled(false, null);
    vi.unstubAllGlobals();
  });
});

/** Mean-square power that the meter reads as `lufs` (inverse of levelerStep's formula). */
const power = (lufs: number) => 10 ** ((lufs + 0.691 - 3.01) / 10);

const base = { volume: 1, currentDb: 0, targetLufs: -16, maxBoostDb: 12, dt: 0.1 };

/** Runs the leveler for `seconds` at a steady input level. */
function settle(lufs: number, overrides: Partial<typeof base> = {}, seconds = 30) {
  let state = { ...base, ...overrides };
  let out = { loudness: 0, gainDb: state.currentDb };
  for (let t = 0; t < seconds; t += state.dt) {
    out = levelerStep({ ...state, meanSquare: power(lufs) });
    state = { ...state, currentDb: out.gainDb };
  }
  return out;
}

describe('levelerStep', () => {
  it('measures loudness', () => {
    const out = levelerStep({ ...base, meanSquare: power(-23) });
    expect(out.loudness).toBeCloseTo(-23, 5);
  });

  it('boosts quiet streams up to the target', () => {
    expect(settle(-24).gainDb).toBeCloseTo(8, 1);
  });

  it('turns loud streams down to the target', () => {
    expect(settle(-6).gainDb).toBeCloseTo(-10, 1);
  });

  it('never boosts more than maxBoostDb', () => {
    expect(settle(-45, { maxBoostDb: 6 }).gainDb).toBeCloseTo(6, 1);
  });

  it('keeps the player volume slider working', () => {
    // Volume at 50% (-6 dB) is applied before the leveler, so the meter sees -6 dB less.
    const half = settle(-24 - 6.02, { volume: 0.5 });
    expect(half.loudness).toBeCloseTo(-24, 1); // stream loudness, volume removed
    expect(half.gainDb).toBeCloseTo(8, 1); // same correction as at full volume
  });

  it('holds its gain through silence', () => {
    const out = levelerStep({ ...base, currentDb: 5, meanSquare: power(-70) });
    expect(out.gainDb).toBe(5);
  });

  it('reacts faster to loud than to quiet', () => {
    const down = levelerStep({ ...base, meanSquare: power(-6) }).gainDb; // wants -10
    const up = levelerStep({ ...base, meanSquare: power(-26) }).gainDb; // wants +10
    expect(Math.abs(down)).toBeGreaterThan(Math.abs(up));
  });
});

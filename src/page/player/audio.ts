// Audio leveler: an improved take on FFZ's compressor.
//
//   video ─┬─ dry ─────────────────────────────────────────────────┬─▶ speakers
//          └─ [EQ] → compressor(s) → leveler gain → output gain → limiter → wet ─┘
//                                 └─ K-weighting → meter (measures loudness)
//
// FFZ uses one browser compressor with aggressive defaults. Here the
// compressor is gentle and a slow leveler (AGC) brings every stream to the
// same loudness, measured roughly the way broadcast loudness (LUFS) is.
// A limiter at the end stops boosts from clipping. Only built-in Web Audio
// nodes are used, so it runs natively in Chrome, Firefox and Safari.
//
// Once a <video> is routed into Web Audio it can't be un-routed, so turning
// the leveler off crossfades to the untouched "dry" path instead.

import type { AudioPreset, Settings } from '@/shared/settings';

type AudioSettings = Settings['audio'];

interface Graph {
  video: HTMLVideoElement;
  source: MediaElementAudioSourceNode;
  dry: GainNode;
  wet: GainNode;
  input: GainNode;
  agc: GainNode;
  output: GainNode;
  limiter: DynamicsCompressorNode;
  meterIn: GainNode;
  analyser: AnalyserNode;
  chain: AudioNode[];
  compressors: DynamicsCompressorNode[];
  blocks: number[];
  agcDb: number;
  loudness: number;
}

export interface Meter {
  active: boolean;
  /** Short-term loudness of the stream before the leveler, in LUFS (approx). */
  loudness: number | null;
  /** What the leveler is currently applying, dB. */
  levelerDb: number;
  /** Gain reduction from compression + limiting, dB (positive). */
  reductionDb: number;
}

const graphs = new WeakMap<HTMLVideoElement, Graph>();
/** Videos we couldn't route yet, waiting for their next load to decide. */
const waiting = new WeakSet<HTMLVideoElement>();
let ctx: AudioContext | null = null;
let current: Graph | null = null;
/** The video the player last asked us to attach (it may not be routed). */
let wanted: HTMLVideoElement | null = null;
let enabled = false;
let opts: AudioSettings | null = null;
let timer: ReturnType<typeof setInterval> | undefined;

const dbToGain = (db: number) => Math.pow(10, db / 20);

function context(): AudioContext {
  ctx ??= new AudioContext({ latencyHint: 'playback' });
  return ctx;
}

/** Browsers start audio only after a click/keypress; wait for one if needed. */
function whenRunning(fn: () => void) {
  const c = context();
  if (c.state === 'running') return fn();
  void c.resume().then(() => {
    if (c.state === 'running') fn();
  });
  const onGesture = () => {
    void c.resume().then(() => {
      if (c.state !== 'running') return;
      window.removeEventListener('pointerdown', onGesture, true);
      window.removeEventListener('keydown', onGesture, true);
      fn();
    });
  };
  window.addEventListener('pointerdown', onGesture, true);
  window.addEventListener('keydown', onGesture, true);
}

export const hasGraph = (video: HTMLVideoElement) => graphs.has(video);
export const isEnabled = () => enabled;

/**
 * Whether Web Audio can hear `video`; null while it has no source yet.
 *
 * Media from another site without CORS reaches Web Audio as silence, and a
 * routed element can never play straight to the speakers again. Live streams
 * and VODs come through Media Source (`srcObject` or a blob: URL), which is
 * fine. Clips are a plain MP4 from Twitch's CDN: routing one would mute it.
 */
export function canRoute(video: HTMLVideoElement): boolean | null {
  if (video.srcObject) return true;
  const src = video.currentSrc || video.getAttribute('src') || '';
  if (!src) return null;
  if (src.startsWith('blob:') || src.startsWith('data:')) return true;
  // A CORS-mode element that loaded at all passed the CORS check.
  if (video.crossOrigin !== null) return true;
  try {
    return new URL(src, location.href).origin === location.origin;
  } catch {
    return false;
  }
}

/** Makes `video` the active element. Only routes it if the leveler is on (or was before). */
export function attach(video: HTMLVideoElement) {
  wanted = video;
  if (current?.video === video) return;
  const g = graphs.get(video);
  if (g) {
    current = g;
    applyEnabled();
    return;
  }
  if (!enabled) return;
  const ok = canRoute(video);
  if (ok !== true) {
    // No source yet (the player swaps in a fresh <video> before loading), or
    // a clip, whose audio we leave alone. Twitch reuses the element for the
    // next stream, so look again on its next load.
    if (ok === false) current = null;
    retryOnLoad(video);
    return;
  }
  whenRunning(() => {
    if (!video.isConnected || graphs.has(video) || wanted !== video || canRoute(video) !== true) return;
    current = build(video);
    applyEnabled();
  });
}

function retryOnLoad(video: HTMLVideoElement) {
  if (waiting.has(video)) return;
  waiting.add(video);
  video.addEventListener(
    'loadstart',
    () => {
      waiting.delete(video);
      if (wanted === video) attach(video);
    },
    { once: true },
  );
}

export function setEnabled(on: boolean, video: HTMLVideoElement | null) {
  enabled = on;
  if (on && video && !graphs.has(video)) attach(video);
  applyEnabled();
}

export function configure(s: AudioSettings) {
  const prev = opts;
  opts = s;
  if (!current) return;
  if (!prev || chainKey(prev) !== chainKey(s)) rebuildChain(current);
  current.output.gain.setTargetAtTime(dbToGain(s.outputGainDb), context().currentTime, 0.05);
}

export function getMeter(): Meter {
  const g = current;
  if (!g || !enabled) return { active: false, loudness: null, levelerDb: 0, reductionDb: 0 };
  const comp = Math.max(0, ...g.compressors.map((c) => -c.reduction));
  return {
    active: true,
    loudness: Number.isFinite(g.loudness) ? g.loudness : null,
    levelerDb: g.agcDb,
    reductionDb: comp + Math.max(0, -g.limiter.reduction),
  };
}

// ------------------------------------------------------------ graph

function build(video: HTMLVideoElement): Graph {
  const c = context();
  const source = c.createMediaElementSource(video);
  const dry = new GainNode(c, { gain: 1 });
  const wet = new GainNode(c, { gain: 0 });
  const input = new GainNode(c);
  const agc = new GainNode(c);
  const output = new GainNode(c, { gain: dbToGain(opts?.outputGainDb ?? 0) });
  const limiter = new DynamicsCompressorNode(c, {
    threshold: -2,
    knee: 0,
    ratio: 20,
    attack: 0.001,
    release: 0.08,
  });

  // K-weighting (ITU-R BS.1770): high-pass + high-shelf, then measure.
  const meterIn = new GainNode(c);
  const hp = new BiquadFilterNode(c, { type: 'highpass', frequency: 38, Q: 0.5 });
  const shelf = new BiquadFilterNode(c, { type: 'highshelf', frequency: 1681, gain: 4 });
  const analyser = new AnalyserNode(c, { fftSize: 4096 });
  const sink = new GainNode(c, { gain: 0 }); // keeps the analyser pulled in every browser

  source.connect(dry).connect(c.destination);
  source.connect(input);
  agc.connect(output).connect(limiter).connect(wet).connect(c.destination);
  meterIn.connect(hp).connect(shelf).connect(analyser).connect(sink).connect(c.destination);

  const g: Graph = {
    video, source, dry, wet, input, agc, output, limiter, meterIn, analyser,
    chain: [], compressors: [], blocks: [], agcDb: 0, loudness: -Infinity,
  };
  graphs.set(video, g);
  rebuildChain(g);
  timer ??= setInterval(level, 100);
  return g;
}

function applyEnabled() {
  const g = current;
  if (!g) return;
  const t = context().currentTime;
  g.wet.gain.setTargetAtTime(enabled ? 1 : 0, t, 0.03);
  g.dry.gain.setTargetAtTime(enabled ? 0 : 1, t, 0.03);
}

// ------------------------------------------------------------ presets

interface CompParams {
  threshold: number;
  knee: number;
  ratio: number;
  attack: number;
  release: number;
}

interface Chain {
  voiceEq: boolean;
  /** One set of params = single band; three = low/mid/high bands. */
  bands: CompParams[];
}

function presetChain(preset: AudioPreset, s: AudioSettings): Chain {
  switch (preset) {
    case 'voice':
      return { voiceEq: true, bands: [{ threshold: -28, knee: 10, ratio: 5, attack: 0.003, release: 0.2 }] };
    case 'night':
      return { voiceEq: false, bands: [{ threshold: -40, knee: 18, ratio: 12, attack: 0.002, release: 0.15 }] };
    case 'music':
      return {
        voiceEq: false,
        bands: [
          { threshold: -26, knee: 10, ratio: 3, attack: 0.01, release: 0.3 },
          { threshold: -24, knee: 10, ratio: 2.5, attack: 0.005, release: 0.25 },
          { threshold: -26, knee: 10, ratio: 2, attack: 0.003, release: 0.15 },
        ],
      };
    case 'custom': {
      const p = s.custom;
      const band = { threshold: p.threshold, knee: p.knee, ratio: p.ratio, attack: p.attack, release: p.release };
      return { voiceEq: p.voiceEq, bands: p.multiband ? [band, band, band] : [band] };
    }
    case 'balanced':
    default:
      return { voiceEq: false, bands: [{ threshold: -24, knee: 12, ratio: 4, attack: 0.005, release: 0.25 }] };
  }
}

const chainKey = (s: AudioSettings) => JSON.stringify(presetChain(s.preset, s));

function rebuildChain(g: Graph) {
  const c = context();
  g.input.disconnect();
  g.chain.forEach((n) => n.disconnect());
  g.chain = [];
  g.compressors = [];

  const chain = presetChain(opts?.preset ?? 'balanced', opts ?? ({} as AudioSettings));
  const keep = <T extends AudioNode>(n: T) => (g.chain.push(n), n);

  let head: AudioNode = g.input;
  if (chain.voiceEq) {
    // Cut rumble and boxiness, lift speech presence.
    const nodes = [
      keep(new BiquadFilterNode(c, { type: 'highpass', frequency: 80, Q: 0.707 })),
      keep(new BiquadFilterNode(c, { type: 'peaking', frequency: 250, Q: 1, gain: -2 })),
      keep(new BiquadFilterNode(c, { type: 'peaking', frequency: 3000, Q: 0.8, gain: 3 })),
    ];
    for (const n of nodes) head = head.connect(n);
  }

  const comp = (p: CompParams) => {
    const n = keep(new DynamicsCompressorNode(c, p));
    g.compressors.push(n);
    return n;
  };
  const sum = keep(new GainNode(c));

  const [b0, b1, b2] = chain.bands;
  if (!b1 || !b2) {
    head.connect(comp(b0!)).connect(sum);
  } else {
    // 3 bands split with Linkwitz-Riley (2x Butterworth) crossovers at 200 Hz / 3 kHz.
    const lr = (type: BiquadFilterType, frequency: number) => {
      const a = keep(new BiquadFilterNode(c, { type, frequency, Q: Math.SQRT1_2 }));
      const b = keep(new BiquadFilterNode(c, { type, frequency, Q: Math.SQRT1_2 }));
      a.connect(b);
      return [a, b] as const;
    };
    const [lowIn, lowOut] = lr('lowpass', 200);
    const [midHpIn, midHpOut] = lr('highpass', 200);
    const [midLpIn, midLpOut] = lr('lowpass', 3000);
    const [highIn, highOut] = lr('highpass', 3000);
    midHpOut.connect(midLpIn);
    head.connect(lowIn);
    head.connect(midHpIn);
    head.connect(highIn);
    lowOut.connect(comp(b0!)).connect(sum);
    midLpOut.connect(comp(b1)).connect(sum);
    highOut.connect(comp(b2)).connect(sum);
  }
  sum.connect(g.agc);
  sum.connect(g.meterIn);
}

// ------------------------------------------------------------ leveler (AGC)

const buffer = new Float32Array(4096);
const SILENCE = -55; // don't boost silence/noise between sentences
const MAX_CUT = 20;

function level() {
  const g = current;
  if (!g || !enabled || !opts) return;
  const video = g.video;
  if (video.paused || video.muted || video.volume < 0.01) return;

  g.analyser.getFloatTimeDomainData(buffer);
  let sumSq = 0;
  for (const x of buffer) sumSq += x * x;
  g.blocks.push(sumSq / buffer.length);
  if (g.blocks.length > 30) g.blocks.shift(); // ~3 s window

  const mean = g.blocks.reduce((a, b) => a + b, 0) / g.blocks.length;
  const step = levelerStep({
    meanSquare: mean,
    volume: video.volume,
    currentDb: g.agcDb,
    targetLufs: opts.targetLufs,
    maxBoostDb: opts.maxBoostDb,
    dt: 0.1,
  });
  g.loudness = step.loudness;
  g.agcDb = step.gainDb;
  g.agc.gain.setTargetAtTime(dbToGain(g.agcDb), context().currentTime, 0.05);
}

/**
 * One tick of the leveler. Pure, for unit tests.
 *
 * `meanSquare` is the K-weighted signal power measured after the player's
 * volume was applied. The volume is taken back out, so the leveler targets
 * the stream's own loudness and the player's slider still works on top:
 * output loudness = target + volume (dB).
 */
export function levelerStep(p: {
  meanSquare: number;
  volume: number;
  currentDb: number;
  targetLufs: number;
  maxBoostDb: number;
  dt: number;
}): { loudness: number; gainDb: number } {
  // +3 dB: the analyser averages L/R to mono; LUFS sums channel power.
  const measured = -0.691 + 10 * Math.log10(p.meanSquare || 1e-12) + 3.01;
  const loudness = measured - 20 * Math.log10(Math.max(p.volume, 1e-4));
  // Hold the current gain through silence so pauses aren't boosted into noise.
  if (measured < SILENCE) return { loudness, gainDb: p.currentDb };

  const target = Math.max(-31, Math.min(-8, p.targetLufs));
  const want = Math.max(-MAX_CUT, Math.min(p.maxBoostDb, target - loudness));
  // Turn down quickly, bring up slowly: avoids pumping on short pauses.
  const tc = want < p.currentDb ? 0.4 : 2.5;
  const gainDb = p.currentDb + (want - p.currentDb) * (1 - Math.exp(-p.dt / tc));
  return { loudness, gainDb };
}

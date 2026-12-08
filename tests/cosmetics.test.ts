import { afterEach, describe, expect, it, vi } from 'vitest';
import { handleEvent, paintCss, paintFor, personalEmotesFor, rgba } from '@/page/emotes/cosmetics';
import { applyEmoteSetChanges } from '@/page/emotes/seventv-events';
import { convert7tv, type Emote } from '@/page/emotes/providers';
import { renderText } from '@/page/chat/render';
import { rankCandidates } from '@/page/chat/tab-complete';
import { sidesFor, visibleWindow } from '@/page/ui/tab-carousel';

// 0xRRGGBBAA, as 7TV sends them (signed int32 when the top bit is set).
const RED = 0xff0000ff | 0; // negative as int32
const BLUE_HALF = 0x0000ff80;

const emote = (id: string, name: string) => ({
  id,
  name,
  data: { host: { url: `//cdn.7tv.app/emote/${id}`, files: [{ name: '1x.webp' }] } },
});

/** Event shapes copied from live EventAPI traffic. */
const twitchUser = (id: string) => ({ id: 'stv-' + id, connections: [{ platform: 'TWITCH', id }] });

describe('rgba', () => {
  it('unpacks RGBA ints, including negative int32 values', () => {
    expect(RED).toBeLessThan(0);
    expect(rgba(RED)).toBe('rgba(255, 0, 0, 1.000)');
    expect(rgba(BLUE_HALF)).toBe('rgba(0, 0, 255, 0.502)');
  });
});

describe('paintCss', () => {
  it('builds a linear gradient with stops, repeat and drop shadows', () => {
    const css = paintCss('P1', {
      function: 'LINEAR_GRADIENT',
      angle: 90,
      repeat: true,
      stops: [
        { at: 0, color: RED },
        { at: 0.5, color: BLUE_HALF },
      ],
      shadows: [{ x_offset: 0, y_offset: 1, radius: 2, color: RED }],
    });
    expect(css).toContain('.glint-paint[data-glint-paint="P1"]');
    expect(css).toContain(
      'background-image: repeating-linear-gradient(90deg, rgba(255, 0, 0, 1.000) 0%, rgba(0, 0, 255, 0.502) 50%)',
    );
    expect(css).toContain('filter: drop-shadow(0px 1px 2px rgba(255, 0, 0, 1.000))');
  });

  it('builds radial gradients and image paints', () => {
    expect(paintCss('P2', { function: 'RADIAL_GRADIENT', shape: 'ellipse', stops: [{ at: 1, color: RED }] })).toContain(
      'radial-gradient(ellipse, rgba(255, 0, 0, 1.000) 100%)',
    );
    expect(paintCss('P3', { function: 'URL', image_url: 'https://cdn.7tv.app/paint/P3/layer.webp' })).toContain(
      'url("https://cdn.7tv.app/paint/P3/layer.webp")',
    );
  });

  it('layers the newer multi-gradient format', () => {
    const css = paintCss('P4', {
      gradients: [
        { function: 'LINEAR_GRADIENT', angle: 45, stops: [{ at: 0, color: RED }], at: [0.5, 0], size: [2, 1] },
        { function: 'URL', image_url: 'https://cdn.7tv.app/x.webp', canvas_repeat: 'repeat-x' },
      ],
    });
    expect(css).toMatch(/background-image: linear-gradient\(45deg[^;]+\), url\("https:\/\/cdn\.7tv\.app\/x\.webp"\)/);
    expect(css).toContain('background-position: 50% 0%, 0% 0%');
    expect(css).toContain('background-size: 200% 100%, 100% 100%');
    expect(css).toContain('background-repeat: no-repeat, repeat-x');
  });

  it('refuses anything that could break out of the CSS rule', () => {
    expect(paintCss('bad"]{}', { function: 'LINEAR_GRADIENT', stops: [{ at: 0, color: RED }] })).toBe('');
    expect(paintCss('P5', { function: 'URL', image_url: 'https://x.com/a.png");}body{display:none' })).toBe('');
    expect(paintCss('P6', { function: 'URL', image_url: 'javascript:alert(1)' })).toBe('');
    expect(paintCss('P7', { function: 'LINEAR_GRADIENT', stops: [] })).toBe('');
  });
});

describe('cosmetic events', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('assigns a paint once both the paint and the entitlement have arrived', () => {
    handleEvent('entitlement.create', { object: { kind: 'PAINT', ref_id: 'PA', user: twitchUser('100') } });
    expect(paintFor('100')).toBeNull(); // style not known yet
    handleEvent('cosmetic.create', {
      object: { id: 'PA', kind: 'PAINT', data: { function: 'LINEAR_GRADIENT', stops: [{ at: 0, color: RED }] } },
    });
    expect(paintFor('100')).toBe('PA');
    expect(document.getElementById('glint-paints')?.textContent).toContain('data-glint-paint="PA"');

    handleEvent('entitlement.delete', { object: { kind: 'PAINT', ref_id: 'PA', user: twitchUser('100') } });
    expect(paintFor('100')).toBeNull();
  });

  it('loads personal emote sets and applies live set updates', async () => {
    const fetchMock = vi.fn(async (_url: string) => new Response(JSON.stringify({ emotes: [emote('e1', 'myEmote')] })));
    vi.stubGlobal('fetch', fetchMock);

    handleEvent('entitlement.create', { object: { kind: 'EMOTE_SET', ref_id: 'SET1', user: twitchUser('200') } });
    await vi.waitFor(() => expect(personalEmotesFor('200').has('myEmote')).toBe(true));
    expect(String(fetchMock.mock.calls[0]![0])).toBe('https://7tv.io/v3/emote-sets/SET1');
    expect(personalEmotesFor('200').get('myEmote')!.scope).toBe('personal');
    expect(personalEmotesFor('999').size).toBe(0);

    handleEvent('emote_set.update', { id: 'SET1', pushed: [{ key: 'emotes', value: emote('e2', 'newOne') }] });
    expect([...personalEmotesFor('200').keys()]).toEqual(['myEmote', 'newOne']);
  });
});

describe('applyEmoteSetChanges', () => {
  const conv = (raw: unknown) => convert7tv(raw, 'channel');
  const start = [conv(emote('a', 'A'))!, conv(emote('b', 'B'))!];

  it('handles pushed, pulled and renamed emotes and ignores other keys', () => {
    const out = applyEmoteSetChanges(
      start,
      {
        pulled: [{ key: 'emotes', old_value: { id: 'a' } }],
        pushed: [{ key: 'emotes', value: emote('c', 'C') }, { key: 'name', value: 'x' }],
        updated: [{ key: 'emotes', old_value: { id: 'b' }, value: emote('b', 'Bee') }],
      },
      conv,
    );
    expect(out.map((e) => e.code)).toEqual(['Bee', 'C']);
    expect(start.map((e) => e.code)).toEqual(['A', 'B']); // input untouched
  });
});

describe('personal emotes in chat and completion', () => {
  it("renders the sender's personal emotes", () => {
    const mine = new Map<string, Emote>([['myEmote', convert7tv(emote('e1', 'myEmote'), 'personal')!]]);
    const nodes = renderText('look myEmote', mine)!;
    expect(nodes).toHaveLength(2);
    expect((nodes[1] as HTMLElement).dataset.glintScope).toBe('personal');
    expect(renderText('look myEmote')).toBeNull(); // someone else's message
  });

  it('ranks personal emotes ahead of channel and global ones', () => {
    const list = rankCandidates(
      'ok',
      [
        { code: 'okGlobal', scope: 'global' },
        { code: 'okChan', scope: 'channel' },
        { code: 'okMine', scope: 'personal' },
      ],
      [],
      { emotesFirst: true, includeUsers: true },
    );
    expect(list).toEqual(['okMine', 'okChan', 'okGlobal']);
  });
});

describe('carousel window', () => {
  it('shows everything when the list is short', () => {
    expect(visibleWindow(4, 2, 3)).toEqual([0, 1, 2, 3]);
  });
  it('centres on the current item and wraps around like Tab does', () => {
    expect(visibleWindow(20, 5, 3)).toEqual([2, 3, 4, 5, 6, 7, 8]);
    expect(visibleWindow(20, 0, 3)).toEqual([17, 18, 19, 0, 1, 2, 3]);
    expect(visibleWindow(20, 19, 2)).toEqual([17, 18, 19, 0, 1]);
  });
  it('shows fewer neighbours in a narrow chat so labels stay readable', () => {
    expect(sidesFor(280)).toBe(1); // 3 items
    expect(sidesFor(550)).toBe(2); // 5 items (the width in the screenshot)
    expect(sidesFor(900)).toBe(3); // 7 items
  });
});

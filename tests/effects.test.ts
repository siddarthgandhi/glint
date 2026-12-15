import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ffzEffects, setEffects } from '@/page/emotes/effects';
import { convertFfz, parseFfzGlobal, type Emote } from '@/page/emotes/providers';
import { loadGlobals } from '@/page/emotes/store';
import { renderFragment, renderParts } from '@/page/chat/render';

// Trimmed from FFZ's /v1/set/global (flags as FFZ reports them).
const ffz = (id: number, name: string, extra: Record<string, unknown> = {}) => ({
  id,
  name,
  width: 32,
  height: 32,
  modifier: false,
  urls: { '1': `https://cdn.frankerfacez.com/emote/${id}/1`, '2': `https://x/${id}/2`, '4': `https://x/${id}/4` },
  ...extra,
});
const FFZ_GLOBAL = {
  default_sets: [3, 1539687],
  sets: {
    '3': { emoticons: [ffz(9, 'ZrehplaR', { width: 64 })] },
    '1539687': {
      emoticons: [
        ffz(1, 'ffzW', { modifier: true, modifier_flags: 9 }),
        ffz(2, 'ffzX', { modifier: true, modifier_flags: 3 }),
        ffz(3, 'ffzCursed', { modifier: true, modifier_flags: 16385 }),
      ],
    },
    '1532818': { emoticons: [ffz(4, 'ffzHyper', { modifier: true, modifier_flags: 12289 })] },
  },
  users: { '1532818': ['SubWoofer', 'other'] },
};

describe('FFZ effect flags', () => {
  it('reads the effects out of modifier_flags', () => {
    expect(ffzEffects(9)).toEqual(['wide']);
    expect(ffzEffects(3)).toEqual(['flipX']);
    expect(ffzEffects(16385)).toEqual(['cursed']);
    expect(ffzEffects(12289)).toEqual(['red', 'shake']);
    expect(ffzEffects(0)).toEqual([]);
  });

  it('makes flagged modifiers effects, and plain modifiers overlays', () => {
    const w = convertFfz(ffz(1, 'ffzW', { modifier: true, modifier_flags: 9 }), 'global');
    expect(w).toMatchObject({ zeroWidth: false, modifier: { effects: ['wide'], hidden: true } });
    const overlay = convertFfz(ffz(5, 'ffzSnow', { modifier: true, modifier_flags: 0 }), 'global');
    expect(overlay.zeroWidth).toBe(true);
    expect(overlay.modifier).toBeUndefined();
    const plain = convertFfz(ffz(9, 'ZrehplaR'), 'global');
    expect(plain.zeroWidth).toBe(false);
    expect(plain.modifier).toBeUndefined();
  });

  it('keeps supporter-only sets apart, by lowercased login', () => {
    const { emotes, byUser } = parseFfzGlobal(FFZ_GLOBAL);
    expect(emotes.map((e) => e.code)).toEqual(['ZrehplaR', 'ffzW', 'ffzX', 'ffzCursed']);
    expect(byUser.get('subwoofer')?.map((e) => e.code)).toEqual(['ffzHyper']);
    expect(byUser.has('SubWoofer')).toBe(false);
    expect(parseFfzGlobal(null)).toEqual({ emotes: [], byUser: new Map() });
  });
});

describe('rendering effects', () => {
  beforeEach(async () => {
    vi.stubGlobal('fetch', async (url: string) => {
      const body = url.includes('7tv.io')
        ? { emotes: [] }
        : url.includes('betterttv')
          ? [
              { id: 'b1', code: 'KEKW', imageType: 'png', animated: false },
              // BTTV lists its prefixes as global emotes, flagged `modifier` (real API shape).
              { id: 'bw', code: 'w!', imageType: 'png', animated: false, modifier: true },
              { id: 'bh', code: 'h!', imageType: 'png', animated: false, modifier: true },
            ]
          : FFZ_GLOBAL;
      return new Response(JSON.stringify(body));
    });
    await loadGlobals();
  });
  afterEach(() => vi.unstubAllGlobals());

  const render = (text: string, personal?: Map<string, Emote>, around = {}) => {
    const r = renderFragment(text, personal, around);
    const div = document.createElement('div');
    div.append(...(r.nodes ?? [document.createTextNode(text)]));
    return { ...r, div };
  };
  const fx = (el: Element | null) => [...(el?.classList ?? [])].filter((c) => c.startsWith('glint-fx--')).sort();

  it('BTTV prefixes change the emote after them and are hidden', () => {
    const { div } = render('look w! h! KEKW nice');
    expect(div.textContent).toBe('look  nice');
    expect(fx(div.querySelector('.glint-emote'))).toEqual(['glint-fx--flipX', 'glint-fx--wide']);
  });

  it("never draws BTTV's prefix emotes, even with effects off", () => {
    const { div } = render('w! nothing after');
    expect(div.querySelector('.glint-emote')).toBeNull();
    expect(div.textContent).toBe('w! nothing after');
  });

  it('leaves a prefix alone when no emote follows', () => {
    const { div, nodes } = render('w! hello');
    expect(nodes).toBeNull();
    expect(div.textContent).toBe('w! hello');
    expect(render('w! hello KEKW').div.textContent).toBe('w! hello ');
    expect(fx(render('w! hello KEKW').div.querySelector('.glint-emote'))).toEqual([]);
  });

  it("keeps a channel's emote that happens to be named like a prefix", () => {
    const wEmote: Emote = { ...parseFfzGlobal(FFZ_GLOBAL).emotes[0]!, id: 'w', code: 'w!' };
    const { div } = render('w! KEKW', new Map([['w!', wEmote]]));
    const codes = [...div.querySelectorAll<HTMLElement>('.glint-emote')].map((e) => e.dataset.glintEmote);
    expect(codes).toEqual(['w!', 'KEKW']);
    expect(fx(div.querySelectorAll('.glint-emote')[1]!)).toEqual([]);
  });

  it('z! joins the emote to the one before it', () => {
    const { div } = render('KEKW z! KEKW');
    expect(div.childNodes).toHaveLength(2); // two emotes, no space between
  });

  it('FFZ modifiers change the emote before them and are not drawn', () => {
    const { div } = render('KEKW ffzW ffzX ok');
    expect(div.querySelectorAll('img')).toHaveLength(1);
    expect(fx(div.querySelector('.glint-emote'))).toEqual(['glint-fx--flipX', 'glint-fx--wide']);
    expect(div.textContent).toBe(' ok');
  });

  it('draws a modifier with nothing before it as an ordinary emote', () => {
    const { div } = render('ffzW');
    expect(div.querySelector('.glint-emote')?.getAttribute('data-glint-emote')).toBe('ffzW');
    expect(fx(div.querySelector('.glint-emote'))).toEqual([]);
  });

  it("supporter effects only work in that supporter's messages", () => {
    const others = render('KEKW ffzHyper').div; // not an emote for anyone else: stays text
    expect(others.textContent).toBe(' ffzHyper');
    expect(fx(others.querySelector('.glint-emote'))).toEqual([]);
    const hyper = parseFfzGlobal(FFZ_GLOBAL).byUser.get('subwoofer')![0]!;
    const { div } = render('KEKW ffzHyper', new Map([['ffzHyper', hyper]]));
    expect(div.querySelectorAll('img')).toHaveLength(1);
    expect(fx(div.querySelector('.glint-emote'))).toEqual(['glint-fx--red', 'glint-fx--shake']);
  });

  it('reports effects aimed at the Twitch emotes on either side', () => {
    const before = render(' ffzW ffzX hi', undefined, { prevIsEmote: true });
    expect(before.lead).toEqual(['wide', 'flipX']);
    expect(before.div.textContent).toBe(' hi');
    const after = render('hey v! ', undefined, { nextIsEmote: true });
    expect(after.trail).toEqual(['flipY']);
    expect(after.div.textContent).toBe('hey ');
    // Without a Twitch emote next to it, a prefix stays as text.
    expect(render('hey v! ').nodes).toBeNull();
  });

  it('puts effects on Twitch emotes in rebuilt deleted messages', () => {
    const emote = { type: 6, content: { alt: 'LUL', images: { dark: { '1x': 'https://x/lul' } } } };
    const div = document.createElement('div');
    div.append(renderParts([{ type: 0, content: 'h! ' }, emote, { type: 0, content: ' ffzW' }]));
    const lul = div.querySelector('[data-glint-provider="twitch"]');
    expect(fx(lul)).toEqual(['glint-fx--flipX', 'glint-fx--wide']);
    expect(div.textContent).toBe(''); // the prefix and the modifier aren't shown
  });

  it('setEffects replaces what was there', () => {
    const el = document.createElement('span');
    setEffects(el, ['wide']);
    setEffects(el, ['flipY']);
    expect(el.className).toBe('glint-fx glint-fx--flipY');
    setEffects(el, []);
    expect(el.className).toBe('');
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';
import { convert7tv, convertBttv, convertFfz, type Emote, type Provider } from '@/page/emotes/providers';
import { loadGlobals, resolveEmotes, type Lists } from '@/page/emotes/store';
import { renderParts, renderText } from '@/page/chat/render';

// Trimmed real API responses (shapes checked against the live APIs).
const SEVENTV_EMOTE = {
  id: 'stv1',
  name: 'SteerR',
  flags: 1,
  data: {
    flags: 256,
    animated: true,
    host: {
      url: '//cdn.7tv.app/emote/stv1',
      files: [{ name: '1x.webp', width: 32, height: 32 }, { name: '1x.avif' }],
    },
  },
};
const BTTV_EMOTE = { id: 'b1', code: 'PepePls', imageType: 'gif', animated: true };
const FFZ_EMOTE = {
  id: 9,
  name: 'ZrehplaR',
  width: 33,
  height: 30,
  modifier: false,
  urls: { '1': 'https://cdn.frankerfacez.com/emote/9/1', '2': 'https://cdn.frankerfacez.com/emote/9/2', '4': 'https://cdn.frankerfacez.com/emote/9/4' },
};

describe('provider converters', () => {
  it('converts 7TV emotes (incl. zero-width flag and https urls)', () => {
    const e = convert7tv(SEVENTV_EMOTE, 'global')!;
    expect(e).toMatchObject({ code: 'SteerR', provider: '7tv', zeroWidth: true, animated: true, width: 32 });
    expect(e.urls[0]).toBe('https://cdn.7tv.app/emote/stv1/1x.webp');
    expect(convert7tv({ id: 'x' }, 'global')).toBeNull();
  });

  it('converts BTTV emotes', () => {
    const e = convertBttv(BTTV_EMOTE, 'channel');
    expect(e).toMatchObject({ code: 'PepePls', provider: 'bttv', scope: 'channel', zeroWidth: false });
    expect(e.urls[2]).toBe('https://cdn.betterttv.net/emote/b1/3x.webp');
    expect(convertBttv({ id: 'z', code: 'IceCold' }, 'global').zeroWidth).toBe(true);
  });

  it('converts FFZ emotes, using animated webp when available', () => {
    expect(convertFfz(FFZ_EMOTE, 'global').urls[1]).toBe('https://cdn.frankerfacez.com/emote/9/2');
    const animated = convertFfz({ ...FFZ_EMOTE, animated: { '1': 'https://a/1', '2': 'https://a/2', '4': 'https://a/4' } }, 'global');
    expect(animated.animated).toBe(true);
    expect(animated.urls[0]).toBe('https://a/1.webp');
  });
});

describe('resolveEmotes', () => {
  const mk = (code: string, provider: Provider, scope: 'global' | 'channel'): Emote => ({
    id: `${provider}-${code}`, code, provider, scope, animated: false, zeroWidth: false, urls: ['', '', ''],
  });
  const lists = (...emotes: Emote[]): Lists => ({
    '7tv': emotes.filter((e) => e.provider === '7tv'),
    bttv: emotes.filter((e) => e.provider === 'bttv'),
    ffz: emotes.filter((e) => e.provider === 'ffz'),
  });

  it('prefers channel emotes, then 7TV > BTTV > FFZ', () => {
    const globals = lists(mk('A', '7tv', 'global'), mk('B', 'ffz', 'global'), mk('B', 'bttv', 'global'));
    const channel = lists(mk('A', 'ffz', 'channel'));
    const map = resolveEmotes(globals, channel, () => true);
    expect(map.get('A')?.provider).toBe('ffz'); // channel beats global
    expect(map.get('B')?.provider).toBe('bttv'); // BTTV beats FFZ
  });

  it('skips disabled providers', () => {
    const map = resolveEmotes(lists(mk('A', '7tv', 'global')), lists(), (p) => p !== '7tv');
    expect(map.has('A')).toBe(false);
  });
});

describe('chat rendering', () => {
  afterEach(() => vi.unstubAllGlobals());

  async function loadFixtures() {
    vi.stubGlobal('fetch', async (url: string) => {
      const body = url.includes('7tv.io')
        ? { emotes: [SEVENTV_EMOTE, { ...SEVENTV_EMOTE, id: 'stv2', name: 'catJAM', flags: 0, data: { ...SEVENTV_EMOTE.data, flags: 0 } }] }
        : url.includes('betterttv')
          ? [BTTV_EMOTE]
          : { default_sets: [3], sets: { '3': { emoticons: [FFZ_EMOTE] } } };
      return new Response(JSON.stringify(body));
    });
    await loadGlobals();
  }

  it('replaces emote codes and keeps the text around them', async () => {
    await loadFixtures();
    const nodes = renderText('hi PepePls  there ZrehplaR')!;
    const div = document.createElement('div');
    div.append(...nodes);
    expect(div.textContent).toBe('hi   there ');
    const codes = [...div.querySelectorAll<HTMLElement>('.glint-emote')].map((e) => e.dataset.glintEmote);
    expect(codes).toEqual(['PepePls', 'ZrehplaR']);
  });

  it('returns null when there are no emotes (leave Twitch text alone)', async () => {
    await loadFixtures();
    expect(renderText('just words here')).toBeNull();
    expect(renderText('pepepls is case sensitive')).toBeNull();
  });

  it('stacks zero-width emotes on the previous emote', async () => {
    await loadFixtures();
    const div = document.createElement('div');
    div.append(...renderText('catJAM SteerR wow')!);
    const emotes = div.querySelectorAll('.glint-emote');
    expect(emotes).toHaveLength(1);
    expect(emotes[0]!.querySelectorAll('img')).toHaveLength(2);
    expect(div.textContent).toBe(' wow');
  });

  it('shows a zero-width emote on its own when nothing precedes it', async () => {
    await loadFixtures();
    const div = document.createElement('div');
    div.append(...renderText('SteerR')!);
    expect(div.querySelectorAll('.glint-emote')).toHaveLength(1);
  });

  it('rebuilds deleted messages from Twitch message parts', async () => {
    await loadFixtures();
    const frag = renderParts([
      { type: 4, content: { recipient: 'Caedrel' } },
      { type: 0, content: ' look PepePls ' },
      { type: 5, content: { displayText: 'example.com', url: 'https://example.com' } },
    ]);
    const div = document.createElement('div');
    div.append(frag);
    expect(div.querySelector('.mention-fragment')?.textContent).toBe('@Caedrel');
    expect(div.querySelector('.glint-emote')?.getAttribute('data-glint-emote')).toBe('PepePls');
    expect(div.querySelector('a')?.getAttribute('href')).toBe('https://example.com');
  });
});

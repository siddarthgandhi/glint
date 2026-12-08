import { describe, expect, it } from 'vitest';
import { parseTwitchEmoteSets } from '@/page/emotes/twitch-emotes';
import { groupEmotes, type Lists } from '@/page/emotes/store';
import type { Emote } from '@/page/emotes/providers';
import { colonQuery, rankSuggestions } from '@/page/ui/emote-suggest';
import { emoteSource, groupLabel } from '@/page/ui/emote-menu';
import { rankCandidates } from '@/page/chat/tab-complete';

// Emote sets in the shape Twitch's chat box holds them.
const owner = (id: string, login: string, displayName = login) => ({
  id,
  login,
  displayName,
  profileImageURL: `https://static-cdn.jtvnw.net/${login}.png`,
});
const SETS = [
  { id: '0', emotes: [{ id: '1', token: '\\:-?\\)' }, { id: '25', token: 'Kappa' }], owner: owner('12826', 'twitch', 'Twitch') },
  { id: 's1', emotes: [{ id: 'emotesv2_aaa', token: 'xqcL', assetType: 'ANIMATED' }], owner: owner('71092938', 'xqc', 'xQc') },
  { id: 's2', emotes: [{ id: 'emotesv2_bbb', token: 'nlHype' }, { id: 'bad id!', token: 'broken' }], owner: owner('14371185', 'northernlion', 'Northernlion') },
  { id: 's3', emotes: [{ id: '99', token: 'Kappa' }], owner: null },
  null,
];

const twitchEmote = (code: string, scope: Emote['scope'], o?: Emote['owner']): Emote => ({
  id: code,
  code,
  provider: 'twitch',
  scope,
  animated: false,
  zeroWidth: false,
  urls: ['a', 'b', 'c'],
  ...(o ? { owner: o } : {}),
});
const third = (code: string, provider: Emote['provider'], scope: Emote['scope']): Emote => ({
  ...twitchEmote(code, scope),
  provider,
});

describe('your Twitch emotes', () => {
  it("reads Twitch's emote sets, marking this channel's emotes", () => {
    const emotes = parseTwitchEmoteSets(SETS, '14371185');
    expect(emotes.map((e) => [e.code, e.scope])).toEqual([
      ['nlHype', 'channel'], // this channel's set first
      ['Kappa', 'global'],
      ['xqcL', 'global'],
    ]);
    expect(emotes[0]).toMatchObject({
      provider: 'twitch',
      urls: ['https://static-cdn.jtvnw.net/emoticons/v2/emotesv2_bbb/default/dark/1.0', expect.any(String), expect.any(String)],
      owner: { id: '14371185', login: 'northernlion', name: 'Northernlion' },
    });
    expect(emotes.find((e) => e.code === 'xqcL')!.animated).toBe(true);
  });

  it('skips regex smileys, bad ids and duplicates, and survives junk', () => {
    const codes = parseTwitchEmoteSets(SETS, null).map((e) => e.code);
    expect(codes).not.toContain('\\:-?\\)');
    expect(codes).not.toContain('broken');
    expect(codes.filter((c) => c === 'Kappa')).toHaveLength(1);
    expect(parseTwitchEmoteSets('nope', null)).toEqual([]);
    expect(parseTwitchEmoteSets([], null)).toEqual([]);
  });
});

describe('emote menu order', () => {
  const nl = { id: '1', login: 'nl', name: 'Northernlion' };
  const ab = { id: '2', login: 'abc', name: 'Abc' };
  const tw = { id: '3', login: 'twitch', name: 'Twitch' };
  const lists = (scope: Emote['scope']): Lists => ({
    '7tv': [third(`${scope}7`, '7tv', scope)],
    bttv: [third(`${scope}B`, 'bttv', scope)],
    ffz: [],
  });

  it("puts this channel's emotes (Twitch, 7TV, BTTV, FFZ) first, then other channels, then globals", () => {
    const groups = groupEmotes(
      [twitchEmote('nlHype', 'channel', nl), twitchEmote('abcHi', 'global', ab), twitchEmote('Kappa', 'global', tw)],
      lists('channel'),
      lists('global'),
      () => true,
    );
    expect(groups.map((g) => g.id)).toEqual([
      'channel-twitch',
      'channel-7tv',
      'channel-bttv',
      'twitch-2', // other channels, by name: Abc
      'global-twitch', // Twitch's own globals
      'global-7tv',
      'global-bttv',
    ]);
    expect(groups.map(groupLabel)).toEqual([
      'This channel · Twitch',
      'This channel · 7TV',
      'This channel · BetterTTV',
      'Abc · Twitch',
      'Twitch',
      'Global · 7TV',
      'Global · BetterTTV',
    ]);
  });

  it('leaves out providers you turned off', () => {
    const groups = groupEmotes([], lists('channel'), lists('global'), (p) => p !== 'bttv');
    expect(groups.map((g) => g.id)).toEqual(['channel-7tv', 'global-7tv']);
  });

  it('describes where an emote comes from', () => {
    expect(emoteSource(twitchEmote('abcHi', 'global', ab))).toBe('Twitch · Abc');
    expect(emoteSource(twitchEmote('Kappa', 'global', tw))).toBe('Twitch · Global');
    expect(emoteSource(third('x', '7tv', 'channel'))).toBe('7TV · Channel');
  });
});

describe('completion covers every source', () => {
  const pool = [
    twitchEmote('peepoSub', 'global', { id: '2', login: 'abc', name: 'Abc' }),
    third('peepoHappy', '7tv', 'channel'),
    third('peepoClap', 'bttv', 'global'),
    third('peepoFFZ', 'ffz', 'global'),
    third('peepoMine', '7tv', 'personal'),
  ];

  it('Tab offers Twitch, 7TV, BTTV, FFZ and personal emotes', () => {
    const got = rankCandidates('peepo', pool, [], { emotesFirst: true, includeUsers: false });
    expect(new Set(got)).toEqual(new Set(pool.map((e) => e.code)));
    expect(got[0]).toBe('peepoMine'); // personal, then channel, then global
  });

  it('":" finds the name being typed after a colon', () => {
    expect(colonQuery(':pe')).toBe('pe');
    expect(colonQuery('hello :peepo')).toBe('peepo');
    expect(colonQuery(':p')).toBeNull(); // two letters at least
    expect(colonQuery('ratio:pe')).toBeNull(); // not mid-word
    expect(colonQuery(':peepo ')).toBeNull(); // finished
  });

  it('":" suggestions match anywhere in the name, prefix matches first, from every source', () => {
    const got = rankSuggestions('peepo', [...pool, third('xpeepox', 'bttv', 'global')]).map((e) => e.code);
    expect(new Set(got.slice(0, 5))).toEqual(new Set(pool.map((e) => e.code)));
    expect(got.at(-1)).toBe('xpeepox');
    expect(rankSuggestions('PEEPO', pool)).toHaveLength(5); // any case
    expect(rankSuggestions('clap', pool).map((e) => e.code)).toEqual(['peepoClap']);
  });
});

// Fetches emotes from the public 7TV, BTTV and FFZ APIs and converts them to
// one common shape.

/* eslint-disable @typescript-eslint/no-explicit-any */

import { ffzEffects, FFZ_HIDDEN, type Effect } from './effects';

export type Provider = 'twitch' | '7tv' | 'bttv' | 'ffz';
/** The providers Glint fetches itself (Twitch emotes come from Twitch's page). */
export type ThirdParty = Exclude<Provider, 'twitch'>;
/** personal = a 7TV subscriber's own emotes, usable in any channel. */
export type Scope = 'channel' | 'global' | 'personal';

export interface Emote {
  id: string;
  code: string;
  provider: Provider;
  scope: Scope;
  animated: boolean;
  /** Drawn on top of the previous emote (7TV zero-width / FFZ & BTTV overlays). */
  zeroWidth: boolean;
  /**
   * FFZ effect modifiers (ffzW, ffzX, ...): change the previous emote, and
   * unless `hidden` are also drawn on it as an overlay (emotes/effects.ts).
   */
  modifier?: { effects: Effect[]; hidden: boolean };
  /**
   * BTTV's prefix emotes (w!, h!, ...): BTTV lists them as global emotes so
   * they have an icon in emote menus, but in chat they're effects on the next
   * emote and never drawn (emotes/effects.ts).
   */
  prefix?: boolean;
  /** 1x, 2x, 4x image URLs */
  urls: [string, string, string];
  width?: number;
  height?: number;
  /** 7TV: not approved for 7TV's public directory (often explicit). */
  unlisted?: boolean;
  /** Twitch emotes: the channel the emote belongs to (none for Twitch globals). */
  owner?: { id: string; login: string; name: string; image?: string };
}

export const SCOPE_NAME: Record<Scope, string> = {
  channel: 'Channel',
  global: 'Global',
  personal: 'Personal',
};

export const PROVIDER_NAME: Record<Provider, string> = {
  twitch: 'Twitch',
  '7tv': '7TV',
  bttv: 'BetterTTV',
  ffz: 'FrankerFaceZ',
};

async function getJson(url: string): Promise<any | null> {
  try {
    const res = await fetch(url, { credentials: 'omit' });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

// ------------------------------------------------------------------- 7TV

/** 7TV emote "flags" bit for zero-width emotes. */
const SEVENTV_ZERO_WIDTH = 1 << 8;

export function convert7tv(e: any, scope: Scope): Emote | null {
  const data = e?.data;
  if (!data?.host?.url) return null;
  const base = data.host.url.startsWith('//') ? 'https:' + data.host.url : data.host.url;
  const files: any[] = data.host.files ?? [];
  const has = (n: string) => files.some((f) => f.name === n);
  const fmt = has('1x.webp') ? 'webp' : 'avif';
  const one = files.find((f) => f.name === `1x.${fmt}`);
  return {
    id: e.id,
    code: e.name,
    provider: '7tv',
    scope,
    animated: !!data.animated,
    zeroWidth: !!((e.flags ?? 0) & 1) || !!((data.flags ?? 0) & SEVENTV_ZERO_WIDTH),
    urls: [`${base}/1x.${fmt}`, `${base}/2x.${fmt}`, `${base}/4x.${fmt}`],
    width: one?.width,
    height: one?.height,
    ...(data.listed === false ? { unlisted: true } : {}),
  };
}

export async function fetch7tvGlobal(): Promise<Emote[]> {
  const d = await getJson('https://7tv.io/v3/emote-sets/global');
  return (d?.emotes ?? []).map((e: any) => convert7tv(e, 'global')).filter(Boolean);
}

export async function fetch7tvChannel(
  channelId: string,
): Promise<{ emotes: Emote[]; setId: string | null }> {
  const d = await getJson(`https://7tv.io/v3/users/twitch/${channelId}`);
  const set = d?.emote_set;
  return {
    setId: set?.id ?? null,
    emotes: (set?.emotes ?? []).map((e: any) => convert7tv(e, 'channel')).filter(Boolean),
  };
}

// ------------------------------------------------------------------- BTTV

const BTTV_OVERLAYS = new Set([
  'IceCold', 'SoSnowy', 'TopHat', 'SantaHat', 'cvHazmat', 'cvMask', 'CandyCane', 'ReinDeer',
]);

export function convertBttv(e: any, scope: Scope): Emote {
  const cdn = `https://cdn.betterttv.net/emote/${e.id}`;
  return {
    id: e.id,
    code: e.code,
    provider: 'bttv',
    scope,
    animated: !!e.animated,
    zeroWidth: BTTV_OVERLAYS.has(e.code),
    ...(e.modifier ? { prefix: true } : {}),
    urls: [`${cdn}/1x.webp`, `${cdn}/2x.webp`, `${cdn}/3x.webp`],
    width: e.width,
    height: e.height,
  };
}

export async function fetchBttvGlobal(): Promise<Emote[]> {
  const d = await getJson('https://api.betterttv.net/3/cached/emotes/global');
  return Array.isArray(d) ? d.map((e) => convertBttv(e, 'global')) : [];
}

export async function fetchBttvChannel(channelId: string): Promise<Emote[]> {
  const d = await getJson(`https://api.betterttv.net/3/cached/users/twitch/${channelId}`);
  if (!d) return [];
  return [...(d.channelEmotes ?? []), ...(d.sharedEmotes ?? [])].map((e: any) =>
    convertBttv(e, 'channel'),
  );
}

// ------------------------------------------------------------------- FFZ

export function convertFfz(e: any, scope: Scope): Emote {
  const src = e.animated ?? e.urls ?? {};
  const pick = (k: string) => src[k] ?? src['2'] ?? src['1'];
  const animated = !!e.animated;
  const url = (k: string) => (animated ? `${pick(k)}.webp` : pick(k));
  // FFZ "modifier" emotes act on the previous emote: plain ones are drawn on
  // top of it, ones with flags give it effects (and are usually not drawn).
  const flags = e.modifier ? Number(e.modifier_flags) || 0 : 0;
  const hidden = (flags & FFZ_HIDDEN) !== 0;
  const effects = ffzEffects(flags);
  return {
    id: String(e.id),
    code: e.name,
    provider: 'ffz',
    scope,
    animated,
    zeroWidth: !!e.modifier && !hidden,
    ...(flags ? { modifier: { effects, hidden } } : {}),
    urls: [url('1'), url('2'), url('4')],
    width: e.width,
    height: e.height,
  };
}

function ffzSetsToEmotes(sets: any, ids: (string | number)[], scope: Scope): Emote[] {
  const out: Emote[] = [];
  for (const id of ids) {
    for (const e of sets?.[String(id)]?.emoticons ?? []) out.push(convertFfz(e, scope));
  }
  return out;
}

export interface FfzGlobal {
  /** Everyone's FFZ global emotes. */
  emotes: Emote[];
  /** Extra sets only some users get (FFZ supporters' emote effects), by login. */
  byUser: Map<string, Emote[]>;
}

/** Splits FFZ's /set/global response into everyone's emotes and per-user ones. Pure. */
export function parseFfzGlobal(d: any): FfzGlobal {
  const emotes = ffzSetsToEmotes(d?.sets, d?.default_sets ?? [], 'global');
  const byUser = new Map<string, Emote[]>();
  for (const [setId, logins] of Object.entries<unknown>(d?.users ?? {})) {
    if (!Array.isArray(logins)) continue;
    const set = ffzSetsToEmotes(d.sets, [setId], 'personal');
    if (!set.length) continue;
    for (const login of logins) {
      if (typeof login !== 'string') continue;
      const key = login.toLowerCase();
      byUser.set(key, [...(byUser.get(key) ?? []), ...set]);
    }
  }
  return { emotes, byUser };
}

export async function fetchFfzGlobal(): Promise<FfzGlobal> {
  return parseFfzGlobal(await getJson('https://api.frankerfacez.com/v1/set/global'));
}

export async function fetchFfzChannel(channelId: string): Promise<Emote[]> {
  const d = await getJson(`https://api.frankerfacez.com/v1/room/id/${channelId}`);
  return d ? ffzSetsToEmotes(d.sets, Object.keys(d.sets ?? {}), 'channel') : [];
}

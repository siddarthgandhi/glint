// Your own Twitch emotes: globals, plus sub, follower, bits and other emotes
// you've unlocked. Twitch's chat box already holds them in its React props
// (`emotes`: a list of emote sets, each with an owner channel), so no API call
// or login token is needed. Logged out, the list is empty.
//
// These feed Tab completion, `:` suggestions and the emote menu. They are not
// used to draw chat: Twitch draws Twitch emotes in messages itself, and only
// for people who can actually use them.

/* eslint-disable @typescript-eslint/no-explicit-any */

import { findProps, SEL } from '../twitch';
import type { Emote } from './providers';

const ID = /^[\w-]{1,64}$/;

export function twitchEmoteUrls(id: string): [string, string, string] {
  const base = `https://static-cdn.jtvnw.net/emoticons/v2/${id}/default/dark`;
  return [`${base}/1.0`, `${base}/2.0`, `${base}/3.0`];
}

/**
 * Twitch's emote sets -> Glint emotes. Emotes owned by `channelId` get scope
 * 'channel', everything else 'global'. Old ":)"-style smileys (stored as
 * regexes) are skipped. The first emote with a code wins. Pure.
 */
export function parseTwitchEmoteSets(sets: unknown, channelId: string | null): Emote[] {
  if (!Array.isArray(sets)) return [];
  const out: Emote[] = [];
  const seen = new Set<string>();
  // This channel's sets first, so its emotes win a code clash.
  const ordered = [...sets].sort(
    (a: any, b: any) => Number(b?.owner?.id === channelId) - Number(a?.owner?.id === channelId),
  );
  for (const set of ordered as any[]) {
    if (!set || !Array.isArray(set.emotes)) continue;
    const o = set.owner;
    const owner =
      o && typeof o.id === 'string' && typeof o.login === 'string'
        ? {
            id: o.id,
            login: o.login,
            name: typeof o.displayName === 'string' && o.displayName ? o.displayName : o.login,
            image: typeof o.profileImageURL === 'string' && o.profileImageURL.startsWith('https://') ? o.profileImageURL : undefined,
          }
        : undefined;
    for (const e of set.emotes) {
      const code = e?.token;
      const id = e?.id;
      if (typeof code !== 'string' || typeof id !== 'string' || !ID.test(id)) continue;
      if (!/^[^\s\\]{1,100}$/.test(code) || seen.has(code)) continue; // skip regex smileys
      seen.add(code);
      out.push({
        id,
        code,
        provider: 'twitch',
        scope: owner && owner.id === channelId ? 'channel' : 'global',
        animated: e.assetType === 'ANIMATED',
        zeroWidth: false,
        urls: twitchEmoteUrls(id),
        ...(owner ? { owner } : {}),
      });
    }
  }
  return out;
}

/** The emote sets Twitch's chat box holds right now (same array until they change). */
export function readTwitchEmoteSets(): unknown[] | null {
  const input = document.querySelector(SEL.chatInput);
  const p = input && findProps(input, (p) => Array.isArray(p.emotes) && 'emoteMap' in p, 250);
  return p ? p.emotes : null;
}

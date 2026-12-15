// Holds the emotes for the current channel and answers "is this word an emote?".
// When two providers use the same code, channel emotes beat global ones and
// 7TV beats BTTV beats FFZ.
//
// Your own Twitch emotes (twitch-emotes.ts) are kept apart: they are offered in
// Tab completion, `:` suggestions and the emote menu, but never used to draw
// chat, since Twitch already draws those itself.

import { getSettings } from '../config';
import { applyEmoteSetChanges, onDispatch, subscribe, unsubscribe } from './seventv-events';
import {
  convert7tv,
  fetch7tvChannel,
  fetch7tvGlobal,
  fetchBttvChannel,
  fetchBttvGlobal,
  fetchFfzChannel,
  fetchFfzGlobal,
  type Emote,
  type ThirdParty,
} from './providers';
import { parseTwitchEmoteSets, readTwitchEmoteSets } from './twitch-emotes';

const PROVIDERS: ThirdParty[] = ['7tv', 'bttv', 'ffz'];
export type Lists = Record<ThirdParty, Emote[]>;
const empty = (): Lists => ({ '7tv': [], bttv: [], ffz: [] });

let globals: Lists = empty();
let channel: Lists = empty();
let channelId: string | null = null;
let byCode = new Map<string, Emote>();
let twitch: Emote[] = [];
let twitchByCode = new Map<string, Emote>();
/** FFZ supporters' extra emotes (effects like ffzHyper), by login. */
let ffzByUser = new Map<string, Emote[]>();
let version = 0;
const listeners = new Set<() => void>();

export const emoteVersion = () => version;
/** A 7TV/BTTV/FFZ emote by code: the ones Glint draws in chat. */
export const getEmote = (code: string) => byCode.get(code);
/** Any emote you can use by code, your Twitch emotes included (menu, completion). */
export const findEmote = (code: string) => byCode.get(code) ?? twitchByCode.get(code);
export const onEmotesChanged = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

/**
 * The extra FFZ emotes only this chatter can use (FFZ supporters' emote
 * effects), drawn in their messages like 7TV personal emotes.
 */
export function ffzEmotesFor(login: string | undefined): Emote[] {
  if (!login || !getSettings().emotes.ffz) return [];
  return ffzByUser.get(login.toLowerCase()) ?? [];
}

/** Leaves out 7TV's unlisted emotes unless `show`. Pure. */
export function withoutUnlisted(lists: Lists, show: boolean): Lists {
  if (show) return lists;
  return { ...lists, '7tv': lists['7tv'].filter((e) => !e.unlisted) };
}

/** The lists as settings allow: unlisted 7TV emotes only if turned on. */
const visible = (lists: Lists) => withoutUnlisted(lists, getSettings().emotes.seventvUnlisted);

function enabled(p: ThirdParty) {
  const s = getSettings().emotes;
  return p === '7tv' ? s.seventv : p === 'bttv' ? s.bttv : s.ffz;
}

export interface EmoteGroup {
  /** Stable id for the menu's section. */
  id: string;
  scope: 'channel' | 'global';
  provider: Emote['provider'];
  emotes: Emote[];
  /** Twitch sets from another channel: whose emotes these are. */
  owner?: Emote['owner'];
}

/**
 * Every emote you can use, grouped for the emote menu, in menu order:
 *   1. this channel: Twitch (yours from this channel), 7TV, BTTV, FFZ
 *   2. your Twitch emotes from other channels, one group per channel
 *   3. Twitch globals, then 7TV, BTTV, FFZ globals
 * (Recently used and 7TV personal emotes are added by the menu.) Pure apart
 * from reading the store; see groupEmotes for the logic.
 */
export function getEmoteGroups(): EmoteGroup[] {
  return groupEmotes(twitch, visible(channel), visible(globals), enabled);
}

/** The grouping behind getEmoteGroups. Pure, for unit tests. */
export function groupEmotes(
  twitchEmotes: Emote[],
  channelLists: Lists,
  globalLists: Lists,
  isEnabled: (p: ThirdParty) => boolean,
): EmoteGroup[] {
  const groups: EmoteGroup[] = [];
  const thirdParty = (scope: 'channel' | 'global', lists: Lists) => {
    for (const provider of PROVIDERS) {
      if (isEnabled(provider) && lists[provider].length) {
        groups.push({ id: `${scope}-${provider}`, scope, provider, emotes: lists[provider] });
      }
    }
  };

  const here = twitchEmotes.filter((e) => e.scope === 'channel');
  if (here.length) groups.push({ id: 'channel-twitch', scope: 'channel', provider: 'twitch', emotes: here, owner: here[0]!.owner });
  thirdParty('channel', channelLists);

  const byOwner = new Map<string, Emote[]>();
  const twitchGlobal: Emote[] = [];
  for (const e of twitchEmotes) {
    if (e.scope === 'channel') continue;
    // Twitch's own sets (globals, Prime, Turbo...) are owned by the "twitch" account.
    if (!e.owner || e.owner.login === 'twitch') twitchGlobal.push(e);
    else byOwner.set(e.owner.id, [...(byOwner.get(e.owner.id) ?? []), e]);
  }
  const owners = [...byOwner.values()].sort((a, b) => a[0]!.owner!.name.localeCompare(b[0]!.owner!.name));
  for (const list of owners) {
    groups.push({ id: `twitch-${list[0]!.owner!.id}`, scope: 'global', provider: 'twitch', emotes: list, owner: list[0]!.owner });
  }
  if (twitchGlobal.length) groups.push({ id: 'global-twitch', scope: 'global', provider: 'twitch', emotes: twitchGlobal });
  thirdParty('global', globalLists);
  return groups;
}

/** Every usable emote with conflicts resolved (for completion): 7TV/BTTV/FFZ win a clash. */
export function allEmotes(): Emote[] {
  return [...byCode.values(), ...twitch.filter((e) => !byCode.has(e.code))];
}

/**
 * Merges emote lists into one code -> emote map. Pure, for unit tests.
 * Priority (highest wins): channel over global, then 7TV > BTTV > FFZ.
 */
export function resolveEmotes(
  globalLists: Lists,
  channelLists: Lists,
  isEnabled: (p: ThirdParty) => boolean,
): Map<string, Emote> {
  const map = new Map<string, Emote>();
  // Insert lowest priority first so higher priority overwrites.
  for (const lists of [globalLists, channelLists]) {
    for (const p of [...PROVIDERS].reverse()) {
      if (!isEnabled(p)) continue;
      for (const e of lists[p]) map.set(e.code, e);
    }
  }
  return map;
}

/** Recomputes the lookup map and tells chat/menu to redraw. */
export function rebuild() {
  byCode = resolveEmotes(visible(globals), visible(channel), enabled);
  version++;
  listeners.forEach((fn) => fn());
}

export async function loadGlobals() {
  const [a, b, c] = await Promise.all([fetch7tvGlobal(), fetchBttvGlobal(), fetchFfzGlobal()]);
  globals = { '7tv': a, bttv: b, ffz: c.emotes };
  ffzByUser = c.byUser;
  rebuild();
}

export async function setChannel(id: string | null) {
  if (id === channelId) return;
  channelId = id;
  channel = empty();
  live.unsubscribe();
  rebuild();
  if (!id) return;

  const [stv, bttv, ffz] = await Promise.all([
    fetch7tvChannel(id),
    fetchBttvChannel(id),
    fetchFfzChannel(id),
  ]);
  if (channelId !== id) return; // switched channel while loading
  channel = { '7tv': stv.emotes, bttv, ffz };
  rebuild();
  if (stv.setId && getSettings().emotes.seventvLive) live.subscribe(stv.setId);
}

// --------------------------------------------- your Twitch emotes

let twitchSets: unknown[] | null = null;
let twitchSetsChannel: string | null = null;

/** Re-reads your Twitch emotes when Twitch's list or the channel changes. */
function refreshTwitchEmotes() {
  const sets = readTwitchEmoteSets();
  if (sets === twitchSets && channelId === twitchSetsChannel) return;
  twitchSets = sets;
  twitchSetsChannel = channelId;
  twitch = parseTwitchEmoteSets(sets ?? [], channelId);
  twitchByCode = new Map(twitch.map((e) => [e.code, e]));
  rebuild();
}

/** Twitch loads your emote list after the chat box appears, and swaps it per channel. */
export function watchTwitchEmotes() {
  setInterval(refreshTwitchEmotes, 2000);
  refreshTwitchEmotes();
}

// --------------------------------------------- 7TV live emote set updates

const live = (() => {
  let setId: string | null = null;
  const cond = (id: string) => ({ object_id: id });

  onDispatch((type, body) => {
    if (type !== 'emote_set.update' || !setId || body?.id !== setId) return;
    channel = {
      ...channel,
      '7tv': applyEmoteSetChanges(channel['7tv'], body, (raw) => convert7tv(raw, 'channel')),
    };
    rebuild();
  });

  return {
    subscribe(id: string) {
      setId = id;
      subscribe('emote_set.update', cond(id));
    },
    unsubscribe() {
      if (setId) unsubscribe('emote_set.update', cond(setId));
      setId = null;
    },
  };
})();

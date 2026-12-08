// 7TV cosmetics: nametag paints and personal emotes.
//
// How 7TV distributes them: when a 7TV user is in a channel, their extension
// posts a "presence" to 7TV. 7TV then pushes, over the EventAPI, to everyone
// subscribed to that channel:
//   cosmetic.create     paint (or badge) definitions
//   entitlement.create  "Twitch user X has paint P / personal emote set S"
// We subscribe per channel and keep these maps. If `sharePresence` is on we
// post our own presence too, so we receive our own personal emotes and other
// 7TV users see our paint and personal emotes.

/* eslint-disable @typescript-eslint/no-explicit-any */

import { getSettings, onSettings } from '../config';
import { getCurrentUser } from '../twitch';
import { convert7tv, type Emote } from './providers';
import { applyEmoteSetChanges, onDispatch, onSession, subscribe, unsubscribe } from './seventv-events';

const API = 'https://7tv.io/v3';
const EVENT_TYPES = ['entitlement.*', 'cosmetic.*', 'emote_set.*'];

/** Paint id -> CSS rule. */
const paintRules = new Map<string, string>();
/** Twitch user id -> paint id. */
const userPaint = new Map<string, string>();
/** Twitch user id -> personal emote set ids. */
const userSets = new Map<string, Set<string>>();
/** Emote set id -> its emotes (null while loading). */
const setEmotes = new Map<string, Emote[] | null>();

let channelId: string | null = null;
let version = 0;
let notifyTimer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

export const cosmeticsVersion = () => version;
export function onCosmeticsChanged(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Batches bursts of events (7TV sends dozens at once) into one redraw. */
function changed() {
  clearTimeout(notifyTimer);
  notifyTimer = setTimeout(() => {
    version++;
    listeners.forEach((fn) => fn());
  }, 100);
}

// ------------------------------------------------------------ queries

/** Paint id for a Twitch user, if paints are on and its style is known. */
export function paintFor(twitchUserId: string | undefined): string | null {
  if (!twitchUserId || !getSettings().cosmetics.paints) return null;
  const id = userPaint.get(twitchUserId);
  return id && paintRules.has(id) ? id : null;
}

/** A user's personal emotes by code (empty if none or turned off). */
export function personalEmotesFor(twitchUserId: string | undefined): Map<string, Emote> {
  const out = new Map<string, Emote>();
  const s = getSettings();
  if (!twitchUserId || !s.cosmetics.personalEmotes) return out;
  for (const setId of userSets.get(twitchUserId) ?? []) {
    for (const e of setEmotes.get(setId) ?? []) {
      if (!e.unlisted || s.emotes.seventvUnlisted) out.set(e.code, e);
    }
  }
  return out;
}

/** Your own personal emotes, for the emote menu and tab completion. */
export function myPersonalEmotes(): Emote[] {
  return [...personalEmotesFor(getCurrentUser()?.id).values()];
}

// ------------------------------------------------------------ channel

export function startCosmetics() {
  onDispatch(handleEvent);
  onSession((sessionId) => void sendPresence(true, sessionId));
  onSettings((s, prev) => {
    if (JSON.stringify(s.cosmetics) === JSON.stringify(prev.cosmetics)) return;
    // Leave and rejoin so subscriptions match the new settings.
    const id = channelId;
    setCosmeticsChannel(null);
    setCosmeticsChannel(id);
    changed();
  });
}

const condition = (id: string) => ({ ctx: 'channel', platform: 'TWITCH', id });

export function setCosmeticsChannel(id: string | null) {
  if (id === channelId) return;
  if (channelId) for (const t of EVENT_TYPES) unsubscribe(t, condition(channelId));
  channelId = id;
  const c = getSettings().cosmetics;
  if (!id || !(c.paints || c.personalEmotes)) return;
  for (const t of EVENT_TYPES) subscribe(t, condition(id));
}

// ------------------------------------------------------------ events

function twitchIds(user: any): string[] {
  return (user?.connections ?? [])
    .filter((c: any) => c.platform === 'TWITCH' && typeof c.id === 'string')
    .map((c: any) => c.id);
}

/** Applies one EventAPI dispatch. Exported for unit tests. */
export function handleEvent(type: string, body: any) {
  const obj = body?.object;
  switch (type) {
    case 'cosmetic.create':
      if (obj?.kind === 'PAINT' && obj.id && obj.data) {
        const css = paintCss(obj.id, obj.data);
        if (css) {
          paintRules.set(obj.id, css);
          writePaintStyles();
          changed();
        }
      }
      break;

    case 'entitlement.create':
    case 'entitlement.delete': {
      const add = type === 'entitlement.create';
      const ref: string | undefined = obj?.ref_id;
      if (!ref) break;
      for (const uid of twitchIds(obj.user)) {
        if (obj.kind === 'PAINT') {
          if (add) userPaint.set(uid, ref);
          else if (userPaint.get(uid) === ref) userPaint.delete(uid);
        } else if (obj.kind === 'EMOTE_SET') {
          const sets = userSets.get(uid) ?? new Set<string>();
          if (add) {
            sets.add(ref);
            void loadSet(ref);
          } else {
            sets.delete(ref);
          }
          userSets.set(uid, sets);
        }
      }
      changed();
      break;
    }

    case 'emote_set.update': {
      const list = setEmotes.get(body?.id);
      if (!list) break;
      setEmotes.set(
        body.id,
        applyEmoteSetChanges(list, body, (raw) => convert7tv(raw, 'personal')),
      );
      changed();
      break;
    }
  }
}

async function loadSet(id: string) {
  if (setEmotes.has(id)) return;
  setEmotes.set(id, null);
  try {
    const res = await fetch(`${API}/emote-sets/${encodeURIComponent(id)}`, { credentials: 'omit' });
    const data = res.ok ? await res.json() : null;
    const emotes = (data?.emotes ?? [])
      .map((e: any) => convert7tv(e, 'personal'))
      .filter(Boolean) as Emote[];
    setEmotes.set(id, emotes);
    changed();
  } catch {
    setEmotes.delete(id); // try again on the next entitlement
  }
}

// ------------------------------------------------------------ presence

let my7tvId: Promise<string | null> | null = null;
let lastActivePresence = 0;

function lookupMy7tvId(twitchId: string): Promise<string | null> {
  my7tvId ??= fetch(`${API}/users/twitch/${encodeURIComponent(twitchId)}`, { credentials: 'omit' })
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => d?.user?.id ?? null)
    .catch(() => null);
  return my7tvId;
}

/**
 * Tells 7TV you're in this channel.
 * passive = only send your entitlements back to this session (on join);
 * active  = broadcast them to the channel (after you chat; max every 10 s).
 */
export async function sendPresence(passive: boolean, sessionId?: string) {
  const s = getSettings().cosmetics;
  const me = getCurrentUser();
  if (!s.sharePresence || !channelId || !me?.id) return;
  if (!passive) {
    if (Date.now() - lastActivePresence < 10_000) return;
    lastActivePresence = Date.now();
  }
  const stvId = await lookupMy7tvId(me.id);
  if (!stvId) return; // no 7TV account
  await fetch(`${API}/users/${encodeURIComponent(stvId)}/presences`, {
    method: 'POST',
    credentials: 'omit',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      kind: 1,
      passive,
      session_id: passive ? sessionId : undefined,
      data: { platform: 'TWITCH', id: channelId },
    }),
  }).catch(() => undefined);
}

// ------------------------------------------------------------ paint CSS

let styleEl: HTMLStyleElement | null = null;

function writePaintStyles() {
  if (!styleEl?.isConnected) {
    styleEl = document.createElement('style');
    styleEl.id = 'glint-paints';
    document.head.append(styleEl);
  }
  styleEl.textContent = [...paintRules.values()].join('\n');
}

/** 7TV packs colors as 32-bit RGBA integers (may arrive negative). */
export function rgba(n: number): string {
  const r = (n >>> 24) & 0xff;
  const g = (n >>> 16) & 0xff;
  const b = (n >>> 8) & 0xff;
  const a = n & 0xff;
  return `rgba(${r}, ${g}, ${b}, ${(a / 255).toFixed(3)})`;
}

const SAFE_ID = /^[A-Za-z0-9]+$/;
const num = (v: unknown, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

function cssUrl(url: unknown): string | null {
  if (typeof url !== 'string' || !/^https:\/\/[^\s"'()\\]+$/.test(url)) return null;
  return `url("${url}")`;
}

interface Layer {
  image: string;
  position: string;
  size: string;
  repeat: string;
}

function layer(g: any): Layer | null {
  let image: string | null = null;
  if (g.function === 'URL') {
    image = cssUrl(g.image_url);
  } else if (g.function === 'LINEAR_GRADIENT' || g.function === 'RADIAL_GRADIENT') {
    const head = g.function === 'LINEAR_GRADIENT'
      ? `${num(g.angle)}deg`
      : ['circle', 'ellipse'].includes(g.shape) ? g.shape : 'circle';
    const stops = (g.stops ?? [])
      .filter((s: any) => typeof s?.color === 'number')
      .map((s: any) => `${rgba(s.color)} ${num(s.at) * 100}%`);
    if (stops.length) {
      const fn = g.function === 'LINEAR_GRADIENT' ? 'linear-gradient' : 'radial-gradient';
      image = `${g.repeat ? 'repeating-' : ''}${fn}(${[head, ...stops].join(', ')})`;
    }
  }
  if (!image) return null;
  const pair = (v: any, fallback: string) =>
    Array.isArray(v) && v.length === 2 ? `${num(v[0]) * 100}% ${num(v[1]) * 100}%` : fallback;
  return {
    image,
    position: pair(g.at, '0% 0%'),
    size: pair(g.size, '100% 100%'),
    repeat: typeof g.canvas_repeat === 'string' && /^[a-z -]+$/.test(g.canvas_repeat) ? g.canvas_repeat : 'no-repeat',
  };
}

/**
 * Builds the CSS rule for one paint. Pure, for unit tests.
 * Handles both 7TV paint formats: a single gradient/image on the paint itself
 * (v3) and a list of layered `gradients` (v4). Returns '' if unusable.
 */
export function paintCss(id: string, data: any): string {
  if (!SAFE_ID.test(id) || !data) return '';
  const sources = data.gradients?.length ? data.gradients : data.function ? [data] : [];
  const layers = sources.map(layer).filter(Boolean) as Layer[];
  if (!layers.length) return '';

  const decl = [
    `background-image: ${layers.map((l) => l.image).join(', ')}`,
    `background-position: ${layers.map((l) => l.position).join(', ')}`,
    `background-size: ${layers.map((l) => l.size).join(', ')}`,
    `background-repeat: ${layers.map((l) => l.repeat).join(', ')}`,
  ];
  if (typeof data.color === 'number') decl.push(`background-color: ${rgba(data.color)}`);
  const shadows = (data.shadows ?? []).filter((s: any) => typeof s?.color === 'number');
  if (shadows.length) {
    decl.push(
      `filter: ${shadows
        .map((s: any) => `drop-shadow(${num(s.x_offset)}px ${num(s.y_offset)}px ${num(s.radius)}px ${rgba(s.color)})`)
        .join(' ')}`,
    );
  }
  return `.glint-paint[data-glint-paint="${id}"] { ${decl.join('; ')}; }`;
}

// Turns chat text into text + emote images.

import { h } from '../dom';
import { getEmote } from '../emotes/store';
import { getSettings } from '../config';
import { addEffects, BTTV_PREFIXES, setEffects, type Effect } from '../emotes/effects';
import type { Emote } from '../emotes/providers';
import { PART, type MessagePart } from '../twitch';

export function emoteImg(e: Emote, cls = 'glint-emote-img'): HTMLImageElement {
  const img = h('img', {
    class: cls,
    src: e.urls[0],
    srcset: `${e.urls[0]} 1x, ${e.urls[1]} 2x, ${e.urls[2]} 4x`,
    alt: e.code,
    loading: 'lazy',
    decoding: 'async',
    draggable: 'false',
  });
  // The wide effect doubles this ratio (styles.css).
  if (e.width && e.height) img.style.setProperty('--glint-ar', String(e.width / e.height));
  return img;
}

function emoteNode(e: Emote): HTMLElement {
  return h(
    'span',
    {
      class: 'glint-emote',
      'data-glint-emote': e.code,
      'data-glint-provider': e.provider,
      'data-glint-scope': e.scope,
    },
    emoteImg(e),
  );
}

export interface Rendered {
  /** The new nodes, or null if the text is unchanged (no emotes, no effects). */
  nodes: Node[] | null;
  /** Effects for the Twitch emote just before this text (FFZ modifiers at its start). */
  lead: Effect[];
  /** Effects for the Twitch emote just after this text (BTTV prefixes at its end). */
  trail: Effect[];
}

export interface Neighbours {
  /** A Twitch emote comes right before this text. */
  prevIsEmote?: boolean;
  /** A Twitch emote comes right after this text. */
  nextIsEmote?: boolean;
}

/** Stands for the Twitch emote before the text, which Glint doesn't draw. */
const PREV = 'prev';

/**
 * Converts chat text to nodes: emote codes become pictures, 7TV/BTTV/FFZ
 * overlays stack on the emote before them, and emote effects apply
 * (emotes/effects.ts). `personal` holds the sender's own emotes (7TV personal,
 * FFZ supporter effects); they win over shared emotes with the same code,
 * since that's what the sender sees. Twitch draws its own emotes between text
 * fragments, so effects aimed at them come back as `lead` and `trail`.
 */
export function renderFragment(
  text: string,
  personal?: ReadonlyMap<string, Emote>,
  around: Neighbours = {},
): Rendered {
  const effectsOn = getSettings().emotes.effects;
  const out: Node[] = [];
  const lead: Effect[] = [];
  let changed = false;
  let buffer = '';
  let last: HTMLElement | typeof PREV | null = around.prevIsEmote ? PREV : null;
  // BTTV prefixes waiting for an emote, and where in `buffer` the first began.
  let pending: Effect[] = [];
  let noSpace = false;
  let pendingFrom = -1;
  const dropPending = () => {
    pending = [];
    noSpace = false;
    pendingFrom = -1;
  };

  for (const token of text.split(/(\s+)/)) {
    if (!token) continue;
    if (/^\s+$/.test(token)) {
      buffer += token;
      continue;
    }
    const found = personal?.get(token) ?? getEmote(token);
    // BTTV's own prefix emotes are never drawn in chat, as in BTTV. Any other
    // emote with a prefix's name (a channel's own "w!") stays an emote.
    const emote = found?.prefix ? undefined : found;
    const prefix = effectsOn && !emote ? BTTV_PREFIXES[token] : undefined;
    if (prefix) {
      if (pendingFrom < 0) pendingFrom = buffer.length;
      if (prefix === 'noSpace') noSpace = true;
      else pending.push(prefix);
      buffer += token;
      last = null;
      continue;
    }
    if (!emote) {
      buffer += token;
      last = null;
      dropPending();
      continue;
    }

    // Modifiers and overlays act on the emote right before them.
    const onLast = last !== null && !buffer.trim() && pendingFrom < 0;
    if (onLast && emote.modifier) {
      changed = true;
      buffer = '';
      const fx = effectsOn ? emote.modifier.effects : [];
      if (last === PREV) lead.push(...fx);
      else addEffects(last!, fx);
      if (emote.modifier.hidden) continue;
    }
    if (onLast && emote.zeroWidth && last !== PREV) {
      // Stack on top of the previous emote; drop the space between them.
      changed = true;
      buffer = '';
      const target = last as HTMLElement;
      target.classList.add('glint-emote--stack');
      target.append(emoteImg(emote, 'glint-emote-img glint-emote-overlay'));
      target.dataset.glintOverlays = (target.dataset.glintOverlays ?? '') + ' ' + emote.code;
      continue;
    }

    changed = true;
    if (pendingFrom >= 0) buffer = buffer.slice(0, pendingFrom); // hide the prefix words
    if (noSpace) buffer = buffer.trimEnd();
    if (buffer) out.push(document.createTextNode(buffer));
    buffer = '';
    const node = emoteNode(emote);
    addEffects(node, pending);
    dropPending();
    out.push(node);
    last = node;
  }

  // Prefixes at the very end apply to the Twitch emote that follows.
  let trail: Effect[] = [];
  if (pendingFrom >= 0 && around.nextIsEmote) {
    trail = pending;
    changed = true;
    buffer = buffer.slice(0, pendingFrom);
    if (noSpace) buffer = buffer.trimEnd();
    else if (!/\s$/.test(buffer) && buffer) buffer += ' ';
  }
  if (buffer) out.push(document.createTextNode(buffer));
  return { nodes: changed ? out : null, lead, trail };
}

/**
 * Converts a text string to nodes, replacing emote codes with images.
 * Returns null when nothing changes (no emotes, no effects).
 */
export function renderText(text: string, personal?: ReadonlyMap<string, Emote>): Node[] | null {
  return renderFragment(text, personal).nodes;
}

/**
 * Rebuilds a whole message from Twitch's parsed parts. Used to show the
 * content of deleted messages after Twitch has removed it from the line.
 */
export function renderParts(parts: MessagePart[], personal?: ReadonlyMap<string, Emote>): DocumentFragment {
  const frag = document.createDocumentFragment();
  // Text first, so a Twitch emote knows the effects aimed at it from either side.
  const texts = parts.map((part, i) =>
    part.type === PART.TEXT
      ? renderFragment(typeof part.content === 'string' ? part.content : '', personal, {
          prevIsEmote: parts[i - 1]?.type === PART.EMOTE,
          nextIsEmote: parts[i + 1]?.type === PART.EMOTE,
        })
      : null,
  );
  parts.forEach((part, i) => {
    const c = part.content;
    switch (part.type) {
      case PART.TEXT: {
        frag.append(...(texts[i]!.nodes ?? [document.createTextNode(typeof c === 'string' ? c : '')]));
        break;
      }
      case PART.MENTION:
        frag.append(h('span', { class: 'mention-fragment' }, `@${c?.recipient ?? ''}`));
        break;
      case PART.LINK:
        frag.append(
          h(
            'a',
            { class: 'link-fragment', href: c?.url, target: '_blank', rel: 'noopener noreferrer' },
            c?.displayText ?? c?.url ?? '',
          ),
        );
        break;
      case PART.EMOTE: {
        const img = c?.images?.dark?.['1x'];
        if (img) {
          const node = h(
            'span',
            { class: 'glint-emote', 'data-glint-emote': c.alt ?? '', 'data-glint-provider': 'twitch' },
            h('img', { class: 'glint-emote-img', src: img, alt: c.alt ?? '' }),
          );
          setEffects(node, [...(texts[i - 1]?.trail ?? []), ...(texts[i + 1]?.lead ?? [])]);
          frag.append(node);
        } else if (c?.alt) {
          frag.append(c.alt);
        }
        break;
      }
      default:
        if (typeof c === 'string') frag.append(c);
        else if (typeof c?.alt === 'string') frag.append(c.alt);
        else if (typeof c?.displayText === 'string') frag.append(c.displayText);
    }
  });
  return frag;
}

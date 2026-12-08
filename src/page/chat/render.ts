// Turns chat text into text + emote images.

import { h } from '../dom';
import { getEmote } from '../emotes/store';
import type { Emote } from '../emotes/providers';
import { PART, type MessagePart } from '../twitch';

export function emoteImg(e: Emote, cls = 'glint-emote-img'): HTMLImageElement {
  return h('img', {
    class: cls,
    src: e.urls[0],
    srcset: `${e.urls[0]} 1x, ${e.urls[1]} 2x, ${e.urls[2]} 4x`,
    alt: e.code,
    loading: 'lazy',
    decoding: 'async',
    draggable: 'false',
  });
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

/**
 * Converts a text string to nodes, replacing emote codes with images.
 * Returns null when the text contains no emotes (nothing to change).
 * `personal` holds the sender's 7TV personal emotes; they win over shared
 * emotes with the same code, since that's what the sender sees.
 */
export function renderText(text: string, personal?: ReadonlyMap<string, Emote>): Node[] | null {
  const tokens = text.split(/(\s+)/);
  let found = false;
  const out: Node[] = [];
  let buffer = '';
  let lastEmote: HTMLElement | null = null;

  for (const token of tokens) {
    if (!token) continue;
    if (/^\s+$/.test(token)) {
      buffer += token;
      continue;
    }
    const emote = personal?.get(token) ?? getEmote(token);
    if (!emote) {
      buffer += token;
      lastEmote = null;
      continue;
    }
    found = true;
    if (emote.zeroWidth && lastEmote && !buffer.trim()) {
      // Stack on top of the previous emote; drop the space between them.
      buffer = '';
      lastEmote.classList.add('glint-emote--stack');
      lastEmote.append(emoteImg(emote, 'glint-emote-img glint-emote-overlay'));
      lastEmote.dataset.glintOverlays = (lastEmote.dataset.glintOverlays ?? '') + ' ' + emote.code;
      continue;
    }
    if (buffer) out.push(document.createTextNode(buffer));
    buffer = '';
    lastEmote = emoteNode(emote);
    out.push(lastEmote);
  }
  if (buffer) out.push(document.createTextNode(buffer));
  return found ? out : null;
}

/**
 * Rebuilds a whole message from Twitch's parsed parts. Used to show the
 * content of deleted messages after Twitch has removed it from the line.
 */
export function renderParts(parts: MessagePart[], personal?: ReadonlyMap<string, Emote>): DocumentFragment {
  const frag = document.createDocumentFragment();
  for (const part of parts) {
    const c = part.content;
    switch (part.type) {
      case PART.TEXT: {
        const text = typeof c === 'string' ? c : '';
        frag.append(...(renderText(text, personal) ?? [document.createTextNode(text)]));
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
          frag.append(
            h(
              'span',
              { class: 'glint-emote', 'data-glint-emote': c.alt ?? '', 'data-glint-provider': 'twitch' },
              h('img', { class: 'glint-emote-img', src: img, alt: c.alt ?? '' }),
            ),
          );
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
  }
  return frag;
}

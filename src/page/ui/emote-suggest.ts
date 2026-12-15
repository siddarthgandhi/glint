// BTTV-style emote suggestions: type ":" and two or more letters, and a list
// of matching emotes (with pictures) appears above the chat box. It covers
// every emote you can use (Twitch, 7TV, BTTV, FFZ, your 7TV personal emotes),
// where Twitch's own ":" list only knows Twitch emotes, so Twitch's list is
// hidden while this one is open.
//
//   Up / Down (or Shift+Tab / Tab)   move
//   Enter or Tab on a fresh list     insert the highlighted emote
//   Esc                              close (until you type a different word)
//   click                            insert that emote

import { getSettings } from '../config';
import { h } from '../dom';
import { emoteImg } from '../chat/render';
import { caretContext, replaceBeforeCaret } from '../chat/input';
import { allEmotes } from '../emotes/store';
import { myPersonalEmotes } from '../emotes/cosmetics';
import type { Emote } from '../emotes/providers';
import { SEL } from '../twitch';
import { emoteSource } from './emote-menu';

const MAX_SHOWN = 8;
const MAX_MATCHES = 50;
const SCOPE_RANK: Record<Emote['scope'], number> = { personal: 0, channel: 1, global: 2 };

/** The emote name being typed after ":" right before the caret, or null. Pure. */
export function colonQuery(before: string): string | null {
  const m = /(?:^|\s):([^\s:]{2,})$/.exec(before);
  return m ? m[1]! : null;
}

/**
 * Emotes matching `query`, best first: names that start with it before names
 * that only contain it, then personal > this channel > global, then shorter.
 * Case-insensitive; an exact-case prefix wins a tie. Pure.
 */
export function rankSuggestions<T extends Pick<Emote, 'code' | 'scope'>>(query: string, emotes: T[], limit = MAX_MATCHES): T[] {
  const q = query.toLowerCase();
  const seen = new Set<string>();
  const matches: { e: T; prefix: boolean; exact: boolean }[] = [];
  for (const e of emotes) {
    if (seen.has(e.code)) continue;
    const code = e.code.toLowerCase();
    const at = code.indexOf(q);
    if (at < 0) continue;
    seen.add(e.code);
    matches.push({ e, prefix: at === 0, exact: e.code.startsWith(query) });
  }
  matches.sort(
    (a, b) =>
      Number(b.prefix) - Number(a.prefix) ||
      Number(b.exact) - Number(a.exact) ||
      SCOPE_RANK[a.e.scope] - SCOPE_RANK[b.e.scope] ||
      a.e.code.length - b.e.code.length ||
      a.e.code.localeCompare(b.e.code),
  );
  return matches.slice(0, limit).map((m) => m.e);
}

// ------------------------------------------------------------------ state

interface Open {
  query: string;
  matches: Emote[];
  index: number;
}

let current: Open | null = null;

/** True while the ":" suggestion list is showing (it owns Up/Down then). */
export const isSuggestOpen = () => current !== null;
/** The ":word" Esc was pressed on; stays closed until the word changes. */
let dismissed: string | null = null;
let list: HTMLElement | null = null;

export function startEmoteSuggest() {
  // Registered before Tab completion, so it gets Tab first while open.
  window.addEventListener('keydown', onKeyDown, true);
  // Re-read the chat box after every edit. Twitch's editor (Slate) does some
  // edits itself and cancels the browser's (Backspace, for one), and a
  // cancelled edit fires no "input" event, only "beforeinput". Caret moves
  // (clicks, Home/End) only fire "selectionchange".
  window.addEventListener('beforeinput', (e) => inChat(e) && schedule(), true);
  window.addEventListener('input', (e) => inChat(e) && schedule(), true);
  document.addEventListener('selectionchange', () => caretInChat() && schedule());
  window.addEventListener('focusout', (e) => inChat(e) && hide(), true);
}

const inChat = (e: Event) => !!(e.target as Element | null)?.closest?.(SEL.chatInput);
const caretInChat = () => !!document.activeElement?.closest(SEL.chatInput);

let scheduled = false;
/** Updates once the editor has applied the edit (it does so after these events), once per burst. */
function schedule() {
  if (scheduled) return;
  scheduled = true;
  setTimeout(() => {
    scheduled = false;
    update();
  }, 0);
}

function update() {
  const ctx = getSettings().tabComplete.colonSuggestions ? caretContext() : null;
  const query = ctx ? colonQuery(ctx.text.slice(0, ctx.point.offset)) : null;
  if (!query) {
    dismissed = null;
    return hide();
  }
  if (query === dismissed) return hide();
  dismissed = null;
  const matches = rankSuggestions(query, [...myPersonalEmotes(), ...allEmotes()]);
  if (!matches.length) return hide();
  const keep = current?.matches[current.index];
  const index = keep ? Math.max(0, matches.indexOf(keep)) : 0;
  current = { query, matches, index };
  render();
}

function onKeyDown(e: KeyboardEvent) {
  if (!current || !inChat(e) || e.ctrlKey || e.altKey || e.metaKey) return;
  const n = current.matches.length;
  let handled = true;
  switch (e.key) {
    case 'ArrowDown':
      move(1);
      break;
    case 'ArrowUp':
      move(-1);
      break;
    case 'Tab':
      if (e.shiftKey) move(-1);
      else accept();
      break;
    case 'Enter':
      if (e.shiftKey) handled = false;
      else accept();
      break;
    case 'Escape':
      dismissed = current.query;
      hide();
      break;
    default:
      handled = false;
  }
  if (handled) {
    // Keep Twitch (sending, its own list) and Tab completion out of it.
    e.preventDefault();
    e.stopImmediatePropagation();
  }
  function move(d: number) {
    current!.index = (current!.index + d + n) % n;
    render();
  }
}

function accept(index = current?.index ?? 0) {
  const ctx = caretContext();
  const pick = current?.matches[index];
  if (!ctx || !pick || !current) return hide();
  // Replace ":query" (the colon too) with the emote name.
  replaceBeforeCaret(ctx.editor, current.query.length + 1, pick.code + ' ');
  hide();
}

function hide() {
  current = null;
  list?.remove();
  list = null;
  document.documentElement.classList.remove('glint-suggesting');
}

function render() {
  const box = document.querySelector(SEL.chatInput)?.closest('.chat-input');
  if (!current || !box) return hide();
  if (!list?.isConnected) {
    list = h('div', { class: 'glint-suggest glint-surface', role: 'listbox', 'aria-label': 'Emote suggestions' });
    // Keep focus and the caret in the chat box when clicking.
    list.addEventListener('mousedown', (e) => e.preventDefault());
    document.body.append(list);
  }
  document.documentElement.classList.add('glint-suggesting');

  // Show a window of MAX_SHOWN around the highlighted one.
  const { matches, index } = current;
  const start = Math.min(Math.max(0, index - MAX_SHOWN + 1), Math.max(0, matches.length - MAX_SHOWN));
  const rows = matches.slice(start, start + MAX_SHOWN).map((e, i) => {
    const at = start + i;
    return h(
      'button',
      {
        type: 'button',
        class: `glint-suggest-item${at === index ? ' glint-suggest-item--on' : ''}`,
        role: 'option',
        'aria-selected': String(at === index),
        onclick: () => accept(at),
      },
      h('span', { class: 'glint-suggest-img' }, emoteImg(e)),
      h('span', { class: 'glint-suggest-code' }, e.code),
      h('span', { class: 'glint-suggest-src' }, emoteSource(e)),
    );
  });
  list.replaceChildren(
    ...rows,
    h(
      'div',
      { class: 'glint-suggest-hint' },
      h('span', {}, `${index + 1} / ${matches.length}`),
      h('span', {}, '↑↓ choose · Tab or Enter to insert · Esc'),
    ),
  );

  const r = box.getBoundingClientRect();
  list.style.left = `${r.left}px`;
  list.style.width = `${Math.min(r.width, 360)}px`;
  list.style.bottom = `${window.innerHeight - r.top + 6}px`;
}

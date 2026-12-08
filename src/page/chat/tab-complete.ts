// BTTV-style Tab completion: emotes first (your Twitch emotes, 7TV, BTTV,
// FFZ), then usernames. Tab cycles forward, Shift+Tab cycles back, any other
// key ends the cycle. While cycling, a carousel above the chat box shows the
// nearby candidates. A word starting with @ completes usernames only; words
// starting with ":" belong to the ":" suggestion list (ui/emote-suggest.ts).

import { getSettings } from '../config';
import { allEmotes, findEmote } from '../emotes/store';
import { myPersonalEmotes } from '../emotes/cosmetics';
import type { Emote } from '../emotes/providers';
import { SEL } from '../twitch';
import { recentChatters } from './highlights';
import { caretLine, replaceLineEnd } from './input';
import { hideCarousel, showCarousel } from '../ui/tab-carousel';

interface Cycle {
  candidates: string[];
  index: number;
  /** Text we inserted last time (without the trailing space). */
  inserted: string;
}

let cycle: Cycle | null = null;

export function startTabComplete() {
  // Capture phase on window so we run before Twitch's own handlers.
  window.addEventListener('keydown', onKeyDown, true);
  // Leaving the chat box ends the cycle.
  window.addEventListener(
    'focusout',
    (e) => {
      if ((e.target as Element | null)?.closest?.(SEL.chatInput)) endCycle();
    },
    true,
  );
}

function endCycle() {
  cycle = null;
  hideCarousel();
}

function onKeyDown(e: KeyboardEvent) {
  const target = e.target as Element | null;
  if (!target?.closest?.(SEL.chatInput)) return;

  if (e.key !== 'Tab' || e.ctrlKey || e.altKey || e.metaKey) {
    if (e.key !== 'Shift') endCycle();
    return;
  }
  if (!getSettings().tabComplete.enabled) return;

  // Read with Twitch emote pictures as their names: Twitch turns an emote we
  // inserted into a picture, and the cycle must still recognise it.
  const line = caretLine();
  if (!line) return;
  const { before } = line;

  // Continue an existing cycle if the caret is right after what we inserted.
  if (cycle && before.endsWith(cycle.inserted + ' ')) {
    e.preventDefault();
    e.stopImmediatePropagation();
    const n = cycle.candidates.length;
    moveTo((cycle.index + (e.shiftKey ? -1 : 1) + n) % n);
    return;
  }
  endCycle();

  const word = before.match(/\S+$/)?.[0];
  if (!word || word.startsWith(':')) return;

  const candidates = findCandidates(word);
  if (!candidates.length) return;

  e.preventDefault();
  e.stopImmediatePropagation();
  const index = e.shiftKey ? candidates.length - 1 : 0;
  const pick = candidates[index]!;
  replaceLineEnd(line, word.length, pick + ' ');
  cycle = { candidates, index, inserted: pick };
  showCycle();
}

/** Replaces the current completion with candidate `index`. */
function moveTo(index: number) {
  const line = caretLine();
  if (!cycle || !line) return;
  if (!line.before.endsWith(cycle.inserted + ' ')) return endCycle();
  const next = cycle.candidates[index]!;
  replaceLineEnd(line, cycle.inserted.length + 1, next + ' ');
  cycle.index = index;
  cycle.inserted = next;
  showCycle();
}

function showCycle() {
  if (!cycle || !getSettings().tabComplete.carousel || cycle.candidates.length < 2) {
    hideCarousel();
    return;
  }
  const personal = new Map(myPersonalEmotes().map((e) => [e.code, e]));
  showCarousel({
    candidates: cycle.candidates,
    index: cycle.index,
    lookup: (code) => personal.get(code) ?? findEmote(code),
    onPick: moveTo,
  });
}

function findCandidates(word: string): string[] {
  const s = getSettings().tabComplete;
  return rankCandidates(word, [...myPersonalEmotes(), ...allEmotes()], recentChatters(), s);
}

/**
 * Completion candidates for `word`, best first. Pure, so it can be unit tested.
 *  - "@prefix" completes usernames only (keeping the @).
 *  - Otherwise emotes (prefix match, case-insensitive) come before usernames
 *    when `emotesFirst` is set. Emotes are ranked: exact-case prefix first,
 *    then personal, channel, global; then shorter codes, then alphabetical.
 *  - `users` is assumed to be ordered most-recent chatter first.
 */
const SCOPE_RANK: Record<Emote['scope'], number> = { personal: 0, channel: 1, global: 2 };

export function rankCandidates(
  word: string,
  emotes: Pick<Emote, 'code' | 'scope'>[],
  users: string[],
  opts: { emotesFirst: boolean; includeUsers: boolean },
): string[] {
  const at = word.startsWith('@');
  const prefix = (at ? word.slice(1) : word).toLowerCase();
  if (!prefix && !at) return [];

  const matchingUsers = opts.includeUsers || at
    ? users.filter((name) => name.toLowerCase().startsWith(prefix)).map((name) => (at ? '@' + name : name))
    : [];
  if (at) return matchingUsers;

  const matchingEmotes = emotes
    .filter((e) => e.code.toLowerCase().startsWith(prefix))
    .sort(
      (a, b) =>
        Number(!a.code.startsWith(word)) - Number(!b.code.startsWith(word)) ||
        SCOPE_RANK[a.scope] - SCOPE_RANK[b.scope] ||
        a.code.length - b.code.length ||
        a.code.localeCompare(b.code),
    )
    .map((e) => e.code);

  const list = opts.emotesFirst
    ? [...matchingEmotes, ...matchingUsers]
    : [...matchingUsers, ...matchingEmotes];
  return [...new Set(list)];
}

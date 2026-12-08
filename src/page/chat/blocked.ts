// Messages containing a blocked word (Settings → Blocked words). Depending on
// the chosen mode they're hidden, collapsed to a "click to show" note, blurred
// until you hover them, or faded. Your own messages are never hidden.

import { BLOCKED_MODES, type BlockedMode } from '@/shared/settings';
import { getSettings } from '../config';
import { h } from '../dom';
import { SEL } from '../twitch';
import { matchesBlocked } from './highlights';

/** Lines you clicked "show" on. */
const revealed = new WeakSet<Element>();

/** How to show a message: a mode if it's blocked, else null. Pure apart from settings. */
export function blockedMode(text: string, own: boolean): BlockedMode | null {
  if (own || !matchesBlocked(text)) return null;
  const mode = getSettings().blocked.mode;
  return BLOCKED_MODES.includes(mode) ? mode : 'hide';
}

/** The message's parts after the username (what collapse and blur act on). */
function messageParts(line: Element): Element[] {
  const userBox = line.querySelector(SEL.usernameContainer);
  const row = userBox?.parentElement;
  if (!row) return [];
  const kids = Array.from(row.children);
  return kids
    .slice(kids.indexOf(userBox!) + 1)
    .filter((el) => !el.classList.contains('glint-blocked-note'))
    .filter((el) => !(el.getAttribute('aria-hidden') === 'true' && el.textContent?.trim() === ':'));
}

/** Applies (or clears) a blocked mode on a chat line. Safe to call again on re-render. */
export function applyBlocked(line: Element, mode: BlockedMode | null) {
  const m = revealed.has(line) ? null : mode;
  for (const x of BLOCKED_MODES) line.classList.toggle(`glint-blocked--${x}`, m === x);
  const parts = messageParts(line);
  parts.forEach((el) => el.classList.toggle('glint-blocked-part', m === 'collapse' || m === 'blur'));

  let note = line.querySelector<HTMLElement>('.glint-blocked-note');
  if (m !== 'collapse') return void note?.remove();
  if (!note) {
    note = h(
      'button',
      {
        type: 'button',
        class: 'glint-blocked-note',
        title: 'Contains a blocked word',
        onclick: (e: Event) => {
          e.stopPropagation();
          revealed.add(line);
          applyBlocked(line, null);
        },
      },
      'message hidden · show',
    );
    const last = parts.at(-1);
    if (last) last.after(note);
    else line.append(note);
  }
}

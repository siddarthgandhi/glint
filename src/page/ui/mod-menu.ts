// One mod button per chat message instead of Twitch's row of icons (ban,
// timeout, warn, delete), which sit where it's easy to click one by accident.
// The button opens a menu; each item presses Twitch's own (hidden) icon, so
// Twitch does the action exactly as before, confirm prompt and errors included.
// Timeouts other than Twitch's 10 minutes call the same Twitch function its
// timeout icon uses, with a different length.

import { getSettings } from '../config';
import { h, icon, ICONS } from '../dom';
import { SEL, findProps, getChatLineProps } from '../twitch';
import { lastStrike, strikeLabel } from '../chat/mod-actions';

export type ModAction = 'delete' | 'timeout' | 'warn' | 'ban' | 'unban';

/** Twitch's icon group props: which handler is which action. */
const HANDLERS: [string, ModAction][] = [
  ['onBanUser', 'ban'],
  ['onUnbanUser', 'unban'],
  ['onTimeoutUser', 'timeout'],
  ['onWarnUser', 'warn'],
  ['onDelete', 'delete'],
];

/** Timeout lengths offered, in seconds. 1 s clears someone's messages ("purge"). */
export const TIMEOUTS: [number, string][] = [
  [1, '1s'],
  [60, '1m'],
  [600, '10m'],
  [3600, '1h'],
  [86_400, '1d'],
  [604_800, '1w'],
];

const HIDDEN = 'glint-modicons-hidden';

/** Twitch's mod icon buttons in a chat line (not Glint's). */
const twitchIcons = (line: Element) =>
  [...line.querySelectorAll<HTMLButtonElement>(SEL.modIcon)].filter((b) => !b.closest('.glint-modbtn'));

/** English fallback when React props can't be read. */
function actionFromLabel(label: string): ModAction | null {
  const m = /^(delete|timeout|warn|unban|ban)\b/i.exec(label.trim());
  return m ? (m[1]!.toLowerCase() as ModAction) : null;
}

/**
 * Which of Twitch's icons in `line` does what. Each icon's click handler is
 * one of its group's handler props, so this works in any language.
 */
export function modIcons(line: Element): Map<ModAction, HTMLButtonElement> {
  const out = new Map<ModAction, HTMLButtonElement>();
  for (const btn of twitchIcons(line)) {
    const own = findProps(btn, (p) => typeof p.onClick === 'function', 1);
    const group = findProps(btn, (p) => 'onDelete' in p && 'onTimeoutUser' in p, 15);
    let action: ModAction | null = null;
    if (own && group) action = HANDLERS.find(([k]) => group[k] === own.onClick)?.[1] ?? null;
    action ??= actionFromLabel(btn.getAttribute('aria-label') ?? '');
    if (action && !out.has(action)) out.set(action, btn);
  }
  return out;
}

/** Twitch's timeout function for this line's sender: `(seconds) => ...`. */
function timeoutFn(line: Element): ((seconds: number) => unknown) | null {
  const btn = twitchIcons(line)[0];
  const p = btn && findProps(btn, (p) => typeof p.timeoutUser === 'function' && typeof p.banUser === 'function', 20);
  return p ? (s: number) => p.timeoutUser(s) : null;
}

/**
 * The wrapper around `icon` and its sibling mod icons: climbs while the parent
 * holds nothing but mod icons (Twitch wraps each icon twice, then the group).
 * The icon itself if even its parent holds something else.
 */
export function iconGroup(line: Element, icon: HTMLElement): HTMLElement {
  const text = (el: Element) => (el.textContent ?? '').replace(/\s+/g, '');
  const onlyIcons = (el: Element) => {
    const buttons = [...el.querySelectorAll('button')];
    return (
      buttons.length > 0 &&
      buttons.every((b) => b.matches(SEL.modIcon)) &&
      // No text but the icons' own (a hover tooltip's label counts as other text).
      text(el) === buttons.map(text).join('')
    );
  };
  let g = icon;
  while (g.parentElement && g.parentElement !== line && onlyIcons(g.parentElement)) g = g.parentElement;
  return g;
}

/**
 * Puts Glint's mod button in a chat line where Twitch's icons are (or takes it
 * out). Twitch's icons are hidden by one page-wide rule while this is on, not
 * by marking Twitch's elements: Twitch re-renders those and would drop a mark.
 */
export function applyModMenu(line: Element) {
  const on = getSettings().chat.modMenu;
  document.documentElement.classList.toggle('glint-modmenu-on', on);
  const ours = line.querySelector('.glint-modbtn');
  const icons = twitchIcons(line);
  if (!on || !icons.length) {
    ours?.remove();
    line.querySelectorAll(`.${HIDDEN}`).forEach((g) => g.classList.remove(HIDDEN));
    return;
  }
  const group = iconGroup(line, icons[0]!);
  // Also collapse the group itself, so its spacing goes too (Twitch may undo this; harmless).
  if (group !== icons[0]) group.classList.add(HIDDEN);
  if (ours) return;
  group.before(
    h(
      'button',
      {
        type: 'button',
        class: 'glint-modbtn',
        'aria-label': 'Mod actions',
        title: 'Mod actions',
        'aria-haspopup': 'menu',
        onclick: (e: Event) => {
          e.stopPropagation();
          toggleMenu(e.currentTarget as HTMLElement, line);
        },
      },
      icon(ICONS.shield, 16),
    ),
  );
}

// ------------------------------------------------------------ menu

let menu: HTMLElement | null = null;
let menuFor: HTMLElement | null = null;

function closeMenu() {
  menuFor?.setAttribute('aria-expanded', 'false');
  menu?.remove();
  menu = null;
  menuFor = null;
  document.removeEventListener('mousedown', onOutside, true);
  document.removeEventListener('keydown', onKey, true);
}

const onOutside = (e: Event) => {
  const t = e.target as Node;
  if (!menu?.contains(t) && !menuFor?.contains(t)) closeMenu();
};
const onKey = (e: KeyboardEvent) => {
  if (e.key === 'Escape') closeMenu();
};

function toggleMenu(btn: HTMLElement, line: Element) {
  if (menuFor === btn) return closeMenu();
  closeMenu();
  const icons = modIcons(line);
  if (!icons.size) return;
  const timeout = timeoutFn(line);
  // A message's sender; on a notice (gift sub...), the icons' own sender login.
  const first = icons.values().next().value!;
  const user = getChatLineProps(line)?.message.user ?? {
    userLogin: findProps(first, (p) => typeof p.senderLogin === 'string', 15)?.senderLogin,
    userDisplayName: undefined,
  };
  const login = user.userDisplayName ?? user.userLogin ?? '';
  // Twitch shows its "unban" icon for timeouts too (it lifts either). Say which it is.
  const strike = icons.has('unban') ? lastStrike(user.userLogin) : undefined;
  const unbanLabel = !strike ? 'Unban / remove timeout' : strike.duration === null ? 'Unban' : 'Remove timeout';

  /** Run an action, then close. */
  const run = (fn: () => unknown) => () => {
    closeMenu();
    fn();
  };
  const press = (a: ModAction) => run(() => icons.get(a)?.click());
  const item = (label: string, onclick: () => void, danger = false) =>
    h('button', { type: 'button', role: 'menuitem', class: `glint-modmenu-item${danger ? ' glint-modmenu-item--danger' : ''}`, onclick }, label);

  const rows: Node[] = [];
  if (icons.has('delete')) rows.push(item('Delete message', press('delete')));
  if (icons.has('timeout')) {
    const chips = timeout
      ? TIMEOUTS.map(([s, label]) =>
          h('button', { type: 'button', role: 'menuitem', class: 'glint-modmenu-chip', title: `Timeout for ${label}`, onclick: run(() => timeout(s)) }, label),
        )
      : [h('button', { type: 'button', role: 'menuitem', class: 'glint-modmenu-chip', onclick: press('timeout') }, '10m')];
    rows.push(h('div', { class: 'glint-modmenu-row' }, h('span', { class: 'glint-modmenu-label' }, 'Timeout'), ...chips));
  }
  if (icons.has('warn')) rows.push(item('Warn…', press('warn')));
  if (icons.has('unban')) rows.push(item(unbanLabel, press('unban')));
  if (icons.has('ban')) rows.push(item('Ban', press('ban'), true));

  menu = h(
    'div',
    { class: 'glint-modmenu glint-surface', role: 'menu', 'aria-label': `Mod actions for ${login}` },
    h(
      'div',
      { class: 'glint-modmenu-head' },
      login,
      icons.has('unban') && h('span', { class: 'glint-modmenu-status' }, strikeLabel(strike)),
    ),
    ...rows,
  );
  // Keep clicks in the menu from reaching Twitch's chat (which would pause it).
  menu.addEventListener('click', (e) => e.stopPropagation());
  document.body.append(menu);
  menuFor = btn;
  btn.setAttribute('aria-expanded', 'true');

  // Below the button, or above it when there's no room.
  const r = btn.getBoundingClientRect();
  const m = menu.getBoundingClientRect();
  const top = r.bottom + 4 + m.height > window.innerHeight ? r.top - 4 - m.height : r.bottom + 4;
  menu.style.top = `${Math.max(8, top)}px`;
  menu.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - m.width - 8))}px`;

  document.addEventListener('mousedown', onOutside, true);
  document.addEventListener('keydown', onKey, true);
}

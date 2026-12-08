// "X was timed out for 10m" / "X was permanently banned" lines for
// everyone, not just mods (like 7TV's Moderation Messages).
//
// Twitch's IRC connection delivers a CLEARCHAT to every viewer when someone
// is timed out or banned. Twitch only turns that into a chat line for mods, so
// we add our own line. It never says which mod did it: IRC doesn't include
// that for non-mods. If you are a mod in the channel, Twitch already shows
// these lines, so we stay out of the way.

import { getSettings } from '../config';
import { h, icon, ICONS } from '../dom';
import { getChannel, getChatContainer } from '../twitch';
import { displayNameOf } from './highlights';
import { onIrcMessage } from './transport';
import type { IrcMessage } from './irc';

export interface ModAction {
  login: string;
  /** Seconds; null for a permanent ban. */
  duration: number | null;
}

/** The timeout/ban a CLEARCHAT describes (null for a full chat clear). Pure. */
export function modActionFrom(m: IrcMessage): ModAction | null {
  if (m.command !== 'CLEARCHAT' || !m.trailing) return null;
  const d = Number(m.tags['ban-duration']);
  return { login: m.trailing.trim(), duration: m.tags['ban-duration'] && d > 0 ? d : null };
}

/** 600 -> "10m", 5400 -> "1h 30m", 1209600 -> "14d". Two units at most. Pure. */
export function formatDuration(seconds: number): string {
  const units: [number, string][] = [
    [86_400, 'd'],
    [3_600, 'h'],
    [60, 'm'],
    [1, 's'],
  ];
  const parts: string[] = [];
  let left = Math.round(seconds);
  for (const [size, label] of units) {
    if (left >= size && parts.length < 2) {
      parts.push(`${Math.floor(left / size)}${label}`);
      left %= size;
    } else if (parts.length) break; // keep units adjacent: "1h 30m", not "1h 5s"
  }
  return parts.join(' ') || '0s';
}

export function describeModAction(a: ModAction): string {
  return a.duration === null ? 'was permanently banned' : `was timed out for ${formatDuration(a.duration)}`;
}

// Twitch marks a timed-out user's messages exactly like a banned user's
// (`banned`), so remember which it was: other parts of Glint label it right.
const MAX_STRIKES = 500;
const strikes = new Map<string, ModAction>();

/** Records the latest timeout/ban of a user (from CLEARCHAT). */
export function noteStrike(a: ModAction) {
  const key = a.login.toLowerCase();
  strikes.delete(key);
  strikes.set(key, a);
  if (strikes.size > MAX_STRIKES) strikes.delete(strikes.keys().next().value!);
}

/** The latest timeout or ban of `login` seen in this tab, if any. */
export function lastStrike(login: string | undefined): ModAction | undefined {
  return login ? strikes.get(login.toLowerCase()) : undefined;
}

/** "Timed out for 10m" / "Banned", or both when we didn't see which. Pure. */
export function strikeLabel(a: ModAction | undefined): string {
  if (!a) return 'Timed out or banned';
  return a.duration === null ? 'Banned' : `Timed out for ${formatDuration(a.duration)}`;
}

/** Channels (logins) where you are a mod or the broadcaster, from USERSTATE. */
const modIn = new Set<string>();

export function startModActions() {
  onIrcMessage((m) => {
    if (m.command === 'USERSTATE' || m.command === 'GLOBALUSERSTATE') {
      const channel = (m.params[0] ?? '').replace(/^#/, '');
      if (!channel) return;
      const badges = m.tags.badges ?? '';
      const isMod = m.tags.mod === '1' || /(^|,)(moderator|broadcaster)\//.test(badges);
      if (isMod) modIn.add(channel);
      else modIn.delete(channel);
      return;
    }
    const action = modActionFrom(m);
    if (action) noteStrike(action);
    if (!action || !getSettings().chat.modActions) return;
    const ch = getChannel();
    const login = (m.params[0] ?? '').replace(/^#/, '');
    if (!ch || (login !== ch.login && m.tags['room-id'] !== ch.id)) return;
    if (ch.login && modIn.has(ch.login)) return; // Twitch shows these to mods itself
    addLine(action);
  });
}

const MAX_LINES = 50;

function addLine(a: ModAction) {
  const list = getChatContainer();
  if (!list) return;
  const text = describeModAction(a);

  // Repeated action on the same user right after: bump a counter instead.
  const last = list.lastElementChild as HTMLElement | null;
  if (last?.classList.contains('glint-mod-line') && last.dataset.login === a.login && last.dataset.text === text) {
    const n = Number(last.dataset.count ?? '1') + 1;
    last.dataset.count = String(n);
    last.querySelector('.glint-mod-count')!.textContent = ` ×${n}`;
    return;
  }

  const scroller = scrollParent(list);
  const atBottom = !scroller || scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 40;

  list.append(
    h(
      'div',
      { class: 'glint-mod-line', role: 'status', 'data-login': a.login, 'data-text': text },
      icon(ICONS.shield, 14),
      h('span', {}, h('strong', {}, displayNameOf(a.login)), ` ${text}`, h('span', { class: 'glint-mod-count' })),
    ),
  );
  if (atBottom && scroller) scroller.scrollTop = scroller.scrollHeight;

  // Twitch trims old messages; trim ours too.
  const ours = list.querySelectorAll(':scope > .glint-mod-line');
  for (let i = 0; i < ours.length - MAX_LINES; i++) ours[i]!.remove();
  while (list.firstElementChild?.classList.contains('glint-mod-line') && list.childElementCount > 1) {
    list.firstElementChild.remove();
  }
}

function scrollParent(el: Element): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight) return p;
  }
  return null;
}

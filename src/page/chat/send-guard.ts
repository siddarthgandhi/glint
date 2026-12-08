// Stops one chat message being sent twice.
//
// Twitch sometimes sends the same message twice for one Enter. Mods and VIPs
// then post it twice. Everyone else sees "message failed to send", because
// Twitch rejects identical messages within 30 s from non-mods. Glint drops
// a second send of the same text within DUPLICATE_WINDOW_MS, at the network
// layer, whatever caused it. It also logs which kind of duplicate it was, so
// the cause shows up in the console:
//   same nonce      -> Twitch's client resent the same message (a retry)
//   different nonce -> the input produced two sends (key or handler double-fire)
// Typing the same message again on purpose takes longer than the window, so
// deliberate repeats (for mods/VIPs) still go through.

import { getSettings } from '../config';
import { SEL } from '../twitch';
import { setSendFilter, type OutgoingChat } from './transport';

export const DUPLICATE_WINDOW_MS = 1500;

export interface Duplicate {
  afterMs: number;
  sameNonce: boolean;
}

/**
 * Remembers recent sends; returns details when `m` repeats one of them within
 * the window, else records it and returns null. Pure apart from `now`.
 */
export function createDuplicateFilter(windowMs = DUPLICATE_WINDOW_MS, now = () => Date.now()) {
  const recent = new Map<string, { at: number; nonce?: string }>();
  return (m: Pick<OutgoingChat, 'text' | 'nonce'>): Duplicate | null => {
    const t = now();
    for (const [k, v] of recent) if (t - v.at > windowMs) recent.delete(k);
    const key = m.text.trim();
    if (!key) return null;
    const prev = recent.get(key);
    if (prev) return { afterMs: t - prev.at, sameNonce: !!m.nonce && m.nonce === prev.nonce };
    recent.set(key, { at: t, nonce: m.nonce });
    return null;
  };
}

let lastEnterAt = 0;

export function startSendGuard() {
  const isDuplicate = createDuplicateFilter();
  setSendFilter((m) => {
    if (!getSettings().chat.sendGuard) return false;
    const dup = isDuplicate(m);
    if (!dup) return false;
    console.info('[glint] Blocked a duplicate chat message', {
      text: m.text,
      via: m.via,
      afterMs: dup.afterMs,
      msSinceEnter: Date.now() - lastEnterAt,
      cause: dup.sameNonce ? 'Twitch resent the same message' : 'one Enter produced two sends',
    });
    return true;
  });

  // Keyboard side: Enter that confirms an IME/autocorrect composition, or a
  // held-down Enter repeating, should never send.
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Enter' || e.shiftKey) return;
      if (!(e.target as Element | null)?.closest?.(SEL.chatInput)) return;
      if (!getSettings().chat.sendGuard) return;
      if (e.isComposing || e.keyCode === 229) {
        e.stopImmediatePropagation(); // let the composition finish, don't send
        return;
      }
      if (e.repeat) {
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }
      lastEnterAt = Date.now();
    },
    true,
  );
}

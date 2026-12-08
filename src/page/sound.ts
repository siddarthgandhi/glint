// Plays Glint's alert sounds on the Twitch page. Each kind of alert has its
// own cooldown, so a burst (a raid of monitored users, a mass ban) plays one
// sound instead of machine-gunning, while different alerts don't mute each other.

import { playSound } from '@/shared/sounds';

export type AlertKind = 'highlight' | 'lowTrust' | 'modAction';

const COOLDOWN_MS = 1200;
const lastPlayed = new Map<AlertKind, number>();
let ctx: AudioContext | null = null;

/** Whether an alert of `kind` may play at `now` (and records it). Exported for tests. */
export function takeTurn(kind: AlertKind, now = Date.now()): boolean {
  const last = lastPlayed.get(kind);
  if (last !== undefined && now - last < COOLDOWN_MS) return false;
  lastPlayed.set(kind, now);
  return true;
}

export function playAlert(kind: AlertKind, sound: string, volume: number) {
  if (!takeTurn(kind)) return;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    playSound(ctx, sound, volume);
  } catch {
    /* audio unavailable */
  }
}

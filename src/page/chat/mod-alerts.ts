// Sounds for moderators: when a monitored or restricted user chats, and when
// another mod (or AutoMod) takes a mod action. Twitch sends both only to mods,
// as live events (see transport.ts): `low_trust_user_new_message` and
// `moderation_action`. The mod action names who did it, so your own actions
// stay silent; a monitored user can't be you.

import { getSettings } from '../config';
import { getChannel, getCurrentUser } from '../twitch';
import { playAlert, type AlertKind } from '../sound';
import { onPubsubMessage, type PubsubMessage } from './transport';

/** Treatments Twitch gives "low trust" users; anything else isn't one. */
const LOW_TRUST = new Set(['ACTIVE_MONITORING', 'RESTRICTED']);

export interface Me {
  id?: string;
  login?: string;
}

/**
 * Which alert a pubsub event is, if any. Null for your own actions, other
 * channels' events, and anything else. Pure.
 */
export function alertFor(m: PubsubMessage, me: Me | null, channelId?: string): Exclude<AlertKind, 'highlight'> | null {
  const d = m.data;
  if (!d || typeof d !== 'object') return null;
  const login = me?.login?.toLowerCase();

  if (m.type === 'low_trust_user_new_message') {
    const user = d.low_trust_user;
    if (!LOW_TRUST.has(user?.treatment)) return null;
    if (channelId && user.channel_id && String(user.channel_id) !== channelId) return null;
    if (login && String(user.sender?.login ?? '').toLowerCase() === login) return null;
    return 'lowTrust';
  }

  if (m.type === 'moderation_action') {
    // Without knowing who you are, we can't tell your actions apart: stay quiet.
    if (!me?.id && !login) return null;
    if (me?.id && String(d.created_by_user_id ?? '') === me.id) return null;
    if (login && String(d.created_by ?? '').toLowerCase() === login) return null;
    return 'modAction';
  }
  return null;
}

export function startModAlerts() {
  onPubsubMessage((m) => {
    const s = getSettings().modAlerts;
    if (!s.lowTrust && !s.modActions) return;
    const user = getCurrentUser();
    const kind = alertFor(m, user, getChannel()?.id);
    if (kind === 'lowTrust' && s.lowTrust) playAlert(kind, s.lowTrustSound, s.volume);
    if (kind === 'modAction' && s.modActions) playAlert(kind, s.modActionSound, s.volume);
  });
}

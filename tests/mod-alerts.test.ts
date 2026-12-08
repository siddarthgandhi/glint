import { describe, expect, it } from 'vitest';
import { parsePubsubFrame } from '@/page/chat/transport';
import { alertFor } from '@/page/chat/mod-alerts';
import { takeTurn } from '@/page/sound';
import { SOUNDS, SOUND_NAMES, soundId, soundLength } from '@/shared/sounds';
import { DEFAULT_SETTINGS } from '@/shared/settings';

// Events in the shape Twitch's live sockets deliver them.
const hermes = (inner: unknown) =>
  JSON.stringify({ type: 'notification', notification: { subscription: { id: 's1' }, type: 'pubsub', pubsub: JSON.stringify(inner) } });
const legacy = (inner: unknown) =>
  JSON.stringify({ type: 'MESSAGE', data: { topic: 'low-trust-users.1.2', message: JSON.stringify(inner) } });

const lowTrust = (treatment: string, login = 'sus_user', channel = '100') => ({
  type: 'low_trust_user_new_message',
  data: {
    low_trust_user: { id: '9', channel_id: channel, treatment, sender: { login, display_name: login } },
    message_content: { text: 'hi' },
    message_id: 'm1',
  },
});
const modAction = (by: string, byId: string, action = 'timeout') => ({
  type: 'moderation_action',
  data: { moderation_action: action, created_by: by, created_by_user_id: byId, args: ['someone', '600'] },
});

const me = { id: '42', login: 'me_the_mod' };

describe("reading Twitch's live events", () => {
  it('unwraps Hermes and the older pubsub socket', () => {
    expect(parsePubsubFrame(hermes(lowTrust('RESTRICTED')))[0]?.type).toBe('low_trust_user_new_message');
    expect(parsePubsubFrame(legacy(modAction('mod2', '7')))[0]?.type).toBe('moderation_action');
  });

  it('ignores everything else', () => {
    expect(parsePubsubFrame(JSON.stringify({ type: 'welcome', welcome: { sessionId: 'x' } }))).toEqual([]);
    expect(parsePubsubFrame(JSON.stringify({ type: 'PONG' }))).toEqual([]);
    expect(parsePubsubFrame('not json')).toEqual([]);
    expect(parsePubsubFrame(JSON.stringify({ type: 'notification', notification: { type: 'pubsub', pubsub: '{bad' } }))).toEqual([]);
  });
});

describe('which events make a sound', () => {
  it('monitored and restricted users chatting', () => {
    expect(alertFor(lowTrust('ACTIVE_MONITORING'), me, '100')).toBe('lowTrust');
    expect(alertFor(lowTrust('RESTRICTED'), me, '100')).toBe('lowTrust');
    expect(alertFor(lowTrust('NONE'), me, '100')).toBeNull();
    expect(alertFor(lowTrust('RESTRICTED', 'sus_user', '200'), me, '100')).toBeNull(); // another channel
  });

  it("other mods' actions, never yours", () => {
    expect(alertFor(modAction('othermod', '7'), me)).toBe('modAction');
    expect(alertFor(modAction('me_the_mod', '42'), me)).toBeNull();
    expect(alertFor(modAction('Me_The_Mod', '?'), me)).toBeNull(); // by name, any case
    expect(alertFor(modAction('someone', '42'), me)).toBeNull(); // by id
    expect(alertFor(modAction('othermod', '7'), { login: 'me_the_mod' })).toBe('modAction');
  });

  it("stays quiet when it can't tell who you are", () => {
    expect(alertFor(modAction('othermod', '7'), null)).toBeNull();
  });

  it('ignores unrelated events', () => {
    expect(alertFor({ type: 'reward-redeemed', data: {} }, me)).toBeNull();
    expect(alertFor({ type: 'moderation_action', data: null }, me)).toBeNull();
  });

  it('plays once per burst, per kind of alert', () => {
    expect(takeTurn('modAction', 1_000)).toBe(true);
    expect(takeTurn('modAction', 1_500)).toBe(false);
    expect(takeTurn('lowTrust', 1_500)).toBe(true); // a different alert isn't muted
    expect(takeTurn('modAction', 2_300)).toBe(true);
  });
});

describe('sounds', () => {
  it('every sound has a name and notes', () => {
    for (const id of Object.keys(SOUNDS) as (keyof typeof SOUNDS)[]) {
      expect(SOUND_NAMES[id]).toBeTruthy();
      expect(soundLength(id)).toBeGreaterThan(0);
      expect(soundLength(id)).toBeLessThan(1.5);
    }
  });

  it('defaults are real sounds, and unknown ones fall back to the chime', () => {
    const { highlights, modAlerts } = DEFAULT_SETTINGS;
    for (const id of [highlights.tone, modAlerts.lowTrustSound, modAlerts.modActionSound]) expect(soundId(id)).toBe(id);
    expect(soundId('airhorn')).toBe('chime');
    expect(soundId(undefined)).toBe('chime');
  });
});

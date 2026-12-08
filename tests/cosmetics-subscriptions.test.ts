import { describe, expect, it, vi } from 'vitest';

// Record EventAPI (un)subscriptions instead of opening a socket.
const subs = new Set<string>();
vi.mock('@/page/emotes/seventv-events', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  subscribe: (type: string, c: { id: string }) => subs.add(`${type}:${c.id}`),
  unsubscribe: (type: string, c: { id: string }) => subs.delete(`${type}:${c.id}`),
  onDispatch: () => () => {},
  onSession: () => () => {},
}));

const { getSettings, saveSettings } = await import('@/page/config');
const { setCosmeticsChannel, startCosmetics } = await import('@/page/emotes/cosmetics');

const setCosmetics = (paints: boolean, personalEmotes: boolean) => {
  const s = getSettings();
  saveSettings({ ...s, cosmetics: { ...s.cosmetics, paints, personalEmotes } });
};

describe('cosmetics subscriptions', () => {
  it('follows the channel and the paint/personal-emote settings', () => {
    startCosmetics();
    setCosmeticsChannel('1');
    expect([...subs].sort()).toEqual(['cosmetic.*:1', 'emote_set.*:1', 'entitlement.*:1']);

    setCosmeticsChannel('2');
    expect([...subs].every((s) => s.endsWith(':2'))).toBe(true);

    setCosmetics(false, false); // both off: nothing to listen for
    expect(subs.size).toBe(0);

    setCosmetics(true, false); // back on: resubscribed to the same channel
    expect(subs.size).toBe(3);
    expect([...subs].every((s) => s.endsWith(':2'))).toBe(true);
  });
});

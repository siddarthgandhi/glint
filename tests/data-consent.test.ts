import { describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { DEFAULT_SETTINGS, type Settings } from '@/shared/settings';
import { isPresenceChange, syncPresenceWithConsent, withPresenceGrant } from '@/shared/data-consent';

const withPresence = (on: boolean): Settings => ({
  ...structuredClone(DEFAULT_SETTINGS),
  cosmetics: { ...DEFAULT_SETTINGS.cosmetics, sharePresence: on },
});

/** A stand-in for Firefox's permissions API with a data-collection grant. */
function fakePermissions(granted: boolean) {
  const added: ((p: { data_collection?: string[] }) => void)[] = [];
  const removed: typeof added = [];
  const api = {
    contains: vi.fn(async () => granted),
    request: vi.fn(async () => true),
    remove: vi.fn(async () => true),
    onAdded: { addListener: (fn: (typeof added)[number]) => added.push(fn) },
    onRemoved: { addListener: (fn: (typeof added)[number]) => removed.push(fn) },
  };
  Object.defineProperty(fakeBrowser, 'permissions', { value: api, configurable: true });
  return {
    grant: () => added.forEach((fn) => fn({ data_collection: ['personallyIdentifyingInfo'] })),
    revoke: () => removed.forEach((fn) => fn({ data_collection: ['personallyIdentifyingInfo'] })),
  };
}

/** Settings storage for syncPresenceWithConsent. */
function store(initial: Settings) {
  let value = initial;
  const save = vi.fn(async (s: Settings) => {
    value = s;
  });
  return { load: async () => value, save, current: () => value };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('withPresenceGrant', () => {
  it('sets "Share my presence" to the grant, leaving everything else', () => {
    const s = withPresence(true);
    expect(withPresenceGrant(s, true)).toBe(s);
    const off = withPresenceGrant(s, false);
    expect(off.cosmetics).toEqual({ ...s.cosmetics, sharePresence: false });
    expect(off.emotes).toBe(s.emotes);
  });
});

describe('isPresenceChange', () => {
  it('only reacts to the presence data, not other permission changes', () => {
    expect(isPresenceChange({ data_collection: ['personallyIdentifyingInfo'] })).toBe(true);
    expect(isPresenceChange({ data_collection: ['technicalAndInteraction'] })).toBe(false);
    expect(isPresenceChange({})).toBe(false);
  });
});

describe('syncPresenceWithConsent', () => {
  it('turns presence off at startup when Firefox has not allowed it (e.g. after updating)', async () => {
    fakePermissions(false);
    const s = store(withPresence(true));
    syncPresenceWithConsent(s.load, s.save);
    await flush();
    expect(s.current().cosmetics.sharePresence).toBe(false);
  });

  it("doesn't write settings that already match", async () => {
    fakePermissions(true);
    const s = store(withPresence(true));
    syncPresenceWithConsent(s.load, s.save);
    await flush();
    expect(s.save).not.toHaveBeenCalled();
  });

  it('follows grants and revocations made in about:addons', async () => {
    const perms = fakePermissions(false);
    const s = store(withPresence(false));
    syncPresenceWithConsent(s.load, s.save);
    await flush();
    perms.grant();
    await flush();
    expect(s.current().cosmetics.sharePresence).toBe(true);
    perms.revoke();
    await flush();
    expect(s.current().cosmetics.sharePresence).toBe(false);
  });
});

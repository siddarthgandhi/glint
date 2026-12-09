// Firefox's data consent for "Share my presence".
//
// Sharing your presence sends your Twitch user ID to 7TV (see
// page/emotes/cosmetics.ts). Firefox counts that as personally identifying
// data, so the Firefox build declares it as *optional* data collection
// (wxt.config.ts): it's off until you allow it, and you can revoke it in
// about:addons → Glint → Permissions and data.
//
// The setting and the browser's grant are kept equal: turning the setting on
// asks Firefox for the grant, turning it off gives the grant back, and the
// background script follows grants and revocations made in about:addons.
// Other browsers have no such consent, so the setting works on its own there.

import type { Settings } from './settings';

/** The data Firefox must allow before Glint shares your presence with 7TV. */
export const PRESENCE_DATA = ['personallyIdentifyingInfo'];

/** Whether this build has to ask the browser before sharing your presence. */
export const presenceNeedsConsent = import.meta.env.FIREFOX;

/** `browser.permissions` with Firefox's data_collection field (missing from the shared types). */
interface DataPermissions {
  data_collection?: string[];
}
interface PermissionsWithData {
  contains(p: DataPermissions): Promise<boolean>;
  request(p: DataPermissions): Promise<boolean>;
  remove(p: DataPermissions): Promise<boolean>;
  onAdded: { addListener(fn: (p: DataPermissions) => void): void };
  onRemoved: { addListener(fn: (p: DataPermissions) => void): void };
}
const permissions = () => browser.permissions as unknown as PermissionsWithData;

/** True if a permissions change event is about presence data. */
export const isPresenceChange = (p: DataPermissions) =>
  !!p.data_collection?.some((d) => PRESENCE_DATA.includes(d));

/** Settings with "Share my presence" set to what the browser has granted. */
export function withPresenceGrant(s: Settings, granted: boolean): Settings {
  if (s.cosmetics.sharePresence === granted) return s;
  return { ...s, cosmetics: { ...s.cosmetics, sharePresence: granted } };
}

export function hasPresenceConsent(): Promise<boolean> {
  return permissions().contains({ data_collection: PRESENCE_DATA });
}

/** Shows Firefox's prompt. Must run inside a click or change handler. */
export function requestPresenceConsent(): Promise<boolean> {
  return permissions()
    .request({ data_collection: PRESENCE_DATA })
    .catch(() => false);
}

export function revokePresenceConsent(): Promise<boolean> {
  return permissions()
    .remove({ data_collection: PRESENCE_DATA })
    .catch(() => false);
}

/**
 * Background script: keeps the stored setting equal to the grant, at startup
 * (installs and updates included) and whenever the grant changes.
 */
export function syncPresenceWithConsent(
  load: () => Promise<Settings>,
  save: (s: Settings) => Promise<void>,
) {
  const sync = async (granted?: boolean) => {
    const s = await load();
    const next = withPresenceGrant(s, granted ?? (await hasPresenceConsent()));
    if (next !== s) await save(next);
  };
  void sync().catch((err) => console.error('[glint] Presence consent check failed', err));
  permissions().onAdded.addListener((p) => {
    if (isPresenceChange(p)) void sync(true);
  });
  permissions().onRemoved.addListener((p) => {
    if (isPresenceChange(p)) void sync(false);
  });
}

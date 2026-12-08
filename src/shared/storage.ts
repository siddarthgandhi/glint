import { storage } from 'wxt/utils/storage';
import {
  DEFAULT_SETTINGS,
  DEFAULT_STATE,
  sanitize,
  type Settings,
  type State,
} from './settings';

export const settingsItem = storage.defineItem<Settings>('local:settings', {
  fallback: DEFAULT_SETTINGS,
});

export const stateItem = storage.defineItem<State>('local:state', {
  fallback: DEFAULT_STATE,
});

export async function loadSettings(): Promise<Settings> {
  return sanitize(DEFAULT_SETTINGS, await settingsItem.getValue());
}

export async function loadState(): Promise<State> {
  return sanitize(DEFAULT_STATE, await stateItem.getValue());
}

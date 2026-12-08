// Page-side copy of settings and state, kept in sync with extension storage
// through the content script.

import {
  FROM_CONTENT,
  listen,
  postToContent,
  type ContentToPage,
} from '@/shared/bridge';
import {
  DEFAULT_SETTINGS,
  DEFAULT_STATE,
  sanitize,
  type Settings,
  type State,
} from '@/shared/settings';

let settings: Settings = DEFAULT_SETTINGS;
let state: State = DEFAULT_STATE;
let loaded = false;
let stateLoaded = false;
const listeners = new Set<(s: Settings, prev: Settings) => void>();
const readyWaiters: (() => void)[] = [];

export const getSettings = () => settings;
export const getState = () => state;
/** True once saved state arrived from storage; before that, updateState would overwrite it with defaults. */
export const isStateLoaded = () => stateLoaded;

export function onSettings(fn: (s: Settings, prev: Settings) => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Resolves once the first settings arrive from storage. */
export function settingsReady(): Promise<void> {
  return loaded ? Promise.resolve() : new Promise((r) => readyWaiters.push(r));
}

export function saveSettings(next: Settings) {
  const prev = settings;
  settings = next;
  postToContent({ type: 'save-settings', settings: next });
  listeners.forEach((fn) => fn(settings, prev));
}

export function updateState(fn: (s: State) => State) {
  state = fn(state);
  postToContent({ type: 'save-state', state });
}

export function initConfig() {
  listen<ContentToPage>(FROM_CONTENT, (msg) => {
    if (msg.type === 'settings') {
      const prev = settings;
      settings = sanitize(DEFAULT_SETTINGS, msg.settings);
      if (!loaded) {
        loaded = true;
        readyWaiters.splice(0).forEach((r) => r());
      }
      listeners.forEach((fn) => fn(settings, prev));
    } else if (msg.type === 'state') {
      state = sanitize(DEFAULT_STATE, msg.state);
      stateLoaded = true;
    }
  });
  postToContent({ type: 'ready' });
}

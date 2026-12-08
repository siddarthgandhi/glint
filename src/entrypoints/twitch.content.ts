// Isolated-world content script. It owns extension storage and injects the
// page script (main-world.ts), which does the actual work inside Twitch's page.

import { injectScript } from 'wxt/utils/inject-script';
import {
  FROM_PAGE,
  listen,
  postToPage,
  type PageToContent,
} from '@/shared/bridge';
import {
  DEFAULT_SETTINGS,
  DEFAULT_STATE,
  sanitize,
} from '@/shared/settings';
import type { HistoryPage, HistoryRequest } from '@/shared/history';
import {
  loadSettings,
  loadState,
  settingsItem,
  stateItem,
} from '@/shared/storage';

/** Sends to the background script; null if it isn't reachable (e.g. extension reloaded). */
async function sendToBackground<T = unknown>(msg: HistoryRequest): Promise<T | null> {
  try {
    return (await browser.runtime.sendMessage(msg)) as T;
  } catch {
    return null;
  }
}

export default defineContentScript({
  matches: ['*://*.twitch.tv/*'],
  runAt: 'document_start',
  async main() {
    const push = async () => {
      postToPage({ type: 'settings', settings: await loadSettings() });
      postToPage({ type: 'state', state: await loadState() });
    };

    listen<PageToContent>(FROM_PAGE, (msg) => {
      switch (msg.type) {
        case 'ready':
          void push();
          break;
        case 'save-settings':
          void settingsItem.setValue(sanitize(DEFAULT_SETTINGS, msg.settings));
          break;
        case 'save-state':
          void stateItem.setValue(sanitize(DEFAULT_STATE, msg.state));
          break;
        // Chat history lives in the background script's database; the
        // background checks everything the page sends.
        case 'history-add':
          void sendToBackground({ type: 'history-add', ops: msg.ops });
          break;
        case 'open-settings':
          void browser.runtime.sendMessage({ type: 'open-settings' }).catch(() => {});
          break;
        case 'history-query':
          if (typeof msg.reqId !== 'number') break;
          void sendToBackground<HistoryPage>({ type: 'history-query', query: msg.query }).then((page) =>
            postToPage({ type: 'history-page', reqId: msg.reqId, page: page ?? { records: [], total: 0 } }),
          );
          break;
      }
    });

    // Changes made in the popup reach open Twitch tabs immediately.
    settingsItem.watch((value) =>
      postToPage({ type: 'settings', settings: sanitize(DEFAULT_SETTINGS, value) }),
    );

    await injectScript('/main-world.js', { keepInDom: false });
    void push();
  },
});

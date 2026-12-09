// Background script. It owns the saved chat history's IndexedDB database (in
// the extension's own storage, out of Twitch's reach) and answers the content
// script and the popup. It also opens the settings page when Twitch's tab asks
// (content scripts can't do that themselves). In Firefox it keeps "Share my
// presence" in step with the browser's data permission (shared/data-consent.ts).

import {
  applyHistoryOps,
  clearHistory,
  historyStats,
  pruneHistory,
  queryHistory,
  retentionDays,
  sanitizeOps,
  sanitizeQuery,
  type HistoryRequest,
} from '@/shared/history';
import { presenceNeedsConsent, syncPresenceWithConsent } from '@/shared/data-consent';
import { loadSettings, settingsItem } from '@/shared/storage';

const PRUNE_EVERY_MS = 6 * 3_600_000;
let lastPrune = 0;

/** Drops records past the retention setting. Runs at most every few hours. */
async function maybePrune() {
  if (Date.now() - lastPrune < PRUNE_EVERY_MS) return;
  lastPrune = Date.now();
  const { history } = await loadSettings();
  await pruneHistory(retentionDays(history.days));
}

async function handle(msg: HistoryRequest): Promise<unknown> {
  switch (msg.type) {
    case 'history-add':
      await applyHistoryOps(sanitizeOps(msg.ops));
      void maybePrune().catch((err) => console.error('[glint] Pruning history failed', err));
      return true;
    case 'history-query': {
      const q = sanitizeQuery(msg.query);
      return q ? queryHistory(q) : { records: [], total: 0 };
    }
    case 'history-stats':
      return historyStats();
    case 'history-clear':
      await clearHistory();
      return true;
  }
}

export default defineBackground(() => {
  browser.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    // Only our own content script and popup talk to us.
    if (sender.id !== browser.runtime.id) return false;
    if (msg?.type === 'open-settings') {
      void browser.runtime.openOptionsPage();
      return false;
    }
    if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string' || !msg.type.startsWith('history-')) {
      return false;
    }
    handle(msg as HistoryRequest).then(sendResponse, (err) => {
      console.error('[glint] History request failed', msg.type, err);
      sendResponse(null);
    });
    return true; // answering asynchronously
  });

  // A shorter retention setting takes effect right away.
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.settings) {
      lastPrune = 0;
      void maybePrune().catch(() => {});
    }
  });
  void maybePrune().catch(() => {});

  // Firefox: "Share my presence" follows the data permission in about:addons.
  if (presenceNeedsConsent) syncPresenceWithConsent(loadSettings, (s) => settingsItem.setValue(s));
});

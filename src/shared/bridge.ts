// Messages between the isolated content script (which can use extension
// storage) and the page script (which can reach Twitch's React internals).
// They travel over window.postMessage, so Twitch's own scripts can see them:
// never put anything secret in here, and always sanitize what you receive.

import type { HistoryOp, HistoryPage, HistoryQuery } from './history';
import type { Settings, State } from './settings';

export const FROM_CONTENT = 'glint:content';
export const FROM_PAGE = 'glint:page';

export type ContentToPage =
  | { type: 'settings'; settings: Settings }
  | { type: 'state'; state: State }
  /** Answer to a 'history-query' with the same reqId. */
  | { type: 'history-page'; reqId: number; page: HistoryPage };

export type PageToContent =
  | { type: 'ready' }
  | { type: 'save-settings'; settings: Settings }
  | { type: 'save-state'; state: State }
  /** New chat records to save (batched). */
  | { type: 'history-add'; ops: HistoryOp[] }
  | { type: 'history-query'; reqId: number; query: HistoryQuery }
  /** Open Glint's settings page (from the emote menu's gear button). */
  | { type: 'open-settings' };

export function postToPage(msg: ContentToPage) {
  window.postMessage({ source: FROM_CONTENT, msg }, window.location.origin);
}

export function postToContent(msg: PageToContent) {
  window.postMessage({ source: FROM_PAGE, msg }, window.location.origin);
}

export function listen<T>(source: string, handler: (msg: T) => void) {
  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    const data = event.data;
    if (!data || data.source !== source || typeof data.msg !== 'object') return;
    handler(data.msg as T);
  });
}

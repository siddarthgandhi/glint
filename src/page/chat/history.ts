// Page side of the saved chat history (see shared/history.ts).
//
// Records come from Twitch's IRC connection, which every viewer gets, logged
// in or not:
//   PRIVMSG   a chat message
//   CLEARCHAT someone was timed out or banned
//   CLEARMSG  a mod deleted one message
// They are batched and handed to the content script, which stores them in the
// background script's database. queryUserHistory() reads them back.

import { FROM_CONTENT, listen, postToContent, type ContentToPage } from '@/shared/bridge';
import type { HistoryOp, HistoryPage, HistoryQuery } from '@/shared/history';
import { getSettings } from '../config';
import { onIrcMessage } from './transport';
import type { IrcMessage } from './irc';

const FLUSH_MS = 2000;
const FLUSH_AT = 200;

/** What one IRC message means for the history, if anything. Pure. */
export function historyOpFrom(m: IrcMessage, now = Date.now()): HistoryOp | null {
  const t = m.tags;
  const ts = Number(t['tmi-sent-ts']) || now;
  switch (m.command) {
    case 'PRIVMSG': {
      const login = m.prefix.split('!')[0] ?? '';
      if (!t.id || !t['room-id'] || !t['user-id'] || !login || !m.trailing) return null;
      // "/me waves" arrives as "\u0001ACTION waves\u0001".
      const action = /^\u0001ACTION (.*)\u0001$/.exec(m.trailing);
      return {
        op: 'add',
        record: {
          id: t.id,
          channelId: t['room-id'],
          userId: t['user-id'],
          login,
          displayName: t['display-name'] || login,
          ts,
          kind: 'msg',
          text: action ? action[1]! : m.trailing,
          ...(t.emotes ? { emotes: t.emotes } : {}),
          ...(action ? { action: true } : {}),
        },
      };
    }
    case 'CLEARCHAT': {
      const login = m.trailing.trim();
      const userId = t['target-user-id'];
      const channelId = t['room-id'];
      if (!login || !userId || !channelId) return null; // a full chat clear
      const duration = Number(t['ban-duration']);
      const timeout = !!t['ban-duration'] && duration > 0;
      return {
        op: 'add',
        record: {
          id: `${channelId}:${userId}:${timeout ? 't' : 'b'}:${ts}`,
          channelId,
          userId,
          login,
          displayName: login,
          ts,
          kind: timeout ? 'timeout' : 'ban',
          ...(timeout ? { duration } : {}),
        },
      };
    }
    case 'CLEARMSG':
      return t['target-msg-id'] ? { op: 'delete', id: t['target-msg-id'] } : null;
  }
  return null;
}

const opListeners = new Set<(op: HistoryOp) => void>();

/** Every record as it is captured (the open user card uses this to stay live). */
export function onHistoryOp(fn: (op: HistoryOp) => void) {
  opListeners.add(fn);
  return () => opListeners.delete(fn);
}

let pending: HistoryOp[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

function flush() {
  if (timer) clearTimeout(timer);
  timer = null;
  if (!pending.length) return;
  postToContent({ type: 'history-add', ops: pending });
  pending = [];
}

export function startHistory() {
  onIrcMessage((m) => {
    if (!getSettings().history.enabled) return;
    const op = historyOpFrom(m);
    if (!op) return;
    opListeners.forEach((fn) => fn(op));
    pending.push(op);
    if (pending.length >= FLUSH_AT) flush();
    else timer ??= setTimeout(flush, FLUSH_MS);
  });
  // Don't lose the last couple of seconds when the tab closes or navigates.
  window.addEventListener('pagehide', flush);

  listen<ContentToPage>(FROM_CONTENT, (msg) => {
    if (msg.type !== 'history-page') return;
    waiting.get(msg.reqId)?.(msg.page);
    waiting.delete(msg.reqId);
  });
}

// ------------------------------------------------------------------ queries

let nextReq = 1;
const waiting = new Map<number, (page: HistoryPage) => void>();

/** One person's saved records in a channel, oldest first. */
export function queryUserHistory(query: HistoryQuery): Promise<HistoryPage> {
  flush(); // include what was said just now
  const reqId = nextReq++;
  return new Promise((resolve) => {
    waiting.set(reqId, resolve);
    postToContent({ type: 'history-query', reqId, query });
    setTimeout(() => {
      if (waiting.delete(reqId)) resolve({ records: [], total: 0 });
    }, 5000);
  });
}

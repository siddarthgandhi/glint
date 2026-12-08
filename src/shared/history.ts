// Saved chat history: what people said, and when they were timed out or
// banned, in the channels you watch. It is shown on Twitch's user card for
// people you're not a mod for, where Twitch shows nothing.
//
// Records live in IndexedDB in the extension's own storage (the background
// script), not in twitch.tv's storage, so Twitch's scripts can't read them and
// clearing Twitch's site data doesn't wipe them. Nothing leaves the browser.
//
// The page sends records through the content script, and anything the page
// sends could be forged by another script on twitch.tv, so everything is
// checked here with sanitizeOps / sanitizeQuery before it is stored.

export type HistoryKind = 'msg' | 'timeout' | 'ban';

export interface HistoryRecord {
  /** Twitch's message id, or a made-up id for timeouts/bans. */
  id: string;
  channelId: string;
  userId: string;
  /** Lowercase login; the user card only gives us this. */
  login: string;
  displayName: string;
  /** Milliseconds since 1970, from Twitch's tmi-sent-ts. */
  ts: number;
  kind: HistoryKind;
  /** Message text (kind 'msg'). */
  text?: string;
  /** Twitch's `emotes` tag, "id:0-4,6-10/id2:12-15", to draw Twitch emotes later. */
  emotes?: string;
  /** A /me message. */
  action?: boolean;
  /** Timeout length in seconds (kind 'timeout'). */
  duration?: number;
  /** A mod deleted this message. */
  deleted?: boolean;
}

export type HistoryOp =
  | { op: 'add'; record: HistoryRecord }
  /** A mod deleted one message (CLEARMSG). */
  | { op: 'delete'; id: string };

export interface HistoryQuery {
  channelId: string;
  login: string;
  /** Only records older than this (for "load older"). */
  before?: number;
  limit: number;
}

export interface HistoryPage {
  /** Oldest first. */
  records: HistoryRecord[];
  /** Everything saved for this person in this channel. */
  total: number;
}

export const HISTORY_PAGE_SIZE = 50;
/** Retention choices offered in the popup, in days. */
export const RETENTION_DAYS = [7, 30, 90, 365] as const;
/** Hard cap so a browser left on busy channels for months doesn't grow forever. */
export const MAX_RECORDS = 500_000;

// ------------------------------------------------------------------ checks

const ID = /^[\w:-]{1,80}$/;
const NUM_ID = /^\d{1,20}$/;
const LOGIN = /^\w{1,25}$/;
const EMOTES = /^[\w:,/-]{0,2000}$/;

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : undefined);

/** A record as the page sent it, or null if anything about it is off. */
export function sanitizeRecord(input: unknown): HistoryRecord | null {
  if (!input || typeof input !== 'object') return null;
  const r = input as Record<string, unknown>;
  const kind = r.kind;
  if (kind !== 'msg' && kind !== 'timeout' && kind !== 'ban') return null;
  const id = str(r.id, 80);
  const channelId = str(r.channelId, 20);
  const userId = str(r.userId, 20);
  const login = str(r.login, 25)?.toLowerCase();
  const ts = r.ts;
  if (!id || !ID.test(id) || !channelId || !NUM_ID.test(channelId)) return null;
  if (!userId || !NUM_ID.test(userId) || !login || !LOGIN.test(login)) return null;
  if (typeof ts !== 'number' || !Number.isFinite(ts) || ts <= 0) return null;

  const out: HistoryRecord = {
    id,
    channelId,
    userId,
    login,
    displayName: str(r.displayName, 50) || login,
    ts: Math.round(ts),
    kind,
  };
  if (kind === 'msg') {
    const text = str(r.text, 1000);
    if (!text) return null;
    out.text = text;
    const emotes = str(r.emotes, 2000);
    if (emotes && EMOTES.test(emotes)) out.emotes = emotes;
    if (r.action === true) out.action = true;
    if (r.deleted === true) out.deleted = true;
  } else if (kind === 'timeout') {
    const d = r.duration;
    if (typeof d !== 'number' || !Number.isFinite(d) || d <= 0) return null;
    out.duration = Math.round(d);
  }
  return out;
}

export function sanitizeOps(input: unknown): HistoryOp[] {
  if (!Array.isArray(input)) return [];
  const out: HistoryOp[] = [];
  for (const raw of input.slice(0, 1000)) {
    const o = raw as { op?: unknown; record?: unknown; id?: unknown } | null;
    if (o?.op === 'add') {
      const record = sanitizeRecord(o.record);
      if (record) out.push({ op: 'add', record });
    } else if (o?.op === 'delete' && typeof o.id === 'string' && ID.test(o.id)) {
      out.push({ op: 'delete', id: o.id });
    }
  }
  return out;
}

export function sanitizeQuery(input: unknown): HistoryQuery | null {
  if (!input || typeof input !== 'object') return null;
  const q = input as Record<string, unknown>;
  const channelId = str(q.channelId, 20);
  const login = str(q.login, 25)?.toLowerCase();
  if (!channelId || !NUM_ID.test(channelId) || !login || !LOGIN.test(login)) return null;
  const limit = typeof q.limit === 'number' && q.limit > 0 ? Math.min(Math.floor(q.limit), 200) : HISTORY_PAGE_SIZE;
  const before = typeof q.before === 'number' && Number.isFinite(q.before) ? q.before : undefined;
  return { channelId, login, before, limit };
}

/** The retention setting, snapped to one of the offered choices. */
export function retentionDays(days: number): number {
  return RETENTION_DAYS.includes(days as (typeof RETENTION_DAYS)[number]) ? days : 30;
}

// ------------------------------------------------------------------ store

const DB_NAME = 'glint-history';
const STORE = 'records';
const BY_USER = 'byUser'; // [channelId, login, ts]
const BY_TS = 'byTs';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const store = req.result.createObjectStore(STORE, { keyPath: 'id' });
      store.createIndex(BY_USER, ['channelId', 'login', 'ts']);
      store.createIndex(BY_TS, 'ts');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error);
    };
  });
  return dbPromise;
}

/** Closes the database (tests use this between runs). */
export async function closeHistoryDb() {
  const db = await dbPromise?.catch(() => null);
  db?.close();
  dbPromise = null;
}

const done = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = tx.onabort = () => reject(tx.error);
  });

const result = <T>(req: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

/**
 * Stores new records and marks deleted messages, in order. Re-adding a record
 * with the same id (two tabs on one channel) just overwrites it, but keeps a
 * "deleted" mark it already had.
 */
export async function applyHistoryOps(ops: HistoryOp[]) {
  if (!ops.length) return;
  const db = await openDb();
  const tx = db.transaction(STORE, 'readwrite');
  const store = tx.objectStore(STORE);
  for (const o of ops) {
    if (o.op === 'add') {
      const rec = o.record;
      store.get(rec.id).onsuccess = (e) => {
        const prev = (e.target as IDBRequest<HistoryRecord | undefined>).result;
        store.put(prev?.deleted ? { ...rec, deleted: true } : rec);
      };
    } else {
      store.get(o.id).onsuccess = (e) => {
        const prev = (e.target as IDBRequest<HistoryRecord | undefined>).result;
        if (prev && !prev.deleted) store.put({ ...prev, deleted: true });
      };
    }
  }
  await done(tx);
}

/** One person's records in one channel, newest page first, returned oldest first. */
export async function queryHistory(q: HistoryQuery): Promise<HistoryPage> {
  const db = await openDb();
  const tx = db.transaction(STORE, 'readonly');
  const index = tx.objectStore(STORE).index(BY_USER);
  const all = IDBKeyRange.bound([q.channelId, q.login, -Infinity], [q.channelId, q.login, Infinity]);
  const range =
    q.before === undefined
      ? all
      : IDBKeyRange.bound([q.channelId, q.login, -Infinity], [q.channelId, q.login, q.before], false, true);

  const total = result(index.count(all));
  const records: HistoryRecord[] = [];
  await new Promise<void>((resolve, reject) => {
    const req = index.openCursor(range, 'prev');
    req.onsuccess = () => {
      const cur = req.result;
      if (!cur || records.length >= q.limit) return resolve();
      records.push(cur.value as HistoryRecord);
      cur.continue();
    };
    req.onerror = () => reject(req.error);
  });
  return { records: records.reverse(), total: await total };
}

/** How many records are saved, and since when (for the popup). */
export async function historyStats(): Promise<{ count: number; oldest: number | null }> {
  const db = await openDb();
  const tx = db.transaction(STORE, 'readonly');
  const store = tx.objectStore(STORE);
  const count = await result(store.count());
  const first = await result(store.index(BY_TS).openCursor());
  return { count, oldest: first ? (first.value as HistoryRecord).ts : null };
}

export async function clearHistory() {
  const db = await openDb();
  const tx = db.transaction(STORE, 'readwrite');
  tx.objectStore(STORE).clear();
  await done(tx);
}

/**
 * Deletes records older than `days`, then the oldest beyond `maxRecords`.
 * Returns how many were removed.
 */
export async function pruneHistory(days: number, now = Date.now(), maxRecords = MAX_RECORDS): Promise<number> {
  const db = await openDb();
  const tx = db.transaction(STORE, 'readwrite');
  const store = tx.objectStore(STORE);
  const index = store.index(BY_TS);
  const cutoff = now - days * 86_400_000;
  let removed = 0;

  const count = await result(store.count());
  let excess = Math.max(0, count - maxRecords);
  await new Promise<void>((resolve, reject) => {
    const req = index.openCursor();
    req.onsuccess = () => {
      const cur = req.result;
      if (!cur) return resolve();
      const old = (cur.value as HistoryRecord).ts < cutoff;
      if (!old && excess <= 0) return resolve();
      cur.delete();
      removed++;
      excess--; // any deletion brings the total down
      cur.continue();
    };
    req.onerror = () => reject(req.error);
  });
  await done(tx);
  return removed;
}

// ------------------------------------------------------------------ messages

/** Messages to the background script, from the content script or the popup. */
export type HistoryRequest =
  | { type: 'history-add'; ops: HistoryOp[] }
  | { type: 'history-query'; query: HistoryQuery }
  | { type: 'history-stats' }
  | { type: 'history-clear' };

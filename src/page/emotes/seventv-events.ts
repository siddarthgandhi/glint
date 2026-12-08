// One shared connection to 7TV's EventAPI (wss://events.7tv.io/v3).
// Used for live channel emote updates and for cosmetics (paints, personal
// emotes). Subscriptions survive reconnects.

/* eslint-disable @typescript-eslint/no-explicit-any */

type Condition = Record<string, string>;
type DispatchHandler = (type: string, body: any) => void;

const OP = { DISPATCH: 0, HELLO: 1, RECONNECT: 4, SUBSCRIBE: 35, UNSUBSCRIBE: 36 } as const;

const subs = new Map<string, { type: string; condition: Condition }>();
const handlers = new Set<DispatchHandler>();
const helloWaiters = new Set<(sessionId: string) => void>();
let ws: WebSocket | null = null;
let sessionId: string | null = null;
let retryMs = 2_000;
let retryTimer: ReturnType<typeof setTimeout> | undefined;

const keyOf = (type: string, condition: Condition) => `${type}|${JSON.stringify(condition)}`;

function send(op: number, d: unknown) {
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ op, d }));
}

function connect() {
  if (ws || !subs.size) return;
  const socket = new WebSocket('wss://events.7tv.io/v3');
  ws = socket;
  socket.onmessage = (ev) => {
    let msg: any;
    try {
      msg = JSON.parse(ev.data);
    } catch {
      return;
    }
    if (msg.op === OP.HELLO) {
      retryMs = 2_000;
      sessionId = msg.d?.session_id ?? null;
      for (const s of subs.values()) send(OP.SUBSCRIBE, s);
      if (sessionId) helloWaiters.forEach((fn) => fn(sessionId!));
    } else if (msg.op === OP.DISPATCH && msg.d?.type) {
      handlers.forEach((fn) => fn(msg.d.type, msg.d.body));
    } else if (msg.op === OP.RECONNECT) {
      socket.close();
    }
  };
  socket.onclose = () => {
    if (ws === socket) ws = null;
    sessionId = null;
    clearTimeout(retryTimer);
    if (subs.size) retryTimer = setTimeout(connect, retryMs);
    retryMs = Math.min(retryMs * 2, 60_000);
  };
}

export function subscribe(type: string, condition: Condition) {
  const key = keyOf(type, condition);
  if (subs.has(key)) return;
  subs.set(key, { type, condition });
  if (ws) send(OP.SUBSCRIBE, { type, condition });
  else connect();
}

export function unsubscribe(type: string, condition: Condition) {
  if (!subs.delete(keyOf(type, condition))) return;
  send(OP.UNSUBSCRIBE, { type, condition });
}

/** Called for every dispatched event; filter by `type` and `body.id`. */
export function onDispatch(fn: DispatchHandler) {
  handlers.add(fn);
  return () => handlers.delete(fn);
}

/** Calls `fn` with the session id now (if connected) and after every reconnect. */
export function onSession(fn: (sessionId: string) => void) {
  helloWaiters.add(fn);
  if (sessionId) fn(sessionId);
  return () => helloWaiters.delete(fn);
}

/**
 * Applies an `emote_set.update` body (pushed/pulled/updated emotes) to a list.
 * Pure, for unit tests. `convert` turns a 7TV active-emote object into ours.
 */
export function applyEmoteSetChanges<T extends { id: string }>(
  list: T[],
  body: any,
  convert: (raw: any) => T | null,
): T[] {
  let out = list;
  for (const c of body?.pulled ?? []) {
    if (c.key === 'emotes') out = out.filter((e) => e.id !== c.old_value?.id);
  }
  for (const c of body?.pushed ?? []) {
    if (c.key !== 'emotes') continue;
    const e = convert(c.value);
    if (e) out = [...out.filter((x) => x.id !== e.id), e];
  }
  for (const c of body?.updated ?? []) {
    if (c.key !== 'emotes') continue;
    const e = convert(c.value);
    if (e) out = out.map((x) => (x.id === c.old_value?.id ? e : x));
  }
  return out;
}

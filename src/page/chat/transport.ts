// Taps into how Twitch's chat talks to its servers:
//   receiving: the IRC WebSocket (wss://irc-ws.chat.twitch.tv), which carries
//              CLEARCHAT (timeouts/bans) even for non-mods;
//   pubsub:    Twitch's live-event sockets (Hermes, wss://hermes.twitch.tv,
//              and the older wss://pubsub-edge.twitch.tv). For mods these
//              carry monitored/restricted users' messages and mod actions;
//   sending:   the GQL mutation `sendChatMessage` (current Twitch), or a
//              PRIVMSG on the IRC socket (older path, still in Twitch's code).
// installTransportHooks() must run before Twitch opens its socket, so
// main-world.ts calls it first thing. The send-path hooks look at chat
// messages only and pass every other request through untouched.

/* eslint-disable @typescript-eslint/no-explicit-any */

import { parseIrcFrame, parseIrcLine, type IrcMessage } from './irc';

export interface OutgoingChat {
  text: string;
  /** Channel id (GQL) or login (IRC). */
  channel: string;
  /** Twitch's per-message id; a resend of the same message reuses it. */
  nonce?: string;
  via: 'gql' | 'irc';
}

/** Return true to drop the message (it's a duplicate). */
export type SendFilter = (m: OutgoingChat) => boolean;

const IRC_HOST = 'irc-ws.chat.twitch.tv';
const PUBSUB_HOSTS = ['hermes.twitch.tv', 'pubsub-edge.twitch.tv'];

/** One pubsub event, as Twitch's own code receives it: `{type, data}`. */
export interface PubsubMessage {
  type: string;
  data: any;
}
const GQL_URL = 'https://gql.twitch.tv/gql';

const ircListeners = new Set<(m: IrcMessage) => void>();
const pubsubListeners = new Set<(m: PubsubMessage) => void>();
const tapped = new WeakSet<WebSocket>();
let sendFilter: SendFilter | null = null;
/** Message text -> the response of its last GQL send (null if it failed). */
const gqlResponses = new Map<string, Promise<Response | null>>();

export function onIrcMessage(fn: (m: IrcMessage) => void) {
  ircListeners.add(fn);
  return () => ircListeners.delete(fn);
}

export function onPubsubMessage(fn: (m: PubsubMessage) => void) {
  pubsubListeners.add(fn);
  return () => pubsubListeners.delete(fn);
}

/**
 * The pubsub events in one socket frame. Hermes wraps each in
 * {type: 'notification', notification: {type: 'pubsub', pubsub: '<json>'}};
 * the older socket in {type: 'MESSAGE', data: {topic, message: '<json>'}}. Pure.
 */
export function parsePubsubFrame(frame: string): PubsubMessage[] {
  let outer: any;
  try {
    outer = JSON.parse(frame);
  } catch {
    return [];
  }
  let inner: unknown;
  if (outer?.type === 'notification' && outer.notification?.type === 'pubsub') inner = outer.notification.pubsub;
  else if (outer?.type === 'MESSAGE') inner = outer.data?.message;
  else return [];
  if (typeof inner === 'string') {
    try {
      inner = JSON.parse(inner);
    } catch {
      return [];
    }
  }
  const m = inner as PubsubMessage | null;
  return m && typeof m === 'object' && typeof m.type === 'string' ? [m] : [];
}

export function setSendFilter(fn: SendFilter | null) {
  sendFilter = fn;
}

const sendListeners = new Set<(m: OutgoingChat) => void>();

/** Calls `fn` for every chat message that goes out (not ones the send filter drops). */
export function onChatSend(fn: (m: OutgoingChat) => void) {
  sendListeners.add(fn);
  return () => sendListeners.delete(fn);
}

function notifySent(m: OutgoingChat) {
  sendListeners.forEach((fn) => {
    try {
      fn(m);
    } catch (err) {
      console.error('[glint] send listener failed', err);
    }
  });
}

/** Whether outgoing chat needs looking at (a filter or a listener). */
const watchingSends = () => !!sendFilter || sendListeners.size > 0;

const isIrc = (ws: WebSocket) => typeof ws.url === 'string' && ws.url.includes(IRC_HOST);
const isPubsub = (ws: WebSocket) => typeof ws.url === 'string' && PUBSUB_HOSTS.some((h) => ws.url.includes(h));

function tap(ws: WebSocket) {
  if (tapped.has(ws)) return;
  if (isPubsub(ws)) {
    tapped.add(ws);
    ws.addEventListener('message', (ev) => {
      if (typeof ev.data !== 'string' || !pubsubListeners.size) return;
      for (const m of parsePubsubFrame(ev.data)) {
        pubsubListeners.forEach((fn) => {
          try {
            fn(m);
          } catch (err) {
            console.error('[glint] pubsub listener failed', err);
          }
        });
      }
    });
    return;
  }
  if (!isIrc(ws)) return;
  tapped.add(ws);
  ws.addEventListener('message', (ev) => {
    if (typeof ev.data !== 'string' || !ircListeners.size) return;
    for (const m of parseIrcFrame(ev.data)) {
      ircListeners.forEach((fn) => {
        try {
          fn(m);
        } catch (err) {
          console.error('[glint] IRC listener failed', err);
        }
      });
    }
  });
}

let installed = false;

export function installTransportHooks() {
  if (installed) return;
  installed = true;

  // New sockets: tap at creation. A Proxy keeps `instanceof WebSocket` working.
  window.WebSocket = new Proxy(window.WebSocket, {
    construct(target, args, newTarget) {
      const ws = Reflect.construct(target, args, newTarget) as WebSocket;
      tap(ws);
      return ws;
    },
  });

  // Sockets opened before we loaded get tapped on their next send (JOIN,
  // PING, ...). Outgoing PRIVMSGs go through the send filter.
  const send = WebSocket.prototype.send;
  WebSocket.prototype.send = function (this: WebSocket, data) {
    if (isPubsub(this)) tap(this);
    if (isIrc(this)) {
      tap(this);
      if (typeof data === 'string' && watchingSends()) {
        const kept = data.split('\r\n').filter((line) => {
          const m = line && parseIrcLine(line);
          if (!m || m.command !== 'PRIVMSG') return true;
          const msg: OutgoingChat = {
            text: m.trailing,
            channel: (m.params[0] ?? '').replace(/^#/, ''),
            nonce: m.tags['client-nonce'],
            via: 'irc',
          };
          if (sendFilter?.(msg)) return false;
          notifySent(msg);
          return true;
        });
        if (!kept.some(Boolean)) return;
        data = kept.join('\r\n');
      }
    }
    return send.call(this, data);
  };

  const fetch = window.fetch;
  window.fetch = function (input: RequestInfo | URL, init?: RequestInit) {
    const msg = watchingSends() ? gqlChatMessage(input, init) : null;
    if (!msg) return fetch.call(this, input, init);
    return sendGql(msg, () => fetch.call(window, input, init));
  };
}

/**
 * A duplicate gets the first send's response, so Twitch's UI treats it as
 * sent. If the first send failed, the "duplicate" is a real retry: send it.
 */
async function sendGql(msg: OutgoingChat, doFetch: () => Promise<Response>): Promise<Response> {
  if (sendFilter?.(msg)) {
    const first = await gqlResponses.get(msg.text);
    if (first) return first.clone();
  }
  notifySent(msg);
  const res = doFetch();
  gqlResponses.set(
    msg.text,
    res.then(
      (r) => (r.ok ? r.clone() : null),
      () => null,
    ),
  );
  if (gqlResponses.size > 20) gqlResponses.delete(gqlResponses.keys().next().value!);
  return res;
}

/** The chat message in a GQL request, if it is a single `sendChatMessage`. Pure. */
export function gqlChatMessage(input: RequestInfo | URL, init?: RequestInit): OutgoingChat | null {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (!url.startsWith(GQL_URL) || typeof init?.body !== 'string') return null;
  if (!init.body.includes('sendChatMessage')) return null;
  let body: unknown;
  try {
    body = JSON.parse(init.body);
  } catch {
    return null;
  }
  const ops = Array.isArray(body) ? body : [body];
  if (ops.length !== 1) return null;
  const op = ops[0] as { operationName?: string; variables?: { input?: Record<string, unknown> } };
  const v = op?.variables?.input;
  if (op?.operationName !== 'sendChatMessage' || typeof v?.message !== 'string') return null;
  return {
    text: v.message,
    channel: String(v.channelID ?? ''),
    nonce: typeof v.nonce === 'string' ? v.nonce : undefined,
    via: 'gql',
  };
}

// Watches Twitch chat and decorates each message: emotes, 7TV paints and
// personal emotes, first-time chatters, keyword highlights and deleted messages.

import { getSettings, getState, isStateLoaded, onSettings, updateState } from '../config';
import { h } from '../dom';
import { emoteVersion, ffzEmotesFor, onEmotesChanged, setChannel } from '../emotes/store';
import { setEffects, type Effect } from '../emotes/effects';
import {
  cosmeticsVersion,
  onCosmeticsChanged,
  paintFor,
  personalEmotesFor,
  sendPresence,
  setCosmeticsChannel,
} from '../emotes/cosmetics';
import {
  SEL,
  getChannel,
  getChatContainer,
  getChatLineProps,
  noteMyBadges,
  noteRoom,
  getCurrentUser,
  type ChatLineProps,
} from '../twitch';
import { clearChatters, matchesKeyword, noteChatter } from './highlights';
import { applyBlocked, blockedMode } from './blocked';
import { playAlert } from '../sound';
import type { Emote } from '../emotes/providers';
import { renderFragment, renderParts } from './render';
import { onIrcMessage } from './transport';
import { applyModMenu } from '../ui/mod-menu';
import { lastStrike, strikeLabel } from './mod-actions';

interface LineInfo {
  first: boolean;
  own: boolean;
  text: string;
}
const info = new WeakMap<Element, LineInfo>();

let container: Element | null = null;
let observer: MutationObserver | null = null;
let channelId: string | null = null;

export function startChat() {
  // Learn channel ids from the chat connection (a fallback for getChannel).
  onIrcMessage((m) => {
    if (m.command === 'ROOMSTATE' && m.tags['room-id']) noteRoom((m.params[0] ?? '').replace(/^#/, ''), m.tags['room-id']);
    // Your badges in this channel (for your sub tier: GIFs need Tier 2 or 3).
    if (m.command === 'USERSTATE') noteMyBadges((m.params[0] ?? '').replace(/^#/, ''), m.tags.badges ?? '');
  });
  setInterval(check, 1000);
  check();
  // If chat or its channel can't be found, say so: that's what to report when
  // Twitch changes a page (or a layout like Mod View differs).
  setTimeout(() => {
    if (!container) console.warn('[glint] No chat list found on this page.');
    else if (!channelId) console.warn("[glint] Found chat, but not which channel it's for.");
  }, 15_000);
  onEmotesChanged(reprocessAll);
  onCosmeticsChanged(reprocessAll);
  onSettings(reprocessAll);
}

/** Finds the chat list (it is replaced when you change channel) and the channel id. */
function check() {
  const c = getChatContainer();
  if (c !== container) {
    observer?.disconnect();
    observer = null;
    container = c;
    clearChatters();
    if (c) {
      observer = new MutationObserver(onMutations);
      observer.observe(c, { childList: true, subtree: true });
      reprocessAll();
    }
  }
  const channel = getChannel();
  if (channel) {
    if (channel.id !== channelId) {
      channelId = channel.id;
      console.info(`[glint] Chat for ${channel.login ?? 'channel'} (${channel.id})`);
    }
    void setChannel(channel.id);
    setCosmeticsChannel(channel.id);
  }
  rememberMe();
}

/** Saves who you're logged in as, so settings can show your name on the {me} keyword. */
function rememberMe() {
  const user = getCurrentUser();
  if (!user?.login || !isStateLoaded()) return;
  const { me } = getState();
  if (me.login === user.login && me.displayName === user.displayName) return;
  updateState((s) => ({ ...s, me: { login: user.login, displayName: user.displayName } }));
}

function onMutations(records: MutationRecord[]) {
  const lines = new Set<Element>();
  const notices = new Set<Element>();
  const collect = (el: Element, sel: string, into: Set<Element>) => {
    const inside = el.closest?.(sel);
    if (inside) into.add(inside);
    else el.querySelectorAll?.(sel).forEach((l) => into.add(l));
  };
  for (const r of records) {
    const target = r.target as Element;
    const inLine = target.closest?.(SEL.chatLine);
    if (inLine) lines.add(inLine);
    const inNotice = target.closest?.(SEL.noticeLine);
    if (inNotice) notices.add(inNotice);
    r.addedNodes.forEach((n) => {
      if (!(n instanceof Element)) return;
      collect(n, SEL.chatLine, lines);
      collect(n, SEL.noticeLine, notices);
    });
  }
  lines.forEach(processLine);
  notices.forEach(processNotice);
  // Drop the mutation records our own changes just produced.
  observer?.takeRecords();
}

function reprocessAll() {
  container?.querySelectorAll(SEL.chatLine).forEach(processLine);
  container?.querySelectorAll(SEL.noticeLine).forEach(processNotice);
  observer?.takeRecords();
}

/** Sub/gift/raid notices: only the mod button (Twitch puts mod icons on them too). */
function processNotice(notice: Element) {
  applyModMenu(notice.parentElement ?? notice);
}

function processLine(line: Element) {
  const props = getChatLineProps(line);
  if (!props) return;
  const s = getSettings();

  let li = info.get(line);
  if (!li) {
    li = firstSeen(line, props);
    info.set(line, li);
  }

  // Twitch may rewrite className when a line re-renders, so re-apply every time.
  line.classList.add('glint-line');
  line.classList.toggle('glint-first', li.first && s.firstTime.enabled);
  const blocked = blockedMode(li.text, li.own);
  line.classList.toggle('glint-highlight', !li.own && !blocked && matchesKeyword(li.text));

  const userId = props.message.user?.userID;
  applyPaint(line, userId);
  processFragments(line, userId, props.message.user?.userLogin);
  processDeleted(line, props);
  applyBlocked(line, blocked);
  applyModMenu(line);
}

/** Puts the sender's 7TV paint (gradient name color) on their display name. */
function applyPaint(line: Element, userId: string | undefined) {
  const name = line.querySelector<HTMLElement>(SEL.displayName);
  if (!name) return;
  const paint = paintFor(userId);
  if (paint) {
    name.classList.add('glint-paint');
    name.dataset.glintPaint = paint;
  } else if (name.dataset.glintPaint) {
    name.classList.remove('glint-paint');
    delete name.dataset.glintPaint;
  }
}

function firstSeen(line: Element, props: ChatLineProps): LineInfo {
  const msg = props.message;
  const s = getSettings();
  noteChatter(msg.user?.userLogin, msg.user?.userDisplayName);

  const me = props.currentUserLogin ?? getCurrentUser()?.login;
  const own = !!me && msg.user?.userLogin === me;
  const text = msg.messageBody ?? line.textContent ?? '';
  const fresh =
    !props.isHistorical && (!msg.timestamp || Date.now() - msg.timestamp < 15_000);
  // Never for your own messages, even if they contain a highlight word, and
  // not for a message you blocked.
  if (!own && fresh && s.highlights.sound && matchesKeyword(text) && !blockedMode(text, own)) {
    playAlert('highlight', s.highlights.tone, s.highlights.volume);
  }
  // After you chat, let 7TV show your paint/personal emotes to others.
  if (own && fresh) void sendPresence(false);

  return { first: !!msg.isFirstMsg, own, text };
}

/** The sender's own emotes: 7TV personal emotes, then FFZ supporter effects. */
function senderEmotes(userId: string | undefined, login: string | undefined): Map<string, Emote> {
  const out = personalEmotesFor(userId);
  for (const e of ffzEmotesFor(login)) if (!out.has(e.code)) out.set(e.code, e);
  return out;
}

const isTwitchEmote = (el: Element | null) => !!el?.matches(SEL.twitchEmote);
const splitFx = (s: string | undefined) => (s ? (s.split(' ') as Effect[]) : []);

function processFragments(line: Element, userId: string | undefined, login: string | undefined) {
  const v = `${emoteVersion()}.${cosmeticsVersion()}`;
  let personal: Map<string, Emote> | undefined;
  let changed = false;
  line.querySelectorAll<HTMLElement>(SEL.textFragment).forEach((frag) => {
    if (frag.dataset.glintV === v) return;
    if (frag.dataset.glintText === undefined) frag.dataset.glintText = frag.textContent ?? '';
    frag.dataset.glintV = v;
    changed = true;
    const original = frag.dataset.glintText;
    personal ??= senderEmotes(userId, login);
    const { nodes, lead, trail } = renderFragment(original, personal, {
      prevIsEmote: isTwitchEmote(frag.previousElementSibling),
      nextIsEmote: isTwitchEmote(frag.nextElementSibling),
    });
    if (nodes) frag.replaceChildren(...nodes);
    else if (frag.textContent !== original) frag.textContent = original;
    frag.dataset.glintLead = lead.join(' ');
    frag.dataset.glintTrail = trail.join(' ');
  });
  if (changed) applyTwitchEmoteEffects(line);
}

/**
 * Twitch draws its own emotes between text fragments; effects typed around
 * one ("w! LUL", "LUL ffzX") are put on its picture.
 */
function applyTwitchEmoteEffects(line: Element) {
  line.querySelectorAll(SEL.twitchEmote).forEach((emote) => {
    const prev = emote.previousElementSibling as HTMLElement | null;
    const next = emote.nextElementSibling as HTMLElement | null;
    const fx = [
      ...(prev?.matches(SEL.textFragment) ? splitFx(prev.dataset.glintTrail) : []),
      ...(next?.matches(SEL.textFragment) ? splitFx(next.dataset.glintLead) : []),
    ];
    const img = emote.querySelector('img');
    if (img?.parentElement) setEffects(img.parentElement, fx);
  });
}

function processDeleted(line: Element, props: ChatLineProps) {
  const msg = props.message;
  const deleted = !!(props.isDeleted || msg.deleted || msg.banned);
  const mode = getSettings().deleted.mode;
  line.classList.toggle('glint-deleted-hide', deleted && mode === 'hide');

  const userBox = line.querySelector(SEL.usernameContainer);
  const row = userBox?.parentElement;
  if (!row) return;
  let ours = row.querySelector<HTMLElement>(':scope > .glint-deleted-body');

  const show = deleted && mode !== 'twitch' && mode !== 'hide';
  if (!show) {
    if (ours) {
      ours.remove();
      row.querySelectorAll(':scope > .glint-hidden').forEach((el) => el.classList.remove('glint-hidden'));
    }
    return;
  }

  if (!ours) {
    ours = h('span', { class: 'glint-deleted-body' });
    const parts = msg.messageParts?.length
      ? msg.messageParts
      : [{ type: 0, content: msg.messageBody ?? '' }];
    ours.append(renderParts(parts, senderEmotes(msg.user?.userID, msg.user?.userLogin)));
    row.append(ours);
  }
  ours.className = `glint-deleted-body glint-deleted--${mode}`;
  ours.title = msg.banned ? strikeLabel(lastStrike(msg.user?.userLogin)) : 'Message deleted';

  // Hide whatever Twitch shows in place of the message.
  let after = false;
  for (const child of Array.from(row.children)) {
    if (child === userBox) {
      after = true;
      continue;
    }
    if (!after || child === ours) continue;
    if (child.getAttribute('aria-hidden') === 'true' && child.textContent?.trim() === ':') continue;
    child.classList.add('glint-hidden');
  }
}

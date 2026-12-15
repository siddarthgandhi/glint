// Everything that depends on Twitch's page structure lives here, so when
// Twitch changes something there is one file to fix.

/* eslint-disable @typescript-eslint/no-explicit-any */

export const SEL = {
  chatContainer: '.chat-scrollable-area__message-container',
  chatLine: '.chat-line__message',
  /** Sub, gift, raid... notices in chat. The line's box is its parent (with the colored bar). */
  noticeLine: '[data-test-selector="user-notice-line"]',
  messageBody: '[data-a-target="chat-line-message-body"]',
  textFragment: 'span.text-fragment',
  /** One of Twitch's own emotes in a chat message (a sibling of the text fragments). */
  twitchEmote: '[data-a-target="emote-name"]',
  usernameContainer: '.chat-line__username-container',
  displayName: '.chat-author__display-name',
  chatInput: '[data-a-target="chat-input"]',
  /** Twitch's own suggestion list above the chat box (@names, :emotes); only there while open. */
  chatAutocomplete: '.autocomplete-match-list',
  viewerCardLayer: '.viewer-card-layer',
  viewerCard: '[data-a-target="viewer-card"]',
  /** Twitch's per-message mod icons (ban, timeout, warn, delete). */
  modIcon: 'button.mod-icon',
  emotePickerButton: '[data-a-target="emote-picker-button"]',
  /** The row under the chat box (points, settings gear, Chat button). */
  chatButtons: '.chat-input__buttons-container',
  chatSettingsButton: '[data-a-target="chat-settings"]',
  chatSendButton: '[data-a-target="chat-send-button"]',
  videoPlayer: '.video-player',
  rightControls: '.player-controls__right-control-group',
  playerControls: '[data-a-target="player-controls"]',
} as const;

type Fiber = {
  return: Fiber | null;
  child: Fiber | null;
  sibling: Fiber | null;
  stateNode: any;
  memoizedProps: any;
};

function fiberOf(el: Element | null): Fiber | null {
  while (el) {
    const key = Object.keys(el).find((k) => k.startsWith('__reactFiber$'));
    if (key) return (el as any)[key];
    el = el.parentElement;
  }
  return null;
}

/** Walks up the React tree from an element until `test` matches a fiber's props. */
export function findProps(
  el: Element | null,
  test: (props: any) => boolean,
  maxDepth = 60,
): any {
  let f = fiberOf(el);
  for (let i = 0; f && i < maxDepth; i++, f = f.return) {
    const p = f.memoizedProps;
    if (p && typeof p === 'object' && test(p)) return p;
  }
  return null;
}

/** Depth-first search of the whole React tree for a class component instance. */
export function findInstance(test: (inst: any) => boolean): any {
  const rootEl = document.getElementById('root');
  if (!rootEl) return null;
  const key = Object.keys(rootEl).find((k) => k.startsWith('__reactContainer$'));
  if (!key) return null;
  const stack: Fiber[] = [(rootEl as any)[key]];
  let n = 0;
  while (stack.length && n++ < 100_000) {
    const f = stack.pop()!;
    if (f.stateNode && !(f.stateNode instanceof Node) && test(f.stateNode)) {
      return f.stateNode;
    }
    if (f.sibling) stack.push(f.sibling);
    if (f.child) stack.push(f.child);
  }
  return null;
}

// ---------------------------------------------------------------- chat lines

export interface MessagePart {
  type: number;
  content: any;
}

export interface ChatMessage {
  id: string;
  user: { userLogin: string; userDisplayName: string; userID: string; color?: string };
  messageParts?: MessagePart[];
  messageBody?: string;
  deleted?: boolean;
  banned?: boolean;
  timestamp?: number;
  isFirstMsg?: boolean;
}

export interface ChatLineProps {
  channelID?: string;
  channelLogin?: string;
  message: ChatMessage;
  isDeleted?: boolean;
  isHistorical?: boolean;
  currentUserID?: string;
  currentUserLogin?: string;
  currentUserDisplayName?: string;
}

export const PART = { TEXT: 0, MENTION: 4, LINK: 5, EMOTE: 6 } as const;

export function getChatLineProps(line: Element): ChatLineProps | null {
  return findProps(line, (p) => p.message && p.message.user, 8);
}

/**
 * The chat message list. Mod View can hold more than one chat (a docked
 * widget and the one on screen); prefer the one that's showing.
 */
export function getChatContainer(): Element | null {
  const all = [...document.querySelectorAll<HTMLElement>(SEL.chatContainer)];
  return all.find((c) => c.offsetParent !== null) ?? all[0] ?? null;
}

/** Channel login -> id, learned from Twitch's chat connection (ROOMSTATE). */
const roomIds = new Map<string, string>();

/** Called for each ROOMSTATE: Twitch announces a channel's id when chat joins it. */
export function noteRoom(login: string, id: string) {
  if (/^\w{1,25}$/.test(login) && /^\d{1,20}$/.test(id)) roomIds.set(login.toLowerCase(), id);
}

/**
 * The channel login a Twitch URL is about: /moderator/<login>,
 * /popout/<login>/chat, /embed/<login>/chat, or /<login>. Pure.
 */
export function channelLoginFromPath(path: string): string | undefined {
  const parts = path.split('/').filter(Boolean);
  const login = ['moderator', 'popout', 'embed'].includes(parts[0] ?? '') ? parts[1] : parts[0];
  return login && /^\w{1,25}$/.test(login) ? login.toLowerCase() : undefined;
}

/**
 * The channel whose chat is on the page. Twitch's chat holds it in its React
 * props; if those aren't where we expect (Mod View and other layouts), the
 * login comes from the URL and the id from the chat connection.
 */
export function getChannel(): { id: string; login?: string } | null {
  const el = getChatContainer();
  const p = el && findProps(el, (p) => typeof p.channelID === 'string' && p.channelID);
  if (p) return { id: p.channelID, login: p.channelLogin };
  const login = channelLoginFromPath(location.pathname);
  const id = login ? roomIds.get(login) : undefined;
  if (id) return { id, login };
  // Only one channel joined: that's the one.
  const only = roomIds.size === 1 ? [...roomIds][0] : undefined;
  if (only) return { id: only[1], login: only[0] };
  return null;
}

export interface ViewerCardInfo {
  /** Whose card it is (lowercase login). */
  targetLogin: string;
  channelId: string;
  /** You moderate this channel (or it's yours): Twitch shows its own mod tools. */
  isMod: boolean;
}

/** Who an open user card belongs to, and whether you're a mod in that channel. */
export function getViewerCardInfo(card: Element): ViewerCardInfo | null {
  const p = findProps(card, (p) => typeof p.targetLogin === 'string' && typeof p.channelID === 'string', 30);
  if (!p) return null;
  const chat = findProps(card, (p) => typeof p.isCurrentUserModerator === 'boolean', 60);
  return {
    targetLogin: p.targetLogin.toLowerCase(),
    channelId: p.channelID,
    isMod: !!(chat?.isCurrentUserModerator || chat?.isOwnChannel),
  };
}

export interface CurrentUser {
  login: string;
  displayName: string;
  /** Twitch user id; only known once a chat line has rendered. */
  id?: string;
}

let cachedUser: CurrentUser | null = null;

/** The logged-in user, or null when logged out. */
export function getCurrentUser(): CurrentUser | null {
  if (cachedUser?.id) return cachedUser;
  const line = document.querySelector(SEL.chatLine);
  const p = line && getChatLineProps(line);
  if (p?.currentUserLogin) {
    cachedUser = {
      login: p.currentUserLogin,
      displayName: p.currentUserDisplayName || p.currentUserLogin,
      id: p.currentUserID,
    };
    return cachedUser;
  }
  if (cachedUser) return cachedUser;
  const cookie = document.cookie.match(/(?:^|;\s*)login=([^;]+)/);
  if (cookie) {
    const login = decodeURIComponent(cookie[1] ?? '');
    cachedUser = { login, displayName: login };
  }
  return cachedUser;
}

// ---------------------------------------------------------------- chat input

/** Twitch's chat box is a Slate editor; this is its editor object. */
export interface SlateEditor {
  children: any[];
  selection: { anchor: SlatePoint; focus: SlatePoint } | null;
  select(target: any): void;
  insertText(text: string): void;
  delete(opts?: any): void;
  end(at: any): SlatePoint;
  insertNodes?(nodes: any, opts?: any): void;
  /** Slate calls this after every change (typing, pasting, our own edits). */
  onChange?(...args: any[]): void;
}
export interface SlatePoint {
  path: number[];
  offset: number;
}

export function getChatEditor(): { el: HTMLElement; editor: SlateEditor } | null {
  const el = document.querySelector<HTMLElement>(SEL.chatInput);
  if (!el) return null;
  const p = findProps(el, (p) => p.editor && Array.isArray(p.editor.children), 40);
  return p ? { el, editor: p.editor } : null;
}

// ---------------------------------------------------------------- player

export interface MediaPlayer {
  getHTMLVideoElement(): HTMLVideoElement | null;
  attachHTMLVideoElement(v: HTMLVideoElement): void;
  load(...args: any[]): any;
  getDuration?(): number;
  getPosition?(): number;
  seekTo?(t: number): void;
  isMuted?(): boolean;
  getVolume?(): number;
}

export interface PlayerSource {
  setSrc(opts: { isNewMediaPlayerInstance: boolean }): Promise<void> | void;
  props: { mediaPlayerInstance?: MediaPlayer };
}

/** The component that loads the stream into the player (has setSrc). */
const isInstance = (f: Fiber, test: (inst: any) => boolean) =>
  !!f.stateNode && !(f.stateNode instanceof Node) && test(f.stateNode);

/**
 * The nearest class-component instance to `el` that passes `test`: searches
 * the component tree outward from `el`, one ancestor at a time, each time
 * through the branches not yet searched. Stops after `budget` components.
 */
function findInstanceNear(el: Element, test: (inst: any) => boolean, maxUp = 40, budget = 50_000): any {
  let from: Fiber | null = null;
  let f = fiberOf(el);
  let n = 0;
  for (let i = 0; f && i < maxUp; i++, from = f, f = f.return) {
    if (isInstance(f, test)) return f.stateNode;
    const stack: Fiber[] = [];
    for (let c = f.child; c; c = c.sibling) if (c !== from) stack.push(c);
    while (stack.length) {
      if (++n > budget) return null;
      const x = stack.pop()!;
      if (isInstance(x, test)) return x.stateNode;
      for (let c = x.child; c; c = c.sibling) stack.push(c);
    }
  }
  return null;
}

/**
 * Twitch's player component (it can load and reload the stream). Looked for
 * near the stream's <video> first (it sits beside the video, not above it):
 * on busy pages like Mod View a whole-page search can run out first.
 */
export function getPlayerSource(video?: Element | null): PlayerSource | null {
  const test = (i: any) => typeof i.setSrc === 'function' && i.props?.mediaPlayerInstance;
  return (video && findInstanceNear(video, test)) || findInstance(test);
}

/**
 * The stream's <video>: the largest one on the page. Not just the one in
 * `.video-player`: Mod View and other layouts wrap the player differently,
 * and pages can hold small extra videos (previews, a mini player).
 */
export function findMainVideo(): HTMLVideoElement | null {
  let best: HTMLVideoElement | null = null;
  let bestArea = -1;
  for (const v of document.querySelectorAll('video')) {
    const r = v.getBoundingClientRect();
    const area = r.width * r.height;
    if (area > bestArea) {
      best = v;
      bestArea = area;
    }
  }
  return best;
}

/**
 * The player around a <video>: Twitch's `.video-player` if there is one,
 * else the closest ancestor that also holds the player's control bar.
 */
export function getPlayerRoot(video: HTMLVideoElement): HTMLElement | null {
  const known = video.closest<HTMLElement>(SEL.videoPlayer);
  if (known) return known;
  for (let el = video.parentElement, i = 0; el && i < 12; el = el.parentElement, i++) {
    if (el.querySelector(SEL.playerControls)) return el;
  }
  return null;
}

/** Where player buttons go: the right-hand group of this player's control bar. */
export function getPlayerControls(video: HTMLVideoElement): HTMLElement | null {
  const root = getPlayerRoot(video);
  if (!root) return null;
  const groups = [...root.querySelectorAll<HTMLElement>(SEL.rightControls)];
  // Twitch keeps more than one group around; use the last visible one.
  const group = groups.reverse().find((g) => g.offsetParent !== null) ?? groups[0];
  if (group) return group;
  // A control bar without the usual groups: put buttons at its end.
  return root.querySelector<HTMLElement>(SEL.playerControls);
}

// ------------------------------------------------------------ GIFs

/** Props anywhere in Twitch's page tree that pass `test` (first found), or null. */
function findPropsInTree(test: (props: any) => boolean, budget = 100_000): any {
  const rootEl = document.getElementById('root');
  const key = rootEl && Object.keys(rootEl).find((k) => k.startsWith('__reactContainer$'));
  if (!rootEl || !key) return null;
  const stack: Fiber[] = [(rootEl as any)[key]];
  for (let n = 0; stack.length && n < budget; n++) {
    const f = stack.pop()!;
    const p = f.memoizedProps;
    if (p && typeof p === 'object' && test(p)) return p;
    if (f.sibling) stack.push(f.sibling);
    if (f.child) stack.push(f.child);
  }
  return null;
}

export interface GifInfo {
  /** GIFs are on for your account and allowed in this channel. */
  showKeyboard: boolean;
  /** Your sub tier here (0 = none); null until Twitch's picker has loaded it. */
  tier: number | null;
  /** Whether this channel's subs come with GIFs; null until known. */
  hasGifs: boolean | null;
}

/**
 * What Twitch's emote picker knows about GIFs here. Its container stays mounted
 * (hidden) with the account/channel flags; the tier and the channel's sub
 * products load once Twitch's picker has been opened.
 */
export function getGifInfo(): GifInfo | null {
  const outer = findPropsInTree((p) => !!p.giphyFlags && typeof p.giphyFlags === 'object' && 'giphyIsAllowlisted' in p);
  if (!outer) return null;
  const inner = findPropsInTree((p) => 'hasMenuOpened' in p && 'channelData' in p);
  const user = inner?.channelData?.user;
  const tier = user?.self?.subscriptionBenefit?.tier;
  return {
    showKeyboard: !!outer.giphyFlags.showKeyboard,
    tier: tier ? Math.floor(Number(tier) / 1000) || null : user ? 0 : null,
    hasGifs: Array.isArray(user?.subscriptionProducts) ? user.subscriptionProducts.some((p: any) => p?.hasGifs) : null,
  };
}

/**
 * Your sub tier from your chat badges (IRC USERSTATE `badges`): the subscriber
 * badge version is months for Tier 1, 2000+ for Tier 2, 3000+ for Tier 3. Pure.
 */
export function subTierFromBadges(badges: string): number {
  const m = /(?:^|,)subscriber\/(\d+)/.exec(badges);
  if (!m) return 0;
  const v = Number(m[1]);
  return v >= 3000 ? 3 : v >= 2000 ? 2 : 1;
}

/** Channel login -> your sub tier there, from USERSTATE. */
const myTiers = new Map<string, number>();
export function noteMyBadges(channelLogin: string, badges: string) {
  if (channelLogin) myTiers.set(channelLogin.toLowerCase(), subTierFromBadges(badges));
}
export const myTierIn = (channelLogin: string | undefined) =>
  channelLogin ? (myTiers.get(channelLogin.toLowerCase()) ?? null) : null;

/**
 * Whether Twitch would let you send GIFs here: GIFs on for you and the channel,
 * the channel's subs include them (when known), and a Tier 2 or 3 sub. Pure.
 */
export function gifsAvailable(info: GifInfo | null, badgeTier: number | null): boolean {
  if (!info?.showKeyboard || info.hasGifs === false) return false;
  const tier = info.tier ?? badgeTier;
  return tier !== null && tier >= 2;
}

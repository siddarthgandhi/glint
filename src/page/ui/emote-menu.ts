// BTTV-style emote menu with every emote you can use: your Twitch emotes and
// 7TV, BTTV and FFZ (channel + global). This channel's emotes come first.
//
// With "Glint emote menu" on (the default), Twitch's own emote button opens
// this menu instead of Twitch's picker; with it off, Twitch's picker. Glint
// adds no emote button of its own: one button, Twitch's. (Glint's settings are
// behind the sparkle beside Twitch's chat settings gear: see settings-button.ts.)
//
// GIFs (Twitch's GIPHY picker, for Tier 2/3 subscribers where the channel
// allows them) stay Twitch's: the menu's GIF button, shown only when Twitch
// would let you send GIFs here, opens Twitch's own picker on its GIFs tab
// rather than copying how Twitch searches and sends them.

import { getSettings, getState, onSettings, updateState } from '../config';
import { h, icon, ICONS } from '../dom';
import { emoteImg } from '../chat/render';
import { insertIntoChat } from '../chat/input';
import { findEmote, getEmoteGroups, onEmotesChanged, type EmoteGroup } from '../emotes/store';
import { myPersonalEmotes, onCosmeticsChanged } from '../emotes/cosmetics';
import { PROVIDER_NAME, SCOPE_NAME, type Emote, type Provider } from '../emotes/providers';
import { SEL, getChannel, getGifInfo, gifsAvailable, myTierIn } from '../twitch';

const SHORT: Record<Provider, string> = { twitch: 'TW', '7tv': '7TV', bttv: 'BTTV', ffz: 'FFZ' };

/** Twitch's emote button, while the menu is open. */
let anchor: HTMLElement | null = null;
let menu: HTMLElement | null = null;
/** Let the next click on Twitch's emote button through (to open Twitch's picker). */
let passThrough = false;

/** Twitch's picker and its top tabs (Emotes, GIFs), shown only when you can send GIFs. */
const TWITCH_PICKER = '[data-a-target="emote-picker"]';
const TOP_TABS = 'input[name="emote-picker-top-tab"]';
/** Channels where Twitch's picker offered you no GIFs (this tab only: a new sub changes it). */
const noGifsIn = new Set<string>();

const replacing = () => getSettings().emoteMenu.replaceTwitch;

export function startEmoteMenu() {
  onSettings(close);
  const refresh = () => menu && renderBody();
  onEmotesChanged(refresh);
  onCosmeticsChanged(refresh);

  // Twitch's emote button: open ours instead. Capture phase on window runs
  // before Twitch's own handler, so its picker never opens.
  window.addEventListener(
    'click',
    (e) => {
      if (passThrough) {
        passThrough = false;
        return;
      }
      if (!replacing()) return;
      const twitchButton = (e.target as Element | null)?.closest?.<HTMLElement>(SEL.emotePickerButton);
      if (!twitchButton) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      toggle(twitchButton);
    },
    true,
  );

  document.addEventListener('pointerdown', (e) => {
    const t = e.target as Node;
    if (menu && !menu.contains(t) && !anchor?.contains(t)) close();
  });
  window.addEventListener('resize', () => menu && position());
}

/**
 * Opens Twitch's own picker on its GIFs tab. Without GIFs for you here, Twitch
 * shows no tabs and its picker just opens on emotes: then Glint says so and
 * hides its GIF button in this channel.
 */
export function openTwitchGifs() {
  const twitchButton = document.querySelector<HTMLElement>(SEL.emotePickerButton);
  if (!twitchButton) return;
  close();
  passThrough = true;
  twitchButton.click();
  passThrough = false;
  // The picker (and its tabs) render a moment later.
  let tries = 0;
  const timer = setInterval(() => {
    const tabs = document.querySelectorAll<HTMLInputElement>(`${TWITCH_PICKER} ${TOP_TABS}`);
    if (tabs[1]) {
      if (!tabs[1].checked) tabs[1].click();
    } else if (++tries < 20) return;
    else if (document.querySelector(TWITCH_PICKER)) {
      // Twitch's picker is open, without its Emotes / GIFs switch.
      noGifsIn.add(getChannel()?.id ?? '');
      showNote("Twitch doesn't offer you GIFs in this channel. They need a Tier 2 or 3 sub, and the channel has to allow them.");
    }
    clearInterval(timer);
  }, 100);
}

/** Whether to show the GIF button: Twitch would let you send GIFs here. */
export function gifsHere(): boolean {
  const channel = getChannel();
  if (noGifsIn.has(channel?.id ?? '')) return false;
  return gifsAvailable(getGifInfo(), myTierIn(channel?.login));
}

let note: HTMLElement | null = null;

/** A short message above the chat box, gone after a few seconds. */
function showNote(text: string) {
  note?.remove();
  const box = document.querySelector(SEL.chatInput)?.closest('.chat-input');
  if (!box) return;
  const r = box.getBoundingClientRect();
  const el = h('div', { class: 'glint-note glint-surface', role: 'status' }, text);
  el.style.left = `${r.left}px`;
  el.style.width = `${Math.min(r.width, 360)}px`;
  el.style.bottom = `${window.innerHeight - r.top + 6}px`;
  document.body.append(el);
  note = el;
  setTimeout(() => el.remove(), 6000);
}

function toggle(from: HTMLElement) {
  if (menu) close();
  else open(from);
}

// ------------------------------------------------------------ menu

let search: HTMLInputElement;
let scroller: HTMLElement;
let rail: HTMLElement;
let preview: HTMLElement;

function open(from: HTMLElement) {
  anchor = from;
  search = h('input', {
    class: 'glint-menu-search',
    type: 'search',
    placeholder: 'Search emotes',
    spellcheck: 'false',
    autocomplete: 'off',
  });
  search.addEventListener('input', renderBody);
  search.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') close();
    if (e.key === 'Enter') {
      const first = scroller.querySelector<HTMLElement>('.glint-menu-emote');
      first?.click();
    }
  });

  scroller = h('div', { class: 'glint-menu-scroll' });
  rail = h('nav', { class: 'glint-menu-rail' });
  preview = h('div', { class: 'glint-menu-preview' }, h('span', { class: 'glint-muted' }, 'Hover an emote'));

  const gifs = gifsHere() && h(
    'button',
    {
      class: 'glint-menu-gif',
      type: 'button',
      title: "GIFs: opens Twitch's picker (for Tier 2 and 3 subscribers, where the channel allows GIFs)",
      onclick: openTwitchGifs,
    },
    'GIF',
  );

  menu = h(
    'div',
    { class: 'glint-menu glint-surface', role: 'dialog', 'aria-label': 'Emotes' },
    h(
      'div',
      { class: 'glint-menu-top' },
      h('div', { class: 'glint-menu-head' }, icon(ICONS.search, 16), search),
      gifs,
    ),
    h('div', { class: 'glint-menu-main' }, rail, scroller),
    preview,
  );
  menu.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') close();
  });
  document.body.append(menu);
  anchor.classList.add('glint-active');
  anchor.setAttribute('aria-expanded', 'true');
  renderBody();
  position();
  search.focus();
}

function close() {
  menu?.remove();
  menu = null;
  anchor?.classList.remove('glint-active');
  anchor?.setAttribute('aria-expanded', 'false');
  anchor = null;
}

function position() {
  if (!menu || !anchor) return;
  const b = anchor.getBoundingClientRect();
  const input = document.querySelector(SEL.chatInput)?.closest('.chat-input')?.getBoundingClientRect();
  const right = Math.max(8, window.innerWidth - (input?.right ?? b.right));
  menu.style.right = `${right}px`;
  menu.style.bottom = `${Math.max(8, window.innerHeight - (input?.top ?? b.top) + 8)}px`;
}

/** Section title for a group, e.g. "This channel · 7TV" or "xQc · Twitch". */
export function groupLabel(g: Pick<EmoteGroup, 'scope' | 'provider' | 'owner'>): string {
  if (g.scope === 'channel') return `This channel · ${PROVIDER_NAME[g.provider]}`;
  if (g.provider === 'twitch') return g.owner ? `${g.owner.name} · Twitch` : 'Twitch';
  return `Global · ${PROVIDER_NAME[g.provider]}`;
}

function railIcon(g: EmoteGroup): Node {
  if (g.provider === 'twitch' && g.owner?.image && g.scope !== 'channel') {
    return h('img', { class: 'glint-rail-avatar', src: g.owner.image, alt: '', loading: 'lazy' });
  }
  return h('span', { class: `glint-pill glint-pill--${g.provider}` }, SHORT[g.provider]);
}

function renderBody() {
  if (!menu) return;
  const query = search.value.trim().toLowerCase();
  scroller.replaceChildren();
  rail.replaceChildren();
  const groups = getEmoteGroups();
  const personal = myPersonalEmotes();

  if (query) {
    rail.hidden = true;
    const seen = new Set<string>();
    const results: Emote[] = [];
    for (const list of [personal, ...groups.map((g) => g.emotes)]) {
      for (const e of list) {
        if (!seen.has(e.code) && e.code.toLowerCase().includes(query)) {
          seen.add(e.code);
          results.push(e);
        }
      }
    }
    results.sort(
      (a, b) =>
        Number(!b.code.toLowerCase().startsWith(query)) - Number(!a.code.toLowerCase().startsWith(query)) ||
        a.code.length - b.code.length,
    );
    scroller.append(section('results', `${results.length} result${results.length === 1 ? '' : 's'}`, results));
    return;
  }

  rail.hidden = false;
  const personalByCode = new Map(personal.map((e) => [e.code, e]));
  const recent = getState()
    .recentEmotes.map((c) => personalByCode.get(c) ?? findEmote(c))
    .filter((e): e is Emote => !!e);
  if (recent.length) addSection('recent', 'Recently used', recent, icon(ICONS.clock, 16));

  let personalAdded = false;
  const addPersonal = () => {
    if (personalAdded || !personal.length) return;
    personalAdded = true;
    addSection('personal', 'Personal · 7TV', personal, h('span', { class: 'glint-pill glint-pill--personal' }, 'ME'));
  };
  for (const g of groups) {
    if (g.scope !== 'channel') addPersonal(); // right after this channel's emotes
    addSection(g.id, groupLabel(g), g.emotes, railIcon(g), g.scope);
  }
  addPersonal();

  if (!scroller.childElementCount) {
    scroller.append(h('div', { class: 'glint-menu-empty' }, 'No emotes loaded for this channel yet.'));
  }
}

function addSection(id: string, label: string, emotes: Emote[], railContent: Node, scope?: string) {
  const sec = section(id, label, emotes);
  scroller.append(sec);
  rail.append(
    h(
      'button',
      {
        class: `glint-rail-btn ${scope === 'global' ? 'glint-rail-btn--global' : ''}`,
        type: 'button',
        title: label,
        onclick: () => sec.scrollIntoView({ block: 'start', behavior: 'smooth' }),
      },
      railContent,
    ),
  );
}

function section(id: string, label: string, emotes: Emote[]): HTMLElement {
  const grid = h('div', { class: 'glint-menu-grid' });
  for (const e of emotes) {
    const btn = h('button', { class: 'glint-menu-emote', type: 'button', title: e.code }, emoteImg(e));
    btn.addEventListener('click', (ev) => pick(e, (ev as MouseEvent).shiftKey));
    btn.addEventListener('mouseenter', () => showPreview(e));
    grid.append(btn);
  }
  return h(
    'section',
    { class: 'glint-menu-section', 'data-section': id },
    h('h3', { class: 'glint-menu-title' }, label),
    grid,
  );
}

/** "7TV · Channel", "Twitch · xQc", "Twitch · Global". */
export function emoteSource(e: Pick<Emote, 'provider' | 'scope' | 'owner' | 'zeroWidth'>): string {
  const where = e.provider === 'twitch' && e.owner && e.owner.login !== 'twitch' ? e.owner.name : SCOPE_NAME[e.scope];
  return `${PROVIDER_NAME[e.provider]} · ${where}${e.zeroWidth ? ' · Overlay' : ''}`;
}

function showPreview(e: Emote) {
  preview.replaceChildren(
    h('img', { class: 'glint-menu-preview-img', src: e.urls[2], alt: e.code }),
    h('div', { class: 'glint-menu-preview-text' }, h('strong', {}, e.code), h('span', { class: 'glint-muted' }, emoteSource(e))),
  );
}

function pick(e: Emote, keepOpen: boolean) {
  insertIntoChat(e.code);
  rememberEmote(e.code);
  if (!keepOpen) close();
}

/** Adds an emote to "Recently used". */
export function rememberEmote(code: string) {
  updateState((s) => ({
    ...s,
    recentEmotes: [code, ...s.recentEmotes.filter((c) => c !== code)].slice(0, 24),
  }));
}

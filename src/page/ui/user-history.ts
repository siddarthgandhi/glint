// "Chat history" on Twitch's user card (the card that opens when you click a
// name in chat): what that person said in this channel, and when they were
// timed out or banned, from Glint's saved history.
//
// Only for channels you don't moderate. In those Twitch shows its own mod
// tools with the real, server-side history, which is better than ours.

import { HISTORY_PAGE_SIZE, type HistoryRecord } from '@/shared/history';
import { getSettings } from '../config';
import { h, icon, ICONS } from '../dom';
import { SEL, getViewerCardInfo, type ViewerCardInfo } from '../twitch';
import { onHistoryOp, queryUserHistory } from '../chat/history';
import { describeModAction } from '../chat/mod-actions';
import { renderText } from '../chat/render';

// ------------------------------------------------------------------ pure helpers

export type Segment = { text: string } | { emoteId: string; code: string };

/**
 * Splits a message into text and Twitch emotes using the IRC `emotes` tag
 * ("25:0-4,12-16/1902:6-10"). Positions count Unicode code points, not
 * UTF-16 units, so emoji before an emote don't shift it. Pure.
 */
export function splitTwitchEmotes(text: string, emotesTag?: string): Segment[] {
  const chars = [...text];
  const spans: { start: number; end: number; id: string }[] = [];
  for (const group of (emotesTag ?? '').split('/')) {
    const [id, ranges] = group.split(':');
    if (!id || !ranges) continue;
    for (const r of ranges.split(',')) {
      const [a, b] = r.split('-').map(Number);
      if (Number.isInteger(a) && Number.isInteger(b) && a! <= b! && b! < chars.length) {
        spans.push({ start: a!, end: b!, id });
      }
    }
  }
  spans.sort((x, y) => x.start - y.start);

  const out: Segment[] = [];
  let pos = 0;
  for (const s of spans) {
    if (s.start < pos) continue; // overlapping: bad data
    if (s.start > pos) out.push({ text: chars.slice(pos, s.start).join('') });
    out.push({ emoteId: s.id, code: chars.slice(s.start, s.end + 1).join('') });
    pos = s.end + 1;
  }
  if (pos < chars.length) out.push({ text: chars.slice(pos).join('') });
  return out;
}

/** Calendar days between two times, in local time (0 = same day). Pure. */
export function daysApart(ts: number, now: number): number {
  const day = (t: number) => {
    const d = new Date(t);
    return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000;
  };
  return day(now) - day(ts);
}

function dayLabel(ts: number, now = Date.now()): string {
  const diff = daysApart(ts, now);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  const sameYear = new Date(ts).getFullYear() === new Date(now).getFullYear();
  return new Date(ts).toLocaleDateString(undefined, {
    weekday: diff < 7 ? 'long' : undefined,
    month: 'short',
    day: 'numeric',
    year: sameYear ? undefined : 'numeric',
  });
}

const timeOf = (ts: number) => new Date(ts).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

// ------------------------------------------------------------------ rendering

function twitchEmote(id: string, code: string) {
  const url = (scale: string) => `https://static-cdn.jtvnw.net/emoticons/v2/${encodeURIComponent(id)}/default/dark/${scale}`;
  return h(
    'span',
    { class: 'glint-emote', 'data-glint-emote': code, 'data-glint-provider': 'twitch' },
    h('img', {
      class: 'glint-emote-img',
      src: url('1.0'),
      srcset: `${url('1.0')} 1x, ${url('2.0')} 2x, ${url('3.0')} 4x`,
      alt: code,
      loading: 'lazy',
    }),
  );
}

function messageBody(r: HistoryRecord): Node[] {
  const nodes: Node[] = [];
  for (const seg of splitTwitchEmotes(r.text ?? '', r.emotes)) {
    if ('emoteId' in seg) nodes.push(twitchEmote(seg.emoteId, seg.code));
    else nodes.push(...(renderText(seg.text) ?? [document.createTextNode(seg.text)]));
  }
  return nodes;
}

function row(r: HistoryRecord): HTMLElement {
  const time = h('time', { class: 'glint-hist-time', datetime: new Date(r.ts).toISOString() }, timeOf(r.ts));
  if (r.kind !== 'msg') {
    const text = describeModAction({ login: r.login, duration: r.kind === 'timeout' ? (r.duration ?? 0) : null });
    return h(
      'div',
      { class: 'glint-hist-row glint-hist-row--mod', 'data-id': r.id },
      time,
      h('span', { class: 'glint-hist-text' }, icon(ICONS.shield, 13), ` ${text[0]!.toUpperCase()}${text.slice(1)}`),
    );
  }
  return h(
    'div',
    {
      class: `glint-hist-row${r.deleted ? ' glint-hist-row--deleted' : ''}${r.action ? ' glint-hist-row--action' : ''}`,
      'data-id': r.id,
      title: r.deleted ? 'Deleted by a mod' : undefined,
    },
    time,
    h('span', { class: 'glint-hist-text' }, ...messageBody(r)),
  );
}

// ------------------------------------------------------------------ the panel

const PANEL = 'glint-history';

class HistoryPanel {
  readonly el: HTMLElement;
  private list: HTMLElement;
  private count: HTMLElement;
  private records: HistoryRecord[] = [];
  private total = 0;
  private loading = false;
  private stopLive: () => void;

  constructor(readonly info: ViewerCardInfo) {
    this.count = h('span', { class: 'glint-hist-count' });
    this.list = h('div', { class: 'glint-hist-list', role: 'log', 'aria-label': 'Saved chat history' });
    this.list.addEventListener('scroll', () => {
      if (this.list.scrollTop < 40) void this.loadOlder();
    });
    // viewer-card-drag-cancel: Twitch's card is draggable; scrolling here shouldn't move it.
    this.el = h(
      'div',
      { class: `${PANEL} viewer-card-drag-cancel`, 'data-login': info.targetLogin, 'data-channel': info.channelId },
      h('div', { class: 'glint-hist-head' }, h('h5', {}, 'Chat history'), this.count),
      this.list,
    );
    this.stopLive = onHistoryOp((op) => {
      if (op.op === 'delete') {
        const r = this.records.find((x) => x.id === op.id);
        if (r) {
          r.deleted = true;
          this.render();
        }
      } else if (op.record.channelId === info.channelId && op.record.login === info.targetLogin) {
        if (this.records.some((x) => x.id === op.record.id)) return;
        this.records.push(op.record);
        this.total++;
        this.render(true);
      }
    });
    void this.loadOlder(true);
  }

  destroy() {
    this.stopLive();
    this.el.remove();
  }

  private async loadOlder(first = false) {
    if (this.loading || (!first && this.records.length >= this.total)) return;
    this.loading = true;
    const page = await queryUserHistory({
      channelId: this.info.channelId,
      login: this.info.targetLogin,
      before: this.records[0]?.ts,
      limit: HISTORY_PAGE_SIZE,
    });
    const known = new Set(this.records.map((r) => r.id));
    this.records = [...page.records.filter((r) => !known.has(r.id)), ...this.records];
    this.total = Math.max(page.total, this.records.length);
    const fromBottom = this.list.scrollHeight - this.list.scrollTop;
    this.render(first);
    if (!first) this.list.scrollTop = this.list.scrollHeight - fromBottom; // keep your place
    this.loading = false;
  }

  /** Redraws the list; `toBottom` scrolls to the newest message if you were near it. */
  private render(toBottom = false) {
    const nearBottom = this.list.scrollHeight - this.list.scrollTop - this.list.clientHeight < 60;
    const n = this.total;
    this.count.textContent = n ? `${n.toLocaleString()} saved here` : '';
    if (!this.records.length) {
      this.list.replaceChildren(
        h(
          'p',
          { class: 'glint-hist-empty' },
          'Nothing saved for this person in this channel yet. Glint saves messages while you have chat open.',
        ),
      );
      return;
    }
    const frag = document.createDocumentFragment();
    if (this.records.length < n) frag.append(h('p', { class: 'glint-hist-more' }, 'Scroll up for older messages'));
    let lastDay = '';
    for (const r of this.records) {
      const day = dayLabel(r.ts);
      if (day !== lastDay) frag.append(h('div', { class: 'glint-hist-day' }, day));
      lastDay = day;
      frag.append(row(r));
    }
    this.list.replaceChildren(frag);
    if (toBottom && (nearBottom || this.list.scrollTop === 0)) this.list.scrollTop = this.list.scrollHeight;
  }
}

let layer: Element | null = null;
let observer: MutationObserver | null = null;
let panel: HistoryPanel | null = null;
let queued = false;

/** Adds, swaps or removes the panel to match the open card. */
function sync() {
  queued = false;
  const card = layer?.querySelector(SEL.viewerCard) ?? null;
  const info = card && getSettings().history.enabled ? getViewerCardInfo(card) : null;
  const wanted = info && !info.isMod ? info : null;
  if (
    panel &&
    wanted &&
    panel.el.isConnected &&
    panel.el.parentElement === card &&
    panel.info.targetLogin === wanted.targetLogin &&
    panel.info.channelId === wanted.channelId
  ) {
    return;
  }
  panel?.destroy();
  panel = null;
  if (card && wanted) {
    panel = new HistoryPanel(wanted);
    card.append(panel.el);
  }
}

export function startUserHistory() {
  // The layer is replaced when you change channel; find it again.
  setInterval(() => {
    const l = document.querySelector(SEL.viewerCardLayer);
    if (l === layer) return;
    observer?.disconnect();
    layer = l;
    if (l) {
      observer = new MutationObserver(() => {
        if (queued) return;
        queued = true;
        // A timer, not requestAnimationFrame: rAF is paused while the page is
        // hidden, and one paused call would leave `queued` stuck.
        setTimeout(sync, 0);
      });
      observer.observe(l, { childList: true, subtree: true });
    }
    sync();
  }, 1000);
}

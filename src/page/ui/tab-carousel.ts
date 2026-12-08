// The strip shown above the chat box while you Tab through completions:
// previous and next candidates either side of the current one, so you can see
// how many Tabs away the emote you want is. Clicking an item jumps to it.

import { h } from '../dom';
import { emoteImg } from '../chat/render';
import type { Emote } from '../emotes/providers';
import { SEL } from '../twitch';

/** Room one carousel item needs, in px; decides how many fit. */
const ITEM_WIDTH = 92;

let strip: HTMLElement | null = null;

export interface CarouselView {
  candidates: string[];
  index: number;
  /** Emote for a candidate code, or undefined for usernames. */
  lookup: (code: string) => Emote | undefined;
  /** Called when an item is clicked, with its candidate index. */
  onPick: (index: number) => void;
}

/** Candidates to show either side of the current one: 1 to 3, by chat width. */
export function sidesFor(width: number): number {
  return Math.max(1, Math.min(3, Math.floor((width / ITEM_WIDTH - 1) / 2)));
}

/**
 * Which candidate indexes to show, in order: up to `side` either side of the
 * current one, wrapping around (Tab wraps too). Pure, for unit tests.
 */
export function visibleWindow(count: number, index: number, side: number): number[] {
  if (count <= side * 2 + 1) return Array.from({ length: count }, (_, i) => i);
  const out: number[] = [];
  for (let d = -side; d <= side; d++) out.push((((index + d) % count) + count) % count);
  return out;
}

export function showCarousel(view: CarouselView) {
  const box = document.querySelector(SEL.chatInput)?.closest('.chat-input');
  if (!box) return;
  if (!strip?.isConnected) {
    strip = h('div', { class: 'glint-carousel glint-surface', role: 'listbox', 'aria-label': 'Completions' });
    // Keep focus (and the caret) in the chat box when clicking an item.
    strip.addEventListener('mousedown', (e) => e.preventDefault());
    document.body.append(strip);
  }

  const r = box.getBoundingClientRect();
  const items = visibleWindow(view.candidates.length, view.index, sidesFor(r.width)).map((i) => {
    const code = view.candidates[i]!;
    const emote = view.lookup(code);
    const current = i === view.index;
    return h(
      'button',
      {
        type: 'button',
        class: `glint-carousel-item${current ? ' glint-carousel-item--on' : ''}${emote ? '' : ' glint-carousel-item--user'}`,
        role: 'option',
        'aria-selected': String(current),
        title: code,
        onclick: () => view.onPick(i),
      },
      emote ? emoteImg(emote, 'glint-carousel-img') : h('span', { class: 'glint-carousel-at' }, '@'),
      h('span', { class: 'glint-carousel-code' }, code.replace(/^@/, '')),
    );
  });

  strip.replaceChildren(
    h('div', { class: 'glint-carousel-track' }, ...items),
    h(
      'div',
      { class: 'glint-carousel-hint' },
      h('span', {}, `${view.index + 1} / ${view.candidates.length}`),
      h('span', { class: 'glint-muted' }, 'Tab next · Shift+Tab back · click to pick'),
    ),
  );

  strip.style.left = `${r.left}px`;
  strip.style.width = `${r.width}px`;
  strip.style.bottom = `${window.innerHeight - r.top + 6}px`;
}

export function hideCarousel() {
  strip?.remove();
  strip = null;
}

// Hover card for emotes in chat: big preview, name, provider and overlays.

import { h } from '../dom';
import { getEmote } from '../emotes/store';
import { PROVIDER_NAME, SCOPE_NAME } from '../emotes/providers';

let tip: HTMLElement | null = null;
let shownFor: Element | null = null;

export function startTooltips() {
  document.addEventListener('mouseover', (e) => {
    const el = (e.target as Element).closest?.('.glint-line .glint-emote, .glint-deleted-body .glint-emote');
    if (!el) return hide();
    if (el !== shownFor) show(el as HTMLElement);
  });
  document.addEventListener('scroll', hide, true);
}

function show(el: HTMLElement) {
  const code = el.dataset.glintEmote ?? '';
  const emote = getEmote(code);
  const src = emote?.urls[2] ?? el.querySelector('img')?.src;
  const overlays = (el.dataset.glintOverlays ?? '').trim();
  const provider = el.dataset.glintProvider;
  const sub = emote
    ? `${PROVIDER_NAME[emote.provider]} · ${SCOPE_NAME[emote.scope]} emote`
    : provider === 'twitch'
      ? 'Twitch emote'
      : '';

  hide();
  shownFor = el;
  tip = h(
    'div',
    { class: 'glint-tooltip glint-surface', role: 'tooltip' },
    src ? h('img', { class: 'glint-tooltip-img', src, alt: code }) : null,
    h('strong', {}, code),
    sub ? h('span', { class: 'glint-muted' }, sub) : null,
    overlays ? h('span', { class: 'glint-muted' }, `+ ${overlays.split(/\s+/).join(', ')}`) : null,
  );
  document.body.append(tip);
  const r = el.getBoundingClientRect();
  const t = tip.getBoundingClientRect();
  const left = Math.min(window.innerWidth - t.width - 8, Math.max(8, r.left + r.width / 2 - t.width / 2));
  const top = r.top - t.height - 8 >= 8 ? r.top - t.height - 8 : r.bottom + 8;
  tip.style.left = `${left}px`;
  tip.style.top = `${top}px`;
}

function hide() {
  tip?.remove();
  tip = null;
  shownFor = null;
}

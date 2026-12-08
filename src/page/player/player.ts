// Player buttons: Reset Player (like FFZ) and the audio leveler panel.

import type { AudioPreset, Settings } from '@/shared/settings';
import { getSettings, onSettings, saveSettings } from '../config';
import { h, icon, ICONS } from '../dom';
import {
  findMainVideo,
  getPlayerControls,
  getPlayerRoot,
  getPlayerSource,
  type MediaPlayer,
} from '../twitch';
import * as audio from './audio';

let video: HTMLVideoElement | null = null;
let buttons: HTMLElement | null = null;
let audioBtn: HTMLButtonElement | null = null;
let panel: HTMLElement | null = null;
const hookedPlayers = new WeakSet<object>();
const watched = new WeakSet<HTMLVideoElement>();
/** Twitch's player for the current <video>, once found (its load() is wrapped then). */
let player: MediaPlayer | null = null;

export function startPlayer() {
  audio.configure(getSettings().audio);
  audio.setEnabled(getSettings().audio.enabled, null);
  onSettings((s, prev) => {
    audio.configure(s.audio);
    if (s.audio.enabled !== prev.audio.enabled) audio.setEnabled(s.audio.enabled, video);
    if (s.player.resetButton !== prev.player.resetButton || s.audio.button !== prev.audio.button) {
      buttons?.remove();
      buttons = null;
    }
    renderPanel();
    syncButton();
  });
  setInterval(tick, 1000);
  tick();
  document.addEventListener('pointerdown', (e) => {
    const t = e.target as Node;
    if (panel && !panel.contains(t) && !audioBtn?.contains(t)) closePanel();
  });
}

function tick() {
  const v = findMainVideo();
  if (v !== video) {
    // A different player (channel change, Mod View...): its buttons go with it.
    buttons?.remove();
    buttons = null;
    closePanel();
    video = v;
    player = null;
    if (v) {
      watchLoads(v);
      audio.attach(v);
    }
  }
  // The player component can appear a moment after the <video>; keep trying.
  if (video && !player) player = hookLoad();
  if (video && !buttons?.isConnected) mountButtons(video);
  syncClip();
}

/**
 * Hides the buttons while a clip plays: the leveler can't hear clips (see
 * audio.canRoute) and Reset is for a live stream that's stuck or behind.
 * Twitch reuses the <video> between clips and streams, so check on every load.
 */
function syncClip() {
  if (!buttons || !video) return;
  const clip = audio.canRoute(video) === false;
  buttons.style.display = clip ? 'none' : '';
  if (clip) closePanel();
}

function watchLoads(v: HTMLVideoElement) {
  if (watched.has(v)) return;
  watched.add(v);
  v.addEventListener('loadstart', () => {
    if (v === video) syncClip();
  });
}

/**
 * Twitch reuses the <video> when it loads a new stream. Once we've routed
 * that element into Web Audio, swap in a fresh element first (FFZ does the
 * same), so the new stream gets a clean audio graph.
 */
function hookLoad(): MediaPlayer | null {
  const mp = getPlayerSource(video)?.props.mediaPlayerInstance;
  if (!mp) return null;
  if (hookedPlayers.has(mp)) return mp;
  hookedPlayers.add(mp);
  const load = mp.load.bind(mp);
  mp.load = (...args: unknown[]) => {
    try {
      const v = mp.getHTMLVideoElement();
      if (v && audio.hasGraph(v)) replaceVideo(mp, v);
    } catch (err) {
      console.warn('[glint] video swap failed', err);
    }
    return load(...args);
  };
  return mp;
}

function replaceVideo(mp: MediaPlayer, old: HTMLVideoElement): HTMLVideoElement {
  const fresh = document.createElement('video');
  for (const attr of Array.from(old.attributes)) {
    if (attr.name !== 'src') fresh.setAttribute(attr.name, attr.value);
  }
  fresh.volume = old.volume;
  fresh.muted = old.muted;
  fresh.playsInline = true;
  old.replaceWith(fresh);
  mp.attachHTMLVideoElement(fresh);
  video = fresh;
  watchLoads(fresh);
  audio.attach(fresh);
  return fresh;
}

export async function resetPlayer() {
  const source = getPlayerSource(video);
  const mp = source?.props.mediaPlayerInstance;
  if (!source || !mp) return;
  const duration = mp.getDuration?.() ?? Infinity;
  const position = Number.isFinite(duration) && duration > 0 ? (mp.getPosition?.() ?? -1) : -1;
  const v = mp.getHTMLVideoElement();
  if (v && audio.hasGraph(v)) replaceVideo(mp, v);
  await source.setSrc({ isNewMediaPlayerInstance: false });
  if (position > 0) setTimeout(() => mp.seekTo?.(position), 250);
}

// ------------------------------------------------------------ buttons

function mountButtons(v: HTMLVideoElement) {
  const controls = getPlayerControls(v);
  if (!controls) return;
  const s = getSettings();
  buttons = h('div', { class: 'glint-player-buttons' });

  if (s.audio.button) {
    audioBtn = h(
      'button',
      {
        class: 'glint-player-btn',
        type: 'button',
        'aria-label': 'Audio leveler',
        title: 'Audio leveler',
        onclick: () => (panel ? closePanel() : openPanel()),
      },
      icon(ICONS.wave),
    );
    buttons.append(audioBtn);
  }
  if (s.player.resetButton) {
    const btn = h(
      'button',
      { class: 'glint-player-btn', type: 'button', 'aria-label': 'Reset player', title: 'Reset player' },
      icon(ICONS.reset),
    );
    btn.addEventListener('click', async () => {
      btn.classList.add('glint-spin');
      try {
        await resetPlayer();
      } finally {
        setTimeout(() => btn.classList.remove('glint-spin'), 600);
      }
    });
    buttons.append(btn);
  }
  controls.prepend(buttons);
  syncButton();
  syncClip();
}

function syncButton() {
  audioBtn?.classList.toggle('glint-on', getSettings().audio.enabled);
}

// ------------------------------------------------------------ audio panel

const PRESETS: { id: AudioPreset; label: string; hint: string }[] = [
  { id: 'balanced', label: 'Balanced', hint: 'Even volume, natural sound' },
  { id: 'voice', label: 'Voice', hint: 'Clearer speech, less rumble' },
  { id: 'night', label: 'Night', hint: 'Heavy compression for low volume' },
  { id: 'music', label: 'Music', hint: 'Gentle 3-band compression' },
  { id: 'custom', label: 'Custom', hint: 'Your settings from the extension popup' },
];

let meterTimer: ReturnType<typeof setInterval> | undefined;

function update(fn: (a: Settings['audio']) => Partial<Settings['audio']>) {
  const s = getSettings();
  saveSettings({ ...s, audio: { ...s.audio, ...fn(s.audio) } });
}

function openPanel() {
  const root = video && getPlayerRoot(video);
  if (!root || !audioBtn) return;
  panel = h('div', { class: 'glint-audio-panel glint-surface', role: 'dialog', 'aria-label': 'Audio leveler' });
  // Inside the player, so it also shows in fullscreen.
  root.append(panel);
  renderPanel();
  const r = root.getBoundingClientRect();
  const b = audioBtn.getBoundingClientRect();
  const bottom = Math.max(8, r.bottom - b.top + 8);
  panel.style.right = `${Math.max(8, r.right - b.right - 8)}px`;
  panel.style.bottom = `${bottom}px`;
  // Small players: scroll inside the panel rather than spilling under the nav bar.
  panel.style.maxHeight = `${Math.max(120, r.height - bottom - 8)}px`;
  meterTimer = setInterval(updateMeter, 100);
}

function closePanel() {
  clearInterval(meterTimer);
  panel?.remove();
  panel = null;
}

function renderPanel() {
  if (!panel) return;
  const a = getSettings().audio;
  const slider = (
    label: string,
    value: number,
    min: number,
    max: number,
    step: number,
    fmt: (v: number) => string,
    set: (v: number) => Partial<Settings['audio']>,
  ) => {
    const out = h('span', { class: 'glint-slider-value' }, fmt(value));
    const input = h('input', { type: 'range', min, max, step, value });
    input.addEventListener('input', () => (out.textContent = fmt(Number(input.value))));
    input.addEventListener('change', () => update(() => set(Number(input.value))));
    return h('label', { class: 'glint-slider' }, h('span', {}, label), out, input);
  };

  const toggle = h('input', { type: 'checkbox', class: 'glint-switch', checked: a.enabled });
  toggle.addEventListener('change', () => update(() => ({ enabled: toggle.checked })));

  panel.replaceChildren(
    h(
      'div',
      { class: 'glint-audio-head' },
      h('strong', {}, 'Audio leveler'),
      h('label', { class: 'glint-switch-wrap', title: 'On/off' }, toggle),
    ),
    h(
      'div',
      { class: 'glint-segmented', role: 'radiogroup' },
      ...PRESETS.map((p) =>
        h(
          'button',
          {
            type: 'button',
            class: p.id === a.preset ? 'glint-seg glint-seg--on' : 'glint-seg',
            title: p.hint,
            role: 'radio',
            'aria-checked': String(p.id === a.preset),
            onclick: () => update(() => ({ preset: p.id })),
          },
          p.label,
        ),
      ),
    ),
    h('p', { class: 'glint-muted glint-audio-hint' }, PRESETS.find((p) => p.id === a.preset)?.hint ?? ''),
    slider('Target loudness', a.targetLufs, -30, -10, 1, (v) => `${v} LUFS`, (v) => ({ targetLufs: v })),
    slider('Max boost', a.maxBoostDb, 0, 24, 1, (v) => `${v} dB`, (v) => ({ maxBoostDb: v })),
    slider('Output', a.outputGainDb, -12, 12, 1, (v) => `${v > 0 ? '+' : ''}${v} dB`, (v) => ({ outputGainDb: v })),
    h(
      'div',
      { class: 'glint-meters' },
      meterRow('Stream', 'loud'),
      meterRow('Leveling', 'agc'),
      meterRow('Compression', 'gr'),
    ),
  );
  updateMeter();
}

function meterRow(label: string, id: string) {
  return h(
    'div',
    { class: 'glint-meter' },
    h('span', {}, label),
    h('div', { class: 'glint-meter-track' }, h('div', { class: 'glint-meter-fill', 'data-meter': id })),
    h('span', { class: 'glint-meter-value', 'data-meter-value': id }, '–'),
  );
}

function updateMeter() {
  if (!panel) return;
  const m = audio.getMeter();
  const set = (id: string, pct: number, text: string) => {
    const fill = panel!.querySelector<HTMLElement>(`[data-meter="${id}"]`);
    const val = panel!.querySelector<HTMLElement>(`[data-meter-value="${id}"]`);
    if (fill) fill.style.width = `${Math.max(0, Math.min(100, pct))}%`;
    if (val) val.textContent = text;
  };
  if (!m.active) {
    set('loud', 0, 'off');
    set('agc', 0, '–');
    set('gr', 0, '–');
    return;
  }
  const L = m.loudness;
  set('loud', L === null ? 0 : ((L + 50) / 45) * 100, L === null ? '–' : `${L.toFixed(0)} LUFS`);
  set('agc', ((m.levelerDb + 20) / 44) * 100, `${m.levelerDb > 0 ? '+' : ''}${m.levelerDb.toFixed(1)} dB`);
  set('gr', (m.reductionDb / 20) * 100, `-${m.reductionDb.toFixed(1)} dB`);
}

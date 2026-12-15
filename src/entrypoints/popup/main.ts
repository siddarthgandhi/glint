import { ME_KEYWORD, DEFAULT_SETTINGS, DEFAULT_STATE, meLabel, type Settings } from '@/shared/settings';
import { loadSettings, loadState, settingsItem } from '@/shared/storage';
import { RETENTION_DAYS, type HistoryRequest } from '@/shared/history';
import { presenceNeedsConsent, requestPresenceConsent, revokePresenceConsent } from '@/shared/data-consent';
import { SOUND_NAMES, playSound, soundId, soundLength, type SoundId } from '@/shared/sounds';

/* eslint-disable @typescript-eslint/no-explicit-any */

let settings: Settings;
/** Your Twitch name for the {me} keyword chip, as the Twitch page last saw it. */
let myName = meLabel(DEFAULT_STATE);
const app = document.getElementById('app')!;

function get(path: string): any {
  return path.split('.').reduce((o: any, k) => o?.[k], settings);
}

function set(path: string, value: unknown) {
  const next = structuredClone(settings) as any;
  const keys = path.split('.');
  let o = next;
  for (const k of keys.slice(0, -1)) o = o[k];
  o[keys[keys.length - 1]!] = value;
  settings = next;
  void settingsItem.setValue(settings);
  render();
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Record<string, any> = {},
  ...children: (Node | string | null | false)[]
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k in e) (e as any)[k] = v;
    else e.setAttribute(k, v);
  }
  for (const c of children) if (c) e.append(c);
  return e;
}

const section = (title: string, ...rows: (Node | null | false)[]) =>
  el('section', {}, el('h2', {}, title), ...rows);

const row = (label: string, control: Node, hint?: string) =>
  el(
    'label',
    { className: 'row' },
    el('span', { className: 'label' }, label, hint ? el('small', {}, hint) : null),
    control,
  );

const toggle = (path: string) =>
  el('input', {
    type: 'checkbox',
    className: 'switch',
    checked: !!get(path),
    onchange: (e: Event) => set(path, (e.target as HTMLInputElement).checked),
  });

/**
 * "Share my presence". In Firefox it's also the browser's data permission:
 * turning it on shows Firefox's prompt (it stays off if you decline), and
 * turning it off gives the permission back. See shared/data-consent.ts.
 */
const presenceToggle = () =>
  el('input', {
    type: 'checkbox',
    className: 'switch',
    checked: settings.cosmetics.sharePresence,
    onchange: (e: Event) => {
      const on = (e.target as HTMLInputElement).checked;
      if (!presenceNeedsConsent) return set('cosmetics.sharePresence', on);
      if (!on) {
        set('cosmetics.sharePresence', false);
        void revokePresenceConsent();
        return;
      }
      // Called straight from the change event: Firefox only prompts for a user action.
      void requestPresenceConsent().then((granted) => set('cosmetics.sharePresence', granted));
    },
  });

const select = (path: string, options: [string, string][]) =>
  el(
    'select',
    { onchange: (e: Event) => set(path, (e.target as HTMLSelectElement).value) },
    ...options.map(([value, label]) => el('option', { value, selected: get(path) === value }, label)),
  );

const color = (path: string) =>
  el('input', {
    type: 'color',
    value: get(path),
    onchange: (e: Event) => set(path, (e.target as HTMLInputElement).value),
  });

const number = (path: string, min: number, max: number, step: number, unit = '') => {
  const out = el('output', {}, `${get(path)}${unit}`);
  const input = el('input', {
    type: 'range',
    min,
    max,
    step,
    value: get(path),
    oninput: () => (out.textContent = `${input.value}${unit}`),
    onchange: () => set(path, Number(input.value)),
  });
  return el('span', { className: 'range' }, input, out);
};

/** Plays a sound once, for the Test buttons. */
function testSound(id: unknown, volume: number) {
  const ctx = new AudioContext();
  playSound(ctx, id, volume);
  setTimeout(() => void ctx.close(), (soundLength(soundId(id)) + 0.5) * 1000);
}

/** A sound choice with a button to hear it at `volumePath`'s volume. */
const soundPicker = (path: string, volumePath: string) =>
  el(
    'span',
    { className: 'inline' },
    el(
      'select',
      {
        onchange: (e: Event) => {
          const id = (e.target as HTMLSelectElement).value;
          set(path, id);
          testSound(id, get(volumePath));
        },
      },
      ...(Object.keys(SOUND_NAMES) as SoundId[]).map((id) =>
        el('option', { value: id, selected: soundId(get(path)) === id }, SOUND_NAMES[id]),
      ),
    ),
    el('button', {
      type: 'button',
      className: 'small',
      textContent: 'Test',
      onclick: () => testSound(get(path), get(volumePath)),
    }),
  );

// ------------------------------------------------------------ chat history

/** Saved-history size, fetched from the background script; null until known. */
let historyCount: { count: number; oldest: number | null } | null = null;

async function askBackground<T>(msg: HistoryRequest): Promise<T | null> {
  try {
    return (await browser.runtime.sendMessage(msg)) as T;
  } catch {
    return null;
  }
}

async function refreshHistoryCount() {
  historyCount = await askBackground({ type: 'history-stats' });
  render();
}

function historyStorage() {
  const c = historyCount;
  const text = !c
    ? 'Counting…'
    : c.count
      ? `${c.count.toLocaleString()} saved${c.oldest ? ` since ${new Date(c.oldest).toLocaleDateString()}` : ''}`
      : 'Nothing saved yet';
  return row(
    'Saved in this browser',
    el('button', {
      type: 'button',
      className: 'small',
      textContent: 'Clear',
      disabled: !c?.count,
      onclick: async () => {
        if (!confirm('Delete all saved chat history? This cannot be undone.')) return;
        await askBackground({ type: 'history-clear' });
        await refreshHistoryCount();
      },
    }),
    text,
  );
}

const retention = () =>
  el(
    'select',
    { onchange: (e: Event) => set('history.days', Number((e.target as HTMLSelectElement).value)) },
    ...RETENTION_DAYS.map((d) =>
      el('option', { value: String(d), selected: settings.history.days === d }, d === 365 ? '1 year' : `${d} days`),
    ),
  );

/** A word list as removable chips plus an input. `allowMe` offers your username ({me}). */
function keywords(path: string, allowMe: boolean) {
  const list: string[] = get(path);
  const chips = list.map((k, i) =>
    el(
      'span',
      {
        className: k === ME_KEYWORD ? 'chip chip--me' : 'chip',
        title: k === ME_KEYWORD ? 'Your Twitch username: follows whichever account is logged in' : '',
      },
      k === ME_KEYWORD ? myName : k,
      el('button', {
        type: 'button',
        title: 'Remove',
        textContent: '×',
        onclick: () => set(path, list.filter((_, j) => j !== i)),
      }),
    ),
  );
  const input = el('input', { type: 'text', placeholder: 'Add a word and press Enter' });
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    const words = input.value
      .split(',')
      .map((w) => w.trim())
      .filter(Boolean)
      .filter((w) => !list.includes(w));
    if (words.length) set(path, [...list, ...words]);
  });
  const addMe = allowMe && !list.includes(ME_KEYWORD)
    ? el('button', {
        type: 'button',
        className: 'link',
        textContent: `+ ${myName}`,
        onclick: () => set(path, [ME_KEYWORD, ...list]),
      })
    : null;
  return el('div', { className: 'keywords' }, el('div', { className: 'chips' }, ...chips, addMe), input);
}

function render() {
  const scroll = document.scrollingElement?.scrollTop ?? 0;
  const custom = settings.audio.preset === 'custom';
  app.replaceChildren(
    section(
      'Emotes',
      row('7TV', toggle('emotes.seventv')),
      row('BetterTTV', toggle('emotes.bttv')),
      row('FrankerFaceZ', toggle('emotes.ffz')),
      row('Live 7TV updates', toggle('emotes.seventvLive'), 'New channel emotes appear without reloading'),
      row('Emotes in the chat box', toggle('emotes.inChatBox'), 'Show 7TV, BTTV and FFZ emotes as pictures while you type, like Twitch emotes'),
      row('Emote effects', toggle('emotes.effects'), 'BTTV and FFZ effects: w! KEKW is wide, h! flips it, KEKW ffzX flips it too'),
      row('Unlisted 7TV emotes', toggle('emotes.seventvUnlisted'), "Ones 7TV hasn't approved for public listing. Some are explicit"),
      row(
        'Glint emote menu',
        toggle('emoteMenu.replaceTwitch'),
        "Twitch's emote button opens Glint's menu (your Twitch emotes plus 7TV, BTTV and FFZ, this channel first). Off: Twitch's own picker",
      ),
    ),
    section(
      '7TV cosmetics',
      row('Nametag paints', toggle('cosmetics.paints'), 'Gradient names of 7TV supporters'),
      row('Personal emotes', toggle('cosmetics.personalEmotes'), "Emotes 7TV users bring to every chat"),
      row(
        'Share my presence',
        presenceToggle(),
        presenceNeedsConsent
          ? 'Sends your Twitch user ID to 7TV, which is needed to use your own personal emotes and show your paint to other 7TV users. Firefox asks first'
          : 'Sends your Twitch user ID to 7TV, which is needed to use your own personal emotes and show your paint to other 7TV users',
      ),
    ),
    section(
      'Chat',
      row('Tab completion', toggle('tabComplete.enabled')),
      row('Emotes before usernames', toggle('tabComplete.emotesFirst')),
      row('Complete usernames', toggle('tabComplete.includeUsers'), '@name always completes usernames'),
      row('Completion carousel', toggle('tabComplete.carousel'), 'Shows the next and previous matches while you Tab'),
      row('Emote suggestions after :', toggle('tabComplete.colonSuggestions'), 'Type :name to see matching emotes from every source'),
      row('Message history', toggle('chat.messageHistory'), 'Up and Down in the chat box bring back messages you sent'),
      row(
        'Deleted messages',
        select('deleted.mode', [
          ['twitch', 'Twitch default'],
          ['faded', 'Show, faded'],
          ['strike', 'Show, struck through'],
          ['highlight', 'Show, highlighted red'],
          ['hide', 'Hide completely'],
        ]),
      ),
      row('Show timeouts and bans', toggle('chat.modActions'), "Even when you're not a mod"),
      row(
        'One mod button per message',
        toggle('chat.modMenu'),
        "Twitch's ban, timeout, warn and delete icons go in a menu, so they're hard to hit by accident",
      ),
      row('Block double-sent messages', toggle('chat.sendGuard'), 'Drops a message sent twice within 1.5 s'),
      row('Highlight first-time chatters', toggle('firstTime.enabled')),
      row('First-time color', color('firstTime.color')),
    ),
    section(
      'Auto-claim',
      row('Bonus channel points', toggle('autoClaim.points'), 'Presses the gift button under chat when it appears'),
      row(
        'Drops',
        toggle('autoClaim.drops'),
        'Presses Claim on the "You scored a Drop!" chat message, and on the Drops inventory page',
      ),
    ),
    section(
      'Chat history',
      row(
        'Save chat history',
        toggle('history.enabled'),
        "Shown on a person's card in channels you don't moderate. Only what you saw with chat open",
      ),
      row('Keep for', retention()),
      historyStorage(),
    ),
    section(
      'Highlights',
      row('Highlight keywords', toggle('highlights.enabled'), 'Case-insensitive, whole words'),
      keywords('highlights.keywords', true),
      row('Highlight color', color('highlights.color')),
      row('Play a sound', toggle('highlights.sound'), 'Not for your own messages'),
      row('Sound', soundPicker('highlights.tone', 'highlights.volume')),
      row('Sound volume', number('highlights.volume', 0, 1, 0.05)),
    ),
    section(
      'Blocked words',
      row(
        'Hide messages with these words',
        toggle('blocked.enabled'),
        'Case-insensitive, whole words. Your own messages are never hidden',
      ),
      keywords('blocked.keywords', false),
      row(
        'How to hide them',
        select('blocked.mode', [
          ['hide', 'Hide completely'],
          ['collapse', 'Collapse, click to show'],
          ['blur', 'Blur, hover to read'],
          ['faded', 'Fade'],
        ]),
      ),
    ),
    section(
      'Mod alerts',
      el('p', { className: 'note' }, "Sounds in channels you moderate. Never for something you did yourself."),
      row(
        'Monitored or restricted user chats',
        toggle('modAlerts.lowTrust'),
        'Users you or other mods marked as suspicious',
      ),
      row('Sound', soundPicker('modAlerts.lowTrustSound', 'modAlerts.volume')),
      row('Another mod takes an action', toggle('modAlerts.modActions'), 'Bans, timeouts, deletes, chat modes, AutoMod…'),
      row('Sound', soundPicker('modAlerts.modActionSound', 'modAlerts.volume')),
      row('Volume', number('modAlerts.volume', 0, 1, 0.05)),
    ),
    section(
      'Player',
      row('Reset player button', toggle('player.resetButton')),
      row('Audio leveler button', toggle('audio.button')),
      row('Audio leveler on', toggle('audio.enabled'), 'Remembered for every stream'),
      row(
        'Preset',
        select('audio.preset', [
          ['balanced', 'Balanced'],
          ['voice', 'Voice'],
          ['night', 'Night'],
          ['music', 'Music (3-band)'],
          ['custom', 'Custom'],
        ]),
      ),
      row('Target loudness', number('audio.targetLufs', -30, -10, 1, ' LUFS'), 'Streams are leveled to this'),
      row('Max boost', number('audio.maxBoostDb', 0, 24, 1, ' dB')),
      row('Output gain', number('audio.outputGainDb', -12, 12, 1, ' dB')),
      custom && row('Threshold', number('audio.custom.threshold', -60, 0, 1, ' dB')),
      custom && row('Ratio', number('audio.custom.ratio', 1, 20, 0.5, ':1')),
      custom && row('Knee', number('audio.custom.knee', 0, 40, 1, ' dB')),
      custom && row('Attack', number('audio.custom.attack', 0, 0.2, 0.001, ' s')),
      custom && row('Release', number('audio.custom.release', 0.01, 1, 0.01, ' s')),
      custom && row('3-band', toggle('audio.custom.multiband')),
      custom && row('Voice EQ', toggle('audio.custom.voiceEq')),
    ),
    el(
      'footer',
      {},
      el('button', {
        type: 'button',
        className: 'link',
        textContent: 'Reset all settings',
        onclick: () => {
          if (confirm('Reset all Glint settings to defaults?')) {
            settings = structuredClone(DEFAULT_SETTINGS);
            void settingsItem.setValue(settings);
            render();
          }
        },
      }),
    ),
  );
  if (document.scrollingElement) document.scrollingElement.scrollTop = scroll;
}

void Promise.all([loadSettings(), loadState()]).then(([s, state]) => {
  settings = s;
  myName = meLabel(state);
  render();
  void refreshHistoryCount();
});

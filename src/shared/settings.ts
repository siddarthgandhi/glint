// Settings shared by the popup, the content script and the page script.

export type DeletedMode = 'twitch' | 'faded' | 'strike' | 'highlight' | 'hide';
/** How a message with a blocked word is shown. */
export type BlockedMode = 'hide' | 'collapse' | 'blur' | 'faded';
export const BLOCKED_MODES: BlockedMode[] = ['hide', 'collapse', 'blur', 'faded'];
export type AudioPreset = 'balanced' | 'voice' | 'night' | 'music' | 'custom';

/** Placeholder keyword that is replaced with your own Twitch username. */
export const ME_KEYWORD = '{me}';

export interface Settings {
  emotes: {
    seventv: boolean;
    bttv: boolean;
    ffz: boolean;
    /** Live 7TV emote set updates (emotes added/removed while you watch). */
    seventvLive: boolean;
    /** 7TV/BTTV/FFZ emote names you type turn into pictures in the chat box, like Twitch's. */
    inChatBox: boolean;
    /**
     * 7TV emotes that 7TV hasn't approved for its public directory ("unlisted";
     * often explicit). Off by default, as in BTTV: they show as plain text.
     */
    seventvUnlisted: boolean;
    /** BTTV and FFZ emote effects: "w! KEKW", "KEKW ffzX" (emotes/effects.ts). */
    effects: boolean;
  };
  tabComplete: {
    enabled: boolean;
    /** Emotes are offered before usernames. */
    emotesFirst: boolean;
    includeUsers: boolean;
    /** Show previous/next matches above the chat box while cycling. */
    carousel: boolean;
    /** Typing ":name" lists matching emotes from every source (like BTTV). */
    colonSuggestions: boolean;
  };
  emoteMenu: {
    /** Twitch's emote button opens Glint's menu instead of Twitch's picker. */
    replaceTwitch: boolean;
  };
  /** 7TV cosmetics. */
  cosmetics: {
    /** Gradient/image username colors. */
    paints: boolean;
    /** 7TV subscribers' personal emotes, shown in their messages. */
    personalEmotes: boolean;
    /**
     * Tell 7TV you're in the channel (your Twitch id + channel id), like the
     * 7TV extension does. Needed to get your own personal emotes and so other
     * 7TV users see your paint and personal emotes.
     */
    sharePresence: boolean;
  };
  deleted: {
    mode: DeletedMode;
  };
  chat: {
    /** Up/Down in the chat box cycle through the messages you sent (chat/message-history.ts). */
    messageHistory: boolean;
    /**
     * Drop a chat message that is sent again (same text) within a moment of
     * the first. Works around Twitch occasionally sending a message twice.
     */
    sendGuard: boolean;
    /**
     * Twitch's mod icons on each message (ban, timeout, warn, delete) go in
     * one button's menu, so they're harder to hit by accident.
     */
    modMenu: boolean;
    /** Show "X was timed out / banned" lines even when you're not a mod. */
    modActions: boolean;
  };
  /** Press Twitch's own claim buttons for you. */
  autoClaim: {
    /** The bonus channel points gift under chat. */
    points: boolean;
    /** Drops: the "Claim" chat message while watching, and the inventory page. */
    drops: boolean;
  };
  /** Saved chat history on user cards (for channels you don't moderate). */
  history: {
    /** Save messages, timeouts and bans while chat is open. */
    enabled: boolean;
    /** How long to keep them: one of RETENTION_DAYS in shared/history.ts. */
    days: number;
  };
  firstTime: {
    enabled: boolean;
    color: string;
  };
  highlights: {
    enabled: boolean;
    keywords: string[];
    color: string;
    sound: boolean;
    /** Which sound (an id from shared/sounds.ts). */
    tone: string;
    /** 0..1 */
    volume: number;
  };
  /** Messages containing these words are hidden (your own never are). */
  blocked: {
    enabled: boolean;
    keywords: string[];
    mode: BlockedMode;
  };
  /**
   * Sounds for moderators, from Twitch's mod-only live events. Never for
   * something you did yourself.
   */
  modAlerts: {
    /** A monitored or restricted ("low trust") user sent a message. */
    lowTrust: boolean;
    lowTrustSound: string;
    /** Another mod (or AutoMod) did something: ban, timeout, delete, slow mode... */
    modActions: boolean;
    modActionSound: string;
    /** 0..1 */
    volume: number;
  };
  player: {
    resetButton: boolean;
  };
  audio: {
    /** Show the audio button in the player. */
    button: boolean;
    /** Leveler on/off. Remembered across streams and reloads. */
    enabled: boolean;
    preset: AudioPreset;
    /** Loudness target in LUFS for the leveler. */
    targetLufs: number;
    /** Largest boost the leveler may apply (dB). */
    maxBoostDb: number;
    /** Extra gain after processing (dB). */
    outputGainDb: number;
    custom: {
      threshold: number;
      knee: number;
      ratio: number;
      attack: number;
      release: number;
      multiband: boolean;
      voiceEq: boolean;
    };
  };
}

export const DEFAULT_SETTINGS: Settings = {
  emotes: { seventv: true, bttv: true, ffz: true, seventvLive: true, seventvUnlisted: false, inChatBox: true, effects: true },
  tabComplete: { enabled: true, emotesFirst: true, includeUsers: true, carousel: true, colonSuggestions: true },
  emoteMenu: { replaceTwitch: true },
  // Firefox asks before your Twitch ID goes to 7TV, so there it starts off (shared/data-consent.ts).
  cosmetics: { paints: true, personalEmotes: true, sharePresence: !import.meta.env.FIREFOX },
  deleted: { mode: 'faded' },
  chat: { messageHistory: true, sendGuard: true, modActions: true, modMenu: true },
  autoClaim: { points: true, drops: true },
  history: { enabled: true, days: 30 },
  firstTime: { enabled: true, color: '#2ecc71' },
  highlights: {
    enabled: true,
    keywords: [ME_KEYWORD],
    color: '#e8a33d',
    sound: true,
    tone: 'chime',
    volume: 0.5,
  },
  blocked: { enabled: true, keywords: [], mode: 'hide' },
  modAlerts: {
    lowTrust: true,
    lowTrustSound: 'alert',
    modActions: true,
    modActionSound: 'knock',
    volume: 0.5,
  },
  player: { resetButton: true },
  audio: {
    button: true,
    enabled: false,
    preset: 'balanced',
    targetLufs: -16,
    maxBoostDb: 12,
    outputGainDb: 0,
    custom: {
      threshold: -24,
      knee: 12,
      ratio: 4,
      attack: 0.005,
      release: 0.25,
      multiband: false,
      voiceEq: false,
    },
  },
};

/** Per-user state that isn't a "setting" (recent emotes etc). */
export interface State {
  recentEmotes: string[];
  /**
   * Who you're logged in as on Twitch, last seen by the Twitch page. Only
   * for showing your name in settings: the {me} keyword itself always
   * follows whoever is logged in.
   */
  me: { login: string; displayName: string };
}

export const DEFAULT_STATE: State = { recentEmotes: [], me: { login: '', displayName: '' } };

/** What the {me} keyword chip says in settings: your name, once Glint has seen it. */
export function meLabel(state: State): string {
  return state.me.displayName || state.me.login || 'your username';
}

type Plain = Record<string, unknown>;
const isPlain = (v: unknown): v is Plain =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Deep-merges `input` over `defaults`, keeping only keys and value types that
 * exist in `defaults`. Used for anything read from storage or posted by the page.
 */
export function sanitize<T>(defaults: T, input: unknown): T {
  if (isPlain(defaults)) {
    const out: Plain = {};
    const src = isPlain(input) ? input : {};
    for (const key of Object.keys(defaults)) {
      out[key] = sanitize((defaults as Plain)[key], src[key]);
    }
    return out as T;
  }
  if (Array.isArray(defaults)) {
    if (!Array.isArray(input)) return defaults;
    return input.filter((x) => typeof x === 'string').slice(0, 200) as T;
  }
  if (typeof input === typeof defaults) {
    if (typeof input === 'number' && !Number.isFinite(input)) return defaults;
    return input as T;
  }
  return defaults;
}

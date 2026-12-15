// Emote effects, as BetterTTV and FrankerFaceZ draw them.
//
// BTTV: a prefix word before an emote changes it, and several combine:
// "w! h! KEKW" is a wide, mirrored KEKW. The prefix words aren't shown.
//
// FFZ: "modifier" emotes such as ffzW or ffzX change the emote before them
// ("KEKW ffzW") and usually aren't drawn themselves. Which effect a modifier
// has is a set of bit flags in FFZ's API. ffzW, ffzX, ffzY and ffzCursed are
// for everyone; FFZ's supporters also get ffzHyper, ffzRainbow, ffzSpin and
// others, drawn only in their own messages (emotes/store.ts).
//
// Effects become `glint-fx--<name>` classes on the emote (styles.css), so
// they work the same on 7TV/BTTV/FFZ emotes and on Twitch's own.

export type Effect =
  | 'wide'
  | 'flipX'
  | 'flipY'
  | 'rotateLeft'
  | 'rotateRight'
  | 'cursed'
  | 'red'
  | 'rainbow'
  | 'shake'
  | 'spin'
  | 'jam'
  | 'bounce'
  | 'slide'
  | 'arrive'
  | 'leave';

/** BTTV's prefix words. `z!` (zero space) only joins the emote to the one before it. */
export const BTTV_PREFIXES: Readonly<Record<string, Effect | 'noSpace'>> = {
  'w!': 'wide',
  'h!': 'flipX',
  'v!': 'flipY',
  'z!': 'noSpace',
  'c!': 'cursed',
  'l!': 'rotateLeft',
  'r!': 'rotateRight',
  'p!': 'rainbow',
  's!': 'shake',
};

/** FFZ: the modifier itself isn't drawn. */
export const FFZ_HIDDEN = 1;

/** FFZ's modifier flag bits, as its API reports them (see the file comment). */
const FFZ_FLAGS: ReadonlyArray<[number, Effect]> = [
  [2, 'flipX'],
  [4, 'flipY'],
  [8, 'wide'],
  [16, 'slide'],
  [32, 'arrive'],
  [64, 'leave'],
  [128, 'spin'],
  [2048, 'rainbow'],
  [4096, 'red'],
  [8192, 'shake'],
  [16384, 'cursed'],
  [32768, 'jam'],
  [65536, 'bounce'],
];

/** The effects in an FFZ `modifier_flags` value; unknown bits are ignored. Pure. */
export function ffzEffects(flags: number): Effect[] {
  return FFZ_FLAGS.filter(([bit]) => (flags & bit) !== 0).map(([, effect]) => effect);
}

const FX_CLASS = 'glint-fx';

/** Puts exactly these effects on an emote element (removing any it had). */
export function setEffects(el: Element, effects: readonly Effect[]) {
  for (const c of [...el.classList]) if (c.startsWith(FX_CLASS)) el.classList.remove(c);
  if (!effects.length) return;
  el.classList.add(FX_CLASS, ...new Set(effects.map((e) => `${FX_CLASS}--${e}`)));
}

/** Adds effects to the ones an emote element already has. */
export function addEffects(el: Element, effects: readonly Effect[]) {
  if (!effects.length) return;
  el.classList.add(FX_CLASS, ...effects.map((e) => `${FX_CLASS}--${e}`));
}

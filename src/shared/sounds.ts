// Alert sounds, synthesized with Web Audio so Glint ships no audio files.
// Browsers have no library of system sounds a page or extension can play, so
// each sound here is a few oscillator notes. Used by the Twitch page (alerts)
// and the settings (Test buttons), so both sound the same.

export interface Note {
  /** Hz */
  freq: number;
  /** Start, seconds after the sound begins. */
  at: number;
  /** Seconds until it has faded out. */
  dur: number;
  wave?: OscillatorType;
  /** Slide to this pitch over the note. */
  to?: number;
  /** Relative loudness, 0..1 (default 1). */
  gain?: number;
}

export const SOUNDS = {
  chime: [
    { freq: 880, at: 0, dur: 0.45 },
    { freq: 1318.5, at: 0.11, dur: 0.45 },
  ],
  ping: [{ freq: 1568, at: 0, dur: 0.35 }],
  bell: [
    { freq: 659, at: 0, dur: 1.2 },
    { freq: 1318, at: 0, dur: 0.8, gain: 0.4 },
    { freq: 1976, at: 0, dur: 0.5, gain: 0.2 },
  ],
  pop: [{ freq: 520, to: 180, at: 0, dur: 0.12, wave: 'triangle' }],
  blip: [
    { freq: 1046.5, at: 0, dur: 0.08, wave: 'triangle' },
    { freq: 1046.5, at: 0.1, dur: 0.08, wave: 'triangle' },
  ],
  alert: [
    { freq: 784, at: 0, dur: 0.16, wave: 'square', gain: 0.35 },
    { freq: 587, at: 0.18, dur: 0.16, wave: 'square', gain: 0.35 },
    { freq: 784, at: 0.36, dur: 0.22, wave: 'square', gain: 0.35 },
  ],
  knock: [
    { freq: 220, to: 120, at: 0, dur: 0.09 },
    { freq: 220, to: 120, at: 0.14, dur: 0.09 },
  ],
} satisfies Record<string, Note[]>;

export type SoundId = keyof typeof SOUNDS;

export const SOUND_NAMES: Record<SoundId, string> = {
  chime: 'Chime',
  ping: 'Ping',
  bell: 'Bell',
  pop: 'Pop',
  blip: 'Blip',
  alert: 'Alert',
  knock: 'Knock',
};

/** A known sound id, or the chime for anything else (old or hand-edited settings). Pure. */
export function soundId(id: unknown): SoundId {
  return typeof id === 'string' && id in SOUNDS ? (id as SoundId) : 'chime';
}

/** How long a sound lasts, in seconds. Pure. */
export function soundLength(id: SoundId): number {
  return Math.max(...SOUNDS[id].map((n: Note) => n.at + n.dur));
}

/** Plays `id` on `ctx` at `volume` (0..1). */
export function playSound(ctx: AudioContext, id: unknown, volume: number) {
  const t = ctx.currentTime + 0.01;
  const out = ctx.createGain();
  out.gain.value = Math.max(0, Math.min(1, volume)) * 0.5;
  out.connect(ctx.destination);
  for (const n of SOUNDS[soundId(id)] as Note[]) {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    const start = t + n.at;
    osc.type = n.wave ?? 'sine';
    osc.frequency.setValueAtTime(n.freq, start);
    if (n.to) osc.frequency.exponentialRampToValueAtTime(n.to, start + n.dur);
    env.gain.setValueAtTime(0, start);
    env.gain.linearRampToValueAtTime(n.gain ?? 1, start + 0.01);
    env.gain.exponentialRampToValueAtTime(0.001, start + n.dur);
    osc.connect(env).connect(out);
    osc.start(start);
    osc.stop(start + n.dur + 0.05);
  }
}

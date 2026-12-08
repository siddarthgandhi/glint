import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, sanitize } from '@/shared/settings';

describe('sanitize', () => {
  it('returns defaults for garbage input', () => {
    expect(sanitize(DEFAULT_SETTINGS, null)).toEqual(DEFAULT_SETTINGS);
    expect(sanitize(DEFAULT_SETTINGS, 'nope')).toEqual(DEFAULT_SETTINGS);
  });

  it('keeps valid values and fills in missing ones', () => {
    const out = sanitize(DEFAULT_SETTINGS, { deleted: { mode: 'strike' } });
    expect(out.deleted.mode).toBe('strike');
    expect(out.audio).toEqual(DEFAULT_SETTINGS.audio);
  });

  it('drops unknown keys and wrong types', () => {
    const out = sanitize(DEFAULT_SETTINGS, {
      evil: true,
      highlights: { volume: 'loud', keywords: ['a', 5, 'b'] },
      audio: { targetLufs: Number.NaN },
    }) as unknown as Record<string, unknown>;
    expect(out.evil).toBeUndefined();
    const s = out as unknown as typeof DEFAULT_SETTINGS;
    expect(s.highlights.volume).toBe(DEFAULT_SETTINGS.highlights.volume);
    expect(s.highlights.keywords).toEqual(['a', 'b']);
    expect(s.audio.targetLufs).toBe(DEFAULT_SETTINGS.audio.targetLufs);
  });

  it('has your username as the first default keyword', () => {
    expect(DEFAULT_SETTINGS.highlights.keywords[0]).toBe('{me}');
  });
});

describe('your name on the {me} keyword', () => {
  it('shows your display name once seen, else your login, else a placeholder', async () => {
    const { meLabel, DEFAULT_STATE, sanitize } = await import('@/shared/settings');
    expect(meLabel(DEFAULT_STATE)).toBe('your username');
    expect(meLabel({ ...DEFAULT_STATE, me: { login: 'sid', displayName: '' } })).toBe('sid');
    expect(meLabel({ ...DEFAULT_STATE, me: { login: 'sid', displayName: 'Sid' } })).toBe('Sid');
    // Older saved state without "me" still loads.
    expect(sanitize(DEFAULT_STATE, { recentEmotes: ['KEKW'] })).toEqual({
      recentEmotes: ['KEKW'],
      me: { login: '', displayName: '' },
    });
  });
});

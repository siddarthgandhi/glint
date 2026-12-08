import { describe, expect, it } from 'vitest';
import { rankCandidates } from '@/page/chat/tab-complete';

const emotes = [
  { code: 'PepePls', scope: 'global' as const },
  { code: 'Pepega', scope: 'channel' as const },
  { code: 'pepeD', scope: 'channel' as const },
  { code: 'PepoG', scope: 'channel' as const },
  { code: 'KEKW', scope: 'global' as const },
];
const users = ['PepegaFan99', 'alice', 'Aaron']; // most recent first
const opts = { emotesFirst: true, includeUsers: true };

describe('rankCandidates', () => {
  it('puts emotes before usernames', () => {
    const out = rankCandidates('Pep', emotes, users, opts);
    expect(out.at(-1)).toBe('PepegaFan99');
    expect(out.slice(0, -1)).not.toContain('PepegaFan99');
  });

  it('ranks exact-case, then channel, then shorter, then A-Z', () => {
    expect(rankCandidates('Pep', emotes, [], opts)).toEqual([
      'PepoG', // exact case, channel, length 5
      'Pepega', // exact case, channel, length 6
      'PepePls', // exact case, global
      'pepeD', // different case
    ]);
  });

  it('is case-insensitive', () => {
    expect(rankCandidates('kek', emotes, [], opts)).toEqual(['KEKW']);
  });

  it('completes only usernames after @ and keeps the @', () => {
    expect(rankCandidates('@a', emotes, users, opts)).toEqual(['@alice', '@Aaron']);
    expect(rankCandidates('@', emotes, users, opts)).toHaveLength(3);
  });

  it('respects the settings', () => {
    expect(rankCandidates('a', emotes, users, { emotesFirst: true, includeUsers: false })).toEqual([]);
    const usersFirst = rankCandidates('Pep', emotes, users, { emotesFirst: false, includeUsers: true });
    expect(usersFirst[0]).toBe('PepegaFan99');
  });

  it('returns nothing for an empty word', () => {
    expect(rankCandidates('', emotes, users, opts)).toEqual([]);
  });
});

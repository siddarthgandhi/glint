import { describe, expect, it } from 'vitest';
import { buildKeywordRegex } from '@/page/chat/highlights';

const me = { login: 'sidd', displayName: 'Sidd' };

describe('buildKeywordRegex', () => {
  it('expands {me} to login and display name', () => {
    const re = buildKeywordRegex(['{me}'], me)!;
    expect(re.test('hey sidd how are you')).toBe(true);
    expect(re.test('@Sidd hi')).toBe(true);
    expect(re.test('SIDD!!')).toBe(true);
  });

  it('matches whole words only', () => {
    const re = buildKeywordRegex(['{me}', 'pog'], me)!;
    expect(re.test('considered it')).toBe(false); // "sid" inside a word
    expect(re.test('siddharth')).toBe(false);
    expect(re.test('pogchamp')).toBe(false);
    expect(re.test('that was pog.')).toBe(true);
  });

  it('handles keywords with regex characters and unicode', () => {
    const re = buildKeywordRegex(['c++', 'café'], null)!;
    expect(re.test('I love c++ ok')).toBe(true);
    expect(re.test('cxx')).toBe(false);
    expect(re.test('at the café')).toBe(true);
    expect(re.test('cafés')).toBe(false);
  });

  it('returns null when there is nothing to match', () => {
    expect(buildKeywordRegex([], me)).toBeNull();
    expect(buildKeywordRegex(['  '], me)).toBeNull();
    // {me} while logged out
    expect(buildKeywordRegex(['{me}'], null)).toBeNull();
  });
});

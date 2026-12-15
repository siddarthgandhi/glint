import { describe, expect, it } from 'vitest';
import { caretAtStart, editorText, firstLeafPath, SentHistory } from '@/page/chat/message-history';

describe('SentHistory', () => {
  it('Up walks back through sent messages and stops at the oldest', () => {
    const h = new SentHistory();
    h.add('one');
    h.add('two');
    h.add('three');
    expect(h.older('')).toBe('three');
    expect(h.older('three')).toBe('two');
    expect(h.older('two')).toBe('one');
    expect(h.older('one')).toBe('one');
  });

  it('Down goes forward, then brings back what you had typed', () => {
    const h = new SentHistory();
    h.add('one');
    h.add('two');
    h.older('half-typed');
    h.older('two');
    expect(h.newer()).toBe('two');
    expect(h.newer()).toBe('half-typed');
    expect(h.shown()).toBeNull();
    expect(h.newer()).toBeNull(); // not cycling any more
  });

  it('has nothing to show before you send anything', () => {
    const h = new SentHistory();
    expect(h.older('typing')).toBeNull();
    expect(h.newer()).toBeNull();
  });

  it('skips blanks and repeats, keeps only the newest messages, and sending ends a cycle', () => {
    const h = new SentHistory(3);
    for (const m of ['a', '  ', 'b', 'b', 'c', 'd']) h.add(m);
    expect([h.older(''), h.older(''), h.older(''), h.older('')]).toEqual(['d', 'c', 'b', 'b']);
    h.add('e');
    expect(h.shown()).toBeNull();
    expect(h.older('')).toBe('e');
  });
});

const para = (...children: unknown[]) => [{ type: 'paragraph', children }];

describe('editorText', () => {
  it('reads text and Twitch emote pictures by name', () => {
    expect(editorText(para({ text: 'hi ' }, { type: 'emote', emoteName: 'Kappa', children: [{ text: '' }] }, { text: ' there' }))).toBe(
      'hi Kappa there',
    );
    expect(editorText(para({ text: '' }))).toBe('');
  });
});

describe('caretAtStart', () => {
  const at = (path: number[], offset: number) => ({ anchor: { path, offset }, focus: { path, offset } });

  it('is true only with the caret at the start of the first text', () => {
    const doc = para({ text: 'hello' });
    expect(firstLeafPath(doc)).toEqual([0, 0]);
    expect(caretAtStart(doc, at([0, 0], 0))).toBe(true);
    expect(caretAtStart(doc, at([0, 0], 2))).toBe(false);
    expect(caretAtStart(doc, null)).toBe(false);
  });

  it('is false after an emote picture', () => {
    const doc = para({ text: '' }, { type: 'emote', emoteName: 'Kappa', children: [{ text: '' }] }, { text: 'x' });
    expect(caretAtStart(doc, at([0, 2], 0))).toBe(false);
    expect(caretAtStart(doc, at([0, 0], 0))).toBe(true);
  });

  it('is false with a selection', () => {
    const doc = para({ text: 'hello' });
    expect(caretAtStart(doc, { anchor: { path: [0, 0], offset: 0 }, focus: { path: [0, 0], offset: 3 } })).toBe(false);
  });
});

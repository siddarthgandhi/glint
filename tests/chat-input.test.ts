// Twitch's chat box turns a Twitch emote name into a picture node once a space
// follows it. Tab completion must still see "Kappa " there, and replace it.

import { describe, expect, it, vi } from 'vitest';
import { pointBack, replaceLineEnd, segmentsBefore } from '@/page/chat/input';
import type { SlateEditor } from '@/page/twitch';

const text = (t: string) => ({ type: 'text', text: t });
const emote = (name: string) => ({ type: 'emote', emoteName: name, children: [text('')] });

// "hi " [Kappa] " " with the caret at the end: what Twitch leaves after
// Glint inserts "Kappa ".
const converted = [{ type: 'paragraph', children: [text('hi '), emote('Kappa'), text(' ')] }];
const caretAfter = { path: [0, 2], offset: 1 };

describe('reading the chat box around Twitch emote pictures', () => {
  it('reads a picture as its emote name', () => {
    const segs = segmentsBefore(converted, caretAfter)!;
    expect(segs.map((s) => s.text).join('')).toBe('hi Kappa ');
    expect(segs.map((s) => s.emote)).toEqual([false, true, false]);
  });

  it('stops at the caret', () => {
    const plain = [{ type: 'paragraph', children: [text('hi Kap more')] }];
    expect(segmentsBefore(plain, { path: [0, 0], offset: 6 })!.map((s) => s.text)).toEqual(['hi Kap']);
  });

  it('gives up when the caret is not in text', () => {
    expect(segmentsBefore(converted, { path: [0, 1], offset: 0 })).toBeNull();
  });

  it('counts back over a picture as a whole', () => {
    const segs = segmentsBefore(converted, caretAfter)!;
    // "Kappa " = 6 characters back: before the picture, at the end of "hi ".
    expect(pointBack(segs, 6)).toEqual({ path: [0, 0], offset: 3 });
    // 1 back: just the space.
    expect(pointBack(segs, 1)).toEqual({ path: [0, 2], offset: 0 });
    // Into the middle of a picture: the whole picture goes.
    expect(pointBack(segs, 3)).toEqual({ path: [0, 0], offset: 3 });
    // Into the text before it.
    expect(pointBack(segs, 8)).toEqual({ path: [0, 0], offset: 1 });
  });

  it('replaces the picture and its space with the next completion', () => {
    const editor = { children: converted, delete: vi.fn(), insertText: vi.fn() } as unknown as SlateEditor;
    const segments = segmentsBefore(converted, caretAfter)!;
    replaceLineEnd({ editor, before: 'hi Kappa ', segments, caret: caretAfter }, 6, 'KappaPride ');
    expect(editor.delete).toHaveBeenCalledWith({ at: { anchor: { path: [0, 0], offset: 3 }, focus: caretAfter } });
    expect(editor.insertText).toHaveBeenCalledWith('KappaPride ');
  });
});

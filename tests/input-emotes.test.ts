// 7TV/BTTV/FFZ emotes as pictures in Twitch's chat box (a Slate editor).

import { describe, expect, it, vi } from 'vitest';
import { convertEmotes, emoteNode, wordsToConvert } from '@/page/chat/input-emotes';
import type { Emote } from '@/page/emotes/providers';
import type { SlateEditor } from '@/page/twitch';

const emote = (code: string) => ({ code, urls: [`${code}/1x`, `${code}/2x`, `${code}/4x`] }) as unknown as Emote;
const known = new Map(['catJAM', 'Clap', 'OMEGALUL'].map((c) => [c, emote(c)]));
const find = (c: string) => known.get(c);

describe('which words become pictures', () => {
  it('finished emote names: followed by a space', () => {
    const got = wordsToConvert('hi catJAM and Clap OMEGALUL', null, find);
    expect(got.map((w) => [w.start, w.end, (w.emote as Emote).code])).toEqual([
      [3, 9, 'catJAM'],
      [14, 18, 'Clap'],
    ]); // OMEGALUL has no space after it yet
  });

  it("not the word you're typing or just finished at the caret", () => {
    expect(wordsToConvert('catJAM ', 6, find)).toEqual([]); // caret right after the name
    expect(wordsToConvert('catJAM ', 7, find)).toHaveLength(1); // after the space
    expect(wordsToConvert('cat catJAM x', 2, find)).toHaveLength(1);
  });

  it('exact names only', () => {
    expect(wordsToConvert('catjam Clap, ', null, find)).toEqual([]);
  });
});

describe('Twitch emote nodes', () => {
  it("are what Twitch's chat box draws from image URLs, and sends as the name", () => {
    expect(emoteNode(emote('catJAM'))).toEqual({
      type: 'emote',
      emoteName: 'catJAM',
      emoteData: {
        type: 6,
        content: { alt: 'catJAM', images: { themed: false, sources: { '1x': 'catJAM/1x', '2x': 'catJAM/2x', '4x': 'catJAM/4x' } } },
      },
      children: [{ type: 'text', text: '' }],
    });
  });

  it('replaces each name, last first so earlier positions stay right, skipping existing pictures', () => {
    const insertNodes = vi.fn();
    const editor = {
      children: [
        { type: 'paragraph', children: [{ text: 'a catJAM b Clap ' }, { type: 'emote', emoteName: 'Kappa', children: [{ text: '' }] }, { text: ' ok' }] },
      ],
      selection: { anchor: { path: [0, 2], offset: 3 }, focus: { path: [0, 2], offset: 3 } },
      insertNodes,
    } as unknown as SlateEditor;
    expect(convertEmotes(editor, find)).toBe(2);
    expect(insertNodes.mock.calls.map(([node, opts]) => [node.emoteName, opts.at.anchor, opts.at.focus])).toEqual([
      ['Clap', { path: [0, 0], offset: 11 }, { path: [0, 0], offset: 15 }],
      ['catJAM', { path: [0, 0], offset: 2 }, { path: [0, 0], offset: 8 }],
    ]);
  });
});

// The ":" list must follow every edit, including ones Twitch's editor makes
// itself (Backspace), which fire "beforeinput" but no "input".

import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { Emote } from '@/page/emotes/providers';

const emote = (code: string): Emote =>
  ({ id: code, code, provider: '7tv', scope: 'global', urls: ['a', 'b', 'c'], zeroWidth: false }) as unknown as Emote;
vi.mock('@/page/emotes/store', async (orig) => ({
  ...(await orig<typeof import('@/page/emotes/store')>()),
  allEmotes: () => [emote('catJAM'), emote('catKISS'), emote('Clap')],
}));

const { startEmoteSuggest } = await import('@/page/ui/emote-suggest');

/** Twitch's chat box: a Slate editor (faked) behind the chat input's React props. */
function chatBox() {
  document.body.innerHTML = `<div class="chat-input"><div data-a-target="chat-input" contenteditable="true"></div></div>`;
  const el = document.querySelector<HTMLElement>('[data-a-target="chat-input"]')!;
  const editor = {
    children: [{ type: 'paragraph', children: [{ text: '' }] }],
    selection: null as unknown,
  };
  (el as unknown as Record<string, unknown>)['__reactFiber$test'] = { memoizedProps: { editor }, return: null };
  /** What the editor holds now, caret at the end. */
  const set = (text: string) => {
    editor.children = [{ type: 'paragraph', children: [{ text }] }];
    const point = { path: [0, 0], offset: text.length };
    editor.selection = { anchor: point, focus: point };
  };
  return { el, set };
}

const shown = () => [...document.querySelectorAll('.glint-suggest-code')].map((c) => c.textContent);
const tick = () => new Promise((r) => setTimeout(r, 1));

describe('":" emote suggestions', () => {
  beforeAll(startEmoteSuggest);

  it('come back when Backspace takes you from no matches to some', async () => {
    const { el, set } = chatBox();
    el.focus();
    set(':cat');
    el.dispatchEvent(new InputEvent('input', { bubbles: true }));
    await tick();
    expect(shown()).toEqual(['catJAM', 'catKISS']);
    expect(document.documentElement.classList.contains('glint-suggesting')).toBe(true);

    set(':catx');
    el.dispatchEvent(new InputEvent('input', { bubbles: true }));
    await tick();
    expect(shown()).toEqual([]); // nothing matches

    // Backspace: Twitch's editor cancels the browser's edit and deletes itself.
    el.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, inputType: 'deleteContentBackward' }));
    set(':cat');
    await tick();
    expect(shown()).toEqual(['catJAM', 'catKISS']);
    expect(document.documentElement.classList.contains('glint-suggesting')).toBe(true); // Twitch's list hidden
  });

  it('follow the caret when it moves without an edit', async () => {
    const { el, set } = chatBox();
    el.focus();
    set(':cl');
    document.dispatchEvent(new Event('selectionchange'));
    await tick();
    expect(shown()).toEqual(['Clap']);
  });
});

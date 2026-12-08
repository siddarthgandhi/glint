// 7TV, BTTV and FFZ emotes as pictures in the chat box while you type, the way
// Twitch shows its own: once a name is followed by a space, it becomes Twitch's
// own emote element (a Slate inline node). Twitch sends that node as its name,
// so the message you send is unchanged text.
//
// Twitch draws an emote node from its Twitch emote ID when it has one, and
// otherwise from the image URLs it carries: Glint's nodes carry 7TV/BTTV/FFZ
// URLs and no ID. Tab completion and the ":" list read these nodes as their
// names, like Twitch's.

import { getSettings } from '../config';
import { getEmote } from '../emotes/store';
import { myPersonalEmotes } from '../emotes/cosmetics';
import type { Emote } from '../emotes/providers';
import { SEL, getChatEditor, type SlateEditor, type SlatePoint } from '../twitch';

/** Twitch's emote node for `e` (Twitch's parsed-emote type 6, without an emote ID). */
export function emoteNode(e: Pick<Emote, 'code' | 'urls'>) {
  return {
    type: 'emote',
    emoteName: e.code,
    emoteData: {
      type: 6,
      content: { alt: e.code, images: { themed: false, sources: { '1x': e.urls[0], '2x': e.urls[1], '4x': e.urls[2] } } },
    },
    children: [{ type: 'text', text: '' }],
  };
}

export interface WordMatch<T> {
  start: number;
  end: number;
  emote: T;
}

/**
 * Finished emote names in a piece of chat box text: followed by whitespace,
 * and not the word the caret is in or right after (you may still be typing
 * it). `caret` is the caret's offset in this text, or null. Pure.
 */
export function wordsToConvert<T>(text: string, caret: number | null, lookup: (code: string) => T | undefined): WordMatch<T>[] {
  const out: WordMatch<T>[] = [];
  for (const m of text.matchAll(/\S+/g)) {
    const start = m.index!;
    const end = start + m[0].length;
    if (end >= text.length || !/\s/.test(text[end]!)) continue;
    if (caret !== null && caret >= start && caret <= end) continue;
    const emote = lookup(m[0]);
    if (emote) out.push({ start, end, emote });
  }
  return out;
}

/** Third-party emotes you can use here, by name (your 7TV personal emotes first). */
function lookup(code: string): Emote | undefined {
  return myPersonalEmotes().find((e) => e.code === code) ?? getEmote(code);
}

/** Turns finished emote names in `editor` into pictures. Returns how many. */
export function convertEmotes(editor: SlateEditor, find: (code: string) => Emote | undefined = lookup): number {
  if (!editor.insertNodes) return 0;
  const sel = editor.selection;
  const caret: SlatePoint | null =
    sel && sel.anchor.offset === sel.focus.offset && sel.anchor.path.join() === sel.focus.path.join() ? sel.anchor : null;
  const jobs: { path: number[]; match: WordMatch<Emote> }[] = [];
  editor.children.forEach((para: any, pi: number) => {
    (para.children ?? []).forEach((leaf: any, li: number) => {
      if (leaf.type === 'emote' || typeof leaf.text !== 'string') return;
      const here = caret && caret.path[0] === pi && caret.path[1] === li ? caret.offset : null;
      for (const match of wordsToConvert(leaf.text, here, find)) jobs.push({ path: [pi, li], match });
    });
  });
  // Last first, so the paths and offsets of the earlier ones stay right.
  for (const { path, match } of jobs.reverse()) {
    editor.insertNodes(emoteNode(match.emote), {
      at: { anchor: { path, offset: match.start }, focus: { path, offset: match.end } },
    });
  }
  return jobs.length;
}

const hooked = new WeakSet<object>();

/** Converts after every change to the chat box: typing, pasting, Tab completion, the emote menu. */
function hook(editor: SlateEditor) {
  if (hooked.has(editor) || typeof editor.onChange !== 'function') return;
  hooked.add(editor);
  const original = editor.onChange.bind(editor);
  let queued = false;
  editor.onChange = (...args: unknown[]) => {
    original(...args);
    if (queued || !getSettings().emotes.inChatBox) return;
    // Not inside Slate's change handling: convert once it's done.
    queued = true;
    setTimeout(() => {
      queued = false;
      try {
        convertEmotes(editor);
      } catch (err) {
        console.warn('[glint] chat box emotes', err);
      }
    }, 0);
  };
}

export function startInputEmotes() {
  const tryHook = () => {
    const found = getChatEditor();
    if (found) hook(found.editor);
  };
  // The chat box (and its editor) is rebuilt on channel changes.
  window.addEventListener('focusin', (e) => (e.target as Element | null)?.closest?.(SEL.chatInput) && tryHook(), true);
  setInterval(tryHook, 2000);
  tryHook();
}

// Up/Down in the chat box cycle through the messages you sent, like BTTV.
//
// Up loads the previous message when the box is empty, the caret is at the very
// start, or you're already cycling; Down goes forward again, and past the newest
// brings back what you had typed before. Messages are recorded as they're
// actually sent (chat/transport.ts sees every send, by Enter or the Send button),
// for this tab, across channels. Glint's ":" list and Twitch's own suggestion
// list keep their arrow keys.

/* eslint-disable @typescript-eslint/no-explicit-any */

import { getSettings } from '../config';
import { getChatEditor, SEL, type SlateEditor, type SlatePoint } from '../twitch';
import { isSuggestOpen } from '../ui/emote-suggest';
import { onChatSend } from './transport';

/** How many sent messages to remember. */
export const HISTORY_SIZE = 50;

/** Your sent messages and where Up/Down are in them. Pure. */
export class SentHistory {
  /** Oldest first. */
  private items: string[] = [];
  /** The entry on show while cycling, or -1. */
  private index = -1;
  /** What was in the box when cycling began. */
  private draft = '';

  constructor(private readonly max = HISTORY_SIZE) {}

  add(text: string) {
    const t = text.trim();
    if (!t) return;
    if (this.items[this.items.length - 1] !== t) this.items.push(t);
    if (this.items.length > this.max) this.items.shift();
    this.reset();
  }

  /** Stops cycling (you sent, or edited what Up brought back). */
  reset() {
    this.index = -1;
    this.draft = '';
  }

  /** The entry on show while cycling, else null. */
  shown(): string | null {
    return this.index < 0 ? null : (this.items[this.index] ?? null);
  }

  /** Up: the next older message (the oldest stays put), or null if there are none. */
  older(current: string): string | null {
    if (!this.items.length) return null;
    if (this.index < 0) {
      this.draft = current;
      this.index = this.items.length - 1;
    } else if (this.index > 0) {
      this.index--;
    }
    return this.items[this.index]!;
  }

  /** Down: the next newer message, past the newest the draft; null if not cycling. */
  newer(): string | null {
    if (this.index < 0) return null;
    if (this.index < this.items.length - 1) return this.items[++this.index]!;
    const draft = this.draft;
    this.reset();
    return draft;
  }
}

/** The chat box's text, Twitch emote pictures as their names, lines joined by \n. Pure. */
export function editorText(children: any[]): string {
  const leaf = (n: any): string =>
    typeof n?.text === 'string'
      ? n.text
      : n?.type === 'emote'
        ? String(n.emoteName ?? '')
        : (n?.children ?? []).map(leaf).join('');
  return (children ?? []).map(leaf).join('\n');
}

/** Path of the first text leaf. Pure. */
export function firstLeafPath(children: any[]): number[] | null {
  const walk = (nodes: any[], path: number[]): number[] | null => {
    for (let i = 0; i < (nodes?.length ?? 0); i++) {
      const n = nodes[i];
      if (typeof n?.text === 'string') return [...path, i];
      if (Array.isArray(n?.children)) {
        const p = walk(n.children, [...path, i]);
        if (p) return p;
      }
    }
    return null;
  };
  return walk(children, []);
}

/** True if the caret is at the very start of the box (nothing before it). Pure. */
export function caretAtStart(children: any[], sel: SlateEditor['selection']): boolean {
  if (!sel) return false;
  const { anchor, focus } = sel;
  if (anchor.offset !== 0 || focus.offset !== 0 || anchor.path.join() !== focus.path.join()) return false;
  const first = firstLeafPath(children);
  if (!first) return false;
  if (anchor.path.join() === first.join()) return true;
  // An empty first leaf (Slate keeps one before an emote picture) counts as the start too.
  return editorText(children).length === 0;
}

/** Replaces everything in the box with `text`, caret at the end. */
function setText(editor: SlateEditor, text: string) {
  const first = firstLeafPath(editor.children);
  if (first && editorText(editor.children)) {
    const start: SlatePoint = { path: first, offset: 0 };
    editor.delete({ at: { anchor: start, focus: editor.end([]) } });
  }
  editor.select(editor.end([]));
  if (text) editor.insertText(text);
}

/** Twitch's own suggestion list (@names, :emotes) is open above the box. */
const twitchListOpen = () => !!document.querySelector(SEL.chatAutocomplete);

const history = new SentHistory();

function onKeyDown(e: KeyboardEvent) {
  if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
  if (e.shiftKey || e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return;
  if (!(e.target as Element | null)?.closest?.(SEL.chatInput)) return;
  if (!getSettings().chat.messageHistory || isSuggestOpen() || twitchListOpen()) return;
  const found = getChatEditor();
  if (!found) return;
  const { editor } = found;
  const text = editorText(editor.children);
  const cycling = history.shown() !== null && text.trim() === history.shown();
  if (!cycling) history.reset();

  let next: string | null = null;
  if (e.key === 'ArrowUp') {
    if (!cycling && text.trim() && !caretAtStart(editor.children, editor.selection)) return;
    next = history.older(text);
  } else if (cycling) {
    next = history.newer();
  }
  if (next === null) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  if (next !== text) setText(editor, next);
}

export function startMessageHistory() {
  onChatSend((m) => history.add(m.text));
  // Capture phase on window, like Tab completion, so we act before Twitch.
  window.addEventListener('keydown', onKeyDown, true);
}

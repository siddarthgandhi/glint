// Reading and editing Twitch's chat box through its Slate editor object.
// (Typing into the DOM directly doesn't work: Slate ignores it.)

/* eslint-disable @typescript-eslint/no-explicit-any */

import { getChatEditor, type SlateEditor, type SlatePoint } from '../twitch';

function nodeAt(editor: SlateEditor, path: number[]): any {
  let node: any = { children: editor.children };
  for (const i of path) node = node?.children?.[i];
  return node;
}

/** The text of the leaf the caret is in, and the caret offset inside it. */
export function caretContext(): { editor: SlateEditor; text: string; point: SlatePoint } | null {
  const found = getChatEditor();
  const sel = found?.editor.selection;
  if (!found || !sel) return null;
  const { anchor, focus } = sel;
  if (anchor.offset !== focus.offset || anchor.path.join() !== focus.path.join()) return null;
  const leaf = nodeAt(found.editor, anchor.path);
  if (typeof leaf?.text !== 'string') return null;
  return { editor: found.editor, text: leaf.text, point: anchor };
}

/** Replaces the `length` characters before the caret with `text`. */
export function replaceBeforeCaret(editor: SlateEditor, length: number, text: string) {
  if (length > 0) editor.delete({ distance: length, unit: 'character', reverse: true });
  editor.insertText(text);
}

// Twitch's chat box turns a Twitch emote name into an inline picture (a Slate
// node {type: 'emote', emoteName}) a moment after you type it and a space.
// So "Kappa " can be one text leaf, or a picture followed by " ". The helpers
// below read and replace the text before the caret either way.

/** A piece of the caret's line: a text leaf, or a Twitch emote picture (as its name). */
export interface Segment {
  path: number[];
  text: string;
  emote: boolean;
}

/**
 * The caret's line up to the caret, as segments, emote pictures by name.
 * Null if the caret isn't in a text leaf. Pure.
 */
export function segmentsBefore(children: any[], caret: SlatePoint): Segment[] | null {
  const blockPath = caret.path.slice(0, -1);
  const leafIndex = caret.path[caret.path.length - 1]!;
  const block = nodeAt({ children } as SlateEditor, blockPath);
  const kids: any[] = block?.children ?? [];
  const leaf = kids[leafIndex];
  if (typeof leaf?.text !== 'string') return null;
  const out: Segment[] = [];
  for (let i = 0; i < leafIndex; i++) {
    const k = kids[i];
    if (typeof k?.text === 'string') out.push({ path: [...blockPath, i], text: k.text, emote: false });
    else if (k?.type === 'emote') out.push({ path: [...blockPath, i], text: String(k.emoteName ?? ''), emote: true });
  }
  out.push({ path: caret.path, text: leaf.text.slice(0, caret.offset), emote: false });
  return out;
}

/**
 * The point `n` characters before the end of `segs`. An emote picture can't
 * be split: reaching into one puts the point before the whole picture. Pure.
 */
export function pointBack(segs: Segment[], n: number): SlatePoint {
  let left = n;
  for (let i = segs.length - 1; i >= 0; i--) {
    const seg = segs[i]!;
    if (!seg.emote && left <= seg.text.length) return { path: seg.path, offset: seg.text.length - left };
    left -= seg.text.length;
    if (seg.emote && left <= 0) {
      // Before the picture: the end of the text leaf Slate keeps in front of it.
      const prev = segs[i - 1];
      return prev && !prev.emote
        ? { path: prev.path, offset: prev.text.length }
        : { path: [...seg.path.slice(0, -1), 0], offset: 0 };
    }
  }
  const first = segs[0]!;
  return { path: first.path, offset: 0 };
}

/** The caret's line up to the caret, Twitch emote pictures included by name. */
export function caretLine(): { editor: SlateEditor; before: string; segments: Segment[]; caret: SlatePoint } | null {
  const ctx = caretContext();
  if (!ctx) return null;
  const segments = segmentsBefore(ctx.editor.children, ctx.point);
  if (!segments) return null;
  return { editor: ctx.editor, before: segments.map((s) => s.text).join(''), segments, caret: ctx.point };
}

/**
 * Replaces the last `length` characters of the caret's line (as caretLine
 * reads them, so emote pictures count as their names) with `text`.
 */
export function replaceLineEnd(line: NonNullable<ReturnType<typeof caretLine>>, length: number, text: string) {
  const { editor, segments, caret } = line;
  if (length > 0) editor.delete({ at: { anchor: pointBack(segments, length), focus: caret } });
  editor.insertText(text);
}

/** Inserts text at the caret (or at the end if the box isn't focused). */
export function insertIntoChat(text: string) {
  const found = getChatEditor();
  if (!found) return;
  const { el, editor } = found;
  if (!editor.selection) editor.select(editor.end([]));
  const ctx = caretContext();
  let insert = text;
  if (ctx) {
    const before = ctx.text.slice(0, ctx.point.offset);
    const after = ctx.text.slice(ctx.point.offset);
    if (before && !/\s$/.test(before)) insert = ' ' + insert;
    if (!after.startsWith(' ')) insert += ' ';
  }
  editor.insertText(insert);
  el.focus({ preventScroll: true });
}

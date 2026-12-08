import { afterEach, describe, expect, it } from 'vitest';
import { getSettings, saveSettings } from '@/page/config';
import { applyBlocked, blockedMode } from '@/page/chat/blocked';
import type { BlockedMode, Settings } from '@/shared/settings';

const setBlocked = (b: Partial<Settings['blocked']>) =>
  saveSettings({ ...getSettings(), blocked: { ...getSettings().blocked, ...b } });

afterEach(() => {
  document.body.innerHTML = '';
  setBlocked({ enabled: true, keywords: [], mode: 'hide' });
});

// A chat line as Twitch renders it: username, the ": " separator, the message.
function chatLine() {
  document.body.innerHTML = `
    <div class="chat-line__message" id="line">
      <div id="row">
        <span class="chat-line__username-container">Someone</span>
        <span aria-hidden="true">: </span>
        <span id="body" class="text-fragment">spoilers ahead</span>
      </div>
    </div>`;
  return document.getElementById('line')!;
}

describe('which messages are blocked', () => {
  it('matches whole words, any case', () => {
    setBlocked({ keywords: ['spoiler', 'Ending'], mode: 'blur' });
    expect(blockedMode('no SPOILER please', false)).toBe('blur');
    expect(blockedMode('the ending was great', false)).toBe('blur');
    expect(blockedMode('spoilers', false)).toBeNull(); // not a whole word
    expect(blockedMode('nothing here', false)).toBeNull();
  });

  it('never hides your own messages, or anything while turned off', () => {
    setBlocked({ keywords: ['spoiler'] });
    expect(blockedMode('spoiler', true)).toBeNull();
    setBlocked({ enabled: false });
    expect(blockedMode('spoiler', false)).toBeNull();
  });

  it('treats an unknown mode as hide', () => {
    setBlocked({ keywords: ['x'], mode: 'explode' as BlockedMode });
    expect(blockedMode('x', false)).toBe('hide');
  });
});

describe('hiding a blocked message', () => {
  it('hide, fade and blur mark the line; blur marks only the message, not the name', () => {
    const line = chatLine();
    applyBlocked(line, 'hide');
    expect(line.classList.contains('glint-blocked--hide')).toBe(true);
    applyBlocked(line, 'faded');
    expect(line.classList.contains('glint-blocked--hide')).toBe(false);
    expect(line.classList.contains('glint-blocked--faded')).toBe(true);
    applyBlocked(line, 'blur');
    expect(document.getElementById('body')!.classList.contains('glint-blocked-part')).toBe(true);
    expect(line.querySelector('.chat-line__username-container')!.classList.contains('glint-blocked-part')).toBe(false);
    expect(line.querySelector('[aria-hidden]')!.classList.contains('glint-blocked-part')).toBe(false);
  });

  it('collapse shows a note once; clicking it shows the message for good', () => {
    const line = chatLine();
    applyBlocked(line, 'collapse');
    applyBlocked(line, 'collapse'); // processed again after a re-render
    const notes = line.querySelectorAll<HTMLElement>('.glint-blocked-note');
    expect(notes).toHaveLength(1);
    expect(document.getElementById('body')!.nextElementSibling).toBe(notes[0]);

    notes[0]!.click();
    expect(line.querySelector('.glint-blocked-note')).toBeNull();
    expect(line.classList.contains('glint-blocked--collapse')).toBe(false);
    applyBlocked(line, 'collapse'); // stays shown after a re-render
    expect(line.classList.contains('glint-blocked--collapse')).toBe(false);
  });

  it('clears everything when no longer blocked', () => {
    const line = chatLine();
    applyBlocked(line, 'collapse');
    applyBlocked(line, null);
    expect(line.querySelector('.glint-blocked-note, .glint-blocked-part')).toBeNull();
    expect([...line.classList].some((c) => c.startsWith('glint-blocked'))).toBe(false);
  });
});

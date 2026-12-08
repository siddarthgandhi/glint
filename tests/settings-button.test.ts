import { afterEach, describe, expect, it } from 'vitest';
import { mountSettingsButtons } from '@/page/ui/settings-button';
import { FROM_PAGE } from '@/shared/bridge';

afterEach(() => {
  document.body.innerHTML = '';
});

// Twitch's chat box: buttons inside the box, then the row under it, whose
// right-hand group holds the chat settings gear (wrapped a few times).
function chatBox() {
  document.body.innerHTML = `
    <div class="chat-input">
      <div class="in-box"><button data-a-target="emote-picker-button"></button></div>
      <div class="chat-input__buttons-container">
        <div class="left"></div>
        <div class="right" id="right"><div class="points"><p></p></div><div id="gear-wrap"><div><div><button data-a-target="chat-settings">Gear</button></div></div></div></div>
        <div class="send"><button data-a-target="chat-send-button">Chat</button></div>
      </div>
    </div>`;
}

describe("Glint's settings button", () => {
  it("goes just left of Twitch's gear, in the row under the chat box, once", () => {
    chatBox();
    expect(mountSettingsButtons()).toBe(1);
    expect(mountSettingsButtons()).toBe(0);
    const btn = document.querySelector('.glint-settings-btn')!;
    expect(btn.parentElement!.id).toBe('right');
    expect(btn.nextElementSibling!.id).toBe('gear-wrap');
    expect(document.querySelector('.in-box .glint-settings-btn')).toBeNull(); // never inside the box
  });

  it("comes back after Twitch rebuilds the chat box, and there's one per chat box", () => {
    chatBox();
    mountSettingsButtons();
    chatBox(); // channel change
    document.body.insertAdjacentHTML('beforeend', document.body.innerHTML); // Mod View: two chats
    expect(mountSettingsButtons()).toBe(2);
    expect(document.querySelectorAll('.glint-settings-btn')).toHaveLength(2);
  });

  it('in Mod View, with no gear under the box, goes just left of the Chat button', () => {
    chatBox();
    document.getElementById('gear-wrap')!.remove(); // Mod View hides it
    expect(mountSettingsButtons()).toBe(1);
    const btn = document.querySelector('.glint-settings-btn')!;
    expect(btn.parentElement!.id).toBe('right');
    expect(btn.nextElementSibling).toBeNull();
    expect(document.querySelector('.in-box .glint-settings-btn')).toBeNull();
  });

  it("opens Glint's settings", async () => {
    chatBox();
    mountSettingsButtons();
    const msgs: unknown[] = [];
    const onMsg = (e: MessageEvent) => e.data?.source === FROM_PAGE && msgs.push(e.data.msg);
    window.addEventListener('message', onMsg);
    document.querySelector<HTMLElement>('.glint-settings-btn')!.click();
    await new Promise((r) => setTimeout(r, 0));
    window.removeEventListener('message', onMsg);
    expect(msgs).toEqual([{ type: 'open-settings' }]);
  });
});

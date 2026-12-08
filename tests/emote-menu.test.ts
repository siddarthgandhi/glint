import { describe, expect, it, vi } from 'vitest';
import { getSettings, saveSettings } from '@/page/config';
import { startEmoteMenu } from '@/page/ui/emote-menu';
import { gifsAvailable, subTierFromBadges, type GifInfo } from '@/page/twitch';

// What Twitch's hidden picker says about GIFs (read from its React props on Twitch).
let gifInfo: GifInfo | null = null;
vi.mock('@/page/twitch', async (orig) => ({
  ...(await orig<typeof import('@/page/twitch')>()),
  getGifInfo: () => gifInfo,
}));

// Twitch's chat box: its emote button sits inside the box; the row under it
// holds the chat settings gear.
function twitchChat(onTwitchPicker: () => void) {
  document.body.innerHTML = `
    <div class="chat-input">
      <div class="chat-input__textarea">
        <div data-a-target="chat-input"></div>
        <div class="buttons-in-box"><div><button data-a-target="emote-picker-button">Twitch emotes</button></div></div>
      </div>
      <div class="chat-input__buttons-container">
        <div class="left"></div>
        <div class="right"><button data-a-target="chat-settings">Gear</button></div>
      </div>
    </div>`;
  document.querySelector('[data-a-target="emote-picker-button"]')!.addEventListener('click', onTwitchPicker);
}

const setReplace = (on: boolean) =>
  saveSettings({ ...getSettings(), emoteMenu: { ...getSettings().emoteMenu, replaceTwitch: on } });

describe('emote menu and Twitch\'s emote button', () => {
  vi.useFakeTimers();
  startEmoteMenu();

  it("opens Glint's menu instead of Twitch's picker, without adding a button to the box", async () => {
    setReplace(true);
    const twitchPicker = vi.fn();
    twitchChat(twitchPicker);
    await vi.advanceTimersByTimeAsync(1100);
    expect(document.querySelector('.glint-emote-menu-btn')).toBeNull();

    document.querySelector<HTMLElement>('[data-a-target="emote-picker-button"]')!.click();
    expect(twitchPicker).not.toHaveBeenCalled();
    expect(document.querySelector('.glint-menu')).not.toBeNull();

    document.querySelector<HTMLElement>('[data-a-target="emote-picker-button"]')!.click();
    expect(document.querySelector('.glint-menu')).toBeNull(); // second click closes
  });

  it("with the menu off, Twitch's button opens Twitch's picker, and Glint adds no button", async () => {
    setReplace(false);
    const twitchPicker = vi.fn();
    twitchChat(twitchPicker);
    await vi.advanceTimersByTimeAsync(1100);

    expect(document.querySelectorAll('button')).toHaveLength(2); // Twitch's emote button and gear
    document.querySelector<HTMLElement>('[data-a-target="emote-picker-button"]')!.click();
    expect(twitchPicker).toHaveBeenCalledOnce();
    expect(document.querySelector('.glint-menu')).toBeNull();
    setReplace(true);
  });

  it('no GIF button unless Twitch would let you send GIFs here', async () => {
    setReplace(true);
    gifInfo = { showKeyboard: false, tier: 3, hasGifs: true };
    twitchChat(() => {});
    await vi.advanceTimersByTimeAsync(1100);
    document.querySelector<HTMLElement>('[data-a-target="emote-picker-button"]')!.click();
    expect(document.querySelector('.glint-menu')).not.toBeNull();
    expect(document.querySelector('.glint-menu-gif')).toBeNull();
    document.querySelector<HTMLElement>('[data-a-target="emote-picker-button"]')!.click();
  });

  it("GIF opens Twitch's own picker on its GIFs tab", async () => {
    setReplace(true);
    gifInfo = { showKeyboard: true, tier: 2, hasGifs: true };
    const gifTab = vi.fn();
    // Twitch's picker, with its Emotes / GIFs tabs, appears after a moment.
    twitchChat(() =>
      setTimeout(() => {
        document.body.insertAdjacentHTML(
          'beforeend',
          `<div data-a-target="emote-picker">
             <input type="radio" name="emote-picker-top-tab" checked>
             <input type="radio" name="emote-picker-top-tab" id="gifs">
           </div>`,
        );
        document.getElementById('gifs')!.addEventListener('click', gifTab);
      }, 150),
    );
    await vi.advanceTimersByTimeAsync(1100);
    document.querySelector<HTMLElement>('[data-a-target="emote-picker-button"]')!.click();
    document.querySelector<HTMLElement>('.glint-menu-gif')!.click();
    expect(document.querySelector('.glint-menu')).toBeNull();
    await vi.advanceTimersByTimeAsync(400);
    expect(gifTab).toHaveBeenCalledOnce();

    // The next click on Twitch's button opens Glint's menu again.
    document.querySelector<HTMLElement>('[data-a-target="emote-picker-button"]')!.click();
    expect(document.querySelector('.glint-menu')).not.toBeNull();
  });

  it('says so if Twitch shows no GIFs after all, and hides the GIF button', async () => {
    setReplace(true);
    gifInfo = { showKeyboard: true, tier: 2, hasGifs: null };
    // Twitch's picker without its Emotes / GIFs switch.
    twitchChat(() => document.body.insertAdjacentHTML('beforeend', '<div data-a-target="emote-picker"></div>'));
    await vi.advanceTimersByTimeAsync(1100);
    document.querySelector<HTMLElement>('[data-a-target="emote-picker-button"]')!.click();
    document.querySelector<HTMLElement>('.glint-menu-gif')!.click();
    await vi.advanceTimersByTimeAsync(2100);
    expect(document.querySelector('.glint-note')?.textContent).toMatch(/doesn't offer you GIFs/);
    document.querySelector<HTMLElement>('[data-a-target="emote-picker-button"]')!.click();
    expect(document.querySelector('.glint-menu')).not.toBeNull();
    expect(document.querySelector('.glint-menu-gif')).toBeNull();
    await vi.advanceTimersByTimeAsync(6000);
    expect(document.querySelector('.glint-note')).toBeNull();
  });
});

describe('when GIFs are available', () => {
  const info = (o: Partial<GifInfo>): GifInfo => ({ showKeyboard: true, tier: null, hasGifs: null, ...o });

  it('needs GIFs on for you and the channel, and a Tier 2 or 3 sub', () => {
    expect(gifsAvailable(info({ tier: 2 }), null)).toBe(true);
    expect(gifsAvailable(info({ tier: 3, hasGifs: true }), null)).toBe(true);
    expect(gifsAvailable(info({ tier: 1 }), null)).toBe(false);
    expect(gifsAvailable(info({ tier: 0 }), 3)).toBe(false); // Twitch's own answer wins
    expect(gifsAvailable(info({ showKeyboard: false, tier: 3 }), 3)).toBe(false);
    expect(gifsAvailable(info({ tier: 3, hasGifs: false }), 3)).toBe(false);
    expect(gifsAvailable(null, 3)).toBe(false);
  });

  it("uses your chat badge's tier until Twitch's picker has loaded it", () => {
    expect(gifsAvailable(info({}), 2)).toBe(true);
    expect(gifsAvailable(info({}), 1)).toBe(false);
    expect(gifsAvailable(info({}), null)).toBe(false);
  });

  it('reads the tier from the subscriber badge version', () => {
    expect(subTierFromBadges('moderator/1,subscriber/12')).toBe(1);
    expect(subTierFromBadges('subscriber/2024')).toBe(2);
    expect(subTierFromBadges('subscriber/3000,premium/1')).toBe(3);
    expect(subTierFromBadges('moderator/1')).toBe(0);
    expect(subTierFromBadges('')).toBe(0);
  });
});

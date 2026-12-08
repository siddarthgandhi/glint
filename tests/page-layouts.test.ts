// Twitch pages that aren't a plain channel page (Mod View, popout chat) wrap
// chat and the player differently. These check Glint still finds them.

import { afterEach, describe, expect, it } from 'vitest';
import {
  channelLoginFromPath,
  findMainVideo,
  getChannel,
  getChatContainer,
  getPlayerControls,
  getPlayerRoot,
  getPlayerSource,
  noteRoom,
} from '@/page/twitch';
import { convert7tv } from '@/page/emotes/providers';
import { withoutUnlisted, type Lists } from '@/page/emotes/store';

afterEach(() => {
  document.body.innerHTML = '';
  history.replaceState(null, '', '/');
});

/** happy-dom doesn't lay pages out: say which elements are on screen. */
function shown(el: Element, on: boolean) {
  Object.defineProperty(el, 'offsetParent', { configurable: true, get: () => (on ? document.body : null) });
}
function size(el: Element, width: number, height: number) {
  el.getBoundingClientRect = () => ({ width, height }) as DOMRect;
}

describe('which channel the chat is for', () => {
  it('reads the channel from the URL on every kind of page', () => {
    expect(channelLoginFromPath('/moderator/Northernlion')).toBe('northernlion');
    expect(channelLoginFromPath('/popout/xqc/chat')).toBe('xqc');
    expect(channelLoginFromPath('/embed/xqc/chat')).toBe('xqc');
    expect(channelLoginFromPath('/northernlion')).toBe('northernlion');
    expect(channelLoginFromPath('/moderator')).toBeUndefined();
    expect(channelLoginFromPath('/')).toBeUndefined();
  });

  it("without chat props, uses the URL's channel and the id Twitch's chat announced", () => {
    document.body.innerHTML = '<div class="chat-scrollable-area__message-container"></div>';
    noteRoom('northernlion', '14371185');
    // One channel joined: that's the one, whatever the URL.
    expect(getChannel()).toEqual({ id: '14371185', login: 'northernlion' });
    noteRoom('xqc', '71092938');
    history.replaceState(null, '', '/moderator/xqc');
    expect(getChannel()).toEqual({ id: '71092938', login: 'xqc' });
    // Two channels and the URL names neither: don't guess.
    history.replaceState(null, '', '/directory');
    expect(getChannel()).toBeNull();
  });

  it('ignores junk room ids', () => {
    noteRoom('bad name!', '1');
    noteRoom('someone', 'not-a-number');
    history.replaceState(null, '', '/moderator/someone');
    expect(getChannel()?.login).not.toBe('someone');
  });

  it('prefers the chat that is on screen', () => {
    document.body.innerHTML = `
      <div id="docked" class="chat-scrollable-area__message-container"></div>
      <div id="main" class="chat-scrollable-area__message-container"></div>`;
    shown(document.getElementById('docked')!, false);
    shown(document.getElementById('main')!, true);
    expect(getChatContainer()?.id).toBe('main');
  });
});

describe('the player in any layout', () => {
  // Mod View style: no `.video-player` wrapper around the video.
  const modViewPlayer = () => {
    document.body.innerHTML = `
      <video id="preview"></video>
      <section class="widget">
        <div class="player-wrap">
          <div><video id="stream"></video></div>
          <div data-a-target="player-controls">
            <div class="player-controls__left-control-group"></div>
            <div class="player-controls__right-control-group" id="right"></div>
          </div>
        </div>
      </section>`;
    size(document.getElementById('preview')!, 160, 90);
    size(document.getElementById('stream')!, 1280, 720);
    return document.getElementById('stream') as HTMLVideoElement;
  };

  it('picks the biggest video, not a small preview', () => {
    modViewPlayer();
    expect(findMainVideo()?.id).toBe('stream');
  });

  it("finds the player's control bar without Twitch's usual wrapper", () => {
    const video = modViewPlayer();
    expect(getPlayerRoot(video)?.className).toBe('player-wrap');
    expect(getPlayerControls(video)?.id).toBe('right');
  });

  it('still uses `.video-player` when it is there', () => {
    document.body.innerHTML = `
      <div class="video-player"><video></video>
        <div class="player-controls__right-control-group" id="r"></div>
      </div>`;
    const video = document.querySelector('video')!;
    expect(getPlayerRoot(video)?.className).toBe('video-player');
    expect(getPlayerControls(video)?.id).toBe('r');
  });

  it("finds Twitch's player component beside the video", () => {
    const video = modViewPlayer();
    // parent
    //  ├─ wrapper ─ <video>
    //  └─ controls ─ PlayerSource
    const source = { setSrc: () => {}, props: { mediaPlayerInstance: {} } };
    type F = { stateNode: unknown; child: F | null; sibling: F | null; return: F | null };
    const node = (stateNode: unknown): F => ({ stateNode, child: null, sibling: null, return: null });
    const parent = node(null);
    const wrapper = node(null);
    const vid = node(video);
    const controls = node(null);
    const comp = node(source);
    parent.child = wrapper;
    wrapper.sibling = controls;
    wrapper.return = controls.return = parent;
    wrapper.child = vid;
    vid.return = wrapper;
    controls.child = comp;
    comp.return = controls;
    (video as unknown as Record<string, unknown>)['__reactFiber$test'] = vid;
    expect(getPlayerSource(video)).toBe(source);
  });
});

describe('unlisted 7TV emotes', () => {
  const raw = (name: string, listed: boolean) => ({
    id: name,
    name,
    data: { listed, host: { url: '//cdn.7tv.app/emote/' + name, files: [{ name: '1x.webp' }] } },
  });

  it('marks emotes 7TV has not listed publicly', () => {
    expect(convert7tv(raw('ok', true), 'channel')!.unlisted).toBeUndefined();
    expect(convert7tv(raw('nsfw', false), 'channel')!.unlisted).toBe(true);
  });

  it('leaves them out unless turned on', () => {
    const lists: Lists = {
      '7tv': [convert7tv(raw('ok', true), 'channel')!, convert7tv(raw('nsfw', false), 'channel')!],
      bttv: [],
      ffz: [],
    };
    expect(withoutUnlisted(lists, false)['7tv'].map((e) => e.code)).toEqual(['ok']);
    expect(withoutUnlisted(lists, true)['7tv']).toHaveLength(2);
  });
});

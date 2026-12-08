import { afterEach, describe, expect, it, vi } from 'vitest';
import { getSettings, saveSettings } from '@/page/config';
import { applyModMenu, iconGroup, modIcons } from '@/page/ui/mod-menu';
import { lastStrike, noteStrike, strikeLabel } from '@/page/chat/mod-actions';

afterEach(() => {
  document.body.innerHTML = '';
  setModMenu(true);
});

const setModMenu = (on: boolean) => saveSettings({ ...getSettings(), chat: { ...getSettings().chat, modMenu: on } });

/**
 * A chat line the way Twitch renders it for a mod: the icon group (each icon
 * wrapped twice), then the username and message. Labels are French, to show
 * Glint doesn't depend on English. React props are faked on the buttons.
 */
function chatLine() {
  document.body.innerHTML = `
    <div class="chat-line__message" id="line">
      <div id="group">
        <div><div><button class="mod-icon" id="ban" aria-label="Bannir troll">B</button></div></div>
        <div><div><button class="mod-icon" id="timeout" aria-label="Exclure troll">T</button></div></div>
        <div><div><button class="mod-icon" id="warn" aria-label="Avertir troll">W</button></div></div>
        <div><div><button class="mod-icon" id="delete" aria-label="Supprimer">D</button></div></div>
      </div>
      <span class="chat-line__username-container"><span class="chat-author__display-name">Troll</span></span>
      <span>: hello</span>
    </div>`;
  const handlers = {
    onBanUser: vi.fn(),
    onUnbanUser: vi.fn(),
    onTimeoutUser: vi.fn(),
    onWarnUser: vi.fn(),
    onDelete: vi.fn(),
  };
  const timeoutUser = vi.fn();
  // Twitch's component that does the actions, and the icon group it renders.
  const actions = { memoizedProps: { timeoutUser, banUser: vi.fn() }, return: null };
  const group = { memoizedProps: { ...handlers, senderLogin: 'troll' }, return: actions };
  for (const [id, key] of [['ban', 'onBanUser'], ['timeout', 'onTimeoutUser'], ['warn', 'onWarnUser'], ['delete', 'onDelete']] as const) {
    const btn = document.getElementById(id)!;
    (btn as unknown as Record<string, unknown>)['__reactFiber$test'] = { memoizedProps: { onClick: handlers[key] }, return: group };
    btn.addEventListener('click', () => handlers[key]());
  }
  // The line's own props (for the menu's title).
  (document.getElementById('line') as unknown as Record<string, unknown>)['__reactFiber$test'] = {
    memoizedProps: { message: { user: { userLogin: 'troll', userDisplayName: 'Troll' } } },
    return: null,
  };
  return { line: document.getElementById('line')!, handlers, timeoutUser };
}

describe("Twitch's mod icons", () => {
  it('knows which icon is which from their click handlers, in any language', () => {
    const { line } = chatLine();
    const icons = modIcons(line);
    expect([...icons.keys()]).toEqual(['ban', 'timeout', 'warn', 'delete']);
    expect(icons.get('warn')!.id).toBe('warn');
  });

  it('falls back to English labels without React props', () => {
    document.body.innerHTML = `<div id="l"><button class="mod-icon" aria-label="Unban troll"></button><button class="mod-icon" aria-label="Delete message"></button></div>`;
    expect([...modIcons(document.getElementById('l')!).keys()]).toEqual(['unban', 'delete']);
  });

  it('finds the group holding only the icons, not the rest of the line', () => {
    const { line } = chatLine();
    expect(iconGroup(line, line.querySelector<HTMLElement>('button.mod-icon')!).id).toBe('group');
  });

  it("stops below a hover tooltip's text", () => {
    const { line } = chatLine();
    document.getElementById('ban')!.parentElement!.insertAdjacentHTML('afterend', '<div>Bannir troll</div>');
    const g = iconGroup(line, document.getElementById('ban')!);
    expect(g.contains(document.getElementById('ban'))).toBe(true);
    expect(g.contains(document.getElementById('delete'))).toBe(false);
  });
});

describe('one mod button per message', () => {
  it("hides Twitch's icons behind one button, once", () => {
    const { line } = chatLine();
    applyModMenu(line);
    applyModMenu(line); // processed again after a re-render
    expect(document.getElementById('group')!.classList.contains('glint-modicons-hidden')).toBe(true);
    expect(line.querySelectorAll('.glint-modbtn')).toHaveLength(1);
    expect(line.firstElementChild!.classList.contains('glint-modbtn')).toBe(true); // where the icons were
  });

  it('works on your own messages, where Twitch shows only Delete', () => {
    document.body.innerHTML = `
      <div class="chat-line__message" id="line">
        <div id="group"><div><div><button class="mod-icon" aria-label="Delete message"></button></div></div></div>
        <span class="chat-line__username-container">Me</span>
      </div>`;
    const line = document.getElementById('line')!;
    applyModMenu(line);
    expect(line.firstElementChild!.classList.contains('glint-modbtn')).toBe(true);
    expect(document.getElementById('group')!.nextElementSibling).toBe(line.querySelector('.chat-line__username-container'));
    expect(document.documentElement.classList.contains('glint-modmenu-on')).toBe(true);
    line.querySelector<HTMLElement>('.glint-modbtn')!.click();
    expect([...document.querySelectorAll('.glint-modmenu-item')].map((i) => i.textContent)).toEqual(['Delete message']);
  });

  it("keeps Twitch's icons hidden even if Twitch re-renders their group", () => {
    const { line } = chatLine();
    applyModMenu(line);
    document.getElementById('group')!.className = 'Layout-sc-new'; // Twitch rewrote the class
    expect(document.documentElement.classList.contains('glint-modmenu-on')).toBe(true);
  });

  it('turning it off brings the icons back', () => {
    const { line } = chatLine();
    applyModMenu(line);
    setModMenu(false);
    applyModMenu(line);
    expect(line.querySelector('.glint-modbtn')).toBeNull();
    expect(line.querySelector('.glint-modicons-hidden')).toBeNull();
    expect(document.documentElement.classList.contains('glint-modmenu-on')).toBe(false);
  });

  it("menu items press Twitch's own icons", () => {
    const { line, handlers } = chatLine();
    applyModMenu(line);
    line.querySelector<HTMLElement>('.glint-modbtn')!.click();
    const menu = document.querySelector('.glint-modmenu')!;
    expect(menu.querySelector('.glint-modmenu-head')!.textContent).toBe('Troll');
    const items = [...menu.querySelectorAll<HTMLElement>('.glint-modmenu-item')];
    expect(items.map((i) => i.textContent)).toEqual(['Delete message', 'Warn…', 'Ban']);

    items.find((i) => i.textContent === 'Ban')!.click();
    expect(handlers.onBanUser).toHaveBeenCalledOnce();
    expect(document.querySelector('.glint-modmenu')).toBeNull(); // closes after an action
    expect(handlers.onDelete).not.toHaveBeenCalled();
  });

  it('times out for the chosen length', () => {
    const { line, timeoutUser, handlers } = chatLine();
    applyModMenu(line);
    line.querySelector<HTMLElement>('.glint-modbtn')!.click();
    const chips = [...document.querySelectorAll<HTMLElement>('.glint-modmenu-chip')];
    expect(chips.map((c) => c.textContent)).toEqual(['1s', '1m', '10m', '1h', '1d', '1w']);
    chips.find((c) => c.textContent === '1h')!.click();
    expect(timeoutUser).toHaveBeenCalledWith(3600);
    expect(handlers.onTimeoutUser).not.toHaveBeenCalled();
  });

  it('closes on Escape, on a click elsewhere, and on a second click of the button', () => {
    const { line } = chatLine();
    applyModMenu(line);
    const btn = line.querySelector<HTMLElement>('.glint-modbtn')!;
    btn.click();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(document.querySelector('.glint-modmenu')).toBeNull();
    btn.click();
    document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    expect(document.querySelector('.glint-modmenu')).toBeNull();
    btn.click();
    btn.click();
    expect(document.querySelector('.glint-modmenu')).toBeNull();
    expect(btn.getAttribute('aria-expanded')).toBe('false');
  });
});

describe('on sub and gift notices', () => {
  it("replaces the icons there too, named from the icons' sender", () => {
    // A gift-sub notice: the colored bar, then the notice with the icons on top.
    document.body.innerHTML = `
      <div id="box"><div class="bar"></div><div data-test-selector="user-notice-line">
        <div id="group"><div><div><button class="mod-icon" id="ban" aria-label="Ban baba_oreilly42"></button></div></div>
        <div><div><button class="mod-icon" id="timeout" aria-label="Timeout baba_oreilly42"></button></div></div></div>
        <p>baba_oreilly42 gifted a Tier 1 Sub to benegade!</p>
      </div></div>`;
    const group = { memoizedProps: { onBanUser: vi.fn(), onTimeoutUser: vi.fn(), onDelete: vi.fn(), senderLogin: 'baba_oreilly42' }, return: null };
    for (const id of ['ban', 'timeout']) {
      (document.getElementById(id) as unknown as Record<string, unknown>)['__reactFiber$test'] = { memoizedProps: {}, return: group };
    }
    const box = document.getElementById('box')!;
    applyModMenu(box);
    expect(box.querySelectorAll('.glint-modbtn')).toHaveLength(1);
    expect(document.getElementById('group')!.classList.contains('glint-modicons-hidden')).toBe(true);
    box.querySelector<HTMLElement>('.glint-modbtn')!.click();
    expect(document.querySelector('.glint-modmenu-head')!.textContent).toBe('baba_oreilly42');
  });
});

describe('timed out vs banned', () => {
  // After a timeout or ban, Twitch shows an Unban icon (it lifts either).
  function punishedLine(login: string) {
    document.body.innerHTML = `
      <div class="chat-line__message" id="line">
        <div><button class="mod-icon" aria-label="Unban ${login}"></button><button class="mod-icon" aria-label="Timeout ${login}"></button></div>
        <span class="chat-line__username-container">${login}</span>
      </div>`;
    const line = document.getElementById('line')!;
    (line as unknown as Record<string, unknown>)['__reactFiber$test'] = {
      memoizedProps: { message: { user: { userLogin: login, userDisplayName: login } } },
      return: null,
    };
    applyModMenu(line);
    line.querySelector<HTMLElement>('.glint-modbtn')!.click();
    return {
      status: document.querySelector('.glint-modmenu-status')?.textContent,
      items: [...document.querySelectorAll('.glint-modmenu-item')].map((i) => i.textContent),
    };
  }

  it('remembers what happened to whom, from Twitch chat', () => {
    noteStrike({ login: 'Tester', duration: 600 });
    expect(lastStrike('tester')).toEqual({ login: 'Tester', duration: 600 });
    expect(strikeLabel(lastStrike('tester'))).toBe('Timed out for 10m');
    expect(strikeLabel({ login: 'x', duration: null })).toBe('Banned');
    expect(strikeLabel(undefined)).toBe('Timed out or banned');
  });

  it('a timed-out user: "Remove timeout", not "Unban"', () => {
    noteStrike({ login: 'timedout', duration: 600 });
    expect(punishedLine('timedout')).toEqual({ status: 'Timed out for 10m', items: ['Remove timeout'] });
  });

  it('a banned user: "Unban"', () => {
    noteStrike({ login: 'banned', duration: null });
    expect(punishedLine('banned')).toEqual({ status: 'Banned', items: ['Unban'] });
  });

  it("when Glint didn't see which, it says so", () => {
    expect(punishedLine('unknown')).toEqual({ status: 'Timed out or banned', items: ['Unban / remove timeout'] });
  });
});

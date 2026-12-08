import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { claimBonusPoints, claimDropCallout, claimInventoryDrops } from '@/page/auto-claim';

// Visibility: happy-dom doesn't lay pages out, so tests say what's on screen.
let shown = true;
beforeEach(() => {
  shown = true;
  HTMLElement.prototype.checkVisibility = () => shown;
});
afterEach(() => {
  document.body.innerHTML = '';
  vi.useRealTimers();
});

/** Gives an element fake React props, the way findProps reads them. */
function withProps(el: Element, props: unknown) {
  (el as unknown as Record<string, unknown>)['__reactFiber$test'] = { memoizedProps: props, return: null };
}

describe('bonus channel points', () => {
  const bonus = () => {
    document.body.innerHTML = `
      <div class="community-points-summary">
        <button id="bonus"><div class="claimable-bonus__icon"></div></button>
      </div>`;
    const btn = document.getElementById('bonus')!;
    const click = vi.fn();
    btn.addEventListener('click', click);
    return click;
  };

  it('presses the gift button when it shows', () => {
    const click = bonus();
    expect(claimBonusPoints()).toBe(true);
    expect(click).toHaveBeenCalledOnce();
  });

  it("leaves it alone while it's hidden, and doesn't press twice in a row", () => {
    vi.useFakeTimers();
    const click = bonus();
    shown = false;
    expect(claimBonusPoints()).toBe(false);
    shown = true;
    expect(claimBonusPoints()).toBe(true);
    expect(claimBonusPoints()).toBe(false); // Twitch still handling it
    vi.advanceTimersByTime(11_000); // the same button, next bonus
    expect(claimBonusPoints()).toBe(true);
    expect(click).toHaveBeenCalledTimes(2);
  });

  it('does nothing without a bonus', () => {
    document.body.innerHTML = '<div class="community-points-summary"><button>1.2K</button></div>';
    expect(claimBonusPoints()).toBe(false);
  });
});

describe('drops', () => {
  const callout = (event: unknown) => {
    document.body.innerHTML = `
      <div data-test-selector="chat-private-callout-queue__callout-container">
        <div id="c">You scored a Drop! Claim now or go to <a href="/inventory">Inventory</a>
          <button id="claim">Claim</button>
          <button id="close" aria-label="Close">x</button>
        </div>
      </div>`;
    withProps(document.getElementById('c')!, { event });
    const claim = vi.fn();
    const close = vi.fn();
    document.getElementById('claim')!.addEventListener('click', claim);
    document.getElementById('close')!.addEventListener('click', close);
    return { claim, close };
  };

  it('presses Claim on the drop message in chat, once per drop', () => {
    const { claim, close } = callout({ type: 'drop', dropInstanceID: 'u#c#d1' });
    expect(claimDropCallout()).toBe(true);
    expect(claimDropCallout()).toBe(false);
    expect(claim).toHaveBeenCalledOnce();
    expect(close).not.toHaveBeenCalled();
  });

  it('ignores other private chat messages', () => {
    const { claim } = callout({ type: 'raid' });
    expect(claimDropCallout()).toBe(false);
    expect(claim).not.toHaveBeenCalled();
  });

  it('presses Claim buttons on the inventory page only', () => {
    document.body.innerHTML = `
      <main>
        <button id="a">Claim Now</button>
        <button id="b">Claim</button>
        <button id="c" disabled>Claim Now</button>
        <button id="d">Connect</button>
      </main>`;
    const clicks: string[] = [];
    document.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => clicks.push(b.id)));
    expect(claimInventoryDrops('/videos')).toBe(0);
    expect(claimInventoryDrops('/drops/inventory')).toBe(2);
    expect(clicks).toEqual(['a', 'b']);
  });
});

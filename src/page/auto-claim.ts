// Auto-claims bonus channel points and Twitch Drops by pressing Twitch's own
// buttons, so Twitch does the claim exactly as if you clicked (same request,
// same login). Nothing is sent that Twitch's page wouldn't send itself.
//
//   Bonus points  the green gift button next to your points balance under chat
//                 (.claimable-bonus__icon), shown every ~15 minutes of watching.
//   Drops         while you watch, Twitch puts a private "You scored a Drop!
//                 Claim now" message in chat for 30 s; Glint presses its Claim
//                 button. On the Drops inventory page, Glint presses each
//                 "Claim" / "Claim Now" button (for drops earned while away).

import { getSettings } from './config';
import { findProps } from './twitch';

const CHECK_MS = 2000;

export const CLAIM_SEL = {
  bonusIcon: '.community-points-summary .claimable-bonus__icon',
  callouts: '[data-test-selector="chat-private-callout-queue__callout-container"]',
} as const;

/** Inventory buttons: Twitch's English labels. Other languages aren't matched. */
const INVENTORY_LABEL = /^claim( now| all)?$/i;

/** Don't press the same button again while Twitch is still handling the last press. */
const COOLDOWN_MS = 10_000;
/** When we last pressed each button. Twitch reuses the bonus button for the next bonus. */
const lastPress = new WeakMap<Element, number>();
const claimedDrops = new Set<string>();

/** On screen: Twitch keeps some of these buttons in the page, faded out, when there's nothing to claim. */
function visible(el: HTMLElement): boolean {
  if (typeof el.checkVisibility === 'function') {
    return el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  }
  return el.getClientRects().length > 0;
}

function press(btn: HTMLButtonElement, what: string, now = Date.now()) {
  const last = lastPress.get(btn);
  if (btn.disabled || !visible(btn) || (last !== undefined && now - last < COOLDOWN_MS)) return false;
  lastPress.set(btn, now);
  btn.click();
  console.info(`[glint] Auto-claimed ${what}`);
  return true;
}

/** Presses the bonus points button if it's showing. Returns whether it did. */
export function claimBonusPoints(): boolean {
  const btn = document.querySelector(CLAIM_SEL.bonusIcon)?.closest('button');
  return !!btn && press(btn, 'bonus channel points');
}

/** Presses Claim on Twitch's private "You scored a Drop!" chat message. */
export function claimDropCallout(): boolean {
  const box = document.querySelector(CLAIM_SEL.callouts);
  if (!box) return false;
  for (const btn of box.querySelectorAll('button')) {
    // The callout's React props say it's a drop, and which one.
    const p = findProps(btn, (p) => p?.event?.type === 'drop' && typeof p.event.dropInstanceID === 'string', 40);
    if (!p) continue;
    const id: string = p.event.dropInstanceID;
    if (claimedDrops.has(id)) return false;
    // Its Claim button is the text button; Close is the icon with an aria-label.
    const claim = [...box.querySelectorAll('button')].find((b) => !b.getAttribute('aria-label') && b.textContent?.trim());
    if (claim && press(claim, `a drop (${id})`)) {
      claimedDrops.add(id);
      return true;
    }
    return false;
  }
  return false;
}

/** On the Drops inventory page, presses every enabled Claim button. Returns how many. */
export function claimInventoryDrops(path = location.pathname): number {
  if (!/^\/(drops\/)?inventory/.test(path)) return 0;
  let n = 0;
  for (const btn of document.querySelectorAll<HTMLButtonElement>('main button, [role="main"] button')) {
    if (INVENTORY_LABEL.test(btn.textContent?.trim() ?? '') && press(btn, 'a drop from the inventory')) n++;
  }
  return n;
}

export function startAutoClaim() {
  setInterval(() => {
    const s = getSettings().autoClaim;
    if (s.points) claimBonusPoints();
    if (s.drops) {
      claimDropCallout();
      claimInventoryDrops();
    }
  }, CHECK_MS);
}

// Glint's settings button: a sparkle (Glint's logo) in the row under the chat
// box, just left of Twitch's chat settings gear, where FFZ puts its own. Mod
// View has no gear there; the sparkle goes just left of the Chat button. Nothing
// goes inside the chat box itself: Twitch sizes the button group there for its
// own buttons.

import { postToContent } from '@/shared/bridge';
import { h, icon, ICONS } from '../dom';
import { SEL } from '../twitch';

const BUTTON = 'glint-settings-btn';

/** Where the button goes in one row of chat buttons: [parent, the element to go before (null: at the end)]. */
function spotIn(row: Element): [Element, Element | null] | null {
  // Just left of Twitch's gear, inside the gear's group.
  const gear = row.querySelector(SEL.chatSettingsButton);
  if (gear) {
    let wrapper: Element = gear;
    while (wrapper.parentElement && wrapper.parentElement.parentElement !== row) wrapper = wrapper.parentElement;
    if (wrapper.parentElement) return [wrapper.parentElement, wrapper];
  }
  // No gear (Mod View hides it: its chat settings are in the chat widget's
  // header): at the end of the group just left of the Chat button.
  const send = row.querySelector(SEL.chatSendButton);
  const sendGroup = send && [...row.children].find((c) => c.contains(send));
  const group = sendGroup?.previousElementSibling;
  return group ? [group, null] : null;
}

/** Adds the button to every chat box's row of buttons that lacks one. Returns how many it added. */
export function mountSettingsButtons(): number {
  let added = 0;
  for (const row of document.querySelectorAll(SEL.chatButtons)) {
    const spot = spotIn(row);
    if (!spot) continue;
    const [parent, before] = spot;
    const ours = row.querySelector(`.${BUTTON}`);
    if (ours && ours.parentElement === parent && ours.nextElementSibling === before) continue;
    ours?.remove(); // left somewhere else by a re-render
    const button = h(
      'button',
      {
        type: 'button',
        class: `glint-icon-btn ${BUTTON}`,
        title: 'Glint settings',
        'aria-label': 'Glint settings',
        onclick: (e: Event) => {
          e.preventDefault();
          postToContent({ type: 'open-settings' });
        },
      },
      icon(ICONS.sparkle, 20),
    );
    parent.insertBefore(button, before);
    added++;
  }
  return added;
}

export function startSettingsButton() {
  // Twitch rebuilds the chat box on channel changes and in Mod View layouts.
  setInterval(mountSettingsButtons, 1000);
  mountSettingsButtons();
}

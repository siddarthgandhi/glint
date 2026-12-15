// Runs inside Twitch's page (not the isolated content-script world) so it can
// reach Twitch's React components, chat editor and video player.

import css from '@/page/styles.css?inline';
import { getSettings, initConfig, onSettings, settingsReady } from '@/page/config';
import { loadGlobals, rebuild, watchTwitchEmotes } from '@/page/emotes/store';
import { startCosmetics } from '@/page/emotes/cosmetics';
import { startChat } from '@/page/chat/chat';
import { startMessageHistory } from '@/page/chat/message-history';
import { startTabComplete } from '@/page/chat/tab-complete';
import { startInputEmotes } from '@/page/chat/input-emotes';
import { installTransportHooks } from '@/page/chat/transport';
import { startSendGuard } from '@/page/chat/send-guard';
import { startModActions } from '@/page/chat/mod-actions';
import { startModAlerts } from '@/page/chat/mod-alerts';
import { startHistory } from '@/page/chat/history';
import { startUserHistory } from '@/page/ui/user-history';
import { startEmoteMenu } from '@/page/ui/emote-menu';
import { startSettingsButton } from '@/page/ui/settings-button';
import { startEmoteSuggest } from '@/page/ui/emote-suggest';
import { startTooltips } from '@/page/ui/tooltip';
import { startPlayer } from '@/page/player/player';
import { startAutoClaim } from '@/page/auto-claim';

export default defineUnlistedScript(async () => {
  if ((window as { __glint?: boolean }).__glint) return;
  (window as { __glint?: boolean }).__glint = true;

  // Before anything awaits: Twitch opens its chat socket early.
  installTransportHooks();
  startSendGuard();
  initConfig();
  await settingsReady();

  const style = document.createElement('style');
  style.id = 'glint-styles';
  style.textContent = css;
  (document.head ?? document.documentElement).append(style);

  const applyColors = () => {
    const s = getSettings();
    const root = document.documentElement.style;
    root.setProperty('--glint-hl-color', s.highlights.color);
    root.setProperty('--glint-first-color', s.firstTime.color);
  };
  applyColors();
  onSettings((s, prev) => {
    applyColors();
    if (JSON.stringify(s.emotes) !== JSON.stringify(prev.emotes)) rebuild();
  });

  if (document.readyState === 'loading') {
    await new Promise((r) => document.addEventListener('DOMContentLoaded', r, { once: true }));
  }

  const start = (name: string, fn: () => void) => {
    try {
      fn();
    } catch (err) {
      console.error(`[glint] ${name} failed to start`, err);
    }
  };
  start('7TV cosmetics', startCosmetics);
  start('chat', startChat);
  start('mod actions', startModActions);
  start('mod alert sounds', startModAlerts);
  start('chat history', startHistory);
  start('user card history', startUserHistory);
  start('your Twitch emotes', watchTwitchEmotes);
  // Before Tab completion: it gets Tab first while its list is open.
  start('emote suggestions', startEmoteSuggest);
  start('tab completion', startTabComplete);
  start('message history', startMessageHistory);
  start('emotes in the chat box', startInputEmotes);
  start('emote menu', startEmoteMenu);
  start('settings button', startSettingsButton);
  start('tooltips', startTooltips);
  start('player', startPlayer);
  start('auto-claim', startAutoClaim);
  void loadGlobals();
});

# Store listing

Text and answers for the Chrome Web Store dashboard (also usable for Microsoft Edge Add-ons). The short summary is the manifest description in `wxt.config.ts` (at most 132 characters; `tests/manifest.test.ts` checks it).

Upload: `npm run zip:chrome`, then `.output/glint-<version>-chrome.zip`.

## Store listing tab

**Description**

```
Glint brings together the best parts of BetterTTV, FrankerFaceZ and 7TV in one lightweight extension for twitch.tv.

EMOTES
• 7TV, BetterTTV and FrankerFaceZ emotes in chat, channel and global, including zero-width emotes that stack
• An emote menu with search, recently used emotes and every emote you can use, opened from Twitch's own emote button
• Type ":" for emote suggestions with pictures, or press Tab to complete emote and user names
• 7TV, BTTV and FFZ emotes turn into pictures in the chat box as you type
• 7TV nametag paints and personal emotes

CHAT
• See deleted messages (faded, struck through, highlighted or hidden) instead of <message deleted>
• Timeout and ban lines for everyone, not just mods
• First-time chatters highlighted
• Keyword highlights with a sound, and blocked words that hide, collapse, blur or fade messages
• Chat history on user cards: what someone said earlier in that channel, kept privately in your browser
• Stops Twitch from sending the same message twice
• Auto-claims bonus channel points and Drops

FOR MODERATORS
• One mod button per message with Delete, Timeout, Warn and Ban
• Alert sounds when a monitored or restricted user chats, or another mod takes an action

PLAYER
• Reset Player button for a stuck or delayed stream
• Audio leveler: evens out loud and quiet streams, with presets and live meters

PRIVACY
No analytics, no accounts, no servers of our own. Settings and chat history stay in your browser. Open source (MIT): https://github.com/siddarthgandhi/glint

Not affiliated with Twitch, 7TV, BetterTTV or FrankerFaceZ.
```

- **Category:** Social & Communication
- **Language:** English
- **Small promo tile (440×280):** `store/promo-tile-440x280.png`
- **Screenshots (1280×800 or 640×400):** 1 to 5. No other people's usernames or messages. Current: `store/screenshot-settings-1280x800.png`.
- **Homepage URL:** https://github.com/siddarthgandhi/glint
- **Support URL:** https://github.com/siddarthgandhi/glint/issues

## Privacy tab

**Single purpose**

```
Improves Twitch's chat, emotes and video player on twitch.tv: third-party emotes (7TV, BetterTTV, FrankerFaceZ), chat and moderation tools, and player controls.
```

**Permission justifications**

- `storage`:
  ```
  Saves the user's Glint settings, and the chat history shown on Twitch user cards, in the browser. Nothing is synced or sent anywhere.
  ```
- Host permission `*://*.twitch.tv/*`:
  ```
  Glint only works on twitch.tv: it adds emotes, chat tools and player controls to Twitch's pages. It runs on no other site.
  ```

**Remote code:** No, I am not using remote code. (Emote lists are JSON data and emotes are images; all code ships in the package.)

**Data usage:** tick these, then all three certifications (not sold, only used for the extension's purpose, not used for creditworthiness):

- **Personally identifiable information**: the user's public Twitch user ID is sent to 7TV when "Share my presence" is on, so 7TV can show the user's paint and personal emotes.
- **Web history**: the ID of the Twitch channel being watched is sent to 7TV, BetterTTV and FrankerFaceZ to load that channel's emotes.
- **Website content**: chat messages from open Twitch chats are saved in the browser for the user-card history. They never leave the device.

**Privacy policy URL:** https://github.com/siddarthgandhi/glint/blob/main/PRIVACY.md

# Store listing

Text and answers for the Chrome Web Store dashboard (also usable for Microsoft Edge Add-ons), then the Firefox (addons.mozilla.org) listing. The short summary is the manifest description in `wxt.config.ts` (at most 132 characters; `tests/manifest.test.ts` checks it).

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

## Firefox (addons.mozilla.org)

Upload: `npm version patch --no-git-tag-version`, then `npm run zip:firefox`. Upload `.output/glint-<version>-firefox.zip`, with `glint-<version>-sources.zip` as the source code. AMO never takes a version number twice, including one used for an unlisted build.

- **Data collection** is declared in the manifest (`wxt.config.ts`): `browsingActivity` required (the channel's ID goes to 7TV/BTTV/FFZ for its emotes), `personallyIdentifyingInfo` optional (your Twitch user ID goes to 7TV only after you allow "Share my presence").
- **Summary:** the manifest description.
- **Description:** the Chrome description above.
- **Categories:** Social & Communication. **Compatibility:** Firefox desktop only (Twitch's mobile site is different).
- **Support email:** the contact alias. **Support website:** https://github.com/siddarthgandhi/glint/issues
- **License:** MIT. **Privacy policy:** paste PRIVACY.md.
- **Screenshot:** `store/screenshot-settings-1280x800.png`

**Notes to reviewer**

```
Glint adds third-party emotes (7TV, BetterTTV, FrankerFaceZ), chat tools and player controls to twitch.tv. It runs only on twitch.tv.

Build: Node 22+, then `npm ci && npm run zip:firefox`. The upload is .output/glint-<version>-firefox.zip (WXT + Vite bundle; the source zip has everything).

main-world.js is injected into twitch.tv's page because Twitch's chat and player are React components: Glint reads their props and calls Twitch's own chat editor and player. No remote code: emote lists are JSON and emotes are images.

Network: 7tv.io, api.betterttv.net, api.frankerfacez.com (emote lists for the channel being watched; required data: browsingActivity). With the optional "Share my presence" (personallyIdentifyingInfo, off until granted), the user's public Twitch ID is posted to 7tv.io so 7TV shows their cosmetics. Settings and chat history stay in browser.storage and the extension's IndexedDB.

Source: https://github.com/siddarthgandhi/glint
```

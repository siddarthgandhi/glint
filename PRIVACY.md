# Glint privacy policy

_Last updated: December 8, 2026_

Glint is a browser extension for twitch.tv. It has no servers, no accounts, no analytics and no ads. Its developer receives no data from it.

## What stays on your computer

- **Settings**: kept in the extension's local storage in your browser. They are not synced anywhere.
- **Chat history**: messages, timeouts, bans and deleted messages from Twitch chats you have open, kept in the extension's own database in your browser so they can be shown on Twitch user cards. Records older than the period you choose (7 days to a year, 30 days by default) are deleted automatically. You can turn it off or delete all of it in Glint's settings. It never leaves your computer.

## What is sent to other services

Glint only runs on twitch.tv. To show emotes and their features, it talks to these public services directly from your browser, without cookies:

| Service | What it receives | Why |
| --- | --- | --- |
| [7TV](https://7tv.app) (7tv.io) | The Twitch ID of the channel you're watching | To load that channel's 7TV emotes and live emote updates |
| [BetterTTV](https://betterttv.com) | The Twitch ID of the channel you're watching | To load that channel's BetterTTV emotes |
| [FrankerFaceZ](https://www.frankerfacez.com) | The Twitch ID of the channel you're watching | To load that channel's FrankerFaceZ emotes |
| 7TV, when **Share my presence** is on and you're logged in to Twitch (on by default in Chrome, Edge and Safari; in Firefox it's off until you allow it in Firefox's prompt) | Your public Twitch user ID, and the channel you're in | So 7TV shows your own 7TV paint and personal emotes to you and to other 7TV users, like 7TV's own extension does |

Like any website request, these services also see your IP address. Their own privacy policies apply to what they do with it. Turn off **Share my presence** in Glint's settings to stop the last row. In Firefox you can also revoke it in `about:addons` → Glint → Permissions and data.

Glint reads Twitch's chat and player inside the twitch.tv page to add its features, using your existing Twitch session. It does not send your Twitch messages, login or anything else from Twitch anywhere.

## Permissions

- **Storage**: to keep your settings and chat history in your browser.
- **Access to twitch.tv**: to add Glint's features to Twitch's pages. Glint runs on no other site.

## Contact

Questions or problems: open an issue at https://github.com/siddarthgandhi/glint/issues.

## Changes

If this policy changes, the new version will be in this file, with its history on GitHub.

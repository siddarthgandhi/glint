# Glint

A Twitch extension that brings together the parts I like from BetterTTV, FrankerFaceZ and 7TV.
One TypeScript codebase (built with [WXT](https://wxt.dev)) for Chrome, Firefox and Safari.

**Get it:** [Chrome Web Store](https://chromewebstore.google.com/detail/glint/hmpdpcfgelfmgbebbfkbbmoigdfmogmi) (Chrome, Edge, Brave, Arc and other Chromium browsers) · [Firefox Add-ons](https://addons.mozilla.org/firefox/addon/glint/) (Firefox, Zen and other Firefox-based browsers). Safari: build it yourself (below).

## Features

| Feature | Notes |
|---|---|
| **Emotes from 7TV, BTTV and FFZ** | Channel and global sets. When two share a code: channel beats global, then 7TV > BTTV > FFZ. 7TV channel emotes update live while you watch. Zero-width/overlay emotes stack on the previous emote. Hover any emote for a large preview. 7TV's *unlisted* emotes (not approved for its public directory, some explicit) stay plain text unless you turn on **Unlisted 7TV emotes**, as in BTTV. Works on channel pages, popout chat and Mod View. |
| **Emote effects** | BTTV's prefixes, typed before an emote and combinable: `w!` wide, `h!` mirrored, `v!` upside down, `z!` no space before it, `c!` cursed, `l!`/`r!` turned left/right, `p!` rainbow, `s!` shaking (`w! h! KEKW`). FFZ's modifiers after an emote: `ffzW`, `ffzX`, `ffzY`, `ffzCursed` for everyone, and FFZ supporters' `ffzHyper`, `ffzRainbow`, `ffzSpin`, `ffzJam`, `ffzBounce`, `ffzSlide`, `ffzArrive`, `ffzLeave` in their own messages (`KEKW ffzX`). They work on Twitch's own emotes too. A channel emote that happens to be named `w!` stays that channel's emote. Moving effects stop if your system asks for reduced motion. |
| **Emote menu** | Opens from Twitch's own emote button (turn "Glint emote menu" off to get Twitch's picker back; Glint never adds a second emote button). Every emote you can use: this channel's Twitch, 7TV, BTTV and FFZ emotes first, then your 7TV personal emotes, your Twitch emotes from other channels, Twitch globals and 7TV/BTTV/FFZ globals. Search, recently used and, when Twitch would let you send GIFs in the channel (a Tier 2 or 3 sub, GIFs allowed there), a **GIF** button that opens Twitch's own GIPHY picker on its GIFs tab. Glint doesn't copy that picker. Click inserts the emote; Shift+click keeps the menu open. |
| **Tab completion** | Your Twitch emotes and 7TV/BTTV/FFZ emotes first, then recent chatters. Tab cycles forward, Shift+Tab goes back. `@na` completes usernames only. While you cycle, a carousel above the chat box shows the matches around the current one (click one to jump to it). |
| **Message history** | In the chat box, Up brings back the last message you sent, and keeps going back; Down goes forward again and finally restores what you were typing, like BTTV. Up only starts when the box is empty or the caret is at its very start, so it never gets in the way of moving through a long message. Remembers the last 50 messages in the tab, across channels. Twitch's and Glint's suggestion lists keep their arrow keys. |
| **`:` emote suggestions** | Type `:` and two letters for a list of matching emotes, with pictures, from every source (Twitch's own list only has Twitch emotes, so it's hidden while Glint's is open). Up/Down choose, Tab or Enter inserts, Esc closes. |
| **7TV nametag paints** | Gradient and image name colors of 7TV supporters, received live from 7TV's EventAPI for the channel you're watching. |
| **7TV personal emotes** | Emotes 7TV users carry to every channel show up in *their* messages. Yours appear in the emote menu ("Personal") and Tab completion. |
| **Deleted messages** | Twitch default, faded, struck through, highlighted red, or hidden completely. The original message is rebuilt with its emotes and gets a small "deleted" tag. |
| **Timeouts and bans** | "X was timed out for 10m" / "X was permanently banned" lines for everyone, like 7TV's moderation messages. Twitch only shows these to mods. Repeats stack (×2). Twitch doesn't tell non-mods which mod acted. |
| **Double-send guard** | Twitch sometimes sends one message twice. Mods and VIPs then post it twice; others get "message failed to send". Glint drops a second send of the same text within 1.5 s and logs to the console whether Twitch retried or the key fired twice. Enter while confirming autocorrect/IME input, or a held Enter, never sends. |
| **Chat history on user cards** | Click a name in a channel you don't moderate and the card shows what that person said there, when they were timed out or banned, and which messages a mod deleted. Glint saves this while you have chat open (logged in or not), in this browser only, for 7 days to 1 year (30 by default). It only knows what you saw. In channels you moderate, Twitch's own mod card already has the full history, so Glint stays out of it. Clear it any time from the popup. |
| **First-time chatters** | Tinted, labeled "First message", with a color you choose. |
| **Keyword highlights + sound** | Whole-word, case-insensitive. Your username is the default first keyword. Plays a sound you choose (not for your own messages, and not for old messages loaded when you join). |
| **Blocked words** | Messages containing them are hidden completely, collapsed to a "message hidden · show" note, blurred until you hover, or faded. Whole-word, case-insensitive. Your own messages are never hidden, and a blocked message never plays the highlight sound. |
| **Mod alerts** | For mods: a sound when a monitored or restricted user chats, and when another mod (or AutoMod) bans, times out, deletes, changes a chat mode… Never for your own actions. Each alert has its own sound and a burst plays it once. |
| **One mod button per message** | For mods: Twitch's row of ban/timeout/warn/delete icons is replaced by one button whose menu has Delete, Timeout (1s, 1m, 10m, 1h, 1d, 1w), Warn and Ban. Each item runs Twitch's own action, confirm prompt included. On messages and on sub/gift notices. |
| **Emotes in the chat box** | 7TV, BTTV and FFZ emote names you type (or insert) turn into pictures in the chat box once followed by a space, like Twitch emotes. What you send is still the plain name. |
| **Sounds** | Chime, Ping, Bell, Pop, Blip, Alert, Knock: synthesized with Web Audio (browsers have no library of system sounds to pick from). Test buttons in the settings. |
| **Auto-claim** | Bonus channel points: presses the gift button under chat when it shows. Drops: presses Claim on Twitch's private "You scored a Drop!" chat message (it disappears after 30 s), and every Claim button on the Drops inventory page for drops earned while you were away. Glint only presses Twitch's own buttons, so the claim is exactly what a click would do. Each claim is logged to the console as `[glint] Auto-claimed …`. |
| **Reset player** | Player button that reloads the stream (FFZ-style) and keeps your place on VODs. |
| **Audio leveler** | Improved take on FFZ's compressor. See below. |

### Audio leveler

FFZ routes audio through one browser compressor with very aggressive defaults. Glint uses:

1. Optional **voice EQ**: cuts rumble and boxiness and lifts speech presence.
2. A **gentle compressor**, or a **3-band compressor** for music.
3. A slow **loudness leveler** that brings every stream to the same loudness (LUFS target), measured roughly the way broadcast loudness standards do it. It turns loud streams down quickly, brings quiet ones up slowly, and doesn't boost silence.
4. A **limiter**, so boosting never clips.

Presets: Balanced, Voice, Night, Music, Custom. The player panel shows live meters (stream loudness, leveling, compression). Twitch's volume slider still works on top of the leveler.

Clips play as they are: they're a plain video file from Twitch's servers, and the browser would hand Web Audio silence for them, so the leveler leaves them alone. The leveler and Reset buttons are hidden while a clip plays.

## Settings

Click Glint's toolbar button, or the **sparkle** button left of Twitch's chat settings gear under the chat box (where FFZ puts its own; in Mod View, which has no gear there, left of the Chat button), or open the browser's add-ons page and choose Glint → Preferences/Options (a full-page version). In Firefox-based browsers (Zen included) the toolbar button may be tucked into the Extensions (puzzle piece) menu; pin it from there. Changes apply to open Twitch tabs right away.

## Install

The store versions above update themselves. To build Glint yourself instead (for Safari, or to try changes):

```bash
npm install
```

**Chrome / Edge / Brave / Arc**

```bash
npm run build:chrome
```

Go to `chrome://extensions`, turn on Developer mode, click **Load unpacked**, and pick `.output/chrome-mv3`.

**Firefox**

```bash
npm run build:firefox
```

For a quick test, open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on**, and pick `.output/firefox-mv2/manifest.json`. A temporary add-on is removed when Firefox restarts.

To keep it installed (Firefox and Firefox-based browsers like Zen only keep add-ons Mozilla has signed), have Mozilla sign it for free as **unlisted**: signed for you, never shown on addons.mozilla.org.

1. Sign in at [addons.mozilla.org](https://addons.mozilla.org/developers/) and create an API key under **Tools → Manage API Keys**.
2. Put it in a `.env.amo` file next to `package.json` (it's gitignored):
   ```
   WEB_EXT_API_KEY=user:12345:678
   WEB_EXT_API_SECRET=…
   ```
3. Run:
   ```bash
   npm run sign:firefox
   ```
   This bumps the patch version (Mozilla never signs the same version twice), builds, and waits for Mozilla's automatic signing, usually a few minutes. Add `-- --no-bump` to sign the current version as is.
4. In `about:addons`, click the gear → **Install Add-on From File…** and pick the `.xpi` from `web-ext-artifacts/`. Run it again for each update.

Building it yourself and signing it under your own Mozilla account? Change the add-on ID in `wxt.config.ts` (`browser_specific_settings.gecko.id`) first: an ID belongs to one account.

**Safari (macOS)**

```bash
npm run safari:project
```

This builds the extension and wraps it in a small Mac app project in `safari-app/`. (The bundle ID's capitalization has to match the app name, or Xcode refuses to build.) Xcode opens the project. Choose your Apple ID team under Signing, then press Run. In Safari, go to Settings → Extensions and enable Glint. For an unsigned build, first turn on Develop → Allow Unsigned Extensions.

## Development

```bash
npm run check       # typecheck + unit tests
npm test            # unit tests only (Vitest)
npm run dev         # Chrome with live reload (needs Chrome installed)
```

## How it works

```
src/
  entrypoints/
    background.ts       Owns the saved chat history database (IndexedDB)
    twitch.content.ts   Isolated content script: owns extension storage, injects main-world.js,
                        relays chat history to the background
    main-world.ts       Runs inside Twitch's page (needs Twitch's React internals)
    popup/              Settings UI (toolbar popup)
    options/            The same settings as a full page (add-ons page, the sparkle button by Twitch's chat gear)
  shared/               Settings types/defaults, the content<->page message bridge,
                        and the chat history store
  page/
    twitch.ts           ALL Twitch-specific selectors and React lookups. Fix this first when Twitch changes.
    config.ts           Page-side settings, synced with storage
    emotes/             7TV/BTTV/FFZ API clients, your Twitch emotes (read from Twitch's
                        chat box), the emote store, emote effects, 7TV EventAPI + cosmetics
    chat/               Chat decoration, deleted messages, highlights, blocked words,
                        tab completion, sent-message history, mod action lines, mod alert sounds,
                        double-send guard, chat traffic taps, chat history capture
    player/             Reset player and the audio leveler
    auto-claim.ts       Presses Twitch's bonus points and drop Claim buttons
    sound.ts            Plays alert sounds (shared/sounds.ts), one per burst
    ui/                 Emote menu, ":" suggestions, tooltips, Tab completion carousel,
                        the per-message mod button, the settings button by Twitch's chat gear,
                        user card history
    styles.css          Injected styles (follows Twitch's light/dark theme)
tests/                  Vitest unit tests
scripts/sign-firefox.mjs  npm run sign:firefox (unlisted signing on addons.mozilla.org)
```

* **Chat**: Glint doesn't replace Twitch's chat. It watches the chat list and decorates each line, reading message data (text, first-message flag, deleted state) from the props Twitch's React components already hold.
* **Typing into chat**: Twitch's chat box is a Slate editor, which ignores DOM edits. Tab completion and the emote menu go through the editor object itself, so the text you send is what you see. Emotes in the chat box are Twitch's own emote nodes (`{type: 'emote', emoteName, emoteData}`) carrying 7TV/BTTV/FFZ image URLs and no Twitch emote ID, which makes Twitch draw them from those URLs; Twitch sends a node as its `emoteName`. `chat/input-emotes.ts` converts after each editor change (it wraps the editor's `onChange`).
* **7TV cosmetics**: 7TV doesn't publish a list of who owns which paint. When a 7TV user opens a channel, their extension posts a "presence" to 7TV, and 7TV pushes that user's paint and personal emote set to everyone subscribed to the channel's events. Glint subscribes and listens. With **Share my presence** on, Glint posts your presence too, without any login, using only your public Twitch user id. That's how 7TV sends you your own personal emotes and shows your paint to others. It's on by default except in Firefox, where sending your user id counts as optional data collection: Glint asks Firefox first, and revoking it in `about:addons` turns the setting off (`shared/data-consent.ts`).
* **Emote effects**: `emotes/effects.ts` maps BTTV's prefixes and FFZ's modifier flags (bits in FFZ's API: 1 hidden, 2 mirror, 4 flip, 8 wide, 16 slide, 32 arrive, 64 leave, 128 spin, 2048 rainbow, 4096 red, 8192 shake, 16384 cursed, 32768 jam, 65536 bounce) to `glint-fx--*` classes. Mirroring and turning use CSS's separate `scale`/`rotate` properties and the colour effects stack through variables, so those combine; the moving effects use `transform`, so one shows at a time. Twitch draws its own emotes between Glint's text fragments, so effects for them are passed across: an FFZ modifier at the start of a fragment goes to the Twitch emote before it, prefixes at the end go to the one after. FFZ lists its supporters' extra set in `/v1/set/global` under `users` (by login), and Glint only draws it in those people's messages.
* **Message history**: `chat/transport.ts` tells `chat/message-history.ts` about every message that actually goes out (not ones the double-send guard drops), and Up/Down replace the chat box's contents through the Slate editor.
* **Mod events**: for mods, Twitch's live-event socket (Hermes, `wss://hermes.twitch.tv`) carries `low_trust_user_new_message` (a monitored/restricted user chatted) and `moderation_action` (who did what). `chat/transport.ts` reads those frames; `chat/mod-alerts.ts` turns them into sounds, skipping actions whose `created_by` is you.
* **Chat traffic**: `chat/transport.ts` taps Twitch's chat connection. Incoming IRC carries timeouts and bans (CLEARCHAT) for every viewer. Outgoing messages go through the GQL `sendChatMessage` request (or an IRC PRIVMSG on Twitch's older path). Only those messages are inspected; every other request passes through untouched.
* **Chat history**: `chat/history.ts` records chat messages (PRIVMSG), timeouts and bans (CLEARCHAT) and deleted messages (CLEARMSG) from the same IRC connection, in batches every 2 s. The content script passes them to the background script, which checks every field and stores them in IndexedDB in the extension's own storage. It does not use twitch.tv's storage, so clearing Twitch's site data doesn't erase it and Twitch's scripts can't read the database itself. The user card panel asks for one person's messages in one channel through the page↔content-script message bridge, and any script on twitch.tv could ask the same way; it's chat you saw in public channels. Old records are pruned every few hours, with a hard cap of 500,000. `ui/user-history.ts` adds the panel to Twitch's user card and looks people up by channel and login, since the card doesn't give a user id. If someone renames, their older messages stay under the old name.
* **Player**: the reset button calls the same `setSrc` Twitch uses internally. Once audio is routed into Web Audio it can't be undone for that `<video>`, so turning the leveler off crossfades to an untouched path. Before a stream loads, the `<video>` is swapped for a fresh one so the audio graph never goes stale. FFZ handles it the same way.

## Credits

Emote data comes from the public APIs of [7TV](https://7tv.app), [BetterTTV](https://betterttv.com) and [FrankerFaceZ](https://www.frankerfacez.com). The player reset and video-swap approach follows FrankerFaceZ's; no code was copied from FrankerFaceZ, BetterTTV or 7TV.

Glint reads Twitch's page internals (React props, its chat editor), so a Twitch update can break parts of it until `src/page/twitch.ts` is fixed.

Not affiliated with or endorsed by Twitch, 7TV, BetterTTV or FrankerFaceZ.

## Privacy

No analytics, no servers, nothing sent to the developer. Settings and chat history stay in your browser; emote services see the channel you're watching. Details: [PRIVACY.md](PRIVACY.md).

## License

[MIT](LICENSE)

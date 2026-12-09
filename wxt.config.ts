import { defineConfig } from 'wxt';

// One codebase, three browsers:
//   npm run build:chrome | build:firefox | build:safari
export default defineConfig({
  srcDir: 'src',
  zip: {
    // The source zip Mozilla gets with each signed build: no keys, no local files.
    excludeSources: ['**/.env*', 'safari-app/**', 'screenshots/**', 'store/**', 'web-ext-artifacts/**', '**/.DS_Store'],
  },
  manifest: ({ browser }) => ({
    name: 'Glint',
    description:
      '7TV, BTTV and FFZ emotes for Twitch, plus an emote menu, deleted messages, highlights, mod tools, chat history and an audio leveler.',
    permissions: ['storage'],
    host_permissions: ['*://*.twitch.tv/*'],
    web_accessible_resources: [
      { resources: ['main-world.js'], matches: ['*://*.twitch.tv/*'] },
    ],
    ...(browser === 'firefox'
      ? {
          browser_specific_settings: {
            gecko: {
              id: 'glint@personal.local',
              // 142: the first Firefox (desktop and Android) with data_collection_permissions.
              strict_min_version: '142.0',
              // What leaves the browser (see PRIVACY.md): the channel you watch goes to
              // 7TV/BTTV/FFZ to load its emotes; with "Share my presence", your Twitch
              // user ID goes to 7TV. That one is optional: see shared/data-consent.ts.
              data_collection_permissions: {
                required: ['browsingActivity'],
                optional: ['personallyIdentifyingInfo'],
              },
            },
          },
        }
      : {}),
  }),
});

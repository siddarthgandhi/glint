import { defineConfig } from 'wxt';

// One codebase, three browsers:
//   npm run build:chrome | build:firefox | build:safari
export default defineConfig({
  srcDir: 'src',
  zip: {
    // The source zip Mozilla gets with each signed build: no keys, no local files.
    excludeSources: ['**/.env*', 'safari-app/**', 'screenshots/**', 'web-ext-artifacts/**', '**/.DS_Store'],
  },
  manifest: ({ browser }) => ({
    name: 'Glint',
    description:
      'Twitch enhancements: 7TV, BTTV and FFZ emotes, an emote menu, Tab completion, deleted messages, highlights, mod tools, chat history on user cards, a player reset and an audio leveler.',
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
              // Glint sends nothing anywhere; it only reads public emote APIs.
              data_collection_permissions: { required: ['none'] },
            },
          },
        }
      : {}),
  }),
});

// npm run sign:firefox: a permanent, signed Firefox build of Glint.
//
// Bumps the patch version (Mozilla never signs the same version twice), builds
// the Firefox zip and source zip, and has addons.mozilla.org sign it as
// *unlisted*: signed for you to install, never shown on the site. The signed
// .xpi lands in web-ext-artifacts/; install it from about:addons → gear →
// Install Add-on From File.
//
// Needs your AMO API key (addons.mozilla.org → Tools → Manage API Keys), either
// in the environment or in a .env.amo file next to package.json (gitignored):
//
//   WEB_EXT_API_KEY=user:12345:678
//   WEB_EXT_API_SECRET=abcdef...
//
//   npm run sign:firefox              bump the patch version, build, sign
//   npm run sign:firefox -- --no-bump  sign the current version as is

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const run = (cmd, args) => execFileSync(cmd, args, { cwd: root, stdio: 'inherit' });

const keysFile = join(root, '.env.amo');
if (existsSync(keysFile)) process.loadEnvFile(keysFile);
if (!process.env.WEB_EXT_API_KEY || !process.env.WEB_EXT_API_SECRET) {
  console.error(
    'Missing WEB_EXT_API_KEY / WEB_EXT_API_SECRET.\n' +
      'Create them at https://addons.mozilla.org/developers/addon/api/key/ and put them in .env.amo (see scripts/sign-firefox.mjs).',
  );
  process.exit(1);
}

if (!process.argv.includes('--no-bump')) run('npm', ['version', 'patch', '--no-git-tag-version']);
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

run('npx', ['wxt', 'zip', '-b', 'firefox']);
run('npx', [
  'web-ext',
  'sign',
  '--channel=unlisted',
  '--source-dir=.output/firefox-mv2',
  `--upload-source-code=.output/glint-${version}-sources.zip`,
  '--artifacts-dir=web-ext-artifacts',
  // Automatic signing usually takes a few minutes; wait up to 15.
  '--approval-timeout=900000',
]);
console.log(`\nSigned Glint ${version}: the .xpi is in web-ext-artifacts/.`);

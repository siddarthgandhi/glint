import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Tests run from the project root (happy-dom gives modules no file: URL).
const read = (file: string) => readFileSync(join(process.cwd(), file), 'utf8');

// The Chrome Web Store rejects a manifest description over 132 characters
// (it's the store listing's summary), so keep wxt.config.ts within it.
describe('manifest description', () => {
  const config = read('wxt.config.ts');
  const description = config.match(/description:\s*'([^']*)'/)?.[1];

  it('fits the Chrome Web Store limit', () => {
    expect(description).toBeTruthy();
    expect(description!.length).toBeLessThanOrEqual(132);
  });

  it('matches package.json', () => {
    expect(description).toBe(JSON.parse(read('package.json')).description);
  });
});

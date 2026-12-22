// Browser checks for the built site. Runs against `astro preview` of dist/,
// so run `npm run build` first. Uses the installed Chrome (channel 'chrome')
// rather than a downloaded browser.
import { defineConfig } from '@playwright/test';

const PORT = 4322;
const BASE = process.env.BASE_URL;

export default defineConfig({
  testDir: 'tools/browser',
  outputDir: 'test-results/browser',
  fullyParallel: true,
  workers: 4,
  reporter: [['list']],
  use: {
    baseURL: BASE ?? `http://localhost:${PORT}`,
    channel: 'chrome',
    colorScheme: 'dark',
  },
  webServer: BASE ? undefined : {
    command: `node node_modules/astro/bin/astro.mjs preview --port ${PORT}`,
    url: `http://localhost:${PORT}/`,
    reuseExistingServer: true,
    timeout: 60_000,
  },
});

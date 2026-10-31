import { defineConfig } from 'astro/config';
import svelte from '@astrojs/svelte';
import { sentryVitePlugin } from '@sentry/vite-plugin';

export default defineConfig({
  site: 'https://akasammythepuppy.me',
  output: 'static',
  // Svelte renders live islands (the Discord presence card) inside otherwise static pages.
  integrations: [svelte()],
  trailingSlash: 'always',
  build: {
    format: 'directory'
  },
  compressHTML: true,
  vite: {
    build: {
      target: 'es2022'
    },
    plugins: [
      sentryVitePlugin({
        org: process.env.SENTRY_ORG,
        project: process.env.SENTRY_PROJECT,
        authToken: process.env.SENTRY_AUTH_TOKEN,
        sourcemaps: {
          assets: './dist/**/*.{js,css,html}'
        },
        release: {
          name: process.env.npm_package_version
        },
        telemetry: false
      })
    ]
  }
});

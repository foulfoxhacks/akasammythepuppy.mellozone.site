import { defineConfig } from 'astro/config';
import svelte from '@astrojs/svelte';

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
    }
  }
});

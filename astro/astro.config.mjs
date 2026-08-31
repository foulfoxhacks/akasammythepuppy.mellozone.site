import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://akasammythepuppy.me',
  output: 'static',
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

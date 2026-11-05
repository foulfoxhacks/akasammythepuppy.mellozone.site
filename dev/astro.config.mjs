import { defineConfig } from 'astro/config';
import svelte from '@astrojs/svelte';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';

// Projects, profile links and the Discord presence logic are read from the creator site in
// ../astro (src/lib/shared.ts), so the dev server has to be allowed to serve the repository root.
const repositoryRoot = fileURLToPath(new URL('..', import.meta.url));

export default defineConfig({
  site: 'https://foulfoxhacks.dev',
  output: 'static',
  // Svelte renders the live islands (Discord presence, clocks, countdown, display settings)
  // inside otherwise static pages, the same way the creator site does.
  integrations: [svelte()],
  trailingSlash: 'always',
  build: {
    format: 'directory',
    // The stylesheet is small; inlining it removes the one render-blocking request.
    inlineStylesheets: 'always'
  },
  compressHTML: true,
  // Internal pages start loading when a link is hovered or focused, so navigation feels instant.
  prefetch: {
    prefetchAll: true,
    defaultStrategy: 'hover'
  },
  // Changelog entries are imported for their frontmatter only; no Markdown body is rendered, and
  // Shiki's inline styles would not pass the hashed CSP anyway.
  markdown: {
    syntaxHighlight: false
  },
  security: {
    // Astro hashes every script and style it emits into a per-page CSP. The Lanyard socket, the
    // Discord avatar CDN and Spotify's album-art CDN are the only third-party origins.
    csp: {
      directives: [
        "default-src 'self'",
        "img-src 'self' data: https://cdn.discordapp.com https://i.scdn.co",
        "connect-src 'self' https://api.lanyard.rest wss://api.lanyard.rest",
        "font-src 'self'",
        "base-uri 'self'",
        "form-action 'self'"
      ]
    }
  },
  vite: {
    plugins: [tailwindcss()],
    build: {
      target: 'es2022'
    },
    server: {
      fs: {
        allow: [repositoryRoot]
      }
    }
  }
});

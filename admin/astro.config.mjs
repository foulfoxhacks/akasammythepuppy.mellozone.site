import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';
import svelte from '@astrojs/svelte';

// The admin console: every route renders on request, inside its own Worker. The public site is a
// separate, static Astro project (../astro); its Worker forwards the console's paths here over a
// service binding, so this Worker has no public route of its own. See README.md.
export default defineConfig({
  site: 'https://akasammythepuppy.me',
  output: 'server',
  adapter: cloudflare({
    // No image transforms: the console shows images as they are, so no Images binding.
    imageService: 'passthrough',
    // Astro's session store, if ever used, goes in the admin namespace that already exists
    // instead of a new one provisioned on deploy.
    sessionKVBindingName: 'ADMIN_GRANTS',
    prerenderEnvironment: 'node'
  }),
  integrations: [svelte()],
  // No highlighted code on any console page; Shiki's inline styles would also break the policy.
  markdown: { syntaxHighlight: false },
  trailingSlash: 'ignore',
  build: {
    // The public site already serves /_astro/; the console's own scripts and styles live apart.
    assets: '_admin'
  },
  security: {
    // Astro rejects a cross-site form post before any page code runs (spec §3.3, CSRF).
    checkOrigin: true,
    // Every script and style Astro emits is hashed into the page's policy, so nothing inline runs
    // unless Astro put it there. The header from src/middleware.js adds what a meta tag can't.
    csp: {
      directives: [
        "default-src 'none'",
        "img-src 'self' data: https://avatars.githubusercontent.com",
        "font-src 'self'",
        "connect-src 'self'",
        "manifest-src 'self'"
      ]
    }
  }
});

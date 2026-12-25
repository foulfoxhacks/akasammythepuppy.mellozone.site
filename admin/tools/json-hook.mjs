// Lets node --test import modules that import JSON without an import attribute, as Vite allows
// (src/lib/integrations.js imports astro/src/data/accounts.json).
import { register } from 'node:module';

register('data:text/javascript,' + encodeURIComponent(
  "export async function load(url, context, next) { return next(url, url.endsWith('.json') ? {...context, importAttributes: {type: 'json'}} : context); }"
));

// An image from the library for the console's own pages, whether or not it has alt text yet (the
// public /media/ route serves only items that do). Read from the console's MEDIA binding; never
// cached, like every console response.
import { env } from 'cloudflare:workers';
import { TYPES, isMediaKey } from '../../../../../../../astro/worker/src/media.js';

export async function GET({ params, request }) {
  if (!isMediaKey(params.hash) || !env.MEDIA) return new Response('Not found', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  const object = request.method === 'HEAD' ? await env.MEDIA.head(params.hash) : await env.MEDIA.get(params.hash);
  const type = object?.httpMetadata?.contentType;
  if (!object || !TYPES[type]) return new Response('Not found', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  return new Response(request.method === 'HEAD' ? null : object.body, { headers: { 'content-type': type, 'content-length': String(object.size), 'content-security-policy': "default-src 'none'; sandbox" } });
}

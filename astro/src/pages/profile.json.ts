// A machine-readable profile at /profile.json, linked from every footer's For machines row.
//
// It is the Person record the Connect page publishes, the site's directory of Sammy's official
// profiles, read from that page's source at build time so the two cannot drift apart. Nothing is
// added to it: names, contact, images and verified profiles all come from that record.
import type { APIRoute } from 'astro';
import connect from '../page-source/connect.html?raw';
import { SITE } from '../lib/site-chrome';

const PERSON_ID = `${SITE}/#sammy`;

function connectPerson() {
  for (const [, json] of connect.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)) {
    const data = JSON.parse(json);
    const nodes = data['@graph'] ?? [data];
    const person = nodes.find((node: Record<string, unknown>) => node['@id'] === PERSON_ID && [node['@type']].flat().includes('Person'));
    if (person) return person;
  }
  throw new Error(`src/page-source/connect.html has no Person record with @id ${PERSON_ID}`);
}

export const GET: APIRoute = () => {
  const profile = { '@context': 'https://schema.org', ...connectPerson() };
  return new Response(`${JSON.stringify(profile, null, 2)}\n`, { headers: { 'Content-Type': 'application/ld+json; charset=utf-8' } });
};

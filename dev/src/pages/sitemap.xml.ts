import type { APIRoute } from 'astro';
import { absolute, indexableRoutes } from '../lib/seo';
import { isoDay } from '../lib/content';

export const GET: APIRoute = async () => {
  const routes = await indexableRoutes();
  const urls = routes.map(({ path, lastmod }) => `  <url><loc>${absolute(path)}</loc><lastmod>${isoDay(lastmod)}</lastmod></url>`);
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' }
  });
};

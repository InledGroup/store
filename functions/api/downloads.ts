/**
 * Live download totals for the public pages.
 *
 * The catalog (`index.json`) carries a baseline (`downloads`) imported from the
 * old store. Every download counted at this store since then lives in D1. The
 * public number is baseline + D1, so the page does not freeze at build time.
 *
 * Route: GET /api/downloads
 */
import { json } from '../_lib/http';
import type { HandlerContext } from '../_lib/types';

interface CatalogPackage {
  id?: string;
  downloads?: number;
}
interface Catalog {
  packages?: CatalogPackage[];
}

interface Row {
  package_id: string;
  n: number;
}

let cache: { at: number; doc: Catalog } | null = null;

async function readCatalog(context: HandlerContext): Promise<Catalog | null> {
  if (cache && Date.now() - cache.at < 300_000) return cache.doc;
  try {
    const url = new URL('/index.json', context.request.url).toString();
    const response = context.env.ASSETS
      ? await context.env.ASSETS.fetch(new Request(url))
      : await fetch(url);
    if (!response.ok) return null;
    const doc = (await response.json()) as Catalog;
    cache = { at: Date.now(), doc };
    return doc;
  } catch (error) {
    console.error('downloads: could not read catalog', error);
    return null;
  }
}

export async function onRequestGet(context: HandlerContext): Promise<Response> {
  const catalog = await readCatalog(context);
  const packages: Record<string, { base: number; counted: number; total: number }> = {};

  for (const pkg of catalog?.packages || []) {
    const id = String(pkg.id || '');
    if (!id) continue;
    const base = Math.max(0, Number(pkg.downloads) || 0);
    packages[id] = { base, counted: 0, total: base };
  }

  const result = await context.env.DB.prepare(
    `SELECT package_id, SUM(count) AS n
       FROM package_downloads
      GROUP BY package_id`,
  ).all<Row>();

  for (const row of result.results || []) {
    const entry = packages[row.package_id];
    const n = Number(row.n) || 0;
    if (!entry) {
      packages[row.package_id] = { base: 0, counted: n, total: n };
      continue;
    }
    entry.counted = n;
    entry.total = entry.base + n;
  }

  return json({ packages }, 200, {
    'Cache-Control': 'public, max-age=60, s-maxage=300',
  });
}

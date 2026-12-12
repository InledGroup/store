/**
 * Descarga contada de un paquete.
 *
 * El catálogo (`index.json`) apunta aquí, así que da igual si la descarga la
 * hace la web o AppInstall: ambas pasan por este endpoint, se cuenta una vez y
 * se redirige al archivo real. No se modificó AppInstall.
 *
 * Ruta: /api/download/<id>/<version>/<asset-index>/<filename>
 */
import { countryOf, isCountable, recordDownload } from '../../../../../_lib/downloads';
import { redirect } from '../../../../../_lib/http';
import type { HandlerContext } from '../../../../../_lib/types';

interface CatalogAsset {
  url?: string;
  origin_url?: string;
}
interface CatalogRelease {
  version?: string;
  assets?: CatalogAsset[];
}
interface CatalogPackage {
  id?: string;
  releases?: CatalogRelease[];
}
interface Catalog {
  packages?: CatalogPackage[];
}

let cache: { at: number; doc: Catalog } | null = null;

async function readCatalog(context: HandlerContext): Promise<Catalog | null> {
  if (cache && Date.now() - cache.at < 60_000) return cache.doc;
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
    console.error('download: could not read catalog', error);
    return null;
  }
}

function param(value: string | string[] | undefined): string {
  const raw = Array.isArray(value) ? value[0] : value;
  try {
    return decodeURIComponent(String(raw || ''));
  } catch {
    return String(raw || '');
  }
}

function safeOrigin(value: string, requestUrl: string): string | null {
  try {
    const url = new URL(value, requestUrl);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    // Un catálogo ya reescrito no debe apuntar otra vez al contador.
    if (url.pathname.startsWith('/api/download/')) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export async function onRequestGet(context: HandlerContext): Promise<Response> {
  const id = param(context.params.id);
  const version = param(context.params.version);
  const index = Number(param(context.params.index));

  if (!id || !version || !Number.isInteger(index) || index < 0) {
    return new Response('Not found', { status: 404 });
  }

  const catalog = await readCatalog(context);
  const pkg = catalog?.packages?.find((item) => item.id === id);
  const release = pkg?.releases?.find((item) => item.version === version);
  const plan = release?.assets?.[index];
  const target = plan?.origin_url || plan?.url || '';
  const location = safeOrigin(target, context.request.url);

  if (!location) {
    return new Response('Package not found', { status: 404 });
  }

  const userAgent = context.request.headers.get('user-agent') || '';
  const purpose = context.request.headers.get('sec-purpose');
  if (isCountable(userAgent, purpose)) {
    const now = new Date();
    context.waitUntil(
      recordDownload(
        context.env.DB,
        {
          packageId: id,
          version,
          country: countryOf(context.request.headers.get('cf-ipcountry')),
          userAgent,
          source: new URL(context.request.url).searchParams.get('src') || '',
          referer: context.request.headers.get('referer') || '',
        },
        now,
      ).catch((error) => console.error('download: could not record stats', error)),
    );
  }

  return redirect(location, 302, {
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
  });
}

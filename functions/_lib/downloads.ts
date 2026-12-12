/**
 * Descargas por paquete: clasificación del cliente y agregación en D1.
 *
 * Privacidad y coste: no se guarda la IP ni el User-Agent completo. Cada
 * descarga escribe **una sola fila** (UPSERT) con etiquetas ya resumidas
 * (país, SO, navegador, origen, hora). No se escribe nada por visitas de
 * página: eso lo mide stats.inled.es.
 */
import type { D1Database } from './types';

export type DownloadSource = 'web' | 'appinstall' | 'direct';

export interface DownloadHit {
  packageId: string;
  version: string;
  country: string;
  userAgent: string;
  source?: string;
  referer?: string;
}

export interface DownloadRow {
  day: string;
  hour: number;
  country: string;
  os: string;
  browser: string;
  source: string;
  version: string;
  count: number;
}

const BOT_RE = /bot|crawler|spider|preview|facebookexternalhit|whatsapp|telegram|discord|slack|google-inspectiontool|headlesschrome|lighthouse|pagespeed|curl\/|wget\/|python-requests|python-urllib|go-http-client|node-fetch|axios|undici|okhttp|scrapy|playwright|puppeteer|selenium/i;

export function isCountable(userAgent: string, purpose: string | null): boolean {
  const ua = userAgent.trim();
  if (!ua) return false;
  if (BOT_RE.test(ua)) return false;
  if (purpose && /prefetch|prerender/i.test(purpose)) return false;
  return true;
}

function short(value: string, fallback: string, max = 28): string {
  const clean = value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
  return clean || fallback;
}

export function browserOf(ua: string): string {
  if (/AppInstall/i.test(ua)) return 'AppInstall';
  if (/Edg\//.test(ua)) return 'Edge';
  if (/OPR\/|Opera/.test(ua)) return 'Opera';
  if (/Firefox\//.test(ua)) return 'Firefox';
  if (/Chrome\//.test(ua)) return 'Chrome';
  if (/Safari\//.test(ua)) return 'Safari';
  return 'Other';
}

export function osOf(ua: string): string {
  if (/Pulsar ?OS/i.test(ua)) return 'Pulsar OS';
  if (/Windows NT|Windows Phone/.test(ua)) return 'Windows';
  if (/Android/.test(ua)) return 'Android';
  if (/iPhone|iPad|iPod/.test(ua)) return 'iOS';
  if (/Mac OS X|Macintosh/.test(ua)) return 'macOS';
  if (/CrOS/.test(ua)) return 'ChromeOS';
  if (/Linux|X11/.test(ua)) return 'Linux';
  return 'Other';
}

export function sourceOf(hit: DownloadHit): DownloadSource {
  if (hit.source === 'web' || hit.source === 'appinstall' || hit.source === 'direct') {
    return hit.source;
  }
  if (/AppInstall/i.test(hit.userAgent)) return 'appinstall';
  try {
    const host = new URL(hit.referer || '').hostname;
    if (/(^|\.)inled\.es$/i.test(host)) return 'web';
  } catch {
    /* sin referer válido */
  }
  return 'direct';
}

export function countryOf(value: string | null): string {
  const code = String(value || '').trim().toUpperCase();
  return /^[A-Z]{2}$/.test(code) ? code : '??';
}

/** Una escritura en D1 por descarga: UPSERT de la combinación agregada. */
export async function recordDownload(
  db: D1Database,
  hit: DownloadHit,
  now = new Date(),
): Promise<void> {
  const day = now.toISOString().slice(0, 10);
  const hour = now.getUTCHours();
  await db.prepare(
    `INSERT INTO package_downloads
       (package_id, day, hour, country, os, browser, source, version, count)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
     ON CONFLICT(package_id, day, hour, country, os, browser, source, version)
     DO UPDATE SET count = count + 1`,
  ).bind(
    short(hit.packageId, 'unknown', 128),
    day,
    hour,
    countryOf(hit.country),
    osOf(hit.userAgent),
    browserOf(hit.userAgent),
    sourceOf(hit),
    short(hit.version, '', 64),
  ).run();
}

/** Una sola lectura: la API agrega las filas en memoria. */
export async function readDownloadRows(
  db: D1Database,
  packageId: string,
  fromDay: string,
): Promise<DownloadRow[]> {
  const result = await db.prepare(
    `SELECT day, hour, country, os, browser, source, version, count
       FROM package_downloads
      WHERE package_id = ? AND day >= ?
      ORDER BY day ASC
      LIMIT 20000`,
  ).bind(packageId, fromDay).all<DownloadRow>();
  return result.results || [];
}

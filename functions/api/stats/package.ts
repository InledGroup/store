/**
 * Estadísticas de descargas de un paquete, solo para su propietario
 * (o un administrador). Lee filas agregadas: una consulta por carga.
 */
import { isAdmin } from '../../_lib/admin';
import { packageRecord, userBySub } from '../../_lib/db';
import { readDownloadRows } from '../../_lib/downloads';
import { fail, json } from '../../_lib/http';
import { readSession } from '../../_lib/session';
import type { HandlerContext } from '../../_lib/types';

interface Bucket {
  key: string;
  n: number;
}

function add(map: Map<string, number>, key: string, n: number) {
  map.set(key, (map.get(key) || 0) + n);
}

function addHour(map: Map<number, number>, hour: number, n: number) {
  map.set(hour, (map.get(hour) || 0) + n);
}

function top(map: Map<string, number>, limit = 10): Bucket[] {
  return [...map.entries()]
    .map(([key, n]) => ({ key, n }))
    .sort((a, b) => b.n - a.n || a.key.localeCompare(b.key))
    .slice(0, limit);
}

export async function onRequestGet({ request, env }: HandlerContext): Promise<Response> {
  const session = await readSession(request, env);
  if (!session) return fail(401, 'Sign in to see download stats.');
  const user = await userBySub(env, session.sub);
  if (!user) return fail(401, 'This account no longer exists.');

  const url = new URL(request.url);
  const id = String(url.searchParams.get('id') || '').trim();
  if (!id) return fail(400, 'Missing package id.');
  if (id.length > 128) return fail(400, 'Invalid package id.');

  const record = await packageRecord(env, id);
  if (!record?.user_id) return fail(404, 'This package has no owner yet.');
  if (record.user_id !== user.id && !isAdmin(env, user)) {
    return fail(403, 'Only the package owner can see these stats.');
  }

  const days = Math.min(365, Math.max(1, Number(url.searchParams.get('days')) || 30));
  const from = new Date(Date.now() - (days - 1) * 86_400_000).toISOString().slice(0, 10);
  const rows = await readDownloadRows(env.DB, id, from);

  const byDay = new Map<string, number>();
  const byHour = new Map<number, number>();
  const countries = new Map<string, number>();
  const operatingSystems = new Map<string, number>();
  const browsers = new Map<string, number>();
  const sources = new Map<string, number>();
  const versions = new Map<string, number>();

  let total = 0;
  let today = 0;
  const todayDay = new Date().toISOString().slice(0, 10);

  for (const row of rows) {
    const n = Number(row.count) || 0;
    total += n;
    if (row.day === todayDay) today += n;
    add(byDay, row.day, n);
    addHour(byHour, Number(row.hour) || 0, n);
    add(countries, row.country || '??', n);
    add(operatingSystems, row.os || 'Other', n);
    add(browsers, row.browser || 'Other', n);
    add(sources, row.source || 'direct', n);
    add(versions, row.version || '', n);
  }

  // Serie completa, con ceros, para que la gráfica no mienta.
  const series: Bucket[] = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const day = new Date(Date.now() - i * 86_400_000).toISOString().slice(0, 10);
    series.push({ key: day, n: byDay.get(day) || 0 });
  }

  const hours: Bucket[] = Array.from({ length: 24 }, (_, hour) => ({
    key: String(hour),
    n: byHour.get(hour) || 0,
  }));

  return json({
    package: id,
    owner: true,
    days,
    from,
    total,
    today,
    series,
    hours,
    countries: top(countries, 12),
    os: top(operatingSystems, 8),
    browsers: top(browsers, 8),
    sources: top(sources, 6),
    versions: top(versions, 8),
    generated_at: Date.now(),
  });
}

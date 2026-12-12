-- Estadísticas de descargas por paquete.
-- Una fila por combinación (paquete, día, hora, país, SO, navegador, origen,
-- versión). Cada descarga hace un único UPSERT: no se guarda una fila por
-- visita ni IPs, así que el número de escrituras en D1 es el mínimo posible.

CREATE TABLE IF NOT EXISTS package_downloads (
  package_id TEXT NOT NULL,
  day        TEXT NOT NULL,             -- YYYY-MM-DD (UTC)
  hour       INTEGER NOT NULL,          -- 0..23 (UTC)
  country    TEXT NOT NULL DEFAULT '??',-- código ISO de Cloudflare
  os         TEXT NOT NULL DEFAULT 'Unknown',
  browser    TEXT NOT NULL DEFAULT 'Unknown',
  source     TEXT NOT NULL DEFAULT 'direct', -- web | appinstall | direct
  version    TEXT NOT NULL DEFAULT '',
  count      INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (package_id, day, hour, country, os, browser, source, version)
);

CREATE INDEX IF NOT EXISTS idx_package_downloads_day
  ON package_downloads(package_id, day);

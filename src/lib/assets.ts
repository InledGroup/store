import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const hashes = new Map<string, string>();

// Return "/file?v=<content hash>" so a new deploy always busts the browser cache.
export function asset(file: string): string {
  let hash = hashes.get(file);
  if (hash === undefined) {
    try {
      const data = readFileSync(new URL(`../../public/${file}`, import.meta.url));
      hash = createHash('sha256').update(data).digest('hex').slice(0, 10);
    } catch {
      hash = 'dev';
    }
    hashes.set(file, hash);
  }
  return `/${file}?v=${hash}`;
}

import fs from 'node:fs/promises';
import path from 'node:path';
import { sanitizeMap, type MapData } from '../shared/map';
import type { MapListEntry } from '../shared/protocol';

/** Maps werden als JSON-Dateien im Projektordner `maps/` gespeichert. */
export class MapStore {
  constructor(private dir: string) {}

  private fileFor(name: string): string {
    const slug =
      name
        .toLowerCase()
        .replace(/ä/g, 'ae')
        .replace(/ö/g, 'oe')
        .replace(/ü/g, 'ue')
        .replace(/ß/g, 'ss')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 40) || 'map';
    return slug + '.json';
  }

  private safe(file: string): string | null {
    const base = path.basename(file);
    if (!/^[a-z0-9-]+\.json$/.test(base)) return null;
    return path.join(this.dir, base);
  }

  async list(): Promise<MapListEntry[]> {
    await fs.mkdir(this.dir, { recursive: true });
    const files = (await fs.readdir(this.dir)).filter((f) => f.endsWith('.json'));
    const out: MapListEntry[] = [];
    for (const file of files) {
      try {
        const full = path.join(this.dir, file);
        const [raw, st] = await Promise.all([fs.readFile(full, 'utf8'), fs.stat(full)]);
        const map = sanitizeMap(JSON.parse(raw));
        if (map) out.push({ name: map.name, file, lines: map.lines.length, updated: st.mtimeMs });
      } catch {
        /* kaputte Datei überspringen */
      }
    }
    return out.sort((a, b) => b.updated - a.updated);
  }

  async save(map: MapData): Promise<MapListEntry> {
    await fs.mkdir(this.dir, { recursive: true });
    const file = this.fileFor(map.name);
    await fs.writeFile(path.join(this.dir, file), JSON.stringify(map, null, 2), 'utf8');
    return { name: map.name, file, lines: map.lines.length, updated: Date.now() };
  }

  async load(file: string): Promise<MapData | null> {
    const p = this.safe(file);
    if (!p) return null;
    try {
      return sanitizeMap(JSON.parse(await fs.readFile(p, 'utf8')));
    } catch {
      return null;
    }
  }

  async remove(file: string): Promise<boolean> {
    const p = this.safe(file);
    if (!p) return false;
    try {
      await fs.unlink(p);
      return true;
    } catch {
      return false;
    }
  }
}

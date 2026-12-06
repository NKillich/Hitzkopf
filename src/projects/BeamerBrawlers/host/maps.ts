import { collection, deleteDoc, doc, getDoc, getDocs, query, setDoc, where } from 'firebase/firestore';
import { sanitizeMap, type MapData } from '../shared/map';
import type { MapListEntry } from '../shared/protocol';
import { fire, MAP_COL } from '../net/firebase';

// Maps: in Firestore (geräteübergreifend) und als Kopie im Beamer-Browser (falls offline).

const LOCAL_KEY = 'bb_maps_v2';
type Local = Record<string, MapData & { updated: number }>;

function slugOf(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/ä/g, 'ae')
      .replace(/ö/g, 'oe')
      .replace(/ü/g, 'ue')
      .replace(/ß/g, 'ss')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'map'
  );
}

function readLocal(): Local {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_KEY) ?? '{}') as Local;
  } catch {
    return {};
  }
}
function writeLocal(l: Local) {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(l));
  } catch {
    /* voll/privat */
  }
}

const docId = (slug: string) => 'bbmap_' + slug;

export const mapStore = {
  async list(): Promise<MapListEntry[]> {
    const out = new Map<string, MapListEntry>();
    for (const [file, m] of Object.entries(readLocal())) out.set(file, { name: m.name, file, lines: m.lines.length, updated: m.updated });
    try {
      const { db } = await fire();
      const snap = await getDocs(query(collection(db, MAP_COL()), where('kind', '==', 'bbmap')));
      for (const d of snap.docs) {
        const data = d.data() as { name: string; lines: unknown[]; updated: number; slug: string };
        const prev = out.get(data.slug);
        if (!prev || prev.updated <= data.updated) out.set(data.slug, { name: data.name, file: data.slug, lines: data.lines?.length ?? 0, updated: data.updated });
      }
    } catch (e) {
      console.warn('[Beamer Brawlers] Maps aus Firestore nicht lesbar – nur lokale Maps.', e);
    }
    return [...out.values()].sort((a, b) => b.updated - a.updated);
  },

  async save(map: MapData): Promise<{ entry: MapListEntry; cloud: boolean }> {
    const slug = slugOf(map.name);
    const updated = Date.now();
    const local = readLocal();
    local[slug] = { ...map, updated };
    writeLocal(local);
    let cloud = true;
    try {
      const { db, uid } = await fire();
      await setDoc(doc(db, MAP_COL(), docId(slug)), { kind: 'bbmap', slug, ...map, updated, by: uid });
    } catch (e) {
      cloud = false;
      console.warn('[Beamer Brawlers] Map nur lokal gespeichert.', e);
    }
    return { entry: { name: map.name, file: slug, lines: map.lines.length, updated }, cloud };
  },

  async load(slug: string): Promise<MapData | null> {
    const local = readLocal()[slug];
    try {
      const { db } = await fire();
      const snap = await getDoc(doc(db, MAP_COL(), docId(slug)));
      if (snap.exists()) {
        const d = snap.data() as MapData & { updated: number };
        if (!local || d.updated >= local.updated) return sanitizeMap(d);
      }
    } catch {
      /* offline → lokal */
    }
    return local ? sanitizeMap(local) : null;
  },

  async remove(slug: string): Promise<boolean> {
    const local = readLocal();
    delete local[slug];
    writeLocal(local);
    try {
      const { db } = await fire();
      await deleteDoc(doc(db, MAP_COL(), docId(slug)));
    } catch {
      /* nur lokal gelöscht */
    }
    return true;
  },
};

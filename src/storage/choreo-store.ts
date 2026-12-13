import type { Choreo } from '../core/types';
import type { Dir } from './dir';
import { dirname } from './dir';
import { choreoFolder } from '../core/paths';
import { CATEGORIES } from '../core/types';
import { moveToTrash } from './library-store';

export const CHOREO_FILE = 'choreo.json';

export type ChoreoListEntry = { path: string; choreo: Choreo } | { path: string; error: string };

export async function listChoreos(dir: Dir): Promise<ChoreoListEntry[]> {
  const out: ChoreoListEntry[] = [];
  for (const cat of CATEGORIES) {
    for (const e of await dir.list(`Choreos/${cat}`)) {
      if (e.kind !== 'dir') continue;
      const path = `Choreos/${cat}/${e.name}/${CHOREO_FILE}`;
      const text = await dir.readText(path);
      if (text === null) continue;
      try {
        const choreo = JSON.parse(text) as Choreo;
        if (!choreo || typeof choreo.id !== 'string') throw new Error();
        out.push({ path, choreo });
      } catch {
        out.push({ path, error: 'Datei beschädigt' });
      }
    }
  }
  return out;
}

async function uniqueFolder(dir: Dir, folder: string): Promise<string> {
  if (!(await dir.exists(folder))) return folder;
  for (let n = 2; ; n++) if (!(await dir.exists(`${folder} (${n})`))) return `${folder} (${n})`;
}

async function findPath(dir: Dir, id: string): Promise<string | null> {
  for (const e of await listChoreos(dir)) if ('choreo' in e && e.choreo.id === id) return e.path;
  return null;
}

/** Saves the routine; moves its folder (with exports) when name, category or session changed. */
export async function saveChoreo(dir: Dir, ch: Choreo): Promise<string> {
  if (ch.schema > 1) throw new Error(`„${ch.name}“ stammt aus einer neueren Version von Buchnesia Musik und wird nicht überschrieben.`);
  const desired = choreoFolder(ch);
  const existing = await findPath(dir, ch.id);
  let folder: string;
  if (existing) {
    const cur = dirname(existing);
    const baseOfCur = cur.replace(/ \(\d+\)$/, '');
    if (cur === desired || baseOfCur === desired) folder = cur;
    else {
      folder = await uniqueFolder(dir, desired);
      await dir.move(cur, folder);
    }
  } else {
    folder = await uniqueFolder(dir, desired);
  }
  const path = `${folder}/${CHOREO_FILE}`;
  await dir.writeText(path, JSON.stringify({ ...ch, updatedAt: new Date().toISOString() }, null, 2));
  return path;
}

export async function loadChoreo(dir: Dir, path: string): Promise<Choreo> {
  const text = await dir.readText(path);
  if (text === null) throw new Error('Choreo nicht gefunden.');
  return JSON.parse(text) as Choreo;
}

export async function deleteChoreo(dir: Dir, path: string): Promise<string> {
  return moveToTrash(dir, dirname(path));
}

import type { Dir } from './dir';
import { extname } from './dir';
import { uniquePath } from '../core/filenames';
import { CATEGORIES, SNIPPET_TYPES, AUDIO_EXTENSIONS, DEFAULT_TEMPLATE, DEFAULT_CLUB, type Library } from '../core/types';
import { defaultRuleSet } from '../core/limits';
import { basename } from './dir';

export const LIBRARY_FILE = 'buchnesia.json';
export const SCHEMA = 1;
const BACKUPS_KEPT = 10;

export class LibraryCorruptError extends Error {
  constructor(msg: string) { super(msg); this.name = 'LibraryCorruptError'; }
}

export function defaultLibrary(): Library {
  return {
    schema: SCHEMA,
    songs: [],
    snippets: [],
    settings: {
      clubName: DEFAULT_CLUB,
      renewalCycle: 2,
      ruleSets: [defaultRuleSet()],
      activeRuleSetId: 'standard',
      nameTemplate: DEFAULT_TEMPLATE,
      theme: 'dark',
      loudness: { match: true, exportLufs: -14 },
    },
  };
}

export async function initFolder(dir: Dir): Promise<void> {
  const folders = [
    'Songs', 'Papierkorb', '.cache', '.backup',
    ...SNIPPET_TYPES.map(t => `Schnipsel/${t}`),
    ...CATEGORIES.map(c => `Choreos/${c}`),
  ];
  for (const f of folders) await dir.mkdir(f);
  if (!(await dir.exists(LIBRARY_FILE))) {
    await dir.writeText(LIBRARY_FILE, JSON.stringify(defaultLibrary(), null, 2));
  }
}

export async function loadLibrary(dir: Dir): Promise<{ library: Library; readOnly: boolean }> {
  const text = await dir.readText(LIBRARY_FILE);
  if (text === null) return { library: defaultLibrary(), readOnly: false };
  let raw: Partial<Library>;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new LibraryCorruptError('buchnesia.json ist beschädigt.');
  }
  if (typeof raw !== 'object' || raw === null || typeof raw.schema !== 'number') {
    throw new LibraryCorruptError('buchnesia.json hat ein unbekanntes Format.');
  }
  const def = defaultLibrary();
  const library: Library = {
    schema: raw.schema,
    songs: raw.songs ?? [],
    snippets: raw.snippets ?? [],
    settings: { ...def.settings, ...(raw.settings ?? {}) },
  };
  return { library, readOnly: raw.schema > SCHEMA };
}

export async function saveLibrary(dir: Dir, lib: Library, readOnly: boolean): Promise<void> {
  if (readOnly || lib.schema > SCHEMA) {
    throw new Error('Diese Bibliothek stammt aus einer neueren Version und wird nur gelesen.');
  }
  await dir.writeText(LIBRARY_FILE, JSON.stringify(lib, null, 2));
}

function stamp(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

export async function backupOnLaunch(dir: Dir, now: Date): Promise<void> {
  const text = await dir.readText(LIBRARY_FILE);
  // never back up a broken library: it would become the "latest" backup and push good ones out
  if (text === null || !isJson(text)) return;
  await dir.writeText(`.backup/buchnesia-${stamp(now)}.json`, text);
  const backups = (await dir.list('.backup'))
    .filter(e => e.kind === 'file' && /^buchnesia-\d{8}-\d{6}\.json$/.test(e.name))
    .map(e => e.name)
    .sort();
  for (const old of backups.slice(0, Math.max(0, backups.length - BACKUPS_KEPT))) {
    await dir.remove(`.backup/${old}`);
  }
}

/** Newest backup that is readable JSON. */
export async function latestBackup(dir: Dir): Promise<string | null> {
  const backups = (await dir.list('.backup')).map(e => e.name).filter(n => n.startsWith('buchnesia-')).sort().reverse();
  for (const name of backups) {
    const text = await dir.readText(`.backup/${name}`);
    if (text !== null && isJson(text)) return `.backup/${name}`;
  }
  return null;
}

function isJson(text: string): boolean {
  try { JSON.parse(text); return true; } catch { return false; }
}

export async function rescan(dir: Dir, lib: Library): Promise<{ added: string[]; missing: string[] }> {
  const onDisk: string[] = [];
  const isAudio = (n: string) => AUDIO_EXTENSIONS.includes(extname(n));
  for (const e of await dir.list('Songs')) if (e.kind === 'file' && isAudio(e.name)) onDisk.push(`Songs/${e.name}`);
  for (const t of SNIPPET_TYPES) {
    for (const e of await dir.list(`Schnipsel/${t}`)) {
      if (e.kind === 'file' && isAudio(e.name)) onDisk.push(`Schnipsel/${t}/${e.name}`);
    }
  }
  const known = new Set([...lib.songs.map(s => s.file), ...lib.snippets.map(s => s.file)]);
  const disk = new Set(onDisk);
  return {
    added: onDisk.filter(p => !known.has(p)),
    missing: [...known].filter(p => !disk.has(p)),
  };
}

export async function moveToTrash(dir: Dir, path: string): Promise<string> {
  const to = await uniquePath(dir, `Papierkorb/${basename(path)}`);
  await dir.move(path, to);
  return to;
}

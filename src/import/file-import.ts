import { parseBuffer } from 'music-metadata';
import type { Dir } from '../storage/dir';
import { extname } from '../storage/dir';
import { safeFileName, uniquePath } from '../core/filenames';
import { moveToTrash } from '../storage/library-store';
import { DRM_MESSAGE } from '../audio/decode';
import { AUDIO_EXTENSIONS, type Category, type Library, type Snippet, type SnippetType, type Song } from '../core/types';

export interface ImportFile { name: string; bytes: Uint8Array }

export interface ImportCandidate {
  name: string;
  bytes: Uint8Array;
  title: string;
  artist: string;
  durationSec: number;
  /** sha256 of the bytes, first 16 hex chars. */
  id: string;
  duplicateOf?: string;
  rejected?: string;
}

export interface ImportPick {
  c: ImportCandidate;
  as: 'song' | 'snippet';
  categories: Category[];
  session?: number;
  snippetType?: SnippetType;
  duplicate: 'skip' | 'replace' | 'keep';
  bpmHint?: number;
}

export const UNSUPPORTED = 'Dateiformat wird nicht unterstützt.';
export const UNREADABLE = 'Die Datei konnte nicht gelesen werden.';

const MIME: Record<string, string> = {
  '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.aac': 'audio/aac',
  '.wav': 'audio/wav', '.flac': 'audio/flac', '.ogg': 'audio/ogg',
};

export async function hashId(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes as unknown as BufferSource);
  return Array.from(new Uint8Array(digest).slice(0, 8), b => b.toString(16).padStart(2, '0')).join('');
}

function stem(name: string) {
  const ext = extname(name);
  return ext ? name.slice(0, name.length - ext.length) : name;
}

export async function prepareImport(files: ImportFile[], lib: Library): Promise<ImportCandidate[]> {
  const known = new Set([...lib.songs.map(s => s.id), ...lib.snippets.map(s => s.id)]);
  const seen = new Set<string>();
  const out: ImportCandidate[] = [];
  for (const f of files) {
    const ext = extname(f.name);
    const base: ImportCandidate = { name: f.name, bytes: f.bytes, title: stem(f.name), artist: '', durationSec: 0, id: '' };
    if (ext === '.m4p') { out.push({ ...base, rejected: DRM_MESSAGE }); continue; }
    if (!AUDIO_EXTENSIONS.includes(ext)) { out.push({ ...base, rejected: UNSUPPORTED }); continue; }
    const id = await hashId(f.bytes);
    let title = '', artist = '', durationSec = 0;
    try {
      const meta = await parseBuffer(f.bytes, { mimeType: MIME[ext], path: f.name, size: f.bytes.length }, { duration: true });
      title = meta.common.title?.trim() ?? '';
      artist = meta.common.artist?.trim() ?? '';
      durationSec = meta.format.duration ?? 0;
      if (meta.format.codec?.toLowerCase().includes('drm')) { out.push({ ...base, id, rejected: DRM_MESSAGE }); continue; }
    } catch {
      out.push({ ...base, id, rejected: UNREADABLE });
      continue;
    }
    if (!durationSec) { out.push({ ...base, id, rejected: UNREADABLE }); continue; }
    if (!title) {
      const s = stem(f.name);
      const i = s.indexOf(' - ');
      if (i > 0) { artist = artist || s.slice(0, i).trim(); title = s.slice(i + 3).trim(); } else title = s;
    }
    const c: ImportCandidate = { ...base, id, title, artist, durationSec };
    if (known.has(id)) c.duplicateOf = id;
    else if (seen.has(id)) c.duplicateOf = id;
    seen.add(id);
    out.push(c);
  }
  return out;
}

function freeId(lib: Library, id: string): string {
  const used = new Set([...lib.songs.map(s => s.id), ...lib.snippets.map(s => s.id)]);
  for (let n = 2; ; n++) if (!used.has(`${id}-${n}`)) return `${id}-${n}`;
}

export async function commitImport(dir: Dir, lib: Library, picks: ImportPick[]): Promise<Library> {
  let next: Library = { ...lib, songs: [...lib.songs], snippets: [...lib.snippets] };
  const now = new Date().toISOString();
  for (const p of picks) {
    const { c } = p;
    if (c.rejected) continue;
    const exists = next.songs.some(s => s.id === c.id) || next.snippets.some(s => s.id === c.id);
    if (exists && p.duplicate === 'skip') continue;
    let id = c.id;
    if (exists && p.duplicate === 'keep') id = freeId(next, c.id);
    if (exists && p.duplicate === 'replace') {
      const old = next.songs.find(s => s.id === c.id) ?? next.snippets.find(s => s.id === c.id)!;
      if (await dir.exists(old.file)) await moveToTrash(dir, old.file);
      next.songs = next.songs.filter(s => s.id !== c.id);
      next.snippets = next.snippets.filter(s => s.id !== c.id);
    }
    const ext = extname(c.name);
    if (p.as === 'song') {
      const name = safeFileName(`${c.artist || 'Unbekannt'} - ${c.title}`);
      const file = await uniquePath(dir, `Songs/${name}${ext}`);
      await dir.writeBytes(file, c.bytes);
      const song: Song = {
        id, file, title: c.title, artist: c.artist, durationSec: c.durationSec, categories: [...p.categories],
        session: p.session, analysis: 'pending', needsCheck: false, notes: '', rating: 0, addedAt: now,
      };
      if (p.bpmHint) song.bpmHint = p.bpmHint;
      next.songs.push(song);
    } else {
      const type = p.snippetType ?? 'Effekte';
      const file = await uniquePath(dir, `Schnipsel/${type}/${safeFileName(c.title)}${ext}`);
      await dir.writeBytes(file, c.bytes);
      const sn: Snippet = {
        id, file, name: c.title, type, lengthBars: 0, durationSec: c.durationSec, analysis: 'pending', needsCheck: false,
      };
      next.snippets.push(sn);
    }
  }
  return next;
}

/** Registers files that were copied into the music folder by hand (no copy is made). */
export async function adoptFiles(dir: Dir, lib: Library, paths: string[]): Promise<{ library: Library; failed: string[] }> {
  const failed: string[] = [];
  const next: Library = { ...lib, songs: [...lib.songs], snippets: [...lib.snippets] };
  const now = new Date().toISOString();
  for (const path of paths) {
    const bytes = await dir.readBytes(path);
    if (!bytes) { failed.push(path); continue; }
    const [c] = await prepareImport([{ name: path.split('/').pop()!, bytes }], next);
    if (c.rejected) { failed.push(path); continue; }
    const used = new Set([...next.songs.map(s => s.id), ...next.snippets.map(s => s.id)]);
    const id = used.has(c.id) ? freeId(next, c.id) : c.id;
    const m = /^Schnipsel\/([^/]+)\//.exec(path);
    if (m) {
      next.snippets.push({
        id, file: path, name: c.title, type: m[1] as SnippetType, lengthBars: 0, durationSec: c.durationSec,
        analysis: 'pending', needsCheck: false,
      });
    } else {
      next.songs.push({
        id, file: path, title: c.title, artist: c.artist, durationSec: c.durationSec, categories: [],
        analysis: 'pending', needsCheck: false, notes: '', rating: 0, addedAt: now,
      });
    }
  }
  return { library: next, failed };
}

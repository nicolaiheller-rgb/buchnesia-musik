import { DOMParser } from '@xmldom/xmldom';
import type { Dir } from '../storage/dir';

export interface ITunesTrack {
  id: number;
  title: string;
  artist: string;
  album: string;
  totalTimeMs: number;
  bpm?: number;
  genre?: string;
  comments?: string;
  kind: string;
  /** Path relative to the iTunes "Music Folder"; null if outside it or not a local file. */
  relPath: string | null;
}

export interface ITunesPlaylist { name: string; trackIds: number[] }

export interface ITunesLibrary { musicFolderUrl: string; tracks: ITunesTrack[]; playlists: ITunesPlaylist[] }

type PValue = string | number | boolean | PValue[] | { [k: string]: PValue } | null;

interface XNode { nodeType: number; nodeName: string; textContent: string | null; childNodes: ArrayLike<XNode> }

function elements(n: XNode): XNode[] {
  const out: XNode[] = [];
  for (let i = 0; i < n.childNodes.length; i++) if (n.childNodes[i].nodeType === 1) out.push(n.childNodes[i]);
  return out;
}

function toValue(n: XNode): PValue {
  switch (n.nodeName) {
    case 'dict': {
      const obj: { [k: string]: PValue } = {};
      const kids = elements(n);
      for (let i = 0; i + 1 < kids.length; i += 2) obj[kids[i].textContent ?? ''] = toValue(kids[i + 1]);
      return obj;
    }
    case 'array': return elements(n).map(toValue);
    case 'integer': case 'real': return Number(n.textContent);
    case 'true': return true;
    case 'false': return false;
    case 'string': case 'date': return n.textContent ?? '';
    default: return null;
  }
}

function decode(url: string): string {
  try { return decodeURIComponent(url); } catch { return url; }
}

export function relPathFromLocation(location: string, musicFolderUrl: string): string | null {
  if (!location.toLowerCase().startsWith('file://')) return null;
  const loc = decode(location);
  let root = decode(musicFolderUrl);
  if (!root.endsWith('/')) root += '/';
  if (!loc.toLowerCase().startsWith(root.toLowerCase())) return null;
  return loc.slice(root.length);
}

export function isProtected(t: ITunesTrack): boolean {
  return /gesch[üu]tzt|protected/i.test(t.kind) || (t.relPath ?? '').toLowerCase().endsWith('.m4p');
}

export function parseITunesXml(xml: string): ITunesLibrary {
  const bad = () => new Error('Das ist keine iTunes-Mediathek (XML). Bitte in iTunes „Datei → Mediathek → Mediathek exportieren…“ verwenden.');
  let doc;
  try {
    doc = new DOMParser({ onError: () => {} }).parseFromString(xml, 'text/xml');
  } catch {
    throw bad();
  }
  const plist = doc?.documentElement as unknown as XNode | null;
  if (!plist || plist.nodeName !== 'plist') throw bad();
  const rootDict = elements(plist)[0];
  const root = rootDict ? (toValue(rootDict) as { [k: string]: PValue }) : null;
  if (!root || typeof root !== 'object' || !root['Tracks']) throw bad();

  const musicFolderUrl = String(root['Music Folder'] ?? '');
  const tracksObj = root['Tracks'] as { [k: string]: { [k: string]: PValue } };
  const tracks: ITunesTrack[] = Object.values(tracksObj).map(t => {
    const location = typeof t['Location'] === 'string' ? (t['Location'] as string) : '';
    const tr: ITunesTrack = {
      id: Number(t['Track ID']),
      title: String(t['Name'] ?? ''),
      artist: String(t['Artist'] ?? ''),
      album: String(t['Album'] ?? ''),
      totalTimeMs: Number(t['Total Time'] ?? 0),
      kind: String(t['Kind'] ?? ''),
      relPath: location && musicFolderUrl ? relPathFromLocation(location, musicFolderUrl) : null,
    };
    if (typeof t['BPM'] === 'number') tr.bpm = t['BPM'] as number;
    if (typeof t['Genre'] === 'string') tr.genre = t['Genre'] as string;
    if (typeof t['Comments'] === 'string') tr.comments = t['Comments'] as string;
    return tr;
  });

  const playlists: ITunesPlaylist[] = ((root['Playlists'] as { [k: string]: PValue }[]) ?? [])
    .filter(p => !p['Master'] && p['Distinguished Kind'] === undefined && !p['Folder'])
    .map(p => ({
      name: String(p['Name'] ?? ''),
      trackIds: ((p['Playlist Items'] as { [k: string]: PValue }[]) ?? []).map(i => Number(i['Track ID'])),
    }));

  return { musicFolderUrl, tracks, playlists };
}

export async function readTrackBytes(mediaRoot: Dir, relPath: string): Promise<Uint8Array | null> {
  return mediaRoot.readBytes(relPath);
}

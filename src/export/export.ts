import { integratedLufs, gainDb, limitPeak } from '../core/dsp/loudness';
import type { Audio, Choreo, ChoreoBody, Library, LoudnessSettings, SourceRef } from '../core/types';
import type { Dir } from '../storage/dir';
import { applyTemplate, uniquePath } from '../core/filenames';
import { choreoFolder } from '../core/paths';
import { sessionLabel, sessionSlug } from '../core/session';
import { defaultRuleSet, emptyLimit, evaluateLength, type Limit, type LimitStatus } from '../core/limits';
import { measuredLength } from '../core/dsp/silence';
import { encodeWav16 } from '../core/dsp/wav';
import type { Mp3Tags } from './mp3';

export type Mp3Encode = (audio: Audio, tags: Mp3Tags) => Promise<Uint8Array>;

export function choreoLimit(c: ChoreoBody, lib: Library): Limit {
  const rs = lib.settings.ruleSets.find(r => r.id === (c.ruleSetId ?? lib.settings.activeRuleSetId))
    ?? lib.settings.ruleSets[0] ?? defaultRuleSet();
  const base = rs.limits[c.category] ?? emptyLimit();
  if (!c.limitOverride) return base;
  const o = c.limitOverride;
  return { ...base, minSec: o.minSec ?? base.minSec, maxSec: o.maxSec ?? base.maxSec };
}

export function versionToken(ch: Choreo): string {
  return `v${ch.versions.reduce((m, v) => Math.max(m, v.n), 0)}`;
}

export function exportBaseName(ch: Choreo, lib: Library, template?: string): string {
  return applyTemplate(template ?? lib.settings.nameTemplate, {
    Verein: lib.settings.clubName,
    Kategorie: ch.category,
    Choreo: ch.name,
    Session: sessionSlug(ch.startSession),
    Version: versionToken(ch),
  });
}

export function exportBlockers(c: ChoreoBody, lib: Library, isMissing: (r: SourceRef) => boolean): string[] {
  const refs = c.tracks.flatMap(t => t.items.map(it => it.source));
  if (!refs.length) return ['Die Choreo ist noch leer.'];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const r of refs) {
    const key = `${r.kind}:${r.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const entry = r.kind === 'song' ? lib.songs.find(s => s.id === r.id) : lib.snippets.find(s => s.id === r.id);
    if (!entry) out.push('Quelle nicht mehr in der Bibliothek');
    else if (isMissing(r)) out.push(`Datei fehlt: ${entry.file}`);
  }
  return out;
}

export async function exportChoreo(
  dir: Dir,
  ch: Choreo,
  lib: Library,
  audio: Audio,
  opts: { mp3: boolean; wav: boolean; template?: string },
  encodeMp3: Mp3Encode,
): Promise<{ files: string[]; limitStatus: LimitStatus }> {
  audio = loudnessForExport(audio, lib.settings.loudness ?? DEFAULT_LOUDNESS);
  const folder = `${choreoFolder(ch)}/Export`;
  const base = exportBaseName(ch, lib, opts.template);
  const files: string[] = [];
  if (opts.mp3) {
    const data = await encodeMp3(audio, {
      title: ch.name,
      artist: lib.settings.clubName,
      album: `${ch.category} ${sessionLabel(ch.startSession)}`,
      year: ch.startSession,
      comment: versionToken(ch),
    });
    const path = await uniquePath(dir, `${folder}/${base}.mp3`);
    await dir.writeBytes(path, data);
    files.push(path);
  }
  if (opts.wav) {
    const path = await uniquePath(dir, `${folder}/${base}.wav`);
    await dir.writeBytes(path, encodeWav16(audio));
    files.push(path);
  }
  const limit = choreoLimit(ch, lib);
  const len = measuredLength(audio.channels, audio.sampleRate, limit.measureFrom);
  return { files, limitStatus: evaluateLength(len, limit) };
}

export const DEFAULT_LOUDNESS: LoudnessSettings = { match: true, exportLufs: -14 };
const PEAK_CEILING_DB = -1;

/** Brings the export to the target loudness and keeps peaks under -1 dBFS (only when matching is on). */
export function loudnessForExport(audio: Audio, s: LoudnessSettings): Audio {
  if (!s.match) return audio;
  const now = integratedLufs(audio);
  const leveled = Number.isFinite(now) ? gainDb(audio, s.exportLufs - now) : audio;
  return limitPeak(leveled, PEAK_CEILING_DB);
}

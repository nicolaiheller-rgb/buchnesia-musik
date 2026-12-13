import type { Audio, BeatGrid, Library, Snippet, SnippetType } from './types';
import type { Dir } from '../storage/dir';
import { barStartBeat, beatToSec, secToBeat } from './grid';
import { safeFileName, uniquePath } from './filenames';
import { encodeWav16 } from './dsp/wav';
import { uid } from './uid';

/**
 * Cuts bars [fromBar, toBar) out of a source. Starts one beat early when possible, so the
 * snippet has a pickup that crossfades can use; its grid marks where bar 1 begins.
 */
export function cutSnippet(audio: Audio, grid: BeatGrid, fromBar: number, toBar: number): { audio: Audio; grid: BeatGrid; lengthBars: number } {
  const startBeat = barStartBeat(grid, fromBar);
  const endBeat = barStartBeat(grid, toBar);
  const pickup = beatToSec(grid, startBeat - 1) >= 0;
  const cutStart = Math.max(0, beatToSec(grid, pickup ? startBeat - 1 : startBeat));
  const cutEnd = Math.min(audio.durationSec, beatToSec(grid, endBeat));
  const a = Math.round(cutStart * audio.sampleRate);
  const b = Math.max(a + 1, Math.round(cutEnd * audio.sampleRate));
  const channels: [Float32Array, Float32Array] = [audio.channels[0].slice(a, b), audio.channels[1].slice(a, b)];
  const b0 = pickup ? startBeat - 1 : startBeat;
  const out: BeatGrid = { bpm: grid.bpm, firstBeatSec: beatToSec(grid, b0) - cutStart, downbeat: pickup ? 1 : 0, countStyle: grid.countStyle };
  if (grid.anchors) {
    const inner = grid.anchors.filter(x => x[0] > b0 && x[0] < endBeat);
    out.anchors = [b0, ...inner.map(x => x[0]), endBeat].map(sb => [sb - b0, beatToSec(grid, sb) - cutStart] as [number, number]);
  }
  return {
    audio: { sampleRate: audio.sampleRate, channels, durationSec: (b - a) / audio.sampleRate },
    grid: out,
    lengthBars: toBar - fromBar,
  };
}

export async function saveSnippet(
  dir: Dir,
  lib: Library,
  p: { audio: Audio; grid: BeatGrid; lengthBars: number; name: string; type: SnippetType; sourceSongId?: string },
): Promise<Library> {
  const file = await uniquePath(dir, `Schnipsel/${p.type}/${safeFileName(p.name)}.wav`);
  await dir.writeBytes(file, encodeWav16(p.audio));
  const sn: Snippet = {
    id: uid(), file, name: p.name, type: p.type, grid: p.grid, lengthBars: p.lengthBars,
    durationSec: p.audio.durationSec, analysis: 'done', needsCheck: false,
  };
  if (p.sourceSongId) sn.sourceSongId = p.sourceSongId;
  return { ...lib, snippets: [...lib.snippets, sn] };
}

/** Bars of a snippet = whole bars from its "1" to its end. */
export function snippetBars(grid: BeatGrid, durationSec: number): number {
  return Math.max(0, Math.floor((secToBeat(grid, durationSec) - grid.downbeat) / 4 + 1e-6));
}

import type { Audio, ChoreoBody, SourceRef } from './types';
import { beatToSec } from '../../../src/core/grid';
import { layout, timelineBeatToSec, type SrcLookup } from './layout';
import { stretch } from '../../../src/core/dsp/stretch';

export const SR = 44100;
const CUT_SEC = 0.01;       // hard cut = 10 ms linear crossfade centred on the junction
const END_FADE_SEC = 0.02;
const EDGE_FADE_SEC = 0.005; // de-click where a clip reaches the start or end of its file

export interface RenderResult { audio: Audio; missing: SourceRef[]; peakDb: number }
export interface RenderOptions { cache?: Map<string, [Float32Array, Float32Array]> }

/** Width (output seconds) and shape of the fade at junction i. */
function junction(c: ChoreoBody, i: number): { w: number; shape: 'power' | 'linear' } {
  const t = c.transitions[i];
  if (!t || t.type === 'cut' || t.beats <= 0) return { w: CUT_SEC, shape: 'linear' };
  return { w: (t.beats * 60) / c.targetBpm, shape: 'power' };
}

function slice(src: Float32Array, start: number, len: number): Float32Array {
  const out = new Float32Array(len);
  const a = Math.max(0, start), b = Math.min(src.length, start + len);
  if (b > a) out.set(src.subarray(a, b), a - start);
  return out;
}

/** Renders the routine's edit list to stereo audio at 44.1 kHz. */
export function render(
  c: ChoreoBody,
  getAudio: (r: SourceRef) => Audio | undefined,
  srcInfo: SrcLookup,
  opts: RenderOptions = {},
): RenderResult {
  const L = layout(c, srcInfo);
  const total = Math.round(L.totalSec * SR);
  const out: [Float32Array, Float32Array] = [new Float32Array(total), new Float32Array(total)];
  const missing: SourceRef[] = [];

  c.clips.forEach((k, i) => {
    const lay = L.clips[i];
    const info = srcInfo(k.source);
    const audio = getAudio(k.source);
    if (!info || info.missing || !audio) {
      if (!missing.some(m => m.kind === k.source.kind && m.id === k.source.id)) missing.push({ ...k.source });
      return;
    }
    const before = i > 0 ? junction(c, i - 1) : null;
    const after = i < c.clips.length - 1 ? junction(c, i) : null;
    const hb = before ? before.w / 2 : 0;
    const ha = after ? after.w / 2 : 0;
    // Source segment including handles (handles measured in output seconds × ratio).
    const s0 = beatToSec(info.grid, k.startBeat) - hb * lay.ratio;
    const s1 = beatToSec(info.grid, k.endBeat) + ha * lay.ratio;
    const startSample = Math.round(s0 * SR);
    const len = Math.max(1, Math.round((s1 - s0) * SR));
    const key = `${k.source.kind}:${k.source.id}:${k.startBeat}:${k.endBeat}:${lay.ratio.toFixed(5)}:${hb.toFixed(4)}:${ha.toFixed(4)}`;
    let seg = opts.cache?.get(key);
    if (!seg) {
      const raw: [Float32Array, Float32Array] = [slice(audio.channels[0], startSample, len), slice(audio.channels[1], startSample, len)];
      seg = stretch(raw, lay.ratio);
      opts.cache?.set(key, seg);
    }
    const gain = Math.pow(10, k.gainDb / 20);
    const outStart = Math.round((lay.startSec - hb) * SR);
    const fadeInEnd = Math.round(2 * hb * SR);                // samples into the segment
    const fadeOutStart = seg[0].length - Math.round(2 * ha * SR);
    // Where real source audio begins/ends inside the segment (handles may reach past the file edges).
    const edgeIn = startSample < 0 ? Math.round(-startSample / lay.ratio) : -1;
    const srcEnd = audio.channels[0].length - startSample;
    const edgeOut = srcEnd < len ? Math.round(srcEnd / lay.ratio) : -1;
    const edge = Math.round(EDGE_FADE_SEC * SR);
    for (let j = 0; j < seg[0].length; j++) {
      const o = outStart + j;
      if (o < 0 || o >= total) continue;
      let g = gain;
      if (before && j < fadeInEnd) {
        const x = j / fadeInEnd;
        g *= before.shape === 'power' ? Math.sin((Math.PI / 2) * x) : x;
      }
      if (after && j >= fadeOutStart) {
        const x = (j - fadeOutStart) / (seg[0].length - fadeOutStart);
        g *= after.shape === 'power' ? Math.cos((Math.PI / 2) * x) : 1 - x;
      }
      if (edgeIn >= 0 && j >= edgeIn && j < edgeIn + edge) g *= (j - edgeIn) / edge;
      if (edgeOut >= 0 && j < edgeOut && j >= edgeOut - edge) g *= (edgeOut - j) / edge;
      out[0][o] += seg[0][j] * g;
      out[1][o] += seg[1][j] * g;
    }
  });

  for (const e of c.effects) {
    const ref: SourceRef = { kind: 'snippet', id: e.snippetId };
    const audio = getAudio(ref);
    const info = srcInfo(ref);
    if (!audio) {
      if (!missing.some(m => m.kind === 'snippet' && m.id === e.snippetId)) missing.push(ref);
      continue;
    }
    const lead = info ? beatToSec(info.grid, 0) : 0;
    const at = Math.round((timelineBeatToSec(L, e.atBeat) - lead) * SR);
    const g = Math.pow(10, e.gainDb / 20);
    for (let j = 0; j < audio.channels[0].length; j++) {
      const o = at + j;
      if (o < 0) continue;
      if (o >= total) break;
      out[0][o] += audio.channels[0][j] * g;
      out[1][o] += audio.channels[1][j] * g;
    }
  }

  const fade = Math.min(total, Math.round(END_FADE_SEC * SR));
  for (let j = 0; j < fade; j++) {
    const g = 1 - (j + 1) / fade;
    out[0][total - fade + j] *= g;
    out[1][total - fade + j] *= g;
  }

  let peak = 0;
  for (const ch of out) for (let j = 0; j < ch.length; j++) { const v = Math.abs(ch[j]); if (v > peak) peak = v; }

  return {
    audio: { sampleRate: SR, channels: out, durationSec: total / SR },
    missing,
    peakDb: peak > 0 ? 20 * Math.log10(peak) : -Infinity,
  };
}

import type { Audio, ChoreoBody, Item, SourceRef } from '../types';
import { beatToSec } from '../grid';
import { audibleTracks, layout, pieces, type SrcInfo, type SrcLookup } from '../layout';
import { tlBeatToSec, tlTempoAt } from '../timeline';
import { stretch } from './stretch';

export const SR = 44100;
const CUT_SEC = 0.01;        // hard cut / internal piece join = 10 ms linear crossfade centred on the join
const END_FADE_SEC = 0.02;
const EDGE_FADE_SEC = 0.005; // de-click where a segment reaches the start or end of its file
/** Loudness every part is leveled to when matching is on (LUFS), and the largest correction. */
export const PART_REFERENCE_LUFS = -16;
const MAX_LEVEL_DB = 12;

export interface RenderResult { audio: Audio; missing: SourceRef[]; peakDb: number }
export interface RenderOptions { cache?: Map<string, [Float32Array, Float32Array]>; match?: boolean }

type Fade = { w: number; shape: 'power' | 'linear' } | null;

/** Automatic level correction for a source (dB). Unknown loudness (≤ -69) is left alone. */
export function autoLevelDb(info: SrcInfo | undefined, match: boolean): number {
  if (!match || !info || info.lufs === undefined || info.lufs <= -69) return 0;
  return Math.max(-MAX_LEVEL_DB, Math.min(MAX_LEVEL_DB, PART_REFERENCE_LUFS - info.lufs));
}

function slice(src: Float32Array, start: number, len: number): Float32Array {
  const out = new Float32Array(len);
  const a = Math.max(0, start), b = Math.min(src.length, start + len);
  if (b > a) out.set(src.subarray(a, b), a - start);
  return out;
}

/** Renders the routine to stereo audio at 44.1 kHz: every audible track, every item, summed. */
export function render(c: ChoreoBody, getAudio: (r: SourceRef) => Audio | undefined, srcInfo: SrcLookup, opts: RenderOptions = {}): RenderResult {
  const L = layout(c, srcInfo);
  const total = Math.max(0, Math.round(L.totalSec * SR));
  const out: [Float32Array, Float32Array] = [new Float32Array(total), new Float32Array(total)];
  const missing: SourceRef[] = [];
  const noteMissing = (r: SourceRef) => { if (!missing.some(m => m.kind === r.kind && m.id === r.id)) missing.push({ ...r }); };
  const match = opts.match ?? false;

  const joinFade = (it: Item): Fade => {
    const t = it.join;
    if (!t || t.type === 'cut' || t.beats <= 0) return { w: CUT_SEC, shape: 'linear' };
    return { w: (t.beats * 60) / tlTempoAt(c, it.at), shape: 'power' };
  };

  /** Mixes one source segment [s0, s1] (source seconds), stretched to start at output second o0. */
  function mix(audio: Audio, key: string, s0: number, s1: number, ratio: number, o0: number, before: Fade, after: Fade, gain: number, env: (t: number) => number) {
    const hb = before ? before.w / 2 : 0, ha = after ? after.w / 2 : 0;
    const a0 = s0 - hb * ratio, a1 = s1 + ha * ratio;
    const startSample = Math.round(a0 * SR);
    const len = Math.max(1, Math.round((a1 - a0) * SR));
    const k = `${key}:${startSample}:${len}:${ratio.toFixed(6)}`;
    let seg = opts.cache?.get(k);
    if (!seg) {
      const raw: [Float32Array, Float32Array] = [slice(audio.channels[0], startSample, len), slice(audio.channels[1], startSample, len)];
      seg = ratio === 1 ? raw : stretch(raw, ratio);
      opts.cache?.set(k, seg);
    }
    const outStart = Math.round((o0 - hb) * SR);
    const fadeInEnd = Math.round(2 * hb * SR);
    const fadeOutStart = seg[0].length - Math.round(2 * ha * SR);
    const edgeIn = startSample < 0 ? Math.round(-startSample / ratio) : -1;
    const srcEnd = audio.channels[0].length - startSample;
    const edgeOut = srcEnd < len ? Math.round(srcEnd / ratio) : -1;
    const edge = Math.round(EDGE_FADE_SEC * SR);
    for (let j = 0; j < seg[0].length; j++) {
      const o = outStart + j;
      if (o < 0 || o >= total) continue;
      let g = gain * env(o / SR);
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
  }

  for (const track of audibleTracks(c)) {
    const items = [...track.items].sort((a, b) => a.at - b.at);
    const tg = Math.pow(10, track.gainDb / 20);
    items.forEach(it => {
      const info = srcInfo(it.source);
      const audio = getAudio(it.source);
      if (!info || info.missing || !audio) { noteMissing(it.source); return; }
      const itemEnd = it.at + (it.srcEnd - it.srcStart);
      const gain = tg * Math.pow(10, (it.gainDb + autoLevelDb(info, match)) / 20);
      const key = `${it.source.kind}:${it.source.id}`;

      if (it.native) {
        const s0 = beatToSec(info.grid, it.srcStart), s1 = beatToSec(info.grid, it.srcEnd);
        const o0 = tlBeatToSec(c, it.at);
        const env = itemEnvelope(o0, o0 + (s1 - s0), it.fadeIn > 0 ? (it.fadeIn * 60) / tlTempoAt(c, it.at) : 0, it.fadeOut > 0 ? (it.fadeOut * 60) / tlTempoAt(c, it.at) : 0);
        mix(audio, key, s0, s1, 1, o0, null, null, gain, env);
        return;
      }

      // neighbours on the same track that touch this item get the join crossfade
      const prev = items.find(p => !p.native && p !== it && p.at + (p.srcEnd - p.srcStart) === it.at);
      const next = items.find(n => !n.native && n !== it && n.at === itemEnd);
      const joinIn = prev ? joinFade(it) : null;
      const joinOut = next ? joinFade(next) : null;
      const o0 = tlBeatToSec(c, it.at), o1 = tlBeatToSec(c, itemEnd);
      const env = itemEnvelope(o0, o1, (tlBeatToSec(c, it.at + it.fadeIn) - o0), (o1 - tlBeatToSec(c, itemEnd - it.fadeOut)));
      const ps = pieces(c, it, info);
      ps.forEach((p, j) => {
        const before: Fade = j === 0 ? joinIn : { w: CUT_SEC, shape: 'linear' };
        const after: Fade = j === ps.length - 1 ? joinOut : { w: CUT_SEC, shape: 'linear' };
        mix(audio, key, p.s0, p.s1, p.ratio, p.o0, before, after, gain, env);
      });
    });
  }

  const fade = Math.min(total, Math.round(END_FADE_SEC * SR));
  for (let j = 0; j < fade; j++) {
    const g = 1 - (j + 1) / fade;
    out[0][total - fade + j] *= g;
    out[1][total - fade + j] *= g;
  }

  let peak = 0;
  for (const ch of out) for (let j = 0; j < ch.length; j++) { const v = Math.abs(ch[j]); if (v > peak) peak = v; }
  return { audio: { sampleRate: SR, channels: out, durationSec: total / SR }, missing, peakDb: peak > 0 ? 20 * Math.log10(peak) : -Infinity };
}

/** Gain envelope of an item's own fade-in / fade-out (equal-power curves), in output seconds. */
function itemEnvelope(start: number, end: number, fadeIn: number, fadeOut: number): (t: number) => number {
  if (fadeIn <= 0 && fadeOut <= 0) return () => 1;
  return t => {
    let g = 1;
    if (fadeIn > 0 && t < start + fadeIn) g *= Math.sin((Math.PI / 2) * Math.max(0, (t - start) / fadeIn));
    if (fadeOut > 0 && t > end - fadeOut) g *= Math.sin((Math.PI / 2) * Math.max(0, (end - t) / fadeOut));
    return g;
  };
}

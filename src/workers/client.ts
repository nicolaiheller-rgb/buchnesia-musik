import type { Audio, BeatGrid } from '../core/types';
import { createRpc } from './rpc';

export interface AnalysisRequest { left: Float32Array; right: Float32Array; sampleRate: number }
export interface AnalysisResponse { grid: BeatGrid; confidence: number; needsCheck: boolean; tempoVaries: boolean; lufs: number; durationSec: number; peaks: Float32Array }

const analysisRpc = createRpc<AnalysisRequest, AnalysisResponse>(
  () => new Worker(new URL('./analysis.worker.ts', import.meta.url), { type: 'module' }),
);

export const analysisClient = {
  /** Analyses decoded audio in a worker (decoding happens on the main thread; workers have no AudioContext). */
  run(audio: Audio): Promise<AnalysisResponse> {
    const left = audio.channels[0].slice();
    const right = audio.channels[1].slice();
    return analysisRpc.call({ left, right, sampleRate: audio.sampleRate }, [left.buffer, right.buffer]);
  },
};

import type { ChoreoBody, SourceRef } from '../core/types';
import type { SrcInfo } from '../core/layout';

export type RenderRequest =
  | { type: 'source'; key: string; left: Float32Array; right: Float32Array; sampleRate: number }
  | { type: 'drop'; key: string }
  | { type: 'render'; body: ChoreoBody; infos: Record<string, SrcInfo>; match: boolean };
export type RenderResponse =
  | { type: 'ok' }
  | { type: 'audio'; left: Float32Array; right: Float32Array; missing: SourceRef[]; peakDb: number };

const renderRpc = createRpc<RenderRequest, RenderResponse>(
  () => new Worker(new URL('./render.worker.ts', import.meta.url), { type: 'module' }),
);

export const sourceKey = (r: SourceRef) => `${r.kind}:${r.id}`;
const loaded = new Set<string>();

export const renderClient = {
  isLoaded: (r: SourceRef) => loaded.has(sourceKey(r)),
  async setSource(r: SourceRef, audio: Audio) {
    const left = audio.channels[0].slice(), right = audio.channels[1].slice();
    await renderRpc.call({ type: 'source', key: sourceKey(r), left, right, sampleRate: audio.sampleRate }, [left.buffer, right.buffer]);
    loaded.add(sourceKey(r));
  },
  async drop(r: SourceRef) {
    loaded.delete(sourceKey(r));
    await renderRpc.call({ type: 'drop', key: sourceKey(r) });
  },
  async render(body: ChoreoBody, infos: Record<string, SrcInfo>, match = false): Promise<{ audio: Audio; missing: SourceRef[]; peakDb: number }> {
    const res = await renderRpc.call({ type: 'render', body: plain(body), infos: plain(infos), match });
    if (res.type !== 'audio') throw new Error('render failed');
    return {
      audio: { sampleRate: 44100, channels: [res.left, res.right], durationSec: res.left.length / 44100 },
      missing: res.missing,
      peakDb: res.peakDb,
    };
  },
};

import type { Mp3Tags } from '../export/mp3';

const mp3Rpc = createRpc<{ left: Float32Array; right: Float32Array; sampleRate: number; tags: Mp3Tags }, Uint8Array>(
  () => new Worker(new URL('./mp3.worker.ts', import.meta.url), { type: 'module' }),
);

export const mp3Client = {
  encode(audio: Audio, tags: Mp3Tags): Promise<Uint8Array> {
    const left = audio.channels[0].slice(), right = audio.channels[1].slice();
    return mp3Rpc.call({ left, right, sampleRate: audio.sampleRate, tags: plain(tags) }, [left.buffer, right.buffer]);
  },
};

/** Workers cannot receive Svelte state proxies; send a plain structured copy. */
function plain<T>(v: T): T {
  return JSON.parse(JSON.stringify(v));
}

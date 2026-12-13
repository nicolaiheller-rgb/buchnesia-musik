import type { Audio, BeatGrid } from '../core/types';
import { createRpc } from './rpc';

export interface AnalysisRequest { left: Float32Array; right: Float32Array; sampleRate: number }
export interface AnalysisResponse { grid: BeatGrid; confidence: number; needsCheck: boolean; durationSec: number; peaks: Float32Array }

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

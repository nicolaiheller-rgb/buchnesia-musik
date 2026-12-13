import { analyze } from '../core/dsp/analyze';
import { computePeaks } from '../core/dsp/peaks';
import { serve } from './rpc';
import type { AnalysisRequest, AnalysisResponse } from './client';

export const PEAK_BUCKETS = 2000;

serve<AnalysisRequest, AnalysisResponse>(({ left, right, sampleRate }) => {
  const audio = { sampleRate, channels: [left, right] as [Float32Array, Float32Array], durationSec: left.length / sampleRate };
  const r = analyze(audio);
  const mono = new Float32Array(left.length);
  for (let i = 0; i < left.length; i++) mono[i] = 0.5 * (left[i] + right[i]);
  const peaks = computePeaks(mono, PEAK_BUCKETS);
  return { result: { ...r, durationSec: audio.durationSec, peaks }, transfer: [peaks.buffer] };
});

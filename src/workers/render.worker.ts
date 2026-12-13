import { render } from '../core/dsp/render';
import type { Audio, ChoreoBody, SourceRef } from '../core/types';
import type { SrcInfo } from '../core/layout';
import { serve } from './rpc';
import type { RenderRequest, RenderResponse } from './client';

const sources = new Map<string, Audio>();
const cache = new Map<string, [Float32Array, Float32Array]>();
const keyOf = (r: SourceRef) => `${r.kind}:${r.id}`;

serve<RenderRequest, RenderResponse>(req => {
  if (req.type === 'source') {
    sources.set(req.key, { sampleRate: req.sampleRate, channels: [req.left, req.right], durationSec: req.left.length / req.sampleRate });
    for (const k of [...cache.keys()]) if (k.startsWith(req.key + ':')) cache.delete(k);
    return { result: { type: 'ok' } };
  }
  if (req.type === 'drop') {
    sources.delete(req.key);
    return { result: { type: 'ok' } };
  }
  if (cache.size > 64) cache.clear();
  const body = req.body as ChoreoBody;
  const infos = req.infos as Record<string, SrcInfo>;
  const r = render(body, ref => sources.get(keyOf(ref)), ref => infos[keyOf(ref)], { cache, match: req.match });
  const [left, right] = r.audio.channels;
  return { result: { type: 'audio', left, right, missing: r.missing, peakDb: r.peakDb }, transfer: [left.buffer, right.buffer] };
});

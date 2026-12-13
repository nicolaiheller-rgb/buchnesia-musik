import { encodeMp3, type Mp3Tags } from '../export/mp3';
import { serve } from './rpc';

serve<{ left: Float32Array; right: Float32Array; sampleRate: number; tags: Mp3Tags }, Uint8Array>(async req => {
  const data = await encodeMp3(
    { sampleRate: req.sampleRate, channels: [req.left, req.right], durationSec: req.left.length / req.sampleRate },
    req.tags,
  );
  return { result: data, transfer: [data.buffer] };
});

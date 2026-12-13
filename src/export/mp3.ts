import { Mp3Encoder } from '@breezystack/lamejs';
import { ID3Writer } from 'browser-id3-writer';
import type { Audio } from '../core/types';
import { floatToInt16 } from '../core/dsp/wav';

export interface Mp3Tags { title: string; artist: string; album: string; year: number; comment: string }

/** 320 kbps CBR stereo MP3 with ID3v2.3 tags. Runs in the MP3 worker in the app. */
export async function encodeMp3(audio: Audio, tags: Mp3Tags): Promise<Uint8Array> {
  const enc = new Mp3Encoder(2, audio.sampleRate, 320);
  const l = floatToInt16(audio.channels[0]);
  const r = floatToInt16(audio.channels[1]);
  const parts: Uint8Array[] = [];
  const block = 1152 * 20;
  for (let i = 0; i < l.length; i += block) {
    const chunk = enc.encodeBuffer(l.subarray(i, i + block), r.subarray(i, i + block));
    if (chunk.length) parts.push(new Uint8Array(chunk));
  }
  const end = enc.flush();
  if (end.length) parts.push(new Uint8Array(end));
  const len = parts.reduce((s, p) => s + p.length, 0);
  const mp3 = new Uint8Array(len);
  let o = 0;
  for (const p of parts) { mp3.set(p, o); o += p.length; }
  const w = new ID3Writer(mp3.buffer);
  w.setFrame('TIT2', tags.title)
    .setFrame('TPE1', [tags.artist])
    .setFrame('TALB', tags.album)
    .setFrame('TYER', tags.year)
    .setFrame('COMM', { description: '', text: tags.comment, language: 'deu' });
  return new Uint8Array(w.addTag());
}

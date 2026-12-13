import { Mp3Encoder } from '@breezystack/lamejs';
import { ID3Writer } from 'browser-id3-writer';

/** A short silent MP3 (optionally with ID3 title/artist). `seed` changes the bytes so hashes differ. */
export function makeMp3({ seconds = 1, title, artist, seed = 0 }: { seconds?: number; title?: string; artist?: string; seed?: number } = {}): Uint8Array {
  const enc = new Mp3Encoder(1, 44100, 128);
  const pcm = new Int16Array(Math.round(44100 * seconds));
  if (seed) pcm[100] = seed;
  const parts: Uint8Array[] = [enc.encodeBuffer(pcm), enc.flush()];
  const len = parts.reduce((s, p) => s + p.length, 0);
  let mp3 = new Uint8Array(len);
  let o = 0;
  for (const p of parts) { mp3.set(p, o); o += p.length; }
  if (title || artist) {
    const w = new ID3Writer(mp3.buffer);
    if (title) w.setFrame('TIT2', title);
    if (artist) w.setFrame('TPE1', [artist]);
    w.addTag();
    mp3 = new Uint8Array(w.arrayBuffer);
  }
  return mp3;
}

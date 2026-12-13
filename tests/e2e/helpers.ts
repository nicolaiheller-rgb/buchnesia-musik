import type { Page } from '@playwright/test';

/** 16-bit PCM WAV with clicks on every beat (accent on every 4th). */
export function clickWav(bpm: number, seconds: number, sampleRate = 44100, channels = 2): Buffer {
  const n = Math.round(seconds * sampleRate);
  const data = new Float32Array(n);
  const period = 60 / bpm;
  for (let k = 0; k * period < seconds; k++) {
    const s0 = Math.round((0.1 + k * period) * sampleRate);
    for (let i = 0; i < 0.04 * sampleRate && s0 + i < n; i++) {
      const env = Math.exp(-i / (0.006 * sampleRate));
      data[s0 + i] += 0.5 * env * Math.sin((2 * Math.PI * 1000 * i) / sampleRate)
        + (k % 4 === 0 ? 0.4 * Math.exp(-i / (0.02 * sampleRate)) * Math.sin((2 * Math.PI * 60 * i) / sampleRate) : 0);
    }
  }
  const buf = Buffer.alloc(44 + n * 2 * channels);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2 * channels, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(channels, 22);
  buf.writeUInt32LE(sampleRate, 24); buf.writeUInt32LE(sampleRate * 2 * channels, 28); buf.writeUInt16LE(2 * channels, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(n * 2 * channels, 40);
  let o = 44;
  for (let i = 0; i < n; i++) for (let c = 0; c < channels; c++) { buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(data[i] * 32767))), o); o += 2; }
  return buf;
}

export async function opfsFiles(page: Page, dir: string): Promise<{ name: string; size: number }[]> {
  return page.evaluate(async d => {
    let h = await (await navigator.storage.getDirectory()).getDirectoryHandle('Buchnesia Musik');
    for (const p of d.split('/').filter(Boolean)) h = await h.getDirectoryHandle(p);
    const out: { name: string; size: number }[] = [];
    for await (const e of (h as any).values()) if (e.kind === 'file') out.push({ name: e.name, size: (await e.getFile()).size });
    return out;
  }, dir);
}

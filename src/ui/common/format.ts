export function mmss(sec: number): string {
  if (!isFinite(sec) || sec < 0) sec = 0;
  sec += 0.01; // 29.999 s (resampling) should read 0:30
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function parseMmss(text: string): number | undefined {
  const t = text.trim();
  if (!t) return undefined;
  const m = /^(\d+):(\d{1,2})$/.exec(t);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  const n = Number(t.replace(',', '.'));
  return isFinite(n) ? n : undefined;
}

export function bpmText(bpm?: number): string {
  if (!bpm) return '–';
  const r = Math.round(bpm * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1).replace('.', ',');
}

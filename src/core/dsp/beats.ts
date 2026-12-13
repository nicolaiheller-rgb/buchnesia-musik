/**
 * Dynamic-programming beat tracker (Ellis 2007). Returns beat positions in frames.
 * `period` is the expected beat period in frames; tempo may drift or jump, with a
 * log-ratio penalty of `tightness` per beat.
 */
export function trackBeats(env: Float64Array, period: number, tightness = 100): number[] {
  const n = env.length;
  if (n === 0 || period <= 0) return [];
  let mean = 0;
  for (const v of env) mean += v;
  mean /= n;
  let sd = 0;
  for (const v of env) sd += (v - mean) ** 2;
  sd = Math.sqrt(sd / n) || 1;
  const e = new Float64Array(n);
  for (let i = 0; i < n; i++) e[i] = env[i] / sd;

  const score = new Float64Array(n);
  const back = new Int32Array(n).fill(-1);
  const lo = Math.round(period / 2), hi = Math.round(period * 2);
  for (let t = 0; t < n; t++) {
    let best = -Infinity, arg = -1;
    for (let tau = t - hi; tau <= t - lo; tau++) {
      if (tau < 0) continue;
      const d = Math.log((t - tau) / period);
      const s = score[tau] - tightness * d * d;
      if (s > best) { best = s; arg = tau; }
    }
    score[t] = e[t] + (arg >= 0 ? best : 0);
    back[t] = arg;
  }
  // end on the best-scoring frame within the last period
  let t = n - 1;
  for (let i = Math.max(0, n - Math.round(period)); i < n; i++) if (score[i] > score[t]) t = i;
  const out: number[] = [];
  while (t >= 0) { out.push(t); t = back[t]; }
  return out.reverse();
}

/** Least-squares line through (x, y) evaluated at x0. */
export function localFit(xs: number[], ys: number[], x0: number): number {
  const n = xs.length;
  let sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (let i = 0; i < n; i++) { sx += xs[i]; sy += ys[i]; sxx += xs[i] * xs[i]; sxy += xs[i] * ys[i]; }
  const d = n * sxx - sx * sx;
  if (d === 0) return sy / n;
  const b = (n * sxy - sx * sy) / d;
  return (sy - b * sx) / n + b * x0;
}

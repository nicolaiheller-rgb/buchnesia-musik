import type { ChoreoBody, Item } from './types';
import { layout, type SrcLookup } from './layout';

export interface BodyDiff {
  a: Record<string, 'removed' | 'changed' | 'same'>;
  b: Record<string, 'added' | 'changed' | 'same'>;
  /** Length of b minus length of a (seconds), when a source lookup was given. */
  lengthDeltaSec?: number;
}

function index(c: ChoreoBody): Map<string, { item: Item; track: number }> {
  const m = new Map<string, { item: Item; track: number }>();
  c.tracks.forEach((t, ti) => t.items.forEach(it => m.set(it.id, { item: it, track: ti })));
  return m;
}

const same = (x: { item: Item; track: number }, y: { item: Item; track: number }) =>
  x.track === y.track && JSON.stringify(x.item) === JSON.stringify(y.item);

/** Compares two routine states item by item (items keep their id across versions). */
export function diffBodies(a: ChoreoBody, b: ChoreoBody, src?: SrcLookup): BodyDiff {
  const ia = index(a), ib = index(b);
  const out: BodyDiff = { a: {}, b: {} };
  for (const [id, x] of ia) { const y = ib.get(id); out.a[id] = !y ? 'removed' : same(x, y) ? 'same' : 'changed'; }
  for (const [id, y] of ib) { const x = ia.get(id); out.b[id] = !x ? 'added' : same(x, y) ? 'same' : 'changed'; }
  if (src) out.lengthDeltaSec = layout(b, src).totalSec - layout(a, src).totalSec;
  return out;
}

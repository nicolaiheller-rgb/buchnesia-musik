import { test, expect } from 'vitest';
import { render } from '../../src/core/dsp/render';
import { stretch } from '../../src/core/dsp/stretch';
import { appendItem, bodyOf, newChoreo, setJoin, addTrack, paste, itemClip, updateTrack, updateItem, setTempoChange } from '../../src/core/choreo-ops';
import { migrateChoreo } from '../../src/core/migrate';
import { render as renderV1 } from '../fixtures/v1/render';
import type { ChoreoBody as V1Body } from '../fixtures/v1/types';
import { tlBeatToSec } from '../../src/core/timeline';
import type { SrcInfo } from '../../src/core/layout';
import type { Audio, BeatGrid, ChoreoBody, SourceRef } from '../../src/core/types';
import { clickTrack, clicksAt, onsets, sine, noise } from '../fixtures/synth';
import { beatToSec } from '../../src/core/grid';

const SR = 44100;
const grid = (bpm: number, first = 0): BeatGrid => ({ bpm, firstBeatSec: first, downbeat: 0, countStyle: '8' });

function setup(sources: Record<string, { audio: Audio; grid: BeatGrid }>) {
  const getAudio = (r: SourceRef) => sources[r.id]?.audio;
  const info = (r: SourceRef): SrcInfo | undefined =>
    sources[r.id] ? { grid: sources[r.id].grid, durationSec: sources[r.id].audio.durationSec, missing: false } : undefined;
  return { getAudio, info };
}
const body = (bpm: number): ChoreoBody => bodyOf(newChoreo({ name: 't', category: 'Garde', startSession: 2026, targetBpm: bpm }));
/** Appends to the first track (the Phase-1 "clip" line). */
const appendClip = (c: ChoreoBody, src: SourceRef, a: number, b: number) => appendItem(c, c.tracks[0].id, src, a, b);
const second = (c: ChoreoBody) => c.tracks[0].items[1].id;
const S = (id: string): SourceRef => ({ kind: 'song', id });
const rms = (ch: Float32Array, a: number, b: number) => {
  let s = 0;
  for (let i = Math.round(a * SR); i < Math.round(b * SR); i++) s += ch[i] * ch[i];
  return Math.sqrt(s / (Math.round(b * SR) - Math.round(a * SR)));
};
const db = (x: number) => 20 * Math.log10(x);

test('stretch keeps exact length', () => {
  const a = noise(2);
  const [l] = stretch(a.channels, 1.05);
  expect(l.length).toBe(Math.round(a.channels[0].length / 1.05));
  const [same] = stretch(a.channels, 1);
  expect(same.length).toBe(a.channels[0].length);
});

test('single clip at source tempo', () => {
  const { getAudio, info } = setup({ A: { audio: clickTrack({ bpm: 120, seconds: 20 }), grid: grid(120) } });
  const r = render(appendClip(body(120), S('A'), 0, 16), getAudio, info);
  expect(r.audio.channels[0].length).toBe(8 * SR);
  const on = onsets(r.audio.channels[0], SR);
  expect(on.length).toBe(16);
  on.forEach((t, i) => expect(Math.abs(t - i * 0.5)).toBeLessThan(0.005));
});

test('single clip stretched to target tempo', () => {
  const { getAudio, info } = setup({ A: { audio: clickTrack({ bpm: 120, seconds: 20, offsetSec: 0.2 }), grid: grid(120, 0.2) } });
  const r = render(appendClip(body(126), S('A'), 0, 16), getAudio, info);
  expect(Math.abs(r.audio.channels[0].length - Math.round((16 * 60 / 126) * SR))).toBeLessThanOrEqual(44);
  const on = onsets(r.audio.channels[0], SR);
  expect(on.length).toBeGreaterThanOrEqual(15);
  on.slice(0, 15).forEach((t, i) => expect(Math.abs(t - (i * 60) / 126)).toBeLessThan(0.005));
});

test('crossfade keeps length and level', () => {
  const { getAudio, info } = setup({
    A: { audio: noise(20, SR, 1), grid: grid(120) },
    B: { audio: noise(20, SR, 99), grid: grid(120) },
  });
  const c = appendClip(appendClip(body(120), S('A'), 8, 24), S('B'), 8, 24);
  const r = render(c, getAudio, info);
  expect(r.audio.channels[0].length).toBe(16 * SR);
  const ch = r.audio.channels[0];
  const mid = rms(ch, 7.5, 8.5), before = rms(ch, 5, 6.5), after = rms(ch, 9.5, 11);
  expect(Math.abs(db(mid) - db(before))).toBeLessThan(1.5);
  expect(Math.abs(db(mid) - db(after))).toBeLessThan(1.5);
});

test('hard cut has no click', () => {
  const { getAudio, info } = setup({
    A: { audio: sine(20, 440, 0), grid: grid(120) },
    B: { audio: sine(20, 440, 2), grid: grid(120) },
  });
  let c = appendClip(appendClip(body(120), S('A'), 0, 8), S('B'), 0, 8);
  c = setJoin(c, second(c), { type: 'cut', beats: 0 });
  const ch = render(c, getAudio, info).audio.channels[0];
  let maxJump = 0;
  for (let i = Math.round(3.9 * SR); i < Math.round(4.1 * SR); i++) maxJump = Math.max(maxJump, Math.abs(ch[i] - ch[i - 1]));
  expect(maxJump).toBeLessThan(0.05);
});

test('missing source renders silence of the right length', () => {
  const { getAudio, info } = setup({ A: { audio: clickTrack({ bpm: 120, seconds: 20 }), grid: grid(120) } });
  const c = appendClip(appendClip(body(120), S('A'), 0, 8), S('X'), 0, 8);
  const r = render(c, getAudio, info);
  expect(r.missing).toEqual([S('X')]);
  expect(r.audio.channels[0].length).toBe(8 * SR);
  // A fades out over the 1-bar crossfade (until 5 s); after that there must be silence.
  expect(rms(r.audio.channels[0], 5.05, 7.9)).toBe(0);
});

test('native item on a second track lands on its beat', () => {
  const tusch = clickTrack({ bpm: 120, seconds: 0.5, freq: 3000 });
  const sources = {
    A: { audio: { ...sine(20, 100, 0, SR, 0.0001) }, grid: grid(124) },
    T: { audio: tusch, grid: grid(120) },
  };
  const { getAudio, info } = setup(sources);
  let c = appendClip(body(124), S('A'), 0, 16);
  c = addTrack(c, 'Effekte');
  c = paste(c, itemClip(S('T'), 0, 1, true), 8, c.tracks[1].id, 'overlay');
  const on = onsets(render(c, getAudio, info).audio.channels[0], SR);
  expect(on.length).toBe(1);
  expect(Math.abs(on[0] - (8 * 60) / 124)).toBeLessThan(0.002);
});

test('ends with a fade to silence', () => {
  const { getAudio, info } = setup({ A: { audio: sine(20, 440), grid: grid(120) } });
  const ch = render(appendClip(body(120), S('A'), 0, 8), getAudio, info).audio.channels[0];
  expect(ch[ch.length - 1]).toBeCloseTo(0, 3);
  expect(Math.abs(ch[ch.length - Math.round(0.03 * SR)])).toBeGreaterThan(0.1);
});

test('clip gain and peak report', () => {
  const { getAudio, info } = setup({ A: { audio: sine(20, 440, 0, SR, 0.5), grid: grid(120) } });
  let c = appendClip(body(120), S('A'), 0, 8);
  c = updateItem(c, c.tracks[0].items[0].id, { gainDb: 6 });
  const r = render(c, getAudio, info);
  expect(r.peakDb).toBeGreaterThan(-0.1);
});

test('migrated v1 routine renders like v1', () => {
  const sources = {
    A: { audio: clickTrack({ bpm: 120, seconds: 30, offsetSec: 0.1, accentEvery: 4 }), grid: grid(120, 0.1) },
    B: { audio: noise(30, SR, 5), grid: grid(126, 0.05) },
    T: { audio: clickTrack({ bpm: 120, seconds: 1, freq: 3000 }), grid: grid(120, 0.3) },
  };
  const { getAudio, info } = setup(sources);
  const v1: V1Body = {
    name: 'x', category: 'Garde', dancers: '', startSession: 2026, targetBpm: 124, countOffset: 0, markers: [],
    clips: [
      { id: 'k1', source: S('A'), startBeat: 4, endBeat: 36, keepTempo: false, gainDb: 0 },
      { id: 'k2', source: S('B'), startBeat: 8, endBeat: 24, keepTempo: false, gainDb: -3 },
      { id: 'k3', source: S('A'), startBeat: 40, endBeat: 56, keepTempo: false, gainDb: 0 },
    ],
    transitions: [{ type: 'crossfade', beats: 4 }, { type: 'cut', beats: 0 }],
    effects: [{ id: 'e', snippetId: 'T', atBeat: 20, gainDb: -2 }],
  };
  const want = renderV1(v1, r => getAudio({ ...r, kind: 'song' }), r => info({ ...r, kind: 'song' })).audio;
  const migrated = migrateChoreo({ ...v1, schema: 1, id: 'c', createdAt: '', updatedAt: '', versions: [] }, r => info({ ...r, kind: 'song' }));
  const got = render(migrated, r => getAudio({ ...r, kind: 'song' }), r => info({ ...r, kind: 'song' })).audio;
  expect(got.channels[0].length).toBe(want.channels[0].length);
  let worst = 0;
  let firstBad = -1;
  for (let i = 0; i < want.channels[0].length; i++) { const d = Math.abs(got.channels[0][i] - want.channels[0][i]); if (d > 1e-4 && firstBad < 0) firstBad = i; worst = Math.max(worst, d); }
  expect(worst).toBeLessThan(1e-4);
});

test('piecewise stretch keeps timeline length', () => {
  const g = { ...grid(120), anchors: [[0, 0], [16, 8], [32, 8 + (16 * 60) / 126]] as [number, number][] }; // 120, then 126 BPM
  const src = { audio: clicksAt(Array.from({ length: 70 }, (_, k) => beatToSec(g, k)), 40), grid: g };
  const { getAudio, info } = setup({ M: src });
  let c = appendClip(body(120), S('M'), 4, 40);
  c = setTempoChange(c, 20, 124);
  const r = render(c, getAudio, info);
  expect(Math.abs(r.audio.channels[0].length / SR - tlBeatToSec(c, 36))).toBeLessThan(0.001);
  // clicks land on the routine grid across both tempo changes
  const on = onsets(r.audio.channels[0], SR);
  for (const b of [2, 10, 14, 18, 22, 30]) expect(on.some(t => Math.abs(t - tlBeatToSec(c, b)) < 0.006)).toBe(true);
});

test('two tracks sum; mute and solo decide what is heard', () => {
  const { getAudio, info } = setup({ A: { audio: sine(20, 440, 0, SR, 0.25), grid: grid(120) }, B: { audio: sine(20, 440, 0, SR, 0.25), grid: grid(120) } });
  let c = appendClip(body(120), S('A'), 0, 16);
  c = addTrack(c);
  c = appendItem(c, c.tracks[1].id, S('B'), 0, 16);
  const both = rms(render(c, getAudio, info).audio.channels[0], 2, 6);
  const one = rms(render(updateTrack(c, c.tracks[1].id, { muted: true }), getAudio, info).audio.channels[0], 2, 6);
  expect(db(both) - db(one)).toBeCloseTo(6.02, 1);
  const solo = render(updateTrack(c, c.tracks[1].id, { solo: true }), getAudio, info).audio.channels[0];
  expect(db(rms(solo, 2, 6))).toBeCloseTo(db(one), 1);
});

test('empty routine renders zero length', () => {
  const r = render(body(120), () => undefined, () => undefined);
  expect(r.audio.channels[0].length).toBe(0);
  expect(r.missing).toEqual([]);
});

test('crossfade only where items touch on the same track', () => {
  const { getAudio, info } = setup({ A: { audio: sine(30, 440, 0, SR, 0.5), grid: grid(120) } });
  let c = appendClip(body(120), S('A'), 0, 8);
  c = paste(c, itemClip(S('A'), 0, 8), 12, c.tracks[0].id, 'overlay'); // gap 8..12
  const ch = render(c, getAudio, info).audio.channels[0];
  expect(rms(ch, 3.5, 3.9)).toBeGreaterThan(0.3);   // no fade-out before the gap
  expect(rms(ch, 4.2, 5.8)).toBe(0);                // gap is silent
  expect(rms(ch, 6.05, 6.4)).toBeGreaterThan(0.3);  // no fade-in after the gap (just the 5 ms de-click)
});

test('item fades ramp in and out', () => {
  const { getAudio, info } = setup({ A: { audio: sine(30, 440, 0, SR, 0.5), grid: grid(120) } });
  let c = appendClip(body(120), S('A'), 0, 16);
  c = updateItem(c, c.tracks[0].items[0].id, { fadeIn: 4, fadeOut: 4 });
  const ch = render(c, getAudio, info).audio.channels[0];
  expect(rms(ch, 0, 0.1)).toBeLessThan(0.05);
  expect(rms(ch, 1, 1.2)).toBeLessThan(rms(ch, 3, 3.2));
  expect(rms(ch, 7.8, 7.95)).toBeLessThan(0.05);
});

test('loudness matching brings a quiet part to the reference', () => {
  const quiet = sine(20, 997, 0, SR, 0.1 * Math.pow(10, -6 / 20)); // -26 LUFS
  const getAudio = () => quiet;
  const info = (): SrcInfo => ({ grid: grid(120), durationSec: 20, missing: false, lufs: -26 });
  const c = appendClip(body(120), S('A'), 0, 16);
  const on = render(c, getAudio, info, { match: true }).audio;
  const off = render(c, getAudio, info, { match: false }).audio;
  expect(db(rms(on.channels[0], 2, 6)) - db(rms(off.channels[0], 2, 6))).toBeCloseTo(10, 1);
  // unknown loudness (-70 marker) is left alone
  const unknown = render(c, getAudio, () => ({ ...info(), lufs: -70 }), { match: true }).audio;
  expect(db(rms(unknown.channels[0], 2, 6))).toBeCloseTo(db(rms(off.channels[0], 2, 6)), 1);
});

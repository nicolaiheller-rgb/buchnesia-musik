import { test, expect } from 'vitest';
import { render } from '../../src/core/dsp/render';
import { stretch } from '../../src/core/dsp/stretch';
import { appendClip, addEffect, bodyOf, newChoreo, setTransition } from '../../src/core/choreo-ops';
import type { SrcInfo } from '../../src/core/layout';
import type { Audio, BeatGrid, ChoreoBody, SourceRef } from '../../src/core/types';
import { clickTrack, onsets, sine, noise } from '../fixtures/synth';

const SR = 44100;
const grid = (bpm: number, first = 0): BeatGrid => ({ bpm, firstBeatSec: first, downbeat: 0, countStyle: '8' });

function setup(sources: Record<string, { audio: Audio; grid: BeatGrid }>) {
  const getAudio = (r: SourceRef) => sources[r.id]?.audio;
  const info = (r: SourceRef): SrcInfo | undefined =>
    sources[r.id] ? { grid: sources[r.id].grid, durationSec: sources[r.id].audio.durationSec, missing: false } : undefined;
  return { getAudio, info };
}
const body = (bpm: number): ChoreoBody => bodyOf(newChoreo({ name: 't', category: 'Garde', startSession: 2026, targetBpm: bpm }));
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
  c = setTransition(c, 0, { type: 'cut', beats: 0 });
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

test('effect hit lands on its beat', () => {
  const tusch = clickTrack({ bpm: 120, seconds: 0.5, freq: 3000 });
  const sources = {
    A: { audio: { ...sine(20, 100, 0, SR, 0.0001) }, grid: grid(124) },
    T: { audio: tusch, grid: grid(120) },
  };
  const { getAudio, info } = setup(sources);
  const getAny = (r: SourceRef) => getAudio({ ...r, kind: 'song' });
  const infoAny = (r: SourceRef) => info({ ...r, kind: 'song' });
  let c = appendClip(body(124), S('A'), 0, 16);
  c = addEffect(c, { snippetId: 'T', atBeat: 8, gainDb: 0 });
  const on = onsets(render(c, getAny, infoAny).audio.channels[0], SR);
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
  c = { ...c, clips: [{ ...c.clips[0], gainDb: 6 }] };
  const r = render(c, getAudio, info);
  expect(r.peakDb).toBeGreaterThan(-0.1);
});

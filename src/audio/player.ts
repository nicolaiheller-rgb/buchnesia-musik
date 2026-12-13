import type { Audio } from '../core/types';
import { toAudioBuffer } from './decode';

type Listener = () => void;

/** Plays one decoded buffer at a time; position is derived from the AudioContext clock. */
export function createPlayer() {
  let ctx: AudioContext | null = null;
  let buffer: AudioBuffer | null = null;
  let node: AudioBufferSourceNode | null = null;
  let click: { times: number[] } | null = null;
  let clickNodes: AudioScheduledSourceNode[] = [];
  let startedAt = 0;
  let offset = 0;
  let playing = false;
  let loop: [number, number] | null = null;
  let tag: string | null = null;
  const listeners = new Set<Listener>();
  const emit = () => listeners.forEach(l => l());

  function context() {
    if (!ctx) ctx = new AudioContext({ sampleRate: 44100, latencyHint: 'interactive' });
    return ctx;
  }

  function stopNodes() {
    if (node) { node.onended = null; try { node.stop(); } catch { /* already stopped */ } node.disconnect(); node = null; }
    clickNodes.forEach(n => { try { n.stop(); } catch { /* ignore */ } });
    clickNodes = [];
  }

  function scheduleClicks(c: AudioContext, from: number) {
    if (!click) return;
    for (const t of click.times) {
      if (t < from) continue;
      const when = c.currentTime + (t - from);
      if (t - from > 30) break;
      const o = c.createOscillator();
      const g = c.createGain();
      o.frequency.value = 1600;
      g.gain.setValueAtTime(0.25, when);
      g.gain.exponentialRampToValueAtTime(0.001, when + 0.04);
      o.connect(g).connect(c.destination);
      o.start(when);
      o.stop(when + 0.05);
      clickNodes.push(o);
    }
  }

  const api = {
    /** `keepPosition` keeps playing from the same spot (used when the editor re-renders). */
    load(audio: Audio | null, newTag: string | null = null, keepPosition = false) {
      const wasPlaying = playing && keepPosition;
      tag = newTag;
      const pos = api.position();
      stopNodes();
      playing = false;
      buffer = audio && audio.channels[0].length > 0 ? toAudioBuffer(context(), audio) : null;
      offset = buffer && keepPosition ? Math.min(pos, buffer.duration) : 0;
      if (wasPlaying && buffer) api.play(offset);
      emit();
    },
    get duration() { return buffer?.duration ?? 0; },
    get tag() { return tag; },
    get playing() { return playing; },
    position(): number {
      if (!playing || !ctx) return offset;
      let p = offset + (ctx.currentTime - startedAt);
      if (loop && p >= loop[1]) p = loop[0] + ((p - loop[0]) % (loop[1] - loop[0]));
      return Math.min(p, buffer?.duration ?? 0);
    },
    async play(from?: number) {
      if (!buffer) return;
      const c = context();
      if (c.state === 'suspended') await c.resume();
      stopNodes();
      offset = Math.max(0, Math.min(from ?? offset, buffer.duration));
      if (offset >= buffer.duration - 0.01) offset = 0;
      node = c.createBufferSource();
      node.buffer = buffer;
      node.connect(c.destination);
      if (loop) { node.loop = true; node.loopStart = loop[0]; node.loopEnd = loop[1]; }
      node.onended = () => { playing = false; offset = buffer?.duration ?? 0; emit(); };
      startedAt = c.currentTime;
      node.start(0, offset);
      scheduleClicks(c, offset);
      playing = true;
      emit();
    },
    pause() {
      if (!playing) return;
      offset = api.position();
      stopNodes();
      playing = false;
      emit();
    },
    toggle() { return playing ? api.pause() : api.play(); },
    seek(sec: number) {
      if (playing) api.play(sec);
      else { offset = Math.max(0, Math.min(sec, buffer?.duration ?? 0)); emit(); }
    },
    setLoop(a: number, b: number) { loop = [a, b]; if (playing) api.play(a); },
    clearLoop() { const p = api.position(); loop = null; if (playing) api.play(p); },
    get looping() { return loop !== null; },
    /** Metronome clicks at these times (seconds), or null to turn off. */
    setClicks(times: number[] | null) { click = times ? { times } : null; if (playing) api.play(api.position()); },
    subscribe(l: Listener) { listeners.add(l); return () => listeners.delete(l); },
  };
  return api;
}

export type Player = ReturnType<typeof createPlayer>;
export const player = createPlayer();

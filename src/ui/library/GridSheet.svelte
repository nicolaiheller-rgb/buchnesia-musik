<script lang="ts">
  import { onMount } from 'svelte';
  import Sheet from '../common/Sheet.svelte';
  import { app } from '../state.svelte';
  import { player } from '../../audio/player';
  import { beatToSec, tapTempo } from '../../core/grid';
  import { snippetBars } from '../../core/snippets';
  import type { Audio, BeatGrid, SourceRef } from '../../core/types';
  import { bpmText } from '../common/format';

  let { ref }: { ref: SourceRef } = $props();
  const entry = app.entry(ref)!;
  let grid = $state<BeatGrid>({ ...(entry.grid ?? { bpm: 120, firstBeatSec: 0, downbeat: 0, countStyle: '8' }) });
  let audio = $state<Audio | null>(null);
  let canvas = $state<HTMLCanvasElement>();
  let viewStart = $state(Math.max(0, grid.firstBeatSec - 0.5));
  let metronome = $state(true);
  let taps: number[] = [];
  let tapBpm = $state<number | null>(null);
  let pos = $state(0);
  let playing = $state(false);
  const VIEW_BARS = 8;
  const viewLen = $derived((VIEW_BARS * 4 * 60) / grid.bpm);

  onMount(() => {
    let raf = 0;
    void app.loadAudio(ref).then(a => {
      audio = a;
      player.clearLoop();
      player.load(a);
      app.nowPlaying = { title: 'title' in entry ? entry.title : entry.name, subtitle: 'Beat-Raster', bpm: grid.bpm, ref };
      player.seek(viewStart);
    }).catch(e => app.toast((e as Error).message, 'error'));
    const tick = () => { pos = player.position(); playing = player.playing; raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); player.setClicks(null); player.pause(); };
  });

  function beatTimes(): number[] {
    if (!audio) return [];
    const out: number[] = [];
    const period = 60 / grid.bpm;
    for (let t = grid.firstBeatSec; t < audio.durationSec; t += period) out.push(t);
    return out;
  }

  $effect(() => { player.setClicks(metronome && audio ? beatTimes() : null); });

  $effect(() => {
    if (!canvas || !audio) return;
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    canvas.width = w * dpr; canvas.height = h * dpr;
    const g = canvas.getContext('2d')!;
    g.scale(dpr, dpr);
    g.clearRect(0, 0, w, h);
    const css = getComputedStyle(canvas);
    const sr = audio.sampleRate;
    const a = Math.floor(viewStart * sr), b = Math.min(audio.channels[0].length, Math.floor((viewStart + viewLen) * sr));
    const ch = audio.channels[0];
    const per = Math.max(1, (b - a) / w);
    g.fillStyle = css.getPropertyValue('--text-tertiary');
    for (let x = 0; x < w; x++) {
      let mn = 0, mx = 0;
      const s = a + Math.floor(x * per), e = Math.min(b, s + Math.ceil(per));
      for (let i = s; i < e; i++) { const v = ch[i]; if (v < mn) mn = v; if (v > mx) mx = v; }
      g.fillRect(x, h / 2 - mx * h * 0.45, 1, Math.max(1, (mx - mn) * h * 0.45));
    }
    const accent = css.getPropertyValue('--accent');
    const first = Math.ceil(((viewStart - grid.firstBeatSec) * grid.bpm) / 60);
    for (let k = first; ; k++) {
      const t = beatToSec(grid, k);
      if (t > viewStart + viewLen) break;
      const x = ((t - viewStart) / viewLen) * w;
      const isOne = ((k - grid.downbeat) % 4 + 4) % 4 === 0;
      g.fillStyle = isOne ? accent : css.getPropertyValue('--separator');
      g.fillRect(Math.round(x), 0, isOne ? 2 : 1, h);
      if (isOne) { g.font = '600 11px system-ui'; g.fillText('1', x + 4, 14); }
    }
    const px = ((pos - viewStart) / viewLen) * w;
    if (px >= 0 && px <= w) { g.fillStyle = css.getPropertyValue('--text'); g.fillRect(px, 0, 1.5, h); }
  });

  function tap() {
    const now = performance.now() / 1000;
    if (taps.length && now - taps[taps.length - 1] > 2) taps = [];
    taps.push(now);
    const b = tapTempo(taps);
    tapBpm = b;
    if (b) grid.bpm = Math.round(b * 10) / 10;
  }
  function key(e: KeyboardEvent) {
    if ((e.target as HTMLElement).tagName === 'INPUT') return;
    if (e.key === 't' || e.key === 'T') { e.preventDefault(); tap(); }
    if (e.key === ' ') { e.preventDefault(); player.toggle(); }
  }
  function canvasClick(e: MouseEvent) {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    player.seek(viewStart + ((e.clientX - r.left) / r.width) * viewLen);
  }
  function firstBeatHere() {
    const p = player.position();
    const period = 60 / grid.bpm;
    grid.firstBeatSec = ((p % period) + period) % period;
    // keep the "1" where the playhead is
    const k = Math.round((p - grid.firstBeatSec) / period);
    grid.downbeat = (((k % 4) + 4) % 4) as 0 | 1 | 2 | 3;
  }
  const nudge = (ms: number) => {
    const period = 60 / grid.bpm;
    grid.firstBeatSec = (((grid.firstBeatSec + ms / 1000) % period) + period) % period;
  };
  function save() {
    const g = $state.snapshot(grid);
    if (ref.kind === 'song') app.updateSong(ref.id, { grid: g, needsCheck: false });
    else app.updateSnippet(ref.id, { grid: g, needsCheck: false, lengthBars: snippetBars(g, entry.durationSec) });
    if (app.nowPlaying) app.nowPlaying = { ...app.nowPlaying, bpm: g.bpm };
    app.toast('Beat-Raster gespeichert.', 'ok');
    app.sheet = null;
  }
</script>

<svelte:window onkeydown={key} />

<Sheet title="Beat-Raster · {'title' in entry ? entry.title : entry.name}" width={880} onclose={() => (app.sheet = null)}
  subtitle="Rote Linien = Takt-Eins. Hör mit Metronom, ob die Klicks auf dem Schlag liegen.">
  {#if !audio}
    <div class="empty"><span class="spinner"></span></div>
  {:else}
    <canvas bind:this={canvas} class="wave" onclick={canvasClick} aria-label="Wellenform mit Beat-Raster"></canvas>
    <input type="range" class="view" min="0" max={Math.max(0, audio.durationSec - viewLen)} step="0.1" bind:value={viewStart} aria-label="Ansicht verschieben" />
    <div class="controls">
      <div class="group">
        <button class="btn play" onclick={() => player.toggle()} aria-label="Abspielen">{playing ? '❚❚' : '▶'}</button>
        <label class="check"><input type="checkbox" bind:checked={metronome} /> Metronom</label>
      </div>
      <div class="group">
        <span class="muted">BPM</span>
        <button class="btn icon" onclick={() => (grid.bpm = Math.round((grid.bpm - 0.1) * 10) / 10)} aria-label="BPM minus">−</button>
        <input class="input bpm tabular" type="number" step="0.1" min="40" max="240" bind:value={grid.bpm} aria-label="BPM" />
        <button class="btn icon" onclick={() => (grid.bpm = Math.round((grid.bpm + 0.1) * 10) / 10)} aria-label="BPM plus">+</button>
        <button class="btn" onclick={tap} title="Im Takt tippen (Taste T)">Tippen <span class="kbd">T</span></button>
        {#if tapBpm}<span class="muted tabular">{bpmText(Math.round(tapBpm * 10) / 10)}</span>{/if}
        {#if grid.bpm !== entry.grid?.bpm}
          <button class="btn ghost" onclick={() => (grid.bpm = Math.round(grid.bpm * 2 * 10) / 10)}>×2</button>
          <button class="btn ghost" onclick={() => (grid.bpm = Math.round((grid.bpm / 2) * 10) / 10)}>÷2</button>
        {/if}
      </div>
    </div>
    <div class="controls">
      <div class="group">
        <button class="btn" onclick={firstBeatHere}>Erster Schlag hier</button>
        <button class="btn icon" onclick={() => nudge(-5)} aria-label="5 ms früher">←</button>
        <button class="btn icon" onclick={() => nudge(5)} aria-label="5 ms später">→</button>
        <button class="btn" onclick={() => (grid.downbeat = ((grid.downbeat + 1) % 4) as 0 | 1 | 2 | 3)}>Takt-Eins verschieben</button>
      </div>
      <div class="group">
        <span class="muted">Zählweise</span>
        <button class="chip" class:on={grid.countStyle === '8'} onclick={() => (grid.countStyle = '8')}>8er</button>
        <button class="chip" class:on={grid.countStyle === '6/8'} onclick={() => (grid.countStyle = '6/8')}>6/8</button>
      </div>
    </div>
  {/if}
  {#snippet footer()}
    <button class="btn" onclick={() => (app.sheet = null)}>Abbrechen</button>
    <button class="btn primary" onclick={save}>Speichern</button>
  {/snippet}
</Sheet>

<style>
  .wave { width: 100%; height: 180px; border-radius: 10px; background: var(--bg); display: block; cursor: crosshair; }
  .view { width: 100%; margin: 8px 0 12px; accent-color: var(--text-secondary); }
  .controls { display: flex; justify-content: space-between; gap: 12px; padding: 8px 0; flex-wrap: wrap; }
  .group { display: flex; gap: 8px; align-items: center; }
  .bpm { width: 76px; text-align: center; }
  .play { width: 36px; height: 36px; border-radius: 50%; padding: 0; background: var(--text); color: var(--bg); }
  .check { display: flex; gap: 6px; align-items: center; }
</style>

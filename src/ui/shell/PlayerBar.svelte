<script lang="ts">
  import { onMount } from 'svelte';
  import { app } from '../state.svelte';
  import { player } from '../../audio/player';
  import { mmss, bpmText } from '../common/format';

  let pos = $state(0);
  let dur = $state(0);
  let playing = $state(false);
  let dragging = false;

  onMount(() => {
    let raf = 0;
    const tick = () => {
      if (!dragging) pos = player.position();
      dur = player.duration;
      playing = player.playing;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  });

  function seekInput(e: Event) { dragging = true; pos = Number((e.target as HTMLInputElement).value); }
  function seekChange(e: Event) { dragging = false; player.seek(Number((e.target as HTMLInputElement).value)); }
</script>

<footer class="bar">
  <div class="transport">
    <button class="btn ghost icon" aria-label="Zurück" onclick={() => player.seek(Math.max(0, pos - 10))}>⏮</button>
    <button class="btn play" aria-label={playing ? 'Pause' : 'Abspielen'} onclick={() => player.toggle()} disabled={!dur}>
      {playing ? '❚❚' : '▶'}
    </button>
    <button class="btn ghost icon" aria-label="Vor" onclick={() => player.seek(pos + 10)}>⏭</button>
  </div>
  <div class="now">
    <div class="meta">
      <span class="title">{app.nowPlaying?.title ?? 'Nichts ausgewählt'}</span>
      <span class="muted sub">{app.nowPlaying?.subtitle ?? ''}</span>
    </div>
    <div class="scrub">
      <span class="tabular muted t">{mmss(pos)}</span>
      <input type="range" min="0" max={dur || 1} step="0.01" value={pos} oninput={seekInput} onchange={seekChange} aria-label="Position" />
      <span class="tabular muted t">{mmss(dur)}</span>
    </div>
  </div>
  <div class="right">
    {#if app.nowPlaying?.bpm}<span class="pill neutral tabular">{bpmText(app.nowPlaying.bpm)} BPM</span>{/if}
    {#if app.nowPlaying?.ref}
      <button class="btn ghost" title="Beat-Raster und BPM korrigieren" onclick={() => (app.sheet = { name: 'grid', ref: app.nowPlaying!.ref! })}>♩ Raster</button>
    {/if}
  </div>
</footer>

<style>
  .bar { height: 76px; flex: none; display: grid; grid-template-columns: 200px 1fr 240px; align-items: center; gap: 24px;
    padding: 0 20px; border-top: 1px solid var(--separator);
    background: color-mix(in srgb, var(--bg-sidebar) 85%, transparent); backdrop-filter: saturate(180%) blur(20px); }
  .transport { display: flex; align-items: center; gap: 8px; }
  .play { width: 40px; height: 40px; border-radius: 50%; background: var(--text); color: var(--bg); font-size: 14px; padding: 0; }
  .play:hover { background: var(--text); opacity: 0.9; }
  .now { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
  .meta { display: flex; gap: 10px; align-items: baseline; min-width: 0; justify-content: center; }
  .title { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .sub { font-size: 12px; white-space: nowrap; }
  .scrub { display: flex; align-items: center; gap: 10px; }
  .t { font-size: 11px; width: 36px; text-align: center; }
  input[type='range'] { flex: 1; accent-color: var(--text); height: 4px; }
  .right { display: flex; gap: 8px; justify-content: flex-end; align-items: center; }
</style>

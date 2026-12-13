<script lang="ts">
  import Sheet from '../common/Sheet.svelte';
  import { app } from '../state.svelte';
  import { cutSnippet, saveSnippet } from '../../core/snippets';
  import { SNIPPET_TYPES, type SnippetType } from '../../core/types';
  import { beatToSec, barStartBeat } from '../../core/grid';
  import { player } from '../../audio/player';
  import { mmss } from '../common/format';

  let { songId, fromBar: fb = 0, toBar: tb = 8 }: { songId: string; fromBar?: number; toBar?: number } = $props();
  const song = app.library.songs.find(s => s.id === songId)!;
  const grid = song.grid!;
  const totalBars = Math.max(1, Math.floor(((song.durationSec - beatToSec(grid, grid.downbeat)) * grid.bpm) / 240));
  let from = $state(fb + 1);
  let to = $state(Math.min(tb, totalBars));
  let name = $state(`${song.title} – Takt ${fb + 1}–${tb}`);
  let type = $state<SnippetType>('Marsch');
  let busy = $state(false);
  const bars = $derived(Math.max(0, to - from + 1));
  const startSec = $derived(beatToSec(grid, barStartBeat(grid, from - 1)));
  const endSec = $derived(beatToSec(grid, barStartBeat(grid, to)));
  let touched = false;
  $effect(() => { if (!touched) name = `${song.title} – Takt ${from}–${to}`; });

  async function listen() {
    const a = await app.loadAudio({ kind: 'song', id: songId });
    player.load(a);
    player.setLoop(startSec, endSec);
    void player.play(startSec);
  }

  async function save() {
    if (!app.dir || bars < 1) return;
    busy = true;
    try {
      const a = await app.loadAudio({ kind: 'song', id: songId });
      const s = cutSnippet(a, grid, from - 1, to);
      const lib = await saveSnippet(app.dir, app.library, { ...s, name, type, sourceSongId: songId });
      app.setLibrary(lib);
      await app.saveNow();
      player.clearLoop();
      app.toast(`Schnipsel „${name}“ gespeichert (${bars} Takte).`, 'ok');
      app.sheet = null;
    } catch (e) {
      app.toast((e as Error).message, 'error');
    } finally {
      busy = false;
    }
  }
</script>

<Sheet title="Als Schnipsel speichern" subtitle="{song.title} · {song.grid?.bpm} BPM" width={480} onclose={() => { player.clearLoop(); app.sheet = null; }}>
  <div class="form">
    <div class="pair">
      <label class="field"><span>Von Takt</span><input class="input" type="number" min="1" max={totalBars} bind:value={from} /></label>
      <label class="field"><span>Bis Takt</span><input class="input" type="number" min={from} max={totalBars} bind:value={to} /></label>
    </div>
    <p class="muted info tabular">{bars} Takte · {bars * 4 / 8} Achter · {mmss(startSec)}–{mmss(endSec)}</p>
    <button class="btn" onclick={listen}>▶ Probehören (Schleife)</button>
    <label class="field"><span>Name</span><input class="input" bind:value={name} oninput={() => (touched = true)} /></label>
    <div class="field"><span>Art</span>
      <div class="chips">{#each SNIPPET_TYPES as t}<button class="chip" class:on={type === t} onclick={() => (type = t)}>{t}</button>{/each}</div>
    </div>
  </div>
  {#snippet footer()}
    <button class="btn" onclick={() => { player.clearLoop(); app.sheet = null; }}>Abbrechen</button>
    <button class="btn primary" disabled={bars < 1 || busy || !name.trim()} onclick={save}>{#if busy}<span class="spinner"></span>{/if} Speichern</button>
  {/snippet}
</Sheet>

<style>
  .form { display: flex; flex-direction: column; gap: 14px; }
  .pair { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  .info { margin: 0; font-size: 13px; }
  .chips { display: flex; gap: 8px; flex-wrap: wrap; }
</style>

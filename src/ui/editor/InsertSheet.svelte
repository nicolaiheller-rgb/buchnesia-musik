<script lang="ts">
  import Sheet from '../common/Sheet.svelte';
  import { app } from '../state.svelte';
  import { SNIPPET_TYPES, type SnippetType, type SourceRef } from '../../core/types';
  import { beatToSec } from '../../core/grid';
  import { bpmText, mmss } from '../common/format';

  let { mode, targetBpm, onclose, oninsert, oneffect }: {
    mode: 'snippet' | 'song' | 'effect'; targetBpm: number; onclose: () => void;
    oninsert: (ref: SourceRef, startBeat: number, endBeat: number) => void;
    oneffect: (snippetId: string) => void;
  } = $props();

  let tab = $state(mode);
  let type = $state<SnippetType | ''>(mode === 'effect' ? 'Effekte' : 'Marsch');
  let fits = $state(true);
  let query = $state('');
  let songId = $state<string | null>(null);
  let fromBar = $state(1);
  let toBar = $state(16);

  const fitsTempo = (bpm?: number) => !!bpm && Math.abs(targetBpm / bpm - 1) <= 0.08;
  const snippets = $derived(app.library.snippets.filter(s =>
    (tab === 'effect' ? s.type === 'Effekte' : !type || s.type === type)
    && (tab === 'effect' || !fits || fitsTempo(s.grid?.bpm))
    && (!query || s.name.toLowerCase().includes(query.toLowerCase()))));
  const songs = $derived(app.library.songs.filter(s =>
    s.grid && (!fits || fitsTempo(s.grid.bpm))
    && (!query || `${s.title} ${s.artist}`.toLowerCase().includes(query.toLowerCase()))));
  const song = $derived(songId ? app.library.songs.find(s => s.id === songId) : null);
  const songBars = $derived(song?.grid ? Math.max(1, Math.floor(((song.durationSec - beatToSec(song.grid, song.grid.downbeat)) * song.grid.bpm) / 240)) : 0);

  function pickSong(id: string) {
    songId = id;
    const s = app.library.songs.find(x => x.id === id)!;
    fromBar = 1;
    toBar = Math.max(1, Math.floor(((s.durationSec - beatToSec(s.grid!, s.grid!.downbeat)) * s.grid!.bpm) / 240));
  }

  function insertSnippet(id: string) {
    const s = app.library.snippets.find(x => x.id === id)!;
    if (!s.grid) { app.toast('Dieser Schnipsel ist noch nicht analysiert.', 'warn'); return; }
    if (tab === 'effect') { oneffect(id); return; }
    const bars = Math.max(1, s.lengthBars);
    oninsert({ kind: 'snippet', id }, s.grid.downbeat, s.grid.downbeat + bars * 4);
  }

  function insertSong() {
    if (!song?.grid || toBar < fromBar) return;
    const g = song.grid;
    oninsert({ kind: 'song', id: song.id }, g.downbeat + (fromBar - 1) * 4, g.downbeat + toBar * 4);
  }
</script>

<Sheet title="Einfügen" subtitle="Wird an der Abspielposition auf den nächsten Takt gesetzt." width={720} {onclose}>
  <div class="tabs">
    <button class="chip" class:on={tab === 'snippet'} onclick={() => (tab = 'snippet')}>✂ Schnipsel</button>
    <button class="chip" class:on={tab === 'song'} onclick={() => (tab = 'song')}>♪ Song-Teil</button>
    <button class="chip" class:on={tab === 'effect'} onclick={() => (tab = 'effect')}>◆ Effekt</button>
    <div class="grow"></div>
    <input class="search" type="search" placeholder="Suchen" bind:value={query} />
  </div>
  {#if tab !== 'effect'}
    <div class="tabs">
      {#if tab === 'snippet'}
        <button class="chip" class:on={type === ''} onclick={() => (type = '')}>Alle</button>
        {#each SNIPPET_TYPES.filter(t => t !== 'Effekte') as t}<button class="chip" class:on={type === t} onclick={() => (type = t)}>{t}</button>{/each}
      {/if}
      <label class="check"><input type="checkbox" bind:checked={fits} /> passt zum Tempo ({bpmText(Math.round(targetBpm * 0.92))}–{bpmText(Math.round(targetBpm * 1.08))} BPM)</label>
    </div>
  {/if}

  {#if tab === 'song'}
    <div class="split">
      <div class="list scroll">
        {#each songs as s (s.id)}
          <button class="item" class:on={songId === s.id} onclick={() => pickSong(s.id)}>
            <span class="ell">{s.title}</span><span class="muted tabular">{bpmText(s.grid?.bpm)}</span>
          </button>
        {:else}<p class="muted">Keine passenden Songs.</p>{/each}
      </div>
      <div class="detail">
        {#if song}
          <b>{song.title}</b>
          <span class="muted">{song.artist} · {bpmText(song.grid?.bpm)} BPM · {songBars} Takte</span>
          <div class="pair">
            <label class="field"><span>Von Takt</span><input class="input" type="number" min="1" max={songBars} bind:value={fromBar} /></label>
            <label class="field"><span>Bis Takt</span><input class="input" type="number" min={fromBar} max={songBars} bind:value={toBar} /></label>
          </div>
          <span class="muted tabular">{Math.max(0, toBar - fromBar + 1)} Takte · {mmss(((toBar - fromBar + 1) * 240) / targetBpm)} im Ziel-Tempo</span>
          <div class="row">
            <button class="btn" onclick={() => app.preview({ kind: 'song', id: song!.id })}>▶ Anhören</button>
            <button class="btn primary" onclick={insertSong} disabled={toBar < fromBar}>Einfügen</button>
          </div>
        {:else}
          <p class="muted">Song links auswählen.</p>
        {/if}
      </div>
    </div>
  {:else}
    <div class="tiles scroll">
      {#each snippets as s (s.id)}
        <div class="tile">
          <button class="play" aria-label="Vorhören" onclick={() => app.preview({ kind: 'snippet', id: s.id })}>▶</button>
          <div class="info"><span class="ell name">{s.name}</span>
            <span class="muted small">{s.type} · {s.lengthBars ? `${s.lengthBars} Takte` : mmss(s.durationSec)} · {bpmText(s.grid?.bpm)} BPM</span></div>
          <button class="btn primary" onclick={() => insertSnippet(s.id)}>Einfügen</button>
        </div>
      {:else}
        <p class="muted pad">Keine passenden Schnipsel. {fits && tab !== 'effect' ? 'Schalte „passt zum Tempo“ aus, um alle zu sehen.' : ''}</p>
      {/each}
    </div>
  {/if}
</Sheet>

<style>
  .tabs { display: flex; gap: 8px; align-items: center; margin-bottom: 12px; flex-wrap: wrap; }
  .grow { flex: 1; }
  .check { display: flex; gap: 6px; align-items: center; font-size: 13px; color: var(--text-secondary); margin-left: auto; }
  .split { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; height: 360px; }
  .list { display: flex; flex-direction: column; gap: 2px; }
  .item { display: flex; justify-content: space-between; gap: 8px; text-align: left; border: 0; background: none; padding: 8px 10px; border-radius: 6px; cursor: pointer; }
  .item:hover { background: var(--bg-hover); }
  .item.on { background: var(--accent-soft); color: var(--accent); }
  .detail { display: flex; flex-direction: column; gap: 12px; padding: 12px; border-radius: 12px; background: var(--bg-hover); }
  .pair { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  .row { display: flex; gap: 8px; }
  .tiles { display: flex; flex-direction: column; gap: 6px; max-height: 380px; }
  .tile { display: flex; align-items: center; gap: 12px; padding: 8px; border-radius: 10px; background: var(--bg-hover); }
  .play { width: 34px; height: 34px; border-radius: 8px; border: 0; color: white; cursor: pointer; background: linear-gradient(145deg, var(--accent), #8a1520); flex: none; }
  .info { flex: 1; display: flex; flex-direction: column; min-width: 0; }
  .name { font-weight: 600; }
  .small { font-size: 12px; }
  .ell { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .pad { padding: 20px; }
</style>

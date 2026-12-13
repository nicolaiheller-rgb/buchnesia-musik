<script lang="ts">
  import { app, type SortKey } from '../state.svelte';
  import { CATEGORIES, type Category, type Song } from '../../core/types';
  import { sessionLabel } from '../../core/session';
  import { moveToTrash } from '../../storage/library-store';
  import { usedSources } from '../../core/choreo-ops';
  import { mmss, bpmText } from '../common/format';
  import DropZone from '../common/DropZone.svelte';
  import { intake, ACCEPT } from './intake';

  let fileInput: HTMLInputElement;
  let menuFor = $state<string | null>(null);
  const f = app.filters;

  function toggleCat(c: Category) {
    f.categories = f.categories.includes(c) ? f.categories.filter(x => x !== c) : [...f.categories, c];
  }
  function sortBy(k: SortKey) {
    if (f.sort === k) f.desc = !f.desc; else { f.sort = k; f.desc = false; }
  }
  const arrow = (k: SortKey) => (f.sort === k ? (f.desc ? ' ↓' : ' ↑') : '');
  const play = (s: Song) => { app.selectedSongId = s.id; void app.preview({ kind: 'song', id: s.id }); };

  function onKey(e: KeyboardEvent) {
    if ((e.target as HTMLElement).closest('input, select, textarea, [role=dialog]')) return;
    const list = app.filteredSongs;
    const i = list.findIndex(s => s.id === app.selectedSongId);
    if (e.key === ' ' && i >= 0) { e.preventDefault(); play(list[i]); }
    if (e.key === 'ArrowDown') { e.preventDefault(); app.selectedSongId = list[Math.min(list.length - 1, i + 1)]?.id ?? null; }
    if (e.key === 'ArrowUp') { e.preventDefault(); app.selectedSongId = list[Math.max(0, i - 1)]?.id ?? null; }
  }

  async function trash(s: Song) {
    menuFor = null;
    if (!app.dir) return;
    const used = app.choreos.some(e => 'choreo' in e && [e.choreo, ...e.choreo.versions.map(v => v.body)]
      .some(b => usedSources(b).some(r => r.kind === 'song' && r.id === s.id)));
    if (used && !confirm(`„${s.title}“ wird in einer Choreo verwendet. Trotzdem in den Papierkorb legen?`)) return;
    if (await app.dir.exists(s.file)) await moveToTrash(app.dir, s.file);
    app.setLibrary({ ...app.library, songs: app.library.songs.filter(x => x.id !== s.id) });
    app.toast(`„${s.title}“ liegt jetzt im Papierkorb-Ordner.`, 'ok');
  }
</script>

<svelte:window onkeydown={onKey} onclick={() => (menuFor = null)} />

<DropZone label="Loslassen, um Songs hinzuzufügen" ondrop={files => intake(files, 'song')}>
  <header class="head">
    <div>
      <h1>Songs</h1>
      <p class="muted">{app.filteredSongs.length} von {app.library.songs.length}</p>
    </div>
    <div class="actions">
      <input class="search" type="search" placeholder="Suchen" bind:value={f.query} aria-label="Songs suchen" />
      <button class="btn" onclick={() => (app.sheet = { name: 'itunes' })}>Aus iTunes holen…</button>
      <button class="btn primary" onclick={() => fileInput.click()}>Hinzufügen…</button>
      <input bind:this={fileInput} id="song-file-input" type="file" multiple accept={ACCEPT} hidden
        onchange={e => { const t = e.currentTarget; if (t.files) void intake(t.files, 'song'); t.value = ''; }} />
    </div>
  </header>

  <div class="filters">
    <button class="chip" class:on={f.categories.length === 0} onclick={() => (f.categories = [])}>Alle</button>
    {#each CATEGORIES as c}
      <button class="chip" class:on={f.categories.includes(c)} onclick={() => toggleCat(c)}><span class="dot {c}"></span>{c}</button>
    {/each}
    <div class="sep"></div>
    <label class="bpm">
      <span class="muted">BPM</span>
      <input type="number" class="input num" min="40" max="240" bind:value={f.bpm[0]} aria-label="BPM von" />
      <span class="muted">–</span>
      <input type="number" class="input num" min="40" max="240" bind:value={f.bpm[1]} aria-label="BPM bis" />
    </label>
    <label class="bpm">
      <span class="muted">Session</span>
      <select class="input" bind:value={f.session} aria-label="Session">
        <option value="alle">Alle</option>
        {#each app.sessionsInLibrary as s}<option value={s}>{sessionLabel(s)}</option>{/each}
      </select>
    </label>
  </div>

  {#if app.library.songs.length === 0}
    <div class="empty">
      <div class="big">♫</div>
      <h2>Noch keine Songs</h2>
      <p>Ziehe MP3s hierher oder hol sie aus iTunes.</p>
      <div class="row">
        <button class="btn" onclick={() => (app.sheet = { name: 'itunes' })}>Aus iTunes holen…</button>
        <button class="btn primary" onclick={() => fileInput.click()}>Hinzufügen…</button>
      </div>
    </div>
  {:else}
    <div class="table scroll" role="grid" aria-label="Songs">
      <div class="tr th" role="row">
        <button onclick={() => sortBy('title')}>Titel{arrow('title')}</button>
        <button onclick={() => sortBy('artist')}>Interpret{arrow('artist')}</button>
        <button class="r" onclick={() => sortBy('bpm')}>BPM{arrow('bpm')}</button>
        <span>Kategorie</span>
        <span>Session</span>
        <button class="r" onclick={() => sortBy('duration')}>Dauer{arrow('duration')}</button>
        <span></span>
      </div>
      {#each app.filteredSongs as s (s.id)}
        {@const missing = app.missing.includes(s.file)}
        <div class="tr" role="row" tabindex="-1" class:sel={app.selectedSongId === s.id} class:missing
          class:playing={app.nowPlaying?.ref?.id === s.id}
          onclick={() => (app.selectedSongId = s.id)} ondblclick={() => !missing && play(s)}>
          <span class="title">
            <button class="mini" aria-label="Vorhören" onclick={e => { e.stopPropagation(); if (!missing) play(s); }}>▶</button>
            <span class="ell">{s.title}</span>
          </span>
          <span class="muted ell">{s.artist}</span>
          <span class="r tabular" data-col="bpm">
            {#if missing}<span class="pill bad">Datei fehlt</span>
            {:else if s.analysis === 'pending'}<span class="spinner"></span>
            {:else}
              {#if s.needsCheck}<button class="pill warn" onclick={e => { e.stopPropagation(); app.sheet = { name: 'grid', ref: { kind: 'song', id: s.id } }; }}>BPM prüfen</button>
              {:else if s.tempoVaries}<button class="pill" onclick={e => { e.stopPropagation(); app.sheet = { name: 'grid', ref: { kind: 'song', id: s.id } }; }} title="Das Tempo ändert sich im Song – jeder Abschnitt wird einzeln angepasst.">Tempo schwankt</button>{/if}
              {bpmText(s.grid?.bpm)}
            {/if}
          </span>
          <span class="cats">{#each s.categories as c}<span class="dot {c}" title={c}></span>{/each}</span>
          <span class="muted tabular">{s.session ? sessionLabel(s.session) : ''}</span>
          <span class="r muted tabular">{mmss(s.durationSec)}</span>
          <span class="menu-cell">
            <button class="mini" aria-label="Mehr" onclick={e => { e.stopPropagation(); menuFor = menuFor === s.id ? null : s.id; }}>•••</button>
            {#if menuFor === s.id}
              <div class="menu card" role="menu">
                <button role="menuitem" onclick={() => { menuFor = null; app.sheet = { name: 'editSong', id: s.id }; }}>Bearbeiten…</button>
                <button role="menuitem" onclick={() => { menuFor = null; app.sheet = { name: 'grid', ref: { kind: 'song', id: s.id } }; }}>Beat-Raster / BPM…</button>
                <button role="menuitem" disabled={!s.grid} onclick={() => { menuFor = null; app.sheet = { name: 'cutSnippet', songId: s.id }; }}>Als Schnipsel speichern…</button>
                <hr />
                <button role="menuitem" class="danger" onclick={() => trash(s)}>In den Papierkorb</button>
              </div>
            {/if}
          </span>
        </div>
      {/each}
    </div>
  {/if}
</DropZone>

<style>
  .head { display: flex; justify-content: space-between; align-items: flex-end; padding: 28px 32px 12px; gap: 16px; }
  .head p { margin: 4px 0 0; }
  .actions { display: flex; gap: 8px; align-items: center; }
  .filters { display: flex; gap: 8px; align-items: center; padding: 4px 32px 16px; flex-wrap: wrap; }
  .sep { width: 1px; height: 20px; background: var(--separator); margin: 0 6px; }
  .bpm { display: flex; align-items: center; gap: 6px; font-size: 13px; }
  .num { width: 64px; height: 28px; }
  select.input { height: 28px; }
  .row { display: flex; gap: 8px; }
  .table { flex: 1; padding: 0 20px 24px; }
  .tr { display: grid; grid-template-columns: minmax(200px, 2.2fr) minmax(120px, 1.4fr) 140px 90px 80px 64px 40px;
    align-items: center; gap: 12px; height: 44px; padding: 0 12px; border-radius: 8px; cursor: default; }
  .tr:not(.th):nth-child(even) { background: color-mix(in srgb, var(--bg-hover) 35%, transparent); }
  .tr:not(.th):hover { background: var(--bg-hover); }
  .tr.sel { background: var(--accent-soft) !important; }
  .tr.playing .title { color: var(--accent); }
  .tr.missing { opacity: 0.5; }
  .th { height: 32px; position: sticky; top: 0; background: var(--bg); z-index: 2; border-bottom: 1px solid var(--separator); border-radius: 0; }
  .th button, .th span { background: none; border: 0; padding: 0; font-size: 12px; font-weight: 600; color: var(--text-secondary); text-align: left; cursor: pointer; }
  .r { text-align: right !important; justify-content: flex-end; display: flex; gap: 8px; align-items: center; }
  .title { display: flex; align-items: center; gap: 10px; font-weight: 550; min-width: 0; }
  .ell { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .cats { display: flex; gap: 4px; }
  .mini { width: 24px; height: 24px; border-radius: 50%; border: 0; background: transparent; cursor: pointer; color: var(--text-secondary); font-size: 10px; flex: none; }
  .tr:hover .mini, .tr.sel .mini { background: var(--bg-hover); color: var(--text); }
  button.pill { border: 0; cursor: pointer; }
  .menu-cell { position: relative; }
  .menu { position: absolute; right: 0; top: 30px; z-index: 10; min-width: 220px; padding: 6px; display: flex; flex-direction: column; box-shadow: var(--shadow); animation: pop 120ms var(--ease); }
  .menu button { text-align: left; background: none; border: 0; padding: 8px 10px; border-radius: 6px; cursor: pointer; }
  .menu button:hover:not(:disabled) { background: var(--accent); color: white; }
  .menu button:disabled { opacity: 0.4; }
  .menu hr { border: 0; border-top: 1px solid var(--separator); margin: 4px 0; width: 100%; }
  .danger { color: var(--bad); }
</style>

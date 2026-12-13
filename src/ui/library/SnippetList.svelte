<script lang="ts">
  import { app } from '../state.svelte';
  import type { Snippet, SnippetType } from '../../core/types';
  import { moveToTrash } from '../../storage/library-store';
  import { mmss, bpmText } from '../common/format';
  import DropZone from '../common/DropZone.svelte';
  import { intake, ACCEPT } from './intake';

  let { type }: { type?: SnippetType } = $props();
  let query = $state('');
  let fileInput: HTMLInputElement;
  const list = $derived(app.library.snippets
    .filter(s => (!type || s.type === type) && (!query || s.name.toLowerCase().includes(query.toLowerCase())))
    .sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name, 'de')));

  async function trash(s: Snippet) {
    if (!app.dir) return;
    if (await app.dir.exists(s.file)) await moveToTrash(app.dir, s.file);
    app.setLibrary({ ...app.library, snippets: app.library.snippets.filter(x => x.id !== s.id) });
  }
</script>

<DropZone label="Loslassen, um Schnipsel hinzuzufügen" ondrop={files => intake(files, 'snippet', type)}>
  <header class="head">
    <div>
      <h1>{type ?? 'Schnipsel'}</h1>
      <p class="muted">Vorgeschnittene Teile zum Einfügen: Märsche, Intros, Effekte …</p>
    </div>
    <div class="actions">
      <input class="search" type="search" placeholder="Suchen" bind:value={query} />
      <button class="btn primary" onclick={() => fileInput.click()}>Hinzufügen…</button>
      <input bind:this={fileInput} id="snippet-file-input" type="file" multiple accept={ACCEPT} hidden
        onchange={e => { const t = e.currentTarget; if (t.files) void intake(t.files, 'snippet', type); t.value = ''; }} />
    </div>
  </header>
  {#if list.length === 0}
    <div class="empty">
      <div class="big">✂</div>
      <h2>Noch keine Schnipsel{type ? ` (${type})` : ''}</h2>
      <p>Schneide Teile aus Songs („Als Schnipsel speichern“) oder ziehe Dateien hierher, z. B. einen Tusch.</p>
    </div>
  {:else}
    <div class="grid scroll">
      {#each list as s (s.id)}
        {@const missing = app.missing.includes(s.file)}
        <div class="tile card" class:missing>
          <button class="play" aria-label="Vorhören" disabled={missing} onclick={() => app.preview({ kind: 'snippet', id: s.id })}>▶</button>
          <div class="info">
            <span class="name">{s.name}</span>
            <span class="muted small">{s.type} · {s.lengthBars ? `${s.lengthBars} Takte` : mmss(s.durationSec)} · {bpmText(s.grid?.bpm)} BPM</span>
          </div>
          <div class="side">
            {#if missing}<span class="pill bad">Datei fehlt</span>
            {:else if s.analysis === 'pending'}<span class="spinner"></span>
            {:else if s.needsCheck}<button class="pill warn" onclick={() => (app.sheet = { name: 'grid', ref: { kind: 'snippet', id: s.id } })}>BPM prüfen</button>{/if}
            <button class="btn ghost icon" title="Beat-Raster" onclick={() => (app.sheet = { name: 'grid', ref: { kind: 'snippet', id: s.id } })}>♩</button>
            <button class="btn ghost icon danger" title="In den Papierkorb" onclick={() => trash(s)}>🗑</button>
          </div>
        </div>
      {/each}
    </div>
  {/if}
</DropZone>

<style>
  .head { display: flex; justify-content: space-between; align-items: flex-end; padding: 28px 32px 16px; gap: 16px; }
  .head p { margin: 4px 0 0; }
  .actions { display: flex; gap: 8px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 12px; padding: 0 32px 32px; align-content: start; }
  .tile { display: flex; align-items: center; gap: 12px; padding: 12px; transition: transform 150ms var(--ease); }
  .tile:hover { transform: translateY(-1px); }
  .tile.missing { opacity: 0.5; }
  .play { width: 40px; height: 40px; border-radius: 10px; border: 0; cursor: pointer; color: white; flex: none;
    background: linear-gradient(145deg, var(--accent), #8a1520); }
  .info { display: flex; flex-direction: column; min-width: 0; flex: 1; }
  .name { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .small { font-size: 12px; }
  .side { display: flex; align-items: center; gap: 4px; }
  button.pill { border: 0; cursor: pointer; }
</style>

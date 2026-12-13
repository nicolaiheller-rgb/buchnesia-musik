<script lang="ts">
  import { app, type Route } from '../state.svelte';
  import { CATEGORIES, SNIPPET_TYPES } from '../../core/types';
  import { renewalStatus } from '../../core/session';

  const renewCount = $derived(
    app.choreos.filter(e => 'choreo' in e && renewalStatus(e.choreo.startSession, app.currentSession, app.library.settings.renewalCycle) === 'erneuern').length,
  );
  const countFor = (c: string) => app.choreos.filter(e => 'choreo' in e && e.choreo.category === c).length;
  const is = (r: Route) => JSON.stringify(r) === JSON.stringify(app.route);
  const go = (r: Route) => (app.route = r);
</script>

<nav class="sidebar">
  <div class="brand"><span class="mark">♫</span> Buchnesia</div>

  <h3>Bibliothek</h3>
  <button class="item" class:on={is({ name: 'songs' })} onclick={() => go({ name: 'songs' })}>
    <span class="ic">♪</span> Songs <span class="count">{app.library.songs.length}</span>
  </button>
  <button class="item" class:on={is({ name: 'snippets' })} onclick={() => go({ name: 'snippets' })}>
    <span class="ic">✂</span> Schnipsel <span class="count">{app.library.snippets.length}</span>
  </button>
  {#if app.route.name === 'snippets'}
    {#each SNIPPET_TYPES as t}
      <button class="item sub" class:on={is({ name: 'snippets', type: t })} onclick={() => go({ name: 'snippets', type: t })}>{t}</button>
    {/each}
  {/if}

  <h3>Choreos</h3>
  {#each CATEGORIES as c}
    <button class="item" class:on={is({ name: 'choreos', category: c })} onclick={() => go({ name: 'choreos', category: c })}>
      <span class="dot {c}"></span> {c === 'Tanzmariechen' ? 'Tanzmariechen' : c} <span class="count">{countFor(c)}</span>
    </button>
  {/each}

  <div class="spacer"></div>

  {#if app.analysis.total > 0}
    <div class="status"><span class="spinner"></span> Analysiere {app.analysis.done + 1}/{app.analysis.total}…</div>
  {/if}
  {#if renewCount > 0}
    <div class="status warn">⚠ {renewCount} {renewCount === 1 ? 'Choreo' : 'Choreos'} erneuern</div>
  {/if}
  {#if app.readOnly}
    <div class="status warn">Nur lesen (neuere Version)</div>
  {/if}
  <button class="item" class:on={is({ name: 'settings' })} onclick={() => go({ name: 'settings' })}>
    <span class="ic">⚙</span> Einstellungen
  </button>
  <div class="folder muted" title="Musikordner">📁 {app.folderName}</div>
</nav>

<style>
  .sidebar { width: 232px; flex: none; background: var(--bg-sidebar); border-right: 1px solid var(--separator);
    display: flex; flex-direction: column; gap: 2px; padding: 16px 10px; overflow-y: auto; }
  .brand { font-weight: 750; font-size: 17px; padding: 4px 10px 16px; display: flex; align-items: center; gap: 10px; letter-spacing: -0.01em; }
  .mark { width: 28px; height: 28px; border-radius: 8px; display: grid; place-items: center; color: white; font-size: 15px;
    background: linear-gradient(145deg, var(--accent), #8a1520); }
  h3 { padding: 14px 10px 6px; font-size: 11px; }
  .item { display: flex; align-items: center; gap: 10px; height: 32px; padding: 0 10px; border: 0; border-radius: 8px;
    background: transparent; cursor: pointer; text-align: left; font-weight: 500; transition: background 120ms; }
  .item:hover { background: var(--bg-hover); }
  .item.on { background: var(--accent-soft); color: var(--accent); }
  .item.sub { padding-left: 38px; height: 28px; font-size: 13px; color: var(--text-secondary); }
  .item.sub.on { color: var(--accent); }
  .ic { width: 16px; text-align: center; opacity: 0.8; }
  .count { margin-left: auto; font-size: 12px; color: var(--text-tertiary); font-variant-numeric: tabular-nums; }
  .spacer { flex: 1; }
  .status { font-size: 12px; padding: 6px 10px; display: flex; gap: 8px; align-items: center; color: var(--text-secondary); }
  .status.warn { color: var(--warn); }
  .folder { font-size: 12px; padding: 8px 10px 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
</style>

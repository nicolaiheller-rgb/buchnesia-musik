<script lang="ts">
  import { app } from '../state.svelte';
  import type { Choreo } from '../../core/types';
  import { sessionLabel } from '../../core/session';
  import { layout } from '../../core/layout';
  import { restoreVersion, usedSources } from '../../core/choreo-ops';
  import { evaluateLength } from '../../core/limits';
  import { choreoLimit } from '../../export/export';
  import { deleteChoreo } from '../../storage/choreo-store';
  import { player } from '../../audio/player';
  import { mmss, bpmText } from '../common/format';
  import RenewalBadge from './RenewalBadge.svelte';
  import ExportSheet from './ExportSheet.svelte';
  import CompareView from './CompareView.svelte';
  import { openChoreo, persistChoreo, renderBody } from './service';

  let { path }: { path: string } = $props();
  let ch = $state<Choreo | null>(null);
  let exporting = $state(false);
  let comparing = $state(false);
  let rendering = $state(false);

  $effect(() => { void openChoreo(path).then(c => (ch = c)).catch(e => app.toast((e as Error).message, 'error')); });

  const L = $derived(ch ? layout(ch, r => app.srcInfo(r)) : null);
  const limit = $derived(ch ? choreoLimit(ch, app.library) : null);
  const status = $derived(L && limit ? evaluateLength(L.totalSec, limit) : 'none');

  async function playAll() {
    if (!ch) return;
    rendering = true;
    try {
      const r = await renderBody(ch);
      player.clearLoop();
      player.setClicks(null);
      player.load(r.audio);
      app.nowPlaying = { title: ch.name, subtitle: `${ch.category} · ${sessionLabel(ch.startSession)}`, bpm: ch.targetBpm };
      void player.play(0);
    } finally {
      rendering = false;
    }
  }

  async function restore(n: number) {
    if (!ch || !confirm(`Version ${n} wiederherstellen? Der aktuelle Stand bleibt als Version erhalten, wenn du ihn vorher sicherst.`)) return;
    ch = restoreVersion(ch, n);
    await persistChoreo($state.snapshot(ch) as Choreo);
    app.toast(`Version ${n} wiederhergestellt.`, 'ok');
  }

  async function remove() {
    if (!ch || !confirm(`„${ch.name}“ in den Papierkorb-Ordner verschieben?`)) return;
    await deleteChoreo(app.dir!, path);
    await app.refreshChoreos();
    app.route = { name: 'choreos', category: ch.category };
  }

  const sectionColor = (i: number) => ['#e0303a', '#0a84ff', '#30d158', '#ff9f0a', '#bf5af2', '#64d2ff'][i % 6];
</script>

{#if ch && L}
  <div class="page scroll">
    <section class="hero {ch.category}">
      <div class="inner">
        <button class="back" onclick={() => (app.route = { name: 'choreos', category: ch!.category })}>‹ {ch.category}</button>
        <h1>{ch.name}</h1>
        <div class="meta">
          <RenewalBadge start={ch.startSession} long />
          <span>{ch.category}{ch.dancers ? ` · ${ch.dancers}` : ''}</span>
          <span class="tabular">{mmss(L.totalSec)}{#if limit?.maxSec || limit?.minSec} / Ziel {limit.minSec ? mmss(limit.minSec) : '…'}–{limit.maxSec ? mmss(limit.maxSec) : '…'}{/if}</span>
          {#if status === 'over' || status === 'under'}<span class="pill bad">{status === 'over' ? 'zu lang' : 'zu kurz'}</span>{/if}
          <span class="tabular">{bpmText(ch.targetBpm)} BPM</span>
        </div>
        <div class="buttons">
          <button class="btn large light" onclick={playAll} disabled={!usedSources(ch).length || rendering}>
            {#if rendering}<span class="spinner"></span>{:else}▶{/if} Abspielen
          </button>
          <button class="btn large glass" onclick={() => (app.route = { name: 'editor', path })}>✎ Bearbeiten</button>
          <button class="btn large glass" onclick={() => (exporting = true)} disabled={!usedSources(ch).length}>⤓ Exportieren</button>
        </div>
      </div>
    </section>

    <section class="block">
      <h3>Ablauf</h3>
      {#if ch.markers.length}
        <div class="flow">
          {#each ch.markers as m, i}
            {#if i > 0}<span class="arrow">›</span>{/if}
            <span class="step" style:--c={m.color || sectionColor(i)}>{m.name}</span>
          {/each}
        </div>
      {:else}
        <p class="muted">Noch keine Teile markiert. Im Editor kannst du Abschnitte wie „Einmarsch“ oder „Finale“ setzen.</p>
      {/if}
    </section>

    <section class="block">
      <div class="vhead"><h3>Versionen</h3>
        {#if ch.versions.length}<button class="btn" onclick={() => (comparing = true)}>Versionen vergleichen</button>{/if}</div>
      {#if ch.versions.length}
        <div class="versions">
          {#each [...ch.versions].reverse() as v}
            <div class="ver"><b>v{v.n}</b> <span class="muted">{v.label}</span> <span class="muted small">{new Date(v.savedAt).toLocaleString('de-DE')}</span>
              <button class="btn ghost" onclick={() => restore(v.n)}>Wiederherstellen</button></div>
          {/each}
        </div>
      {:else}
        <p class="muted">Im Editor „Als Version speichern“ sichert einen Stand, zu dem du zurückkehren kannst.</p>
      {/if}
    </section>

    <section class="block">
      <h3>Verwendete Musik</h3>
      <div class="songs">
        {#each usedSources(ch) as r}
          {@const e = app.entry(r)}
          <div class="src">{e ? ('title' in e ? e.title : `✂ ${e.name}`) : 'Unbekannte Quelle'}
            {#if app.isMissing(r)}<span class="pill bad">Datei fehlt</span>{/if}</div>
        {/each}
      </div>
    </section>

    <section class="block">
      <button class="btn ghost danger" onclick={remove}>Choreo löschen …</button>
    </section>
  </div>
  {#if exporting}<ExportSheet choreo={ch} onclose={() => (exporting = false)} />{/if}
  {#if comparing}<CompareView {ch} onclose={() => (comparing = false)} />{/if}
{:else}
  <div class="empty"><span class="spinner"></span></div>
{/if}

<style>
  .page { height: 100%; }
  .hero { padding: 24px 40px 36px; color: white; position: relative; }
  .hero.Garde { background: linear-gradient(160deg, var(--cat-garde) 0%, #5e0d14 70%, var(--bg) 100%); }
  .hero.Schautanz { background: linear-gradient(160deg, var(--cat-schautanz) 0%, #3a1a5c 70%, var(--bg) 100%); }
  .hero.Tanzmariechen { background: linear-gradient(160deg, #e0a800 0%, #6b4500 70%, var(--bg) 100%); }
  .inner { display: flex; flex-direction: column; gap: 14px; max-width: 900px; }
  .back { align-self: flex-start; background: rgba(255,255,255,0.15); border: 0; color: white; padding: 6px 12px; border-radius: 14px; cursor: pointer; font-weight: 600; }
  .hero h1 { font-size: 44px; letter-spacing: -0.03em; margin-top: 24px; }
  .meta { display: flex; gap: 14px; align-items: center; flex-wrap: wrap; font-size: 14px; color: rgba(255,255,255,0.85); }
  .buttons { display: flex; gap: 10px; margin-top: 8px; }
  .light { background: white; color: #111; }
  .light:hover { background: #eee; }
  .glass { background: rgba(255,255,255,0.18); color: white; backdrop-filter: blur(10px); }
  .glass:hover { background: rgba(255,255,255,0.28); }
  .block { padding: 20px 40px; display: flex; flex-direction: column; gap: 12px; }
  .flow { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
  .step { padding: 6px 12px; border-radius: 8px; background: color-mix(in srgb, var(--c) 20%, transparent); color: var(--c); font-weight: 600; }
  .arrow { color: var(--text-tertiary); }
  .vhead { display: flex; align-items: center; gap: 12px; justify-content: space-between; max-width: 640px; }
  .versions { display: flex; flex-direction: column; gap: 4px; max-width: 640px; }
  .ver { display: flex; align-items: center; gap: 10px; padding: 6px 0; border-bottom: 1px solid var(--separator); }
  .ver button { margin-left: auto; }
  .small { font-size: 12px; }
  .songs { display: flex; flex-wrap: wrap; gap: 8px; }
  .src { padding: 8px 12px; border-radius: 8px; background: var(--bg-hover); display: flex; gap: 8px; align-items: center; }
  .danger { color: var(--bad); align-self: flex-start; }
</style>

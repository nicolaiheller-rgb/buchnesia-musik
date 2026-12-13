<script lang="ts">
  import { app } from '../state.svelte';
  import type { Category } from '../../core/types';
  import { sessionLabel } from '../../core/session';
  import { layout } from '../../core/layout';
  import { mmss } from '../common/format';
  import RenewalBadge from './RenewalBadge.svelte';

  let { category }: { category: Category } = $props();
  const list = $derived(app.choreos.filter(e => ('choreo' in e ? e.choreo.category === category : e.path.startsWith(`Choreos/${category}/`))));
  const len = (c: import('../../core/types').Choreo) => layout(c, r => app.srcInfo(r)).totalSec;
</script>

<header class="head">
  <div>
    <h1><span class="dot {category} big"></span>{category}</h1>
    <p class="muted">{list.length} {list.length === 1 ? 'Choreo' : 'Choreos'}</p>
  </div>
  <button class="btn primary" onclick={() => (app.sheet = { name: 'newChoreo', category })}>＋ Neue Choreo</button>
</header>

{#if list.length === 0}
  <div class="empty">
    <div class="big">💃</div>
    <h2>Noch keine {category}-Choreo</h2>
    <p>Lege eine Choreo an und baue die Musik aus Songs und Schnipseln zusammen.</p>
    <button class="btn primary" onclick={() => (app.sheet = { name: 'newChoreo', category })}>Neue Choreo</button>
  </div>
{:else}
  <div class="grid scroll">
    {#each list as e (e.path)}
      {#if 'choreo' in e}
        <button class="tile card {category}" onclick={() => (app.route = { name: 'choreo', path: e.path })}>
          <div class="art"><span class="initial">{e.choreo.name.slice(0, 1)}</span></div>
          <div class="body">
            <span class="name">{e.choreo.name}</span>
            <span class="muted small">{e.choreo.dancers ? `${e.choreo.dancers} · ` : ''}Session {sessionLabel(e.choreo.startSession)} · {mmss(len(e.choreo))}</span>
            <RenewalBadge start={e.choreo.startSession} />
          </div>
        </button>
      {:else}
        <div class="tile card broken"><div class="body"><span class="name">{e.path}</span><span class="pill bad">{e.error}</span></div></div>
      {/if}
    {/each}
  </div>
{/if}

<style>
  .head { display: flex; justify-content: space-between; align-items: flex-end; padding: 28px 32px 20px; }
  .head p { margin: 4px 0 0; }
  h1 { display: flex; align-items: center; gap: 12px; }
  .dot.big { width: 14px; height: 14px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 20px; padding: 0 32px 32px; align-content: start; }
  .tile { padding: 0; overflow: hidden; text-align: left; cursor: pointer; display: flex; flex-direction: column;
    transition: transform 200ms var(--ease), box-shadow 200ms var(--ease); }
  .tile:hover { transform: translateY(-3px) scale(1.01); box-shadow: var(--shadow); }
  .art { aspect-ratio: 16 / 10; display: grid; place-items: center; }
  .Garde .art { background: linear-gradient(145deg, var(--cat-garde), #5e0d14); }
  .Schautanz .art { background: linear-gradient(145deg, var(--cat-schautanz), #3a1a5c); }
  .Tanzmariechen .art { background: linear-gradient(145deg, #f0b400, #8a5a00); }
  .initial { font-size: 56px; font-weight: 800; color: rgba(255, 255, 255, 0.9); letter-spacing: -0.04em; }
  .body { padding: 12px 14px 14px; display: flex; flex-direction: column; gap: 6px; align-items: flex-start; }
  .name { font-weight: 650; font-size: 15px; }
  .small { font-size: 12px; }
</style>

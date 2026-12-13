<script lang="ts">
  import Sheet from '../common/Sheet.svelte';
  import { app } from '../state.svelte';
  import type { Audio, Choreo, ChoreoBody } from '../../core/types';
  import { bodyOf } from '../../core/choreo-ops';
  import { layout } from '../../core/layout';
  import { diffBodies } from '../../core/diff';
  import { tlBeatToSec, tlSecToBeat } from '../../core/timeline';
  import { player } from '../../audio/player';
  import { mmss } from '../common/format';
  import { renderBody } from './service';

  let { ch, onclose }: { ch: Choreo; onclose: () => void } = $props();
  const TAG = 'compare';
  type Key = number | 'now';

  let aKey = $state<Key>(ch.versions.length ? ch.versions[ch.versions.length - 1].n : 'now');
  let bKey = $state<Key>('now');
  let side = $state<'a' | 'b'>('a');
  let busy = $state(false);
  let playing = $state(false);
  let pos = $state(0);
  const audio: Record<string, Audio> = {};

  const snap = $derived($state.snapshot(ch) as Choreo);
  const bodyFor = (k: Key): ChoreoBody => (k === 'now' ? bodyOf(snap) : snap.versions.find(v => v.n === k)!.body);
  const labelFor = (k: Key) => (k === 'now' ? 'Aktueller Stand' : `v${k}${ch.versions.find(v => v.n === k)?.label ? ` – ${ch.versions.find(v => v.n === k)!.label}` : ''}`);
  const src = (r: Parameters<typeof app.srcInfo>[0]) => app.srcInfo(r);
  const A = $derived(bodyFor(aKey));
  const B = $derived(bodyFor(bKey));
  const LA = $derived(layout(A, src));
  const LB = $derived(layout(B, src));
  const D = $derived(diffBodies(A, B, src));
  const maxBeats = $derived(Math.max(LA.totalBeats, LB.totalBeats, 4));
  const delta = $derived(D.lengthDeltaSec ?? 0);
  const counts = $derived({
    added: Object.values(D.b).filter(x => x === 'added').length,
    removed: Object.values(D.a).filter(x => x === 'removed').length,
    changed: Object.values(D.b).filter(x => x === 'changed').length,
  });

  $effect(() => {
    let raf = 0;
    const tick = () => { playing = player.playing && player.tag === TAG; if (playing) pos = player.position(); raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); if (player.tag === TAG) player.pause(); };
  });

  async function audioFor(k: Key): Promise<Audio> {
    const id = String(k);
    if (!audio[id]) audio[id] = (await renderBody({ ...snap, ...structuredClone(bodyFor(k)) })).audio;
    return audio[id];
  }
  /** Plays side `s`; when switching while playing, continues at the same bar. */
  async function play(s: 'a' | 'b') {
    busy = true;
    try {
      const wasPlaying = player.playing && player.tag === TAG;
      const beat = wasPlaying ? tlSecToBeat(side === 'a' ? A : B, player.position()) : 0;
      side = s;
      const a = await audioFor(s === 'a' ? aKey : bKey);
      player.clearLoop();
      player.setClicks(null);
      player.load(a, TAG);
      app.nowPlaying = { title: ch.name, subtitle: `Vergleich · ${labelFor(s === 'a' ? aKey : bKey)}` };
      void player.play(Math.min(a.durationSec, tlBeatToSec(s === 'a' ? A : B, beat)));
    } catch (e) {
      app.toast((e as Error).message, 'error');
    } finally {
      busy = false;
    }
  }
  function stop() { if (player.tag === TAG) player.pause(); }
  const COLORS = { added: '#30d158', removed: '#ff453a', changed: '#ff9f0a', same: '#5a6478' } as const;
  const options = $derived<Key[]>([...ch.versions.map(v => v.n).reverse(), 'now']);
  const playBeat = $derived(playing ? tlSecToBeat(side === 'a' ? A : B, pos) : -1);
</script>

{#snippet lane(L: typeof LA, diff: Record<string, string>, label: string, which: 'a' | 'b')}
  <div class="side" class:live={playing && side === which}>
    <div class="sidehead"><b>{which.toUpperCase()}</b> <span>{label}</span> <span class="muted tabular">{mmss(L.totalSec)}</span></div>
    {#each L.tracks as t (t.id)}
      <div class="lane">
        {#each t.items as it (it.id)}
          <div class="it {diff[it.id]}" style:left="{(it.startBeat / maxBeats) * 100}%" style:width="{Math.max(0.4, ((it.endBeat - it.startBeat) / maxBeats) * 100)}%"
            style:--c={COLORS[(diff[it.id] ?? 'same') as keyof typeof COLORS]}></div>
        {/each}
      </div>
    {/each}
    {#if playing && side === which}<div class="ph" style:left="calc(12px + (100% - 24px) * {Math.min(1, playBeat / maxBeats)})"></div>{/if}
  </div>
{/snippet}

<Sheet title="Versionen vergleichen" subtitle={ch.name} width={920} onclose={() => { stop(); onclose(); }}>
  <div class="pick">
    <label>A <select class="input" bind:value={aKey} onchange={() => stop()}>{#each options as k}<option value={k}>{labelFor(k)}</option>{/each}</select></label>
    <label>B <select class="input" bind:value={bKey} onchange={() => stop()}>{#each options as k}<option value={k}>{labelFor(k)}</option>{/each}</select></label>
  </div>
  <div class="summary">
    <span class="tabular delta" class:longer={delta > 0.05} class:shorter={delta < -0.05}>
      {Math.abs(delta) < 0.05 ? 'gleich lang' : `B ist ${mmss(Math.abs(delta))} ${delta > 0 ? 'länger' : 'kürzer'}`}</span>
    <span class="legend"><i style:--c={COLORS.added}></i>{counts.added} neu</span>
    <span class="legend"><i style:--c={COLORS.removed}></i>{counts.removed} entfernt</span>
    <span class="legend"><i style:--c={COLORS.changed}></i>{counts.changed} geändert</span>
  </div>
  {@render lane(LA, D.a, labelFor(aKey), 'a')}
  {@render lane(LB, D.b, labelFor(bKey), 'b')}
  <div class="transport">
    <button class="btn" class:primary={playing && side === 'a'} disabled={busy} onclick={() => play('a')}>▶ A hören</button>
    <button class="btn" class:primary={playing && side === 'b'} disabled={busy} onclick={() => play('b')}>▶ B hören</button>
    {#if playing}<button class="btn ghost" onclick={stop}>❚❚ Stopp</button>{/if}
    {#if busy}<span class="spinner"></span>{/if}
    <span class="muted small">Während der Wiedergabe umschalten – es geht am selben Takt weiter.</span>
  </div>
</Sheet>

<style>
  .pick { display: flex; gap: 16px; margin-bottom: 12px; }
  .pick label { display: flex; gap: 8px; align-items: center; font-weight: 700; }
  .summary { display: flex; gap: 16px; align-items: center; margin-bottom: 14px; font-size: 13px; }
  .delta { font-weight: 700; }
  .delta.longer { color: var(--warn); } .delta.shorter { color: var(--accent); }
  .legend { display: flex; gap: 6px; align-items: center; color: var(--text-secondary); }
  .legend i { width: 10px; height: 10px; border-radius: 3px; background: var(--c); }
  .side { position: relative; padding: 10px 12px; border-radius: 12px; background: var(--bg-hover); margin-bottom: 10px; transition: box-shadow 150ms var(--ease); }
  .side.live { box-shadow: inset 0 0 0 2px var(--accent); }
  .sidehead { display: flex; gap: 10px; align-items: baseline; margin-bottom: 8px; font-size: 13px; }
  .lane { position: relative; height: 22px; margin-bottom: 4px; border-radius: 6px; background: var(--bg); }
  .it { position: absolute; top: 2px; bottom: 2px; border-radius: 4px; background: color-mix(in srgb, var(--c) 75%, transparent); box-shadow: inset 0 0 0 1px rgba(255,255,255,0.1); }
  .it.same { background: color-mix(in srgb, var(--c) 60%, transparent); }
  .ph { position: absolute; top: 34px; bottom: 8px; width: 2px; background: var(--text); pointer-events: none; }
  .transport { display: flex; gap: 8px; align-items: center; margin-top: 6px; flex-wrap: wrap; }
  .small { font-size: 12px; }
</style>

<script lang="ts">
  import Sheet from '../common/Sheet.svelte';
  import { app } from '../state.svelte';
  import { suggestFill, type FillSuggestion } from '../../core/fill';
  import { mmss } from '../common/format';
  import { player } from '../../audio/player';

  let { needSec, bpm, canBeforeLast, onclose, oninsert }: {
    needSec: number; bpm: number; canBeforeLast: boolean; onclose: () => void;
    oninsert: (s: FillSuggestion, where: 'playhead' | 'beforeLast') => void;
  } = $props();

  let where = $state<'playhead' | 'beforeLast'>('beforeLast');
  const list = $derived(suggestFill(needSec, bpm, app.library));
  const needBars = $derived(Math.ceil((needSec * bpm) / 240));
  const secOf = (s: FillSuggestion) => (s.bars * 4 * 60) / bpm;
  function close() { if (player.playing) player.pause(); onclose(); }
</script>

<Sheet title="Auffüllen…" subtitle="Es fehlen {mmss(needSec)} (≈ {needBars} Takte bei {Math.round(bpm)} BPM). Diese Teile passen ins Tempo:" width={600} onclose={close}>
  {#if !list.length}
    <p class="muted">Keine passenden Schnipsel oder Songs (±8 % Tempo) in der Bibliothek. Schneide z. B. einen Marsch als Schnipsel zu oder füge im Editor einen Song-Teil ein.</p>
  {:else}
    <div class="where">
      <span class="muted small">Einfügen</span>
      <button class="chip" class:on={where === 'beforeLast'} disabled={!canBeforeLast} onclick={() => (where = 'beforeLast')}>vor dem letzten Teil</button>
      <button class="chip" class:on={where === 'playhead' || !canBeforeLast} onclick={() => (where = 'playhead')}>an der Abspielposition</button>
    </div>
    <div class="list">
      {#each list as s, i (i)}
        {@const fits = secOf(s) >= needSec - 0.01}
        <div class="row">
          <button class="btn icon ghost" onclick={() => app.preview(s.source)} aria-label="Vorhören">▶</button>
          <div class="txt">
            <b>{s.source.kind === 'snippet' ? '✂ ' : '♪ '}{s.label}</b>
            <span class="muted small">{mmss(secOf(s))} · {Math.abs(s.tempoDiffPct) < 0.5 ? 'gleiches Tempo' : `${s.tempoDiffPct > 0 ? '+' : ''}${s.tempoDiffPct.toFixed(1)} % Tempo`}
              {#if fits}<span class="pill ok">reicht</span>{:else}<span class="pill">fehlen noch {mmss(needSec - secOf(s))}</span>{/if}</span>
          </div>
          <button class="btn primary" onclick={() => { close(); oninsert(s, canBeforeLast ? where : 'playhead'); }}>Einfügen</button>
        </div>
      {/each}
    </div>
  {/if}
</Sheet>

<style>
  .where { display: flex; gap: 6px; align-items: center; margin-bottom: 12px; }
  .small { font-size: 12px; }
  .list { display: flex; flex-direction: column; }
  .row { display: flex; gap: 12px; align-items: center; padding: 10px 0; border-bottom: 1px solid var(--separator); }
  .txt { flex: 1; display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .txt b { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
</style>

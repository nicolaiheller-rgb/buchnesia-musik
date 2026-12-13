<script lang="ts">
  import { app } from '../state.svelte';
  import type { Choreo } from '../../core/types';
  import type { Layout } from '../../core/layout';
  import { countAt } from '../../core/grid';
  import ClipWave from './ClipWave.svelte';
  import type { Selection } from './types';


  let { ch, L, ppb, playhead, range, sel, onseek, onrange, onselect, onzoom }: {
    ch: Choreo; L: Layout; ppb: number; playhead: number; range: [number, number] | null; sel: Selection;
    onseek: (beat: number) => void; onrange: (r: [number, number] | null) => void; onselect: (s: Selection) => void;
    onzoom: (factor: number, anchorBeat: number) => void;
  } = $props();

  let scroller = $state<HTMLDivElement>();
  const totalBeats = $derived(L.totalBeats);
  const widthBeats = $derived(Math.max(totalBeats + 32, 64));
  const bars = $derived(Math.ceil(widthBeats / 4));
  const COLORS = ['#e0303a', '#0a84ff', '#30d158', '#ff9f0a', '#bf5af2', '#64d2ff'];

  function beatAt(e: MouseEvent, snap: 'bar' | 'beat'): number {
    const r = scroller!.getBoundingClientRect();
    const x = e.clientX - r.left + scroller!.scrollLeft;
    const b = Math.max(0, x / ppb);
    return snap === 'bar' ? Math.round(b / 4) * 4 : Math.round(b);
  }

  let dragStart: number | null = null;
  let dragged = false;
  function rulerDown(e: MouseEvent) {
    dragStart = beatAt(e, e.altKey ? 'beat' : 'bar');
    dragged = false;
    window.addEventListener('mousemove', rulerMove);
    window.addEventListener('mouseup', rulerUp, { once: true });
  }
  function rulerMove(e: MouseEvent) {
    if (dragStart === null) return;
    const b = beatAt(e, e.altKey ? 'beat' : 'bar');
    if (b !== dragStart) { dragged = true; onrange([Math.min(dragStart, b), Math.max(dragStart, b)]); }
  }
  function rulerUp(e: MouseEvent) {
    window.removeEventListener('mousemove', rulerMove);
    if (!dragged && dragStart !== null) { onrange(null); onseek(beatAt(e, e.altKey ? 'beat' : 'bar')); }
    dragStart = null;
  }

  function wheel(e: WheelEvent) {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      onzoom(e.deltaY < 0 ? 1.15 : 1 / 1.15, beatAt(e, 'beat'));
    }
  }

  // keep the playhead visible while playing
  $effect(() => {
    if (!scroller) return;
    const x = playhead * ppb;
    const { scrollLeft, clientWidth } = scroller;
    if (x > scrollLeft + clientWidth - 80) scroller.scrollLeft = x - 160;
    else if (x < scrollLeft) scroller.scrollLeft = Math.max(0, x - 160);
  });

  const sectionEnd = (i: number) => (i + 1 < ch.markers.length ? ch.markers[i + 1].atBeat : Math.max(totalBeats, ch.markers[i].atBeat + 4));
  const labelOf = (i: number) => {
    const k = ch.clips[i];
    const e = app.entry(k.source);
    if (!e) return 'Unbekannt';
    return 'title' in e ? e.title : `✂ ${e.name}`;
  };
  const srcBar = (i: number) => {
    const k = ch.clips[i];
    const g = app.srcInfo(k.source)?.grid;
    if (!g) return '';
    const a = (k.startBeat - g.downbeat) / 4 + 1, b = (k.endBeat - g.downbeat) / 4;
    return `T. ${Math.round(a * 10) / 10}–${Math.round(b * 10) / 10}`;
  };
</script>

<div class="wrap">
<div class="labels">
  <span class="l ruler-l">Takte</span><span class="l sec-l">Teile</span><span class="l music-l">Musik</span><span class="l fx-l">Effekte</span><span class="l cnt-l">Zählzeiten</span>
</div>
<div class="timeline scroll" bind:this={scroller} onwheel={wheel} role="application" aria-label="Zeitleiste">
  <div class="inner" style:width="{widthBeats * ppb}px">
    <!-- ruler -->
    <div class="row ruler" role="slider" tabindex="0" aria-valuenow={playhead} aria-label="Takte" onmousedown={rulerDown}>
      {#each Array(bars) as _, b}
        <span class="bar" class:major={b % 8 === 0} style:left="{b * 4 * ppb}px">{#if ppb >= 6 || b % 4 === 0}{b + 1}{/if}</span>
      {/each}
      {#if range}
        <div class="range" style:left="{range[0] * ppb}px" style:width="{(range[1] - range[0]) * ppb}px"></div>
      {/if}
    </div>

    <!-- sections -->
    <div class="row sections">
      {#each ch.markers as m, i (m.id)}
        <button class="section" class:on={sel?.kind === 'marker' && sel.id === m.id}
          style:left="{m.atBeat * ppb}px" style:width="{(sectionEnd(i) - m.atBeat) * ppb}px" style:--c={m.color || COLORS[i % COLORS.length]}
          onclick={() => onselect({ kind: 'marker', id: m.id })}>{m.name}</button>
      {/each}
    </div>

    <!-- music -->
    <div class="row music">
      {#each ch.clips as k, i (k.id)}
        {@const c = L.clips[i]}
        <button class="clip" class:on={sel?.kind === 'clip' && sel.id === k.id} class:snippet={k.source.kind === 'snippet'}
          class:warn={c.warnStretch} class:missing={c.missing}
          style:left="{c.startBeat * ppb}px" style:width="{c.lengthBeats * ppb}px"
          onclick={e => { onselect({ kind: 'clip', id: k.id }); onseek(beatAt(e, e.altKey ? 'beat' : 'bar')); }}
          title="{labelOf(i)} · {srcBar(i)}{c.warnStretch ? ' · starke Tempo-Änderung' : ''}">
          <ClipWave clip={k} width={c.lengthBeats * ppb} />
          <span class="name">{labelOf(i)}</span>
          <span class="src">{srcBar(i)}{k.keepTempo ? ' · Originaltempo' : ''}{k.gainDb ? ` · ${k.gainDb > 0 ? '+' : ''}${k.gainDb} dB` : ''}</span>
          {#if c.missing}<span class="pill bad miss">Datei fehlt</span>{/if}
        </button>
      {/each}
      {#each ch.transitions as t, i}
        {@const x = L.clips[i + 1].startBeat}
        <button class="junction" class:on={sel?.kind === 'junction' && sel.index === i} class:cut={t.type === 'cut'}
          style:left="{x * ppb}px" onclick={() => onselect({ kind: 'junction', index: i })}
          title={t.type === 'cut' ? 'Harter Schnitt' : `Überblendung ${t.beats} Schläge`}>
          {t.type === 'cut' ? '|' : '⇄'}
        </button>
        {#if t.type === 'crossfade'}
          <div class="xfade" style:left="{(x - t.beats / 2) * ppb}px" style:width="{t.beats * ppb}px"></div>
        {/if}
      {/each}
      {#if !ch.clips.length}
        <div class="hint">Füge über <b>＋ Song-Teil</b> oder <b>＋ Schnipsel</b> die erste Musik ein.</div>
      {/if}
    </div>

    <!-- effects -->
    <div class="row effects">
      {#each ch.effects as e (e.id)}
        {@const sn = app.library.snippets.find(s => s.id === e.snippetId)}
        <button class="fx" class:on={sel?.kind === 'effect' && sel.id === e.id} style:left="{e.atBeat * ppb}px"
          title={sn?.name ?? 'Effekt'} onclick={() => onselect({ kind: 'effect', id: e.id })}>◆</button>
      {/each}
    </div>

    <!-- counts -->
    <div class="row counts">
      {#each Array(Math.ceil(totalBeats)) as _, b}
        {@const n = countAt(b, ch.countOffset)}
        {#if ppb >= 12 || n === 1}
          <span class="count" class:one={n === 1} style:left="{b * ppb}px" style:width="{ppb}px">{n}</span>
        {/if}
      {/each}
    </div>

    <div class="playhead" style:left="{playhead * ppb}px"></div>
  </div>
</div>
</div>

<style>
  .wrap { display: flex; border-top: 1px solid var(--separator); border-bottom: 1px solid var(--separator); user-select: none; }
  .labels { width: 84px; flex: none; display: flex; flex-direction: column; background: var(--bg-sidebar); border-right: 1px solid var(--separator); }
  .l { display: flex; align-items: center; padding-left: 12px; font-size: 11px; font-weight: 600; color: var(--text-tertiary); border-bottom: 1px solid var(--separator); }
  .ruler-l { height: 29px; } .sec-l { height: 31px; } .music-l { height: 85px; } .fx-l { height: 35px; } .cnt-l { height: 27px; }
  .timeline { flex: 1; overflow-x: auto; overflow-y: hidden; background: var(--bg); padding-bottom: 6px; }
  .inner { position: relative; min-height: 100%; }
  .row { position: relative; border-bottom: 1px solid var(--separator); }
  .ruler { height: 28px; cursor: text; background: var(--bg-sidebar); }
  .bar { position: absolute; top: 0; height: 100%; padding: 7px 0 0 4px; font-size: 11px; color: var(--text-tertiary); border-left: 1px solid var(--separator); font-variant-numeric: tabular-nums; }
  .bar.major { color: var(--text-secondary); border-left-color: color-mix(in srgb, var(--text) 25%, transparent); }
  .range { position: absolute; top: 0; height: 100vh; background: color-mix(in srgb, var(--accent) 16%, transparent); border-left: 1px solid var(--accent); border-right: 1px solid var(--accent); pointer-events: none; z-index: 1; }
  .sections { height: 30px; }
  .section { position: absolute; top: 4px; height: 22px; border: 0; border-radius: 6px; padding: 0 8px; font-size: 12px; font-weight: 650; text-align: left; cursor: pointer;
    background: color-mix(in srgb, var(--c) 22%, transparent); color: var(--c); border-left: 3px solid var(--c); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .section.on { outline: 2px solid var(--c); }
  .music { height: 84px; }
  .clip { position: absolute; top: 8px; height: 68px; border: 0; padding: 0; border-radius: 8px; overflow: hidden; cursor: pointer; text-align: left;
    background: linear-gradient(180deg, #3a4a7a, #26325a); box-shadow: inset 0 0 0 1px rgba(255,255,255,0.08); transition: filter 120ms; }
  .clip.snippet { background: linear-gradient(180deg, #2f6b4f, #1f4a37); }
  .clip:hover { filter: brightness(1.12); }
  .clip.on { box-shadow: inset 0 0 0 2px white, 0 0 0 2px var(--accent); }
  .clip.warn { box-shadow: inset 0 0 0 2px var(--warn); }
  .clip.missing { background: repeating-linear-gradient(45deg, #5a1d22, #5a1d22 8px, #3d1418 8px, #3d1418 16px); }
  .clip :global(canvas) { position: absolute; left: 0; top: 18px; opacity: 0.6; }
  .name { position: absolute; left: 8px; top: 4px; right: 8px; font-size: 12px; font-weight: 650; color: white; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .src { position: absolute; left: 8px; bottom: 4px; font-size: 10px; color: rgba(255,255,255,0.7); white-space: nowrap; }
  .miss { position: absolute; right: 6px; bottom: 4px; }
  .junction { position: absolute; top: 32px; width: 22px; height: 22px; margin-left: -11px; border-radius: 50%; border: 0; z-index: 3; cursor: pointer;
    background: var(--text); color: var(--bg); font-size: 11px; font-weight: 700; box-shadow: 0 2px 6px rgba(0,0,0,0.4); transition: transform 120ms var(--ease); }
  .junction:hover { transform: scale(1.15); }
  .junction.on { background: var(--accent); color: white; }
  .junction.cut { font-size: 13px; }
  .xfade { position: absolute; top: 8px; height: 68px; background: linear-gradient(90deg, transparent, rgba(255,255,255,0.12), transparent); pointer-events: none; z-index: 2; }
  .hint { position: absolute; left: 24px; top: 30px; color: var(--text-secondary); }
  .effects { height: 34px; }
  .fx { position: absolute; top: 6px; width: 22px; height: 22px; margin-left: -11px; border: 0; background: none; color: var(--warn); font-size: 16px; cursor: pointer; }
  .fx.on { color: var(--accent); transform: scale(1.3); }
  .counts { height: 26px; }
  .count { position: absolute; top: 5px; font-size: 11px; color: var(--text-tertiary); text-align: center; font-variant-numeric: tabular-nums; }
  .count.one { color: var(--text); font-weight: 700; }
  .playhead { position: absolute; top: 0; bottom: 0; width: 2px; margin-left: -1px; background: var(--text); z-index: 5; pointer-events: none; }
  .playhead::before { content: ''; position: absolute; top: 0; left: -5px; border: 6px solid transparent; border-top-color: var(--text); }
</style>

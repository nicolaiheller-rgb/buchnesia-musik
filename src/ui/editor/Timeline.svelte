<script lang="ts">
  import { app } from '../state.svelte';
  import type { Choreo, Item, Track } from '../../core/types';
  import type { Layout, ItemLayout } from '../../core/layout';
  import { countAt } from '../../core/grid';
  import { bpmText } from '../common/format';
  import ClipWave from './ClipWave.svelte';
  import type { Range, Selection } from './types';

  let {
    ch, L, ppb, playhead, range, sel, activeTrack,
    onseek, onrange, onselect, onactive, onzoom, onmove, ontrim, ontrack, ontrackmove, ontrackremove, onaddtrack,
  }: {
    ch: Choreo; L: Layout; ppb: number; playhead: number; range: Range | null; sel: Selection; activeTrack: string | null;
    onseek: (beat: number) => void;
    onrange: (r: Range | null) => void;
    onselect: (s: Selection) => void;
    onactive: (trackId: string) => void;
    onzoom: (factor: number) => void;
    onmove: (trackIds: string[], from: number, to: number, dBeats: number, dTracks: number) => void;
    ontrim: (itemId: string, edge: 'start' | 'end', toBeat: number) => void;
    ontrack: (id: string, patch: Partial<Pick<Track, 'name' | 'muted' | 'solo' | 'gainDb'>>) => void;
    ontrackmove: (id: string, to: number) => void;
    ontrackremove: (id: string) => void;
    onaddtrack: () => void;
  } = $props();

  const LANE_H = 76;
  const COLORS = ['#e0303a', '#0a84ff', '#30d158', '#ff9f0a', '#bf5af2', '#64d2ff'];

  let scroller = $state<HTMLDivElement>();
  let lanesEl = $state<HTMLDivElement>();
  const widthBeats = $derived(Math.max(L.totalBeats + 32, 64));
  const bars = $derived(Math.ceil(widthBeats / 4));
  const layoutOf = $derived(new Map(L.tracks.flatMap(t => t.items.map(i => [i.id, i] as [string, ItemLayout]))));

  const snapTo = (b: number, alt: boolean) => (alt ? Math.round(b) : Math.round(b / 4) * 4);
  function beatAt(e: MouseEvent): number {
    const r = scroller!.getBoundingClientRect();
    return Math.max(0, (e.clientX - r.left + scroller!.scrollLeft) / ppb);
  }
  function laneAt(e: MouseEvent): number {
    const r = lanesEl!.getBoundingClientRect();
    return Math.max(0, Math.min(ch.tracks.length - 1, Math.floor((e.clientY - r.top) / LANE_H)));
  }

  // ---------- ruler: click = seek, drag = select bars on all tracks ----------
  function rulerDown(e: MouseEvent) {
    const start = snapTo(beatAt(e), e.altKey);
    let dragged = false;
    const move = (m: MouseEvent) => {
      const b = snapTo(beatAt(m), m.altKey);
      if (b !== start) { dragged = true; onrange({ from: Math.min(start, b), to: Math.max(start, b), trackIds: ch.tracks.map(t => t.id) }); }
    };
    const up = (u: MouseEvent) => {
      window.removeEventListener('mousemove', move);
      if (!dragged) { onrange(null); onseek(snapTo(beatAt(u), u.altKey)); }
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up, { once: true });
  }

  // ---------- lanes: click = seek + choose track, drag = box selection ----------
  function laneDown(e: MouseEvent) {
    if (e.button !== 0 || (e.target as HTMLElement).closest('.item, .join')) return;
    const startBeat = snapTo(beatAt(e), e.altKey);
    const startLane = laneAt(e);
    const x0 = e.clientX, y0 = e.clientY;
    let dragged = false;
    const move = (m: MouseEvent) => {
      if (!dragged && Math.hypot(m.clientX - x0, m.clientY - y0) < 4) return;
      dragged = true;
      const b = snapTo(beatAt(m), m.altKey), l = laneAt(m);
      const [l0, l1] = [Math.min(startLane, l), Math.max(startLane, l)];
      if (b !== startBeat) onrange({ from: Math.min(startBeat, b), to: Math.max(startBeat, b), trackIds: ch.tracks.slice(l0, l1 + 1).map(t => t.id) });
    };
    const up = () => {
      window.removeEventListener('mousemove', move);
      if (!dragged) { onrange(null); onselect(null); onactive(ch.tracks[startLane].id); onseek(startBeat); }
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up, { once: true });
  }

  // ---------- items: click = select, drag = move (also to other tracks), edges = trim ----------
  let drag = $state<{ kind: 'move'; ids: Set<string>; dBeats: number; dTracks: number } | { kind: 'trim'; id: string; edge: 'start' | 'end'; beat: number } | null>(null);
  const EDGE_PX = 7;

  function itemDown(e: MouseEvent, t: Track, it: Item) {
    if (e.button !== 0) return;
    e.stopPropagation();
    const lay = layoutOf.get(it.id)!;
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const edge = !it.native && e.clientX - box.left <= EDGE_PX ? 'start' : !it.native && box.right - e.clientX <= EDGE_PX ? 'end' : null;
    const x0 = e.clientX, y0 = e.clientY;
    const inRange = !!range && range.trackIds.includes(t.id) && lay.startBeat < range.to && lay.endBeat > range.from;
    let moved = false;
    const move = (m: MouseEvent) => {
      if (!moved && Math.hypot(m.clientX - x0, m.clientY - y0) < 4) return;
      moved = true;
      if (edge) {
        drag = { kind: 'trim', id: it.id, edge, beat: snapTo(beatAt(m), m.altKey) };
      } else {
        const ids = inRange
          ? new Set(ch.tracks.filter(x => range!.trackIds.includes(x.id)).flatMap(x => x.items.filter(i => { const l = layoutOf.get(i.id)!; return l.startBeat < range!.to && l.endBeat > range!.from; }).map(i => i.id)))
          : new Set([it.id]);
        const raw = (m.clientX - x0) / ppb;
        drag = { kind: 'move', ids, dBeats: m.altKey ? Math.round(raw) : Math.round(raw / 4) * 4, dTracks: Math.round((m.clientY - y0) / LANE_H) };
      }
    };
    const up = (u: MouseEvent) => {
      window.removeEventListener('mousemove', move);
      const d = drag;
      drag = null;
      if (!moved) {
        onselect({ kind: 'item', id: it.id });
        onactive(t.id);
        onseek(snapTo(beatAt(u), u.altKey));
        return;
      }
      if (d?.kind === 'trim') ontrim(it.id, d.edge, d.beat);
      else if (d?.kind === 'move' && (d.dBeats || d.dTracks)) {
        if (inRange) onmove(range!.trackIds, range!.from, range!.to, d.dBeats, d.dTracks);
        else onmove([t.id], it.at, it.at + (it.srcEnd - it.srcStart), d.dBeats, d.dTracks);
      }
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up, { once: true });
  }

  function cursorFor(e: MouseEvent, it: Item) {
    const el = e.currentTarget as HTMLElement;
    const box = el.getBoundingClientRect();
    const near = !it.native && (e.clientX - box.left <= EDGE_PX || box.right - e.clientX <= EDGE_PX);
    el.style.cursor = near ? 'ew-resize' : 'grab';
  }

  /** Position of an item while dragging (trim preview); otherwise its layout. */
  function box(it: Item): { left: number; width: number } {
    const l = layoutOf.get(it.id)!;
    if (drag?.kind === 'trim' && drag.id === it.id) {
      if (drag.edge === 'start') { const s = Math.min(drag.beat, l.endBeat - 1); return { left: s, width: l.endBeat - s }; }
      const e = Math.max(drag.beat, l.startBeat + 1);
      return { left: l.startBeat, width: e - l.startBeat };
    }
    return { left: l.startBeat, width: l.endBeat - l.startBeat };
  }

  /** Items on a track that start exactly where another (stretched) item ends: they get a join button. */
  function joins(t: Track): Item[] {
    return t.items.filter(it => !it.native && t.items.some(p => p !== it && !p.native && p.at + (p.srcEnd - p.srcStart) === it.at));
  }

  function wheel(e: WheelEvent) {
    if (e.ctrlKey || e.metaKey) { e.preventDefault(); onzoom(e.deltaY < 0 ? 1.15 : 1 / 1.15); }
  }

  $effect(() => {
    if (!scroller) return;
    const x = playhead * ppb;
    const { scrollLeft, clientWidth } = scroller;
    if (x > scrollLeft + clientWidth - 80) scroller.scrollLeft = x - 160;
    else if (x < scrollLeft) scroller.scrollLeft = Math.max(0, x - 160);
  });

  const sectionEnd = (i: number) => (i + 1 < ch.markers.length ? ch.markers[i + 1].atBeat : Math.max(L.totalBeats, ch.markers[i].atBeat + 4));
  const nameOf = (it: Item) => {
    const e = app.entry(it.source);
    if (!e) return 'Unbekannt';
    return 'title' in e ? e.title : `✂ ${e.name}`;
  };
  const srcBars = (it: Item) => {
    const g = app.srcInfo(it.source)?.grid;
    if (!g) return '';
    const a = (it.srcStart - g.downbeat) / 4 + 1, b = (it.srcEnd - g.downbeat) / 4;
    return `T. ${Math.round(a * 10) / 10}–${Math.round(b * 10) / 10}`;
  };
</script>

<div class="frame">
<div class="wrap">
  <!-- track headers -->
  <div class="heads">
    <div class="h ruler-h">Takte</div>
    <div class="h sec-h">Teile</div>
    {#each ch.tracks as t, ti (t.id)}
      <div class="track-h" class:active={activeTrack === t.id} class:dim={!L.tracks[ti]?.audible}
        role="button" tabindex="-1" onmousedown={() => onactive(t.id)}>
        <input class="tname" value={t.name} aria-label="Spurname" onchange={e => ontrack(t.id, { name: e.currentTarget.value || t.name })} />
        <div class="tbtns">
          <button class="tb" class:on={t.muted} onclick={() => ontrack(t.id, { muted: !t.muted })} title="Stumm" aria-label="Stumm {t.name}">M</button>
          <button class="tb solo" class:on={t.solo} onclick={() => ontrack(t.id, { solo: !t.solo })} title="Solo" aria-label="Solo {t.name}">S</button>
          <input class="vol" type="range" min="-24" max="6" step="1" value={t.gainDb} title="Lautstärke {t.gainDb} dB" aria-label="Lautstärke {t.name}"
            onchange={e => ontrack(t.id, { gainDb: Number(e.currentTarget.value) })} />
          <button class="tb" onclick={() => ontrackmove(t.id, ti - 1)} disabled={ti === 0} aria-label="Spur nach oben">▲</button>
          <button class="tb" onclick={() => ontrackmove(t.id, ti + 1)} disabled={ti === ch.tracks.length - 1} aria-label="Spur nach unten">▼</button>
          <button class="tb" onclick={() => ontrackremove(t.id)} disabled={ch.tracks.length <= 1} aria-label="Spur löschen {t.name}">✕</button>
        </div>
      </div>
    {/each}
    <div class="h cnt-h">Zählzeiten</div>
    <button class="add" onclick={onaddtrack}>＋ Spur hinzufügen</button>
  </div>

  <!-- timeline -->
  <div class="timeline scroll" bind:this={scroller} onwheel={wheel} role="application" aria-label="Zeitleiste">
    <div class="inner" style:width="{widthBeats * ppb}px">
      <div class="row ruler" role="slider" tabindex="0" aria-valuenow={playhead} aria-label="Takte" onmousedown={rulerDown}>
        {#each Array(bars) as _, b}
          <span class="bar" class:major={b % 8 === 0} style:left="{b * 4 * ppb}px">{#if ppb >= 6 || b % 4 === 0}{b + 1}{/if}</span>
        {/each}
        {#each ch.tempoChanges as tc (tc.atBeat)}
          <button class="tempo" class:on={sel?.kind === 'tempo' && sel.atBeat === tc.atBeat} style:left="{tc.atBeat * ppb}px"
            onmousedown={e => e.stopPropagation()} onclick={() => onselect({ kind: 'tempo', atBeat: tc.atBeat })} title="Tempowechsel">♩ {bpmText(tc.bpm)}</button>
        {/each}
        {#if range}<div class="range-r" style:left="{range.from * ppb}px" style:width="{(range.to - range.from) * ppb}px"></div>{/if}
      </div>

      <div class="row sections">
        {#each ch.markers as m, i (m.id)}
          <button class="section" class:on={sel?.kind === 'marker' && sel.id === m.id}
            style:left="{m.atBeat * ppb}px" style:width="{(sectionEnd(i) - m.atBeat) * ppb}px" style:--c={m.color || COLORS[i % COLORS.length]}
            onclick={() => onselect({ kind: 'marker', id: m.id })}>{m.name}</button>
        {/each}
      </div>

      <div class="lanes" bind:this={lanesEl} role="presentation" onmousedown={laneDown}>
        {#each ch.tracks as t, ti (t.id)}
          <div class="lane" class:active={activeTrack === t.id} class:dim={!L.tracks[ti]?.audible} style:height="{LANE_H}px">
            {#if range && range.trackIds.includes(t.id)}
              <div class="range" style:left="{range.from * ppb}px" style:width="{(range.to - range.from) * ppb}px"></div>
            {/if}
            {#each t.items as it (it.id)}
              {@const lay = layoutOf.get(it.id)}
              {#if lay}
                {@const b = box(it)}
                {@const moving = drag?.kind === 'move' && drag.ids.has(it.id)}
                <div class="item clip" class:on={sel?.kind === 'item' && sel.id === it.id} class:snippet={it.source.kind === 'snippet'} class:native={it.native}
                  class:warn={lay.warnStretch} class:missing={lay.missing} class:moving
                  style:left="{b.left * ppb}px" style:width="{Math.max(6, b.width * ppb)}px"
                  style:transform={moving && drag?.kind === 'move' ? `translate(${drag.dBeats * ppb}px, ${drag.dTracks * LANE_H}px)` : ''}
                  role="button" tabindex="-1" onmousedown={e => itemDown(e, t, it)} onmousemove={e => cursorFor(e, it)}
                  title="{nameOf(it)} · {srcBars(it)}{lay.warnStretch ? ' · starke Tempo-Änderung' : ''}">
                  {#if !it.native}<ClipWave clip={it} width={b.width * ppb} />{/if}
                  {#if it.fadeIn > 0}<div class="fade in" style:width="{it.fadeIn * ppb}px"></div>{/if}
                  {#if it.fadeOut > 0}<div class="fade out" style:width="{it.fadeOut * ppb}px"></div>{/if}
                  <span class="name">{it.native ? '◆ ' : ''}{nameOf(it)}</span>
                  <span class="src">{srcBars(it)}{it.native ? ' · Originaltempo' : ''}{it.gainDb ? ` · ${it.gainDb > 0 ? '+' : ''}${it.gainDb} dB` : ''}</span>
                  {#if lay.missing}<span class="pill bad miss">Datei fehlt</span>{/if}
                </div>
              {/if}
            {/each}
            {#each joins(t) as it (it.id)}
              <button class="join junction" class:on={sel?.kind === 'join' && sel.itemId === it.id} class:cut={it.join.type === 'cut'}
                style:left="{it.at * ppb}px" onclick={() => onselect({ kind: 'join', itemId: it.id })}
                title={it.join.type === 'cut' ? 'Harter Schnitt' : `Überblendung ${it.join.beats} Schläge`}>{it.join.type === 'cut' ? '|' : '⇄'}</button>
              {#if it.join.type === 'crossfade'}
                <div class="xfade" style:left="{(it.at - it.join.beats / 2) * ppb}px" style:width="{it.join.beats * ppb}px"></div>
              {/if}
            {/each}
            {#if ti === 0 && !ch.tracks.some(x => x.items.length)}
              <div class="hint">Füge über <b>＋ Song-Teil</b> oder <b>＋ Schnipsel</b> die erste Musik ein.</div>
            {/if}
          </div>
        {/each}
      </div>

      <div class="row counts">
        {#each Array(Math.ceil(L.totalBeats)) as _, b}
          {@const n = countAt(b, ch.countOffset)}
          {#if ppb >= 12 || n === 1}<span class="count" class:one={n === 1} style:left="{b * ppb}px" style:width="{ppb}px">{n}</span>{/if}
        {/each}
      </div>

      <div class="playhead" style:left="{playhead * ppb}px"></div>
    </div>
  </div>
</div>
</div>

<style>
  .frame { max-height: 56vh; overflow-y: auto; border-top: 1px solid var(--separator); border-bottom: 1px solid var(--separator); flex: none; }
  .wrap { display: flex; user-select: none; }
  .heads { width: 184px; flex: none; display: flex; flex-direction: column; background: var(--bg-sidebar); border-right: 1px solid var(--separator); }
  .h { display: flex; align-items: center; padding-left: 12px; font-size: 11px; font-weight: 600; color: var(--text-tertiary); border-bottom: 1px solid var(--separator); }
  .ruler-h { height: 29px; } .sec-h { height: 31px; } .cnt-h { height: 27px; }
  .track-h { height: 76px; box-sizing: border-box; padding: 8px 10px; border-bottom: 1px solid var(--separator); display: flex; flex-direction: column; gap: 6px; transition: background 150ms var(--ease); }
  .track-h.active { background: color-mix(in srgb, var(--accent) 10%, transparent); box-shadow: inset 3px 0 0 var(--accent); }
  .track-h.dim .tname { opacity: 0.5; }
  .tname { border: 0; background: transparent; color: var(--text); font: inherit; font-size: 13px; font-weight: 650; padding: 2px 4px; border-radius: 6px; width: 100%; box-sizing: border-box; }
  .tname:focus { background: var(--bg); outline: 1px solid var(--accent); }
  .tbtns { display: flex; gap: 3px; align-items: center; }
  .tb { width: 22px; height: 22px; border-radius: 6px; border: 0; background: var(--bg-hover); color: var(--text-secondary); font-size: 10px; font-weight: 700; cursor: pointer; padding: 0; }
  .tb.on { background: var(--warn); color: #000; }
  .tb.solo.on { background: var(--accent); color: white; }
  .tb:disabled { opacity: 0.3; cursor: default; }
  .vol { width: 52px; accent-color: var(--text-secondary); }
  .add { margin: 8px 10px; height: 30px; border-radius: 8px; border: 1px dashed var(--separator); background: transparent; color: var(--text-secondary); font: inherit; font-size: 12px; cursor: pointer; }
  .add:hover { color: var(--text); border-color: var(--text-tertiary); }
  .timeline { flex: 1; overflow-x: auto; overflow-y: hidden; background: var(--bg); }
  .inner { position: relative; }
  .row { position: relative; border-bottom: 1px solid var(--separator); }
  .ruler { height: 28px; cursor: text; background: var(--bg-sidebar); }
  .bar { position: absolute; top: 0; height: 100%; padding: 7px 0 0 4px; font-size: 11px; color: var(--text-tertiary); border-left: 1px solid var(--separator); font-variant-numeric: tabular-nums; pointer-events: none; }
  .bar.major { color: var(--text-secondary); border-left-color: color-mix(in srgb, var(--text) 25%, transparent); }
  .tempo { position: absolute; top: 3px; height: 22px; padding: 0 6px; border-radius: 6px; border: 0; background: var(--text); color: var(--bg); font-size: 11px; font-weight: 700; cursor: pointer; z-index: 2; white-space: nowrap; }
  .tempo.on { background: var(--accent); color: white; }
  .range-r { position: absolute; top: 0; bottom: 0; background: color-mix(in srgb, var(--accent) 30%, transparent); pointer-events: none; }
  .sections { height: 30px; }
  .section { position: absolute; top: 4px; height: 22px; border: 0; border-radius: 6px; padding: 0 8px; font-size: 12px; font-weight: 650; text-align: left; cursor: pointer;
    background: color-mix(in srgb, var(--c) 22%, transparent); color: var(--c); border-left: 3px solid var(--c); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .section.on { outline: 2px solid var(--c); }
  .lanes { position: relative; }
  .lane { position: relative; border-bottom: 1px solid var(--separator); box-sizing: border-box; }
  .lane.active { background: color-mix(in srgb, var(--accent) 4%, transparent); }
  .lane.dim .item { opacity: 0.45; }
  .range { position: absolute; top: 0; bottom: 0; background: color-mix(in srgb, var(--accent) 16%, transparent); border-left: 1px solid var(--accent); border-right: 1px solid var(--accent); pointer-events: none; z-index: 1; }
  .item { position: absolute; top: 6px; height: 62px; border-radius: 8px; overflow: hidden; cursor: grab; text-align: left; box-sizing: border-box;
    background: linear-gradient(180deg, #3a4a7a, #26325a); box-shadow: inset 0 0 0 1px rgba(255,255,255,0.08); transition: filter 120ms, box-shadow 120ms; z-index: 2; }
  .item.snippet { background: linear-gradient(180deg, #2f6b4f, #1f4a37); }
  .item.native { background: linear-gradient(180deg, #7a5a2a, #5a3f17); }
  .item:hover { filter: brightness(1.12); }
  .item.on { box-shadow: inset 0 0 0 2px white, 0 0 0 2px var(--accent); }
  .item.warn { box-shadow: inset 0 0 0 2px var(--warn); }
  .item.missing { background: repeating-linear-gradient(45deg, #5a1d22, #5a1d22 8px, #3d1418 8px, #3d1418 16px); }
  .item.moving { opacity: 0.75; z-index: 6; box-shadow: 0 8px 24px rgba(0,0,0,0.45), inset 0 0 0 2px var(--accent); cursor: grabbing; }
  .item :global(canvas) { position: absolute; left: 0; top: 16px; opacity: 0.6; }
  .fade { position: absolute; top: 0; bottom: 0; pointer-events: none; }
  .fade.in { left: 0; background: linear-gradient(90deg, rgba(0,0,0,0.55), transparent); }
  .fade.out { right: 0; background: linear-gradient(270deg, rgba(0,0,0,0.55), transparent); }
  .name { position: absolute; left: 8px; top: 4px; right: 8px; font-size: 12px; font-weight: 650; color: white; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; pointer-events: none; }
  .src { position: absolute; left: 8px; bottom: 4px; font-size: 10px; color: rgba(255,255,255,0.7); white-space: nowrap; pointer-events: none; }
  .miss { position: absolute; right: 6px; bottom: 4px; }
  .join { position: absolute; top: 27px; width: 22px; height: 22px; margin-left: -11px; border-radius: 50%; border: 0; z-index: 4; cursor: pointer;
    background: var(--text); color: var(--bg); font-size: 11px; font-weight: 700; box-shadow: 0 2px 6px rgba(0,0,0,0.4); transition: transform 120ms var(--ease); }
  .join:hover { transform: scale(1.15); }
  .join.on { background: var(--accent); color: white; }
  .xfade { position: absolute; top: 6px; height: 62px; background: linear-gradient(90deg, transparent, rgba(255,255,255,0.12), transparent); pointer-events: none; z-index: 3; }
  .hint { position: absolute; left: 24px; top: 28px; color: var(--text-secondary); pointer-events: none; }
  .counts { height: 26px; }
  .count { position: absolute; top: 5px; font-size: 11px; color: var(--text-tertiary); text-align: center; font-variant-numeric: tabular-nums; }
  .count.one { color: var(--text); font-weight: 700; }
  .playhead { position: absolute; top: 0; bottom: 0; width: 2px; margin-left: -1px; background: var(--text); z-index: 5; pointer-events: none; }
  .playhead::before { content: ''; position: absolute; top: 0; left: -5px; border: 6px solid transparent; border-top-color: var(--text); }
  @media (prefers-reduced-motion: reduce) { .item, .join, .track-h { transition: none; } }
</style>

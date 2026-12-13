<script lang="ts">
  import { onMount } from 'svelte';
  import { app } from '../state.svelte';
  import type { Audio, Choreo, ChoreoBody, SourceRef } from '../../core/types';
  import {
    bodyOf, splitAt, deleteRange, insertClipAt, removeClip, moveClip, setTransition, setClip, setClipBounds,
    addMarker, updateMarker, removeMarker, addEffect, removeEffect, setTargetBpm, saveVersion,
  } from '../../core/choreo-ops';
  import { createHistory } from '../../core/history';
  import { layout, timelineBeatToSec, secToTimelineBeat } from '../../core/layout';
  import { evaluateLength } from '../../core/limits';
  import { measuredLength } from '../../core/dsp/silence';
  import { cutSnippet, saveSnippet } from '../../core/snippets';
  import { choreoLimit, exportBlockers } from '../../export/export';
  import { player } from '../../audio/player';
  import { sessionLabel } from '../../core/session';
  import { mmss, bpmText } from '../common/format';
  import Timeline from './Timeline.svelte';
  import InsertSheet from './InsertSheet.svelte';
  import ExportSheet from '../choreo/ExportSheet.svelte';
  import { openChoreo, persistChoreo, renderBody } from '../choreo/service';
  import type { Selection } from './types';

  let { path }: { path: string } = $props();
  const TAG = 'editor';
  const COLORS = ['#e0303a', '#0a84ff', '#30d158', '#ff9f0a', '#bf5af2', '#64d2ff'];

  let ch = $state<Choreo | null>(null);
  let history = createHistory<ChoreoBody | null>(null);
  let canUndo = $state(false);
  let canRedo = $state(false);
  let ppb = $state(16);
  let playhead = $state(0);
  let range = $state<[number, number] | null>(null);
  let sel = $state<Selection>(null);
  let rendered = $state<Audio | null>(null);
  let peakDb = $state(-Infinity);
  let rendering = $state(false);
  let playing = $state(false);
  let insert = $state<'snippet' | 'song' | 'effect' | null>(null);
  let exporting = $state(false);
  let currentPath = path;
  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  let renderTimer: ReturnType<typeof setTimeout> | null = null;
  let renderSeq = 0;

  const L = $derived(ch ? layout(ch, r => app.srcInfo(r)) : null);
  const limit = $derived(ch ? choreoLimit(ch, app.library) : null);
  // Leading silence only matters when measuring from the first sound; otherwise the layout is exact and instant.
  const lengthSec = $derived(
    limit?.measureFrom === 'firstSound' && rendered && Math.abs(rendered.durationSec - (L?.totalSec ?? 0)) < 0.05
      ? measuredLength(rendered.channels, rendered.sampleRate, 'firstSound')
      : L?.totalSec ?? 0,
  );
  const status = $derived(limit ? evaluateLength(lengthSec, limit) : 'none');
  const blockers = $derived(ch ? exportBlockers(ch, app.library, r => app.isMissing(r)) : []);

  onMount(() => {
    void openChoreo(path).then(c => {
      ch = c;
      history.reset(bodyOf(c));
      scheduleRender(0);
    }).catch(e => app.toast((e as Error).message, 'error'));
    let raf = 0;
    const tick = () => {
      playing = player.playing && player.tag === TAG;
      if (player.tag === TAG && player.playing && L) playhead = secToTimelineBeat(L, player.position());
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      if (saveTimer) { clearTimeout(saveTimer); void flushSave(); }
      if (player.tag === TAG) { player.clearLoop(); player.pause(); }
    };
  });

  // ---------- editing ----------
  function apply(fn: (b: ChoreoBody) => ChoreoBody) {
    if (!ch) return;
    const before = bodyOf($state.snapshot(ch) as Choreo);
    const next = fn(before);
    if (next === before) return;
    history.push(next);
    commit(next);
  }
  function commit(b: ChoreoBody) {
    ch = { ...ch!, ...structuredClone(b) };
    canUndo = history.canUndo;
    canRedo = history.canRedo;
    if (sel?.kind === 'clip' && !ch.clips.some(k => k.id === (sel as { id: string }).id)) sel = null;
    if (sel?.kind === 'junction' && sel.index >= ch.transitions.length) sel = null;
    scheduleSave();
    scheduleRender();
  }
  const undo = () => { const b = history.undo(); if (b) commit(b); };
  const redo = () => { const b = history.redo(); if (b) commit(b); };

  function scheduleSave() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => void flushSave(), 1000);
  }
  async function flushSave() {
    saveTimer = null;
    if (!ch) return;
    try {
      currentPath = await persistChoreo($state.snapshot(ch) as Choreo);
    } catch (e) {
      app.toast(`Nicht gespeichert: ${(e as Error).message}`, 'error');
    }
  }

  function scheduleRender(delay = 300) {
    if (renderTimer) clearTimeout(renderTimer);
    renderTimer = setTimeout(() => void doRender(), delay);
  }
  async function doRender() {
    if (!ch) return;
    const seq = ++renderSeq;
    rendering = true;
    try {
      const r = await renderBody($state.snapshot(ch) as Choreo);
      if (seq !== renderSeq) return;
      rendered = r.audio;
      peakDb = r.peakDb;
      if (player.tag === TAG) player.load(r.audio, TAG, true);
    } catch (e) {
      app.toast(`Berechnen fehlgeschlagen: ${(e as Error).message}`, 'error');
    } finally {
      if (seq === renderSeq) rendering = false;
    }
  }

  // ---------- transport ----------
  function ensureLoaded() {
    if (rendered && player.tag !== TAG) {
      player.setClicks(null);
      player.load(rendered, TAG);
      app.nowPlaying = { title: ch!.name, subtitle: `Editor · ${ch!.category}`, bpm: ch!.targetBpm };
    }
  }
  function togglePlay() {
    if (!rendered || !L) return;
    ensureLoaded();
    if (player.playing) player.pause();
    else void player.play(timelineBeatToSec(L, playhead));
  }
  function seek(beat: number) {
    playhead = beat;
    if (!L) return;
    if (player.tag === TAG) player.seek(timelineBeatToSec(L, beat));
  }
  function previewJunction(i: number) {
    if (!L || !rendered) return;
    const x = L.clips[i + 1].startBeat;
    ensureLoaded();
    player.setLoop(timelineBeatToSec(L, Math.max(0, x - 8)), timelineBeatToSec(L, Math.min(L.totalBeats, x + 8)));
    void player.play(timelineBeatToSec(L, Math.max(0, x - 8)));
  }
  function stopLoop() { player.clearLoop(); }

  // ---------- actions ----------
  const cut = () => apply(b => splitAt(b, playhead));
  const deleteSel = () => {
    if (range) { apply(b => deleteRange(b, range![0], range![1])); range = null; return; }
    if (sel?.kind === 'clip') { const id = sel.id; apply(b => removeClip(b, id)); }
    if (sel?.kind === 'marker') { const id = sel.id; apply(b => removeMarker(b, id)); sel = null; }
    if (sel?.kind === 'effect') { const id = sel.id; apply(b => removeEffect(b, id)); sel = null; }
  };
  function doInsert(ref: SourceRef, s: number, e: number) {
    apply(b => insertClipAt(b, playhead, ref, s, e));
    insert = null;
    app.toast('Eingefügt.', 'ok');
    ensureLoaded();
  }
  function doEffect(snippetId: string) {
    apply(b => addEffect(b, { snippetId, atBeat: Math.round(playhead), gainDb: 0 }));
    insert = null;
  }
  function newMarker() {
    const at = Math.round(playhead / 4) * 4;
    apply(b => addMarker(b, { name: `Teil ${b.markers.length + 1}`, color: COLORS[b.markers.length % COLORS.length], atBeat: at }));
    const m = ch!.markers.find(x => x.atBeat === at);
    if (m) sel = { kind: 'marker', id: m.id };
  }
  async function version() {
    if (!ch) return;
    const label = prompt('Name für diese Version (optional):', '') ?? null;
    if (label === null) return;
    ch = saveVersion($state.snapshot(ch) as Choreo, label, new Date());
    await flushSave();
    app.toast(`Version v${ch.versions[ch.versions.length - 1].n} gespeichert.`, 'ok');
  }
  async function rangeToSnippet() {
    if (!range || !rendered || !ch || !app.dir) return;
    const name = prompt('Name des Schnipsels:', `${ch.name} – Takt ${range[0] / 4 + 1}–${range[1] / 4}`);
    if (!name) return;
    const g = { bpm: ch.targetBpm, firstBeatSec: 0, downbeat: 0 as const, countStyle: '8' as const };
    const s = cutSnippet(rendered, g, range[0] / 4, range[1] / 4);
    app.setLibrary(await saveSnippet(app.dir, app.library, { ...s, name, type: 'Marsch' }));
    app.toast(`Schnipsel „${name}“ unter Schnipsel › Marsch gespeichert.`, 'ok');
  }
  function zoom(f: number) { ppb = Math.max(4, Math.min(48, ppb * f)); }

  function key(e: KeyboardEvent) {
    if (!ch || app.sheet || insert || exporting) return;
    if ((e.target as HTMLElement).closest('input, select, textarea')) return;
    const mod = e.ctrlKey || e.metaKey;
    if (e.key === ' ') { e.preventDefault(); togglePlay(); }
    else if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
    else if (mod && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) { e.preventDefault(); redo(); }
    else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); deleteSel(); }
    else if (e.key.toLowerCase() === 's' && !mod) { e.preventDefault(); cut(); }
    else if (e.key.toLowerCase() === 'm' && !mod) { e.preventDefault(); newMarker(); }
    else if (e.key === 'Escape') { sel = null; range = null; stopLoop(); }
    else if (e.key === 'Home') { seek(0); }
  }

  const clipSel = $derived(sel?.kind === 'clip' && ch ? ch.clips.find(k => k.id === (sel as { id: string }).id) : undefined);
  const clipIndex = $derived(clipSel && ch ? ch.clips.indexOf(clipSel) : -1);
  const markerSel = $derived(sel?.kind === 'marker' && ch ? ch.markers.find(m => m.id === (sel as { id: string }).id) : undefined);
  const effectSel = $derived(sel?.kind === 'effect' && ch ? ch.effects.find(m => m.id === (sel as { id: string }).id) : undefined);
  const junction = $derived(sel?.kind === 'junction' && ch ? ch.transitions[sel.index] : undefined);
  const nameOf = (r: SourceRef) => { const e = app.entry(r); return e ? ('title' in e ? e.title : e.name) : 'Unbekannt'; };
</script>

<svelte:window onkeydown={key} />

{#if ch && L}
  <div class="editor">
    <header class="top">
      <button class="btn ghost" onclick={() => (app.route = { name: 'choreo', path: currentPath })}>‹ Zurück</button>
      <div class="title">
        <h2>{ch.name}</h2>
        <span class="muted small">{ch.category} · Session {sessionLabel(ch.startSession)}</span>
      </div>
      <div class="len {status}" title={limit?.minSec || limit?.maxSec ? `Vorgabe ${limit.minSec ? mmss(limit.minSec) : '…'}–${limit.maxSec ? mmss(limit.maxSec) : '…'}${limit.toleranceSec ? ` (±${limit.toleranceSec} s)` : ''}` : 'Keine Zeitvorgabe für diese Kategorie'}>
        <span class="tabular big">{mmss(lengthSec)}</span>
        <span class="small">
          {#if status === 'none'}keine Vorgabe
          {:else if status === 'ok'}✓ im Rahmen
          {:else if status === 'near'}knapp an der Grenze
          {:else if status === 'over'}zu lang (max. {mmss(limit!.maxSec!)})
          {:else}zu kurz (min. {mmss(limit!.minSec!)}){/if}
        </span>
      </div>
      <label class="bpm">
        <span class="muted small">Tempo</span>
        <input class="input tabular" type="number" min="60" max="200" step="0.5" value={ch.targetBpm}
          onchange={e => { const v = Number(e.currentTarget.value); apply(b => setTargetBpm(b, v)); }} aria-label="Ziel-Tempo" />
      </label>
      <div class="grow"></div>
      {#if rendering}<span class="spinner" title="Wird berechnet"></span>{/if}
      {#if peakDb > -0.1}<span class="pill warn" title="Spitzenpegel über 0 dB">Übersteuert</span>{/if}
      <button class="btn" onclick={version}>Als Version speichern</button>
      <button class="btn primary" onclick={() => (exporting = true)} disabled={blockers.length > 0} title={blockers.join('\n')}>⤓ Exportieren</button>
    </header>

    <div class="toolbar">
      <button class="btn play" onclick={togglePlay} disabled={!rendered} aria-label="Abspielen">{playing ? '❚❚' : '▶'}</button>
      <span class="tabular pos">{mmss(timelineBeatToSec(L, playhead))} · Takt {Math.floor(playhead / 4) + 1}</span>
      <div class="sep"></div>
      <button class="btn" onclick={cut} title="An der Abspielposition schneiden (S)">✂ Schneiden</button>
      <button class="btn" onclick={deleteSel} disabled={!range && !sel} title="Auswahl löschen (Entf)">⌫ {range ? 'Takte löschen' : 'Löschen'}</button>
      <button class="btn" onclick={() => (insert = 'song')}>＋ Song-Teil</button>
      <button class="btn" onclick={() => (insert = 'snippet')}>＋ Schnipsel</button>
      <button class="btn" onclick={() => (insert = 'effect')}>◆ Effekt</button>
      <button class="btn" onclick={newMarker} title="Abschnitt markieren (M)">⚑ Marker</button>
      {#if range}<button class="btn" onclick={rangeToSnippet}>Als Schnipsel speichern</button>{/if}
      <div class="sep"></div>
      <button class="btn icon" onclick={undo} disabled={!canUndo} title="Rückgängig (Strg+Z)">⟲</button>
      <button class="btn icon" onclick={redo} disabled={!canRedo} title="Wiederholen (Strg+Y)">⟳</button>
      <div class="grow"></div>
      <button class="btn icon" onclick={() => zoom(1 / 1.3)} aria-label="Verkleinern">−</button>
      <button class="btn icon" onclick={() => zoom(1.3)} aria-label="Vergrößern">＋</button>
    </div>

    <Timeline {ch} {L} {ppb} {playhead} {range} {sel}
      onseek={seek} onrange={r => (range = r)} onselect={s => { sel = s; range = null; }}
      onzoom={f => zoom(f)} />

    <section class="inspector">
      {#if clipSel}
        {@const lay = L.clips[clipIndex]}
        <div class="insp">
          <div class="head"><b>{nameOf(clipSel.source)}</b>
            <span class="muted small">{clipSel.source.kind === 'snippet' ? 'Schnipsel' : 'Song'} · {bpmText(app.srcInfo(clipSel.source)?.grid.bpm)} BPM → {bpmText(clipSel.keepTempo ? app.srcInfo(clipSel.source)?.grid.bpm : ch.targetBpm)} BPM
              {#if lay.warnStretch}<span class="pill warn">starke Tempo-Änderung ({Math.round((lay.ratio - 1) * 100)} %)</span>{/if}</span></div>
          <div class="controls">
            <div class="group"><span class="muted small">Anfang</span>
              <button class="btn icon" onclick={() => apply(b => setClipBounds(b, clipSel.id, clipSel.startBeat - 4, clipSel.endBeat))}>−</button>
              <button class="btn icon" onclick={() => apply(b => setClipBounds(b, clipSel.id, clipSel.startBeat + 4, clipSel.endBeat))} disabled={clipSel.endBeat - clipSel.startBeat <= 4}>+</button>
              <span class="muted small">Ende</span>
              <button class="btn icon" onclick={() => apply(b => setClipBounds(b, clipSel.id, clipSel.startBeat, clipSel.endBeat - 4))} disabled={clipSel.endBeat - clipSel.startBeat <= 4}>−</button>
              <button class="btn icon" onclick={() => apply(b => setClipBounds(b, clipSel.id, clipSel.startBeat, clipSel.endBeat + 4))}>+</button>
              <span class="muted small tabular">{(clipSel.endBeat - clipSel.startBeat) / 4} Takte</span>
            </div>
            <label class="check"><input type="checkbox" checked={clipSel.keepTempo} onchange={e => { const v = e.currentTarget.checked; apply(b => setClip(b, clipSel.id, { keepTempo: v })); }} /> Tempo beibehalten</label>
            <label class="group"><span class="muted small">Lautstärke</span>
              <input type="range" min="-12" max="6" step="1" value={clipSel.gainDb} onchange={e => { const v = Number(e.currentTarget.value); apply(b => setClip(b, clipSel.id, { gainDb: v })); }} />
              <span class="tabular small">{clipSel.gainDb > 0 ? '+' : ''}{clipSel.gainDb} dB</span></label>
            <div class="group">
              <button class="btn icon" onclick={() => apply(b => moveClip(b, clipSel.id, clipIndex - 1))} disabled={clipIndex === 0} title="Nach vorne">◀</button>
              <button class="btn icon" onclick={() => apply(b => moveClip(b, clipSel.id, clipIndex + 1))} disabled={clipIndex === ch.clips.length - 1} title="Nach hinten">▶</button>
              <button class="btn danger" onclick={() => apply(b => removeClip(b, clipSel.id))}>Entfernen</button>
            </div>
          </div>
        </div>
      {:else if junction && sel?.kind === 'junction'}
        {@const i = sel.index}
        <div class="insp">
          <div class="head"><b>Übergang</b><span class="muted small">{nameOf(ch.clips[i].source)} → {nameOf(ch.clips[i + 1].source)}</span></div>
          <div class="controls">
            <div class="group">
              <button class="chip" class:on={junction.type === 'crossfade'} onclick={() => apply(b => setTransition(b, i, { type: 'crossfade', beats: junction.beats || 4 }))}>Beat-Überblendung</button>
              <button class="chip" class:on={junction.type === 'cut'} onclick={() => apply(b => setTransition(b, i, { type: 'cut', beats: 0 }))}>Harter Schnitt auf die Eins</button>
            </div>
            {#if junction.type === 'crossfade'}
              <div class="group"><span class="muted small">Länge</span>
                {#each [1, 2, 4, 8, 16] as n}
                  <button class="chip" class:on={junction.beats === n} onclick={() => apply(b => setTransition(b, i, { type: 'crossfade', beats: n }))}>{n} {n === 1 ? 'Schlag' : 'Schläge'}</button>
                {/each}
              </div>
            {/if}
            <div class="group">
              <button class="btn" onclick={() => previewJunction(i)}>▶ Vorhören (Schleife)</button>
              {#if player.looping}<button class="btn ghost" onclick={stopLoop}>Schleife aus</button>{/if}
            </div>
          </div>
        </div>
      {:else if markerSel}
        <div class="insp">
          <div class="head"><b>Abschnitt</b><span class="muted small">ab Takt {markerSel.atBeat / 4 + 1}</span></div>
          <div class="controls">
            <input class="input" value={markerSel.name} onchange={e => { const v = e.currentTarget.value; apply(b => updateMarker(b, markerSel.id, { name: v })); }} aria-label="Name" />
            <div class="group">
              {#each ['Einmarsch', 'Teil A', 'Teil B', 'Hebefigur', 'Finale', 'Ausmarsch'] as n}
                <button class="chip" onclick={() => apply(b => updateMarker(b, markerSel.id, { name: n }))}>{n}</button>
              {/each}
            </div>
            <div class="group">
              {#each COLORS as c}<button class="swatch" class:on={markerSel.color === c} style:background={c} aria-label="Farbe" onclick={() => apply(b => updateMarker(b, markerSel.id, { color: c }))}></button>{/each}
            </div>
            <button class="btn danger" onclick={() => { apply(b => removeMarker(b, markerSel.id)); sel = null; }}>Entfernen</button>
          </div>
        </div>
      {:else if effectSel}
        <div class="insp">
          <div class="head"><b>◆ {app.library.snippets.find(s => s.id === effectSel.snippetId)?.name ?? 'Effekt'}</b><span class="muted small">auf Schlag {effectSel.atBeat + 1}</span></div>
          <div class="controls">
            <label class="group"><span class="muted small">Lautstärke</span>
              <input type="range" min="-18" max="6" step="1" value={effectSel.gainDb}
                onchange={e => { const v = Number(e.currentTarget.value); apply(b => ({ ...b, effects: b.effects.map(x => (x.id === effectSel.id ? { ...x, gainDb: v } : x)) })); }} />
              <span class="tabular small">{effectSel.gainDb} dB</span></label>
            <button class="btn danger" onclick={() => { apply(b => removeEffect(b, effectSel.id)); sel = null; }}>Entfernen</button>
          </div>
        </div>
      {:else}
        <div class="insp">
          <div class="head"><b>Choreo</b><span class="muted small">{ch.clips.length} Teile · {L.totalBeats / 4} Takte · {L.totalBeats / 8} Achter</span></div>
          <div class="controls">
            <div class="group"><span class="muted small">Zählung beginnt mit</span>
              <button class="chip" class:on={ch.countOffset === 0} onclick={() => apply(b => ({ ...b, countOffset: 0 }))}>1</button>
              <button class="chip" class:on={ch.countOffset === 4} onclick={() => apply(b => ({ ...b, countOffset: 4 }))}>5 (Auftakt)</button>
            </div>
            <span class="muted small">Tipps: Leertaste = Abspielen · S = Schneiden · M = Marker · Entf = Löschen · Auf der Takt-Leiste ziehen = Takte auswählen · Strg+Mausrad = Zoom</span>
          </div>
        </div>
      {/if}
    </section>
  </div>

  {#if insert}
    <InsertSheet mode={insert} targetBpm={ch.targetBpm} onclose={() => (insert = null)} oninsert={doInsert} oneffect={doEffect} />
  {/if}
  {#if exporting}<ExportSheet choreo={ch} onclose={() => (exporting = false)} />{/if}
{:else}
  <div class="empty"><span class="spinner"></span></div>
{/if}

<style>
  .editor { height: 100%; display: flex; flex-direction: column; min-height: 0; }
  .top { display: flex; align-items: center; gap: 16px; padding: 14px 20px; }
  .title { display: flex; flex-direction: column; }
  .small { font-size: 12px; }
  .grow { flex: 1; }
  .len { display: flex; flex-direction: column; padding: 4px 12px; border-radius: 10px; background: var(--bg-hover); border-left: 3px solid var(--text-tertiary); }
  .len .big { font-size: 18px; font-weight: 700; }
  .len.ok { border-left-color: var(--ok); }
  .len.near { border-left-color: var(--warn); }
  .len.over, .len.under { border-left-color: var(--bad); color: var(--bad); }
  .bpm { display: flex; flex-direction: column; gap: 2px; }
  .bpm .input { width: 76px; height: 30px; }
  .toolbar { display: flex; align-items: center; gap: 6px; padding: 8px 20px 12px; flex-wrap: wrap; }
  .play { width: 36px; height: 36px; border-radius: 50%; background: var(--text); color: var(--bg); padding: 0; }
  .pos { font-size: 13px; color: var(--text-secondary); min-width: 120px; }
  .sep { width: 1px; height: 22px; background: var(--separator); margin: 0 6px; }
  .inspector { flex: 1; min-height: 120px; padding: 16px 20px; background: var(--bg-sidebar); overflow-y: auto; }
  .insp { display: flex; flex-direction: column; gap: 12px; animation: fade-up 150ms var(--ease); }
  .head { display: flex; align-items: baseline; gap: 12px; flex-wrap: wrap; }
  .controls { display: flex; gap: 20px; align-items: center; flex-wrap: wrap; }
  .group { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
  .check { display: flex; gap: 6px; align-items: center; }
  .swatch { width: 22px; height: 22px; border-radius: 50%; border: 2px solid transparent; cursor: pointer; }
  .swatch.on { border-color: var(--text); }
  .danger { color: var(--bad); }
</style>

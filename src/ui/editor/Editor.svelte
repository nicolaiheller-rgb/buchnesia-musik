<script lang="ts">
  import { onMount } from 'svelte';
  import { app } from '../state.svelte';
  import type { Audio, Choreo, ChoreoBody, Item, SourceRef } from '../../core/types';
  import {
    bodyOf, splitAt, clearRange, removeBars, copyRange, paste, itemClip, moveSelection, removeItem, trimItem,
    updateItem, setJoin, addTrack, removeTrack, updateTrack, moveTrack, setTempoChange, removeTempoChange,
    addMarker, updateMarker, removeMarker, saveVersion, DEFAULT_TRANSITION,
  } from '../../core/choreo-ops';
  import { createHistory } from '../../core/history';
  import { layout } from '../../core/layout';
  import { tlBeatToSec, tlSecToBeat, tlTempoAt, tlGrid } from '../../core/timeline';
  import { secToBeat } from '../../core/grid';
  import { autoLevelDb } from '../../core/dsp/render';
  import { evaluateLength } from '../../core/limits';
  import { measuredLength } from '../../core/dsp/silence';
  import { cutSnippet, saveSnippet } from '../../core/snippets';
  import { choreoLimit, exportBlockers } from '../../export/export';
  import { player } from '../../audio/player';
  import { sessionLabel } from '../../core/session';
  import { mmss, bpmText } from '../common/format';
  import Timeline from './Timeline.svelte';
  import InsertSheet from './InsertSheet.svelte';
  import FillSheet from './FillSheet.svelte';
  import { fillNeed, type FillSuggestion } from '../../core/fill';
  import ExportSheet from '../choreo/ExportSheet.svelte';
  import { openChoreo, persistChoreo, renderBody } from '../choreo/service';
  import type { Range, Selection } from './types';

  let { path }: { path: string } = $props();
  const TAG = 'editor';
  const COLORS = ['#e0303a', '#0a84ff', '#30d158', '#ff9f0a', '#bf5af2', '#64d2ff'];

  let ch = $state<Choreo | null>(null);
  let history = createHistory<ChoreoBody | null>(null);
  let canUndo = $state(false);
  let canRedo = $state(false);
  let ppb = $state(16);
  let playhead = $state(0);
  let range = $state<Range | null>(null);
  let sel = $state<Selection>(null);
  let activeTrack = $state<string | null>(null);
  let rendered = $state<Audio | null>(null);
  let peakDb = $state(-Infinity);
  let rendering = $state(false);
  let playing = $state(false);
  let insert = $state<'snippet' | 'song' | 'effect' | null>(null);
  let exporting = $state(false);
  let filling = $state(false);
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
  const need = $derived(limit ? fillNeed(lengthSec, limit) : null);
  const match = $derived(app.library.settings.loudness?.match ?? true);
  const active = $derived(ch?.tracks.find(t => t.id === activeTrack) ?? ch?.tracks[0]);

  onMount(() => {
    void openChoreo(path).then(c => {
      ch = c;
      activeTrack = c.tracks[0]?.id ?? null;
      history.reset(bodyOf(c));
      scheduleRender(0);
    }).catch(e => app.toast((e as Error).message, 'error'));
    let raf = 0;
    const tick = () => {
      playing = player.playing && player.tag === TAG;
      if (player.tag === TAG && player.playing && ch) playhead = tlSecToBeat(ch, player.position());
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
    const items = ch.tracks.flatMap(t => t.items);
    if ((sel?.kind === 'item' && !items.some(i => i.id === (sel as { id: string }).id))
      || (sel?.kind === 'join' && !items.some(i => i.id === (sel as { itemId: string }).itemId))
      || (sel?.kind === 'marker' && !ch.markers.some(m => m.id === (sel as { id: string }).id))
      || (sel?.kind === 'tempo' && !ch.tempoChanges.some(t => t.atBeat === (sel as { atBeat: number }).atBeat))) sel = null;
    if (!ch.tracks.some(t => t.id === activeTrack)) activeTrack = ch.tracks[0]?.id ?? null;
    if (range) range = { ...range, trackIds: range.trackIds.filter(id => ch!.tracks.some(t => t.id === id)) };
    if (range && !range.trackIds.length) range = null;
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
    if (!rendered || !ch) return;
    ensureLoaded();
    if (player.playing) player.pause();
    else void player.play(tlBeatToSec(ch, playhead));
  }
  function seek(beat: number) {
    playhead = beat;
    if (ch && player.tag === TAG) player.seek(tlBeatToSec(ch, beat));
  }
  function previewJoin(it: Item) {
    if (!ch || !L || !rendered) return;
    const x = it.at;
    ensureLoaded();
    const a = tlBeatToSec(ch, Math.max(0, x - 8)), b = tlBeatToSec(ch, Math.min(L.totalBeats, x + 8));
    player.setLoop(a, b);
    void player.play(a);
  }
  function stopLoop() { player.clearLoop(); }

  // ---------- actions ----------
  const bar = (b: number) => Math.round(b / 4) * 4;
  const trackOf = (itemId: string) => ch?.tracks.find(t => t.items.some(i => i.id === itemId));
  const span = (it: Item) => it.srcEnd - it.srcStart;

  /** Range, or the selected item on its own track. */
  function selectionSpan(): Range | null {
    if (range) return range;
    if (sel?.kind === 'item') {
      const t = trackOf(sel.id);
      const it = t?.items.find(i => i.id === (sel as { id: string }).id);
      if (t && it) return { from: it.at, to: it.at + span(it), trackIds: [t.id] };
    }
    return null;
  }
  function copy(): boolean {
    const r = selectionSpan();
    if (!r || !ch) return false;
    app.clipboard = copyRange($state.snapshot(ch) as Choreo, r.trackIds, r.from, r.to);
    app.toast(`${r.to - r.from >= 4 ? `${(r.to - r.from) / 4} Takte` : `${r.to - r.from} Schläge`} kopiert.`, 'ok');
    return true;
  }
  function cutOut() {
    const r = selectionSpan();
    if (!r || !copy()) return;
    apply(b => clearRange(b, r.trackIds, r.from, r.to));
  }
  function pasteAt(mode: 'insert' | 'overlay') {
    const clip = app.clipboard;
    if (!clip || !active) { app.toast('Nichts in der Zwischenablage. Erst mit Strg+C kopieren.', 'warn'); return; }
    const at = bar(playhead);
    apply(b => paste(b, clip, at, active.id, mode));
    range = { from: at, to: at + clip.lengthBeats, trackIds: ch!.tracks.slice(ch!.tracks.findIndex(t => t.id === active.id)).slice(0, clip.tracks.length).map(t => t.id) };
    sel = null;
    app.toast(mode === 'insert' ? 'Eingefügt – alles danach ist nach hinten gerückt.' : 'Überlagert.', 'ok');
  }
  function split() {
    if (!active) return;
    const ids = range ? range.trackIds : [active.id];
    const at = playhead;
    apply(b => splitAt(b, ids, at));
  }
  function deleteSel() {
    if (range) { const r = range; apply(b => clearRange(b, r.trackIds, r.from, r.to)); return; }
    if (sel?.kind === 'item') { const id = sel.id; apply(b => removeItem(b, id)); }
    else if (sel?.kind === 'marker') { const id = sel.id; apply(b => removeMarker(b, id)); }
    else if (sel?.kind === 'tempo') { const at = sel.atBeat; apply(b => removeTempoChange(b, at)); }
    sel = null;
  }
  function removeRangeBars() {
    if (!range) return;
    const r = range;
    apply(b => removeBars(b, r.from, r.to));
    range = null;
    seek(r.from);
  }
  function doInsert(ref: SourceRef, s: number, e: number) {
    if (!active) return;
    const at = bar(playhead);
    apply(b => paste(b, itemClip(ref, s, e), at, active.id, 'insert'));
    insert = null;
    seek(at + (e - s));
    app.toast('Eingefügt.', 'ok');
    ensureLoaded();
  }
  function doEffect(snippetId: string) {
    const info = app.srcInfo({ kind: 'snippet', id: snippetId });
    if (!info || !ch) return;
    const s = secToBeat(info.grid, 0), e = secToBeat(info.grid, info.durationSec);
    // The effect's first beat lands on the playhead; the lead-in before it plays earlier.
    const lead = Math.max(0, info.grid.downbeat - s) * (tlTempoAt(ch, playhead) / info.grid.bpm);
    const at = Math.max(0, Math.round(playhead) - lead);
    let fx = ch.tracks.find(t => t.name === 'Effekte');
    apply(b => {
      let out = b;
      if (!fx) { out = addTrack(out, 'Effekte'); }
      const target = fx?.id ?? out.tracks[out.tracks.length - 1].id;
      return paste(out, itemClip({ kind: 'snippet', id: snippetId }, s, e, true), at, target, 'overlay');
    });
    insert = null;
  }
  /** Last stretched item on the active track: fills go in front of it, so the ending stays the ending. */
  const lastPart = $derived(active?.items.filter(i => !i.native).at(-1));
  function doFill(f: FillSuggestion, where: 'playhead' | 'beforeLast') {
    if (!active) return;
    const at = where === 'beforeLast' && lastPart ? lastPart.at : bar(playhead);
    apply(b => paste(b, itemClip(f.source, f.srcStart, f.srcEnd), at, active.id, 'insert'));
    seek(at);
    app.toast(`${f.bars} Takte eingefügt.`, 'ok');
  }
  function newMarker() {
    const at = bar(playhead);
    apply(b => addMarker(b, { name: `Teil ${b.markers.length + 1}`, color: COLORS[b.markers.length % COLORS.length], atBeat: at }));
    const m = ch!.markers.find(x => x.atBeat === at);
    if (m) sel = { kind: 'marker', id: m.id };
  }
  function tempoHere() {
    if (!ch) return;
    const at = bar(playhead);
    const cur = tlTempoAt(ch, at);
    const v = prompt(at <= 0 ? 'Grundtempo (BPM):' : `Ab Takt ${at / 4 + 1} neues Tempo (BPM):`, String(cur));
    if (v === null) return;
    const bpm = Number(v.replace(',', '.'));
    if (!Number.isFinite(bpm) || bpm < 40 || bpm > 240) { app.toast('Bitte ein Tempo zwischen 40 und 240 angeben.', 'warn'); return; }
    apply(b => setTempoChange(b, at, bpm));
    if (at > 0) sel = { kind: 'tempo', atBeat: at };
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
    const name = prompt('Name des Schnipsels:', `${ch.name} – Takt ${range.from / 4 + 1}–${range.to / 4}`);
    if (!name) return;
    const s = cutSnippet(rendered, tlGrid(ch), range.from / 4, range.to / 4);
    app.setLibrary(await saveSnippet(app.dir, app.library, { ...s, name, type: 'Marsch' }));
    app.toast(`Schnipsel „${name}“ unter Schnipsel › Marsch gespeichert.`, 'ok');
  }
  function zoom(f: number) { ppb = Math.max(2, Math.min(64, ppb * f)); }
  function trackRemove(id: string) {
    const t = ch?.tracks.find(x => x.id === id);
    if (!t) return;
    if (t.items.length && !confirm(`Spur „${t.name}“ mit ${t.items.length} Teil(en) löschen?`)) return;
    apply(b => removeTrack(b, id));
  }

  function key(e: KeyboardEvent) {
    if (!ch || app.sheet || insert || exporting || filling) return;
    if ((e.target as HTMLElement).closest('input, select, textarea')) return;
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    if (e.key === ' ') { e.preventDefault(); togglePlay(); }
    else if (mod && k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
    else if (mod && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); redo(); }
    else if (mod && k === 'c') { e.preventDefault(); copy(); }
    else if (mod && k === 'x') { e.preventDefault(); cutOut(); }
    else if (mod && k === 'v') { e.preventDefault(); pasteAt(e.shiftKey ? 'overlay' : 'insert'); }
    else if (mod && k === 'a') { e.preventDefault(); range = { from: 0, to: L!.totalBeats, trackIds: ch.tracks.map(t => t.id) }; }
    else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); if (e.shiftKey && range) removeRangeBars(); else deleteSel(); }
    else if (k === 's' && !mod) { e.preventDefault(); split(); }
    else if (k === 'm' && !mod) { e.preventDefault(); newMarker(); }
    else if (e.key === 'Escape') { sel = null; range = null; stopLoop(); }
    else if (e.key === 'Home') { seek(0); }
  }

  const itemSel = $derived.by(() => {
    if (sel?.kind !== 'item' || !ch) return undefined;
    const id = sel.id;
    return ch.tracks.flatMap(t => t.items).find(i => i.id === id);
  });
  const itemLay = $derived(itemSel && L ? L.tracks.flatMap(t => t.items).find(i => i.id === itemSel.id) : undefined);
  const joinSel = $derived.by(() => {
    if (sel?.kind !== 'join' || !ch) return undefined;
    const id = sel.itemId;
    const t = ch.tracks.find(x => x.items.some(i => i.id === id));
    const it = t?.items.find(i => i.id === id);
    const prev = t?.items.find(p => p !== it && !p.native && it && p.at + span(p) === it.at);
    return it ? { it, prev } : undefined;
  });
  const markerSel = $derived(sel?.kind === 'marker' && ch ? ch.markers.find(m => m.id === (sel as { id: string }).id) : undefined);
  const tempoSel = $derived(sel?.kind === 'tempo' && ch ? ch.tempoChanges.find(t => t.atBeat === (sel as { atBeat: number }).atBeat) : undefined);
  const nameOf = (r: SourceRef) => { const e = app.entry(r); return e ? ('title' in e ? e.title : e.name) : 'Unbekannt'; };
  const itemCount = $derived(ch ? ch.tracks.reduce((n, t) => n + t.items.length, 0) : 0);
  const beatsText = (n: number) => (n % 4 === 0 ? `${n / 4} ${n === 4 ? 'Takt' : 'Takte'}` : `${n} Schläge`);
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
      {#if need}<button class="btn fill" onclick={() => (filling = true)} title="Passende Teile vorschlagen, um die Mindestlänge zu erreichen">Auffüllen…</button>{/if}
      <label class="bpm">
        <span class="muted small">Tempo</span>
        <input class="input tabular" type="number" min="40" max="240" step="0.5" value={ch.targetBpm}
          onchange={e => { const v = Number(e.currentTarget.value); apply(b => setTempoChange(b, 0, v)); }} aria-label="Ziel-Tempo" />
      </label>
      <div class="grow"></div>
      {#if rendering}<span class="spinner" title="Wird berechnet"></span>{/if}
      {#if peakDb > -0.1}<span class="pill warn" title="Spitzenpegel über 0 dB">Übersteuert</span>{/if}
      <button class="btn" onclick={version}>Als Version speichern</button>
      <button class="btn primary" onclick={() => (exporting = true)} disabled={blockers.length > 0} title={blockers.join('\n')}>⤓ Exportieren</button>
    </header>

    <div class="toolbar">
      <button class="btn play" onclick={togglePlay} disabled={!rendered} aria-label="Abspielen">{playing ? '❚❚' : '▶'}</button>
      <span class="tabular pos">{mmss(tlBeatToSec(ch, playhead))} · Takt {Math.floor(playhead / 4) + 1}</span>
      <div class="sep"></div>
      <button class="btn" onclick={() => (insert = 'song')}>＋ Song-Teil</button>
      <button class="btn" onclick={() => (insert = 'snippet')}>＋ Schnipsel</button>
      <button class="btn" onclick={() => (insert = 'effect')}>◆ Effekt</button>
      <div class="sep"></div>
      <button class="btn" onclick={split} title="An der Abspielposition schneiden (S)">✂ Schneiden</button>
      <button class="btn" onclick={copy} disabled={!range && sel?.kind !== 'item'} title="Kopieren (Strg+C)">Kopieren</button>
      <button class="btn" onclick={cutOut} disabled={!range && sel?.kind !== 'item'} title="Ausschneiden, Lücke bleibt (Strg+X)">Ausschneiden</button>
      <button class="btn" onclick={() => pasteAt('insert')} disabled={!app.clipboard} title="An der Abspielposition einfügen, alles danach rückt nach hinten (Strg+V)">Einfügen</button>
      <button class="btn" onclick={() => pasteAt('overlay')} disabled={!app.clipboard} title="Über das Bestehende legen, nichts verschiebt sich (Strg+Umschalt+V)">Überlagern</button>
      <button class="btn" onclick={deleteSel} disabled={!range && !sel} title="Auswahl leeren, Lücke bleibt (Entf)">⌫ {range ? 'Leeren' : 'Löschen'}</button>
      {#if range}
        <button class="btn" onclick={removeRangeBars} title="Takte auf allen Spuren entfernen und Lücke schließen (Umschalt+Entf)">Takte entfernen</button>
        <button class="btn" onclick={rangeToSnippet}>Als Schnipsel speichern</button>
      {/if}
      <div class="sep"></div>
      <button class="btn" onclick={newMarker} title="Abschnitt markieren (M)">⚑ Marker</button>
      <button class="btn" onclick={tempoHere} title="Tempowechsel ab diesem Takt">♩ Tempo ab hier</button>
      <div class="sep"></div>
      <button class="btn icon" onclick={undo} disabled={!canUndo} title="Rückgängig (Strg+Z)">⟲</button>
      <button class="btn icon" onclick={redo} disabled={!canRedo} title="Wiederholen (Strg+Y)">⟳</button>
      <div class="grow"></div>
      <button class="btn icon" onclick={() => zoom(1 / 1.3)} aria-label="Verkleinern">−</button>
      <button class="btn icon" onclick={() => zoom(1.3)} aria-label="Vergrößern">＋</button>
    </div>

    <Timeline {ch} {L} {ppb} {playhead} {range} {sel} activeTrack={active?.id ?? null}
      onseek={seek} onrange={r => { range = r; if (r) sel = null; }} onselect={s => { sel = s; range = null; }}
      onactive={id => (activeTrack = id)} onzoom={f => zoom(f)}
      onmove={(ids, from, to, db, dt) => {
        apply(b => moveSelection(b, ids, from, to, db, dt));
        if (range) {
          const first = ch!.tracks.findIndex(t => ids.includes(t.id)) + dt;
          range = { from: Math.max(0, from + db), to: Math.max(0, from + db) + (to - from), trackIds: ch!.tracks.slice(Math.max(0, first), Math.max(0, first) + ids.length).map(t => t.id) };
        }
      }}
      ontrim={(id, edge, to) => apply(b => trimItem(b, id, edge, to))}
      ontrack={(id, patch) => apply(b => updateTrack(b, id, patch))}
      ontrackmove={(id, to) => apply(b => moveTrack(b, id, to))}
      ontrackremove={trackRemove}
      onaddtrack={() => { apply(b => addTrack(b)); activeTrack = ch!.tracks[ch!.tracks.length - 1].id; }} />

    <section class="inspector">
      {#if itemSel && itemLay}
        {@const info = app.srcInfo(itemSel.source)}
        {@const auto = autoLevelDb(info, match)}
        {@const t = trackOf(itemSel.id)}
        <div class="insp">
          <div class="head"><b>{itemSel.native ? '◆ ' : ''}{nameOf(itemSel.source)}</b>
            <span class="muted small">{itemSel.source.kind === 'snippet' ? 'Schnipsel' : 'Song'} · auf „{t?.name}“ ·
              {#if itemSel.native}Originaltempo ({bpmText(info?.grid.bpm)} BPM){:else}{bpmText(info?.grid.bpm)} BPM → {bpmText(tlTempoAt(ch, itemSel.at))} BPM{/if}
              {#if itemLay.warnStretch}<span class="pill warn">starke Tempo-Änderung</span>{/if}</span></div>
          <div class="controls">
            {#if !itemSel.native}
              <div class="group"><span class="muted small">Anfang</span>
                <button class="btn icon" onclick={() => apply(b => trimItem(b, itemSel.id, 'start', itemSel.at - 4))} disabled={itemSel.at < 4}>−</button>
                <button class="btn icon" onclick={() => apply(b => trimItem(b, itemSel.id, 'start', itemSel.at + 4))} disabled={span(itemSel) <= 4}>+</button>
                <span class="muted small">Ende</span>
                <button class="btn icon" onclick={() => apply(b => trimItem(b, itemSel.id, 'end', itemSel.at + span(itemSel) - 4))} disabled={span(itemSel) <= 4}>−</button>
                <button class="btn icon" onclick={() => apply(b => trimItem(b, itemSel.id, 'end', itemSel.at + span(itemSel) + 4))}>+</button>
                <span class="muted small tabular">{beatsText(span(itemSel))}</span>
              </div>
            {/if}
            <label class="group"><span class="muted small">Lautstärke</span>
              <input type="range" min="-18" max="6" step="1" value={itemSel.gainDb} onchange={e => { const v = Number(e.currentTarget.value); apply(b => updateItem(b, itemSel.id, { gainDb: v })); }} />
              <span class="tabular small">{itemSel.gainDb > 0 ? '+' : ''}{itemSel.gainDb} dB</span>
              {#if auto !== 0}<span class="pill" title="Automatisch angeglichen (Einstellungen › Lautstärke)">auto {auto > 0 ? '+' : ''}{auto.toFixed(1)} dB</span>{/if}
            </label>
            <div class="group"><span class="muted small">Einblenden</span>
              {#each [0, 1, 2, 4, 8] as n}<button class="chip" class:on={itemSel.fadeIn === n} onclick={() => apply(b => updateItem(b, itemSel.id, { fadeIn: n }))}>{n || 'aus'}</button>{/each}
            </div>
            <div class="group"><span class="muted small">Ausblenden</span>
              {#each [0, 1, 2, 4, 8] as n}<button class="chip" class:on={itemSel.fadeOut === n} onclick={() => apply(b => updateItem(b, itemSel.id, { fadeOut: n }))}>{n || 'aus'}</button>{/each}
            </div>
            <label class="check" title="Spielt in seiner eigenen Geschwindigkeit, z. B. für Effekte und Sprache"><input type="checkbox" checked={itemSel.native} onchange={e => { const v = e.currentTarget.checked; apply(b => updateItem(b, itemSel.id, { native: v })); }} /> Originaltempo</label>
            <button class="btn danger" onclick={() => { apply(b => removeItem(b, itemSel.id)); sel = null; }}>Entfernen</button>
          </div>
        </div>
      {:else if joinSel}
        {@const it = joinSel.it}
        <div class="insp">
          <div class="head"><b>Übergang</b><span class="muted small">{joinSel.prev ? nameOf(joinSel.prev.source) : '…'} → {nameOf(it.source)} · Takt {it.at / 4 + 1}</span></div>
          <div class="controls">
            <div class="group">
              <button class="chip" class:on={it.join.type === 'crossfade'} onclick={() => apply(b => setJoin(b, it.id, { type: 'crossfade', beats: it.join.beats || DEFAULT_TRANSITION.beats }))}>Beat-Überblendung</button>
              <button class="chip" class:on={it.join.type === 'cut'} onclick={() => apply(b => setJoin(b, it.id, { type: 'cut', beats: 0 }))}>Harter Schnitt auf die Eins</button>
            </div>
            {#if it.join.type === 'crossfade'}
              <div class="group"><span class="muted small">Länge</span>
                {#each [1, 2, 4, 8, 16] as n}
                  <button class="chip" class:on={it.join.beats === n} onclick={() => apply(b => setJoin(b, it.id, { type: 'crossfade', beats: n }))}>{n} {n === 1 ? 'Schlag' : 'Schläge'}</button>
                {/each}
              </div>
            {/if}
            <div class="group">
              <button class="btn" onclick={() => previewJoin(it)}>▶ Vorhören (Schleife)</button>
              {#if player.looping}<button class="btn ghost" onclick={stopLoop}>Schleife aus</button>{/if}
            </div>
          </div>
        </div>
      {:else if tempoSel}
        <div class="insp">
          <div class="head"><b>Tempowechsel</b><span class="muted small">ab Takt {tempoSel.atBeat / 4 + 1} · vorher {bpmText(tlTempoAt(ch, tempoSel.atBeat - 0.001))} BPM</span></div>
          <div class="controls">
            <label class="group"><span class="muted small">Neues Tempo</span>
              <input class="input tabular narrow" type="number" min="40" max="240" step="0.5" value={tempoSel.bpm} aria-label="Tempo ab hier"
                onchange={e => { const v = Number(e.currentTarget.value); const at = tempoSel.atBeat; apply(b => setTempoChange(b, at, v)); }} /> BPM</label>
            <span class="muted small">Alles ab hier wird in diesem Tempo abgespielt – der Takt bleibt erhalten.</span>
            <button class="btn danger" onclick={() => { const at = tempoSel.atBeat; apply(b => removeTempoChange(b, at)); sel = null; }}>Entfernen</button>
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
      {:else if range}
        <div class="insp">
          <div class="head"><b>Auswahl</b><span class="muted small">Takt {range.from / 4 + 1}–{range.to / 4} · {beatsText(range.to - range.from)} · {range.trackIds.length} {range.trackIds.length === 1 ? 'Spur' : 'Spuren'}</span></div>
          <span class="muted small">Ziehen verschiebt die Auswahl – auch auf eine andere Spur. Strg+C kopiert, Strg+X schneidet aus (Lücke bleibt), Strg+V fügt an der Abspielposition ein und schiebt alles danach nach hinten. „Takte entfernen“ schließt die Lücke auf allen Spuren.</span>
        </div>
      {:else}
        <div class="insp">
          <div class="head"><b>Choreo</b><span class="muted small">{itemCount} Teile · {ch.tracks.length} {ch.tracks.length === 1 ? 'Spur' : 'Spuren'} · {Math.round(L.totalBeats / 4)} Takte · {Math.round(L.totalBeats / 8)} Achter</span></div>
          <div class="controls">
            <div class="group"><span class="muted small">Zählung beginnt mit</span>
              <button class="chip" class:on={ch.countOffset === 0} onclick={() => apply(b => ({ ...b, countOffset: 0 }))}>1</button>
              <button class="chip" class:on={ch.countOffset === 4} onclick={() => apply(b => ({ ...b, countOffset: 4 }))}>5 (Auftakt)</button>
            </div>
            <span class="muted small">Tipps: Leertaste = Abspielen · S = Schneiden · M = Marker · Auf den Spuren ziehen = Bereich auswählen · Teile mit der Maus auf andere Spuren ziehen · Strg+C / Strg+X / Strg+V · Strg+Mausrad = Zoom · Alt = auf Schläge statt Takte einrasten</span>
          </div>
        </div>
      {/if}
    </section>
  </div>

  {#if insert}
    <InsertSheet mode={insert} targetBpm={tlTempoAt(ch, playhead)} onclose={() => (insert = null)} oninsert={doInsert} oneffect={doEffect} />
  {/if}
  {#if filling && need}
    <FillSheet needSec={need} bpm={tlTempoAt(ch, lastPart?.at ?? playhead)} canBeforeLast={!!lastPart} onclose={() => (filling = false)} oninsert={doFill} />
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
  .fill { border: 1px solid var(--bad); color: var(--bad); }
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
  .narrow { width: 80px; height: 30px; }
</style>

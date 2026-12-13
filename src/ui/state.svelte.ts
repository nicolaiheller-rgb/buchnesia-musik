import type { Dir } from '../storage/dir';
import type { Audio, Category, Library, Snippet, SnippetType, Song, SourceRef } from '../core/types';
import { defaultLibrary, loadLibrary, saveLibrary, rescan } from '../storage/library-store';
import { listChoreos, type ChoreoListEntry } from '../storage/choreo-store';
import { sessionOf } from '../core/session';
import { decodeToAudio } from '../audio/decode';
import { analysisClient } from '../workers/client';
import { player } from '../audio/player';
import { snippetBars } from '../core/snippets';
import { adoptFiles, type ImportCandidate } from '../import/file-import';
import type { SrcInfo } from '../core/layout';

export type Route =
  | { name: 'songs' }
  | { name: 'snippets'; type?: SnippetType }
  | { name: 'choreos'; category: Category }
  | { name: 'choreo'; path: string }
  | { name: 'editor'; path: string }
  | { name: 'settings' };

export type Sheet =
  | { name: 'import'; candidates: ImportCandidate[]; as: 'song' | 'snippet'; snippetType?: SnippetType; bpmHints?: Record<string, number> }
  | { name: 'itunes' }
  | { name: 'grid'; ref: SourceRef }
  | { name: 'newChoreo'; category?: Category }
  | { name: 'cutSnippet'; songId: string; fromBar?: number; toBar?: number }
  | { name: 'editSong'; id: string };

export interface Toast { id: number; text: string; kind: 'info' | 'ok' | 'warn' | 'error' }

export type SortKey = 'title' | 'artist' | 'bpm' | 'added' | 'duration';

const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

class AppState {
  dir = $state<Dir | null>(null);
  folderName = $state('');
  library = $state<Library>(defaultLibrary());
  readOnly = $state(false);
  /** Editor clipboard (kept across routines). */
  clipboard = $state.raw<import('../core/choreo-ops').Clipboard | null>(null);
  choreos = $state<ChoreoListEntry[]>([]);
  route = $state<Route>({ name: 'songs' });
  sheet = $state<Sheet | null>(null);
  toasts = $state<Toast[]>([]);
  analysis = $state({ done: 0, total: 0 });
  missing = $state<string[]>([]);
  selectedSongId = $state<string | null>(null);
  nowPlaying = $state<{ title: string; subtitle: string; bpm?: number; ref?: SourceRef } | null>(null);
  currentSession = sessionOf(new Date());

  filters = $state({
    categories: [] as Category[],
    bpm: [60, 200] as [number, number],
    session: 'alle' as number | 'alle',
    query: '',
    sort: 'title' as SortKey,
    desc: false,
  });

  filteredSongs = $derived.by(() => {
    const f = this.filters;
    const q = norm(f.query.trim());
    const out = this.library.songs.filter(s => {
      if (f.categories.length && !s.categories.some(c => f.categories.includes(c))) return false;
      if (s.grid && (s.grid.bpm < f.bpm[0] || s.grid.bpm > f.bpm[1])) return false;
      if (f.session !== 'alle' && s.session !== f.session) return false;
      if (q && !norm(`${s.title} ${s.artist}`).includes(q)) return false;
      return true;
    });
    const dir = f.desc ? -1 : 1;
    const by: Record<SortKey, (a: Song, b: Song) => number> = {
      title: (a, b) => a.title.localeCompare(b.title, 'de'),
      artist: (a, b) => a.artist.localeCompare(b.artist, 'de') || a.title.localeCompare(b.title, 'de'),
      bpm: (a, b) => (a.grid?.bpm ?? 0) - (b.grid?.bpm ?? 0),
      added: (a, b) => a.addedAt.localeCompare(b.addedAt),
      duration: (a, b) => a.durationSec - b.durationSec,
    };
    return out.sort((a, b) => by[f.sort](a, b) * dir);
  });

  sessionsInLibrary = $derived([...new Set(this.library.songs.map(s => s.session).filter((x): x is number => x !== undefined))].sort());

  // ---------- persistence ----------
  private saveTimer: ReturnType<typeof setTimeout> | null = null;

  async open(dir: Dir, name: string) {
    const { library, readOnly } = await loadLibrary(dir);
    this.dir = dir;
    this.folderName = name;
    this.library = library;
    this.readOnly = readOnly;
    document.documentElement.dataset.theme = library.settings.theme;
    await this.refreshChoreos();
    await this.checkFiles();
    void this.runAnalysis();
  }

  setLibrary(lib: Library) {
    this.library = lib;
    this.scheduleSave();
  }

  scheduleSave() {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => void this.saveNow(), 500);
  }

  async saveNow() {
    if (this.saveTimer) { clearTimeout(this.saveTimer); this.saveTimer = null; }
    if (!this.dir || this.readOnly) return;
    try {
      await saveLibrary(this.dir, $state.snapshot(this.library) as Library, this.readOnly);
    } catch (e) {
      this.toast(`Speichern fehlgeschlagen: ${(e as Error).message}`, 'error');
    }
  }

  async refreshChoreos() {
    if (this.dir) this.choreos = await listChoreos(this.dir, r => this.srcInfo(r));
  }

  /** Re-reads the folder: registers hand-copied files, marks missing ones. */
  async checkFiles(adopt = false) {
    if (!this.dir) return;
    const r = await rescan(this.dir, this.library);
    this.missing = r.missing;
    if (adopt && r.added.length) {
      const { library, failed } = await adoptFiles(this.dir, this.library, r.added);
      this.setLibrary(library);
      this.toast(`${r.added.length - failed.length} neue Datei(en) übernommen${failed.length ? `, ${failed.length} nicht lesbar` : ''}.`, 'ok');
      void this.runAnalysis();
    } else if (adopt) {
      this.toast('Keine neuen Dateien gefunden.', 'info');
    }
  }

  isMissing(ref: SourceRef): boolean {
    const e = this.entry(ref);
    return !e || this.missing.includes(e.file);
  }

  // ---------- lookup ----------
  entry(ref: SourceRef): Song | Snippet | undefined {
    return ref.kind === 'song' ? this.library.songs.find(s => s.id === ref.id) : this.library.snippets.find(s => s.id === ref.id);
  }

  srcInfo(ref: SourceRef): SrcInfo | undefined {
    const e = this.entry(ref);
    if (!e) return undefined;
    return {
      grid: e.grid ?? { bpm: 120, firstBeatSec: 0, downbeat: 0, countStyle: '8' },
      durationSec: e.durationSec,
      missing: this.missing.includes(e.file),
    };
  }

  updateSong(id: string, patch: Partial<Song>) {
    this.setLibrary({ ...this.library, songs: this.library.songs.map(s => (s.id === id ? { ...s, ...patch } : s)) });
  }

  updateSnippet(id: string, patch: Partial<Snippet>) {
    this.setLibrary({ ...this.library, snippets: this.library.snippets.map(s => (s.id === id ? { ...s, ...patch } : s)) });
  }

  // ---------- audio ----------
  private audioCache = new Map<string, Audio>();
  private peaksCache = new Map<string, Float32Array>();

  async loadAudio(ref: SourceRef): Promise<Audio> {
    const key = `${ref.kind}:${ref.id}`;
    const hit = this.audioCache.get(key);
    if (hit) return hit;
    const e = this.entry(ref);
    if (!e || !this.dir) throw new Error('Quelle nicht gefunden');
    const bytes = await this.dir.readBytes(e.file);
    if (!bytes) throw new Error(`Datei fehlt: ${e.file}`);
    const audio = await decodeToAudio(bytes.buffer as ArrayBuffer, e.file);
    this.audioCache.set(key, audio);
    if (this.audioCache.size > 16) this.audioCache.delete(this.audioCache.keys().next().value!);
    return audio;
  }

  async peaks(ref: SourceRef): Promise<Float32Array | null> {
    const hit = this.peaksCache.get(ref.id);
    if (hit) return hit;
    if (!this.dir) return null;
    const b = await this.dir.readBytes(`.cache/${ref.id}.peaks`);
    if (!b) return null;
    const p = new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4);
    this.peaksCache.set(ref.id, p);
    return p;
  }

  async preview(ref: SourceRef) {
    const e = this.entry(ref);
    if (!e) return;
    try {
      const audio = await this.loadAudio(ref);
      player.setClicks(null);
      player.clearLoop();
      player.load(audio);
      this.nowPlaying = {
        title: 'title' in e ? e.title : e.name,
        subtitle: 'artist' in e ? e.artist : e.type,
        bpm: e.grid?.bpm,
        ref,
      };
      void player.play(0);
    } catch (err) {
      this.toast((err as Error).message, 'error');
    }
  }

  // ---------- analysis queue ----------
  private analysing = false;

  async runAnalysis() {
    if (this.analysing || !this.dir) return;
    this.analysing = true;
    try {
      for (;;) {
        // full analysis for new items; loudness only for items analysed before loudness existed
        const todo = (s: { analysis: string; lufs?: number; file: string }) =>
          !this.missing.includes(s.file) && (s.analysis === 'pending' || (s.analysis === 'done' && s.lufs === undefined));
        const pending: SourceRef[] = [
          ...this.library.songs.filter(todo).map(s => ({ kind: 'song' as const, id: s.id })),
          ...this.library.snippets.filter(todo).map(s => ({ kind: 'snippet' as const, id: s.id })),
        ];
        if (!pending.length) break;
        this.analysis = { done: this.analysis.done, total: this.analysis.done + pending.length };
        const ref = pending[0];
        await this.analyseOne(ref);
        this.analysis = { done: this.analysis.done + 1, total: this.analysis.total };
      }
    } finally {
      this.analysing = false;
      this.analysis = { done: 0, total: 0 };
    }
  }

  private async analyseOne(ref: SourceRef) {
    try {
      const audio = await this.loadAudio(ref);
      const r = await analysisClient.run(audio);
      const lufs = Number.isFinite(r.lufs) ? Math.round(r.lufs * 10) / 10 : -70;
      const entry = ref.kind === 'song' ? this.library.songs.find(x => x.id === ref.id) : this.library.snippets.find(x => x.id === ref.id);
      if (entry && entry.analysis === 'done') {
        // already analysed (grid may be hand-corrected): only add the loudness
        if (ref.kind === 'song') this.updateSong(ref.id, { lufs });
        else this.updateSnippet(ref.id, { lufs });
        return;
      }
      await this.dir!.writeBytes(`.cache/${ref.id}.peaks`, new Uint8Array(r.peaks.buffer));
      this.peaksCache.set(ref.id, r.peaks);
      if (ref.kind === 'song') {
        const s = this.library.songs.find(x => x.id === ref.id);
        let needsCheck = r.needsCheck;
        if (s?.bpmHint) {
          const h = s.bpmHint, b = r.grid.bpm;
          const close = (x: number) => Math.abs(x - b) <= 2;
          if (!close(h) && !close(h * 2) && !close(h / 2)) needsCheck = true;
        }
        this.updateSong(ref.id, { grid: r.grid, needsCheck, durationSec: r.durationSec, analysis: 'done', tempoVaries: r.tempoVaries, lufs });
      } else {
        this.updateSnippet(ref.id, {
          grid: r.grid, needsCheck: r.needsCheck, durationSec: r.durationSec, analysis: 'done', lufs,
          lengthBars: snippetBars(r.grid, r.durationSec),
        });
      }
    } catch (e) {
      const was = ref.kind === 'song' ? this.library.songs.find(x => x.id === ref.id) : this.library.snippets.find(x => x.id === ref.id);
      if (was?.analysis === 'done') {
        // loudness pass failed: mark as measured (unknown) so the queue does not retry forever
        if (ref.kind === 'song') this.updateSong(ref.id, { lufs: -70 }); else this.updateSnippet(ref.id, { lufs: -70 });
        return;
      }
      if (ref.kind === 'song') this.updateSong(ref.id, { analysis: 'failed', needsCheck: true });
      else this.updateSnippet(ref.id, { analysis: 'failed', needsCheck: true });
      this.toast(`Analyse fehlgeschlagen: ${(e as Error).message}`, 'warn');
    }
  }

  // ---------- toasts ----------
  private toastId = 1;
  toast(text: string, kind: Toast['kind'] = 'info') {
    const id = this.toastId++;
    this.toasts = [...this.toasts, { id, text, kind }];
    setTimeout(() => { this.toasts = this.toasts.filter(t => t.id !== id); }, kind === 'error' ? 7000 : 3500);
  }
}

export const app = new AppState();

<script lang="ts">
  import Sheet from '../common/Sheet.svelte';
  import { app } from '../state.svelte';
  import { parseITunesXml, isProtected, type ITunesLibrary, type ITunesTrack } from '../../import/itunes';
  import { prepareImport } from '../../import/file-import';
  import { FsaDir } from '../../storage/fsa-dir';
  import { saveHandle, loadHandle, ensurePermission } from '../../storage/handle-persist';
  import { mmss } from '../common/format';

  const XML_KEY = 'buchnesia-itunes-xml';
  let lib = $state<ITunesLibrary | null>(null);
  let media = $state<FileSystemDirectoryHandle | null>(null);
  let mediaOk = $state(false);
  let playlist = $state<string>('');
  let query = $state('');
  let picked = $state<number[]>([]);
  let busy = $state(false);
  let error = $state('');
  let xmlInput = $state<HTMLInputElement>();

  $effect(() => {
    void (async () => {
      const cached = localStorage.getItem(XML_KEY);
      if (cached) { try { lib = parseITunesXml(cached); } catch { localStorage.removeItem(XML_KEY); } }
      const h = await loadHandle('itunesMedia');
      if (h) { media = h; mediaOk = (await ensurePermission(h, 'read', { request: false })) === 'granted'; }
    })();
  });

  async function pickXml(file: File) {
    error = '';
    try {
      const text = await file.text();
      lib = parseITunesXml(text);
      try { localStorage.setItem(XML_KEY, text); } catch { /* too big to cache: pick again next time */ }
      app.setLibrary({ ...app.library, settings: { ...app.library.settings, itunesXmlName: file.name } });
    } catch (e) {
      error = (e as Error).message;
    }
  }

  async function pickMedia() {
    try {
      const h = await (window as any).showDirectoryPicker({ id: 'itunes', mode: 'read', startIn: 'music' });
      await saveHandle(h, 'itunesMedia');
      media = h;
      mediaOk = true;
    } catch { /* cancelled */ }
  }

  async function allowMedia() {
    if (media) mediaOk = (await ensurePermission(media, 'read', { request: true })) === 'granted';
  }

  const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
  const tracks = $derived.by(() => {
    if (!lib) return [] as ITunesTrack[];
    const ids = playlist ? new Set(lib.playlists.find(p => p.name === playlist)?.trackIds ?? []) : null;
    const q = norm(query.trim());
    return lib.tracks.filter(t => (!ids || ids.has(t.id)) && (!q || norm(`${t.title} ${t.artist} ${t.album}`).includes(q)));
  });
  const usable = (t: ITunesTrack) => t.relPath !== null && !isProtected(t);
  const why = (t: ITunesTrack) => (isProtected(t) ? 'Kopiergeschützt (alter iTunes-Kauf)' : t.relPath === null ? 'Liegt nicht im iTunes-Medienordner' : '');

  function toggle(id: number) { picked = picked.includes(id) ? picked.filter(x => x !== id) : [...picked, id]; }
  function all() { picked = [...new Set([...picked, ...tracks.filter(usable).map(t => t.id)])]; }

  async function next() {
    if (!lib || !media) return;
    busy = true;
    error = '';
    try {
      const dir = new FsaDir(media);
      const files: { name: string; bytes: Uint8Array }[] = [];
      const hints: Record<string, number> = {};
      const notFound: string[] = [];
      for (const id of picked) {
        const t = lib.tracks.find(x => x.id === id)!;
        const bytes = await dir.readBytes(t.relPath!);
        if (!bytes) { notFound.push(t.title); continue; }
        const name = t.relPath!.split('/').pop()!;
        files.push({ name, bytes });
        if (t.bpm) hints[name] = t.bpm;
      }
      if (notFound.length) app.toast(`${notFound.length} Datei(en) nicht gefunden – ist der richtige iTunes-Ordner gewählt?`, 'warn');
      if (!files.length) { busy = false; return; }
      const candidates = await prepareImport(files, app.library);
      // Prefer iTunes titles over file names when tags are missing.
      for (const c of candidates) {
        const t = lib.tracks.find(x => x.relPath?.endsWith('/' + c.name) || x.relPath === c.name);
        if (t && (!c.title || c.title === c.name.replace(/\.[^.]+$/, ''))) { c.title = t.title; c.artist = c.artist || t.artist; }
      }
      app.sheet = { name: 'import', candidates, as: 'song', bpmHints: hints };
    } catch (e) {
      error = (e as Error).message;
    } finally {
      busy = false;
    }
  }
</script>

<Sheet title="Aus iTunes holen" width={820} onclose={() => (app.sheet = null)}
  subtitle="Nur die Songs, die du auswählst, werden in den Musikordner kopiert. iTunes selbst wird nicht verändert.">
  {#if !lib || !media || !mediaOk}
    <ol class="steps">
      <li class:done={!!lib}>
        <div>
          <b>Mediathek exportieren</b>
          <p class="muted">In iTunes: <b>Datei → Mediathek → Mediathek exportieren…</b> und die XML-Datei speichern.</p>
        </div>
        <button class="btn" onclick={() => xmlInput?.click()}>{lib ? 'Andere XML wählen…' : 'XML-Datei wählen…'}</button>
        <input bind:this={xmlInput} type="file" accept=".xml" hidden onchange={e => { const f = e.currentTarget.files?.[0]; if (f) void pickXml(f); }} />
      </li>
      <li class:done={!!media && mediaOk}>
        <div>
          <b>iTunes-Medienordner freigeben</b>
          <p class="muted">Einmalig, nur zum Lesen. Meist <b>Musik\iTunes\iTunes Media</b>.</p>
        </div>
        {#if media && !mediaOk}
          <button class="btn" onclick={allowMedia}>Zugriff erlauben</button>
        {:else}
          <button class="btn" onclick={pickMedia}>{media ? 'Anderen Ordner…' : 'Ordner wählen…'}</button>
        {/if}
      </li>
    </ol>
    {#if error}<p class="err">{error}</p>{/if}
  {:else}
    <div class="browser">
      <aside>
        <button class="pl" class:on={playlist === ''} onclick={() => (playlist = '')}>Alle Songs</button>
        {#each lib.playlists as p}
          <button class="pl" class:on={playlist === p.name} onclick={() => (playlist = p.name)}>{p.name}</button>
        {/each}
      </aside>
      <section>
        <div class="tools">
          <input class="search" type="search" placeholder="Suchen" bind:value={query} />
          <button class="btn ghost" onclick={all}>Alle auswählen</button>
          {#if picked.length}<button class="btn ghost" onclick={() => (picked = [])}>Auswahl leeren</button>{/if}
        </div>
        <div class="list scroll">
          {#each tracks.slice(0, 500) as t (t.id)}
            <label class="tr" class:dis={!usable(t)} title={why(t)}>
              <input type="checkbox" disabled={!usable(t)} checked={picked.includes(t.id)} onchange={() => toggle(t.id)} />
              <span class="ell">{t.title}</span>
              <span class="ell muted">{t.artist}</span>
              <span class="muted tabular">{t.bpm ?? ''}</span>
              <span class="muted tabular">{mmss(t.totalTimeMs / 1000)}</span>
            </label>
          {/each}
          {#if tracks.length > 500}<p class="muted more">… {tracks.length - 500} weitere – bitte suchen oder Playlist wählen.</p>{/if}
        </div>
      </section>
    </div>
    {#if error}<p class="err">{error}</p>{/if}
  {/if}
  {#snippet footer()}
    {#if lib && media && mediaOk}<span class="muted grow">{picked.length} ausgewählt · Quelle: {app.library.settings.itunesXmlName ?? 'Mediathek.xml'}</span>{/if}
    <button class="btn" onclick={() => (app.sheet = null)}>Abbrechen</button>
    <button class="btn primary" disabled={!picked.length || busy || !mediaOk} onclick={next}>
      {#if busy}<span class="spinner"></span>{/if} Weiter
    </button>
  {/snippet}
</Sheet>

<style>
  .steps { list-style: none; padding: 0; margin: 8px 0 0; display: flex; flex-direction: column; gap: 12px; counter-reset: s; }
  .steps li { display: flex; gap: 16px; align-items: center; justify-content: space-between; padding: 16px; border-radius: 12px; background: var(--bg-hover); counter-increment: s; }
  .steps li > div::before { content: counter(s); display: inline-grid; place-items: center; width: 22px; height: 22px; border-radius: 50%; background: var(--accent); color: white; font-size: 12px; font-weight: 700; margin-right: 10px; float: left; }
  .steps li.done > div::before { content: '✓'; background: var(--ok); }
  .steps p { margin: 4px 0 0 32px; font-size: 13px; }
  .browser { display: grid; grid-template-columns: 180px 1fr; gap: 16px; height: 440px; }
  aside { display: flex; flex-direction: column; gap: 2px; overflow-y: auto; }
  .pl { text-align: left; border: 0; background: none; padding: 7px 10px; border-radius: 6px; cursor: pointer; }
  .pl.on { background: var(--accent-soft); color: var(--accent); }
  section { display: flex; flex-direction: column; min-height: 0; }
  .tools { display: flex; gap: 8px; margin-bottom: 8px; }
  .list { flex: 1; }
  .tr { display: grid; grid-template-columns: 24px 1.5fr 1fr 40px 44px; gap: 10px; align-items: center; height: 34px; padding: 0 6px; border-radius: 6px; cursor: pointer; }
  .tr:hover { background: var(--bg-hover); }
  .tr.dis { opacity: 0.4; cursor: not-allowed; }
  .ell { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .more { padding: 8px; font-size: 13px; }
  .err { color: var(--bad); }
  .grow { flex: 1; font-size: 13px; align-self: center; }
</style>

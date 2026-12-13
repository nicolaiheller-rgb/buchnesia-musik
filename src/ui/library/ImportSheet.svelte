<script lang="ts">
  import Sheet from '../common/Sheet.svelte';
  import { app } from '../state.svelte';
  import { commitImport, type ImportCandidate } from '../../import/file-import';
  import { CATEGORIES, SNIPPET_TYPES, type Category, type SnippetType } from '../../core/types';
  import { sessionLabel } from '../../core/session';
  import { mmss } from '../common/format';

  let { candidates, as, snippetType, bpmHints = {} }: {
    candidates: ImportCandidate[]; as: 'song' | 'snippet'; snippetType?: SnippetType; bpmHints?: Record<string, number>;
  } = $props();

  type Row = { c: ImportCandidate; cat: Category | ''; type: SnippetType; dup: 'skip' | 'replace' | 'keep'; on: boolean };
  let rows = $state<Row[]>(candidates.map(c => ({ c, cat: '', type: snippetType ?? 'Effekte', dup: 'skip', on: !c.rejected })));
  let allCat = $state<Category | ''>('');
  let allType = $state<SnippetType>(snippetType ?? 'Effekte');
  let session = $state(app.currentSession);
  let busy = $state(false);
  const sessions = [app.currentSession - 1, app.currentSession, app.currentSession + 1];

  const count = $derived(rows.filter(r => r.on && !r.c.rejected && !(r.c.duplicateOf && r.dup === 'skip')).length);

  function applyAll() {
    for (const r of rows) { r.cat = allCat; r.type = allType; }
  }

  async function commit() {
    if (!app.dir) return;
    const kind = as; // props are gone once the sheet closes
    const n = count;
    busy = true;
    try {
      const picks = rows.filter(r => r.on && !r.c.rejected).map(r => ({
        c: r.c, as: kind, categories: r.cat ? [r.cat] : [], session: as === 'song' ? session : undefined,
        snippetType: r.type, duplicate: r.dup, bpmHint: bpmHints[r.c.name],
      }));
      const lib = await commitImport(app.dir, app.library, picks);
      app.setLibrary(lib);
      await app.saveNow();
      void app.runAnalysis();
      app.toast(`${n} ${kind === 'song' ? 'Song(s)' : 'Schnipsel'} hinzugefügt. Analyse läuft im Hintergrund.`, 'ok');
      app.route = kind === 'song' ? { name: 'songs' } : { name: 'snippets' };
      app.sheet = null;
    } catch (e) {
      app.toast((e as Error).message, 'error');
    } finally {
      busy = false;
    }
  }
</script>

<Sheet title="{rows.length} {as === 'song' ? (rows.length === 1 ? 'Song' : 'Songs') : 'Schnipsel'} hinzufügen"
  subtitle="Die Dateien werden in deinen Musikordner kopiert. Die Originale bleiben, wo sie sind." width={760}
  onclose={() => (app.sheet = null)}>
  <div class="all">
    {#if as === 'song'}
      <label class="field"><span>Kategorie für alle</span>
        <select class="input" bind:value={allCat} onchange={applyAll}>
          <option value="">– keine –</option>
          {#each CATEGORIES as c}<option value={c}>{c}</option>{/each}
        </select>
      </label>
      <label class="field"><span>Session</span>
        <select class="input" bind:value={session}>
          {#each sessions as s}<option value={s}>{sessionLabel(s)}</option>{/each}
        </select>
      </label>
    {:else}
      <label class="field"><span>Art für alle</span>
        <select class="input" bind:value={allType} onchange={applyAll}>
          {#each SNIPPET_TYPES as t}<option value={t}>{t}</option>{/each}
        </select>
      </label>
    {/if}
  </div>
  <div class="rows">
    {#each rows as r}
      <div class="row" class:off={!r.on || r.c.rejected}>
        <input type="checkbox" bind:checked={r.on} disabled={!!r.c.rejected} aria-label="Übernehmen" />
        <div class="name">
          <span class="t">{r.c.title}</span>
          <span class="muted s">{r.c.artist || r.c.name}</span>
        </div>
        <span class="muted tabular">{r.c.durationSec ? mmss(r.c.durationSec) : ''}</span>
        {#if r.c.rejected}
          <span class="pill bad wrap" title={r.c.rejected}>{r.c.rejected}</span>
        {:else}
          <div class="ctl">
            {#if r.c.duplicateOf}
              <span class="pill warn">Bereits vorhanden</span>
              <select class="input small" bind:value={r.dup} aria-label="Duplikat">
                <option value="skip">Überspringen</option>
                <option value="replace">Ersetzen</option>
                <option value="keep">Beide behalten</option>
              </select>
            {/if}
            {#if as === 'song'}
              <select class="input small" bind:value={r.cat} aria-label="Kategorie">
                <option value="">– Kategorie –</option>
                {#each CATEGORIES as c}<option value={c}>{c}</option>{/each}
              </select>
            {:else}
              <select class="input small" bind:value={r.type} aria-label="Art">
                {#each SNIPPET_TYPES as t}<option value={t}>{t}</option>{/each}
              </select>
            {/if}
          </div>
        {/if}
      </div>
    {/each}
  </div>
  {#snippet footer()}
    <button class="btn" onclick={() => (app.sheet = null)}>Abbrechen</button>
    <button class="btn primary" disabled={!count || busy} onclick={commit}>
      {#if busy}<span class="spinner"></span>{/if} Hinzufügen ({count})
    </button>
  {/snippet}
</Sheet>

<style>
  .all { display: flex; gap: 16px; padding-bottom: 16px; border-bottom: 1px solid var(--separator); margin-bottom: 8px; }
  .all .field { width: 200px; }
  .rows { display: flex; flex-direction: column; }
  .row { display: grid; grid-template-columns: 24px 1fr 48px auto; align-items: center; gap: 12px; padding: 10px 4px; border-bottom: 1px solid var(--separator); }
  .row.off .name { opacity: 0.45; }
  .name { display: flex; flex-direction: column; min-width: 0; }
  .t { font-weight: 550; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .s { font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .ctl { display: flex; gap: 8px; align-items: center; justify-content: flex-end; }
  .small { height: 28px; font-size: 13px; }
  .wrap { white-space: normal; height: auto; padding: 4px 8px; max-width: 280px; line-height: 1.3; }
</style>

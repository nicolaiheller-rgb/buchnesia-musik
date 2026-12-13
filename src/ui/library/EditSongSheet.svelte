<script lang="ts">
  import Sheet from '../common/Sheet.svelte';
  import { app } from '../state.svelte';
  import { CATEGORIES, type Category } from '../../core/types';
  import { sessionLabel } from '../../core/session';

  let { id }: { id: string } = $props();
  const s = app.library.songs.find(x => x.id === id)!;
  let title = $state(s.title);
  let artist = $state(s.artist);
  let cats = $state<Category[]>([...s.categories]);
  let session = $state<number | ''>(s.session ?? '');
  let notes = $state(s.notes);
  const sessions = Array.from({ length: 8 }, (_, i) => app.currentSession - 5 + i);

  const toggle = (c: Category) => (cats = cats.includes(c) ? cats.filter(x => x !== c) : [...cats, c]);
  function save() {
    app.updateSong(id, { title: title.trim() || s.title, artist: artist.trim(), categories: cats, session: session === '' ? undefined : session, notes });
    app.sheet = null;
  }
</script>

<Sheet title="Song bearbeiten" width={480} onclose={() => (app.sheet = null)}>
  <div class="form">
    <label class="field"><span>Titel</span><input class="input" bind:value={title} /></label>
    <label class="field"><span>Interpret</span><input class="input" bind:value={artist} /></label>
    <div class="field"><span>Kategorien</span>
      <div class="chips">
        {#each CATEGORIES as c}<button class="chip" class:on={cats.includes(c)} onclick={() => toggle(c)}><span class="dot {c}"></span>{c}</button>{/each}
      </div>
    </div>
    <label class="field"><span>Session</span>
      <select class="input" bind:value={session}>
        <option value="">– keine –</option>
        {#each sessions as x}<option value={x}>{sessionLabel(x)}</option>{/each}
      </select>
    </label>
    <label class="field"><span>Notizen</span><textarea class="input area" bind:value={notes}></textarea></label>
    <p class="muted small">Datei: {s.file}</p>
  </div>
  {#snippet footer()}
    <button class="btn" onclick={() => (app.sheet = null)}>Abbrechen</button>
    <button class="btn primary" onclick={save}>Sichern</button>
  {/snippet}
</Sheet>

<style>
  .form { display: flex; flex-direction: column; gap: 14px; }
  .chips { display: flex; gap: 8px; flex-wrap: wrap; }
  .area { height: 80px; padding: 8px 10px; resize: vertical; font: inherit; }
  .small { font-size: 12px; margin: 0; }
</style>

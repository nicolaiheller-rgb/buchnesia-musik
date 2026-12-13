<script lang="ts">
  import { app } from './ui/state.svelte';
  import FolderGate from './ui/shell/FolderGate.svelte';
  import Sidebar from './ui/shell/Sidebar.svelte';
  import PlayerBar from './ui/shell/PlayerBar.svelte';
  import Toasts from './ui/shell/Toasts.svelte';
  import SongList from './ui/library/SongList.svelte';
  import SnippetList from './ui/library/SnippetList.svelte';
  import ImportSheet from './ui/library/ImportSheet.svelte';
  import ITunesSheet from './ui/library/ITunesSheet.svelte';
  import GridSheet from './ui/library/GridSheet.svelte';
  import EditSongSheet from './ui/library/EditSongSheet.svelte';
  import CutSnippetSheet from './ui/library/CutSnippetSheet.svelte';
  import ChoreoList from './ui/choreo/ChoreoList.svelte';
  import ChoreoDetail from './ui/choreo/ChoreoDetail.svelte';
  import NewChoreoSheet from './ui/choreo/NewChoreoSheet.svelte';
  import Editor from './ui/editor/Editor.svelte';
  import Settings from './ui/settings/Settings.svelte';
  import { wantsOpfs } from './storage/opfs-dev';

  const supported = typeof (window as any).showDirectoryPicker === 'function' || wantsOpfs();
  const r = $derived(app.route);
  const s = $derived(app.sheet);
</script>

<svelte:window onbeforeunload={() => { void app.saveNow(); }} />

{#if !supported}
  <div class="unsupported">
    <h1>Buchnesia Musik</h1>
    <p>Bitte öffne Buchnesia Musik in Microsoft Edge oder Google Chrome.</p>
  </div>
{:else if !app.dir}
  <FolderGate />
{:else}
  <div class="shell">
    <div class="main">
      <Sidebar />
      <main>
        {#key JSON.stringify(r)}
          <div class="view">
            {#if r.name === 'songs'}<SongList />
            {:else if r.name === 'snippets'}<SnippetList type={r.type} />
            {:else if r.name === 'choreos'}<ChoreoList category={r.category} />
            {:else if r.name === 'choreo'}<ChoreoDetail path={r.path} />
            {:else if r.name === 'editor'}<Editor path={r.path} />
            {:else if r.name === 'settings'}<Settings />{/if}
          </div>
        {/key}
      </main>
    </div>
    <PlayerBar />
  </div>
  {#if s?.name === 'import'}<ImportSheet candidates={s.candidates} as={s.as} snippetType={s.snippetType} bpmHints={s.bpmHints} />
  {:else if s?.name === 'itunes'}<ITunesSheet />
  {:else if s?.name === 'grid'}<GridSheet ref={s.ref} />
  {:else if s?.name === 'newChoreo'}<NewChoreoSheet category={s.category} />
  {:else if s?.name === 'cutSnippet'}<CutSnippetSheet songId={s.songId} fromBar={s.fromBar} toBar={s.toBar} />
  {:else if s?.name === 'editSong'}<EditSongSheet id={s.id} />{/if}
  <Toasts />
{/if}

<style>
  .shell { height: 100%; display: flex; flex-direction: column; }
  .main { flex: 1; display: flex; min-height: 0; }
  main { flex: 1; min-width: 0; position: relative; }
  .view { height: 100%; display: flex; flex-direction: column; animation: fade-up 220ms var(--ease); }
  .unsupported { height: 100%; display: grid; place-content: center; text-align: center; gap: 12px; }
</style>

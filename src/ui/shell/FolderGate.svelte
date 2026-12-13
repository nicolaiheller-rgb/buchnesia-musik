<script lang="ts">
  import { onMount } from 'svelte';
  import { app } from '../state.svelte';
  import { FsaDir } from '../../storage/fsa-dir';
  import { saveHandle, loadHandle, ensurePermission } from '../../storage/handle-persist';
  import { initFolder, backupOnLaunch, LibraryCorruptError, latestBackup, LIBRARY_FILE } from '../../storage/library-store';
  import { wantsOpfs, opfsRoot } from '../../storage/opfs-dev';

  let mode = $state<'checking' | 'choose' | 'permission' | 'corrupt' | 'error'>('checking');
  let pending = $state<FileSystemDirectoryHandle | null>(null);
  let message = $state('');

  async function openHandle(h: FileSystemDirectoryHandle) {
    const dir = new FsaDir(h);
    try {
      await initFolder(dir);
      await backupOnLaunch(dir, new Date());
      await app.open(dir, h.name);
    } catch (e) {
      pending = h;
      if (e instanceof LibraryCorruptError) mode = 'corrupt';
      else { message = (e as Error).message; mode = 'error'; }
    }
  }

  onMount(async () => {
    if (wantsOpfs()) return openHandle(await opfsRoot());
    const h = await loadHandle();
    if (!h) { mode = 'choose'; return; }
    const p = await ensurePermission(h, 'readwrite', { request: false });
    if (p === 'granted') await openHandle(h);
    else { pending = h; mode = 'permission'; }
  });

  async function choose() {
    try {
      const h = await (window as any).showDirectoryPicker({ id: 'buchnesia', mode: 'readwrite', startIn: 'documents' });
      await saveHandle(h);
      await openHandle(h);
    } catch (e) {
      if ((e as DOMException).name !== 'AbortError') { message = (e as Error).message; mode = 'error'; }
    }
  }

  async function allow() {
    if (!pending) return;
    const p = await ensurePermission(pending, 'readwrite', { request: true });
    if (p === 'granted') await openHandle(pending);
  }

  async function restore() {
    if (!pending) return;
    const dir = new FsaDir(pending);
    const b = await latestBackup(dir);
    if (!b) { message = 'Keine Sicherung gefunden.'; mode = 'error'; return; }
    await dir.writeText(LIBRARY_FILE, (await dir.readText(b))!);
    await openHandle(pending);
  }
</script>

<div class="gate">
  <div class="panel">
    <div class="logo">♫</div>
    <h1>Buchnesia Musik</h1>
    {#if mode === 'checking'}
      <p class="muted"><span class="spinner"></span></p>
    {:else if mode === 'choose'}
      <p class="muted">Wähle einen Ordner für die Tanzmusik, z. B. <b>Dokumente\Buchnesia Musik</b>.
        Darin legt die App Songs, Schnipsel und Choreos ab. Deine iTunes-Mediathek bleibt unberührt.</p>
      <button class="btn primary large" onclick={choose}>Musikordner wählen</button>
    {:else if mode === 'permission'}
      <p class="muted">Der Browser fragt nach dem Neustart noch einmal, ob die App auf den Ordner
        <b>„{pending?.name}“</b> zugreifen darf.</p>
      <button class="btn primary large" onclick={allow}>Zugriff erlauben</button>
      <button class="btn ghost" onclick={choose}>Anderen Ordner wählen</button>
    {:else if mode === 'corrupt'}
      <p class="muted">Die Datei <b>buchnesia.json</b> ist beschädigt. Die letzte automatische Sicherung kann wiederhergestellt werden.</p>
      <button class="btn primary large" onclick={restore}>Letzte Sicherung wiederherstellen</button>
    {:else}
      <p class="muted">{message}</p>
      <button class="btn primary large" onclick={choose}>Musikordner wählen</button>
    {/if}
  </div>
</div>

<style>
  .gate { height: 100%; display: flex; align-items: center; justify-content: center;
    background: radial-gradient(ellipse at top, color-mix(in srgb, var(--accent) 22%, transparent), transparent 60%), var(--bg); }
  .panel { max-width: 440px; text-align: center; display: flex; flex-direction: column; align-items: center; gap: 16px; animation: fade-up 300ms var(--ease); }
  .logo { width: 76px; height: 76px; border-radius: 20px; display: grid; place-items: center; font-size: 38px; color: white;
    background: linear-gradient(145deg, var(--accent), #8a1520); box-shadow: 0 12px 30px color-mix(in srgb, var(--accent) 40%, transparent); }
  p { line-height: 1.5; margin: 0; }
</style>

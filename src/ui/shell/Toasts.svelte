<script lang="ts">
  import { app } from '../state.svelte';
</script>

<div class="toasts" aria-live="polite">
  {#each app.toasts as t (t.id)}
    <div class="toast {t.kind}">{t.text}</div>
  {/each}
</div>

<style>
  .toasts { position: fixed; right: 20px; bottom: 96px; display: flex; flex-direction: column; gap: 8px; z-index: 60; }
  .toast {
    background: var(--bg-elevated); border: 1px solid var(--separator); border-left: 3px solid var(--text-secondary);
    padding: 10px 14px; border-radius: 10px; box-shadow: var(--shadow); max-width: 360px; animation: fade-up 200ms var(--ease);
  }
  .ok { border-left-color: var(--ok); }
  .warn { border-left-color: var(--warn); }
  .error { border-left-color: var(--bad); }
</style>

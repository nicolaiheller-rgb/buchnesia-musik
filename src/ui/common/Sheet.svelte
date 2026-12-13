<script lang="ts">
  import type { Snippet } from 'svelte';
  let { title, subtitle = '', width = 560, onclose, children, footer }: {
    title: string; subtitle?: string; width?: number; onclose: () => void; children: Snippet; footer?: Snippet;
  } = $props();
  function key(e: KeyboardEvent) { if (e.key === 'Escape') onclose(); }
</script>

<svelte:window onkeydown={key} />
<div class="backdrop" role="presentation" onclick={e => { if (e.target === e.currentTarget) onclose(); }}>
  <div class="sheet card" style:width="{width}px" role="dialog" aria-modal="true" aria-label={title}>
    <header>
      <div>
        <h2>{title}</h2>
        {#if subtitle}<p class="muted">{subtitle}</p>{/if}
      </div>
      <button class="btn ghost icon" aria-label="Schließen" onclick={onclose}>✕</button>
    </header>
    <div class="body scroll">{@render children()}</div>
    {#if footer}<footer>{@render footer()}</footer>{/if}
  </div>
</div>

<style>
  .backdrop {
    position: fixed; inset: 0; z-index: 50; background: rgba(0, 0, 0, 0.45);
    display: flex; align-items: center; justify-content: center; padding: 24px;
    backdrop-filter: blur(6px); animation: fade-up 150ms var(--ease);
  }
  .sheet { max-width: 100%; max-height: calc(100vh - 48px); display: flex; flex-direction: column; box-shadow: var(--shadow); animation: pop 200ms var(--ease); }
  header { display: flex; justify-content: space-between; align-items: flex-start; padding: 20px 20px 12px; gap: 16px; }
  header p { margin: 4px 0 0; font-size: 13px; }
  .body { padding: 4px 20px 20px; }
  footer { display: flex; justify-content: flex-end; gap: 8px; padding: 14px 20px; border-top: 1px solid var(--separator); }
</style>

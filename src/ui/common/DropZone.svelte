<script lang="ts">
  import type { Snippet } from 'svelte';
  let { ondrop, label, children }: { ondrop: (files: FileList) => void; label: string; children: Snippet } = $props();
  let over = $state(0);
</script>

<div
  class="zone"
  role="region"
  aria-label={label}
  ondragenter={e => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); over++; } }}
  ondragover={e => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); }}
  ondragleave={() => (over = Math.max(0, over - 1))}
  ondrop={e => { e.preventDefault(); over = 0; if (e.dataTransfer?.files.length) ondrop(e.dataTransfer.files); }}
>
  {@render children()}
  {#if over > 0}
    <div class="overlay"><div class="msg">{label}</div></div>
  {/if}
</div>

<style>
  .zone { position: relative; height: 100%; display: flex; flex-direction: column; min-height: 0; }
  .overlay { position: absolute; inset: 8px; border: 2px dashed var(--accent); border-radius: 16px; background: var(--accent-soft);
    display: grid; place-items: center; pointer-events: none; animation: pop 150ms var(--ease); z-index: 5; }
  .msg { font-size: 18px; font-weight: 650; color: var(--accent); }
</style>

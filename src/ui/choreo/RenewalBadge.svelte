<script lang="ts">
  import { renewalStatus, sessionLabel, RENEWAL_LABEL } from '../../core/session';
  import { app } from '../state.svelte';
  let { start, long = false }: { start: number; long?: boolean } = $props();
  const cycle = $derived(app.library.settings.renewalCycle);
  const st = $derived(renewalStatus(start, app.currentSession, cycle));
  const cls = $derived(st === 'neu' ? 'ok' : st === 'letzte' ? 'warn' : 'bad');
</script>

<span class="pill {cls}">● {RENEWAL_LABEL[st] + (long && st !== 'erneuern' ? ` · gültig bis ${sessionLabel(start + cycle - 1)}` : '')}</span>

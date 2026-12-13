<script lang="ts">
  import Sheet from '../common/Sheet.svelte';
  import { app } from '../state.svelte';
  import type { Choreo } from '../../core/types';
  import { exportChoreo, exportBlockers, exportBaseName, choreoLimit } from '../../export/export';
  import { evaluateLength } from '../../core/limits';
  import { measuredLength } from '../../core/dsp/silence';
  import { mp3Client } from '../../workers/client';
  import { renderBody } from './service';
  import { mmss } from '../common/format';

  let { choreo, onclose }: { choreo: Choreo; onclose: () => void } = $props();
  let mp3 = $state(true);
  let wav = $state(false);
  let template = $state(app.library.settings.nameTemplate);
  let phase = $state<'options' | 'working' | 'confirm' | 'done'>('options');
  let files = $state<string[]>([]);
  let warning = $state('');
  let rendered: Awaited<ReturnType<typeof renderBody>> | null = null;

  const blockers = $derived(exportBlockers(choreo, app.library, r => app.isMissing(r)));
  const preview = $derived(exportBaseName(choreo, app.library, template));

  async function start(force = false) {
    phase = 'working';
    try {
      rendered ??= await renderBody(choreo);
      const limit = choreoLimit(choreo, app.library);
      const len = measuredLength(rendered.audio.channels, rendered.audio.sampleRate, limit.measureFrom);
      const st = evaluateLength(len, limit);
      if (!force && (st === 'over' || st === 'under')) {
        warning = st === 'over'
          ? `Die Choreo ist ${mmss(len - (limit.maxSec! + limit.toleranceSec))} zu lang für ${choreo.category} (max. ${mmss(limit.maxSec!)}).`
          : `Die Choreo ist ${mmss(limit.minSec! - limit.toleranceSec - len)} zu kurz für ${choreo.category} (min. ${mmss(limit.minSec!)}).`;
        phase = 'confirm';
        return;
      }
      const r = await exportChoreo(app.dir!, choreo, app.library, rendered.audio, { mp3, wav, template }, (a, t) => mp3Client.encode(a, t));
      files = r.files;
      phase = 'done';
      if (rendered.peakDb > -0.1) app.toast('Achtung: Die Musik übersteuert an manchen Stellen. Lautstärke einzelner Teile senken.', 'warn');
    } catch (e) {
      app.toast((e as Error).message, 'error');
      phase = 'options';
    }
  }
</script>

<Sheet title="Exportieren · {choreo.name}" width={560} {onclose}>
  {#if blockers.length}
    <div class="block">
      <b>Export nicht möglich:</b>
      <ul>{#each blockers as b}<li>{b}</li>{/each}</ul>
    </div>
  {:else if phase === 'options'}
    <div class="form">
      <div class="field"><span>Format</span>
        <label class="check"><input type="checkbox" bind:checked={mp3} /> MP3 (320 kbps) – für die Turnier-Website</label>
        <label class="check"><input type="checkbox" bind:checked={wav} /> WAV – verlustfrei, zum Archivieren</label>
      </div>
      <label class="field"><span>Dateiname</span><input class="input" bind:value={template} /></label>
      <p class="muted small">Platzhalter: {'{Verein} {Kategorie} {Choreo} {Session} {Version}'}</p>
      <div class="preview"><span class="muted">Vorschau</span><b>{preview}.mp3</b></div>
    </div>
  {:else if phase === 'working'}
    <div class="empty"><span class="spinner"></span><p>Musik wird berechnet und kodiert …</p></div>
  {:else if phase === 'confirm'}
    <div class="block warn"><b>{warning}</b><p>Trotzdem exportieren?</p></div>
  {:else}
    <div class="done">
      <div class="ok">✓</div>
      <p>Gespeichert im Musikordner:</p>
      <ul>{#each files as f}<li class="tabular">{f}</li>{/each}</ul>
      <p class="muted small">Diese MP3 kannst du auf der Website des Ausrichters hochladen.</p>
    </div>
  {/if}
  {#snippet footer()}
    {#if phase === 'done' || blockers.length}
      <button class="btn primary" onclick={onclose}>Fertig</button>
    {:else if phase === 'confirm'}
      <button class="btn" onclick={() => (phase = 'options')}>Abbrechen</button>
      <button class="btn primary" onclick={() => start(true)}>Trotzdem exportieren</button>
    {:else}
      <button class="btn" onclick={onclose}>Abbrechen</button>
      <button class="btn primary" disabled={(!mp3 && !wav) || phase === 'working'} onclick={() => start()}>Exportieren</button>
    {/if}
  {/snippet}
</Sheet>

<style>
  .form { display: flex; flex-direction: column; gap: 14px; }
  .check { display: flex; gap: 8px; align-items: center; padding: 4px 0; }
  .small { font-size: 12px; margin: -6px 0 0; }
  .preview { display: flex; flex-direction: column; gap: 4px; padding: 12px; border-radius: 10px; background: var(--bg-hover); font-size: 13px; word-break: break-all; }
  .block { padding: 14px; border-radius: 10px; background: color-mix(in srgb, var(--bad) 14%, transparent); }
  .block.warn { background: color-mix(in srgb, var(--warn) 16%, transparent); }
  .block ul { margin: 8px 0 0; padding-left: 18px; }
  .done { display: flex; flex-direction: column; align-items: center; text-align: center; gap: 6px; }
  .done ul { list-style: none; padding: 0; margin: 0; font-size: 13px; word-break: break-all; }
  .ok { width: 52px; height: 52px; border-radius: 50%; background: var(--ok); color: white; display: grid; place-items: center; font-size: 26px; animation: pop 250ms var(--ease); }
</style>

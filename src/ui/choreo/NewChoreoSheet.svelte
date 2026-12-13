<script lang="ts">
  import Sheet from '../common/Sheet.svelte';
  import { app } from '../state.svelte';
  import { CATEGORIES, type Category } from '../../core/types';
  import { sessionLabel } from '../../core/session';
  import { newChoreo } from '../../core/choreo-ops';
  import { DEFAULT_BPM, persistChoreo } from './service';

  let { category: initial }: { category?: Category } = $props();
  let name = $state('');
  let category = $state<Category>(initial ?? 'Garde');
  let dancers = $state('');
  let session = $state(app.currentSession);
  let bpm = $state<number>(DEFAULT_BPM[initial ?? 'Garde']);
  let ruleSetId = $state(app.library.settings.activeRuleSetId);
  let bpmTouched = false;
  $effect(() => { if (!bpmTouched) bpm = DEFAULT_BPM[category]; });
  const sessions = [app.currentSession - 1, app.currentSession, app.currentSession + 1];

  async function create() {
    const ch = { ...newChoreo({ name: name.trim(), category, startSession: session, targetBpm: bpm, dancers: dancers.trim() }), ruleSetId };
    const path = await persistChoreo(ch);
    app.sheet = null;
    app.route = { name: 'editor', path };
  }
</script>

<Sheet title="Neue Choreo" width={460} onclose={() => (app.sheet = null)}>
  <div class="form">
    <label class="field"><span>Name</span><input class="input" bind:value={name} placeholder="z. B. Gardetanz" /></label>
    <div class="field"><span>Kategorie</span>
      <div class="chips">{#each CATEGORIES as c}<button class="chip" class:on={category === c} onclick={() => (category = c)}><span class="dot {c}"></span>{c}</button>{/each}</div>
    </div>
    {#if category === 'Tanzmariechen'}
      <label class="field"><span>Tänzerin</span><input class="input" bind:value={dancers} placeholder="Name" /></label>
    {/if}
    <div class="pair">
      <label class="field"><span>Start-Session</span>
        <select class="input" bind:value={session}>{#each sessions as s}<option value={s}>{sessionLabel(s)}</option>{/each}</select>
      </label>
      <label class="field"><span>Ziel-Tempo (BPM)</span>
        <input class="input" type="number" min="60" max="200" bind:value={bpm} oninput={() => (bpmTouched = true)} />
      </label>
    </div>
    <label class="field"><span>Zeitvorgaben</span>
      <select class="input" bind:value={ruleSetId}>
        {#each app.library.settings.ruleSets as r}<option value={r.id}>{r.name}</option>{/each}
      </select>
    </label>
  </div>
  {#snippet footer()}
    <button class="btn" onclick={() => (app.sheet = null)}>Abbrechen</button>
    <button class="btn primary" disabled={!name.trim()} onclick={create}>Anlegen</button>
  {/snippet}
</Sheet>

<style>
  .form { display: flex; flex-direction: column; gap: 14px; }
  .chips { display: flex; gap: 8px; flex-wrap: wrap; }
  .pair { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
</style>

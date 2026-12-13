<script lang="ts">
  import { app } from '../state.svelte';
  import { CATEGORIES, DEFAULT_TEMPLATE, type Settings } from '../../core/types';
  import { defaultRuleSet, type Limit, type RuleSet } from '../../core/limits';
  import { applyTemplate } from '../../core/filenames';
  import { sessionSlug } from '../../core/session';
  import { uid } from '../../core/uid';
  import { forgetHandle } from '../../storage/handle-persist';
  import { mmss, parseMmss } from '../common/format';

  const s = $derived(app.library.settings);
  let ruleId = $state(app.library.settings.activeRuleSetId);
  const rule = $derived(s.ruleSets.find(r => r.id === ruleId) ?? s.ruleSets[0]);

  function set(patch: Partial<Settings>) {
    app.setLibrary({ ...app.library, settings: { ...app.library.settings, ...patch } });
    if (patch.theme) document.documentElement.dataset.theme = patch.theme;
  }
  function setRule(r: RuleSet) { set({ ruleSets: s.ruleSets.map(x => (x.id === r.id ? r : x)) }); }
  function setLimit(cat: (typeof CATEGORIES)[number], patch: Partial<Limit>) {
    const l = { ...rule.limits[cat], ...patch };
    for (const k of ['minSec', 'maxSec'] as const) if (l[k] === undefined) delete l[k];
    setRule({ ...rule, limits: { ...rule.limits, [cat]: l } });
  }
  function addRule(copy?: RuleSet) {
    const r: RuleSet = copy ? { ...structuredClone($state.snapshot(copy) as RuleSet), id: uid(), name: `${copy.name} (Kopie)` } : { ...defaultRuleSet(), id: uid(), name: 'Neue Vorgabe' };
    set({ ruleSets: [...s.ruleSets, r] });
    ruleId = r.id;
  }
  function deleteRule() {
    if (s.ruleSets.length <= 1 || !confirm(`Vorgabe „${rule.name}“ löschen?`)) return;
    const rest = s.ruleSets.filter(r => r.id !== rule.id);
    set({ ruleSets: rest, activeRuleSetId: s.activeRuleSetId === rule.id ? rest[0].id : s.activeRuleSetId });
    ruleId = rest[0].id;
  }
  const sample = $derived(app.choreos.find(e => 'choreo' in e) as { choreo: import('../../core/types').Choreo } | undefined);
  const preview = $derived(applyTemplate(s.nameTemplate, {
    Verein: s.clubName,
    Kategorie: sample?.choreo.category ?? 'Garde',
    Choreo: sample?.choreo.name ?? 'Gardetanz',
    Session: sessionSlug(sample?.choreo.startSession ?? app.currentSession),
    Version: 'v1',
  }));
  const tokens = ['{Verein}', '{Kategorie}', '{Choreo}', '{Session}', '{Version}'];

  async function changeFolder() {
    await app.saveNow();
    await forgetHandle();
    location.reload();
  }
</script>

<div class="page scroll">
  <h1>Einstellungen</h1>

  <section class="card">
    <h3>Allgemein</h3>
    <label class="row"><span>Vereinsname</span><input class="input" value={s.clubName} onchange={e => set({ clubName: e.currentTarget.value })} /></label>
    <div class="row"><span>Erscheinungsbild</span>
      <div class="seg">
        <button class="chip" class:on={s.theme === 'dark'} onclick={() => set({ theme: 'dark' })}>Dunkel</button>
        <button class="chip" class:on={s.theme === 'light'} onclick={() => set({ theme: 'light' })}>Hell</button>
      </div>
    </div>
    <label class="row"><span>Neue Musik alle</span>
      <select class="input narrow" value={s.renewalCycle} onchange={e => set({ renewalCycle: Number(e.currentTarget.value) })}>
        {#each [1, 2, 3, 4] as n}<option value={n}>{n} {n === 1 ? 'Session' : 'Sessions'}</option>{/each}
      </select>
    </label>
  </section>

  <section class="card">
    <h3>Zeitvorgaben</h3>
    <p class="muted">Min./Max. je Kategorie. Leer lassen = keine Grenze. Mehrere Vorgaben möglich, z. B. je Verband oder Turnier.</p>
    <div class="row">
      <select class="input" bind:value={ruleId} aria-label="Vorgabe">
        {#each s.ruleSets as r}<option value={r.id}>{r.name}{r.id === s.activeRuleSetId ? ' (aktiv)' : ''}</option>{/each}
      </select>
      <input class="input" value={rule.name} onchange={e => setRule({ ...rule, name: e.currentTarget.value })} aria-label="Name der Vorgabe" />
      <button class="btn" onclick={() => set({ activeRuleSetId: rule.id })} disabled={rule.id === s.activeRuleSetId}>Als aktiv setzen</button>
      <button class="btn ghost" onclick={() => addRule()}>Neu</button>
      <button class="btn ghost" onclick={() => addRule(rule)}>Duplizieren</button>
      <button class="btn ghost danger" onclick={deleteRule} disabled={s.ruleSets.length <= 1}>Löschen</button>
    </div>
    <div class="limits">
      <span class="th">Kategorie</span><span class="th">Min.</span><span class="th">Max.</span><span class="th">Toleranz (s)</span><span class="th">Zählt ab</span>
      {#each CATEGORIES as c}
        {@const l = rule.limits[c]}
        <span class="cat"><span class="dot {c}"></span>{c}</span>
        <input class="input" placeholder="–:––" aria-label="{c} Minimum" value={l.minSec !== undefined ? mmss(l.minSec) : ''} onchange={e => setLimit(c, { minSec: parseMmss(e.currentTarget.value) })} />
        <input class="input" placeholder="–:––" aria-label="{c} Maximum" value={l.maxSec !== undefined ? mmss(l.maxSec) : ''} onchange={e => setLimit(c, { maxSec: parseMmss(e.currentTarget.value) })} />
        <input class="input" type="number" min="0" max="30" aria-label="{c} Toleranz" value={l.toleranceSec} onchange={e => setLimit(c, { toleranceSec: Number(e.currentTarget.value) || 0 })} />
        <select class="input" aria-label="{c} zählt ab" value={l.measureFrom} onchange={e => setLimit(c, { measureFrom: e.currentTarget.value as Limit['measureFrom'] })}>
          <option value="firstSound">erster Ton</option>
          <option value="fileStart">Dateianfang</option>
        </select>
      {/each}
    </div>
  </section>

  <section class="card">
    <h3>Lautstärke</h3>
    <label class="row"><span>Lautstärke angleichen</span>
      <input type="checkbox" checked={s.loudness.match} onchange={e => set({ loudness: { ...s.loudness, match: e.currentTarget.checked } })} aria-label="Lautstärke angleichen" />
    </label>
    <p class="muted small">Alle Teile klingen gleich laut, und der Export bekommt eine einheitliche Lautheit ohne Übersteuern.</p>
    <label class="row"><span>Export-Lautheit</span>
      <select class="input" value={String(s.loudness.exportLufs)} disabled={!s.loudness.match}
        onchange={e => set({ loudness: { ...s.loudness, exportLufs: Number(e.currentTarget.value) } })} aria-label="Export-Lautheit">
        <option value="-16">Ruhig (−16 LUFS)</option>
        <option value="-14">Standard (−14 LUFS)</option>
        <option value="-11">Laut (−11 LUFS)</option>
        <option value="-9">Sehr laut (−9 LUFS)</option>
      </select>
    </label>
  </section>

  <section class="card">
    <h3>Export</h3>
    <label class="row"><span>Dateiname</span><input class="input wide" value={s.nameTemplate} onchange={e => set({ nameTemplate: e.currentTarget.value || DEFAULT_TEMPLATE })} /></label>
    <div class="row"><span></span>
      <div class="seg">{#each tokens as t}<button class="chip" onclick={() => set({ nameTemplate: `${s.nameTemplate} ${t}`.trim() })}>{t}</button>{/each}
        <button class="chip" onclick={() => set({ nameTemplate: DEFAULT_TEMPLATE })}>Standard</button></div>
    </div>
    <div class="row"><span>Vorschau</span><b class="preview">{preview}.mp3</b></div>
  </section>

  <section class="card">
    <h3>Ordner</h3>
    <div class="row"><span>Musikordner</span><b>{app.folderName}</b></div>
    <div class="row"><span></span>
      <div class="seg">
        <button class="btn" onclick={() => app.checkFiles(true)}>Ordner neu einlesen</button>
        <button class="btn" onclick={() => (app.sheet = { name: 'itunes' })}>iTunes-Import einrichten…</button>
        <button class="btn ghost" onclick={changeFolder}>Anderen Ordner wählen…</button>
      </div>
    </div>
    <p class="muted small">Sicherung: Kopiere einfach den ganzen Musikordner, z. B. auf einen USB-Stick. Die App legt außerdem bei jedem Start eine Sicherung der Bibliothek an (die letzten 10).</p>
  </section>
</div>

<style>
  .page { height: 100%; padding: 28px 32px 48px; display: flex; flex-direction: column; gap: 20px; max-width: 980px; }
  section { padding: 20px; display: flex; flex-direction: column; gap: 14px; }
  section p { margin: 0; }
  .row { display: grid; grid-template-columns: 160px 1fr; align-items: center; gap: 12px; }
  section > .row:has(select[aria-label='Vorgabe']) { display: flex; flex-wrap: wrap; }
  .row > span { color: var(--text-secondary); font-size: 13px; }
  .narrow { width: 180px; }
  .wide { width: 100%; }
  .seg { display: flex; gap: 8px; flex-wrap: wrap; }
  .limits { display: grid; grid-template-columns: 170px 100px 100px 110px 150px; gap: 8px 12px; align-items: center; }
  .th { font-size: 12px; font-weight: 600; color: var(--text-secondary); }
  .cat { display: flex; gap: 8px; align-items: center; font-weight: 550; }
  .preview { word-break: break-all; }
  .small { font-size: 12px; }
  .danger { color: var(--bad); }
</style>

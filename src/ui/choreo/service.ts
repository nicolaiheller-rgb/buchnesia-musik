import { app } from '../state.svelte';
import { renderClient, sourceKey } from '../../workers/client';
import { usedSources } from '../../core/choreo-ops';
import type { Audio, Choreo, ChoreoBody, SourceRef } from '../../core/types';
import type { SrcInfo } from '../../core/layout';
import { saveChoreo as storeSave, loadChoreo } from '../../storage/choreo-store';

export const DEFAULT_BPM = { Garde: 124, Schautanz: 128, Tanzmariechen: 132 } as const;

export function refsOf(c: ChoreoBody): SourceRef[] {
  const effects = c.effects.map(e => ({ kind: 'snippet' as const, id: e.snippetId }));
  const all = [...usedSources(c), ...effects];
  return all.filter((r, i) => all.findIndex(x => x.kind === r.kind && x.id === r.id) === i);
}

export function infosFor(c: ChoreoBody): Record<string, SrcInfo> {
  const out: Record<string, SrcInfo> = {};
  for (const r of refsOf(c)) {
    const i = app.srcInfo(r);
    if (i) out[sourceKey(r)] = i;
  }
  return out;
}

/** Makes sure every source is decoded and loaded into the render worker, then renders. */
export async function renderBody(c: ChoreoBody): Promise<{ audio: Audio; missing: SourceRef[]; peakDb: number }> {
  for (const r of refsOf(c)) {
    if (renderClient.isLoaded(r) || app.isMissing(r)) continue;
    try {
      await renderClient.setSource(r, await app.loadAudio(r));
    } catch {
      /* rendered as silence and reported as missing */
    }
  }
  return renderClient.render(c, infosFor(c));
}

/** Saves and returns the (possibly moved) path; keeps the route pointing at it. */
export async function persistChoreo(ch: Choreo): Promise<string> {
  const path = await storeSave(app.dir!, ch);
  await app.refreshChoreos();
  return path;
}

export async function openChoreo(path: string): Promise<Choreo> {
  return loadChoreo(app.dir!, path);
}

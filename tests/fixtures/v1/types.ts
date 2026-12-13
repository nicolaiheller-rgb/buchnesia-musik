// Phase-1 routine body, kept only to test that migrated routines render identically.
import type { SourceRef, Transition, Marker, Category } from '../../../src/core/types';
export type { BeatGrid, Audio, SourceRef } from '../../../src/core/types';
export interface Clip { id: string; source: SourceRef; startBeat: number; endBeat: number; keepTempo: boolean; gainDb: number }
export interface EffectHit { id: string; snippetId: string; atBeat: number; gainDb: number }
export interface ChoreoBody {
  name: string; category: Category; dancers: string; startSession: number; targetBpm: number; countOffset: number;
  clips: Clip[]; transitions: Transition[]; effects: EffectHit[]; markers: Marker[];
}

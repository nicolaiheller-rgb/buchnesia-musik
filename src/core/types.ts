export type Category = 'Tanzmariechen' | 'Schautanz' | 'Garde';
export const CATEGORIES: Category[] = ['Tanzmariechen', 'Schautanz', 'Garde'];

import type { RuleSet } from './limits';

export type SnippetType = 'Marsch' | 'Intro' | 'Finale' | 'Effekte' | 'Übergang';
export const SNIPPET_TYPES: SnippetType[] = ['Marsch', 'Intro', 'Finale', 'Effekte', 'Übergang'];

export interface BeatGrid {
  bpm: number;
  firstBeatSec: number;
  /** Which of the first four beats is the "1" of a bar. */
  downbeat: 0 | 1 | 2 | 3;
  countStyle: '8' | '6/8';
}

export type AnalysisState = 'pending' | 'done' | 'failed';

export interface Song {
  id: string;
  file: string;
  title: string;
  artist: string;
  durationSec: number;
  categories: Category[];
  session?: number;
  grid?: BeatGrid;
  analysis: AnalysisState;
  needsCheck: boolean;
  notes: string;
  rating: number;
  addedAt: string;
  /** BPM from iTunes, used as a plausibility hint. */
  bpmHint?: number;
}

export interface Snippet {
  id: string;
  file: string;
  name: string;
  type: SnippetType;
  grid?: BeatGrid;
  lengthBars: number;
  sourceSongId?: string;
  durationSec: number;
  analysis: AnalysisState;
  needsCheck: boolean;
}

export interface Settings {
  clubName: string;
  renewalCycle: number;
  ruleSets: RuleSet[];
  activeRuleSetId: string;
  nameTemplate: string;
  theme: 'dark' | 'light';
  itunesXmlName?: string;
}

export interface Library {
  schema: number;
  songs: Song[];
  snippets: Snippet[];
  settings: Settings;
}

export const AUDIO_EXTENSIONS = ['.mp3', '.m4a', '.aac', '.wav', '.flac', '.ogg'];
export const DEFAULT_TEMPLATE = '{Verein} - {Kategorie} - {Choreo} {Session}';
export const DEFAULT_CLUB = 'Buchnesia Nürnberg';

/** Decoded audio, always stereo; 44100 Hz inside the app. */
export interface Audio {
  sampleRate: number;
  channels: [Float32Array, Float32Array];
  durationSec: number;
}

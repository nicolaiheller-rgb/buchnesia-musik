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
  /** Tempo map: [beat, seconds] pairs, sorted. When present it replaces bpm/firstBeatSec for timing. */
  anchors?: [number, number][];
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
  /** The tempo map is not a straight grid. */
  tempoVaries?: boolean;
  /** Integrated loudness (LUFS). */
  lufs?: number;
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
  lufs?: number;
}

export interface LoudnessSettings { match: boolean; exportLufs: number }

export interface Settings {
  loudness?: LoudnessSettings;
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

export type SourceRef = { kind: 'song' | 'snippet'; id: string };

export type TransitionType = 'crossfade' | 'cut';
/** How an item joins the item that ends exactly where it starts on the same track. */
export interface Transition { type: TransitionType; beats: number }

/** A piece of a source (source beats srcStart..srcEnd) placed on a track at timeline beat `at`. */
export interface Item {
  id: string;
  source: SourceRef;
  srcStart: number;
  srcEnd: number;
  at: number;
  gainDb: number;
  join: Transition;
  /** Fade-in / fade-out length in timeline beats (0 = none). */
  fadeIn: number;
  fadeOut: number;
  /** Plays at its original speed ("Originaltempo"), not stretched to the routine. */
  native: boolean;
}

export interface Track { id: string; name: string; muted: boolean; solo: boolean; gainDb: number; items: Item[] }

/** From `atBeat` (timeline) on, the routine runs at `bpm`. */
export interface TempoChange { atBeat: number; bpm: number }

export interface Marker { id: string; name: string; color: string; atBeat: number }

export interface ChoreoBody {
  name: string;
  category: Category;
  dancers: string;
  startSession: number;
  /** Base tempo of the routine (from beat 0). */
  targetBpm: number;
  ruleSetId?: string;
  limitOverride?: { minSec?: number; maxSec?: number };
  /** Count shift for the count row (4 → the routine starts on "5"). */
  countOffset: number;
  tracks: Track[];
  tempoChanges: TempoChange[];
  markers: Marker[];
}

export interface ChoreoVersion { n: number; savedAt: string; label: string; body: ChoreoBody }

export interface Choreo extends ChoreoBody {
  schema: number;
  id: string;
  createdAt: string;
  updatedAt: string;
  versions: ChoreoVersion[];
}

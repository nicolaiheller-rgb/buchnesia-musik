export type Selection =
  | { kind: 'item'; id: string }
  | { kind: 'join'; itemId: string }
  | { kind: 'marker'; id: string }
  | { kind: 'tempo'; atBeat: number }
  | null;

/** A box selection: beats [from, to) on the given tracks. */
export interface Range { from: number; to: number; trackIds: string[] }

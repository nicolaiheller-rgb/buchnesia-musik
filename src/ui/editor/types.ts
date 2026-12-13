export type Selection =
  | { kind: 'clip'; id: string }
  | { kind: 'junction'; index: number }
  | { kind: 'marker'; id: string }
  | { kind: 'effect'; id: string }
  | null;

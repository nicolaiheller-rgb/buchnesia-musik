export interface History<T> {
  get(): T;
  push(next: T): void;
  undo(): T;
  redo(): T;
  reset(value: T): void;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
}

/** Linear undo/redo stack keeping at most `limit` undo steps. */
export function createHistory<T>(initial: T, limit = 200): History<T> {
  let past: T[] = [];
  let present = initial;
  let future: T[] = [];
  return {
    get: () => present,
    push(next: T) {
      past.push(present);
      if (past.length > limit) past = past.slice(past.length - limit);
      present = next;
      future = [];
    },
    undo() {
      if (past.length) { future.push(present); present = past.pop()!; }
      return present;
    },
    redo() {
      if (future.length) { past.push(present); present = future.pop()!; }
      return present;
    },
    reset(value: T) { past = []; future = []; present = value; },
    get canUndo() { return past.length > 0; },
    get canRedo() { return future.length > 0; },
  };
}

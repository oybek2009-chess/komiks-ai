// Undo/redo of the comic editor: a stack of project snapshots (strings: the pages' structure with
// image ids, never the image blobs). push(state) records the state before an edit and clears redo;
// undo(current) / redo(current) return the state to restore (null when there is none) and keep
// `current` for the way back. At most `max` undo steps are kept (the oldest are dropped).
export const HISTORY_MAX = 50;

export function createHistory(max = HISTORY_MAX) {
  const past = [];
  let future = [];
  return {
    push(state) {
      past.push(state);
      if (past.length > max) past.splice(0, past.length - max);
      future = [];
    },
    undo(current) {
      if (!past.length) return null;
      future.push(current);
      return past.pop();
    },
    redo(current) {
      if (!future.length) return null;
      past.push(current);
      return future.pop();
    },
    canUndo: () => past.length > 0,
    canRedo: () => future.length > 0,
    clear() { past.length = 0; future = []; },
  };
}

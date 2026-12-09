/*
  Undo history: the app's state as one string per step, and the rules that make undo feel right.

  The app says what a step is (`snapshot`, usually `JSON.stringify` of the fields a person
  edits) and how to put one back (`apply`, through its one state path, so a restored value the
  controls cannot show is clamped the same way a load is). This keeps the steps and the cursor,
  and gets the parts that are easy to get wrong:

    - a slider drag is one step, not forty: `note()` records once changes stop for `quietMs`;
    - putting a step back never records itself as a new one;
    - a change still waiting out the quiet time is recorded before undo, redo or refresh moves
      off it, so undoing straight after an edit undoes that edit rather than losing it and
      stepping past the one before;
    - a state equal to the step on screen is not a step;
    - past `max`, the oldest step goes.

  Nothing is recorded until `reset()` names the first step: an app that loads its first subject
  asynchronously has no starting point before then. The buttons are `historyControls()`; hand
  `onState` to its `setState`.
*/

export interface UndoHistoryState {
  canUndo: boolean;
  canRedo: boolean;
  /** There is more than one step, so going back to the first one changes something. */
  canRefresh: boolean;
}

export interface UndoHistoryOptions {
  /** The state as one string: one step. */
  snapshot(): string;
  /** Put a step back on screen, through the app's one state path (invariant 12). */
  apply(snap: string): void;
  /** How long changes have to stop before they count as one step, ms. Default 350. */
  quietMs?: number;
  /** The most steps kept. Default 60. */
  max?: number;
  /**
   * Asked before each step is recorded: while it answers true nothing is recorded, and a change
   * waiting out the quiet time is dropped. For a new subject on its way, whose in-between states
   * are not steps and which will call `reset()` once it is on screen. Default never.
   */
  paused?(): boolean;
  /** The buttons' state changed: hand it to `historyControls().setState`. */
  onState?(s: UndoHistoryState): void;
  /**
   * Ctrl/Cmd+Z undoes, Ctrl/Cmd+Shift+Z and Ctrl/Cmd+Y redo, on the window. Never while focus is
   * in an input, a textarea or something contenteditable: there Ctrl+Z is the browser undoing
   * the typing, which is what the person means. `enabled` is asked on each key press, for a
   * moment when the design is not on screen. Default off.
   */
  keys?: boolean | { enabled(): boolean };
}

export interface UndoHistory {
  /** Something changed: one step once changes stop for `quietMs` (a slider drag is one step). */
  note(): void;
  /** Record the state now as a step, unless it equals the step on screen (end of a drag, a button). */
  commit(): void;
  undo(): void;
  redo(): void;
  /** Back to the first step; itself a step, so it can be undone (the history buttons' Refresh). */
  toStart(): void;
  /** Start again from the state now, as the only step (a newly loaded subject or project). */
  reset(): void;
  /** Index of the step on screen, or -1 before `reset()`. */
  index(): number;
  /** Replace the current step's snapshot in place (for an async result that belongs to the step just taken). */
  replace(): void;
  state(): UndoHistoryState;
  /** Stops the timer and the keys; nothing is recorded after it. */
  dispose(): void;
}

export function undoHistory(opts: UndoHistoryOptions): UndoHistory {
  const quietMs = opts.quietMs ?? 350;
  const max = Math.max(1, opts.max ?? 60);
  let steps: string[] = [];
  /** The step on screen; -1 until `reset()` names the first one. */
  let at = -1;
  let applying = false;
  let disposed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const state = (): UndoHistoryState => ({
    canUndo: at > 0,
    canRedo: at < steps.length - 1,
    canRefresh: steps.length > 1,
  });
  const emit = () => opts.onState?.(state());
  /** Not a moment to record anything. */
  const holding = () => applying || disposed || at < 0 || !!opts.paused?.();

  function stopTimer() {
    if (timer === undefined) return;
    clearTimeout(timer);
    timer = undefined;
  }

  function commit() {
    stopTimer();
    if (holding()) return;
    const snap = opts.snapshot();
    if (snap === steps[at]) return;
    steps = steps.slice(0, at + 1);
    steps.push(snap);
    if (steps.length > max) steps = steps.slice(steps.length - max);
    at = steps.length - 1;
    emit();
  }

  function note() {
    if (holding()) return;
    stopTimer();
    timer = setTimeout(commit, quietMs);
  }

  /** A change still waiting out the quiet time is a step: record it before moving off it. */
  function flush() {
    if (timer !== undefined) commit();
  }

  function put(snap: string) {
    applying = true;
    try {
      opts.apply(snap);
    } finally {
      applying = false;
    }
    emit();
  }

  function undo() {
    flush();
    if (at <= 0) return;
    at -= 1;
    put(steps[at]!);
  }

  function redo() {
    flush();
    if (at >= steps.length - 1) return;
    at += 1;
    put(steps[at]!);
  }

  function toStart() {
    flush();
    if (steps.length < 2) return;
    // The cursor stays where it is: the first step comes back as a new step after it, so Undo
    // returns to what was on screen before.
    put(steps[0]!);
    commit();
  }

  function reset() {
    stopTimer();
    if (disposed) return;
    steps = [opts.snapshot()];
    at = 0;
    emit();
  }

  const keys = opts.keys;
  const onKeydown = (e: KeyboardEvent) => {
    const target = e.target as HTMLElement | null;
    const tag = target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || target?.isContentEditable) return;
    if (!(e.ctrlKey || e.metaKey)) return;
    if (typeof keys === 'object' && !keys.enabled()) return;
    const k = e.key.toLowerCase();
    if (k === 'z') {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
    } else if (k === 'y') {
      e.preventDefault();
      redo();
    }
  };
  if (keys) window.addEventListener('keydown', onKeydown);

  return {
    note,
    commit,
    undo,
    redo,
    toStart,
    reset,
    index: () => at,
    replace() {
      if (holding()) return;
      steps[at] = opts.snapshot();
      emit();
    },
    state,
    dispose() {
      disposed = true;
      stopTimer();
      if (keys) window.removeEventListener('keydown', onKeydown);
    },
  };
}

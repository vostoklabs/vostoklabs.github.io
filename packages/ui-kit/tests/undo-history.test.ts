/*
  The undo history, without a browser: steps and the cursor, the quiet time, the keys, and that
  nothing is left running after dispose(). Time is the kit's virtual clock (support/clock.ts);
  the window is a stand-in that only keeps listeners.

    pnpm --filter @vostok/ui-kit test
*/
import { installClock } from './support/clock';
import { undoHistory, type UndoHistory, type UndoHistoryOptions, type UndoHistoryState } from '../src/components/undo-history';

let pass = 0;
const fails: string[] = [];
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) pass++;
  else fails.push(name);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok || !detail ? '' : ` (${detail})`}`);
};

const clock = installClock();
const g = globalThis as unknown as Record<string, unknown>;

/* Timers still waiting to fire, so a test can see that none is left behind. */
const live = new Set<unknown>();
{
  const set = g.setTimeout as (fn: () => void, ms?: number) => unknown;
  const clear = g.clearTimeout as (id: unknown) => void;
  g.setTimeout = (fn: () => void, ms?: number) => {
    const id = set(() => {
      live.delete(id);
      fn();
    }, ms);
    live.add(id);
    return id;
  };
  g.clearTimeout = (id: unknown) => {
    live.delete(id);
    clear(id);
  };
}

/* The window: only its keydown listeners. */
const keyListeners = new Set<(e: unknown) => void>();
g.window = {
  addEventListener: (type: string, fn: (e: unknown) => void) => type === 'keydown' && keyListeners.add(fn),
  removeEventListener: (type: string, fn: (e: unknown) => void) => type === 'keydown' && keyListeners.delete(fn),
};
interface Key {
  key: string;
  ctrl?: boolean;
  meta?: boolean;
  shift?: boolean;
  target?: { tagName?: string; isContentEditable?: boolean } | null;
}
function press({ key, ctrl = false, meta = false, shift = false, target = null }: Key) {
  const e = {
    key,
    ctrlKey: ctrl,
    metaKey: meta,
    shiftKey: shift,
    target,
    defaultPrevented: false,
    preventDefault() {
      e.defaultPrevented = true;
    },
  };
  for (const fn of [...keyListeners]) fn(e);
  return e;
}

/**
 * A subject with one number for its state. Its `apply` writes the state in two parts and asks
 * the history to record after each, the way a store subscription would while a step is put
 * back: the history has to ignore both, or the half-written state becomes a step.
 */
function subject(opts: Partial<UndoHistoryOptions> = {}) {
  let n = 0;
  const applied: number[] = [];
  const states: UndoHistoryState[] = [];
  const h: UndoHistory = undoHistory({
    snapshot: () => JSON.stringify({ n }),
    apply: (snap) => {
      n = -1;
      h.commit();
      n = JSON.parse(snap).n;
      h.note();
      applied.push(n);
    },
    onState: (s) => states.push(s),
    ...opts,
  });
  return {
    h,
    applied,
    states,
    get n() {
      return n;
    },
    set(v: number) {
      n = v;
    },
    /** set and commit, one step each. */
    steps(...vs: number[]) {
      for (const v of vs) {
        n = v;
        h.commit();
      }
    },
  };
}
const same = (a: UndoHistoryState, b: UndoHistoryState) => a.canUndo === b.canUndo && a.canRedo === b.canRedo && a.canRefresh === b.canRefresh;
const st = (canUndo: boolean, canRedo: boolean, canRefresh: boolean) => ({ canUndo, canRedo, canRefresh });

/* --------------------------------------------------------------- before the first step */

{
  const s = subject();
  s.set(1);
  s.h.commit();
  s.h.note();
  check('before reset(): commit and note record nothing and start no timer', same(s.h.state(), st(false, false, false)) && live.size === 0 && s.states.length === 0);
  s.h.undo();
  s.h.toStart();
  check('before reset(): undo and toStart do nothing', s.applied.length === 0 && s.n === 1);
  s.h.dispose();
}

/* ---------------------------------------------------- commit, undo, redo, toStart, reset */

{
  const s = subject();
  s.h.reset();
  check('reset(): the state now is the only step', same(s.h.state(), st(false, false, false)) && s.states.length === 1);
  s.h.commit();
  check('commit() of the state on screen is not a step', same(s.h.state(), st(false, false, false)) && s.states.length === 1);
  s.steps(1, 2);
  check('commit() records a step and says so', same(s.h.state(), st(true, false, true)) && same(s.states.at(-1)!, st(true, false, true)));
  s.h.undo();
  check('undo(): the step before comes back, through apply', s.n === 1 && s.applied.at(-1) === 1 && same(s.h.state(), st(true, true, true)));
  s.h.undo();
  check('undo() to the first step', s.n === 0 && same(s.h.state(), st(false, true, true)));
  const before = s.applied.length;
  s.h.undo();
  check('undo() on the first step does nothing', s.n === 0 && s.applied.length === before);
  s.h.redo();
  s.h.redo();
  check('redo() steps forward again', s.n === 2 && same(s.h.state(), st(true, false, true)));
  const atTop = s.applied.length;
  s.h.redo();
  check('redo() on the last step does nothing', s.applied.length === atTop);

  s.h.undo(); // on 1, with 2 ahead
  s.steps(5);
  check('a new step after an undo drops the steps ahead', s.n === 5 && same(s.h.state(), st(true, false, true)));
  s.h.undo();
  check('…so undo goes back to where the new step was made', s.n === 1);
  s.h.redo(); // on 5: steps are 0, 1, 5

  s.h.toStart();
  check('toStart(): the first step comes back', s.n === 0 && s.applied.at(-1) === 0);
  check('…as a step of its own, so it can be undone and nothing is ahead', same(s.h.state(), st(true, false, true)));
  s.h.undo();
  check('undo after toStart(): what was on screen before it', s.n === 5);
  s.h.undo();
  s.h.undo();
  s.h.undo();
  check('the steps before toStart() are all still there', s.n === 0 && same(s.h.state(), st(false, true, true)));
  const onFirst = s.applied.length;
  s.h.toStart();
  check('toStart() on the first step adds no step', same(s.h.state(), st(false, true, true)) && s.applied.length === onFirst + 1);

  s.set(9);
  s.h.reset();
  check('reset(): one step again, the state now', same(s.h.state(), st(false, false, false)) && s.n === 9);
  const applied = s.applied.length;
  s.h.toStart();
  check('toStart() with one step does nothing', s.applied.length === applied && s.n === 9);
  s.h.dispose();
}

/* ------------------------------------------------------------------------------ max */

{
  const s = subject({ max: 3 });
  s.h.reset(); // 0
  s.steps(1, 2, 3, 4);
  let undos = 0;
  while (s.h.state().canUndo) {
    s.h.undo();
    undos++;
  }
  check('max: past it the oldest steps go', undos === 2 && s.n === 2, `${undos} undos to ${s.n}`);
  s.h.redo();
  s.h.redo();
  s.h.toStart();
  check('max: toStart() goes to the oldest step kept', s.n === 2);
  s.h.dispose();
}
{
  const s = subject();
  s.h.reset();
  for (let i = 1; i <= 70; i++) s.steps(i);
  let undos = 0;
  while (s.h.state().canUndo) {
    s.h.undo();
    undos++;
  }
  check('max: 60 steps by default', undos === 59 && s.n === 11, `${undos} undos to ${s.n}`);
  s.h.dispose();
}

/* ----------------------------------------------------------------- ignored while applying */

{
  const s = subject();
  s.h.reset();
  s.steps(1, 2);
  s.h.undo(); // apply calls note() and commit()
  check('putting a step back records nothing and starts no timer', same(s.h.state(), st(true, true, true)) && live.size === 0);
  await clock.advance(1000);
  check('…not even later', same(s.h.state(), st(true, true, true)) && s.n === 1);
  s.h.dispose();
}

/* ---------------------------------------------------------- the quiet time, and flushing */

{
  const s = subject();
  s.h.reset();
  s.set(1);
  s.h.note();
  await clock.advance(100);
  s.set(2);
  s.h.note();
  await clock.advance(100);
  s.set(3);
  s.h.note();
  await clock.advance(349);
  check('note(): nothing recorded until the changes stop for 350 ms', same(s.h.state(), st(false, false, false)) && live.size === 1);
  await clock.advance(1);
  check('…then one step for all of them (a slider drag is one step)', same(s.h.state(), st(true, false, true)) && live.size === 0);
  s.h.undo();
  check('…which one undo takes back', s.n === 0);
  s.h.dispose();
}
{
  const s = subject({ quietMs: 50 });
  s.h.reset();
  s.set(1);
  s.h.note();
  await clock.advance(50);
  check('quietMs sets the quiet time', s.h.state().canUndo);
  s.h.dispose();
}
{
  const s = subject();
  s.h.reset();
  s.steps(1);
  s.set(2);
  s.h.note(); // still waiting when undo is pressed
  s.h.undo();
  check('undo straight after a change undoes that change, not the step before', s.n === 1 && live.size === 0, `on ${s.n}`);
  s.h.redo();
  check('…and redo brings the change back', s.n === 2);
  s.set(3);
  s.h.note();
  s.h.redo();
  check('redo straight after a change records it: nothing is ahead of it', s.n === 3 && same(s.h.state(), st(true, false, true)));
  s.set(4);
  s.h.note();
  s.h.toStart();
  s.h.undo();
  check('toStart straight after a change: undo comes back to the change', s.n === 4, `on ${s.n}`);
  s.h.dispose();
}

/* ---------------------------------------------------------------------------- paused */

{
  let paused = false;
  const s = subject({ paused: () => paused });
  s.h.reset();
  s.set(1);
  s.h.note();
  paused = true;
  await clock.advance(350);
  check('paused: a change waiting out the quiet time is dropped', same(s.h.state(), st(false, false, false)));
  s.set(2);
  s.h.note();
  s.h.commit();
  check('paused: note and commit record nothing, and start no timer', same(s.h.state(), st(false, false, false)) && live.size === 0);
  paused = false;
  s.set(3);
  s.h.reset();
  s.set(4);
  s.h.note();
  paused = true;
  s.h.undo();
  check('paused: a flush before undo drops the change too', same(s.h.state(), st(false, false, false)) && s.n === 4 && live.size === 0);
  s.h.dispose();
}

/* ------------------------------------------------------------------------------ keys */

{
  const s = subject();
  check('keys: off by default, nothing listens', keyListeners.size === 0);
  s.h.dispose();
}
{
  let enabled = true;
  const s = subject({ keys: { enabled: () => enabled } });
  check('keys: one listener on the window', keyListeners.size === 1);
  s.h.reset();
  s.steps(1, 2);
  let e = press({ key: 'z', ctrl: true });
  check('Ctrl+Z undoes, and the browser does not', s.n === 1 && e.defaultPrevented);
  e = press({ key: 'Z', ctrl: true, shift: true });
  check('Ctrl+Shift+Z redoes', s.n === 2 && e.defaultPrevented);
  press({ key: 'z', meta: true });
  check('Cmd+Z undoes', s.n === 1);
  e = press({ key: 'y', ctrl: true });
  check('Ctrl+Y redoes', s.n === 2 && e.defaultPrevented);
  e = press({ key: 'z' });
  check('Z alone does nothing', s.n === 2 && !e.defaultPrevented);
  for (const target of [{ tagName: 'INPUT' }, { tagName: 'TEXTAREA' }, { tagName: 'DIV', isContentEditable: true }]) {
    e = press({ key: 'z', ctrl: true, target });
    check(`Ctrl+Z in ${target.isContentEditable ? 'contenteditable' : target.tagName.toLowerCase()} is the browser's own`, s.n === 2 && !e.defaultPrevented);
  }
  e = press({ key: 'z', ctrl: true, target: { tagName: 'BUTTON' } });
  check('Ctrl+Z with a button focused undoes', s.n === 1 && e.defaultPrevented);
  enabled = false;
  e = press({ key: 'z', ctrl: true });
  check('enabled() false: the keys do nothing and are not taken', s.n === 1 && !e.defaultPrevented);
  enabled = true;
  s.h.dispose();
  check('dispose(): the key listener is gone', keyListeners.size === 0);
}
{
  const s = subject({ keys: true });
  s.h.reset();
  s.steps(1);
  press({ key: 'z', ctrl: true });
  check('keys: true listens without asking', s.n === 0);
  s.h.dispose();
}

/* --------------------------------------------------------------------------- dispose */

{
  const s = subject();
  s.h.reset();
  s.set(1);
  s.h.note();
  const told = s.states.length;
  s.h.dispose();
  check('dispose(): the waiting change\'s timer is cleared', live.size === 0);
  await clock.advance(1000);
  check('…and nothing is recorded or reported after it', s.states.length === told && !s.h.state().canUndo);
  s.h.note();
  s.h.commit();
  s.h.reset();
  check('note, commit and reset after dispose() do nothing', live.size === 0 && s.states.length === told && !s.h.state().canUndo);
}

check('no timer callback threw', clock.errors.length === 0, String(clock.errors[0]));

console.log(`\nundo history: ${pass} passed, ${fails.length} failed`);
if (fails.length) process.exit(1);

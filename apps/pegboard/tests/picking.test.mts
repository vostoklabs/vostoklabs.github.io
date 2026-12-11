// Hooks picked on the back and slid, on every accessory: every free spot picked is built, a slide moves
// the same mounts, the screen gets the free spot and the bare body, and Save/Load keeps it all.
import { check, checkPart, done, near, wasm } from './support.mts';
import type { Clip } from '@vostok/pegboard';
import { buildAny } from '../src/geometry/index';
import { ACCESSORIES, freshStates, fromProject, toProject } from '../src/accessories/index';

const SHARED = { bodyColor: '#0a5cd5', fit: 'standard' as const };
const key = (c: Clip) => `${c.u},${c.v}`;
// The app's builds bury no voids now (the mark goes on the file at export), so the seed is the test's.
const build = (a: (typeof ACCESSORIES)[number], s: unknown, board = false) => buildAny(wasm, { ...a.spec(s, SHARED, board), seed: 'test-seed' } as never);

for (const a of ACCESSORIES) {
  for (const hang of ['clips', 'hooks'] as const) {
    const s = { ...a.defaults, hang };
    const name = `${a.id} ${hang}`;
    const auto = build(a, s);
    if (!(a.pickable?.(s) ?? true)) {
      // Its plate is made for its count: picks and slides change nothing, and nothing is offered.
      const tried = build(a, { ...s, hangAt: [{ u: 0, v: 0 }], moveAcross: 5, moveUp: 5 });
      check(JSON.stringify(tried.report.hangers) === JSON.stringify(auto.report.hangers) && auto.report.spots.length === 0, `${name}: nothing to pick`);
      continue;
    }
    check(auto.report.spots.every((c) => !auto.report.hangers.some((h) => key(h) === key(c))), `${name}: free spots are free`);
    // Every spot there is, picked.
    const all = [...auto.report.hangers, ...auto.report.spots];
    const every = build(a, { ...s, hangAt: all });
    check(every.report.hangers.length === all.length && every.report.spots.length === 0, `${name}: every spot picked, every spot built (${every.report.hangers.length} of ${all.length})`);
    checkPart(every, `${name} every spot`);
    // Two of them: exactly those.
    if (all.length >= 3) {
      const two = [all[0]!, all[all.length - 1]!];
      const picked = build(a, { ...s, hangAt: two });
      check(picked.report.hangers.length === 2 && two.every((c) => picked.report.hangers.some((h) => key(h) === key(c))), `${name}: two picked`);
      checkPart(picked, `${name} two picked`);
    }
    // Slid: the engine's own, moved, those still on the back.
    const slid = build(a, { ...s, moveAcross: 4, moveUp: 6 });
    check(slid.report.hangers.every((c) => auto.report.hangers.some((h) => near(h.u + 4, c.u) && near(h.v + 6, c.v))), `${name}: slid 4 across and 6 up`);
    if (slid.report.hangers.length >= 2) checkPart(slid, `${name} slid`);
    // The screen's build: one free spot to draw at each, and the body without its mounts.
    const screen = build(a, s, true);
    check(!!screen.ghost && !!screen.bare && !build(a, s).ghost, `${name}: free spot and bare body on the screen only`);
  }
}

// Save and Load keep the picks and the slides; anything else in their place is dropped.
const states = freshStates();
states.bin.hangAt = [{ u: -20, v: 0 }, { u: 20, v: 40 }];
states.bin.moveAcross = -8;
states.round.moveUp = 11;
states.round.hangAt = [];
const back = fromProject(JSON.parse(JSON.stringify(toProject('bin', states))));
check(JSON.stringify(back.states.bin.hangAt) === JSON.stringify(states.bin.hangAt) && back.states.bin.moveAcross === -8, 'project: the Bin keeps its picks and slide');
check(back.states.round.moveUp === 11 && Array.isArray(back.states.round.hangAt) && back.states.round.hangAt.length === 0, 'project: every hook taken away stays taken away');
const junk = fromProject({ hangAt: 'x', moveUp: 'up', round: { hangAt: [{ u: 'a' }, { u: 1, v: 2 }, null], moveAcross: Infinity } });
check(junk.states.bin.hangAt === null && junk.states.bin.moveUp === 0, 'project: a bad pick list is Auto, a bad slide none');
check(JSON.stringify(junk.states.round.hangAt) === '[{"u":1,"v":2}]' && junk.states.round.moveAcross === 0, 'project: only the good picks are kept');
check(fromProject({ accessory: 'model', model: { model: 'cup#1', back: [0, 0, -1] } }).id === 'model', 'project: My model comes back');
check(fromProject({ model: { back: 'side' } }).states.model.back === null && fromProject({ model: { back: [0, 0, 0] } }).states.model.back === null, 'project: a bad side is the engine\'s');
done('picking');

// My model: the sample pen cup and a file brought in, each hung by its flattest upright side with
// the shared checks every accessory passes; a side the customer chose; a side with no flat room; a
// press on the model naming its side; and rebuilds that hand the WASM heap back.
import { check, checkHeap, checkMark, checkPart, done, near, wasm } from './support.mts';
import { withScope } from '@vostok/manifold';
import { CLIP, type Clip } from '@vostok/pegboard';
import { buildAny } from '../src/geometry/index';
import { MODEL_MISSING, SAMPLE, loadModel, modelFace, type ModelSpec, type Vec3 } from '../src/geometry/model';
import { flattestSide, turnToward } from '../src/model/orient';

const base = (over: Partial<ModelSpec> = {}): ModelSpec => ({ kind: 'model', key: SAMPLE, back: null, hang: 'clips', fit: 'standard', color: [10, 92, 213], seed: 'test-seed', board: false, ...over });
const build = (over: Partial<ModelSpec> = {}) => buildAny(wasm, base(over));

// ---- the sample: hung by its flat back, 70 x 45 x 90 ----------------------------------------------
for (const hang of ['clips', 'hooks'] as const) {
  const b = build({ hang });
  checkPart(b, `sample ${hang}`);
  check(near(b.report.flat!, 70 * 90, 70 * 90 * 0.02), `sample ${hang}: its back is the flat side (${b.report.flat})`);
  check(near(b.report.size[0], 70, 0.1) && near(b.report.size[1], 45, 0.1) && near(b.report.size[2], 90, 0.1), `sample ${hang}: 70 x 45 x 90 (${b.report.size})`);
  check(b.report.spots.length > 0, `sample ${hang}: free spots to pick`);
  check(b.report.spots.every((c) => Math.abs(c.u) + CLIP.w / 2 <= 35 + 1e-6 && c.v + CLIP.h <= 90 + 1e-6), `sample ${hang}: every spot on the back`);
}
checkMark(build(), build({ seed: '' }), 'sample mark');
const screen = build({ board: true });
check(!!screen.board && !!screen.ghost && !!screen.bare, 'sample: board, free spot and bare body for the screen');
check(build().ghost === undefined && build().bare === undefined, 'sample: nothing for the screen in the file build');

// Picked spots and a slide, as on every accessory.
{
  const auto = build();
  const one = auto.report.spots[0]!;
  const picked = build({ place: { at: [auto.report.hangers[0]!, one] } });
  check(picked.report.hangers.length === 2 && picked.report.hangers.some((c) => c.u === one.u && c.v === one.v), 'sample: a picked spot is built');
  checkPart(picked, 'sample picked');
  const slid = build({ place: { shift: [5, 10] } });
  check(slid.report.hangers.every((c) => auto.report.hangers.some((a) => near(a.u + 5, c.u) && near(a.v + 10, c.v))), 'sample: slid 5 across and 10 up');
  checkPart(slid, 'sample slid');
}

// ---- a file brought in: the cup turned a quarter on its side in the file --------------------------
/** A binary STL of a solid. */
function stlOf(solid: any): ArrayBuffer {
  const m = solid.getMesh();
  const n = m.triVerts.length / 3;
  const buf = new ArrayBuffer(84 + n * 50);
  const view = new DataView(buf);
  view.setUint32(80, n, true);
  for (let t = 0; t < n; t++) {
    for (let k = 0; k < 3; k++) {
      const i = m.triVerts[t * 3 + k] * m.numProp;
      for (let a = 0; a < 3; a++) view.setFloat32(84 + t * 50 + 12 + (k * 3 + a) * 4, m.vertProperties[i + a], true);
    }
  }
  return buf;
}
const cup = (build({ board: false }) && withScope((keep) => {
  // The sample as a file: built with no mounts and no mark, turned so its back faces -x and lifted
  // off the origin, as an export from another program would be.
  const plain = buildAny(wasm, base({ seed: '', place: { at: [] } })).parts[0]!;
  const solid = keep(new wasm.Manifold(new wasm.Mesh({ numProp: plain.numProp, vertProperties: plain.vertProperties, triVerts: plain.triVerts })));
  return stlOf(keep(keep(solid.rotate([0, 0, 90])).translate([30, -12, 7])));
}))!;
const info = loadModel(wasm, { kind: 'model-load', key: 'cup#1', name: 'cup.stl', bytes: cup });
check(info.name === 'cup.stl' && info.triangles > 100 && near(Math.max(...info.size), 90, 0.1), `file: read (${info.triangles} triangles)`);
for (const hang of ['clips', 'hooks'] as const) {
  const b = build({ key: 'cup#1', hang });
  checkPart(b, `file ${hang}`);
  check(near(b.report.flat!, 70 * 90, 70 * 90 * 0.02) && near(b.report.size[0], 70, 0.1) && near(b.report.size[1], 45, 0.1), `file ${hang}: turned back onto its flat side (${b.report.size})`);
}
// A press on its back names that side, in the file's own frame: -x.
const face = modelFace(wasm, { kind: 'model-face', key: 'cup#1', back: null, point: [0, 0, 45] });
check(!!face && near(face[0], -1, 1e-3) && near(face[1], 0, 1e-3) && near(face[2], 0, 1e-3), `file: a press on the back is the -x side (${face})`);
// Hung by the side the customer chose, its floor: its height now runs front to back.
const bottom = build({ key: 'cup#1', back: [0, 0, -1] });
check(near(bottom.report.size[1], 90, 0.1) && near(bottom.report.flat!, (Math.PI * 35 * 45) / 2, 60), `file by its floor: 90 deep, the floor flat (${bottom.report.size}, ${bottom.report.flat})`);
// Its small D-shaped floor has room for few clips where the engine's lattice falls; a slide finds
// a place with room for two, and two picked there hang it.
check(bottom.report.hangers.length >= 1, `file by its floor: what there is room for (${bottom.report.hangers.length})`);
let room: { shift: [number, number]; spots: Clip[] } | null = null;
for (let du = -20; du <= 20 && !room; du += 5) {
  for (let dv = -20; dv <= 20 && !room; dv += 5) {
    const r = build({ key: 'cup#1', back: [0, 0, -1], place: { shift: [du, dv] } }).report;
    if (r.hangers.length + r.spots.length >= 2) room = { shift: [du, dv], spots: [...r.hangers, ...r.spots] };
  }
}
check(!!room, 'file by its floor: a slide makes room for two');
if (room) {
  const at = room.spots.slice(0, 2).map((c) => ({ u: c.u - room!.shift[0], v: c.v - room!.shift[1] }));
  checkPart(build({ key: 'cup#1', back: [0, 0, -1], place: { shift: room.shift, at } }), 'file by its floor, two picked');
}
// A curved side has no flat room: no mounts, no spots.
const front = build({ key: 'cup#1', back: [1, 0, 0] });
check(front.report.hangers.length === 0 && front.report.spots.length === 0, `file by its curved front: nothing fits (${front.report.hangers.length}, ${front.report.spots.length})`);
// A file the worker does not hold says so, in the words the screen listens for.
let missing = '';
try {
  build({ key: 'gone#9' });
} catch (e) {
  missing = (e as Error).message;
}
check(missing === MODEL_MISSING, 'a file not loaded: the screen is told to send it');
// A new file replaces the one before it.
loadModel(wasm, { kind: 'model-load', key: 'cup#2', name: 'again.stl', bytes: cup });
let gone = '';
try {
  build({ key: 'cup#1' });
} catch (e) {
  gone = (e as Error).message;
}
check(gone === MODEL_MISSING && build({ key: 'cup#2' }).report.hangers.length >= 2, 'a new file replaces the old one');
// A file with no solid in it says so.
let empty = '';
try {
  loadModel(wasm, { kind: 'model-load', key: 'x', name: 'x.stl', bytes: new ArrayBuffer(84) });
} catch (e) {
  empty = (e as Error).message;
}
check(/no triangles|no solid/i.test(empty), `an empty file: refused in words (${empty})`);

// ---- the turn: the side toward the board, the model's up kept up --------------------------------
const rows = turnToward([1, 0, 0]);
check(near(rows[1][0], 1) && near(rows[2][2], 1), 'turn: an upright side keeps up up');
const det = (r: [Vec3, Vec3, Vec3]) => r[0][0] * (r[1][1] * r[2][2] - r[1][2] * r[2][1]) - r[0][1] * (r[1][0] * r[2][2] - r[1][2] * r[2][0]) + r[0][2] * (r[1][0] * r[2][1] - r[1][1] * r[2][0]);
for (const d of [[1, 0, 0], [0, -1, 0], [0.6, 0.8, 0], [0, 0, 1], [0, 0, -1], [0.3, -0.2, 0.93]] as Vec3[]) check(near(det(turnToward(d)), 1, 1e-9), `turn toward ${d}: a turn, not a mirror`);
// A box whose largest side is its floor still hangs by an upright side.
const slab = withScope((keep) => keep(wasm.Manifold.cube([120, 80, 20])).getMesh());
check(Math.abs(flattestSide(slab.vertProperties, slab.triVerts, slab.numProp).dir[2]) < 0.2, 'a flat slab hangs by an upright side, not its floor');

// ---- rebuilds hand the heap back -----------------------------------------------------------------
const spots: Clip[] = build({ key: 'cup#2' }).report.spots;
checkHeap((i) => build({ key: 'cup#2', board: true, place: { at: spots.slice(0, 2 + (i % 3)) } }), 'heap: picks on a file');
checkHeap((i) => build({ board: true, place: { shift: [i, -i] } }), 'heap: slides on the sample');
done('model');

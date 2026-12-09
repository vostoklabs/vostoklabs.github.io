// The test pieces for a real printer and a real board: the clips in three fits, a clip above the
// bed, built-in hooks (one row, and two rows), the three wall thicknesses at 90 mm tall, 8 and 12 mm
// sections, and a box turned 30 and 40 degrees. Each is the app's own build, with a row of small notches filed into the top of
// its back wall: piece 7 has seven. Packed onto A1 plates in one 3MF, with a key beside it.
//   esbuild scripts/test-pieces.mts --bundle --platform=node --format=esm --external:manifold-3d \
//     --outfile=node_modules/.cache/test-pieces.mjs && node node_modules/.cache/test-pieces.mjs <out dir>
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import Module from 'manifold-3d';
import { decode, makeGrid } from '@vostok/layout';
import { packShelf } from '@vostok/plates';
import { buildThreeMF, type ExportPart } from '@vostok/export';
import { buildBin, lineWall, wallsOf, type BinSpec } from '../src/geometry/build';

const out = process.argv[2];
if (!out) throw new Error('Give the folder to write to.');
mkdirSync(out, { recursive: true });

const wasm: any = await Module();
wasm.setup();

const BASE: BinSpec = {
  width: 60, depth: 20, height: 20, lean: 0, front: 'full', radius: 3, chamfer: 0.6, walls: lineWall(3),
  layout: makeGrid(1, 1), hang: 'clips', fit: 'standard', color: [10, 92, 213], seed: 'vostok-labs/pegboard-studio/2026', board: false,
};

interface Piece { name: string; what: string; check: string; spec: BinSpec }
const PIECES: Piece[] = [
  { name: 'Clips, Snug', what: 'Two clips, the snug fit (5.0 mm gap, 6.1 mm over the barbs).', check: 'Does it go in by hand? Does it hold firm?', spec: { ...BASE, fit: 'snug' } },
  { name: 'Clips, Standard', what: 'The same, standard fit (5.1 mm gap, 5.8 mm barbs).', check: 'Same questions: is this the one that feels right?', spec: { ...BASE, fit: 'standard' } },
  { name: 'Clips, Loose', what: 'The same, loose fit (5.2 mm gap, 5.4 mm barbs).', check: 'Same questions: too loose, or right for an old board?', spec: { ...BASE, fit: 'loose' } },
  { name: 'Clip above the bed', what: 'A narrow part: one clip on the bed, one 20 across and 20 up with a 45 degree underside.', check: 'Did the upper clip print clean, with no droop? Does it snap in like the others?', spec: { ...BASE, width: 30, height: 40 } },
  { name: 'Hooks, bottom row', what: 'Two built-in hooks on the bed (one row).', check: 'Do they drop into the slots and hold? Is the lip strong enough?', spec: { ...BASE, height: 40, hang: 'hooks' } },
  { name: 'Hooks, two rows', what: 'Four built-in hooks: two on the bed and two 40 mm above them, all the same plain hook. The lips of the upper two start in the air, so this one needs supports in the slicer.', check: 'Turn supports on for this piece. Did the upper lips come out clean? Then drop all four hooks in together: does it sit flat and hold?', spec: { ...BASE, height: 60, hang: 'hooks' } },
  { name: 'Walls Thin, 90 mm', what: 'Two sections, dividers 2 lines (0.87 mm), outer walls 1.32.', check: 'Is the divider stiff enough at 90 mm? Any gaps in the walls?', spec: { ...BASE, width: 50, depth: 30, height: 90, walls: lineWall(2), layout: makeGrid(2, 1) } },
  { name: 'Walls Standard, 90 mm', what: 'Dividers 3 lines (1.32 mm), outer walls 1.77.', check: 'The default: stiff enough?', spec: { ...BASE, width: 50, depth: 30, height: 90, walls: lineWall(3), layout: makeGrid(2, 1) } },
  { name: 'Walls Strong, 90 mm', what: 'Dividers 4 lines (1.77 mm), outer walls 2.22.', check: 'Worth the extra plastic?', spec: { ...BASE, width: 50, depth: 30, height: 90, walls: lineWall(4), layout: makeGrid(2, 1) } },
  { name: 'Small sections', what: 'Sections 8 mm and 12 mm wide beside a big one, 40 mm deep.', check: 'Do the 8 and 12 mm sections come out clean, corners round?', spec: { ...BASE, width: 60, depth: 30, height: 40, layout: decode({ v: 1, next: 4, root: ['x', [8, { id: 1, min: { w: 8, d: 8 } }], [12, { id: 2, min: { w: 12, d: 8 } }], [30, 3]] }) } },
  { name: 'Lean 30', what: 'A 30 x 40 mm box turned 30 degrees, its opening toward you; the back stays upright on the board, the room behind and under it solid.', check: 'Did the turned front print with no supports, clean? Is the angle right on the board?', spec: { ...BASE, width: 50, depth: 30, height: 40, lean: 30 } },
  { name: 'Lean 40', what: 'The same box turned 40 degrees: the steepest the app offers.', check: 'Any droop on the front underside? If so, 40 goes.', spec: { ...BASE, width: 50, depth: 30, height: 40, lean: 40 } },
];

/** Notches across the top of the back wall (`top` mm up): piece n has n of them. */
function notched(body: any, n: number, spec: BinSpec, top: number): any {
  const back = wallsOf(spec.walls).back;
  let solid = body;
  const pitch = 3, w = 1.5;
  const x0 = -((n - 1) * pitch) / 2;
  for (let i = 0; i < n; i++) {
    const cut = wasm.Manifold.cube([w, back + 2, 1.2]).translate([x0 + i * pitch - w / 2, -back - 1, top - 1.2]);
    const next = solid.subtract(cut);
    cut.delete();
    if (solid !== body) solid.delete();
    solid = next;
  }
  return solid;
}

const parts: (ExportPart & { w: number; d: number })[] = [];
PIECES.forEach((p, i) => {
  const { parts: built, report } = buildBin(wasm, p.spec);
  const m = built[0]!;
  const body = new wasm.Manifold(new wasm.Mesh({ numProp: m.numProp, vertProperties: m.vertProperties, triVerts: m.triVerts }));
  const marked = notched(body, i + 1, p.spec, report.size[2]);
  const mesh = marked.getMesh();
  const bb = marked.boundingBox();
  marked.delete();
  body.delete();
  // Centred on its own footprint, ready to be placed.
  const P = new Float32Array(mesh.vertProperties.length / mesh.numProp * 3);
  for (let v = 0, o = 0; v < mesh.vertProperties.length; v += mesh.numProp, o += 3) {
    P[o] = mesh.vertProperties[v] - (bb.min[0] + bb.max[0]) / 2;
    P[o + 1] = mesh.vertProperties[v + 1] - (bb.min[1] + bb.max[1]) / 2;
    P[o + 2] = mesh.vertProperties[v + 2];
  }
  parts.push({ name: `${i + 1}. ${p.name}`, positions: P, indices: mesh.triVerts, color: p.spec.color, group: `${i + 1}. ${p.name}`, w: bb.max[0] - bb.min[0], d: bb.max[1] - bb.min[1] });
  console.log(`${i + 1}. ${p.name}: ${(bb.max[0] - bb.min[0]).toFixed(1)} × ${(bb.max[1] - bb.min[1]).toFixed(1)} × ${(bb.max[2] - bb.min[2]).toFixed(1)} mm, ${[report.hooks ? `${report.hooks} hooks` : '', report.clips ? `${report.clips} clips` : ''].filter(Boolean).join(' and ')}, fit ${report.fit}`);
});

const PLATE: [number, number] = [256, 256];
const placed = packShelf(parts.map((p) => ({ w: p.w, d: p.d })), { plate: PLATE, gap: 8 });
const file = buildThreeMF(
  parts.map((p, i) => {
    const at = placed[i]!;
    const pos = new Float32Array(p.positions);
    for (let v = 0; v < pos.length; v += 3) { pos[v] += at.x + p.w / 2; pos[v + 1] += at.y + p.d / 2; }
    return { name: p.name, positions: pos, indices: p.indices, color: p.color, group: p.group, plate: at.plate + 1 };
  }),
  { title: 'Pegboard Studio test pieces', generator: 'pegboard', application: 'Vostok Labs Pegboard Studio', plateSize: PLATE },
);
writeFileSync(join(out, 'pegboard-test-pieces.3mf'), file);
const plates = Math.max(...placed.map((p) => p.plate)) + 1;
console.log(`wrote pegboard-test-pieces.3mf: ${parts.length} pieces on ${plates} A1 plate${plates > 1 ? 's' : ''}`);

const key = [
  '# Pegboard Studio test pieces (M2)',
  '',
  `Built ${new Date().toISOString().slice(0, 10)} by the app's own engine. ${parts.length} pieces on ${plates} A1 plate${plates > 1 ? 's' : ''},`,
  'Bambu standard profile, 0.4 mm nozzle, PLA. Each piece has notches filed into the top of its back',
  'wall: count them to know which piece it is. Only piece 6 needs supports (turn them on in the slicer).',
  '',
  '| Notches | Piece | What it is | What to check |',
  '| --- | --- | --- | --- |',
  ...PIECES.map((p, i) => `| ${i + 1} | ${p.name} | ${p.what} | ${p.check} |`),
  '',
  'On the board: hang 1 to 6 and pull on them; hang 7 to 9 and press the dividers sideways.',
  'Tell me which fit felt right, whether the hooks are worth keeping, and which walls you would ship.',
  '',
].join('\n');
writeFileSync(join(out, 'README.md'), key);
console.log('wrote README.md');

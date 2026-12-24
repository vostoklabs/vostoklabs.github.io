/*
  Draws the MX switch the previews show, and writes it to assets/mx-switch.3mf and to the Clicker
  Generator's own copy. A picture only: nothing that prints is cut from it or measured off it.

  Ours from the first line: the public MX measures (a 15.6 mm flange, a 4 mm cross, pins on the
  1.27 mm grid) and the room MX_BANDS leaves it, with soft edges and few triangles.

  Run: pnpm --filter @vostok/clicker switch
*/
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import Module from 'manifold-3d';
import { buildZip } from '@vostok/export';
import { readModel } from '@vostok/export/read';
import { MX_SEAT } from '../src/key-caps';
import { placeStem } from '../src/load';
import { meshToSolid } from '../src/key-parts';
import { MX_BANDS } from '../src/switch-kit';

const wasm: any = await Module();
wasm.setup();
const { Manifold } = wasm;

/** One height of a soft block: its half sizes and the radius of its corners. */
type Level = [z: number, hx: number, hy: number, r: number];
/** A soft-cornered block through its levels, `n` steps to a corner. It has to be convex. */
const block = (levels: Level[], n = 4, x = 0, y = 0) =>
  Manifold.hull(
    levels.flatMap(([z, hx, hy, r]) =>
      [[1, 1], [-1, 1], [-1, -1], [1, -1]].flatMap(([sx, sy], q) =>
        Array.from({ length: n + 1 }, (_, i) => {
          const a = (q + i / n) * (Math.PI / 2);
          return [x + sx! * (hx - r) + r * Math.cos(a), y + sy! * (hy - r) + r * Math.sin(a), z];
        }),
      ),
    ),
  );
const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => Manifold.cube([x1 - x0, y1 - y0, z1 - z0]).translate([x0, y0, z0]);
const both = (s: any) => [s, s.rotate([0, 0, 180])];

const wide = MX_BANDS[0]!.half;
const top = MX_BANDS[3]!.z1;

const lower = block([[-5, 6.1, 6.1, 0.9], [-4.6, 6.45, 6.45, 0.9], [0.1, 6.85, 6.85, 0.7]]).subtract(
  // The spring clips that hold it in a plate, one on each side.
  Manifold.union([-2.5, 2.1].flatMap((y) => both(box(6.05, 8, y, y + 0.4, -4, -0.5)))),
);
const flange = block([[0, wide, wide, 0.9], [0.75, wide, wide, 0.9], [1, wide - 0.25, wide - 0.25, 0.75]]).subtract(
  Manifold.union(both(block([[-1, 2.6, 0.7, 0.3], [2, 2.6, 0.7, 0.3]], 3, 0, wide))),
);
const housing = block([[0.5, 7.1, 7.1, 1.1], [2.4, 6.75, 6.75, 1.1], [5.75, 5.45, 5.2, 1], [6.05, 5.28, 5.03, 0.95], [top, 4.98, 4.73, 0.85]]).subtract(
  Manifold.union([
    // The opening the slider goes down into, and the window of the light.
    block([[4.7, 3.85, 3.25, 0.6], [7, 3.85, 3.25, 0.6]]),
    block([[2, 2.7, 1.1, 0.35], [4.1, 2.7, 1.1, 0.35]], 3, 0, -6.6),
    ...both(box(5.75, 8, -1.7, 1.7, 1, 3.4)),
  ]),
);
const slider = block([[4.6, 3.55, 2.95, 0.45], [6.1, 3.55, 2.95, 0.45], [MX_SEAT.slider, 3.35, 2.75, 0.35]], 3);
const bar = (hx: number, hy: number) => block([[6, hx, hy, 0.12], [MX_SEAT.tip - 0.3, hx, hy, 0.12], [MX_SEAT.tip, hx - 0.25, hy - 0.2, 0.08]], 2);
const pole = Manifold.revolve([[[0, -7.8], [1.55, -7.8], [1.95, -7.4], [1.95, -4.9], [0, -4.9]]], 24);
const pin = (x: number, y: number) => block([[-7.8, 0.3, 0.12, 0.1], [-7.2, 0.6, 0.2, 0.15], [-4.9, 0.6, 0.2, 0.15]], 2, x, y);
let whole = Manifold.union([lower, flange, housing, slider, bar(2, 0.6), bar(0.6, 2), pole, pin(-3.81, 2.54), pin(2.54, 5.08)]);

// In the file it stands on the axis the post is drawn on: the loader moves both alike.
const files = resolve(process.cwd(), 'assets');
const post = readModel(readFileSync(join(files, 'mx-stem.3mf')), 'mx-stem.3mf');
const { x, y } = placeStem(meshToSolid(wasm, post.positions, post.indices));
whole = whole.simplify(0.002).translate([x, y, 0]);
if (whole.status() !== 'NoError' || whole.decompose().length !== 1) throw new Error('the switch is not one closed solid');

// A corner shared by faces that meet at a sharp edge is written once for each of them, so a viewer
// that smooths over shared corners keeps the edge crisp and the round ones round.
const mesh = whole.getMesh();
const at = (v: number) => [0, 1, 2].map((i) => mesh.vertProperties[v * mesh.numProp + i]!);
const tris: number[][] = [];
for (let i = 0; i < mesh.triVerts.length; i += 3) tris.push([...mesh.triVerts.slice(i, i + 3)]);
const normals = tris.map((t) => {
  const [a, b, c] = t.map(at) as [number[], number[], number[]];
  const [u, w] = [b, c].map((p) => p!.map((q, i) => q - a[i]!)) as [number[], number[]];
  const n = [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!];
  const l = Math.hypot(...n) || 1;
  return n.map((q) => q / l);
});
const SOFT = Math.cos((32 * Math.PI) / 180);
const points: string[] = [];
const out = tris.map((t) => [...t]);
const around = new Map<number, [number, number][]>();
tris.forEach((t, i) => t.forEach((v, k) => around.set(v, [...(around.get(v) ?? []), [i, k]])));
for (const [v, uses] of around) {
  const groups: [number, number][][] = [];
  for (const use of uses) {
    const alike = groups.filter((g) => g.some(([j]) => normals[j]!.reduce((s, q, i) => s + q * normals[use[0]]![i]!, 0) > SOFT));
    for (const g of alike) groups.splice(groups.indexOf(g), 1);
    groups.push([use, ...alike.flat()]);
  }
  for (const g of groups) {
    for (const [i, k] of g) out[i]![k] = points.length;
    points.push(`<vertex x="${at(v).map((q) => +q.toFixed(4)).join('" y="').replace(/" y="([^"]*)$/, '" z="$1')}"/>`);
  }
}
const model = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources><object id="1" type="model"><mesh><vertices>${points.join('')}</vertices><triangles>${out.map(([a, b, c]) => `<triangle v1="${a}" v2="${b}" v3="${c}"/>`).join('')}</triangles></mesh></object></resources><build><item objectid="1"/></build></model>`;
const zip = buildZip(
  {
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>',
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>',
    '3D/3dmodel.model': model,
  },
  { level: 9 },
);
for (const to of [files, resolve(process.cwd(), '../../apps/clicker-generator/public/assets/switch/mx')]) {
  mkdirSync(to, { recursive: true });
  writeFileSync(join(to, 'mx-switch.3mf'), zip);
}
console.log(`mx-switch.3mf: ${tris.length} triangles, ${points.length} points, ${(zip.length / 1024).toFixed(1)} KB`);

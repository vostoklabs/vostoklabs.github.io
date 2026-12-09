// The Shelf across its settings: the shared checks at every size, the borders and the gussets where
// they should be, the holes clear of every edge, and no overhang that needs supporting.
import { HOOK } from '@vostok/pegboard/solids';
import { check, checkBoard, checkHeap, checkMark, checkPart, done, near, solidOf, wasm } from './support.mts';
import { SHELF_BACK, SHELF_CABLE_GAP, SHELF_FLAT_BACK, SHELF_FLOOR, SHELF_GUSSET, SHELF_HEX, SHELF_LIP, SHELF_LIP_WALL, buildShelf, hexFits, shelfBack, shelfHoleRings, type ShelfSpec } from '../src/geometry/shelf';
import { shelf } from '../src/accessories/shelf';

const BASE: ShelfSpec = { kind: 'shelf', width: 120, depth: 80, border: 'all', holes: 'solid', hang: 'clips', fit: 'standard', color: [10, 92, 213], seed: 'test-seed', board: false };
const HEX_AREA = (Math.sqrt(3) / 2) * SHELF_HEX.across ** 2;

/** How much of a box is solid, mm3. */
const inBox = (solid: any, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => {
  const box = wasm.Manifold.cube([x1 - x0, y1 - y0, z1 - z0]).translate([x0, y0, z0]);
  const hit = solid.intersect(box);
  const v = hit.volume();
  box.delete();
  hit.delete();
  return v;
};
/** Every face off the bed in front of the back wall (whose mark is bubbles inside it) leans no further
 *  than 45 degrees over. */
function noOverhang(mesh: { vertProperties: Float32Array; triVerts: Uint32Array; numProp: number }): boolean {
  const v = (i: number) => [mesh.vertProperties[i * mesh.numProp]!, mesh.vertProperties[i * mesh.numProp + 1]!, mesh.vertProperties[i * mesh.numProp + 2]!] as const;
  for (let t = 0; t < mesh.triVerts.length; t += 3) {
    const a = v(mesh.triVerts[t]!), b = v(mesh.triVerts[t + 1]!), c = v(mesh.triVerts[t + 2]!);
    if (Math.max(a[1], b[1], c[1]) > -SHELF_BACK - 0.01 || Math.min(a[2], b[2], c[2]) < 0.01) continue;
    const nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]);
    const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
    const nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (nz / Math.hypot(nx, ny, nz) < -Math.SQRT1_2 - 0.02) return false;
  }
  return true;
}

for (const width of [40, 120, 240]) {
  for (const depth of [20, 80, 151, 200]) {
    for (const border of ['none', 'front', 'all', 'gap'] as const) {
      for (const hang of ['clips', 'hooks'] as const) {
        let plainVolume = 0;
        for (const holes of ['solid', 'hex'] as const) {
          const s: ShelfSpec = { ...BASE, width, depth, border, holes, hang };
          const name = `${width} x ${depth} ${border} ${holes} ${hang}`;
          const built = buildShelf(wasm, s);
          checkPart(built, name, { width });
          const r = built.report, H = shelfBack(s);
          check(near(r.size[0], width, 0.01) && near(r.size[1], depth, 0.01) && near(r.size[2], H, 0.01), `${name}: the size reported`);
          check(H === (depth > 150 ? 100 : 60), `${name}: the back is ${H} tall`);
          check(r.supports === (hang === 'hooks' && r.hangers.some((h) => h.v > HOOK.drop)), `${name}: says whether it needs supports`);
          check(noOverhang(built.parts[0]!), `${name}: nothing in front of the back needs a support`);

          const solid = solidOf(built.parts[0]!);
          const b = solid.boundingBox();
          check(near(b.min[1], -depth, 0.01), `${name}: as deep as it says (${b.min[1].toFixed(2)})`);
          check(near(b.max[2], H, 0.01), `${name}: as tall as the back (${b.max[2].toFixed(2)})`);
          check(near(inBox(solid, -0.5, 0.5, -depth + 2.1, -depth + 3.1, SHELF_FLOOR + 0.1, SHELF_FLOOR + 1.1), 0, 1e-6), `${name}: nothing stands on the floor at the front middle but a lip`);

          // Border: a slab across the front lip, in the middle and clear of the gap, and one along a side.
          const lipZ0 = SHELF_FLOOR + 1, lipZ1 = SHELF_FLOOR + SHELF_LIP - 1;
          const y0 = -depth + 0.2, y1 = -depth + SHELF_LIP_WALL - 0.2;
          const at = (x0: number, x1: number) => inBox(solid, x0, x1, y0, y1, lipZ0, lipZ1);
          const full = (x0: number, x1: number) => (x1 - x0) * (y1 - y0) * (lipZ1 - lipZ0);
          const mid = at(-1, 1);
          const off = SHELF_CABLE_GAP / 2 + 2;
          const beside = at(off, off + 2);
          if (border === 'none') check(mid < 1e-6 && beside < 1e-6, `${name}: no lip`);
          if (border === 'front' || border === 'all') check(near(mid, full(-1, 1), 0.01) && near(beside, full(off, off + 2), 0.01), `${name}: a lip along the front`);
          if (border === 'gap') check(mid < 1e-6 && near(beside, full(off, off + 2), 0.01), `${name}: the lip opened in the middle for a cable`);
          const side = inBox(solid, width / 2 - SHELF_LIP_WALL + 0.2, width / 2 - 0.2, -depth / 2 - 1, -depth / 2 + 1, lipZ0, lipZ1);
          check(border === 'all' ? near(side, (SHELF_LIP_WALL - 0.4) * 2 * (lipZ1 - lipZ0), 0.01) : true, `${name}: the sides of an all-round lip`);

          // A gusset, high enough up the wall to be above any lip: at both ends unless the border goes all round.
          const hi = SHELF_FLOOR + SHELF_LIP + 0.5;
          const g = (sign: number) => inBox(solid, sign > 0 ? width / 2 - SHELF_GUSSET + 0.2 : -width / 2 + 0.2, sign > 0 ? width / 2 - 0.2 : -width / 2 + SHELF_GUSSET - 0.2, -SHELF_BACK - 0.9, -SHELF_BACK - 0.3, hi, hi + 0.5);
          const expected = (SHELF_GUSSET - 0.4) * 0.6 * 0.5;
          if (border === 'all') check(g(1) < 1e-6 && g(-1) < 1e-6, `${name}: no gussets when the lip goes round`);
          else check(near(g(1), expected, 0.01) && near(g(-1), expected, 0.01), `${name}: a gusset at each end (${g(1).toFixed(3)} of ${expected.toFixed(3)})`);

          // Holes: every hole's corners clear of the edges and the back wall, and the solid's volume less by exactly their area.
          const rings = holes === 'hex' ? shelfHoleRings(width, depth) : [];
          const corners = rings.flat();
          check(corners.every(([x, y]) => Math.abs(x) <= width / 2 - SHELF_HEX.clear + 1e-6 && y >= -depth + SHELF_HEX.clear - 1e-6 && y <= -SHELF_BACK - SHELF_HEX.clear + 1e-6), `${name}: the holes keep ${SHELF_HEX.clear} mm clear`);
          if (holes === 'hex') check(rings.length > 0 === hexFits(depth), `${name}: holes exactly when they fit`);
          const v = solid.volume();
          if (holes === 'solid') plainVolume = v;
          else check(near(plainVolume - v, rings.length * HEX_AREA * SHELF_FLOOR, Math.max(2, plainVolume * 1e-4)), `${name}: ${rings.length} holes through the floor (${(plainVolume - v).toFixed(1)} mm3)`);
          solid.delete();
        }
      }
    }
  }
}

// A flat back: a strip one hook tall, one row of hooks at the floor's level whatever the customer chose
// for the rest, every lip on the bed, so nothing needs supports.
check(SHELF_FLAT_BACK === SHELF_FLOOR + SHELF_LIP, 'flat: the strip is as tall as the lip');
for (const width of [80, 120, 320]) {
  for (const depth of [20, 80, 200]) {
    for (const border of ['none', 'front', 'all', 'gap'] as const) {
      for (const hang of ['clips', 'hooks'] as const) {
        const s: ShelfSpec = { ...BASE, back: 'flat', width, depth, border, hang, holes: hexFits(depth) ? 'hex' : 'solid' };
        const name = `flat ${width} x ${depth} ${border} ${hang}`;
        const built = buildShelf(wasm, s);
        checkPart(built, name, { width });
        const r = built.report;
        check(shelfBack(s) === SHELF_FLAT_BACK && near(r.size[2], SHELF_FLAT_BACK, 0.01), `${name}: the back is ${SHELF_FLAT_BACK} tall`);
        check(r.clips === 0 && r.hooks === width / 40 && r.hangers.length === r.hooks, `${name}: a hook a column (${r.hooks} hooks, ${r.clips} clips)`);
        check(r.hangers.every((h) => h.v === HOOK.drop), `${name}: every hook level with the floor`);
        check(!r.supports, `${name}: no supports`);
        check(noOverhang(built.parts[0]!), `${name}: nothing in front of the back needs a support`);
        const solid = solidOf(built.parts[0]!);
        const b = solid.boundingBox();
        check(near(b.min[1], -depth, 0.01) && near(b.max[2], SHELF_FLAT_BACK, 0.01) && near(b.min[2], 0, 0.01), `${name}: ${depth} deep, ${SHELF_FLAT_BACK} tall, on the bed`);
        solid.delete();
      }
    }
  }
}
{
  const flat: ShelfSpec = { ...BASE, back: 'flat', width: 200 };
  const two = buildShelf(wasm, { ...flat, hangCount: { across: 2, rows: 3 } }).report.hangers;
  check(two.length === 2 && two.every((h) => h.v === HOOK.drop), `flat: a count is one row (${JSON.stringify(two)})`);
  const slid = buildShelf(wasm, { ...flat, place: { at: [{ u: 0, v: 40 }], shift: [10, 20] } }).report.hangers;
  const auto = buildShelf(wasm, flat).report.hangers;
  check(JSON.stringify(slid) === JSON.stringify(auto), 'flat: picked and slid spots are not its own');
}
checkMark(buildShelf(wasm, { ...BASE, back: 'flat' }), buildShelf(wasm, { ...BASE, back: 'flat', seed: '' }), 'flat mark');

// The webs: every pair of hole centres a pitch apart or more.
const rings = shelfHoleRings(120, 120);
const centres = rings.map((r) => [r.reduce((a, p) => a + p[0], 0) / 6, r.reduce((a, p) => a + p[1], 0) / 6] as const);
const pitch = SHELF_HEX.across + SHELF_HEX.web;
check(centres.every(([x, y], i) => centres.slice(i + 1).every(([u, v]) => Math.hypot(x - u, y - v) >= pitch - 1e-6)), 'holes: the web is 1.6 mm');
check(!hexFits(20) && hexFits(30), 'holes: too shallow for a row at 20 mm, room at 30');

checkMark(buildShelf(wasm, BASE), buildShelf(wasm, { ...BASE, seed: '' }), 'mark');
checkBoard(buildShelf(wasm, BASE), buildShelf(wasm, { ...BASE, board: true }), 'board');
checkHeap((i) => buildShelf(wasm, { ...BASE, width: 40 * (1 + (i % 3)), holes: 'hex', border: 'gap', board: true }), 'heap');

// The screen's side: limits, what hides, the ready-mades, the file.
// A tall shelf, the size the flat default used to be.
const TALL = { ...shelf.defaults, back: 'tall' as const, width: 120, depth: 80 };
function slideLimits(room: { w: number; d: number; h: number; name: string }) {
  const seen: Record<string, [number, number]> = {};
  const slide = (k: string) => ({ setBounds: (lo: number, hi: number) => { seen[k] = [lo, hi]; } });
  shelf.bounds!({ width: slide('width'), depth: slide('depth') } as any, TALL, room);
  return seen;
}
const a1 = slideLimits({ w: 244, d: 244, h: 256, name: 'A1' });
check(a1.width![0] === 40 && a1.width![1] === 240 && a1.depth![0] === 20 && a1.depth![1] === 200, `bounds, A1: ${JSON.stringify(a1)}`);
const mini = slideLimits({ w: 168, d: 168, h: 180, name: 'A1 mini' });
check(mini.width![1] === 160 && mini.depth![1] === 156, `bounds, A1 mini: ${JSON.stringify(mini)}`);
const holesRow = { hidden: false };
shelf.refine!({ holes: holesRow } as any, { ...shelf.defaults, depth: 20 });
check(holesRow.hidden, 'holes hidden on a shallow shelf');
shelf.refine!({ holes: holesRow } as any, { ...shelf.defaults, depth: 80 });
check(!holesRow.hidden, 'holes back on a deep one');
check(shelf.defaults.back === 'flat' && shelf.defaults.width === 80 && shelf.defaults.depth === 60 && shelf.defaults.border === 'all' && shelf.defaults.holes === 'solid' && shelf.defaults.hang === 'hooks', 'defaults: flat, 80 x 60, border all round, solid, hooks');
const ready = Object.fromEntries(shelf.ready.map((r) => [r.id, r.settings]));
check(shelf.ready[0]!.id === 'plain' && ready.plain!.width === 80 && ready.plain!.depth === 60 && ready.plain!.back === 'flat' && ready.plain!.holes === 'solid', 'a plain shelf, first');
check(ready.phone!.width === 80 && ready.phone!.depth === 20 && ready.phone!.border === 'gap', 'phone ready-made');
check(ready.tablet!.width === 200 && ready.tablet!.depth === 20 && ready.tablet!.border === 'gap', 'tablet ready-made');
check(shelf.readyHeading === 'Ready-made shelves' && !shelf.draft, 'on the screen');
const loaded = shelf.coerce({ width: 200, border: 'bogus', holes: 'hex', depth: 'no' });
check(loaded.width === 200 && loaded.border === shelf.defaults.border && loaded.holes === 'hex' && loaded.depth === 60, 'coerce holds to what it knows');
const o = shelf.hangOptions(TALL);
check(o.max.across >= 2 && o.auto.rows === 2, `options: ${JSON.stringify(o)}`);
check(shelf.coerce({ back: 'bogus' }).back === 'flat' && shelf.coerce({ back: 'tall' }).back === 'tall', 'back: flat unless a file says tall');
const flatS = { ...shelf.defaults, width: 120, hang: 'clips' as const };
const fo = shelf.hangOptions(flatS);
check(fo.min.rows === 1 && fo.max.rows === 1 && fo.min.across === 2 && fo.max.across === 3 && fo.auto.across === 3, `flat options: ${JSON.stringify(fo)}`);
check(shelf.pickable!(TALL) && !shelf.pickable!(flatS), 'flat: counted, not picked');
check(!shelf.hooksOnly!(TALL) && shelf.hooksOnly!(flatS), 'flat: hooks only');
{
  const seen: Record<string, [number, number]> = {};
  const slide = (k: string) => ({ setBounds: (lo: number, hi: number) => { seen[k] = [lo, hi]; } });
  shelf.bounds!({ width: slide('width'), depth: slide('depth') } as any, flatS, { w: 244, d: 244, h: 256, name: 'A1' });
  check(seen.width![0] === 80 && seen.width![1] === 240, `flat: never narrower than two hooks (${JSON.stringify(seen)})`);
}
const arrows = shelf.arrows({ accessory: 'shelf', s: shelf.defaults, shared: { bodyColor: '#000000', fit: 'standard' }, result: buildShelf(wasm, BASE), diagnostics: [] }, '3d')!;
check(arrows.labels.x === 'Width 80 mm' && arrows.labels.y === 'Depth 60 mm' && shelf.sizes.x!.key === 'width' && shelf.sizes.y!.key === 'depth', 'arrows press Width and Depth');
done('shelf');

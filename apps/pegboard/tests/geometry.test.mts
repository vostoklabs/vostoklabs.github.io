// The Bin across its settings, in node with manifold-3d: every build one closed solid of the asked
// size, the walls as thick as the setting says, a leaning bin the same box turned with its back
// upright and nothing over 45 degrees underneath, the clips on the lattice and on the back, hooks on
// every row (each above the bed with the plain lip, its supports the slicer's), every layer of a clip
// or single-row hook standing on the one below, sizes that measure the inside, a chosen count, the mark buried in solid plastic clear of every clip, the
// board piece's slots on the store boards' lattice, and a rebuild that hands the WASM heap back.
import Module from 'manifold-3d';
import { captureHeaps, heapInUse } from '../../../packages/laser/tests/heap-probe.mjs';
import { makeGrid, decode, minBox } from '@vostok/layout';
import { CLIP, fitsLattice, isSlot, FITS } from '@vostok/pegboard';
import { HOOK, hangersOf, heightFloorOf } from '@vostok/pegboard/solids';
import { backHeightOf, buildBin, hangOptionsOf, insideOf, lineWall, lipOf, outsideOf, rulesOf, wallAllowance, wallsOf, type BinSpec } from '../src/geometry/build';

const heaps = captureHeaps();
const wasm: any = await Module();
wasm.setup();

let failures = 0;
let checks = 0;
function check(ok: boolean, what: string) {
  checks++;
  if (!ok) {
    failures++;
    if (failures <= 30) console.error('FAIL', what);
  }
}
const near = (a: number, b: number, tol = 1e-3) => Math.abs(a - b) <= tol;

/** Every edge shared by exactly two triangles. */
function closed(indices: Uint32Array): boolean {
  const edges = new Map<string, number>();
  for (let t = 0; t < indices.length; t += 3) {
    for (let i = 0; i < 3; i++) {
      const a = indices[t + i]!, b = indices[t + ((i + 1) % 3)]!;
      if (a === b) return false;
      const key = a < b ? `${a},${b}` : `${b},${a}`;
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
  }
  return [...edges.values()].every((n) => n === 2);
}
function bounds(p: Float32Array, n: number) {
  const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i += n) for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k]!, p[i + k]!); b[k + 3] = Math.max(b[k + 3]!, p[i + k]!); }
  return b;
}
const solidOf = (m: { vertProperties: Float32Array; triVerts: Uint32Array; numProp: number }) =>
  new wasm.Manifold(new wasm.Mesh({ numProp: m.numProp, vertProperties: m.vertProperties, triVerts: m.triVerts }));

const BASE: BinSpec = {
  width: 80, depth: 60, height: 60, lean: 0, front: 'full', radius: 4, chamfer: 0.6, walls: lineWall(3),
  layout: makeGrid(1, 1), hang: 'clips', fit: 'standard', color: [240, 124, 35], seed: 'test-seed', board: false,
};

// ---- sizes and shape across the range -------------------------------------------------------------
const SIZES: [number, number, number][] = [[30, 20, 32], [80, 60, 60], [240, 150, 200], [30, 150, 200], [240, 20, 15], [60, 40, 15], [350, 300, 350]];
const LAYOUTS = [makeGrid(1, 1), makeGrid(2, 2), makeGrid(3, 3), decode({ v: 1, next: 4, root: ['y', [1, 1], [1, ['x', [1, 2], [1, 3]]]] })];
for (const [width, depth, height] of SIZES) {
  for (const lean of [0, 15, 30, 40]) {
    for (const front of ['full', 'low'] as const) {
      for (const hang of ['clips', 'hooks'] as const) {
        for (const lines of [2, 3, 4, 6]) {
          const walls = lineWall(lines);
          const layout = LAYOUTS[(width + height + lines) % LAYOUTS.length]!;
          const m = minBox(layout, rulesOf(walls));
          const inside = insideOf(width, depth, walls);
          if (m.w > inside.w || m.d > inside.d) continue; // the sliders stop there
          const s: BinSpec = { ...BASE, width, depth, height, lean, front, hang, walls, layout, radius: (width % 3) * 5, chamfer: lines === 6 ? 0 : 1 };
          const name = `${width}x${depth}x${height} lean ${lean} ${front} ${hang} walls ${lines} lines`;
          const { parts, report } = buildBin(wasm, s);
          const body = parts[0]!;
          check(parts.length === 1 && closed(body.triVerts), `${name}: one closed solid`);
          const solid = solidOf(body);
          // The mark's voids are inner shells of the same solid; anything else apart would be a loose piece.
          const pieces = solid.decompose();
          check(solid.status() === 'NoError' && pieces.filter((p: any) => p.volume() > 0).length === 1, `${name}: a valid manifold in one piece`);
          pieces.forEach((p: any) => p.delete());
          const b = bounds(body.vertProperties, body.numProp);
          const sin = Math.sin((lean * Math.PI) / 180), cos = Math.cos((lean * Math.PI) / 180);
          // Turned, the back stands as tall as the box's top back edge.
          const back = height * cos + depth * sin;
          check(near(b[3]! - b[0]!, width, 0.01), `${name}: as wide as asked (${(b[3]! - b[0]!).toFixed(2)})`);
          check(near(b[2]!, 0, 0.01) && near(b[5]!, back, 0.01) && near(report.size[2], back, 0.01), `${name}: stands on the bed, its back as tall as the turned box (${b[5]!.toFixed(2)} = ${back.toFixed(2)})`);
          // The front reaches furthest at its top front edge, a tray's at its lip; a low tray turned
          // far reaches further with the top of its back wall.
          const front0 = Math.max(depth * cos + sin * (front === 'low' ? lipOf(height) : height), wallsOf(walls).back * cos + sin * height);
          check(near(b[1]!, -front0, 0.02) && near(report.size[1], front0, 0.01), `${name}: front where the depth and the lean put it`);
          check(b[4]! > 4 && near(b[4]!, report.footprint[1] - report.size[1], 0.02), `${name}: the clips reach into the board, as far as the footprint says`);
          const two = width >= 60 || back - (hang === 'hooks' ? HOOK.drop : 0) >= 32;
          check(report.hangers.length >= 2 || !two, `${name}: at least two clips`);
          check(report.hangers.every((a, i) => report.hangers.slice(i + 1).every((c) => fitsLattice(c.u - a.u, c.v - a.v))), `${name}: every clip on the lattice`);
          check(report.hooks + report.clips === report.hangers.length && (hang === 'clips' ? report.hooks === 0 && !report.supports : report.clips === 0 && report.supports === report.hangers.some((h) => h.v > HOOK.drop + 1e-9)), `${name}: ${report.hooks} hooks, ${report.clips} clips, supports ${report.supports}`);
          solid.delete();
        }
      }
    }
  }
}

// ---- walls: as thick as the setting says ------------------------------------------------------------
for (const walls of [lineWall(2), lineWall(3), lineWall(4), lineWall(5), lineWall(6), 0.42, 1.05, 2.5, 3]) {
  const w = wallsOf(walls);
  check(near(w.divider, walls, 1e-9) && near(w.outer, w.divider + 0.45, 1e-9) && w.back >= 3, `walls ${walls}: divider ${w.divider}, outer ${w.outer}, back ${w.back}`);
  // A plain box, no radius, no chamfer: its volume is the block less one cavity.
  const s: BinSpec = { ...BASE, radius: 0, chamfer: 0, walls, seed: '' };
  const vol = solidOf(buildBin(wasm, s).parts[0]!);
  const clipsVol = (() => { const c = solidOf(buildBin(wasm, { ...s, height: 60 }).parts[0]!); const v = c.volume(); c.delete(); return v; })();
  const inside = insideOf(80, 60, walls);
  const expectedBox = 80 * 60 * 60 - inside.w * inside.d * (60 - w.floor);
  // Rounded inside corners add a little plastic back: at most four corners of (4 - pi) R^2 each.
  const cornerGain = 4 * (4 - Math.PI) * 9 * (60 - w.floor);
  const v = vol.volume();
  check(v >= expectedBox && v <= expectedBox + cornerGain + 2000, `walls ${walls}: volume ${v.toFixed(0)} within the block less the cavity (${expectedBox.toFixed(0)}) plus corners and clips`);
  check(near(v, clipsVol, 1), `walls ${walls}: builds the same twice`);
  vol.delete();
}

/** A built bin turned back into the box's own frame: upright, its back at y = 0, floor on z = 0. */
const boxFrame = (solid: any, s: BinSpec) => {
  const lifted = solid.translate([0, 0, -s.depth * Math.sin((s.lean * Math.PI) / 180)]);
  const back = lifted.rotate([-s.lean, 0, 0]);
  lifted.delete();
  return back;
};

// ---- the tray, at every lean ---------------------------------------------------------------------
for (const lean of [0, 15, 30, 40]) {
  const s: BinSpec = { ...BASE, front: 'low', height: 90, lean };
  const solid = solidOf(buildBin(wasm, s).parts[0]!);
  const own = boxFrame(solid, s);
  // The front half of the box, well clear of the back wall.
  const cut = wasm.Manifold.cube([200, 30, 100]).translate([-100, -60, 0]);
  const frontPart = own.intersect(cut);
  const bb = frontPart.boundingBox();
  check(near(bb.max[2], lipOf(90), 0.01), `tray at ${lean}: the front drops to the lip, square to the box (${bb.max[2].toFixed(2)} = ${lipOf(90)})`);
  cut.delete(); frontPart.delete(); own.delete(); solid.delete();
}

// ---- lean: the same box turned, its back upright, nothing over 45 degrees underneath ---------------
{
  /** Every face that faces down more steeply than 45 degrees from vertical, off the bed (the bed
   *  holds the foot; slivers under a thousandth of a square millimetre are rounding). */
  const steep = (m: { vertProperties: Float32Array; triVerts: Uint32Array; numProp: number }) => {
    const P = m.vertProperties, I = m.triVerts, n = m.numProp, out: { nz: number; z: number; y0: number; y1: number }[] = [];
    for (let i = 0; i < I.length; i += 3) {
      const a = I[i]! * n, b = I[i + 1]! * n, c = I[i + 2]! * n;
      const ux = P[b]! - P[a]!, uy = P[b + 1]! - P[a + 1]!, uz = P[b + 2]! - P[a + 2]!;
      const vx = P[c]! - P[a]!, vy = P[c + 1]! - P[a + 1]!, vz = P[c + 2]! - P[a + 2]!;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz);
      if (l / 2 < 1e-3 || Math.max(P[a + 2]!, P[b + 2]!, P[c + 2]!) < 0.01) continue;
      if (nz / l < -Math.SQRT1_2 - 1e-3) out.push({ nz: nz / l, z: P[a + 2]!, y0: Math.min(P[a + 1]!, P[b + 1]!, P[c + 1]!), y1: Math.max(P[a + 1]!, P[b + 1]!, P[c + 1]!) });
    }
    return out;
  };
  for (const lean of [0, 15, 30, 40]) {
    for (const front of ['full', 'low'] as const) {
      for (const hang of ['clips', 'hooks'] as const) {
        const s: BinSpec = { ...BASE, width: 100, depth: 70, height: 110, lean, front, hang, layout: makeGrid(2, 2), radius: 6, chamfer: 1, seed: '' };
        const name = `lean ${lean} ${front} ${hang}`;
        const built = buildBin(wasm, s);
        const over = steep(built.parts[0]!);
        // A hook's stem spans the 5 mm from the back to its lip, at every row (the lattice is 20 mm
        // apart from the bottom row's stem up, wherever the set is lifted to), and the foot of a lip
        // above the bed starts in the air: those two are the slicer's supports, and nothing else may be.
        const onRow = (z: number, foot: number) => { const r = ((z - foot) % 20 + 20) % 20; return near(r, 0, 0.01) || near(r, 20, 0.01); };
        const stem = built.report.hangers[0]?.v ?? HOOK.drop;
        const bridges = over.filter((f) => f.nz < -0.999 && ((onRow(f.z, stem) && f.y0 >= -0.6 && f.y1 <= FITS.loose.gap + 0.01) || (onRow(f.z, stem - HOOK.drop) && f.y0 >= FITS.snug.gap - 0.01 && f.y1 <= FITS.loose.gap + HOOK.lip + 0.01)));
        check(over.length === bridges.length && (hang === 'hooks' || bridges.length === 0), `${name}: no face under it steeper than 45 degrees (${over.length - bridges.length})`);
        const solid = solidOf(built.parts[0]!);
        const back = backHeightOf(s.depth, s.height, lean);
        // The back: upright and solid at least 3 mm into the bin, the whole of its height.
        const c = 1;
        const slab = wasm.Manifold.cube([s.width - 2 * c - 0.2, 3, back - 0.2]).translate([-s.width / 2 + c + 0.1, -3, 0.1]);
        const kept = solid.intersect(slab);
        check(near(kept.volume(), slab.volume(), 0.05), `${name}: the back upright and solid 3 mm deep (${kept.volume().toFixed(1)} of ${slab.volume().toFixed(1)})`);
        kept.delete(); slab.delete();
        // The box itself, turned back to stand upright, is the upright build: square walls, square
        // dividers, the same cavity (the clips and the solid behind and under it fall outside).
        const own = boxFrame(solid, s);
        const box = wasm.Manifold.cube([s.width + 2, s.depth, s.height]).translate([-s.width / 2 - 1, -s.depth, 0]);
        const turned = own.intersect(box);
        const upright = solidOf(buildBin(wasm, { ...s, lean: 0, chamfer: 0 }).parts[0]!);
        const plain = upright.intersect(box);
        // The chamfer only shaves the foot: on the turned box, its front bottom edge.
        check(lean === 0 || (turned.volume() <= plain.volume() + 0.5 && turned.volume() >= plain.volume() - s.width * 4), `${name}: the turned box is the upright box (${turned.volume().toFixed(0)} vs ${plain.volume().toFixed(0)} mm3)`);
        [own, box, turned, upright, plain, solid].forEach((x) => x.delete());
      }
    }
  }
}

// ---- the mark: buried in solid plastic, clear of every clip ---------------------------------------
for (const [width, height, hang, lean] of [[80, 60, 'clips', 0], [30, 40, 'clips', 0], [240, 200, 'hooks', 0], [50, 100, 'clips', 0], [80, 60, 'clips', 30], [120, 90, 'hooks', 40]] as const) {
  const marked = solidOf(buildBin(wasm, { ...BASE, width, height, hang, lean }).parts[0]!);
  const plain = solidOf(buildBin(wasm, { ...BASE, width, height, hang, lean, seed: '' }).parts[0]!);
  const voids = plain.subtract(marked);
  const n = voids.decompose();
  check(n.length === 7, `mark ${width}x${height} ${hang}: seven voids (${n.length})`);
  check(voids.volume() > 0.3 && voids.volume() < 7 * (4 / 3) * Math.PI * 0.35 ** 3 + 0.01, `mark ${width}x${height}: voids small (${voids.volume().toFixed(3)} mm³)`);
  // Buried: the marked solid is still one closed piece with the same outside.
  check(marked.genus() === plain.genus() - n.length, `mark ${width}x${height}: every void a closed bubble, none breaking the surface`);
  const hangers = hangersOf(width, backHeightOf(BASE.depth, height, lean), hang);
  const vb = voids.boundingBox();
  check(hangers.every((c) => vb.min[0] > c.u + 2.5 || vb.max[0] < c.u - 2.5), `mark ${width}x${height}: no void over a clip root`);
  check(vb.max[1] < 0 && vb.min[1] > -wallsOf(3).back, `mark ${width}x${height}: inside the back wall`);
  n.forEach((x: any) => x.delete());
  voids.delete(); marked.delete(); plain.delete();
}

// ---- the board piece: real slots, the clips in them ---------------------------------------------
{
  const { board, report } = buildBin(wasm, { ...BASE, width: 120, height: 60, board: true });
  check(!!board && closed(board.triVerts), 'board piece: one closed solid');
  const bb = bounds(board!.vertProperties, board!.numProp);
  check(near(bb[1]!, 0, 0.01) && near(bb[4]!, 5, 0.01), 'board piece: 5 mm thick, its front against the module back');
  check(bb[0]! < -60 - 69 && bb[3]! > 60 + 69, 'board piece: about two slot pitches beyond the module each side (its edges snap between slots)');
  // The first clip's slot sits at (280, 300) of a store board; every clip's slot is a slot there.
  const c0 = report.hangers[0]!;
  check(report.hangers.every((c) => isSlot(280 + (c.u - c0.u), 300 - (c.v - c0.v))), 'board piece: every clip in a real slot');
}

// ---- fit: four or more clips ease one step, and say so -------------------------------------------
{
  const r = buildBin(wasm, { ...BASE, width: 120, height: 60, fit: 'snug' }).report;
  check(r.hangers.length === 6 && r.fit === 'standard' && r.loosened, `fit: six clips ease Snug to Standard (${r.fit})`);
  const two = buildBin(wasm, { ...BASE, width: 50, height: 40, fit: 'snug' }).report;
  check(two.fit === 'snug' && !two.loosened, 'fit: two clips keep Snug');
  check(FITS.standard.barb > FITS.loose.barb && FITS.snug.barb > FITS.standard.barb, 'fit: a snugger fit has wider barbs');
}

// ---- hooks on every row, each with the plain lip ---------------------------------------------------
{
  const two = buildBin(wasm, { ...BASE, hang: 'hooks', height: 60, board: true });
  check(two.report.hooks === 4 && two.report.clips === 0 && two.report.supports, `hooks: two rows are four hooks, the upper two on the slicer's supports (${two.report.hooks}, ${two.report.clips}, ${two.report.supports})`);
  // A hook's root sits 8 mm above its lip's foot on the bed, so the rows stand 8 mm higher than on
  // a clip-only bin, and every hook rests in its slot together.
  check(JSON.stringify(two.report.hangers.map((h) => h.v)) === '[8,8,48,48]', `hooks: roots at 8 and 48 (${two.report.hangers.map((h) => h.v)})`);
  const c0 = two.report.hangers[0]!;
  check(two.report.hangers.every((c) => isSlot(280 + (c.u - c0.u), 300 - (c.v - c0.v))), 'hooks: every hook in a real slot');
  // Hooks hang by their lips, so the set stands as high as the back goes: one row at its top, on
  // the slicer's supports; on a back just a hook tall, on the bed with none.
  const one = buildBin(wasm, { ...BASE, hang: 'hooks', height: 40 }).report;
  check(one.hooks === 2 && one.clips === 0 && one.supports && one.hangers.every((h) => near(h.v, 40 - CLIP.h, 1e-6)), `hooks: one row at the top of the back, on supports (${one.hangers.map((h) => h.v)})`);
  const low = buildBin(wasm, { ...BASE, hang: 'hooks', height: 20 }).report;
  check(low.hooks === 2 && !low.supports && low.hangers.every((h) => near(h.v, HOOK.drop, 1e-6)), `hooks: a back a hook tall, the row on the bed, no supports (${low.hangers.map((h) => h.v)})`);
  const narrow = buildBin(wasm, { ...BASE, width: 30, hang: 'hooks', height: 40 }).report;
  check(narrow.hooks === 2 && narrow.clips === 0 && narrow.supports && narrow.hangers[1]!.v - narrow.hangers[0]!.v === 20, 'hooks: the diagonal pair is two hooks, the upper on supports');
  check(buildBin(wasm, { ...BASE, width: 30, hang: 'hooks', height: 39 }).report.hangers.length === 1 && heightFloorOf(30, 'hooks') === 40, 'hooks: the diagonal pair from 40 mm tall');
  // A hook only drops into its slot, so hooks never ease the fit, however many.
  for (const height of [40, 60]) {
    const many = buildBin(wasm, { ...BASE, width: 240, hang: 'hooks', height, fit: 'snug' }).report;
    check(!many.loosened && many.fit === 'snug' && many.clips === 0, `hooks: ${many.hooks} hooks keep the fit`);
  }

  // An upper hook is the same plain hook as a bottom one: a whole lip, and nothing in the board's room.
  const solid = solidOf(buildBin(wasm, { ...BASE, hang: 'hooks', height: 60, seed: '', chamfer: 0 }).parts[0]!);
  const g = FITS.standard.gap;
  const [u0, foot] = [two.report.hangers[2]!.u, two.report.hangers[2]!.v - HOOK.drop];
  const inside = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => {
    const box = wasm.Manifold.cube([x1 - x0, y1 - y0, z1 - z0]).translate([x0, y0, z0]);
    const hit = solid.intersect(box);
    const v = hit.volume();
    box.delete();
    hit.delete();
    return v;
  };
  check(inside(u0 - HOOK.w / 2, u0 + HOOK.w / 2, 0.05, g - 0.05, foot - 6, foot + HOOK.drop - 0.02) < 1e-6, "upper hook: nothing in the board's room");
  check(near(inside(u0 - HOOK.w / 2, u0 + HOOK.w / 2, g + 0.02, g + HOOK.lip, foot, foot + HOOK.drop), HOOK.w * (HOOK.lip - 0.02) * HOOK.drop, 0.01), 'upper hook: its lip is whole, down to its foot');
  check(inside(u0 - HOOK.w / 2 - 1, u0 + HOOK.w / 2 + 1, g + 0.02, g + HOOK.lip, foot - 6, foot - 0.02) < 1e-6, 'upper hook: nothing under its lip');
  solid.delete();
}

// ---- what needs no support: every layer stands on the one below ------------------------------------
{
  /** Layers of 0.2 mm. A piece of a layer that does not touch the layer below, grown by the 45
   *  degrees a printer can manage, starts in the air. Returns how many there are and the lowest. */
  const islands = (solid: any, top: number) => {
    let bad = 0, lowest = Infinity;
    let below = solid.slice(0.1);
    for (let z = 0.3; z < top; z += 0.2) {
      const here = solid.slice(z);
      const grown = below.offset(0.21, 'Round', 2, 16);
      for (const piece of here.decompose()) {
        const met = piece.intersect(grown);
        if (met.area() <= 1e-6) { bad++; lowest = Math.min(lowest, z); }
        met.delete();
        piece.delete();
      }
      grown.delete();
      below.delete();
      below = here;
    }
    below.delete();
    return { bad, lowest };
  };
  const cases: [string, Partial<BinSpec>][] = [
    ['hooks, one row on the bed', { hang: 'hooks', height: 20 }],
    ['hooks, one row on the bed, wide', { hang: 'hooks', width: 160, height: 20 }],
    ['clips, two rows', { hang: 'clips', height: 60 }],
    ['clips, narrow diagonal pair', { hang: 'clips', width: 30, height: 40 }],
    ['clips, three rows, turned 30', { hang: 'clips', height: 90, lean: 30, hangCount: { across: 2, rows: 3 } }],
  ];
  for (const fit of ['snug', 'standard', 'loose'] as const) {
    for (const [what, over] of cases) {
      const built = buildBin(wasm, { ...BASE, seed: '', fit, ...over });
      const solid = solidOf(built.parts[0]!);
      const { bad, lowest } = islands(solid, built.report.size[2]);
      check(bad === 0, `layers, ${what}, ${fit}: every layer stands on the one below (${bad} in the air, lowest ${lowest})`);
      solid.delete();
    }
  }
}

// ---- sizes that measure the inside --------------------------------------------------------------
{
  const walls = lineWall(3);
  const w = wallsOf(walls);
  const out = outsideOf({ width: 76, depth: 55, height: 58 }, 'inside', walls);
  check(near(out.width, 76 + 2 * w.outer) && near(out.depth, 55 + w.outer + w.back) && near(out.height, 58 + w.floor), `inside: the walls go round the room (${JSON.stringify(out)})`);
  check(JSON.stringify(outsideOf({ width: 80, depth: 60, height: 60 }, 'outside', walls)) === '{"width":80,"depth":60,"height":60}', 'outside: the numbers are the outside');
  check(JSON.stringify(wallAllowance('outside', walls)) === '{"w":0,"d":0,"h":0}', 'outside: nothing to add');
  // The room is the number asked for, whatever the walls and the lean.
  for (const divider of [lineWall(2), 1.05, lineWall(4)]) {
    for (const lean of [0, 30]) {
      const box = outsideOf({ width: 76, depth: 55, height: 58 }, 'inside', divider);
      const room = insideOf(box.width, box.depth, divider);
      check(near(room.w, 76, 0.011) && near(room.d, 55, 0.011), `inside, walls ${divider}, lean ${lean}: the sections share 76 x 55 (${room.w} x ${room.d})`);
      const built = buildBin(wasm, { ...BASE, ...box, walls: divider, lean, radius: 0, chamfer: 0, seed: '' });
      check(built.report.sections.length === 1 && near(built.report.sections[0]!.w, 76, 0.011) && near(built.report.sections[0]!.d, 55, 0.011), `inside, walls ${divider}, lean ${lean}: the section built is 76 x 55`);
    }
  }
}

// ---- the Height floor holds two at every lean, depth and width --------------------------------------
for (const hang of ['clips', 'hooks'] as const) {
  for (let width = 30; width <= 400; width += 10) {
    for (const depth of [20, 40, 150, 350]) {
      for (const lean of [0, 15, 30, 40]) {
        const floor = Math.max(15, heightFloorOf(width, hang));
        const n = hangersOf(width, backHeightOf(depth, floor, lean), hang).length;
        check(n >= 2, `${hang} ${width} wide, ${depth} deep, lean ${lean}: two at the Height floor ${floor} (${n})`);
      }
    }
  }
}

// ---- a chosen count -------------------------------------------------------------------------------
{
  const at = (hangCount: BinSpec['hangCount'], over: Partial<BinSpec> = {}) => buildBin(wasm, { ...BASE, ...over, hangCount }).report;
  check(JSON.stringify(at(null).hangers) === JSON.stringify(at(undefined).hangers) && at(null).hangers.length === 4, "count: none is the engine's 2 x 2");
  const o = hangOptionsOf(BASE);
  check(JSON.stringify(at(o.auto).hangers) === JSON.stringify(at(null).hangers), 'count: the auto count builds what the engine builds');
  check(at({ across: 1, rows: 1 }).hangers.length === 2 && at({ across: 1, rows: 1 }).hangers[1]!.v === 20, 'count: 1 x 1 is the diagonal pair');
  check(at({ across: 9, rows: 9 }).hangers.length === o.max.across * o.max.rows && o.max.across === 2 && o.max.rows === 2, 'count: held to the most that fit');
  // Turned, the back is taller and takes more rows; with hooks, the lattice stands 8 mm higher.
  check(hangOptionsOf({ ...BASE, height: 80 }).max.rows === 2 && hangOptionsOf({ ...BASE, height: 80, lean: 40 }).max.rows === 3, 'count: a turned back is taller and takes another row');
  check(hangOptionsOf({ ...BASE, height: 92 }).max.rows === 3 && hangOptionsOf({ ...BASE, height: 92, hang: 'hooks' }).max.rows === 2, "count: with hooks the rows have a hook's drop less room");
  const r = at({ across: 2, rows: 3 }, { height: 100, lean: 40, hang: 'hooks' });
  check(r.hooks === 6 && r.clips === 0 && r.supports && r.hangers.every((a, i) => r.hangers.slice(i + 1).every((c) => fitsLattice(c.u - a.u, c.v - a.v))), `count: 2 x 3 on a turned bin with hooks (${r.hooks} hooks)`);
}

// ---- a rebuild hands the heap back ------------------------------------------------------------------
const heap = heaps.at(-1)!;
const spec: BinSpec = { ...BASE, width: 120, layout: makeGrid(3, 2), lean: 30, board: true, hang: 'hooks', hangCount: { across: 3, rows: 2 } };
buildBin(wasm, spec);
const before = heapInUse(heap);
for (let i = 0; i < 10; i++) buildBin(wasm, { ...spec, width: 120 + i });
const grew = heapInUse(heap) - before;
check(Number.isFinite(grew) && grew <= 0, `ten rebuilds leave nothing in the WASM heap (${grew} B)`);

if (failures) {
  console.error(`${failures} of ${checks} checks failed`);
  process.exit(1);
}
console.log(`geometry: ${checks} checks passed`);

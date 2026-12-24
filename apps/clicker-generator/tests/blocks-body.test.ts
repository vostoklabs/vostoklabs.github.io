/*
  The letter-block body, now generated (src/geometry/keyBody.ts) instead of six CAD shells, so
  that blocks can be laid out in any shape (a grid, a WASD cluster), with or without a wall
  between the keys, and with a texture on the outside.

  What has to hold, and why each one is here:
   - every layout × style × texture is ONE closed solid (a slicer will not print anything else);
   - the default body is the CAD block it replaced, measured: same wall, well, floor, pocket and
     height, so a block set made before this prints the same;
   - the switch pocket is still 13.93 mm, the CAD shells' opening — a print that fitted still fits;
   - a WASD cluster keeps its empty corners empty, and a ring of keys gets a solid middle, not a
     hole through the body;
   - 'open' really has no wall between keys, and 'walls' really has one;
   - a texture only ever ADDS material: the wall is never thinner than the plain one;
   - Body rim height only raises the rim: the caps, switches and underside stay put, the caps
     stay free in their wells, and the rim always stops 2 mm below the cap tops;
   - the keycap: Standard as it always was; cut shorter, only its top comes down; Low profile and
     Thocky sit where the switch really holds them, grip it as Standard does, and stand proud of
     any rim the slider offers.

  Run from the repo root:

    node_modules/.bin/esbuild apps/clicker-generator/tests/blocks-body.test.ts \
      --bundle --platform=node --format=esm --external:manifold-3d \
      --outfile=apps/clicker-generator/.blocks-body-test.mjs \
      && node apps/clicker-generator/.blocks-body-test.mjs
*/
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import Module from 'manifold-3d';
import { readModel } from '@vostok/export/read';
import { buildBlocks, BLOCK_POCKET_MM, MIN_CAP_PROUD_MM } from '../src/geometry/buildBlocks.ts';
import { RIM_RAISE_MAX_MM } from '../src/geometry/blockLayout.ts';
import { BLOCK_KEYCAP_IDS, BLOCK_KEYCAPS, CAP_LOWER_MAX_MM, MX_SEAT, rimRaiseMax } from '../src/geometry/blockKeycaps.ts';
import { BODY_DIMS, buildKeyBody, keyPitch, wellSize, type KeyCell } from '../src/geometry/keyBody.ts';
import type { BlockKeycap, BlockStyle, BlockTexture, BuildParams, BuildRegion, ClickerPart } from '../src/types.ts';

const A = (p: string) =>
  readFileSync(join(process.cwd(), 'apps/clicker-generator/public/assets', p)).buffer as ArrayBuffer;

const wasm: any = await Module();
wasm.setup();

function normalisedSocket(buf: ArrayBuffer) {
  const raw = readModel(buf, 'asset.3mf');
  const mesh = new wasm.Mesh({ numProp: 3, vertProperties: raw.positions, triVerts: raw.indices });
  mesh.merge();
  const s = wasm.Manifold.ofMesh(mesh);
  const bb = s.boundingBox();
  const out = s.translate([-(bb.min[0] + bb.max[0]) / 2, -(bb.min[1] + bb.max[1]) / 2, -bb.max[2]]);
  s.delete();
  return out;
}
const socket = normalisedSocket(A('switch/mx/mx-socket.3mf'));
const keycapJson = JSON.parse(
  readFileSync(join(process.cwd(), 'apps/clicker-generator/public/assets/keycap.json'), 'utf-8'),
);
const keycapAsset = { shell: { positions: keycapJson.positions, indices: keycapJson.indices }, stem: keycapJson.stem ?? null, meta: keycapJson.meta };

let failures = 0;
const check = (name: string, ok: boolean, detail: string) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  —  ${detail}`);
  if (!ok) failures++;
};

/** Every edge shared by exactly two triangles. */
const closed = (p: { triVerts: Uint32Array }): boolean => {
  const edges = new Map<string, number>();
  const t = p.triVerts;
  for (let i = 0; i < t.length; i += 3) {
    for (let e = 0; e < 3; e++) {
      const a = t[i + e], b = t[i + ((e + 1) % 3)];
      const k = a < b ? `${a}_${b}` : `${b}_${a}`;
      edges.set(k, (edges.get(k) ?? 0) + 1);
    }
  }
  return [...edges.values()].every((c) => c === 2);
};
const solidOfPart = (p: ClickerPart) => {
  const mesh = new wasm.Mesh({ numProp: p.numProp, vertProperties: p.vertProperties, triVerts: p.triVerts });
  mesh.merge();
  return wasm.Manifold.ofMesh(mesh);
};
/** Is there material at (x, y, z)? A 0.2 mm cube, intersected. */
const solidAt = (s: any, x: number, y: number, z: number): boolean => {
  const probe = wasm.Manifold.cube([0.2, 0.2, 0.2], true).translate([x, y, z]);
  const hit = s.intersect(probe);
  const v = hit.volume();
  probe.delete(); hit.delete();
  return v > 0.004;
};
const bboxOfRings = (rings: number[][][]) => {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const r of rings) for (const [x, y] of r) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); }
  return { w: c - a, h: d - b };
};

// ---------------------------------------------------------------------------------------------
// The default body is the CAD block it replaced.
// ---------------------------------------------------------------------------------------------
{
  const one = buildKeyBody(wasm, [{ row: 0, col: 0 }], { style: 'walls', texture: 'smooth', dims: { cap: 18.135 } });
  const s = one.solid;
  const bb = s.boundingBox();
  const W = bb.max[0] - bb.min[0];
  const H = bb.max[2] - bb.min[2];
  // The CAD block: 23.93 × 23.59 × 17.64, Z −9.73..7.91, well 20.52 × 20.09, floor +0.27.
  check('one key is the CAD block\'s size', Math.abs(W - 23.76) < 0.25 && Math.abs(H - 17.64) < 0.01,
    `${W.toFixed(2)} × ${(bb.max[1] - bb.min[1]).toFixed(2)} × ${H.toFixed(2)} mm, CAD 23.93 × 23.59 × 17.64`);
  check('same underside and rim height', Math.abs(bb.min[2] - BODY_DIMS.bottomZ) < 1e-3 && Math.abs(bb.max[2] - BODY_DIMS.rimZ) < 1e-3,
    `Z ${bb.min[2].toFixed(3)} .. ${bb.max[2].toFixed(3)}`);
  const well = bboxOfRings(s.slice(4).toPolygons().filter((r: number[][]) => bboxOfRings([r]).w < 22));
  check('the keycap well is the CAD well, made square', Math.abs(well.w - wellSize(BODY_DIMS)) < 0.05 && Math.abs(well.w - well.h) < 0.01,
    `${well.w.toFixed(2)} × ${well.h.toFixed(2)} mm, CAD 20.52 × 20.09`);
  const wall = (W - well.w) / 2;
  check('the wall is 1.75 mm, as on the CAD block', Math.abs(wall - 1.75) < 0.1, `${wall.toFixed(2)} mm`);
  one.solid.delete();
}

// ---------------------------------------------------------------------------------------------
// The switch pocket and the well floor through buildBlocks, the way the app builds it.
// ---------------------------------------------------------------------------------------------
const square = (s: number): [number, number][] => [[-s, -s], [s, -s], [s, s], [-s, s]];
const region = (k: number): BuildRegion => ({ filamentRgb: [20, 20, 20], coverage: 1, rings: [square(0.3)], partName: `top-color-${k}-0` });
const hole = (k: number): BuildRegion => ({ filamentRgb: [20, 20, 20], coverage: 1, rings: [], partName: `top-color-${k}-0` });
const base = {
  baseShape: 'square', capWidthMm: 35, topThickness: 1.5, imageDepth: 0.8, imageMargin: 2.5,
  borderWidth: 3.5, capProud: 1.2, tolerance: 0.4, stemFitMm: 0, socketFitPct: 0,
  imageOffset: { x: 0, y: 0 }, colorBleed: 0.05, stepHeight: 0.4, travel: 3.8,
  floorThickness: 1.2, switches: [{ x: 0, y: 0, rotation: 0 }],
  keychain: { enabled: false, style: 'loop', angleDeg: 90, holeDiameterMm: 5.2, offsetMm: 0 },
  baseFilamentRgb: [240, 240, 240], bodyColorRgb: [40, 40, 40],
  componentHeights: {}, edgeSettings: [], extrudeChamfer: false,
  blockOrientation: 'horizontal', legendScale: 1, legendBold: 0, keychainEnd: 'left',
} as unknown as BuildParams;
const run = (regions: BuildRegion[], p: Partial<BuildParams>) =>
  buildBlocks(wasm, socket, keycapAsset as never, regions, { ...base, ...p });
const bodyOf = (parts: ClickerPart[]) => parts.filter((p) => p.name.startsWith('block-'));

{
  const out = run([region(0)], {});
  const body = solidOfPart(bodyOf(out.parts)[0]);
  const ring = body.slice(-0.7).toPolygons().map((r: number[][]) => bboxOfRings([r])).sort((a: any, b: any) => a.w - b.w)[0];
  check('the switch opening is still the CAD shells\' 13.93 mm', Math.abs(ring.w - BLOCK_POCKET_MM) < 0.02 && Math.abs(ring.h - BLOCK_POCKET_MM) < 0.02,
    `${ring.w.toFixed(3)} × ${ring.h.toFixed(3)} mm`);
  const opening = body.slice(0.15).toPolygons().map((r: number[][]) => bboxOfRings([r])).sort((a: any, b: any) => a.w - b.w)[0];
  check('and it runs up through the plate to the well floor', Math.abs(opening.w - BLOCK_POCKET_MM) < 0.02,
    `${opening.w.toFixed(3)} mm at Z 0.15`);
  check('the well floor is where the shells had it, so the switch and cap sit the same',
    solidAt(body, 8.5, 8.5, BODY_DIMS.floorZ - 0.15) && !solidAt(body, 8.5, 8.5, BODY_DIMS.floorZ + 0.15)
      && out.switchPlacements[0].z === BODY_DIMS.floorZ,
    `floor top at ${BODY_DIMS.floorZ} mm, switch seated at ${out.switchPlacements[0].z}`);
  body.delete();
}

// ---------------------------------------------------------------------------------------------
// Every layout × style × texture.
// ---------------------------------------------------------------------------------------------
type Lay = { name: string; regions: BuildRegion[]; params: Partial<BuildParams>; keys: number };
const R = (n: number) => Array.from({ length: n }, (_, k) => region(k));
const layouts: Lay[] = [
  { name: 'row of 5', regions: R(5), params: { blockOrientation: 'horizontal' }, keys: 5 },
  { name: 'column of 3', regions: R(3), params: { blockOrientation: 'vertical' }, keys: 3 },
  { name: '3x3', regions: R(9), params: { blockOrientation: 'grid', blockColumns: 3 }, keys: 9 },
  { name: 'WASD', regions: [hole(0), region(1), hole(2), region(3), region(4), region(5)], params: { blockOrientation: 'grid', blockColumns: 3 }, keys: 4 },
  { name: 'ring of 8', regions: [region(0), region(1), region(2), region(3), hole(4), region(5), region(6), region(7), region(8)], params: { blockOrientation: 'grid', blockColumns: 3 }, keys: 8 },
];
const styles: BlockStyle[] = ['walls', 'open'];
const textures: BlockTexture[] = ['smooth', 'knurl', 'ribs', 'flutes', 'dots', 'chevron', 'hearts', 'polka'];

let slowest = 0;
for (const lay of layouts) {
  for (const style of styles) {
    for (const texture of textures) {
      const t0 = performance.now();
      const out = run(lay.regions, { ...lay.params, blockStyle: style, blockTexture: texture });
      const ms = performance.now() - t0;
      slowest = Math.max(slowest, ms);
      const bodies = bodyOf(out.parts);
      const ok = bodies.length === 1 && closed(bodies[0]) && out.switchPlacements.length === lay.keys
        && out.parts.filter((p) => p.name.startsWith('cap-')).length === lay.keys;
      check(`${lay.name}, ${style}, ${texture}: one closed body, a switch and a cap per key`, ok,
        `${bodies.length} body, ${out.switchPlacements.length} switches, ${(bodies[0]?.triVerts.length ?? 0) / 3} tris, ${ms.toFixed(0)} ms`);
    }
  }
}
check('even a textured 3x3 builds quickly', slowest < 3000, `slowest ${slowest.toFixed(0)} ms (whole buildBlocks, caps and legends included)`);

// ---------------------------------------------------------------------------------------------
// Shapes: WASD's corners, the ring's middle, walls and no walls.
// ---------------------------------------------------------------------------------------------
{
  const wasdRegions = layouts[3].regions;
  for (const style of styles) {
    const out = run(wasdRegions, { blockOrientation: 'grid', blockColumns: 3, blockStyle: style });
    const body = solidOfPart(bodyOf(out.parts)[0]);
    const p = keyPitch(style);
    // Key centres: W at (0, +p/2); A S D at (−p, −p/2), (0, −p/2), (+p, −p/2). The empty
    // corners are (±p, +p/2).
    const emptyCorner = !solidAt(body, p, p / 2, 0) && !solidAt(body, -p, p / 2, 0);
    check(`WASD (${style}): the two empty corners stay empty`, emptyCorner, `pitch ${p.toFixed(2)} mm`);
    body.delete();
  }
  const ringOut = run(layouts[4].regions, { blockOrientation: 'grid', blockColumns: 3, blockStyle: 'open' });
  const ringBody = solidOfPart(bodyOf(ringOut.parts)[0]);
  check('a ring of keys has a solid middle, not a hole through', solidAt(ringBody, 0, 0, -3) && solidAt(ringBody, 0, 0, BODY_DIMS.rimZ - 0.3),
    'material at the centre, under the rim');
  ringBody.delete();

  // Between two keys of a row, half way up the well: a wall with 'walls', air with 'open'.
  for (const style of styles) {
    const out = run(R(2), { blockStyle: style });
    const body = solidOfPart(bodyOf(out.parts)[0]);
    const between = solidAt(body, 0, 0, 4);
    check(style === 'walls' ? "'walls' has a wall between two keys" : "'open' has no wall between two keys",
      style === 'walls' ? between : !between, `material between the keys: ${between}`);
    body.delete();
  }
}

// ---------------------------------------------------------------------------------------------
// A texture only adds material.
// ---------------------------------------------------------------------------------------------
{
  const plain = buildKeyBody(wasm, [{ row: 0, col: 0 }, { row: 0, col: 1 }], { style: 'walls', texture: 'smooth', dims: { cap: 18.135 } });
  for (const texture of ['knurl', 'ribs', 'flutes', 'dots', 'chevron', 'hearts', 'polka'] as BlockTexture[]) {
    const tex = buildKeyBody(wasm, [{ row: 0, col: 0 }, { row: 0, col: 1 }], { style: 'walls', texture, dims: { cap: 18.135 } });
    const inside = plain.solid.subtract(tex.solid);
    const grew = tex.solid.volume() - plain.solid.volume();
    const bb = tex.solid.boundingBox();
    const pb = plain.solid.boundingBox();
    const out = (bb.max[0] - bb.min[0] - (pb.max[0] - pb.min[0])) / 2;
    check(`${texture}: covers the plain body completely and only adds to it`, inside.volume() < 0.5 && grew > 0,
      `plain − textured = ${inside.volume().toFixed(2)} mm³, +${grew.toFixed(0)} mm³, ${out.toFixed(2)} mm proud per side`);
    inside.delete();
    tex.solid.delete();
  }
  plain.solid.delete();
}

// ---------------------------------------------------------------------------------------------
// The keyring loop still hangs off the side it is asked for.
// ---------------------------------------------------------------------------------------------
{
  const kc = { enabled: true, style: 'loop', angleDeg: 90, holeDiameterMm: 5.2, offsetMm: 0 };
  const off = run(R(3), {});
  const offBB = solidOfPart(bodyOf(off.parts)[0]).boundingBox();
  for (const side of ['left', 'right', 'top', 'bottom'] as const) {
    const out = run(R(3), { keychain: kc as never, keychainEnd: side });
    const bb = solidOfPart(bodyOf(out.parts)[0]).boundingBox();
    const grew = side === 'left' ? offBB.min[0] - bb.min[0]
      : side === 'right' ? bb.max[0] - offBB.max[0]
      : side === 'top' ? bb.max[1] - offBB.max[1]
      : offBB.min[1] - bb.min[1];
    check(`keyring on the ${side}: the body reaches out that way`, grew > 5 && closed(bodyOf(out.parts)[0]), `+${grew.toFixed(1)} mm`);
  }
}

// ---------------------------------------------------------------------------------------------
// Body rim height: the rim rises, nothing else moves, and the keycaps always stand proud of it.
// ---------------------------------------------------------------------------------------------
{
  const topOf = (parts: ClickerPart[], prefix: string) => {
    let top = -Infinity;
    for (const p of parts) {
      if (!p.name.startsWith(prefix)) continue;
      for (let i = 2; i < p.vertProperties.length; i += p.numProp) top = Math.max(top, p.vertProperties[i]);
    }
    return top;
  };
  const sameParts = (a: ClickerPart[], b: ClickerPart[]) => a.length === b.length && a.every((p, i) =>
    p.name === b[i].name && p.vertProperties.length === b[i].vertProperties.length
      && p.vertProperties.every((v, k) => v === b[i].vertProperties[k]));

  const std = run(R(2), {});
  check('a rim raised by 0 is the standard block, vertex for vertex', sameParts(std.parts, run(R(2), { blockRimRaiseMm: 0 }).parts),
    `${std.parts.length} parts`);

  const raised = run(R(2), { blockRimRaiseMm: 3 });
  const body = solidOfPart(bodyOf(raised.parts)[0]);
  const bb = body.boundingBox();
  check('raising the rim 3 mm adds 3 mm at the top and nothing at the underside',
    Math.abs(bb.max[2] - (BODY_DIMS.rimZ + 3)) < 1e-3 && Math.abs(bb.min[2] - BODY_DIMS.bottomZ) < 1e-3 && closed(bodyOf(raised.parts)[0]),
    `Z ${bb.min[2].toFixed(3)} .. ${bb.max[2].toFixed(3)}`);
  check('the keycaps and switches stay where they were',
    topOf(raised.parts, 'cap-') === topOf(std.parts, 'cap-')
      && raised.switchPlacements.every((s, i) => s.z === std.switchPlacements[i].z && s.x === std.switchPlacements[i].x),
    `cap top ${topOf(raised.parts, 'cap-').toFixed(3)} mm`);
  // The wells rise with the rim, so a keycap still moves freely: it touches the body nowhere.
  let touching = 0;
  for (const p of raised.parts.filter((q) => q.name.startsWith('cap-'))) {
    const cap = solidOfPart(p);
    const hit = cap.intersect(body);
    touching += hit.volume();
    hit.delete();
    cap.delete();
  }
  check('the keycaps sit free in the taller wells', touching < 1e-3, `${touching.toFixed(4)} mm³ of cap inside the body`);
  body.delete();

  // The app's travel, the slider's top end: no clamp, no warning.
  const top = run(R(2), { blockRimRaiseMm: RIM_RAISE_MAX_MM, travel: 4 });
  check('the slider\'s highest rim builds as asked, with no warning',
    Math.abs(topOf(top.parts, 'block-') - (BODY_DIMS.rimZ + RIM_RAISE_MAX_MM)) < 1e-3 && !top.warnings.length,
    `rim ${topOf(top.parts, 'block-').toFixed(3)} mm, warnings: ${top.warnings.join(' | ') || 'none'}`);

  const tooHigh = run(R(2), { blockRimRaiseMm: 20 });
  const capTop = topOf(tooHigh.parts, 'cap-');
  const rim = topOf(tooHigh.parts, 'block-');
  check('a rim asked to rise past the keycaps stops 2 mm below their top, and says so',
    Math.abs(capTop - rim - MIN_CAP_PROUD_MM) < 1e-3 && tooHigh.warnings.some((w) => w.includes('rim stops')),
    `cap ${(capTop - rim).toFixed(3)} mm proud; ${tooHigh.warnings.join(' | ')}`);

  const textured = run(R(9), { blockOrientation: 'grid', blockColumns: 3, blockTexture: 'knurl', blockRimRaiseMm: RIM_RAISE_MAX_MM });
  check('a knurled 3x3 with the rim all the way up is still one closed body',
    bodyOf(textured.parts).length === 1 && closed(bodyOf(textured.parts)[0]), `${(bodyOf(textured.parts)[0].triVerts.length / 3)} tris`);
}

// ---------------------------------------------------------------------------------------------
// The keycap: Standard, Standard cut shorter, Low profile and Thocky.
// ---------------------------------------------------------------------------------------------
{
  const capFile = (file: string) => {
    const j = JSON.parse(readFileSync(join(process.cwd(), 'apps/clicker-generator/public', file), 'utf-8'));
    return { shell: { positions: j.positions, indices: j.indices }, stem: j.stem ?? null, meta: j.meta };
  };
  const caps = Object.fromEntries(BLOCK_KEYCAP_IDS.map((id) => [id, capFile(BLOCK_KEYCAPS[id].file)]));

  // The switch as the worker hands it to the build: the sizes written down (`MX_SEAT`).
  const seat = MX_SEAT;

  // What mount.ts sends: a travel of 4 mm.
  const build = (regions: BuildRegion[], p: Partial<BuildParams>) =>
    buildBlocks(wasm, socket, caps as never, regions, { ...base, travel: 4, ...p }, seat);
  const isCap = (n: string) => /^cap-\d+$/.test(n);
  const isInk = (n: string) => n.startsWith('top-color-');
  const zOf = (parts: ClickerPart[], is: (name: string) => boolean) => {
    let lo = Infinity, hi = -Infinity;
    for (const p of parts) {
      if (!is(p.name)) continue;
      for (let i = 2; i < p.vertProperties.length; i += p.numProp) {
        lo = Math.min(lo, p.vertProperties[i]);
        hi = Math.max(hi, p.vertProperties[i]);
      }
    }
    return { lo, hi };
  };
  const same = (a: ClickerPart[], b: ClickerPart[]) => a.length === b.length && a.every((p, i) =>
    p.name === b[i].name && p.vertProperties.length === b[i].vertProperties.length
      && p.vertProperties.every((v, k) => v === b[i].vertProperties[k])
      && p.triVerts.length === b[i].triVerts.length && p.triVerts.every((v, k) => v === b[i].triVerts[k]));
  /** How much of the keycaps is inside the body: none, when every cap is free in its well. */
  const capsInBody = (parts: ClickerPart[]) => {
    const body = solidOfPart(bodyOf(parts)[0]);
    let v = 0;
    for (const p of parts.filter((q) => isCap(q.name))) {
      const cap = solidOfPart(p);
      const hit = cap.intersect(body);
      v += hit.volume();
      hit.delete();
      cap.delete();
    }
    body.delete();
    return v;
  };
  /** The widths of the rings a slice of a cap cuts near the switch's axis: the skirt's, the
   *  stem's and its cross hole's. */
  const ringsAt = (part: ClickerPart, z: number) => {
    const s = solidOfPart(part);
    const cs = s.slice(z);
    const widths = cs.toPolygons().map((r: number[][]) => bboxOfRings([r]).w).sort((a: number, b: number) => a - b);
    cs.delete();
    s.delete();
    return widths as number[];
  };
  /** The cross hole's width half way up a stem: the smallest ring there. */
  const crossHole = (part: ClickerPart, z: number) => ringsAt(part, z)[0];

  // Standard, as it always was.
  const plain = run(R(2), {});
  const picked = buildBlocks(wasm, socket, caps as never, R(2), { ...base, blockKeycap: 'standard', blockCapLowerMm: 0 }, seat);
  check('Standard picked from the three, cut by 0: the standard block, vertex for vertex', same(plain.parts, picked.parts),
    `${plain.parts.length} parts`);

  // Cut shorter: the top comes down, nothing else moves.
  const uncut = build(R(2), {});
  const cut = build(R(2), { blockCapLowerMm: 3 });
  const [u, c] = [zOf(uncut.parts, isCap), zOf(cut.parts, isCap)];
  check('Keycap height 3 mm lower: the keycaps\' tops come down 3 mm', Math.abs(u.hi - 3 - c.hi) < 1e-3,
    `cap ${(u.hi - u.lo).toFixed(2)} → ${(c.hi - c.lo).toFixed(2)} mm tall`);
  const capU = uncut.parts.find((p) => p.name === 'cap-0')!;
  const capC = cut.parts.find((p) => p.name === 'cap-0')!;
  const stemU = ringsAt(capU, u.lo + 0.05).filter((w) => w < 10);
  const stemC = ringsAt(capC, c.lo + 0.05).filter((w) => w < 10);
  check('…their skirts and stems still stand on the same seat',
    Math.abs(u.lo - c.lo) < 1e-3 && stemU.length >= 2 && stemU.length === stemC.length && stemU.every((w, i) => Math.abs(w - stemC[i]) < 1e-3)
      && ringsAt(capC, c.lo + 0.05).some((w) => w > 14),
    `bottom ${u.lo.toFixed(3)} → ${c.lo.toFixed(3)} mm; stem rings ${stemU.map((w) => w.toFixed(2)).join(', ')} → ${stemC.map((w) => w.toFixed(2)).join(', ')}`);
  check('…the body, the switches and the rim do not move', same(bodyOf(uncut.parts), bodyOf(cut.parts))
    && cut.switchPlacements.every((s, i) => s.z === uncut.switchPlacements[i].z), '');
  const cutInBody = capsInBody(cut.parts);
  check('…and the shorter caps are closed and free in their wells',
    cut.parts.filter((p) => isCap(p.name)).every(closed) && closed(bodyOf(cut.parts)[0]) && cutInBody < 1e-3,
    `${cutInBody.toFixed(4)} mm³ of cap inside the body`);
  const limit = zOf(build(R(2), { blockCapLowerMm: 9 }).parts, isCap);
  check(`a cut asked past ${CAP_LOWER_MAX_MM} mm stops there: 7.3 mm tall`,
    Math.abs(u.hi - CAP_LOWER_MAX_MM - limit.hi) < 1e-3 && (limit.hi - limit.lo).toFixed(1) === '7.3',
    `${(limit.hi - limit.lo).toFixed(3)} mm tall`);
  const shortRim = build(R(2), { blockCapLowerMm: CAP_LOWER_MAX_MM, blockRimRaiseMm: 6 });
  const shortTop = zOf(shortRim.parts, isCap).hi;
  const shortRimZ = zOf(shortRim.parts, (n) => n.startsWith('block-')).hi;
  check('the shortest cap with the rim all the way up: the rim stops 2 mm below the caps, and says so',
    Math.abs(shortTop - shortRimZ - MIN_CAP_PROUD_MM) < 1e-3 && shortRim.warnings.some((w) => w.includes('rim stops')),
    `cap ${(shortTop - shortRimZ).toFixed(3)} mm proud; ${shortRim.warnings.join(' | ')}`);
  for (const lower of [0, 3, CAP_LOWER_MAX_MM]) {
    const max = rimRaiseMax('standard', lower);
    const out = build(R(2), { blockCapLowerMm: lower, blockRimRaiseMm: max });
    check(`Standard cut ${lower} mm: the highest rim the slider offers (${max} mm up) builds as asked`,
      Math.abs(zOf(out.parts, (n) => n.startsWith('block-')).hi - (BODY_DIMS.rimZ + max)) < 1e-3 && !out.warnings.length,
      out.warnings.join(' | ') || 'no warnings');
  }

  // Low profile and Thocky.
  const twoLayouts = [layouts[0], layouts[2]];
  const drawn = (profile: BlockKeycap) => caps[profile].meta as { stemBbox: { min: number[]; max: number[] } };
  for (const profile of ['low', 'thocky'] as const) {
    const sb = drawn(profile).stemBbox;
    const socketMm = sb.max[2] - sb.min[2];
    // Where the switch really holds it: on the slider, or on the cross when the socket is too
    // shallow to reach the slider.
    const seatZ = BODY_DIMS.floorZ + Math.max(seat.slider, seat.tip - socketMm);
    for (const lay of twoLayouts) {
      const out = build(lay.regions, { ...lay.params, blockKeycap: profile, stemFitMm: 0.1 });
      const bodies = bodyOf(out.parts);
      const capParts = out.parts.filter((p) => isCap(p.name));
      const inks = out.parts.filter((p) => isInk(p.name));
      const z = zOf(out.parts, isCap);
      const rim = zOf(out.parts, (n) => n.startsWith('block-')).hi;
      const inBody = capsInBody(out.parts);
      check(`${profile}, ${lay.name}: one closed body, a switch, a cap and a letter per key`,
        bodies.length === 1 && closed(bodies[0]) && capParts.every(closed) && out.switchPlacements.length === lay.keys
          && capParts.length === lay.keys && inks.length === lay.keys,
        `${bodies.length} body, ${out.switchPlacements.length} switches, ${capParts.length} caps, ${inks.length} letters`);
      check(`${profile}, ${lay.name}: seated where the switch holds it, free in its well and ${MIN_CAP_PROUD_MM} mm or more proud`,
        Math.abs(z.lo - seatZ) < 1e-3 && inBody < 1e-3 && z.hi - rim >= MIN_CAP_PROUD_MM - 1e-3,
        `stem on ${(z.lo - BODY_DIMS.floorZ).toFixed(3)} mm (switch holds it at ${(seatZ - BODY_DIMS.floorZ).toFixed(3)}), top ${z.hi.toFixed(2)}, ${(z.hi - rim).toFixed(2)} mm proud, ${inBody.toFixed(4)} mm³ in the body`);
      check(`${profile}, ${lay.name}: Stem fit is applied, and every letter is 0.8 mm of ink`,
        !out.warnings.some((w) => /stem fit/i.test(w)) && inks.every((p) => Math.abs(zOf([p], () => true).hi - zOf([p], () => true).lo - 0.8) < 0.01),
        `${out.warnings.join(' | ') || 'no warnings'}; ink ${inks.map((p) => (zOf([p], () => true).hi - zOf([p], () => true).lo).toFixed(3)).join(', ')} mm`);
    }
    const max = rimRaiseMax(profile);
    const top = build(R(2), { blockKeycap: profile, blockRimRaiseMm: max });
    const topZ = zOf(top.parts, isCap).hi;
    const topRim = zOf(top.parts, (n) => n.startsWith('block-')).hi;
    check(`${profile}: the highest rim the slider offers (${max} mm up) builds as asked, the caps still ${MIN_CAP_PROUD_MM} mm proud`,
      Math.abs(topRim - (BODY_DIMS.rimZ + max)) < 1e-3 && topZ - topRim >= MIN_CAP_PROUD_MM - 1e-3 && !top.warnings.length,
      `${(topZ - topRim).toFixed(2)} mm proud; ${top.warnings.join(' | ') || 'no warnings'}`);
    const over = build(R(2), { blockKeycap: profile, blockRimRaiseMm: RIM_RAISE_MAX_MM });
    const overTop = zOf(over.parts, isCap).hi;
    const overRim = zOf(over.parts, (n) => n.startsWith('block-')).hi;
    check(`${profile}: a rim asked higher still stops ${MIN_CAP_PROUD_MM} mm below the caps, and says so`,
      Math.abs(overTop - overRim - MIN_CAP_PROUD_MM) < 1e-3 && over.warnings.some((w) => w.includes('rim stops')),
      `${(overTop - overRim).toFixed(3)} mm proud`);
    const blanks = build([hole(0), hole(1)], { blockKeycap: profile, blockKeys: [true, true] });
    check(`${profile}: a blank set wears it too`,
      blanks.parts.filter((p) => isCap(p.name)).length === 2 && !blanks.parts.some((p) => isInk(p.name))
        && Math.abs(zOf(blanks.parts, isCap).hi - zOf(top.parts, isCap).hi) < 1e-3,
      `${blanks.parts.filter((p) => isCap(p.name)).length} plain caps, top ${zOf(blanks.parts, isCap).hi.toFixed(2)} mm`);
  }

  // One Stem fit, one grip: Thocky's cross hole is drawn looser, so it is built 0.2 mm tighter.
  for (const profile of BLOCK_KEYCAP_IDS) {
    const one = build([region(0)], { blockKeycap: profile });
    const z = zOf(one.parts, isCap);
    const sb = drawn(profile).stemBbox;
    const mid = (sb.max[2] - sb.min[2]) / 2;
    const raw = caps[profile];
    const stem = (() => {
      const mesh = new wasm.Mesh({ numProp: 3, vertProperties: new Float32Array(raw.stem.positions), triVerts: new Uint32Array(raw.stem.indices) });
      mesh.merge();
      const s = wasm.Manifold.ofMesh(mesh);
      const [cx, cy] = raw.meta.center;
      const moved = s.translate([-cx, -cy, 0]);
      s.delete();
      return moved;
    })();
    const asDrawn = (() => {
      const cs = stem.slice(sb.min[2] + mid);
      const w = cs.toPolygons().map((r: number[][]) => bboxOfRings([r]).w).sort((a: number, b: number) => a - b)[0];
      cs.delete();
      return w as number;
    })();
    stem.delete();
    const built = crossHole(one.parts.find((p) => p.name === 'cap-0')!, z.lo + mid);
    const want = -BLOCK_KEYCAPS[profile].stemFitMm;
    check(`${profile}: at Stem fit 0 the cross hole is ${want ? `${want} mm tighter than drawn` : 'as drawn'}`,
      Math.abs(asDrawn - built - want) < 0.01, `${asDrawn.toFixed(3)} → ${built.toFixed(3)} mm`);
  }

  // Low profile's cap has Standard's footprint, so its body is Standard's.
  const lowBody = bodyOf(build(R(3), { blockKeycap: 'low' }).parts)[0];
  const stdBody = bodyOf(build(R(3), {}).parts)[0];
  let drift = lowBody.vertProperties.length === stdBody.vertProperties.length ? 0 : Infinity;
  for (let i = 0; drift < Infinity && i < lowBody.vertProperties.length; i++) {
    drift = Math.max(drift, Math.abs(lowBody.vertProperties[i] - stdBody.vertProperties[i]));
  }
  check('Low profile sits in the Standard body', drift < 1e-4, `${drift} mm apart at most`);

  // -------------------------------------------------------------------------------------------
  // The keycap's width, length and height, and the body round it, each set on its own. None of
  // them may move how a cap meets its switch: the stem, its socket and the skirt's inside stay.
  // -------------------------------------------------------------------------------------------
  const sizeOf = (part: ClickerPart) => {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < part.vertProperties.length; i += part.numProp) {
      x0 = Math.min(x0, part.vertProperties[i]); x1 = Math.max(x1, part.vertProperties[i]);
      y0 = Math.min(y0, part.vertProperties[i + 1]); y1 = Math.max(y1, part.vertProperties[i + 1]);
    }
    return [x1 - x0, y1 - y0];
  };
  const cap0 = (out: { parts: ClickerPart[] }) => out.parts.find((p) => p.name === 'cap-0')!;
  const asDrawn = build(R(2), {});
  const [dw, dl] = sizeOf(cap0(asDrawn));
  const dz = zOf(asDrawn.parts, isCap);

  const wide = build(R(2), { blockCapGrowXMm: 2, blockCapGrowYMm: 1 });
  const [ww, wl] = sizeOf(cap0(wide));
  check('Keycap width +2 and length +1: the caps are that much wider and longer',
    Math.abs(ww - dw - 2) < 0.02 && Math.abs(wl - dl - 1) < 0.02, `${dw.toFixed(2)} x ${dl.toFixed(2)} -> ${ww.toFixed(2)} x ${wl.toFixed(2)} mm`);
  // Near the bottom of the skirt: the skirt's inside (the widest ring under the outside) and the
  // stem's rings, as drawn.
  const inner = (part: ClickerPart, z: number) => ringsAt(part, z).slice(0, -1).filter((w) => w > 10);
  const stemRings = (part: ClickerPart, z: number) => ringsAt(part, z).filter((w) => w < 10);
  const zs = [dz.lo + 0.3, dz.lo + 3, dz.lo + 6];
  check('…their insides and their stems are exactly as drawn at every height',
    zs.every((z) => {
      const a = [...inner(cap0(asDrawn), z), ...stemRings(cap0(asDrawn), z)];
      const b = [...inner(cap0(wide), z), ...stemRings(cap0(wide), z)];
      return a.length >= 2 && a.length === b.length && a.every((w, i) => Math.abs(w - b[i]) < 0.01);
    }), zs.map((z) => `${inner(cap0(asDrawn), z).map((w) => w.toFixed(2))} -> ${inner(cap0(wide), z).map((w) => w.toFixed(2))}`).join('; '));
  check('…they sit on the same seat, stand as tall, are closed, and are free in their wells',
    Math.abs(zOf(wide.parts, isCap).lo - dz.lo) < 1e-3 && Math.abs(zOf(wide.parts, isCap).hi - dz.hi) < 1e-3
      && wide.parts.filter((p) => isCap(p.name)).every(closed) && closed(bodyOf(wide.parts)[0]) && capsInBody(wide.parts) < 1e-3,
    `${capsInBody(wide.parts).toFixed(4)} mm³ of cap inside the body`);
  const [bw0, bl0] = sizeOf(bodyOf(asDrawn.parts)[0]);
  const [bw1, bl1] = sizeOf(bodyOf(wide.parts)[0]);
  check('…and the body grows round them: 2 mm a key across, 1 mm front to back',
    Math.abs(bw1 - bw0 - 4) < 0.02 && Math.abs(bl1 - bl0 - 1) < 0.02, `${bw0.toFixed(2)} x ${bl0.toFixed(2)} -> ${bw1.toFixed(2)} x ${bl1.toFixed(2)} mm`);
  const narrow = build(R(1), { blockCapGrowXMm: -9 });
  check('narrower stops at 0.8 mm off, where the wall is two lines', Math.abs(sizeOf(cap0(narrow))[0] - (dw - 0.8)) < 0.02,
    `${sizeOf(cap0(narrow))[0].toFixed(2)} mm`);

  for (const profile of BLOCK_KEYCAP_IDS) {
    const drawn = build(R(1), { blockKeycap: profile });
    const tall = build(R(1), { blockKeycap: profile, blockCapTallerMm: 3 });
    const [a, b] = [zOf(drawn.parts, isCap), zOf(tall.parts, isCap)];
    const socketTop = a.lo + BLOCK_KEYCAPS[profile].socketMm;
    // The cross hole, just under the drawn socket's top, and solid stem 1 mm over it.
    const hole = (out: { parts: ClickerPart[] }, z: number) => stemRings(cap0(out), z).length;
    check(`${profile} 3 mm taller: its top rises 3 mm and its bottom stays`,
      Math.abs(b.hi - a.hi - 3) < 1e-3 && Math.abs(b.lo - a.lo) < 1e-3, `${(a.hi - a.lo).toFixed(2)} -> ${(b.hi - b.lo).toFixed(2)} mm tall`);
    check(`…its socket is as deep as drawn, solid above`,
      hole(tall, socketTop - 0.3) === hole(drawn, socketTop - 0.3) && hole(tall, socketTop - 0.3) >= 2 && hole(tall, socketTop + 1) === 1,
      `rings under the top ${hole(drawn, socketTop - 0.3)} -> ${hole(tall, socketTop - 0.3)}, over it ${hole(tall, socketTop + 1)}`);
    check(`…closed, and free in its well`, closed(cap0(tall)) && capsInBody(tall.parts) < 1e-3, `${capsInBody(tall.parts).toFixed(4)} mm³`);
  }

  const snug = build(R(3), { blockGapMm: 0.4, blockWallMm: 2.5, blockInnerWallMm: 1.4 });
  const [sw0] = sizeOf(bodyOf(build(R(3), {}).parts)[0]);
  const [sw1, sl1] = sizeOf(bodyOf(snug.parts)[0]);
  const want = 3 * (dw + 0.8) + 2 * 1.4 + 2 * 2.5;
  check('Gap 0.4, outer wall 2.5, wall between keys 1.4: the body is that size, and the caps still free',
    Math.abs(sw1 - want) < 0.05 && Math.abs(sl1 - (dl + 0.8 + 5)) < 0.05 && capsInBody(snug.parts) < 1e-3 && closed(bodyOf(snug.parts)[0]),
    `${sw0.toFixed(2)} -> ${sw1.toFixed(2)} x ${sl1.toFixed(2)} mm (asked ${want.toFixed(2)})`);
  const openSnug = solidOfPart(bodyOf(build(R(3), { blockStyle: 'open', blockGapMm: 0.3 }).parts)[0]);
  const wells = openSnug.slice(4).toPolygons().length;
  openSnug.delete();
  check('Borders off with the smallest gap: still one well round every key', wells === 2, `${wells} rings at Z 4 (outside + one well)`);

  const low = build(R(2), { blockRimRaiseMm: -3 });
  const lowest = build(R(2), { blockRimRaiseMm: -40 });
  const rimOf = (out: { parts: ClickerPart[] }) => zOf(out.parts, (n) => n.startsWith('block-')).hi;
  check('Body rim height 3 mm lower: the rim comes down 3 mm; asked lower, it stops at the caps\' skirts',
    Math.abs(rimOf(low) - (BODY_DIMS.rimZ - 3)) < 1e-3 && Math.abs(rimOf(lowest) - dz.lo) < 1e-3 && closed(bodyOf(lowest.parts)[0]),
    `rim ${rimOf(low).toFixed(3)}, lowest ${rimOf(lowest).toFixed(3)}, skirt at ${dz.lo.toFixed(3)} mm`);

  // A whole number on one key: as big as the letters where it fits, smaller where it does not,
  // and never shrinking the letters beside it.
  const glyph = (w: number, h: number): [number, number][] => [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];
  const key = (k: number, w: number, own = false): BuildRegion => ({ ...region(k), rings: [glyph(w, 1)], ...(own ? { ownFit: true } : {}) });
  const inkW = (out: { parts: ClickerPart[] }, k: number) => sizeOf(out.parts.find((p) => p.name === `top-color-${k}-0`)!)[0];
  const letters = build([key(0, 0.7), key(1, 0.7)], {});
  const withNumber = build([key(0, 0.7), key(1, 1.6, true)], {});
  check('a key with "25" on it leaves the letter beside it its size, and fits the cap top itself',
    Math.abs(inkW(withNumber, 0) - inkW(letters, 0)) < 0.01 && inkW(withNumber, 1) < 15.2 - 4.2 + 0.01 && inkW(withNumber, 1) > inkW(letters, 0),
    `letter ${inkW(letters, 0).toFixed(2)} -> ${inkW(withNumber, 0).toFixed(2)} mm, number ${inkW(withNumber, 1).toFixed(2)} mm`);
}

console.log(failures ? `\n${failures} FAILED` : '\nthe generated block body holds');
process.exit(failures ? 1 : 0);

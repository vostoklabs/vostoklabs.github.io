// The shapes that do not stand on a foot disc, through the screen's own path (prepare →
// buildBauble), with no browser:
//
//   - the Icicle prints upside down, standing on its neck: its point is a true point (the last
//     layers narrower than one 0.4 mm line), nothing faces down flatter than 30° as it prints (the
//     cavity's far end a steep cone, the bore's inner end and the thread's end over air), the
//     hanger still screws home in the same bore, the provenance voids are buried in its solid tip,
//     words and patterns build on it, the tall brim holds it
//   - the jingle bell: a top half, a lower half and a ball, each closed and printing with nothing
//     facing down past the rule; closed, the halves never overlap, meet on their rims and their
//     thread is engaged; four holes at the ends of a cross slot (an X from below), every ceiling
//     they cut 45° or more as it prints; the ball is free inside and cannot pass a hole or the
//     cross; the hanger
//     screws into the top half; the words stay on the top half, off the joint; the pieces stand
//     apart on plate 1 and are held to the printer's plate; the voids are buried in the band
//   - the open bell: open through (mouth and bore), on a 3 mm rim, the flare's inside at the rule
//   - no heap growth over repeated builds of each
//
// Run: pnpm --filter ornament-studio test (or this file alone, bundled as the "test" script does;
// name sections to run only those: icicle, jingle, open).
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { captureHeaps, heapInUse } from '../../../packages/laser/tests/heap-probe.mjs';
import { BODY, RELIEF_DEFAULTS, THREAD, printsOnNeck, reliefMesh } from '@vostok/turned';
import { JINGLE, jingleSizes, jointOf, piecesFit } from '../src/geometry/bells';
import { DEFAULT_SETTINGS, defaultFontOf, type OrnamentSettings } from '../src/state';
import { prepare, requestOf } from '../src/prepare';
import { buildBauble, type MeshOut } from '../src/geometry/build';
import { backdropMasks } from '../src/geometry/backdrop';
import { processFor } from '../src/print';
import type { Pose } from '../src/geometry/bells';
import type { Face } from '../src/words';

const ROOT = join(process.cwd(), '../..');
const FONTS_PKG = join(ROOT, 'packages/fonts');
const opentype = createRequire(join(FONTS_PKG, 'package.json'))('opentype.js');
const file = readFileSync(join(FONTS_PKG, 'src/fonts', `${DEFAULT_SETTINGS.font}.ttf`));
const face: Face = opentype.parse(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));
const supports = (text: string) => [...text].every((ch) => /\s/.test(ch) || face.charToGlyph(ch).index !== 0);

const heaps = captureHeaps();
const Module = (await import(pathToFileURL(join(ROOT, 'packages/manifold-noeval/manifold.js')).href)).default;
const wasm = await Module();
wasm.setup();
const heapOf = heaps[heaps.length - 1];

let failures = 0;
let checks = 0;
function check(ok: boolean, what: string) {
  checks++;
  if (!ok) {
    failures++;
    console.log(`FAIL ${what}`);
  } else if (process.env.VERBOSE) console.log(`ok   ${what}`);
}

const SEEDS = { body: 'test-seed-body', hanger: 'test-seed-hanger' };
const NONE = { body: '', hanger: '' };
const solidOf = (m: MeshOut) => new wasm.Manifold(new wasm.Mesh({ numProp: 3, vertProperties: m.vertProperties, triVerts: m.triVerts }));
/** The face a design opens in (`defaultFontOf`: the jingle bell in the bold face, as the app picks it). */
const faces = new Map<string, Face>([[DEFAULT_SETTINGS.font, face]]);
function faceOf(id: string): Face {
  let f = faces.get(id);
  if (!f) {
    const b = readFileSync(join(FONTS_PKG, 'src/fonts', `${id}.ttf`));
    f = opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)) as Face;
    faces.set(id, f);
  }
  return f;
}
const build = (s: OrnamentSettings, seeds = NONE) => {
  if (s.font === DEFAULT_SETTINGS.font) s = { ...s, font: defaultFontOf(s) };
  const f = faceOf(s.font);
  const prep = prepare(s, f, (text) => [...text].every((ch) => /\s/.test(ch) || f.charToGlyph(ch).index !== 0));
  return { prep, result: buildBauble(wasm, requestOf(s, prep, seeds)) };
};
/** A printed piece where it hangs, as a solid the caller deletes. */
const hungSolid = (m: MeshOut, p?: Pose) => {
  const x = solidOf(m);
  if (!p) return x;
  const y = x.rotate([p.over ? 180 : 0, 0, 0]);
  const z = y.translate([p.x, p.y, p.z]);
  x.delete();
  y.delete();
  return z;
};

/**
 * The area facing down as it prints flatter than `limit` degrees from horizontal, mm², the faces
 * on the plate (z = 0) left out; and the flattest such face, degrees. `from`..`to`: only those
 * triangles (indices into triVerts).
 */
function underside(m: { vertProperties: Float32Array; triVerts: Uint32Array }, limit: number, from = 0, to = m.triVerts.length): { area: number; flattest: number } {
  const v = m.vertProperties;
  const t = m.triVerts;
  let area = 0;
  let flattest = 90;
  for (let i = from; i < to; i += 3) {
    const a = t[i]! * 3, b = t[i + 1]! * 3, c = t[i + 2]! * 3;
    const ux = v[b]! - v[a]!, uy = v[b + 1]! - v[a + 1]!, uz = v[b + 2]! - v[a + 2]!;
    const wx = v[c]! - v[a]!, wy = v[c + 1]! - v[a + 1]!, wz = v[c + 2]! - v[a + 2]!;
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    const l = Math.hypot(nx, ny, nz);
    // Slivers where two cuts meet are float noise, not surfaces.
    if (l / 2 < 1e-4 || nz >= 0) continue;
    if (Math.max(v[a + 2]!, v[b + 2]!, v[c + 2]!) < 1e-3) continue;
    const deg = (Math.acos(Math.min(1, -nz / l)) * 180) / Math.PI;
    flattest = Math.min(flattest, deg);
    if (deg < limit - 0.05) area += l / 2;
  }
  return { area, flattest };
}

/** The widest a mesh is, mm from the axis, between heights z0 and z1. */
function widest(m: MeshOut, z0: number, z1: number): number {
  const v = m.vertProperties;
  let r = 0;
  for (let i = 0; i < v.length; i += 3) if (v[i + 2]! >= z0 && v[i + 2]! <= z1) r = Math.max(r, Math.hypot(v[i]!, v[i + 1]!));
  return r;
}

/** Only these sections when named on the command line (icicle, jingle, open). */
const only = process.argv.slice(2);
const run = (name: string) => !only.length || only.includes(name);

// ---- B1: the Icicle, on its neck ----------------------------------------------------------------
check(printsOnNeck('icicle') && !printsOnNeck('classic') && !printsOnNeck('open-bell') && !printsOnNeck('sleigh-bell'), 'printsOnNeck: the Icicle only');
if (run('icicle')) {
  const cases: [string, Partial<OrnamentSettings>][] = [
    ['smooth 50', { size: 50, pattern: 'smooth', line1: 'Joy' }],
    ['smooth 70', { size: 70, pattern: 'smooth' }],
    ['ridges 70', { size: 70 }],
    ['twist 70', { size: 70, pattern: 'twist', ...RELIEF_DEFAULTS.twist }],
    ['knit 70', { size: 70, pattern: 'knit', ...RELIEF_DEFAULTS.knit }],
    ['diamonds 120', { size: 120, pattern: 'diamonds', ...RELIEF_DEFAULTS.diamonds }],
    ['words on a patch 70', { size: 70, backdrop: 'flat', line1: 'Noel' }],
  ];
  for (const [name, over] of cases) {
    const tag = `icicle ${name}`;
    const s: OrnamentSettings = { ...DEFAULT_SETTINGS, style: 'icicle', ...over };
    // Unseeded: the provenance voids (tiny closed spheres, whose tops face down) come below.
    const { prep, result } = build(s, NONE);
    const o = prep.outline;
    const errors = prep.diagnostics.filter((d) => d.level === 'error');
    check(errors.length === 0, `${tag}: no problems (${errors.map((d) => d.message).join('; ')})`);
    check(o.base === 'point' && !!result.hang?.over && Math.abs(result.hang.z - o.height) < 1e-9, `${tag}: turned over for the plate, and back to hang`);
    const body = solidOf(result.body);
    check(body.status() === 'NoError' && body.volume() > 0, `${tag}: the body is one closed solid`);
    // On its neck: the plate holds the neck's top (Ø 14.5 round the bore's lead-in), nothing else.
    check(Math.abs(result.body.zMin) < 1e-6 && Math.abs(result.body.zMax - o.height) < 1e-3, `${tag}: stands on z = 0, ${o.height.toFixed(1)} mm tall`);
    const foot = widest(result.body, -1, 0.01);
    check(Math.abs(foot - BODY.neckOD / 2) < 0.01, `${tag}: on its neck's top, Ø ${(2 * foot).toFixed(2)}`);
    // A true point: the last layer narrower than one 0.4 mm line, the last millimetre than two.
    const tip02 = widest(result.body, o.height - 0.2, o.height + 1);
    const tip1 = widest(result.body, o.height - 1, o.height + 1);
    check(tip02 <= 0.2 && tip1 <= 0.4, `${tag}: a true point (Ø ${(2 * tip02).toFixed(2)} in the last 0.2 mm, Ø ${(2 * tip1).toFixed(2)} in the last 1 mm)`);
    // As it prints, the body with no words (their pockets' walls are covered by the letters): nothing
    // faces down flatter than 30° (the relief's rule), and on a smooth one nothing flatter than 40°
    // (the body's): the cavity's far end, the bore and the thread's end are all over air.
    const bare = build({ ...s, line1: '', symbols: [] }, NONE).result;
    const u30 = underside(bare.body, 30);
    check(u30.area < 0.05, `${tag}: nothing faces down flatter than 30° as it prints (${u30.area.toFixed(2)} mm², flattest ${u30.flattest.toFixed(1)}°)`);
    if (s.pattern === 'smooth') {
      const u40 = underside(bare.body, 40);
      check(u40.area < 0.05, `${tag}: smooth, nothing flatter than 40° as it prints (${u40.area.toFixed(2)} mm², flattest ${u40.flattest.toFixed(1)}°)`);
    }
    // A smooth patch under the words: its ramp back into the pattern holds the rule the other way
    // up too (the outside as the relief cuts it, before the pockets). A smooth body has no pattern
    // to clear, so no patch.
    if (s.backdrop === 'flat' && s.pattern !== 'smooth') {
      const req = requestOf(s, prep, NONE);
      const mask = backdropMasks(req, req.words, []);
      const { mesh, report } = reliefMesh(o, { pattern: s.pattern, depth: s.depth, count: s.count, twist: s.twist, mask }, 'full');
      // The outside as it hangs, turned over onto its neck as it prints (y and z change sign).
      const vp = Float32Array.from(mesh.vertProperties);
      for (let i = 0; i < vp.length; i += 3) {
        vp[i + 1] = -vp[i + 1]!;
        vp[i + 2] = o.height - vp[i + 2]!;
      }
      const us = underside({ vertProperties: vp, triVerts: mesh.triVerts }, 30);
      check(mask.length > 0 && report.down30 === 0 && us.area < 0.05, `${tag}: the patch's ramp holds the rule as it prints (${us.area.toFixed(2)} mm², flattest ${us.flattest.toFixed(1)}°)`);
    }
    if (result.words) {
      const words = solidOf(result.words);
      const both = body.intersect(words);
      check(words.status() === 'NoError' && both.volume() < 1e-3, `${tag}: the words close and never overlap the body (${both.volume().toExponential(1)} mm³)`);
      check(result.words.zMin > 1 && result.words.zMax < o.height - 3, `${tag}: the words are on the body as it prints (z ${result.words.zMin.toFixed(1)}–${result.words.zMax.toFixed(1)})`);
      // A raised letter's edges face down as it prints too: no worse than a bauble's.
      const uw = underside(result.words, 30);
      check(uw.flattest > 0 || uw.area < 40, `${tag}: the letters' edges (${uw.area.toFixed(1)} mm² flatter than 30°)`);
      for (const x of [words, both]) x.delete();
    } else check(false, `${tag}: the words are built`);
    // The hanger screws into the same bore, as it hangs: home without cutting the neck, and no
    // further (0.1 mm more and it is in the neck).
    const hung = hungSolid(result.body, result.hang);
    const hanger = solidOf(result.hanger!);
    const seated = hanger.rotate([0, 0, result.seat!.turn]).translate([0, 0, result.seat!.lift]);
    const clash = seated.intersect(hung);
    const deeper = seated.translate([0, 0, -0.1]);
    const hits = deeper.intersect(hung);
    check(clash.volume() < 0.05 && hits.volume() > clash.volume() + 0.01, `${tag}: the hanger screws home in the neck (${clash.volume().toFixed(3)} mm³ at home, ${hits.volume().toFixed(3)} 0.1 mm further)`);
    // The provenance voids: buried, so the seeded body weighs a little less and has as many more
    // closed cavities.
    if (name === 'smooth 70' || name === 'ridges 70') {
      const seeded = build(s, SEEDS).result;
      const lost = result.body.volume - seeded.body.volume;
      check(lost > 0.2 && lost < 2, `${tag}: voids in the solid tip (${lost.toFixed(2)} mm³)`);
      // Buried: the outside is the same, so the seeded body is the unseeded one with closed holes.
      const shells = (m: MeshOut) => {
        const x = solidOf(m);
        const pieces = x.decompose();
        for (const p of pieces) p.delete();
        x.delete();
        return pieces.length;
      };
      const more = shells(seeded.body) - shells(result.body);
      check(Math.abs(widest(seeded.body, o.height - 1, o.height + 1) - tip1) < 1e-3 && more >= 4, `${tag}: the voids are closed inside the tip (${more} of them), the point untouched`);
    }
    const proc = processFor(o);
    check(proc.brim_width === String(BODY.tallBrim) && proc.brim_type === 'outer_only', `${tag}: the ${BODY.tallBrim} mm brim round the neck holds it on the plate`);
    for (const x of [body, hung, hanger, seated, clash, deeper, hits]) x.delete();
    console.log(`${tag}: ${o.height.toFixed(0)} tall, Ø ${(2 * o.maxR).toFixed(1)}, body ${(result.body.printed * 1.24e-3).toFixed(1)} g as sliced, ${result.ms.toFixed(0)} ms; ${[...prep.notes, ...result.relief.notes].join('; ')}`);
  }
}

// ---- B2: the jingle bell, two halves and a ball -------------------------------------------------
if (run('jingle')) {
  const cases: [string, Partial<OrnamentSettings>][] = [
    ['smooth 70', { size: 70, pattern: 'smooth', line1: 'Noel' }],
    ['ridges 70', { size: 70, line1: 'Ella' }],
    ['smooth 50', { size: 50, pattern: 'smooth', line1: 'Joy' }],
    ['knit 120', { size: 120, pattern: 'knit', ...RELIEF_DEFAULTS.knit, line1: 'Merry Christmas' }],
  ];
  for (const [name, over] of cases) {
    const tag = `jingle ${name}`;
    const s: OrnamentSettings = { ...DEFAULT_SETTINGS, style: 'sleigh-bell', ...over };
    const { prep, result } = build(s, NONE);
    const o = prep.outline;
    const j = jointOf(o);
    const sizes = jingleSizes(o);
    const errors = prep.diagnostics.filter((d) => d.level === 'error');
    check(errors.length === 0, `${tag}: no problems (${errors.map((d) => d.message).join('; ')})`);
    const lowerX = result.extras?.find((x) => x.name === 'Lower half');
    const ballX = result.extras?.find((x) => x.name === 'Ball');
    check(!!lowerX && !!ballX && !!result.hang, `${tag}: a top half, a lower half and a ball, each placed to hang`);
    if (!lowerX || !ballX || !result.hang) continue;
    // Each piece one closed solid, standing on the plate.
    for (const [part, m] of [['top half', result.body], ['lower half', lowerX.mesh], ['ball', ballX.mesh]] as const) {
      const x = solidOf(m);
      check(x.status() === 'NoError' && x.volume() > 0 && Math.abs(m.zMin) < 1e-6, `${tag}: the ${part} is one closed solid on the plate`);
      x.delete();
    }
    // As it prints, open side down for the top half (on its rim), its bottom down for the lower
    // half, the ball on its foot: nothing faces down flatter than 30° (the relief's floor) and,
    // smooth, nothing flatter than 40°, the thread's flanks, lead-in and run-out at 45°.
    // (With no words: their pockets' walls are covered by the letters.)
    const bare = build({ ...s, line1: '', symbols: [] }, NONE).result;
    const limit = s.pattern === 'smooth' ? 40 : 30;
    for (const [part, m] of [['top half', bare.body], ['lower half', bare.extras!.find((x) => x.name === 'Lower half')!.mesh], ['ball', ballX.mesh]] as const) {
      const u = underside(m, limit);
      check(u.area < 0.05, `${tag}: the ${part} prints with nothing flatter than ${limit}° facing down (${u.area.toFixed(2)} mm², flattest ${u.flattest.toFixed(1)}°)`);
    }
    // Closed, as it hangs: the halves meet on their rims and never overlap; 0.1 mm further and the
    // rims are in each other; turned a sixth of a turn without screwing, the threads collide (they
    // are engaged, not just near): the overlap goes with the thread's circumference, about 0.012 mm³
    // for each mm across (0.5 mm³ on round 4's smallest, Ø 42.4), so at least 0.01.
    const top = hungSolid(result.body, result.hang);
    const lower = hungSolid(lowerX.mesh, lowerX.hang);
    const both = top.intersect(lower);
    const pushed = top.translate([0, 0, -0.1]);
    const hits = pushed.intersect(lower);
    const turned = top.rotate([0, 0, 60]);
    const jammed = turned.intersect(lower);
    check(both.volume() < 1e-3, `${tag}: closed, the halves never overlap (${both.volume().toExponential(1)} mm³)`);
    check(hits.volume() > 0.05, `${tag}: screwed home, the rims meet (0.1 mm further: ${hits.volume().toFixed(2)} mm³)`);
    check(jammed.volume() > 0.01 * j.major, `${tag}: the thread is engaged (turned 60° without moving up: ${jammed.volume().toFixed(2)} mm³, at least ${(0.01 * j.major).toFixed(2)})`);
    // The ball inside, resting on the floor, touching nothing.
    const ball = hungSolid(ballX.mesh, ballX.hang);
    const inLower = ball.intersect(lower);
    const inTop = ball.intersect(top);
    check(inLower.volume() < 1e-3 && inTop.volume() < 1e-3, `${tag}: the ball is free inside (${inLower.volume().toExponential(1)}, ${inTop.volume().toExponential(1)} mm³)`);
    // The X: four holes a quarter turn apart, the first facing the stage (`JINGLE.holeTurn` round
    // from the front), each at the end of an arm of the cross slot, and nothing between them. A thin rod through the wall along a hole's
    // axis (its middle on the ball `JINGLE.holePolar` up, down and out at 45°), and out through
    // the arm under it, at every eighth of a turn: open on the four arms, solid between them.
    const ph = (JINGLE.holePolar * Math.PI) / 180;
    const px = j.ballR * Math.sin(ph);
    const pz = j.z - j.ballR * Math.cos(ph);
    const armDeg = [0, 1, 2, 3].map((i) => -45 + JINGLE.holeTurn + 90 * i);
    const rodHits = (a: [number, number, number], b: [number, number, number]) => {
      const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
      const len = Math.hypot(...d);
      const beta = (Math.acos(d[2] / len) * 180) / Math.PI;
      const alpha = (Math.atan2(d[1], d[0]) * 180) / Math.PI;
      const r0 = wasm.Manifold.cylinder(len, 0.4, 0.4, 12);
      const r1 = r0.rotate([0, beta, alpha]);
      const r2 = r1.translate(a);
      const hit = r2.intersect(lower);
      const v = hit.volume();
      for (const x of [r0, r1, r2, hit]) x.delete();
      return v;
    };
    const holeOpen: number[] = [];
    const armOpen: number[] = [];
    for (let k = 0; k < 8; k++) {
      const th = ((-45 + 45 * k) * Math.PI) / 180;
      const [c, sn] = [Math.cos(th), Math.sin(th)];
      const at = (x: number, z: number): [number, number, number] => [x * c, x * sn, z];
      if (rodHits(at(px - 4 * Math.SQRT1_2, pz + 4 * Math.SQRT1_2), at(px + 4 * Math.SQRT1_2, pz - 4 * Math.SQRT1_2)) < 1e-4) holeOpen.push(-45 + 45 * k);
      // Radially through the wall at 20° and 45° up from the bottom, under the hole.
      const radial = (deg: number) => {
        const a = (deg * Math.PI) / 180;
        return rodHits(at((j.ballR - 4) * Math.sin(a), j.z - (j.ballR - 4) * Math.cos(a)), at((j.ballR + 6) * Math.sin(a), j.z - (j.ballR + 6) * Math.cos(a)));
      };
      if (radial(20) < 1e-4 && radial(45) < 1e-4) armOpen.push(-45 + 45 * k);
    }
    const same = (x: number[]) => x.length === 4 && x.every((d, i) => d === armDeg[i]);
    check(same(holeOpen), `${tag}: four holes, a quarter turn apart, one facing the stage (open at ${holeOpen.join(', ')}°)`);
    check(same(armOpen), `${tag}: four arms of the cross slot, each under its hole (open at ${armOpen.join(', ')}°)`);
    // Through the foot the arms cross: open on the axis, the foot solid in each quarter (halfway
    // between two arms, 1.5 mm clear of both).
    const floorZ = ballX.hang.z;
    const quarters = armDeg.map((d) => {
      const a = ((d + 45) * Math.PI) / 180;
      const q = (sizes.slot / 2 + 1.5) * Math.SQRT2;
      return rodHits([q * Math.cos(a), q * Math.sin(a), -1], [q * Math.cos(a), q * Math.sin(a), 1]);
    });
    check(rodHits([0, 0, -1], [0, 0, floorZ + 1]) < 1e-4 && quarters.every((v) => v > 0.1), `${tag}: the arms cross through the foot, its four quarters solid`);
    // Every ceiling the openings cut, as it prints (the lower half stands on its foot as it hangs):
    // the holes' walls and the arms' tops (faces on those surfaces, facing as they do), nothing
    // flatter than 45°.
    {
      const v = lowerX.mesh.vertProperties;
      const t = lowerX.mesh.triVerts;
      const k45 = pz + px;
      let area = 0;
      let flattest = 90;
      let faces = 0;
      for (let i = 0; i < t.length; i += 3) {
        const ia = t[i]! * 3, ib = t[i + 1]! * 3, ic = t[i + 2]! * 3;
        const ux = v[ib]! - v[ia]!, uy = v[ib + 1]! - v[ia + 1]!, uz = v[ib + 2]! - v[ia + 2]!;
        const wx = v[ic]! - v[ia]!, wy = v[ic + 1]! - v[ia + 1]!, wz = v[ic + 2]! - v[ia + 2]!;
        const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
        const l = Math.hypot(nx, ny, nz);
        if (l / 2 < 1e-4 || nz >= 0) continue;
        // The face's middle where it hangs.
        const cx = (v[ia]! + v[ib]! + v[ic]!) / 3 + lowerX.hang.x;
        const cy = (v[ia + 1]! + v[ib + 1]! + v[ic + 1]!) / 3 + lowerX.hang.y;
        const cz = (v[ia + 2]! + v[ib + 2]! + v[ic + 2]!) / 3;
        let cut = false;
        for (const deg of armDeg) {
          const a = (deg * Math.PI) / 180;
          const x = cx * Math.cos(a) + cy * Math.sin(a);
          const y = -cx * Math.sin(a) + cy * Math.cos(a);
          const nxa = (nx * Math.cos(a) + ny * Math.sin(a)) / l;
          const nza = nz / l;
          // On an arm's top (the plane x + z = k, facing down and in), or on a hole's wall (its
          // distance from the axis through (px, 0, pz), its normal across the axis).
          const onTop = x > 0 && Math.abs(y) <= sizes.slot / 2 + 0.01 && Math.abs(cz - (k45 - x)) < 0.02 && -(nxa + nza) * Math.SQRT1_2 > 0.999;
          const ax = x - px, az = cz - pz;
          const along = (ax - az) * Math.SQRT1_2;
          const off = Math.hypot(ax - along * Math.SQRT1_2, y, az + along * Math.SQRT1_2);
          const onWall = off > (sizes.hole / 2) * Math.cos(Math.PI / 48) - 0.02 && off < sizes.hole / 2 + 0.02 && Math.abs((nxa - nza) * Math.SQRT1_2) < 0.02;
          if (onTop || onWall) cut = true;
        }
        if (!cut) continue;
        faces++;
        const deg = (Math.acos(Math.min(1, -nz / l)) * 180) / Math.PI;
        flattest = Math.min(flattest, deg);
        if (deg < 44.5) area += l / 2;
      }
      check(faces > 0 && area < 0.05, `${tag}: as it prints, every ceiling the holes and the arms cut leans 45° or more (${faces} faces, ${area.toFixed(2)} mm² flatter, flattest ${flattest.toFixed(1)}°)`);
    }
    // And the ball cannot get out: bigger than a hole and than the widest round the cross lets
    // through (√2 × the slot, where its arms cross); wherever its middle goes along a hole's axis,
    // up an arm across the wall, or down through the cross, it runs into the lower half.
    check(sizes.ball > sizes.hole && sizes.ball > Math.SQRT2 * sizes.slot, `${tag}: the ball (Ø ${sizes.ball}) is bigger than a hole (Ø ${sizes.hole}) and the cross (${(Math.SQRT2 * sizes.slot).toFixed(1)} where its arms cross)`);
    const rb = sizes.ball / 2;
    const free: string[] = [];
    const ballAt = (p: [number, number, number]) => {
      const b0 = wasm.Manifold.sphere(rb, 48);
      const b = b0.translate(p);
      const hit = b.intersect(lower);
      const v = hit.volume();
      for (const x of [b0, b, hit]) x.delete();
      return v;
    };
    for (const deg of armDeg) {
      const th = (deg * Math.PI) / 180;
      const [c, sn] = [Math.cos(th), Math.sin(th)];
      const at = (x: number, z: number): [number, number, number] => [x * c, x * sn, z];
      // Along the hole's axis, from inside the wall to outside it.
      for (let t = -rb - 2; t <= rb + 2; t += 0.5) {
        const p = at(px + t * Math.SQRT1_2, pz - t * Math.SQRT1_2);
        const pos = Math.hypot(p[0], p[1], p[2] - j.z);
        if (pos > j.ballR - 3 && pos < j.ballR + 3 && ballAt(p) < 1e-3) free.push(`hole ${deg}° at ${t.toFixed(1)}`);
      }
      // Up the arm, its middle on the arm's plane, crossing the wall.
      for (let a = 0; a <= JINGLE.holePolar; a += 5) {
        const ap = (a * Math.PI) / 180;
        for (const t of [j.ballR - 1, j.ballR, j.ballR + 1]) if (ballAt(at(t * Math.sin(ap), j.z - t * Math.cos(ap))) < 1e-3) free.push(`arm ${deg}° at ${a}°`);
      }
    }
    // Down through the cross, from 1 mm into the floor it rests on to its middle on the plate.
    for (let z = floorZ + rb - 1; z >= 0; z -= 0.5) if (ballAt([0, 0, z]) < 1e-3) free.push(`cross at z ${z.toFixed(1)}`);
    check(free.length === 0, `${tag}: the ball (Ø ${sizes.ball}) cannot pass a hole (Ø ${sizes.hole}) or the cross slot (${sizes.slot} wide)${free.length ? ': ' + free.slice(0, 4).join(', ') : ''}`);
    // The hanger screws into the top half's neck as on any bauble.
    const hanger = solidOf(result.hanger!);
    const seated = hanger.rotate([0, 0, result.seat!.turn]).translate([0, 0, result.seat!.lift]);
    const clash = seated.intersect(top);
    check(clash.volume() < 0.05, `${tag}: the hanger screws home in the top half's neck (${clash.volume().toFixed(3)} mm³)`);
    // The words on the top half, off the joint, never in the lower half.
    if (result.words) {
      const w = hungSolid(result.words, result.hang);
      const ww = w.intersect(top);
      const wl = w.intersect(lower);
      const zMin = result.words.zMin + result.hang.z;
      check(ww.volume() < 1e-3 && wl.volume() < 1e-3 && zMin > j.z + 1, `${tag}: the words on the top half, clear of the joint (from z ${zMin.toFixed(1)}, the joint at ${j.z.toFixed(1)}, the thread's top ${j.top.toFixed(1)})`);
      for (const x of [w, ww, wl]) x.delete();
    } else check(false, `${tag}: the words are built`);
    // The plate: three round pieces on plate 1, apart (their footprints are circles round their
    // own axes, where each one's hang pose puts the middle).
    const disc = (m: MeshOut, p: Pose) => {
      let r = 0;
      for (let i = 0; i < m.vertProperties.length; i += 3) r = Math.max(r, Math.hypot(m.vertProperties[i]! + p.x, m.vertProperties[i + 1]! + p.y));
      return { x: -p.x, y: -p.y, r };
    };
    const dd = [disc(result.body, result.hang), disc(lowerX.mesh, lowerX.hang), disc(ballX.mesh, ballX.hang)];
    const gap = (a: (typeof dd)[0], b: (typeof dd)[0]) => Math.hypot(a.x - b.x, a.y - b.y) - a.r - b.r;
    const apart = Math.min(gap(dd[0]!, dd[1]!), gap(dd[0]!, dd[2]!), gap(dd[1]!, dd[2]!));
    const span = Math.max(...dd.map((c) => c.x + c.r)) - Math.min(...dd.map((c) => c.x - c.r));
    check(apart >= 10 + JINGLE.apart - 0.1, `${tag}: the three pieces stand apart on plate 1, brims and all (${apart.toFixed(1)} mm between them, ${span.toFixed(0)} mm across)`);
    for (const x of [top, lower, both, pushed, hits, turned, jammed, ball, inLower, inTop, hanger, seated, clash]) x.delete();
    console.log(`${tag}: Ø ${(2 * o.maxR).toFixed(1)}, thread Ø ${j.major} pitch ${THREAD.pitch} ${((JINGLE.collar - THREAD.tipChamfer) / THREAD.pitch).toFixed(1)} turns, holes Ø ${sizes.hole}, slot ${sizes.slot}, ball Ø ${sizes.ball}; top ${(result.body.printed * 1.24e-3).toFixed(1)} g, lower ${(lowerX.mesh.printed * 1.24e-3).toFixed(1)} g, ball ${(ballX.mesh.printed * 1.24e-3).toFixed(1)} g as sliced; ${result.ms.toFixed(0)} ms; ${[...prep.notes, ...result.relief.notes].join('; ')}`);
  }
  // The plate: the 5 mm brim the layout leaves room for (never the tall one: each half is low and
  // wide), and the three pieces held to the printer's plate.
  {
    const o70 = prepare({ ...DEFAULT_SETTINGS, style: 'sleigh-bell', size: 70 }, face, supports).outline;
    const o120 = prepare({ ...DEFAULT_SETTINGS, style: 'sleigh-bell', size: 120 }, face, supports).outline;
    check(processFor(o70).brim_width === '5' && processFor(o120).brim_width === '5', `jingle: a 5 mm brim (${processFor(o70).brim_width}, ${processFor(o120).brim_width})`);
    check(piecesFit(o70, [180, 180]).length === 0 && piecesFit(o120, [256, 256]).length === 0 && piecesFit(o120, [180, 180]).length === 1, 'jingle: 70 mm fits an A1 mini, 120 mm the bigger plates only, refused on the mini with a reason');
    check(piecesFit(prepare({ ...DEFAULT_SETTINGS, size: 120 }, face, supports).outline, [180, 180]).length === 0, 'any other style is never held here');
  }
  // The provenance voids in the lower half's band, closed.
  {
    const s: OrnamentSettings = { ...DEFAULT_SETTINGS, style: 'sleigh-bell', pattern: 'smooth', line1: 'Noel' };
    const plain = build(s, NONE).result.extras!.find((x) => x.name === 'Lower half')!.mesh;
    const seeded = build(s, SEEDS).result.extras!.find((x) => x.name === 'Lower half')!.mesh;
    const lost = plain.volume - seeded.volume;
    check(lost > 0.2 && lost < 2, `jingle: voids in the lower half's band (${lost.toFixed(2)} mm³)`);
  }
}

// ---- B3: the Open bell, on the rim of its open mouth ----------------------------------------------
if (run('open')) {
  const cases: [string, Partial<OrnamentSettings>][] = [
    ['smooth 70', { size: 70, pattern: 'smooth', line1: 'Noel' }],
    ['ridges 70', { size: 70 }],
    ['smooth 50', { size: 50, pattern: 'smooth', line1: 'Joy' }],
    ['flutes 120', { size: 120, pattern: 'flutes', ...RELIEF_DEFAULTS.flutes }],
  ];
  for (const [name, over] of cases) {
    const tag = `open bell ${name}`;
    const s: OrnamentSettings = { ...DEFAULT_SETTINGS, style: 'open-bell', ...over };
    const { prep, result } = build(s, NONE);
    const o = prep.outline;
    const errors = prep.diagnostics.filter((d) => d.level === 'error');
    check(errors.length === 0 && o.base === 'mouth' && !result.hang, `${tag}: no problems, printed as it hangs (${errors.map((d) => d.message).join('; ')})`);
    const body = solidOf(result.body);
    // Open at both ends, mouth and bore: a tube.
    check(body.status() === 'NoError' && body.genus() === 1, `${tag}: one closed solid, open through (genus ${body.genus()})`);
    // The mouth is open: nothing on the axis from under the plate up into the bell.
    const probe0 = wasm.Manifold.cylinder(o.boreBottom - 2, 1, 1, 16);
    const probe = probe0.translate([0, 0, -1]);
    const inAxis = probe.intersect(body);
    check(inAxis.volume() < 1e-6, `${tag}: the mouth is open (${inAxis.volume().toFixed(4)} mm³ on the axis)`);
    // It stands on its rim: a ring on the plate at least 2.9 mm wide.
    let rIn = Infinity;
    let rOut = 0;
    const v = result.body.vertProperties;
    for (let i = 0; i < v.length; i += 3)
      if (v[i + 2]! < 1e-4) {
        const r = Math.hypot(v[i]!, v[i + 1]!);
        rIn = Math.min(rIn, r);
        rOut = Math.max(rOut, r);
      }
    check(Math.abs(result.body.zMin) < 1e-6 && rOut - rIn >= BODY.rimWidth - 0.1, `${tag}: stands on a rim ${(rOut - rIn).toFixed(2)} mm wide, Ø ${(2 * rOut).toFixed(1)}`);
    // As it prints, mouth down: the flare's inside and everything else at the rule.
    const bare = build({ ...s, line1: '', symbols: [] }, NONE).result;
    const limit = s.pattern === 'smooth' ? 40 : 30;
    const u = underside(bare.body, limit);
    check(u.area < 0.05, `${tag}: nothing faces down flatter than ${limit}° as it prints (${u.area.toFixed(2)} mm², flattest ${u.flattest.toFixed(1)}°)`);
    if (result.words) {
      const w = solidOf(result.words);
      const ww = w.intersect(body);
      check(ww.volume() < 1e-3, `${tag}: the words close and never overlap the body`);
      for (const x of [w, ww]) x.delete();
    } else check(false, `${tag}: the words are built`);
    const hanger = solidOf(result.hanger!);
    const seated = hanger.rotate([0, 0, result.seat!.turn]).translate([0, 0, result.seat!.lift]);
    const clash = seated.intersect(body);
    check(clash.volume() < 0.05, `${tag}: the hanger screws home (${clash.volume().toFixed(3)} mm³)`);
    if (name === 'smooth 70') {
      const seeded = build(s, SEEDS).result;
      const lost = result.body.volume - seeded.body.volume;
      check(lost > 0.2 && lost < 2, `${tag}: voids in the rim (${lost.toFixed(2)} mm³)`);
    }
    for (const x of [body, probe0, probe, inAxis, hanger, seated, clash]) x.delete();
    console.log(`${tag}: Ø ${(2 * o.maxR).toFixed(1)}, ${o.height.toFixed(0)} tall, mouth Ø ${(2 * o.footR).toFixed(1)}, body ${(result.body.printed * 1.24e-3).toFixed(1)} g as sliced, ${result.ms.toFixed(0)} ms; ${[...prep.notes, ...result.relief.notes].join('; ')}`);
  }
}

// ---- heap ---------------------------------------------------------------------------------------
{
  const heap = () => heapInUse(heapOf);
  // The same builds again and again: the heap comes back where it started (bigger meshes only
  // move its high-water mark).
  for (const style of (['icicle', 'sleigh-bell', 'open-bell'] as const).filter((st) => run(st === 'icicle' ? 'icicle' : st === 'sleigh-bell' ? 'jingle' : 'open'))) {
    const s = { ...DEFAULT_SETTINGS, style };
    for (let i = 0; i < 3; i++) build(s, SEEDS);
    const before = heap();
    for (let i = 0; i < 5; i++) build(s, SEEDS);
    check(heap() - before <= 0, `heap: no growth over 5 ${style} builds (${heap() - before} bytes)`);
  }
}

console.log(`\nbells: ${checks - failures}/${checks} checks passed`);
if (failures) process.exit(1);

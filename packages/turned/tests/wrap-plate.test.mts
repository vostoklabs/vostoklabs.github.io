// The plate under the words: `wrapPatches` with `plate`, one rounded rectangle round the whole
// block's ink instead of a patch that follows it. Without `plate` nothing changes: the field is
// byte for byte the one recorded before the option existed.
//
//   - a rectangle in the unwrapped surface frame of line 1: its two upright sides run along x =
//     const (a meridian, so it reads upright from the front) and its top and bottom along y =
//     const; along each straight side the field is 0; the ink of every line lies inside by the
//     margin at least; the gaps between letters and lines are inside
//   - corners: 0 is square (the grown box's corner is on the edge), a share rounds them by that
//     share of half the shorter side, held to 0..1
//   - turned: a plate turned 90° has its sides swapped
//   - on the relief: nothing cut inside the plate, no outer face flatter than 30° (the ramp under
//     it held to the print rule), the far side as without it, the body one closed solid
//
// Run: node packages/turned/tests/run.mjs wrap-plate
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { getHorizontalContours } from '../../fonts/src/textLayout';
import { faceMetrics } from '../../fonts/src/metrics';
import { islandsFromContours } from '../../shapes/src/rings';
import { solidFromMesh } from '../../manifold/src/index';
import { bodyOutline, type BodyStyle } from '../src/body';
import { reliefMesh, type ReliefPattern, type ReliefShell } from '../src/relief';
import { plateAround, wrapHome, wrapLayout, wrapPatches, type Ring, type WrapLineMetrics, type WrapMask } from '../src/wrap';

const root = fileURLToPath(new URL('../../..', import.meta.url)).split('\\').join('/');
const Module = (await import(pathToFileURL(`${root}packages/manifold-noeval/manifold.js`).href)).default;
const wasm = await Module();
wasm.setup();

const opentype = createRequire(`${root}packages/fonts/package.json`)('opentype.js');
const b = readFileSync(`${root}packages/fonts/src/fonts/paytone-one.ttf`);
const face = opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));

let pass = 0;
const fails: string[] = [];
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) pass++;
  else fails.push(`${name}${detail ? ' — ' + detail : ''}`);
  if (!ok || process.env.VERBOSE) console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
};
const f3 = (x: number) => x.toFixed(3);

function lineAt(text: string, size: number) {
  const r = getHorizontalContours(face, null, text, '', size, size, 0, 'center', 0, 0, { baseline: true });
  const cx = (r.box.minX + r.box.maxX) / 2;
  return { contours: r.contours.map((c: number[][]) => c.map(([x, y]) => [x! - cx, y!])), box: r.box };
}
function measure(text: string): WrapLineMetrics {
  const { box } = lineAt(text, 1 / faceMetrics(face).cap);
  return { width: box.maxX - box.minX, ascent: box.maxY, descent: -box.minY };
}
const islandsAt = (text: string, cap: number): Ring[][] => islandsFromContours(lineAt(text, cap / faceMetrics(face).cap).contours) as Ring[][];

/** FNV-1a over a field's bytes, and its frame. */
function hashOf(m: WrapMask): string {
  const p = m.patch!;
  const bytes = new Uint8Array(p.d.buffer, p.d.byteOffset, p.d.byteLength);
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) h = Math.imul(h ^ bytes[i]!, 0x01000193) >>> 0;
  return `${h.toString(16)}:${p.nx}x${p.ny}:${p.x0.toFixed(6)}:${p.y0.toFixed(6)}:${m.theta0.toFixed(9)}:${m.s1.toFixed(9)}`;
}

/** The field at a point of its frame, bilinear as the relief reads it; Infinity off the grid. */
function fieldAt(m: WrapMask, x: number, y: number): number {
  const p = m.patch!;
  const fx = (x - p.x0) / p.step;
  const fy = (y - p.y0) / p.step;
  if (!(fx >= 0 && fy >= 0 && fx <= p.nx - 1 && fy <= p.ny - 1)) return Infinity;
  const i = Math.min(p.nx - 2, Math.floor(fx));
  const j = Math.min(p.ny - 2, Math.floor(fy));
  const u = fx - i;
  const v = fy - j;
  const r = j * p.nx + i;
  return (p.d[r]! * (1 - u) + p.d[r + 1]! * u) * (1 - v) + (p.d[r + p.nx]! * (1 - u) + p.d[r + p.nx + 1]! * u) * v;
}

const o = bodyOutline({ style: 'classic', size: 70 });
const cap = 10;
const layout = wrapLayout(o, { lines: [measure('Joy'), measure('2026')], cap, homeS: wrapHome(o, 30) });
const islands = [islandsAt('Joy', layout.cap), islandsAt('2026', layout.cap)];
const ref = layout.lines[0]!;
/** Every ink point of the block in line 1's frame, as `wrapPatches` draws them. */
const inkRings: Ring[] = [];
layout.lines.forEach((line, i) => {
  const kx = ref.rho / line.rho;
  const dy = line.baselineS - ref.baselineS;
  const dt = Math.atan2(Math.sin(line.theta - ref.theta), Math.cos(line.theta - ref.theta)) * ref.rho;
  for (const isl of islands[i]!) for (const ring of isl) inkRings.push(ring.map(([x, y]) => [dt + x * kx, y + dy] as [number, number]));
});
const inkPts = inkRings.flat();
const xs = inkPts.map((p) => p[0]);
const ys = inkPts.map((p) => p[1]);
const box = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };

// ---- without a plate, nothing changes -------------------------------------------------------
{
  // Recorded with the code as it was before `plate` existed (2026-11-22, '7399302d:…'), and again
  // when the Outline's field became exact (fixes 1, F8: measured from the ink's outline and the
  // grown shape's, not from cells): same grid, new values.
  const BEFORE = '1ca02df2:213x188:-26.486479:-25.866000:-2.369161628:75.515778286';
  const [m] = wrapPatches(layout, islands, { margin: 2.5, round: 3.75 });
  check('no plate: the field is the one it was', hashOf(m!) === BEFORE, hashOf(m!));
  const [u] = wrapPatches(layout, islands, { margin: 2.5, round: 3.75, plate: undefined });
  check('plate: undefined is no plate', hashOf(u!) === hashOf(m!));
}

// ---- a rectangle in the unwrapped frame ------------------------------------------------------
{
  const margin = 3;
  const t0 = performance.now();
  const masks = wrapPatches(layout, islands, { margin, round: 0, plate: { corners: 0.3 } });
  const ms = performance.now() - t0;
  check('plate: one patch for the whole block', masks.length === 1 && !!masks[0]!.patch, String(masks.length));
  const m = masks[0]!;
  // The plate as drawn: the box grown by the margin, and further if a round corner needs it.
  const pl = plateAround(inkRings, margin, 0.3)!;
  const grow = pl.hw - ((box.x1 - box.x0) / 2 + margin);
  check('plate: grown evenly, never shrunk', grow >= -1e-9 && Math.abs(pl.hh - ((box.y1 - box.y0) / 2 + margin) - grow) < 1e-9, `${f3(grow)} mm`);
  const X0 = pl.cx - pl.hw, X1 = pl.cx + pl.hw, Y0 = pl.cy - pl.hh, Y1 = pl.cy + pl.hh;
  const r = pl.r;
  check('plate: corners 0.3 of half its shorter side', Math.abs(r - (0.3 * Math.min(X1 - X0, Y1 - Y0)) / 2) < 1e-9);
  // Along each straight side, past the corners' rounding: on the edge.
  let side = 0;
  for (let k = 0; k <= 20; k++) {
    const y = Y0 + r + ((Y1 - Y0 - 2 * r) * k) / 20;
    const x = X0 + r + ((X1 - X0 - 2 * r) * k) / 20;
    side = Math.max(side, Math.abs(fieldAt(m, X0, y)), Math.abs(fieldAt(m, X1, y)), Math.abs(fieldAt(m, x, Y0)), Math.abs(fieldAt(m, x, Y1)));
  }
  check('plate: its sides are straight lines of the frame (x and y constant), on the edge', side < 0.02, `${f3(side)} mm off`);
  // An upright side is x constant: one angle round the body, a meridian, at every height.
  check('plate: the upright sides are meridians (theta = theta1 + x / rho)', Math.abs(fieldAt(m, X1, (Y0 + Y1) / 2)) < 0.02 && fieldAt(m, X1 - 0.5, Y0 + r) < 0 && fieldAt(m, X1 + 0.5, Y1 - r) > 0);
  let worst = Infinity;
  for (const [x, y] of inkPts) worst = Math.min(worst, -fieldAt(m, x, y));
  check('plate: every line\'s ink lies inside by the margin', worst >= margin - 0.02, `${f3(worst)} mm in`);
  // Between the lines and at the ink box's corners: inside.
  check('plate: the gap between the lines and the box\'s corners are inside', fieldAt(m, (box.x0 + box.x1) / 2, (layout.lines[1]!.s1 + ref.s0) / 2 - ref.baselineS) < -margin && [box.x0, box.x1].every((x) => [box.y0, box.y1].every((y) => fieldAt(m, x, y) < 0)));
  // Round corners: the grown box's corner is outside, by r(√2 - 1).
  const corner = fieldAt(m, X1, Y1);
  check('plate: its corners are rounded by 0.3 of half the shorter side', Math.abs(corner - r * (Math.SQRT2 - 1)) < 0.03, `${f3(corner)} vs ${f3(r * (Math.SQRT2 - 1))}`);
  // Signed distance: a point 2 mm out from a side is 2 mm out.
  check('plate: the field is the distance to the edge', Math.abs(fieldAt(m, X1 + 2, (Y0 + Y1) / 2) - 2) < 0.02 && Math.abs(fieldAt(m, (X0 + X1) / 2, Y1 - 2) + 2) < 0.02);
  const p = m.patch!;
  check('plate: the box is where the field reaches', Math.abs(m.s0 - (p.s + p.y0)) < 1e-9 && Math.abs(m.theta0 - (ref.theta + p.x0 / ref.rho)) < 1e-12);
  check('plate: the field reaches 4 mm past it', p.x0 <= X0 - 4 && p.y0 <= Y0 - 4 && p.x0 + (p.nx - 1) * p.step >= X1 + 4 && p.y0 + (p.ny - 1) * p.step >= Y1 + 4);
  console.log(`plate: ${p.nx} × ${p.ny} field in ${ms.toFixed(1)} ms`);

  // Square, and held to 0..1. Square, the sides are the margin past the ink's box exactly.
  const [sq] = wrapPatches(layout, islands, { margin, round: 0, plate: { corners: 0 } });
  const bx1 = box.x1 + margin, by1 = box.y1 + margin;
  // (A sharp corner read off the grid is a little soft: a tenth of a millimetre at most.)
  check('plate: corners 0 is square, the margin past the box', Math.abs(fieldAt(sq!, bx1, by1)) < 0.1 && Math.abs(fieldAt(sq!, bx1, (box.y0 + box.y1) / 2)) < 0.02, f3(fieldAt(sq!, bx1, by1)));
  const [neg] = wrapPatches(layout, islands, { margin, round: 0, plate: { corners: -2 } });
  check('plate: corners under 0 are square', hashOf(neg!) === hashOf(sq!));
  const [full] = wrapPatches(layout, islands, { margin, round: 0, plate: { corners: 1 } });
  const [over] = wrapPatches(layout, islands, { margin, round: 0, plate: { corners: 5 } });
  const pf = plateAround(inkRings, margin, 1)!;
  check('plate: corners over 1 are 1, a round end', hashOf(over!) === hashOf(full!) && Math.abs(pf.r - Math.min(pf.hw, pf.hh)) < 1e-9);
  // Round ends cut deepest into the box's corners, where "2026" has ink: it still keeps the margin.
  let fullWorst = Infinity;
  for (const [x, y] of inkPts) fullWorst = Math.min(fullWorst, -fieldAt(full!, x, y));
  check('plate: round ends grow the plate until the ink keeps the margin', fullWorst >= margin - 0.02 && pf.hh > (box.y1 - box.y0) / 2 + margin + 0.5, `${f3(fullWorst)} mm in, grown ${f3(pf.hh - (box.y1 - box.y0) / 2 - margin)} mm`);
  const [neg2] = wrapPatches(layout, islands, { margin: -3, round: 0, plate: { corners: 0 } });
  check('plate: a margin under 0 is 0, the ink box itself', Math.abs(fieldAt(neg2!, box.x1, (box.y0 + box.y1) / 2)) < 0.02);
  check('plate: no ink, no plate', wrapPatches(layout, [[], []], { margin, round: 0, plate: { corners: 0.3 } }).length === 0 && plateAround([], 3, 0.3) === null);
}

// ---- turned with a symbol: the plate turns with its ink -----------------------------------
{
  const lay = wrapLayout(o, { lines: [measure('Joy')], cap, homeS: wrapHome(o, 30) });
  const isl = islandsAt('Joy', lay.cap);
  const T = 30;
  const a = (T * Math.PI) / 180;
  const rot = ([x, y]: [number, number]): [number, number] => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
  const turnedIsl = isl.map((i) => i.map((r) => r.map(rot)));
  const [plain] = wrapPatches(lay, [isl], { margin: 3, round: 0, plate: { corners: 0.3 } });
  const [turned] = wrapPatches(lay, [turnedIsl], { margin: 3, round: 0, plate: { corners: 0.3, turn: T } });
  const pp = plain!.patch!;
  let worst = 0;
  let n = 0;
  for (let j = 0; j < pp.ny; j += 3)
    for (let i = 0; i < pp.nx; i += 3) {
      const p: [number, number] = [pp.x0 + i * pp.step, pp.y0 + j * pp.step];
      const d0 = fieldAt(plain!, p[0], p[1]);
      if (Math.abs(d0) > 1) continue;
      const [x, y] = rot(p);
      worst = Math.max(worst, Math.abs(fieldAt(turned!, x, y) - d0));
      n++;
    }
  check('plate: turned with its ink, it is the same plate turned', n > 200 && worst < 0.03, `${f3(worst)} mm over ${n} points`);
  const pt = plateAround(turnedIsl.flat(), 3, 0.3, T)!;
  const p0 = plateAround(isl.flat(), 3, 0.3)!;
  check('plate: turned, the same size', Math.abs(pt.hw - p0.hw) < 1e-6 && Math.abs(pt.hh - p0.hh) < 1e-6 && pt.turn === T);
}

// ---- on the relief: the print rule and the plate kept clear -----------------------------------
/** The flattest an outer face faces down, the foot disc (z = 0) excepted: faces under 30°. */
function pastRule(mesh: ReliefShell, limit = 30): number {
  const vp = mesh.vertProperties;
  const tv = mesh.triVerts;
  let past = 0;
  for (let t = 0; t < tv.length; t += 3) {
    const a = tv[t]! * 3, b2 = tv[t + 1]! * 3, c = tv[t + 2]! * 3;
    if (vp[a + 2]! < 1e-6 && vp[b2 + 2]! < 1e-6 && vp[c + 2]! < 1e-6) continue;
    const ux = vp[b2]! - vp[a]!, uy = vp[b2 + 1]! - vp[a + 1]!, uz = vp[b2 + 2]! - vp[a + 2]!;
    const vx = vp[c]! - vp[a]!, vy = vp[c + 1]! - vp[a + 1]!, vz = vp[c + 2]! - vp[a + 2]!;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-12 || nz >= 0) continue;
    if ((Math.acos(Math.min(1, -nz / l)) * 180) / Math.PI < limit - 1e-6) past++;
  }
  return past;
}

{
  for (const style of ['classic', 'drop', 'tree'] as BodyStyle[])
    for (const [corners, margin] of [[0, 3], [0.3, 1], [0.6, 8]] as const)
      for (const pattern of ['ridges', 'knit', 'diamonds'] as ReliefPattern[]) {
        const ob = bodyOutline({ style, size: 70 });
        const lay = wrapLayout(ob, { lines: [measure('Noel'), measure('2026')], cap: 8, homeS: wrapHome(ob, 30) });
        if (lay.refused) {
          check(`plate on ${style}: words fit`, false, lay.refused);
          continue;
        }
        const isl = [islandsAt('Noel', lay.cap), islandsAt('2026', lay.cap)];
        const mask = wrapPatches(lay, isl, { margin, round: 0, plate: { corners } });
        const plain = reliefMesh(ob, { pattern });
        const { mesh, plan } = reliefMesh(ob, { pattern, mask });
        const p = mask[0]!.patch!;
        const field = (sv: number, th: number) => fieldAt(mask[0]!, Math.atan2(Math.sin(th - p.theta), Math.cos(th - p.theta)) * p.rho, sv - p.s);
        const S = mesh.columns;
        const a = plain.mesh.vertProperties;
        const v = mesh.vertProperties;
        let inside = 0;
        let insideN = 0;
        let farMoved = 0;
        for (let k = 0; k < mesh.rings; k++) {
          let crest = 0;
          for (let q = 0; q < S; q++) crest = Math.max(crest, Math.hypot(v[(1 + k * S + q) * 3]!, v[(1 + k * S + q) * 3 + 1]!));
          for (let q = 0; q < S; q++) {
            const e = (1 + k * S + q) * 3;
            const th = Math.atan2(v[e + 1]!, v[e]!);
            if (field(mesh.s[k]!, th) <= -0.3) {
              inside = Math.max(inside, crest - Math.hypot(v[e]!, v[e + 1]!));
              insideN++;
            }
            if (Math.abs(Math.atan2(Math.sin(th - p.theta), Math.cos(th - p.theta))) > Math.PI / 2) farMoved = Math.max(farMoved, Math.abs(v[e]! - a[e]!) + Math.abs(v[e + 1]! - a[e + 1]!) + Math.abs(v[e + 2]! - a[e + 2]!));
          }
        }
        const tag = `plate (corners ${corners}, margin ${margin}) on ${pattern}, ${style} 70`;
        check(`${tag}: nothing cut inside`, insideN > 100 && inside < (pattern === 'knit' ? 0.2 : 0.02), `${inside.toFixed(2)} mm over ${insideN} vertices`);
        check(`${tag}: no face flatter than 30°`, pastRule(mesh) === 0, `${pastRule(mesh)} faces`);
        check(`${tag}: the far side as without it`, farMoved < 1e-4, farMoved.toExponential(1));
        check(`${tag}: the share kept smooth is reported`, plan.maskedShare > 0.01 && plan.maskedShare < 0.4, plan.maskedShare.toFixed(2));
        const solid = solidFromMesh(wasm, mesh);
        check(`${tag}: closes, genus 0`, solid.status() === 'NoError' && solid.genus() === 0);
        solid.delete();
      }
}

console.log(`\nwrap plate: ${pass} passed, ${fails.length} failed`);
if (fails.length) {
  for (const f of fails) console.log('  FAIL ' + f);
  process.exit(1);
}

// Wrapped words held to their rules, with a real face and real text on Classic 50/70/120, Drop 70
// and Snowman 70: the letter solid is valid, one piece per letter island; every vertex, and every
// facet, sits between the pocket's floor and the raise, off the base surface along its normal;
// around 0 faces -Y; each line's arc at its baseline is its ink width; a stem keeps one meridian;
// the block stays on the band; too long is refused and too tall made smaller; the body's pocket
// takes the letters without overlap; no heap growth over twenty rebuilds; and the time it takes.
//
// The app's measuring is done here the way the app does it: faceMetrics for the cap ratio,
// getHorizontalContours on the baseline, islandsFromContours.
//
// Run: node packages/turned/tests/run.mjs wrap
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { captureHeaps, heapInUse } from '../../laser/tests/heap-probe.mjs';
import { getHorizontalContours } from '../../fonts/src/textLayout';
import { faceMetrics } from '../../fonts/src/metrics';
import { islandsFromContours } from '../../shapes/src/rings';
import { bodyMesh, bodyOutline, bodySolid, type BodyOutline, type BodyStyle } from '../src/body';
import { WRAP, wrapHome, wrapLayout, wrapPatches, wrapSolid, type Ring, type WrapLayout, type WrapLineMetrics } from '../src/wrap';

const heaps = captureHeaps();
const root = fileURLToPath(new URL('../../..', import.meta.url)).split('\\').join('/');
const Module = (await import(pathToFileURL(`${root}packages/manifold-noeval/manifold.js`).href)).default;
const wasm = await Module();
wasm.setup();
const heap = heaps[heaps.length - 1];

// opentype.js is @vostok/fonts' dependency, read from there rather than made one of ours for a test.
const opentype = createRequire(`${root}packages/fonts/package.json`)('opentype.js');
const faces = new Map<string, any>();
const faceOf = (id: string) => {
  let f = faces.get(id);
  if (!f) {
    const b = readFileSync(`${root}packages/fonts/src/fonts/${id}.ttf`);
    f = opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
    faces.set(id, f);
  }
  return f;
};

let pass = 0;
const fails: string[] = [];
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) pass++;
  else fails.push(`${name}${detail ? ' — ' + detail : ''}`);
  if (!ok || process.env.VERBOSE) console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
};
const f3 = (x: number) => x.toFixed(3);

// ---- what the app does with a face --------------------------------------------------------

/** A line laid out on its baseline at em size `size`, its ink centred on x = 0. */
function lineAt(face: any, text: string, size: number) {
  const r = getHorizontalContours(face, null, text, '', size, size, 0, 'center', 0, 0, { baseline: true });
  const cx = (r.box.minX + r.box.maxX) / 2;
  return { contours: r.contours.map((c) => c.map(([x, y]) => [x! - cx, y!])), box: r.box };
}
/** WrapLineMetrics: the ink at a cap height of 1 mm. */
function measure(face: any, text: string): WrapLineMetrics {
  const { box } = lineAt(face, text, 1 / faceMetrics(face).cap);
  return { width: box.maxX - box.minX, ascent: box.maxY, descent: -box.minY };
}
/** The islands at the fitted cap. */
const islandsAt = (face: any, text: string, cap: number): Ring[][] => islandsFromContours(lineAt(face, text, cap / faceMetrics(face).cap).contours) as Ring[][];

// ---- measuring a solid against the outline ------------------------------------------------

const cumS = new Map<BodyOutline, number[]>();
function arcOf(o: BodyOutline): number[] {
  let S = cumS.get(o);
  if (!S) {
    S = [0];
    for (let i = 1; i < o.outer.length; i++) S.push(S[i - 1]! + Math.hypot(o.outer[i]!.r - o.outer[i - 1]!.r, o.outer[i]!.z - o.outer[i - 1]!.z));
    cumS.set(o, S);
  }
  return S;
}
/** The signed distance of (rho, z) from the outer outline, + outside, and the s of its foot. */
function offsetFrom(o: BodyOutline, rho: number, z: number): { t: number; s: number } {
  const P = o.outer;
  const S = arcOf(o);
  let lo = 0;
  let hi = P.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (P[m]!.z < z - 2) lo = m;
    else hi = m;
  }
  let best = Infinity;
  let out = { t: 0, s: 0 };
  for (let i = Math.max(1, lo); i < P.length && P[i - 1]!.z <= z + 2; i++) {
    const a = P[i - 1]!;
    const b = P[i]!;
    const dr = b.r - a.r;
    const dz = b.z - a.z;
    const u = Math.max(0, Math.min(1, ((rho - a.r) * dr + (z - a.z) * dz) / (dr * dr + dz * dz || 1)));
    const qr = rho - (a.r + dr * u);
    const qz = z - (a.z + dz * u);
    const d = Math.hypot(qr, qz);
    if (d < best) {
      best = d;
      const nr = a.nr + (b.nr - a.nr) * u;
      const nz = a.nz + (b.nz - a.nz) * u;
      out = { t: qr * nr + qz * nz >= 0 ? d : -d, s: S[i - 1]! + (S[i]! - S[i - 1]!) * u };
    }
  }
  return out;
}
const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Vertices and triangles of a solid. */
function meshOf(solid: any) {
  const m = solid.getMesh();
  return { vp: m.vertProperties as Float32Array, tv: m.triVerts as Uint32Array, np: m.numProp as number };
}

interface Case {
  style: BodyStyle;
  size: number;
}
const BODIES: Case[] = [
  { style: 'classic', size: 50 },
  { style: 'classic', size: 70 },
  { style: 'classic', size: 120 },
  { style: 'drop', size: 70 },
  { style: 'snowman', size: 70 },
];
const TEXTS: string[][] = [['Merry Christmas 2026'], ['Jürgen'], ['Merry Christmas', 'Jürgen 2026']];
const FACE = 'russo-one';
const face = faceOf(FACE);
const raise = WRAP.raiseMax;
const key = WRAP.key;

/** Lay out and build; the islands at the fitted cap. */
function build(o: BodyOutline, texts: string[], opts: { cap?: number; around?: number; upDown?: number } = {}) {
  const layout = wrapLayout(o, { lines: texts.map((t) => measure(face, t)), cap: opts.cap ?? WRAP.capDefault, around: opts.around, upDown: opts.upDown, raise });
  const islands = texts.map((t) => islandsAt(face, t, layout.cap));
  return { layout, islands };
}

const table: string[] = [];
for (const c of BODIES) {
  const o = bodyOutline({ style: c.style, size: c.size });
  const body = bodySolid(wasm, bodyMesh(o));
  for (const texts of TEXTS) {
    const tag = `${c.style} ${c.size} "${texts.join(' / ')}"`;
    const { layout, islands } = build(o, texts);
    check(`${tag}: laid out, not refused`, layout.refused === null && layout.lines.length === texts.length, String(layout.refused));
    const t0 = performance.now();
    const L = wrapSolid(wasm, o, layout, islands, { raise });
    const ms = performance.now() - t0;
    try {
      check(`${tag}: the letters are a valid solid`, L.status() === 'NoError' && L.volume() > 0, L.status());
      // One piece per letter island.
      const parts = L.decompose();
      const nIslands = islands.reduce((a, l) => a + l.length, 0);
      check(`${tag}: one piece per letter island`, parts.length === nIslands, `${parts.length} pieces, ${nIslands} islands`);
      for (const q of parts) q.delete();

      // Every vertex, and every facet's middle and edge midpoints, between the pocket's floor and
      // the raise, off the base surface along its normal; and on the band.
      const { vp, tv, np } = meshOf(L);
      let tLo = Infinity;
      let tHi = -Infinity;
      let sLo = Infinity;
      let sHi = -Infinity;
      let zLo = Infinity;
      let zHi = -Infinity;
      const tOf: number[] = [];
      for (let i = 0; i < vp.length; i += np) {
        const rho = Math.hypot(vp[i]!, vp[i + 1]!);
        const q = offsetFrom(o, rho, vp[i + 2]!);
        tOf.push(q.t);
        tLo = Math.min(tLo, q.t);
        tHi = Math.max(tHi, q.t);
        sLo = Math.min(sLo, q.s);
        sHi = Math.max(sHi, q.s);
        zLo = Math.min(zLo, vp[i + 2]!);
        zHi = Math.max(zHi, vp[i + 2]!);
      }
      check(`${tag}: every vertex between -key and the raise`, tLo >= -key - 0.02 && tHi <= raise + 0.02, `${f3(tLo)}..${f3(tHi)}`);
      // Facets of the top face and the pocket floor: how far their middles stray from the surface.
      let sag = 0;
      const pt = (k: number) => [vp[k * np]!, vp[k * np + 1]!, vp[k * np + 2]!] as const;
      for (let i = 0; i < tv.length; i += 3) {
        const [a, b, d] = [tv[i]!, tv[i + 1]!, tv[i + 2]!];
        const ta = tOf[a]!;
        if (Math.abs(ta - tOf[b]!) > 1e-3 || Math.abs(ta - tOf[d]!) > 1e-3) continue;
        const [A, B, D] = [pt(a), pt(b), pt(d)];
        for (const w of [[1 / 3, 1 / 3, 1 / 3], [0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5]]) {
          const x = w[0]! * A[0] + w[1]! * B[0] + w[2]! * D[0];
          const y = w[0]! * A[1] + w[1]! * B[1] + w[2]! * D[1];
          const z = w[0]! * A[2] + w[1]! * B[2] + w[2]! * D[2];
          sag = Math.max(sag, Math.abs(offsetFrom(o, Math.hypot(x, y), z).t - ta));
        }
      }
      check(`${tag}: no facet strays more than ${WRAP.tol} mm from the surface`, sag <= WRAP.tol + 1e-4, f3(sag));
      check(`${tag}: the block stays on the band`, sLo >= layout.band[0] - 0.01 && sHi <= layout.band[1] + 0.01, `${f3(sLo)}..${f3(sHi)} in ${f3(layout.band[0])}..${f3(layout.band[1])}`);
      check(`${tag}: each line's ink inside the band`, layout.lines.every((l) => l.s0 >= layout.band[0] - 1e-9 && l.s1 <= layout.band[1] + 1e-9));
      check(`${tag}: zRange holds every letter`, Math.abs(layout.zRange[0] - zLo) < 0.01 && Math.abs(layout.zRange[1] - zHi) < 0.01, `${f3(layout.zRange[0])}..${f3(layout.zRange[1])} for ${f3(zLo)}..${f3(zHi)}`);
      // The band is the surface at least bandAlpha from horizontal.
      let steep = 90;
      const S = arcOf(o);
      o.outer.forEach((q, i) => {
        if (S[i]! >= layout.band[0] && S[i]! <= layout.band[1]) steep = Math.min(steep, (Math.atan2(Math.abs(q.nr), Math.abs(q.nz)) * 180) / Math.PI);
      });
      check(`${tag}: the band is at least ${WRAP.bandAlpha}° from horizontal`, steep >= WRAP.bandAlpha - 0.05, steep.toFixed(2));

      // Around 0 faces -Y: the middle of the letters' angular extent is at -90°.
      let aLo = Infinity;
      let aHi = -Infinity;
      for (let i = 0; i < vp.length; i += np) {
        const a = wrapAngle(Math.atan2(vp[i + 1]!, vp[i]!) + Math.PI / 2);
        aLo = Math.min(aLo, a);
        aHi = Math.max(aHi, a);
      }
      check(`${tag}: around 0 faces -Y`, Math.abs((aLo + aHi) / 2) < 1e-4 && Math.abs(layout.lines[0]!.theta + Math.PI / 2) < 1e-12, `${(((aLo + aHi) / 2) * 180) / Math.PI}°`);

      // Each line on its own: its arc at the baseline is its ink width.
      layout.lines.forEach((line, i) => {
        const one: WrapLayout = { ...layout, lines: [line], masks: [layout.masks[i]!] };
        const Li = wrapSolid(wasm, o, one, [islands[i]!], { raise });
        const m = meshOf(Li);
        let lo = Infinity;
        let hi = -Infinity;
        for (let k = 0; k < m.vp.length; k += m.np) {
          const a = wrapAngle(Math.atan2(m.vp[k + 1]!, m.vp[k]!) - line.theta);
          lo = Math.min(lo, a);
          hi = Math.max(hi, a);
        }
        Li.delete();
        let xLo = Infinity;
        let xHi = -Infinity;
        for (const isl of islands[i]!) for (const r of isl) for (const [x] of r) {
          xLo = Math.min(xLo, x);
          xHi = Math.max(xHi, x);
        }
        const arc = (hi - lo) * line.rho;
        check(`${tag} line ${i + 1}: arc at the baseline is the ink width`, Math.abs(arc - (xHi - xLo)) <= 0.05 && Math.abs(arc - 2 * line.halfAngle * line.rho) <= 0.05, `arc ${f3(arc)}, ink ${f3(xHi - xLo)}, measured ${f3(2 * line.halfAngle * line.rho)}`);
        const mk = layout.masks[i]!;
        check(`${tag} line ${i + 1}: its mask is its ink`, Math.abs(mk.theta1 - mk.theta0 - 2 * line.halfAngle) < 1e-12 && mk.s0 === line.s0 && mk.s1 === line.s1);
      });

      // The pocket: the body less the letters, and the letters, touch and never overlap.
      if (texts.length === 1 || c.size === 70) {
        const cut = body.subtract(L);
        const both = cut.intersect(L);
        const joined = cut.add(L);
        const whole = body.add(L);
        try {
          check(`${tag}: pocketed body and letters do not overlap`, both.volume() < 1e-6, `${both.volume().toExponential(2)} mm³`);
          check(`${tag}: pocketed body + letters = body ∪ letters`, Math.abs(joined.volume() - whole.volume()) < 1e-3, `${f3(joined.volume())} vs ${f3(whole.volume())}`);
          check(`${tag}: the pocket is the key`, Math.abs(body.volume() - cut.volume() - (L.volume() - (whole.volume() - body.volume()))) < 1e-3 && body.volume() - cut.volume() > 0);
        } finally {
          for (const x of [cut, both, joined, whole]) x.delete();
        }
      }
      table.push(`${tag.padEnd(48)} cap ${layout.cap.toFixed(2)}${layout.shrunk ? ' (shrunk)' : ''}  band ${f3(layout.band[0])}..${f3(layout.band[1])}  rho ${layout.lines.map((l) => l.rho.toFixed(2)).join('/')}  ${L.numTri()} tris  ${ms.toFixed(0)} ms`);
    } finally {
      L.delete();
    }
  }
  body.delete();
}
console.log(table.join('\n'));

// The default: one line, cap 6, on the 70 mm Classic, in typical bold faces, needs no shrinking.
{
  const o = bodyOutline({ style: 'classic', size: 70 });
  for (const id of ['russo-one', 'archivo-black', 'luckiest-guy', 'righteous', 'bungee', 'fredoka']) {
    const f = faceOf(id);
    const l = wrapLayout(o, { lines: [measure(f, 'Merry Christmas 2026')], cap: WRAP.capDefault });
    const share = (l.lines[0]!.halfAngle * 2) / (2 * Math.PI);
    check(`classic 70, ${id}: "Merry Christmas 2026" at cap 6 fits as it is`, !l.shrunk && !l.moved && l.refused === null && l.notes.length === 0 && l.cap === 6, `${(share * 100).toFixed(0)} % of the way round, ${l.notes.join('; ')}`);
  }
}

// A stem keeps one meridian: a bar's two sides stay at one angle each, all the way up and
// through the raise, and its height is measured along the surface.
for (const c of BODIES) {
  const o = bodyOutline({ style: c.style, size: c.size });
  const layout = wrapLayout(o, { lines: [{ width: 1, ascent: 1, descent: 0 }], cap: 6 });
  const bar: Ring = [[1, 0], [2.2, 0], [2.2, 6], [1, 6]];
  const L = wrapSolid(wasm, o, layout, [[[bar]]], { raise });
  const line = layout.lines[0]!;
  const { vp, np } = meshOf(L);
  // Every vertex near a side lies on it: the side's angle, at every height and through the raise.
  let worst = 0;
  let xLo = Infinity;
  let xHi = -Infinity;
  const side = { sLo: Infinity, sHi: -Infinity, tLo: Infinity, tHi: -Infinity };
  let sLo = Infinity;
  let sHi = -Infinity;
  for (let i = 0; i < vp.length; i += np) {
    const x = wrapAngle(Math.atan2(vp[i + 1]!, vp[i]!) - line.theta) * line.rho;
    xLo = Math.min(xLo, x);
    xHi = Math.max(xHi, x);
    const q = offsetFrom(o, Math.hypot(vp[i]!, vp[i + 1]!), vp[i + 2]!);
    const off = Math.min(Math.abs(x - 1), Math.abs(x - 2.2));
    if (off < 0.1) {
      worst = Math.max(worst, off);
      side.sLo = Math.min(side.sLo, q.s);
      side.sHi = Math.max(side.sHi, q.s);
      side.tLo = Math.min(side.tLo, q.t);
      side.tHi = Math.max(side.tHi, q.t);
    }
    if (Math.abs(q.t + key) < 0.01) {
      sLo = Math.min(sLo, q.s);
      sHi = Math.max(sHi, q.s);
    }
  }
  L.delete();
  const full = side.sHi - side.sLo > 6 - 0.05 && side.tLo < -key + 0.02 && side.tHi > raise - 0.02;
  check(`${c.style} ${c.size}: a stem keeps a constant θ`, worst < 1e-4 && Math.abs(xLo - 1) < 1e-4 && Math.abs(xHi - 2.2) < 1e-4 && full, `${worst.toExponential(2)} mm off its meridian over ${f3(side.sHi - side.sLo)} mm`);
  check(`${c.style} ${c.size}: a stem is its height along the surface`, Math.abs(sHi - sLo - 6) < 0.01, f3(sHi - sLo));
}

// Around: positive turns the block counter-clockwise seen from above.
{
  const o = bodyOutline({ style: 'classic', size: 70 });
  for (const around of [90, -45, 180]) {
    const l = wrapLayout(o, { lines: [measure(face, 'Jürgen')], cap: 6, around });
    const want = Math.atan2(Math.sin(((around - 90) * Math.PI) / 180), Math.cos(((around - 90) * Math.PI) / 180));
    check(`around ${around}: the centre at ${around - 90}° from +x`, Math.abs(wrapAngle(l.lines[0]!.theta - want)) < 1e-12 && l.lines[0]!.theta > -Math.PI && l.lines[0]!.theta <= Math.PI);
  }
}

// Too long is refused; too tall is made smaller; under 5 mm is refused; moved onto the band.
{
  const o50 = bodyOutline({ style: 'classic', size: 50 });
  const long = 'Merry Christmas and a Happy New Year to all of you from us!!';
  check('the long line is 60 characters', long.length === 60, String(long.length));
  const l = wrapLayout(o50, { lines: [measure(face, long)], cap: 6 });
  check('a 60-character line on 50 mm is refused', l.refused !== null && l.refused.startsWith('Too long') && l.notes.length === 0, `${l.refused} (cap ${l.cap.toFixed(2)})`);

  const tall = wrapLayout(o50, { lines: ['Merry', 'Xmas', '2026'].map((t) => measure(face, t)), cap: 12 });
  const top = tall.lines[0]!.s1;
  const bottom = tall.lines[2]!.s0;
  check('a too-tall block is made smaller, not refused', tall.shrunk && tall.refused === null && tall.cap < 12 && tall.cap >= WRAP.capMin && tall.notes.includes('Words made smaller to fit'), `cap ${tall.cap.toFixed(2)}, ${tall.refused}`);
  check('the shrunk block fills the band', bottom >= tall.band[0] - 1e-6 && top <= tall.band[1] + 1e-6 && top - bottom > tall.band[1] - tall.band[0] - 0.01, `${f3(top - bottom)} of ${f3(tall.band[1] - tall.band[0])}`);

  const small = wrapLayout(o50, { lines: [measure(face, 'Anna')], cap: 4 });
  check('asked under 5 mm is refused', small.refused !== null && small.refused.includes(`${WRAP.capMin} mm`), String(small.refused));
  const three50 = wrapLayout(o50, { lines: ['Anna', 'Paul', '2026'].map((t) => measure(face, t)), cap: 5 });
  check('three lines of cap 5 fit on 50 mm', three50.refused === null && !three50.shrunk, `cap ${three50.cap.toFixed(2)}`);
  const toomany = wrapLayout(o50, { lines: ['Anna', 'Paul', '2026'].map((t) => measure(face, t)), cap: 5, lineSpacing: 3 });
  check('three widely spaced lines that cannot fit at 5 mm are refused', toomany.refused !== null && toomany.refused.startsWith('Too many lines'), String(toomany.refused));

  const o70 = bodyOutline({ style: 'classic', size: 70 });
  const metrics = [measure(face, 'Jürgen')];
  const home = wrapLayout(o70, { lines: metrics, cap: 6 });
  for (const upDown of [100, -100]) {
    const l2 = wrapLayout(o70, { lines: metrics, cap: 6, upDown });
    const line = l2.lines[0]!;
    const atEdge = upDown > 0 ? Math.abs(line.s1 - l2.band[1]) < 1e-6 : Math.abs(line.s0 - l2.band[0]) < 1e-6;
    check(`upDown ${upDown}: moved onto the band's edge`, l2.moved && atEdge && l2.notes.includes('Words moved onto the printable band') && Math.abs(l2.upDown) < Math.abs(upDown), `upDown as built ${f3(l2.upDown)}`);
  }
  const nudged = wrapLayout(o70, { lines: metrics, cap: 6, upDown: 5 });
  check('upDown 5 moves the words 5 mm up the surface, not "moved"', !nudged.moved && Math.abs(nudged.lines[0]!.baselineS - home.lines[0]!.baselineS - 5) < 1e-9 && nudged.upDown === 5);
  check('the default is not "moved"', !home.moved && home.upDown === 0 && home.notes.length === 0);
  // Typing a descender does not move the line.
  const withY = wrapLayout(o70, { lines: [measure(face, 'Jürgen y')], cap: 6 });
  check('a descender does not move the baseline', Math.abs(withY.lines[0]!.baselineS - home.lines[0]!.baselineS) < 1e-9);
  // The default sits on the widest point.
  const sEq = arcOf(o70)[o70.outer.findIndex((q) => q.r === o70.maxR)]!;
  const midCaps = home.lines[0]!.baselineS + 3;
  check('the default block is centred on the widest point', Math.abs(midCaps - sEq) < 1, `${f3(midCaps)} vs ${f3(sEq)}`);
  // Two lines are never closer than their ink and the gap.
  const tight = wrapLayout(o70, { lines: [measure(face, 'Happy'), measure(face, 'ÄÖÜ')], cap: 6, lineSpacing: 1 });
  check('lines never closer than their ink plus the gap', tight.lines[0]!.s0 - tight.lines[1]!.s1 >= WRAP.lineGap - 1e-9, f3(tight.lines[0]!.s0 - tight.lines[1]!.s1));
}

// No heap growth across twenty rebuilds of the default on the 70 mm Classic; and the time.
{
  const o = bodyOutline({ style: 'classic', size: 70 });
  const { layout, islands } = build(o, ['Merry Christmas 2026']);
  const run = () => wrapSolid(wasm, o, layout, islands, { raise }).delete();
  for (let i = 0; i < 3; i++) run();
  const before = heapInUse(heap);
  for (let i = 0; i < 20; i++) run();
  const grew = (heapInUse(heap) - before) / 20;
  check('20 rebuilds of the letters leave nothing in the heap', Number.isFinite(grew) && grew <= 0, `${grew.toFixed(0)} B a rebuild`);
  const times: number[] = [];
  for (let i = 0; i < 10; i++) {
    const t0 = performance.now();
    const lay = wrapLayout(o, { lines: [measure(face, 'Merry Christmas 2026')], cap: 6 });
    const t1 = performance.now();
    run();
    times.push(performance.now() - t1);
    if (i === 0) console.log(`wrapLayout: ${(t1 - t0).toFixed(2)} ms`);
    void lay;
  }
  times.sort((a, b) => a - b);
  const med = times[5]!;
  console.log(`wrapSolid, "Merry Christmas 2026" on the 70 mm Classic: median ${med.toFixed(0)} ms (${times[0]!.toFixed(0)}–${times[9]!.toFixed(0)})`);
  check('wrapSolid at 70 mm within 150 ms', med <= 150, `${med.toFixed(0)} ms`);
  // A layout with no lines builds an empty solid.
  const none = wrapLayout(o, { lines: [], cap: 6 });
  const e = wrapSolid(wasm, o, none, [], { raise });
  check('no lines, no letters', none.lines.length === 0 && none.refused === null && e.isEmpty());
  e.delete();
}

// wrapHome: where the words look centred seen from above. On a ball seen from e degrees up, the
// front point halfway between the outline's top and bottom on screen is at latitude e.
{
  const o = bodyOutline({ style: 'classic', size: 70 });
  let wide = 0;
  const S = arcOf(o);
  for (let i = 0; i < o.outer.length; i++) if (o.outer[i]!.r > o.outer[wide]!.r) wide = i;
  const R = o.maxR;
  const sAt30 = wrapHome(o, 30);
  check('wrapHome: on a ball, seen from 30° up, the words sit at latitude 30°', Math.abs(sAt30 - S[wide]! - R * Math.PI / 6) < 1.2, `${f3(sAt30 - S[wide]!)} vs ${f3(R * Math.PI / 6)}`);
  check('wrapHome: seen level, about the widest point (the shoulder counts too)', Math.abs(wrapHome(o, 0) - S[wide]!) < 3, f3(wrapHome(o, 0) - S[wide]!));
  const face = faceOf('paytone-one');
  const plain = wrapLayout(o, { lines: [measure(face, 'Nina')], cap: 6 });
  const homed = wrapLayout(o, { lines: [measure(face, 'Nina')], cap: 6, homeS: sAt30 });
  const mid = (l: WrapLayout) => (l.lines[0]!.baselineS + l.lines[0]!.baselineS + 6) / 2;
  check('homeS: upDown 0 puts the block there (as far as the band lets it), unmoved and not noted', mid(homed) > mid(plain) + 10 && Math.abs(mid(homed) - sAt30) < 1.5 && !homed.moved && !homed.notes.length && Math.abs(homed.upDown) < 1e-9, `${f3(mid(homed))} vs ${f3(sAt30)}`);
  check('homeS: without it, as before (the widest point)', Math.abs(mid(plain) - S[wide]!) < 0.6, `${f3(mid(plain))} vs ${f3(S[wide]!)}`);
  for (const style of ['drop', 'egg', 'onion', 'spindle', 'bell', 'snowman', 'tree', 'icicle'] as BodyStyle[]) for (const size of [50, 70, 120]) {
    const b = bodyOutline({ style, size });
    const h = wrapHome(b, 30);
    const lines = [measure(face, 'Merry Christmas 2026')];
    const lay = wrapLayout(b, { lines, cap: 6, homeS: h });
    const was = wrapLayout(b, { lines, cap: 6 });
    check(`homeS on ${style}: never smaller, refused only where it was before, never moved`, lay.refused === was.refused && !lay.moved && lay.cap >= was.cap - 1e-6, `${lay.refused} ${lay.moved} cap ${f3(lay.cap)} vs ${f3(was.cap)}`);
  }
}

// ---- the front fit: long lines smaller to stay on the front, never under the floor -----------
{
  const face = faceOf('paytone-one');
  for (const size of [50, 70, 120]) {
    const o = bodyOutline({ style: 'classic', size });
    const home = wrapHome(o, 30);
    const front = { share: 0.3, floor: 5.6 };
    // A short word is left as asked: the front fit only ever makes the block smaller.
    const joy = wrapLayout(o, { lines: [measure(face, 'Joy')], cap: 10, homeS: home, front });
    check(`front fit ${size}: a short word keeps its size, no note`, Math.abs(joy.cap - 10) < 1e-6 && !joy.shrunk && !joy.notes.length, f3(joy.cap));
    // A long line comes down to the front share, without a note (it is the design, not a problem).
    const long = [measure(face, 'Merry Christmas 2026')];
    const lay = wrapLayout(o, { lines: long, cap: 10, homeS: home, front });
    const share = (long[0]!.width * lay.cap) / (2 * Math.PI * lay.lines[0]!.rho);
    const atFloor = Math.abs(lay.cap - front.floor) < 1e-6;
    check(`front fit ${size}: a long line reaches at most the front share, or stops at the floor`, !lay.refused && (share <= 0.3 + 1e-3 || atFloor) && lay.cap >= front.floor - 1e-6, `cap ${f3(lay.cap)}, share ${f3(share)}`);
    check(`front fit ${size}: fitted to the front is not "made smaller to fit"`, atFloor ? true : !lay.shrunk && !lay.notes.includes('Words made smaller to fit'), lay.notes.join('; '));
    // Without the option: exactly as before.
    const was = wrapLayout(o, { lines: long, cap: 10, homeS: home });
    const again = wrapLayout(o, { lines: long, cap: 10, homeS: home, front: undefined });
    check(`front fit ${size}: off, the layout is unchanged`, was.cap === again.cap && was.lines[0]!.baselineS === again.lines[0]!.baselineS);
    // Too long even round the sides at the floor: refused as before.
    const tooLong = wrapLayout(o, { lines: [measure(face, 'Merry Christmas and a very happy new year to all of you and yours 2026')], cap: 10, homeS: home, front });
    check(`front fit ${size}: still refused when it cannot fit at all`, size > 100 || !!tooLong.refused, `${tooLong.refused} cap ${f3(tooLong.cap)}`);
  }
}

// ---- patches: a rounded shape round the ink, as a distance field ------------------------------
{
  const face = faceOf('paytone-one');
  const o = bodyOutline({ style: 'classic', size: 70 });
  const cap = 10;
  const lines = [measure(face, 'Joy'), measure(face, '2026')];
  const layout = wrapLayout(o, { lines, cap, homeS: wrapHome(o, 30) });
  const islands = [islandsAt(face, 'Joy', layout.cap), islandsAt(face, '2026', layout.cap)];
  const t0 = performance.now();
  const masks = wrapPatches(layout, islands, { margin: 2.5, round: 3.75 });
  const ms = performance.now() - t0;
  check('patches: one patch for the whole block', masks.length === 1 && !!masks[0]!.patch, String(masks.length));
  const m = masks[0]!;
  const p = m.patch!;
  const at = (x: number, y: number) => p.d[Math.round((y - p.y0) / p.step) * p.nx + Math.round((x - p.x0) / p.step)]!;
  // Every ink point of both lines (into line 1's frame) lies inside by at least the margin, less a cell.
  let worst = Infinity;
  layout.lines.forEach((line, i) => {
    const kx = layout.lines[0]!.rho / line.rho;
    const dy = line.baselineS - layout.lines[0]!.baselineS;
    for (const isl of islands[i]!) for (const [x, y] of isl[0]!) worst = Math.min(worst, -at(x * kx, y + dy));
  });
  check('patches: the ink lies inside, the margin round it', worst >= 2.5 - 0.4, `${f3(worst)} mm in`);
  // Not a box: the corner of the block's box grown by the margin is outside (rounded).
  const xs = islands.flat().flatMap((isl) => isl[0]!.map(([x]) => x));
  const x1 = Math.max(...xs);
  const s1 = Math.max(...layout.lines.map((l) => l.s1)) - layout.lines[0]!.baselineS;
  check('patches: rounded, not a box (the box corner grown by the margin is outside)', at(x1 + 2.5, s1 + 2.5) > 0, f3(at(x1 + 2.5, s1 + 2.5)));
  check('patches: the gap between the lines is closed', at(0, (layout.lines[1]!.s1 + layout.lines[0]!.s0) / 2 - layout.lines[0]!.baselineS) < 0);
  check('patches: the box is where the field reaches', Math.abs(m.s0 - (p.s + p.y0)) < 1e-9 && m.theta0 < layout.lines[0]!.theta && m.theta1 > layout.lines[0]!.theta);
  check('patches: no ink, no patch', wrapPatches(layout, [[], []], { margin: 2, round: 3 }).length === 0);
  console.log(`patches: ${p.nx} × ${p.ny} field in ${ms.toFixed(1)} ms`);
}

console.log(`\nwrap: ${pass} passed, ${fails.length} failed`);
if (fails.length) {
  for (const f of fails) console.log('  FAIL ' + f);
  process.exit(1);
}

// The relief held to its print rules and its promises: every pattern on every style at 70 mm,
// and on the Classic at 50 and 120, closes into one solid of genus 0, and so does the body (the
// outside minus the smooth cavity and the thread's bore); no outer face faces down flatter than
// 30 degrees (the foot disc excepted); nothing stands out past the outline, and the cut never
// passes `reach.in`, so the wall under the deepest groove is the wall; the pattern runs from near
// the foot's edge to near the neck; a drawn rib keeps its corners as columns; masks keep a plate
// clear; the twist cap, the limits and the defaults; the triangle budget, the build time, the
// same mesh for the same settings, and no heap growth.
//
// The outer skin never folds over itself (a groove cut deeper than a ridge is round turns its
// floor inside out: the Tree's torn tier edges): every column runs forward along the outline and
// every ring runs round one way, on every pattern, every style, at 50, 70 and 120 mm, and on a
// drawn outline with sharp tiers. The pattern runs tier by tier: none at a sharp bend, none on a
// ledge (a tier's underside).
//
// Run: node packages/turned/tests/run.mjs relief
import { pathToFileURL, fileURLToPath } from 'node:url';
import { captureHeaps, heapInUse } from '../../laser/tests/heap-probe.mjs';
import { solidFromMesh } from '../../manifold/src/index';
import { bodyOutline, type BodyOutline, type BodyStyle } from '../src/body';
import { threadBore } from '../src/thread';
import { RELIEF, RELIEF_CONTROLS, RELIEF_DEFAULTS, RELIEF_GALLERY, RELIEF_PATTERNS, RELIEF_PROFILES, RELIEF_RANGE, reliefCavity, reliefMesh, reliefPlan, reliefReach, reliefStretches, type ReliefOptions, type ReliefPattern, type ReliefShell } from '../src/relief';
import { wrapHome, wrapLayout, wrapPatches, type Ring } from '../src/wrap';

const heaps = captureHeaps();
const root = fileURLToPath(new URL('../../..', import.meta.url));
const Module = (await import(pathToFileURL(`${root}packages/manifold-noeval/manifold.js`).href)).default;
const wasm = await Module();
wasm.setup();
const heap = heaps[heaps.length - 1];

let pass = 0;
const fails: string[] = [];
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) pass++;
  else fails.push(`${name}${detail ? ' — ' + detail : ''}`);
  if (!ok || process.env.VERBOSE) console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
};
const f2 = (x: number) => x.toFixed(2);
// The cage is not a relief (its outside is the outline; `cage.test.mts` checks it): it is here only
// where every gallery entry is.
const PATTERNS = RELIEF_PATTERNS.filter((p) => p !== 'smooth' && p !== 'cage') as Exclude<ReliefPattern, 'smooth' | 'cage'>[];
const STYLES: BodyStyle[] = ['classic', 'drop', 'egg', 'onion', 'spindle', 'bell', 'open-bell', 'sleigh-bell', 'snowman', 'tree', 'icicle'];
const outlines = new Map<string, BodyOutline>();
const outlineOf = (style: BodyStyle, size: number) => {
  const key = `${style}:${size}`;
  let o = outlines.get(key);
  if (!o) outlines.set(key, (o = bodyOutline({ style, size })));
  return o;
};

/** The flattest an outer face faces down, degrees from horizontal (90 when none does), the foot
 *  disc (z = 0) excepted; how many faces are flatter than `limit`. A body that prints on its neck
 *  (`o.base` 'point') is judged the other way up, its neck's top excepted. */
function flattestDown(mesh: ReliefShell, limit = 30, o?: BodyOutline): { angle: number; past: number } {
  const vp = mesh.vertProperties;
  const tv = mesh.triVerts;
  const up = o?.base === 'point' ? -1 : 1;
  const plate = up > 0 ? 0 : o!.height;
  let angle = 90;
  let past = 0;
  for (let t = 0; t < tv.length; t += 3) {
    const a = tv[t]! * 3, b = tv[t + 1]! * 3, c = tv[t + 2]! * 3;
    if (Math.abs(vp[a + 2]! - plate) < 1e-6 && Math.abs(vp[b + 2]! - plate) < 1e-6 && Math.abs(vp[c + 2]! - plate) < 1e-6) continue;
    const ux = vp[b]! - vp[a]!, uy = vp[b + 1]! - vp[a + 1]!, uz = vp[b + 2]! - vp[a + 2]!;
    const vx = vp[c]! - vp[a]!, vy = vp[c + 1]! - vp[a + 1]!, vz = vp[c + 2]! - vp[a + 2]!;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = up * (ux * vy - uy * vx);
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-12 || nz >= 0) continue;
    // A face facing straight down is flat (0°); its angle from horizontal is its normal's from -z.
    const deg = (Math.acos(Math.min(1, -nz / l)) * 180) / Math.PI;
    angle = Math.min(angle, deg);
    if (deg < limit - 1e-6) past++;
  }
  return { angle, past };
}

/**
 * Folds of the outer skin. Each column, seen in its own meridian plane (r, z), must step forward
 * along the outline's tangent from ring to ring, and each ring must run round counter-clockwise
 * from column to column. A step backwards is the skin turned inside out: an offset cut deeper
 * than a convex bend is round. Returns how many steps run backwards and the worst, mm.
 */
function folds(mesh: ReliefShell, o: BodyOutline): { column: number; ring: number; worst: number } {
  const { rings: n, columns: S, vertProperties: vp } = mesh;
  const P = o.outer;
  const A = arcs(o);
  const tangent = (sv: number) => {
    let i = 0;
    while (i < P.length - 2 && A[i + 1]! < sv) i++;
    const a = P[i]!, b = P[i + 1]!;
    const t = Math.min(1, Math.max(0, (sv - A[i]!) / (A[i + 1]! - A[i]! || 1)));
    const nr = a.nr + (b.nr - a.nr) * t, nz = a.nz + (b.nz - a.nz) * t;
    const l = Math.hypot(nr, nz) || 1;
    return { tr: -nz / l, tz: nr / l };
  };
  const at = (k: number, q: number) => {
    const v = (1 + k * S + q) * 3;
    return { x: vp[v]!, y: vp[v + 1]!, z: vp[v + 2]!, r: Math.hypot(vp[v]!, vp[v + 1]!) };
  };
  let column = 0;
  let ring = 0;
  let worst = 0;
  for (let k = 0; k + 1 < n; k++) {
    const t = tangent(0.5 * (mesh.s[k]! + mesh.s[k + 1]!));
    for (let q = 0; q < S; q++) {
      const a = at(k, q), b = at(k + 1, q);
      const along = (b.r - a.r) * t.tr + (b.z - a.z) * t.tz;
      if (along < -1e-4) {
        column++;
        worst = Math.max(worst, -along);
      }
    }
  }
  for (let k = 1; k + 1 < n; k++)
    for (let q = 0; q < S; q++) {
      const a = at(k, q), b = at(k, (q + 1) % S);
      if (a.r < 1e-3 || b.r < 1e-3) continue;
      let d = Math.atan2(b.y, b.x) - Math.atan2(a.y, a.x);
      while (d <= -Math.PI) d += 2 * Math.PI;
      while (d > Math.PI) d -= 2 * Math.PI;
      if (d < -1e-6) ring++;
    }
  return { column, ring, worst };
}

/** The outline's arc length at each of its points. */
function arcs(o: BodyOutline): Float64Array {
  const P = o.outer;
  const S = new Float64Array(P.length);
  for (let i = 1; i < P.length; i++) S[i] = S[i - 1]! + Math.hypot(P[i]!.r - P[i - 1]!.r, P[i]!.z - P[i - 1]!.z);
  return S;
}

/**
 * Faces of the outer relief turned inside out: a face whose normal points into the body, against
 * the outline's own at its ring, by more than a degree past square to the surface (a groove's wall
 * stands square; a fold turns back). Returns how many, their area, and the most inward.
 */
function inverted(mesh: ReliefShell, o: BodyOutline): { count: number; area: number; worst: number } {
  const P = o.outer;
  const A = arcs(o);
  const normalAt = (sv: number) => {
    let lo = 0, hi = P.length - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (A[m]! <= sv) lo = m;
      else hi = m;
    }
    const t = Math.min(1, Math.max(0, (sv - A[lo]!) / (A[hi]! - A[lo]! || 1)));
    return { nr: P[lo]!.nr + (P[hi]!.nr - P[lo]!.nr) * t, nz: P[lo]!.nz + (P[hi]!.nz - P[lo]!.nz) * t };
  };
  const { vertProperties: vp, triVerts: tv, columns: S, rings: n } = mesh;
  const N = n * S;
  let count = 0, area = 0, worst = 0;
  for (let t = S; t < tv.length / 3 - S; t++) {
    const ids = [tv[3 * t]!, tv[3 * t + 1]!, tv[3 * t + 2]!];
    const [a, b, c] = ids.map((v) => 3 * v) as [number, number, number];
    const ux = vp[b]! - vp[a]!, uy = vp[b + 1]! - vp[a + 1]!, uz = vp[b + 2]! - vp[a + 2]!;
    const wx = vp[c]! - vp[a]!, wy = vp[c + 1]! - vp[a + 1]!, wz = vp[c + 2]! - vp[a + 2]!;
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-12) continue;
    let sv = 0, k = 0;
    for (const v of ids)
      if (v >= 1 && v <= N) {
        sv += mesh.s[((v - 1) / S) | 0]!;
        k++;
      }
    if (!k) continue;
    const nn = normalAt(sv / k);
    const th = Math.atan2(vp[a + 1]! + vp[b + 1]! + vp[c + 1]!, vp[a]! + vp[b]! + vp[c]!);
    const dot = (nx * nn.nr * Math.cos(th) + ny * nn.nr * Math.sin(th) + nz * nn.nz) / l;
    worst = Math.min(worst, dot);
    if (dot >= -0.02) continue;
    count++;
    area += l / 2;
  }
  return { count, area, worst };
}

/** Arc length at the widest point, and where the neck starts. */
function landmarks(o: BodyOutline): { widest: number; neck: number } {
  const S = arcs(o);
  let widest = 0;
  let best = 0;
  let neck = S[S.length - 1]!;
  for (let i = 0; i < o.outer.length; i++) {
    if (o.outer[i]!.r > best) {
      best = o.outer[i]!.r;
      widest = S[i]!;
    }
    if (neck === S[S.length - 1]! && o.outer[i]!.z >= o.neckStart) neck = S[i]!;
  }
  return { widest, neck };
}

/** How far each grid vertex lies inside (+) or outside (-) the outline, along the outline's
 *  normal at its ring. */
function cuts(mesh: ReliefShell, o: BodyOutline): { deepest: number; outside: number; ringRange: (k: number) => number } {
  const { rings: n, columns: S, vertProperties: vp, s } = mesh;
  const P = o.outer;
  const Sarc = arcs(o);
  const at = (sv: number) => {
    let i = 0;
    while (i < P.length - 2 && Sarc[i + 1]! < sv) i++;
    const t = Math.min(1, Math.max(0, (sv - Sarc[i]!) / (Sarc[i + 1]! - Sarc[i]! || 1)));
    const a = P[i]!, b = P[i + 1]!;
    const nr = a.nr + (b.nr - a.nr) * t, nz = a.nz + (b.nz - a.nz) * t;
    const l = Math.hypot(nr, nz) || 1;
    return { r: a.r + (b.r - a.r) * t, z: a.z + (b.z - a.z) * t, nr: nr / l, nz: nz / l };
  };
  const depth = new Float64Array(n * S);
  let deepest = 0;
  let outside = 0;
  for (let k = 0; k < n; k++) {
    const p = at(s[k]!);
    for (let q = 0; q < S; q++) {
      const v = (1 + k * S + q) * 3;
      const r = Math.hypot(vp[v]!, vp[v + 1]!);
      const d = -((r - p.r) * p.nr + (vp[v + 2]! - p.z) * p.nz);
      depth[k * S + q] = d;
      deepest = Math.max(deepest, d);
      outside = Math.max(outside, -d);
    }
  }
  return {
    deepest,
    outside,
    ringRange: (k) => {
      let lo = Infinity, hi = -Infinity;
      for (let q = 0; q < S; q++) {
        lo = Math.min(lo, depth[k * S + q]!);
        hi = Math.max(hi, depth[k * S + q]!);
      }
      return hi - lo;
    },
  };
}

/** The ring nearest arc length sv. */
const ringAt = (mesh: ReliefShell, sv: number) => {
  let best = 0;
  for (let k = 0; k < mesh.rings; k++) if (Math.abs(mesh.s[k]! - sv) < Math.abs(mesh.s[best]! - sv)) best = k;
  return best;
};

/** Builds the whole body the way the app does: outside minus cavity and bore. */
function bodyOf(o: BodyOutline, mesh: ReliefShell, plan: ReturnType<typeof reliefPlan>) {
  const shell = solidFromMesh(wasm, mesh);
  const cav = solidFromMesh(wasm, reliefCavity(o, plan));
  const bore = threadBore(wasm, { from: plan.cavity.threadFrom, to: o.height });
  const cut = cav.add(bore);
  const body = shell.subtract(cut);
  const out = { shellOk: shell.status() === 'NoError' && shell.genus() === 0, cavOk: cav.status() === 'NoError' && cav.genus() === 0, body: { ok: body.status() === 'NoError', genus: body.genus(), volume: body.volume() } };
  for (const m of [shell, cav, bore, cut, body]) m.delete();
  return out;
}

// Every pattern on every style at 70, and on the Classic at 50 and 120.
const table: string[] = [];
const runs: [BodyStyle, number][] = [...STYLES.map((s) => [s, 70] as [BodyStyle, number]), ['classic', 50], ['classic', 120]];
for (const [style, size] of runs) {
  const o = outlineOf(style, size);
  if (o.diagnostics.refused) continue;
  const { neck } = landmarks(o);
  for (const pattern of RELIEF_PATTERNS) {
    const tag = `${pattern} on ${style} ${size}`;
    const t0 = performance.now();
    const { mesh, plan, report } = reliefMesh(o, { pattern }, 'full');
    const ms = performance.now() - t0;
    const built = bodyOf(o, mesh, plan);
    check(`${tag}: the outside closes into one solid of genus 0`, built.shellOk);
    check(`${tag}: the cavity closes`, built.cavOk);
    // An open mouth and the bore make a tube: genus 1.
    check(`${tag}: the body (outside - cavity - bore) is one solid of genus ${o.base === 'mouth' ? 1 : 0}`, built.body.ok && built.body.genus === (o.base === 'mouth' ? 1 : 0) && built.body.volume > 0, `genus ${built.body.genus}`);
    const down = flattestDown(mesh, 30, o);
    check(`${tag}: no outer face flatter than 30° facing down`, down.past === 0 && report.down30 === 0, `${down.past} faces, flattest ${f2(down.angle)}°`);
    const c = cuts(mesh, o);
    check(`${tag}: nothing outside the outline`, c.outside < 0.02, `${f2(c.outside)} mm out`);
    check(`${tag}: the cut stays within reach.in, so the wall under it is the wall`, c.deepest <= plan.reach.in + 0.02 && Math.abs(plan.cavity.inset - (o.wall + plan.reach.in)) < 1e-9, `deepest ${f2(c.deepest)}, reach ${plan.reach.in}`);
    check(`${tag}: within the triangle budget`, report.triangles <= RELIEF.trianglesFull + 4000, `${report.triangles}`);
    check(`${tag}: the thread starts no higher than the body's own`, plan.cavity.threadFrom <= o.threadFrom + 1e-9);
    if (pattern !== 'smooth' && pattern !== 'cage') {
      check(`${tag}: cuts in`, c.deepest > 0.3 * plan.depth, `deepest ${f2(c.deepest)} of ${plan.depth}`);
      // Ribs and knit end on a clean line where the body has narrowed to RELIEF.endShare of its
      // widest (fixes 1, F12: they used to crowd into the poles and fold): none where it is
      // narrower; at it, the ramp out. The tiled patterns shrink with the body pole to pole:
      // relief within a few mm of the neck.
      const ends = ['twist', 'ridges', 'castle', 'slots', 'pinstripe', 'beads', 'pleats', 'candy', 'flutes', 'lobes', 'zigzag', 'chevron', 'custom', 'knit'].includes(pattern);
      if (ends && !reliefStretches(o).bends.length) {
        let wide = 0;
        for (const q of o.outer) if (q.z < o.neckStart) wide = Math.max(wide, q.r);
        let narrow = 0;
        let full = 0;
        for (let k = 0; k < mesh.rings; k++) {
          const sv = mesh.s[k]!;
          let r = 0;
          for (let q = 0; q < mesh.columns; q++) r = Math.max(r, Math.hypot(mesh.vertProperties[(1 + k * mesh.columns + q) * 3]!, mesh.vertProperties[(1 + k * mesh.columns + q) * 3 + 1]!));
          if (sv > neck) continue;
          if (r < (RELIEF.endShare - 0.03) * wide) narrow = Math.max(narrow, c.ringRange(k));
          else if (r > (RELIEF.endShare + 0.15) * wide && sv > 3 && sv < neck - 3) full = Math.max(full, c.ringRange(k));
        }
        check(`${tag}: it ends on a clean line where the body narrows (none under ${RELIEF.endShare} of its width, cut where it is wider)`, narrow < 0.02 && full > 0.3 * plan.depth, `${f2(narrow)} mm where narrow, ${f2(full)} mm where wide`);
      } else if (!ends) {
        // The most relief on any ring of the last 4 mm: one ring alone can fall in a tile's
        // shallow row (Quilted on the Icicle, 4 mm under the neck).
        let nearNeck = 0;
        for (let k = ringAt(mesh, neck - 4); k < mesh.rings && mesh.s[k]! <= neck; k++) nearNeck = Math.max(nearNeck, c.ringRange(k));
        check(`${tag}: the pattern reaches within 4 mm of the neck`, nearNeck > 0.05, `${f2(nearNeck)} mm of relief there`);
      }
    }
    const f = folds(mesh, o);
    check(`${tag}: the outer skin never folds over itself`, f.column === 0 && f.ring === 0, `${f.column} column and ${f.ring} ring steps backwards, worst ${f2(f.worst)} mm`);
    const inv = inverted(mesh, o);
    check(`${tag}: no face of it turned inside out (at the ends, the bends or anywhere)`, inv.count === 0, `${inv.count} faces, ${f2(inv.area)} mm², most inward ${inv.worst.toFixed(3)}`);
    table.push(`${tag.padEnd(26)} depth ${String(plan.depth).padStart(5)} count ${String(plan.count).padStart(3)} twist ${String(plan.twist).padStart(4)}  ${String(report.triangles).padStart(6)} tris ${ms.toFixed(0).padStart(4)} ms  down 30–40 ${String(report.down40).padStart(5)} mm²  ${plan.notes.join('; ')}`);
  }
}
console.log(table.join('\n'));

// No folds and the print rule on every pattern, every style, at every size (the solids above are
// built at 70 and on the Classic at 50 and 120; the skin is checked everywhere).
for (const size of [50, 120])
  for (const style of STYLES) {
    if (style === 'classic') continue;
    let o: BodyOutline;
    try {
      o = outlineOf(style, size);
    } catch {
      continue;
    }
    if (o.diagnostics.refused) continue;
    for (const pattern of PATTERNS) {
      const { mesh, report } = reliefMesh(o, { pattern }, 'full');
      const f = folds(mesh, o);
      const inv = inverted(mesh, o);
      const down = flattestDown(mesh, 30, o);
      check(`${pattern} on ${style} ${size}: no fold, no face turned inside out, no face flatter than 30°, within budget`, f.column === 0 && f.ring === 0 && inv.count === 0 && down.past === 0 && report.triangles <= RELIEF.trianglesFull + 4000, `${f.column}/${f.ring} folds (worst ${f2(f.worst)} mm), ${inv.count} faces inside out, ${down.past} faces past 30°, ${report.triangles} tris`);
    }
  }

// Tier by tier, read from the outline alone: wherever the outline bends sharply the pattern is out
// (the ring there carries no relief), and a ledge (a tier's underside, a bell's lip) is smooth.
for (const [style, size] of [['tree', 50], ['tree', 70], ['tree', 120], ['bell', 70], ['snowman', 70], ['spindle', 70]] as [BodyStyle, number][]) {
  const o = outlineOf(style, size);
  const st = reliefStretches(o);
  if (style === 'tree') check(`${style} ${size}: its tiers are found (ridges and creases), and their undersides are ledges`, st.bends.filter((b) => b.turn > 0).length >= 3 && st.bends.some((b) => b.turn < 0) && st.ledges.length >= 3, `${st.bends.length} bends, ${st.ledges.length} ledges`);
  for (const pattern of ['twist', 'ridges', 'knit', 'quilted', 'diamonds', 'facets'] as ReliefPattern[]) {
    const { mesh } = reliefMesh(o, { pattern }, 'full');
    const c = cuts(mesh, o);
    let atBend = 0;
    for (const b of st.bends) atBend = Math.max(atBend, c.ringRange(ringAt(mesh, b.s)));
    let onLedge = 0;
    for (const [a, b] of st.ledges)
      for (let k = 0; k < mesh.rings; k++) if (mesh.s[k]! > a + 0.3 && mesh.s[k]! < b - 0.3) onLedge = Math.max(onLedge, c.ringRange(k));
    check(`${pattern} on ${style} ${size}: out at every sharp bend, smooth on every ledge`, atBend < 0.08 && onLedge < 0.02, `${f2(atBend)} mm at a bend, ${f2(onLedge)} mm on a ledge`);
  }
}

// Any outline that keeps the 40 degree rule, not only the styles: the Classic 70 reshaped into four
// sharp, unrounded tiers (each a cone going in, then an underside at 40 degrees going out). Every
// pattern: no fold, the print rule, one solid, and a body.
{
  const base = outlineOf('classic', 70);
  const cot = 1 / Math.tan((40 * Math.PI) / 180);
  // Four tiers from a little under the widest point to under the shoulder: each goes in 0.35 mm a
  // mm, then back out at 40 degrees to where it began, with sharp corners. Then raised wherever it
  // would be flatter than 40 (the body's own rule), as a body raises a style's outline.
  const z0 = 0.4 * base.neckStart;
  const z1 = base.neckStart - 6;
  const tier = (z1 - z0) / 4;
  const back = (0.35 * tier) / (0.35 + 0.98 * cot);
  const pts = base.outer.map((p) => {
    if (p.z <= z0 || p.z >= z1) return { r: p.r, z: p.z };
    const t = (p.z - z0) % tier;
    const inner = t < tier - back ? -0.35 * t : -0.35 * (tier - back) + 0.98 * cot * (t - (tier - back));
    return { r: p.r + Math.min(0, inner), z: p.z };
  });
  for (let i = 1; i < pts.length; i++) pts[i]!.r = Math.max(pts[i]!.r, pts[i - 1]!.r - cot * (pts[i]!.z - pts[i - 1]!.z));
  for (let i = pts.length - 2; i >= 0; i--) pts[i]!.r = Math.max(pts[i]!.r, pts[i + 1]!.r - cot * (pts[i + 1]!.z - pts[i]!.z));
  const outer = pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)]!, b = pts[Math.min(pts.length - 1, i + 1)]!;
    const l = Math.hypot(b.r - a.r, b.z - a.z) || 1;
    return { r: p.r, z: p.z, nr: (b.z - a.z) / l, nz: -(b.r - a.r) / l };
  });
  outer[outer.length - 1] = base.outer[base.outer.length - 1]!;
  const o: BodyOutline = { ...base, outer };
  const st = reliefStretches(o);
  check('a drawn tiered outline: its sharp bends are found', st.bends.length >= 6, `${st.bends.length} bends`);
  for (const pattern of PATTERNS) {
    const tag = `${pattern} on a drawn tiered outline`;
    const { mesh, plan } = reliefMesh(o, { pattern }, 'full');
    const f = folds(mesh, o);
    const down = flattestDown(mesh);
    check(`${tag}: no fold, no face flatter than 30°`, f.column === 0 && f.ring === 0 && down.past === 0, `${f.column}/${f.ring} folds (worst ${f2(f.worst)} mm), ${down.past} faces past 30°`);
    const built = bodyOf(o, mesh, plan);
    check(`${tag}: the outside and the body are one solid each`, built.shellOk && built.body.ok && built.body.genus === 0 && built.body.volume > 0, `genus ${built.body.genus}`);
  }
}

// The gallery: every pattern once, Smooth first, the drawn rib last, each with its own name.
{
  const values = RELIEF_GALLERY.map((t) => t.value);
  check('the gallery has every pattern once', values.length === RELIEF_PATTERNS.length && RELIEF_PATTERNS.every((p) => values.filter((v) => v === p).length === 1));
  check('the gallery starts with Smooth and ends with Custom', values[0] === 'smooth' && values[values.length - 1] === 'custom');
  check('the gallery: 15 to 20 tiles, each with its own name', values.length >= 15 && values.length <= 20 && new Set(RELIEF_GALLERY.map((t) => t.label.toLowerCase())).size === values.length && RELIEF_GALLERY.every((t) => t.label.trim().length > 0));
}

// Deep by default: the deep ribs cut at least 4 mm on the first screen's Classic 70, and the cut is
// that deep on the body (the rule does not take it back at the widest point).
{
  const o = outlineOf('classic', 70);
  for (const pattern of ['twist', 'ridges', 'castle', 'slots', 'beads', 'pleats', 'candy', 'lobes', 'diamonds'] as ReliefPattern[]) {
    const { plan, report } = reliefMesh(o, { pattern }, 'full');
    check(`${pattern}: at least 4 mm deep by default, and cut that deep`, plan.depth >= 4 && report.deepest >= 0.97 * plan.depth, `${plan.depth} planned, ${report.deepest} cut`);
  }
}

// The first screen of each pattern on the 70 mm Classic: no note, fast, inside its own ranges.
{
  const o = outlineOf('classic', 70);
  for (const pattern of RELIEF_PATTERNS) {
    const plan = reliefPlan(o, { pattern });
    check(`${pattern} defaults on the Classic 70 need no note`, plan.notes.length === 0, plan.notes.join('; '));
    const def = RELIEF_DEFAULTS[pattern];
    const own = RELIEF_CONTROLS[pattern];
    if (own.depth) check(`${pattern} default depth inside its range`, def.depth >= own.depth[0] && def.depth <= own.depth[1]);
    if (own.count) check(`${pattern} default count inside its range`, def.count >= own.count[0] && def.count <= own.count[1]);
    if (own.twist) check(`${pattern} default twist inside its range`, def.twist >= own.twist[0] && def.twist <= own.twist[1]);
    for (const k of ['depth', 'count', 'twist'] as const) if (own[k]) check(`${pattern} ${k} range inside the global one`, own[k]![0] >= RELIEF_RANGE[k][0] && own[k]![1] <= RELIEF_RANGE[k][1]);
    for (const res of ['full', 'coarse'] as const) {
      const t0 = performance.now();
      const { report } = reliefMesh(o, { pattern }, res);
      const ms = performance.now() - t0;
      check(`${pattern} ${res} mesh on the Classic 70 in under ${res === 'full' ? 500 : 200} ms`, ms < (res === 'full' ? 500 : 200), `${ms.toFixed(0)} ms`);
      if (res === 'coarse') check(`${pattern} coarse mesh within its budget`, report.triangles <= RELIEF.trianglesCoarse + 4000, `${report.triangles}`);
    }
  }
}

// Smooth is the turned outside, and its cavity is the body's own: wall thick, the body's thread.
{
  const o = outlineOf('classic', 70);
  const plan = reliefPlan(o, { pattern: 'smooth' });
  check('smooth: reach 0, cavity inset is the wall, thread where the body has it', plan.reach.in === 0 && plan.cavity.inset === o.wall && Math.abs(plan.cavity.threadFrom - o.threadFrom) < 1e-9 && Math.abs(plan.cavity.boreBottom - o.boreBottom) < 1e-6);
}

// The same settings make the same mesh.
{
  const o = outlineOf('snowman', 70);
  const a = reliefMesh(o, { pattern: 'knit' }).mesh;
  const b = reliefMesh(o, { pattern: 'knit' }).mesh;
  check('the same settings make the same mesh', a.vertProperties.length === b.vertProperties.length && a.vertProperties.every((v, i) => v === b.vertProperties[i]) && a.triVerts.every((v, i) => v === b.triVerts[i]));
}

// A drawn rib: its corners are columns (a castellation keeps a sharp step), a flat drawing warns,
// Round changes the mesh, and too much twist is capped.
{
  const o = outlineOf('classic', 70);
  const { widest } = landmarks(o);
  const castle: ReliefOptions = { pattern: 'custom', count: 18, twist: 0, depth: 2, profile: { points: [[0, 0], [0.42, 0], [0.46, 1], [0.9, 1], [0.94, 0], [1, 0]] } };
  const { mesh, plan } = reliefMesh(o, castle);
  const k = ringAt(mesh, widest);
  let step = 0;
  const vp = mesh.vertProperties;
  for (let q = 0; q < mesh.columns; q++) {
    const a = (1 + k * mesh.columns + q) * 3, b = (1 + k * mesh.columns + ((q + 1) % mesh.columns)) * 3;
    step = Math.max(step, Math.abs(Math.hypot(vp[a]!, vp[a + 1]!) - Math.hypot(vp[b]!, vp[b + 1]!)));
  }
  check('custom castellated rib: two neighbouring columns differ by nearly the whole depth (a step)', step > 0.9 * plan.depth, `${f2(step)} of ${plan.depth}`);
  check('custom castellated rib: corners only, few columns', mesh.columns <= 18 * 8, `${mesh.columns}`);
  const flat = reliefPlan(o, { pattern: 'custom', profile: { points: [[0, 0], [0.5, 0], [1, 0]] } });
  check('custom: a flat drawing warns', flat.warnings.some((w) => /flat/i.test(w)));
  const sharp = reliefMesh(o, { pattern: 'custom', profile: { ...RELIEF_PROFILES.custom, round: false } }).mesh;
  const round = reliefMesh(o, { pattern: 'custom', profile: { ...RELIEF_PROFILES.custom, round: true } }).mesh;
  check('custom: Round changes the rib', sharp.columns !== round.columns || sharp.vertProperties.some((v, i) => Math.abs(v - round.vertProperties[i]!) > 1e-3));
  const twisty = reliefMesh(o, { pattern: 'custom', twist: RELIEF.twistMax });
  check('custom: the most twist the slider gives stays within the lean cap and prints', Math.abs(twisty.plan.twist) <= RELIEF.twistMax && flattestDown(twisty.mesh).past === 0, `${twisty.plan.twist}°`);
}

// The twist cap: no rib leans past 45° from the meridian, on every style.
for (const style of STYLES) {
  const o = outlineOf(style, 70);
  if (o.diagnostics.refused) continue;
  const plan = reliefPlan(o, { pattern: 'twist', twist: RELIEF.twistMax });
  check(`twist cap on ${style}: ${plan.twist}°, the rule held`, Math.abs(plan.twist) <= RELIEF.twistMax && reliefMesh(o, { pattern: 'twist', twist: plan.twist }, 'coarse').report.down30 === 0);
}

// The deepest the sliders go, and the most repeats: the rule and the budget hold on the hardest
// bodies.
for (const style of ['classic', 'tree', 'snowman', 'icicle'] as BodyStyle[]) {
  const o = outlineOf(style, style === 'classic' ? 120 : 70);
  for (const pattern of PATTERNS) {
    const own = RELIEF_CONTROLS[pattern];
    const opts: ReliefOptions = { pattern, ...(own.depth ? { depth: own.depth[1] } : {}), ...(own.count ? { count: own.count[1] } : {}) };
    const { mesh, plan, report } = reliefMesh(o, opts);
    const down = flattestDown(mesh, 30, o);
    check(`${pattern} at its deepest and most on ${style}: no face flatter than 30°, budget held`, down.past === 0 && report.triangles <= RELIEF.trianglesFull + 4000, `${down.past} faces, ${report.triangles} tris, depth ${plan.depth}`);
  }
}

// Fade off, for a test print: the plan warns.
{
  const o = outlineOf('classic', 70);
  check('fade off warns', reliefPlan(o, { pattern: 'knit', fade: false }).warnings.length > 0);
  check('fade on does not', reliefPlan(o, { pattern: 'knit' }).warnings.length === 0);
}

// Masks: the cut is zero inside a mask, the share is reported, the rule still holds.
{
  const o = outlineOf('classic', 70);
  const { widest } = landmarks(o);
  const mask = [{ theta0: -Math.PI / 2 - 0.5, theta1: -Math.PI / 2 + 0.5, s0: widest - 5, s1: widest + 5 }];
  const { mesh, plan } = reliefMesh(o, { pattern: 'twist', mask });
  const k = ringAt(mesh, widest);
  const vp = mesh.vertProperties;
  let inside = 0;
  for (let q = 0; q < mesh.columns; q++) {
    const v = (1 + k * mesh.columns + q) * 3;
    const th = Math.atan2(vp[v + 1]!, vp[v]!);
    if (Math.abs(th + Math.PI / 2) < 0.4) inside = Math.max(inside, o.maxR - Math.hypot(vp[v]!, vp[v + 1]!));
  }
  check('mask: the plate under a word is at the crest', inside < 0.05, `${f2(inside)} mm cut under the mask`);
  check('mask: its share is reported', plan.maskedShare > 0 && plan.maskedShare < 0.2, f2(plan.maskedShare));
  check('mask: the rule still holds', flattestDown(mesh).past === 0);
}

// Patches: a smooth rounded patch round a "word" (two blocks of ink), on the patterns that differ
// most and the styles that differ most. Inside the patch nothing is cut; no face is flatter than
// 30° (the ramp under the patch is held to the print rule ring by ring, never by taking the pattern
// off a whole ring); the far side of the body is exactly as without the patch; the body closes.
{
  const ink: Ring[][] = [
    [[[-14, 0], [-2, 0], [-2, 9], [-14, 9]]],
    [[[2, 0], [14, 0], [14, 9], [2, 9]], [[6, 3], [6, 6], [10, 6], [10, 3]]],
  ];
  const metrics = { width: 28 / 9, ascent: 1, descent: 0 };
  for (const style of ['classic', 'drop', 'tree'] as BodyStyle[])
    for (const pattern of ['ridges', 'knit', 'diamonds', 'twist', 'zigzag'] as ReliefPattern[]) {
      const o = outlineOf(style, 70);
      const layout = wrapLayout(o, { lines: [metrics], cap: 9, homeS: wrapHome(o, 30) });
      const mask = wrapPatches(layout, [ink.map((isl) => isl.map((r) => r.map(([x, y]) => [x * (layout.cap / 9), y * (layout.cap / 9)] as [number, number])))], { margin: 2.5, round: 3.75 });
      const plain = reliefMesh(o, { pattern });
      const { mesh, plan } = reliefMesh(o, { pattern, mask });
      const p = mask[0]!.patch!;
      const field = (sv: number, th: number) => {
        const x = Math.atan2(Math.sin(th - p.theta), Math.cos(th - p.theta)) * p.rho;
        const i = Math.round((x - p.x0) / p.step);
        const j = Math.round((sv - p.s - p.y0) / p.step);
        return i < 0 || j < 0 || i >= p.nx || j >= p.ny ? Infinity : p.d[j * p.nx + i]!;
      };
      const S = mesh.columns;
      const a = plain.mesh.vertProperties;
      const b = mesh.vertProperties;
      let inside = 0;
      let insideN = 0;
      let farMoved = 0;
      for (let k = 0; k < mesh.rings; k++) {
        let crest = 0;
        for (let q = 0; q < S; q++) crest = Math.max(crest, Math.hypot(b[(1 + k * S + q) * 3]!, b[(1 + k * S + q) * 3 + 1]!));
        for (let q = 0; q < S; q++) {
          const v = (1 + k * S + q) * 3;
          const th = Math.atan2(b[v + 1]!, b[v]!);
          if (field(mesh.s[k]!, th) <= -0.3) {
            inside = Math.max(inside, crest - Math.hypot(b[v]!, b[v + 1]!));
            insideN++;
          }
          if (Math.abs(Math.atan2(Math.sin(th - p.theta), Math.cos(th - p.theta))) > Math.PI / 2) farMoved = Math.max(farMoved, Math.abs(b[v]! - a[v]!) + Math.abs(b[v + 1]! - a[v + 1]!) + Math.abs(b[v + 2]! - a[v + 2]!));
        }
      }
      const tag = `patch on ${pattern}, ${style} 70`;
      // Knit's vertices are moved along the outline onto its stitches' outlines: off the curve by a
      // tangent's sag, a tenth of a millimetre.
      check(`${tag}: nothing cut inside the patch`, insideN > 100 && inside < (pattern === 'knit' ? 0.2 : 0.02), `${f2(inside)} mm over ${insideN} vertices`);
      check(`${tag}: no face flatter than 30°`, flattestDown(mesh).past === 0, `${flattestDown(mesh).past} faces`);
      check(`${tag}: the far side is as without the patch`, farMoved < 1e-4, `${farMoved.toExponential(1)} mm`);
      check(`${tag}: the share kept smooth is reported`, plan.maskedShare > 0.01 && plan.maskedShare < 0.2, f2(plan.maskedShare));
      const solid = solidFromMesh(wasm, mesh);
      check(`${tag}: closes, genus 0`, solid.status() === 'NoError' && solid.genus() === 0);
      solid.delete();
    }
}

// Words: the key stays inside the wall (key reach.in + 0.4 < inset), on every pattern.
{
  const o = outlineOf('classic', 70);
  for (const pattern of PATTERNS) {
    const plan = reliefPlan(o, { pattern });
    const r = reliefReach(plan);
    check(`${pattern}: a word keyed reach.in + 0.4 stops inside the wall`, r.out === 0 && r.in + 0.4 < plan.cavity.inset);
  }
}

// The cavity drawn 0.02 mm in (to trim a part to it) is a little smaller and still closed; a
// snowman's waist stays open under the deepest twist.
{
  const o = outlineOf('classic', 70);
  const plan = reliefPlan(o, { pattern: 'twist' });
  const a = solidFromMesh(wasm, reliefCavity(o, plan));
  const b = solidFromMesh(wasm, reliefCavity(o, plan, { past: 0.02 }));
  check('cavity drawn in 0.02 mm: closed, a little smaller', b.status() === 'NoError' && b.genus() === 0 && b.volume() < a.volume() && a.volume() - b.volume() < 0.05 * a.volume());
  a.delete();
  b.delete();
  const sn = outlineOf('snowman', 70);
  const sp = reliefPlan(sn, { pattern: 'twist', depth: RELIEF_CONTROLS.twist.depth![1] });
  const cav = solidFromMesh(wasm, reliefCavity(sn, sp));
  check('snowman, deepest twist: the cavity is one open space', cav.status() === 'NoError' && cav.genus() === 0 && cav.volume() > 0);
  cav.delete();
}

// No heap growth across twenty rebuilds, solids made and freed each time.
{
  const o = outlineOf('classic', 70);
  const run = () => {
    const { mesh, plan } = reliefMesh(o, { pattern: 'quilted' }, 'coarse');
    solidFromMesh(wasm, mesh).delete();
    solidFromMesh(wasm, reliefCavity(o, plan, { segments: 64 })).delete();
  };
  for (let i = 0; i < 3; i++) run();
  const before = heapInUse(heap);
  for (let i = 0; i < 20; i++) run();
  const grew = (heapInUse(heap) - before) / 20;
  check('20 relief rebuilds leave nothing in the heap', Number.isFinite(grew) && grew <= 0, `${grew.toFixed(0)} B a rebuild`);
}

console.log(`\nrelief: ${pass} passed, ${fails.length} failed`);
if (fails.length) {
  for (const f of fails) console.log('  FAIL ' + f);
  process.exit(1);
}

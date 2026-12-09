// The hanger types printed with the bauble (src/geometry/tops.ts): the body ends in a finial, the
// Built-in loop on its stem or the Hole through its knob. Held to their rules through the app's
// own path (prepare → buildBauble):
//   - in the body's colour (One colour), on every style the app offers but the one that prints
//     standing on its neck, at 50, 70 and 120 (where the style is made at that size), and on a
//     drawn curve: one closed solid in one piece, its cavity sealed (genus 0 with the one hole);
//     the body's outline narrows from the shoulder into the finial with nothing wider over it;
//     nothing flatter than 40° underneath from the shoulder up but the loop's hole crown (the
//     knob's teardrop roof is 45°); the string goes through; and the pull: every horizontal
//     section from the shoulder to the hole's middle, which every layer under the string carries,
//     at least plate A3's weakest (the loop's two sides, 18.0 mm²), against the heaviest bauble;
//   - the loop in the hanger's colour: its own part, one closed solid with its hole, standing on
//     the stem's flat top where the body ends (one colour change, the seam the whole top of the
//     stem), never overlapping it; the estimate counts one change; the Hole has no part of its own;
//   - the pattern and the words keep clear of the finial: the pattern stops under it (the finial
//     the same with a pattern as without), the first screen's words end under where it starts;
//   - the state: three type tiles, Screw-in first; an old `hanger: 'hole'` loads as the Hole; round
//     4's Ribbon slot and Hook eye load as the Built-in loop; a style that prints standing on its
//     neck takes the screw-in only; the request sends the type;
//   - no heap growth.
//
// Run from apps/ornament-studio:
//   npx esbuild tests/tops.test.mts --bundle --platform=node --format=esm --external:manifold-3d --outfile=node_modules/.cache/tops.test.mjs --log-level=error && node node_modules/.cache/tops.test.mjs
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { estimatePrint } from '@vostok/export';
import { ringsOf } from '@vostok/manifold';
import { captureHeaps, heapInUse } from '../../../packages/laser/tests/heap-probe.mjs';
import { BODY_STYLES, RELIEF_DEFAULTS, RELIEF_RANGE, bodyBase, bodyOutline, printsOnNeck, styleCurve, type BodyStyle } from '@vostok/turned';
import { DEFAULT_SETTINGS, HANGER_TYPE_TILES, STYLE_TILES, coerceSettings, hangerTypesOf, type OrnamentSettings } from '../src/state';
import { prepare, requestOf } from '../src/prepare';
import { buildBauble, type MeshOut } from '../src/geometry/build';
import { finialFor, TOPS, topHole, type FinialKind } from '../src/geometry/tops';
import { isJingle } from '../src/geometry/bells';
import type { Face } from '../src/words';
import { topKnownFlat } from './plates/plate-lib.mjs';

const ROOT = join(process.cwd(), '../..');
const heaps = captureHeaps();
const Module = (await import(pathToFileURL(join(ROOT, 'packages/manifold-noeval/manifold.js')).href)).default;
const wasm = await Module();
wasm.setup();
const heap = heaps[heaps.length - 1];

let failures = 0;
let checks = 0;
const check = (ok: boolean, what: string) => {
  checks++;
  if (!ok) failures++;
  if (!ok || process.env.VERBOSE) console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
};
const lap = (() => {
  const t0 = performance.now();
  return (what: string) => process.env.VERBOSE && console.log(`${what}: ${((performance.now() - t0) / 1000).toFixed(1)} s`);
})();

const NONE = { body: '', hanger: '' };
const KINDS: FinialKind[] = ['loop', 'hole'];
const solidOf = (m: MeshOut) => new wasm.Manifold(new wasm.Mesh({ numProp: 3, vertProperties: m.vertProperties, triVerts: m.triVerts }));
/** A bauble through the app's own path, no words unless given. */
function build(over: Partial<OrnamentSettings>, face: Face | null = null) {
  const s: OrnamentSettings = { ...DEFAULT_SETTINGS, line1: '', ...over };
  const prep = prepare(s, face as never, () => true);
  return { s, prep, result: buildBauble(wasm, requestOf(s, prep, NONE)) };
}
/** The outline the worker built: the style's, ending in the type's finial. */
const builtOutline = (s: OrnamentSettings, curve: unknown = null) => bodyOutline({ style: s.style, size: s.size, curve: curve as never, ...finialFor(s.hangerType) });

/** How far the build moved the body down to print it (the jingle bell's top half stands on its
 *  band, moved down by its `hang`). */
const dropOf = (result: { hang?: { over: boolean; z: number } }) => (result.hang && !result.hang.over ? result.hang.z : 0);
/** A printed part back where it hangs (the jingle bell's top half prints beside its other pieces,
 *  standing on its band), so the outline's numbers hold for it. The caller owns it. */
function hung(m: MeshOut, result: { hang?: { over: boolean; x: number; y: number; z: number } }): any {
  const s = solidOf(m);
  if (!result.hang || result.hang.over) return s;
  const out = s.translate([result.hang.x, result.hang.y, result.hang.z]);
  s.delete();
  return out;
}
/** A body that stands on a foot closes round its cavity; an open mouth (the Open bell) or the
 *  jingle bell's top half (open at its band) does not. */
const sealed = (style: BodyStyle) => bodyBase(style) === 'foot' && !isJingle(style);

/** Downward faces flatter than `limitDeg` with any corner above `z`, mm². */
function flatAbove(m: any, z: number, limitDeg: number): number {
  const mesh = m.getMesh();
  const v = mesh.vertProperties;
  const t = mesh.triVerts;
  const np = mesh.numProp;
  let area = 0;
  for (let i = 0; i < t.length; i += 3) {
    const a = t[i] * np, b = t[i + 1] * np, c = t[i + 2] * np;
    if (Math.max(v[a + 2], v[b + 2], v[c + 2]) <= z) continue;
    const ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2];
    const wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], wz = v[c + 2] - v[a + 2];
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    const len = Math.hypot(nx, ny, nz);
    if (len < 1e-9 || nz >= 0) continue;
    if (90 - Math.asin(Math.min(1, -nz / len)) * (180 / Math.PI) < limitDeg) area += len / 2;
  }
  return area;
}

/** Area of the solid's horizontal section at height z, mm². */
function sectionArea(m: any, z: number): number {
  const cs = m.slice(z);
  const a = cs.area();
  cs.delete();
  return a;
}

/** What goes through: the loop a Ø 6.9 string (or a ribbon folded in it), front to back as
 *  modelled; the knob's teardrop a Ø 3.9 string or a thin ribbon, left to right; each turned
 *  `face` degrees about the axis with the top (`BuildRequest.face`: it faces the words). */
function through(kind: FinialKind, h: { axis: 'x' | 'y'; z: number; r: number }, face: number): any {
  const length = 60;
  const r = h.r - 0.05;
  const c = wasm.Manifold.cylinder(length, r, r, 48);
  const centred = c.translate([0, 0, -length / 2]);
  const along = h.axis === 'y' ? centred.rotate([90, 0, 0]) : centred.rotate([0, 90, 0]);
  const turned = along.rotate([0, 0, h.axis === 'y' ? face : face - 90]);
  const out = turned.translate([0, 0, h.z]);
  for (const m of [c, centred, along, turned]) m.delete();
  return out;
}

/** The weakest horizontal section from `z0` to `z1`, every 0.1 mm: every layer there carries the
 *  whole pull, across its layer lines. */
function weakest(m: any, z0: number, z1: number): { area: number; z: number } {
  let best = { area: Infinity, z: 0 };
  for (let z = z0; z <= z1 + 1e-6; z += 0.1) {
    const a = sectionArea(m, z);
    if (a < best.area) best = { area: a, z };
  }
  return best;
}

// ---- the heaviest bauble we make: what a top must hold ----------------------------------------
// Every style at the biggest size (thick walls), smooth and with each deep pattern: the heaviest
// as sliced. Measured once here; the pull test in plate A4's key hangs ten times it.
let heaviest = { grams: 0, what: '' };
{
  // Beads at their deepest weighed the most of every pattern on every style (2026-11-22).
  const patterns = ['smooth', 'beads'] as const;
  for (const { value: style } of STYLE_TILES)
    for (const pattern of patterns) {
      const own = RELIEF_DEFAULTS[pattern];
      const depth = pattern === 'smooth' ? own.depth : RELIEF_RANGE.depth[1];
      let g = 0;
      try {
        const { result } = build({ style, size: 120, pattern, depth, count: own.count, twist: own.twist, resolution: 'coarse' } as Partial<OrnamentSettings>);
        g = result.body.printed * 1.24e-3;
      } catch {
        // A style the engine refuses this deep (the Icicle): it is not made, so it weighs nothing.
      }
      if (g > heaviest.grams) heaviest = { grams: g, what: `${style} 120, ${pattern}${pattern === 'smooth' ? '' : ` ${depth} mm deep`}` };
    }
}
lap('heaviest');
/** The pull a top must hold, N: ten times the heaviest bauble, with its words and a screw-in
 *  hanger's worth (8 g) on top. */
const PULL = 10 * ((heaviest.grams + 8) / 1000) * 9.81;
/** What a layer line of PLA holds across it, MPa: a quarter of a well-bonded print's ~20. */
const LAYER_MPA = 5;
/** Plate A3's weakest section (the Built-in loop's two sides, round 4), mm²: none weaker now. */
const A3_WEAKEST = 18.0;
console.log(`heaviest bauble: ${heaviest.what}, about ${heaviest.grams.toFixed(0)} g; the pull test: ${PULL.toFixed(0)} N (${(PULL / 9.81).toFixed(1)} kg)`);

// ---- every style, the finial the body's own ---------------------------------------------------
const cases: { style: BodyStyle; size: number; curve?: boolean }[] = [];
for (const { value } of STYLE_TILES) if (!printsOnNeck(value)) for (const size of [50, 70, 120]) cases.push({ style: value, size });
cases.push({ style: 'classic', size: 70, curve: true });
const rows: string[] = [];

for (const c of cases)
  for (const kind of KINDS) {
    let curve = null;
    if (c.curve) {
      // A drawn outline: the Egg's, its widest point pulled out 3 mm.
      curve = styleCurve('egg', c.size);
      const widest = curve.points.reduce((a, p, i) => (p[0] > curve!.points[a]![0] ? i : a), 0);
      curve.points[widest] = [curve.points[widest]![0] + 3, curve.points[widest]![1]];
    }
    const tag = `${kind} on ${c.curve ? 'a drawn curve' : c.style} ${c.size}`;
    const s0: OrnamentSettings = { ...DEFAULT_SETTINGS, style: c.style, size: c.size, curve, hangerType: kind, printMode: 'one', pattern: 'ridges', ...RELIEF_DEFAULTS.ridges, line1: '' };
    const o = builtOutline(s0, curve);
    if (o.diagnostics.refused || prepare(s0, null as never, () => true).diagnostics.some((d) => d.level === 'error')) {
      // Not made at this size (the jingle bell over ~95 mm): nothing to hang.
      if (c.size !== 120) check(false, `${tag}: made`);
      continue;
    }
    let built: ReturnType<typeof build>;
    try {
      built = build(s0);
    } catch (err) {
      check(false, `${tag}: builds (${(err as Error).message})`);
      continue;
    }
    const { result } = built;
    const fin = o.finial!;
    const base = fin.base;
    const H = o.height;
    const closed = sealed(c.style);
    check(result.hanger === null && result.seat === null && result.top === null, `${tag}: no hanger to screw in, no part of its own in One colour`);
    check(o.finial !== undefined && o.neckStart === prepare(s0, null as never, () => true).outline.neckStart, `${tag}: the body ends in a finial, the words' outline the same below it`);
    const body = hung(result.body, result);
    // A sealed cavity is a shell of its own: the solid, and the air inside it (negative volume).
    const pieces = body.decompose();
    const solids = pieces.filter((p: any) => p.volume() > 0).length;
    const voids = pieces.filter((p: any) => p.volume() < 0).length;
    check(body.status() === 'NoError' && solids === 1 && voids === (closed ? 1 : 0) && body.genus() === (closed ? 0 : 1), `${tag}: one closed solid in one piece${closed ? ', its cavity sealed' : ', open below'}, the one string hole (genus ${body.genus()}, ${solids} solid, ${voids} sealed cavity)`);
    for (const p of pieces) p.delete();
    // The body is no wider over the finial's base than the neck it replaces (a slim top).
    const bb = body.boundingBox();
    const cube = wasm.Manifold.cube([200, 200, 200]);
    const above = cube.translate([-100, -100, base + 0.5]);
    const over = body.intersect(above);
    const ob = over.boundingBox();
    check(Math.max(ob.max[0], -ob.min[0], ob.max[1], -ob.min[1]) <= o.neckR + 0.05, `${tag}: nothing over the finial wider than the neck it replaces (Ø ${(2 * Math.max(ob.max[0], ob.max[1])).toFixed(1)})`);
    for (const x of [cube, above, over]) x.delete();
    const shoulder = base - 2;
    const flat = flatAbove(body, shoulder, 39.5);
    const known = kind === 'loop' ? topKnownFlat('loop', TOPS) : 0;
    check(flat < known * 1.1 + 0.05, `${tag}: nothing flatter than 40° underneath from the shoulder up but the hole's crown (${flat.toFixed(2)} mm², allowed ${known.toFixed(1)})`);
    const hole = topHole(kind, { height: o.height, finial: fin });
    const rod = through(kind, hole, requestOf(s0, prepare(s0, null as never, () => true), { body: '', hanger: '' }).face ?? 0);
    const inWay = rod.intersect(body);
    check(inWay.volume() < 0.01, `${tag}: ${kind === 'loop' ? 'a Ø 6.9 string' : 'a Ø 3.9 string'} goes through (${inWay.volume().toFixed(3)} mm³ in the way)`);
    const w = weakest(body, shoulder, hole.z);
    check(w.area >= A3_WEAKEST - 0.05 && w.area * LAYER_MPA >= PULL, `${tag}: its weakest section, ${w.area.toFixed(1)} mm² ${(w.z - base).toFixed(1)} mm over the finial's base, at least plate A3's ${A3_WEAKEST} and holds ${(w.area * LAYER_MPA).toFixed(0)} N ≥ the pull ${PULL.toFixed(0)} N`);
    check(bb.max[2] <= H + (kind === 'loop' ? TOPS.loop.rise + TOPS.loop.outer : 0) + 1e-3, `${tag}: nothing above its top`);
    if (c.size === 70 && !c.curve && ['classic', 'tree'].includes(c.style)) {
      const root = kind === 'loop' ? sectionArea(body, H - 0.05) : sectionArea(body, hole.z - TOPS.knob.radius * Math.SQRT1_2);
      const plainH = bodyOutline({ style: c.style, size: c.size }).height;
      rows.push(`${tag.padEnd(16)} finial from ${(fin.base - o.neckStart).toFixed(1)} over the neck's start, its top ${(bb.max[2] - plainH).toFixed(1)} mm over the old neck's top; the hole's middle ${(hole.z - base).toFixed(1)} over the base; ${kind === 'loop' ? 'seam' : 'under the knob'} ${root.toFixed(1)} mm²; weakest ${w.area.toFixed(1)} mm² ${(w.z - base).toFixed(1)} mm up (holds ${((w.area * LAYER_MPA) / 9.81).toFixed(0)} kg at ${LAYER_MPA} MPa)`);
    }
    for (const x of [body, rod, inWay]) x.delete();
  }
lap('every style');

// ---- the loop in the hanger's colour: its own part ----------------------------------------------
const APART: BodyStyle[] = ['classic', 'tree', 'drop', 'onion', ...STYLE_TILES.map((t) => t.value).filter((st) => !printsOnNeck(st) && !sealed(st))];
for (const style of APART) {
  const tag = `loop on ${style} 70 in gold`;
  const { result, s } = build({ style, hangerType: 'loop' });
  const o = builtOutline(s);
  const H = o.height - dropOf(result);
  check(!!result.top && result.hanger === null, `${tag}: its own part, no hanger plate`);
  if (!result.top) continue;
  const part = solidOf(result.top);
  const body = solidOf(result.body);
  const pieces = part.decompose();
  check(part.status() === 'NoError' && pieces.length === 1 && part.genus() === 1, `${tag}: one closed solid with its hole (genus ${part.genus()})`);
  for (const p of pieces) p.delete();
  check(Math.abs(result.top.zMin - H) < 1e-3 && Math.abs(result.body.zMax - H) < 1e-3, `${tag}: stands on the stem's top where the body ends (${result.top.zMin.toFixed(3)} / ${result.body.zMax.toFixed(3)} / ${H.toFixed(3)})`);
  // The seam: the stem's whole top, under the part's whole foot.
  const seat = sectionArea(body, H - 0.02);
  const foot = sectionArea(part, H + 0.02);
  const disc = Math.PI * TOPS.loop.waist ** 2;
  check(Math.abs(seat - disc) / disc < 0.02 && Math.abs(foot - disc) / disc < 0.02, `${tag}: the seam is the stem's whole top under the loop's whole foot (${seat.toFixed(1)} / ${foot.toFixed(1)} mm², a Ø ${(2 * TOPS.loop.waist).toFixed(1)} disc ${disc.toFixed(1)})`);
  const both = part.intersect(body);
  check(both.volume() < 1e-3, `${tag}: never overlaps the body (${both.volume().toExponential(1)} mm³)`);
  check(body.genus() === (sealed(style) ? -1 : 0), `${tag}: the finial closed under the loop (genus ${body.genus()})`);
  // Its underside, but for the face it stands on: the hole's crown only.
  const flat = flatAbove(part, H + 0.01, 39.5);
  check(flat < topKnownFlat('loop', TOPS) * 1.1 + 0.05, `${tag}: nothing flatter than 40° underneath but the hole's crown (${flat.toFixed(1)} mm²)`);
  const e = estimatePrint(
    [
      { colour: s.bodyColor, volume: result.body.printed, zMin: result.body.zMin, zMax: result.body.zMax, plate: 1 },
      { colour: s.hangerColor, volume: result.top.volume, zMin: result.top.zMin, zMax: result.top.zMax, plate: 1 },
    ],
  );
  check(e.changes[0] === 1 && e.changes[1] === 1 && e.plates === 1, `${tag}: one plate, one colour change (${e.changes.join('–')})`);
  for (const x of [part, body, both]) x.delete();
}
{
  const { result } = build({ hangerType: 'hole' });
  check(result.top === null && result.hanger === null, 'the Hole in AMS: the knob is the body\'s, no part of its own');
}
lap('apart');

// ---- the pattern and the words keep clear of the finial -----------------------------------------
{
  const FONTS_PKG = join(ROOT, 'packages/fonts');
  const opentype = createRequire(join(FONTS_PKG, 'package.json'))('opentype.js');
  const file = readFileSync(join(FONTS_PKG, 'src/fonts', `${DEFAULT_SETTINGS.font}.ttf`));
  const face: Face = opentype.parse(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));
  for (const style of ['classic', 'tree', 'drop', 'onion', 'bell'] as BodyStyle[])
    for (const kind of KINDS) {
      const tag = `${kind} on ${style} 70`;
      // The finial with the first screen's pattern, and smooth: the same, section for section.
      const s = { ...DEFAULT_SETTINGS, style, size: 70, hangerType: kind, printMode: 'one' as const };
      const o = builtOutline(s);
      const patterned = build({ ...s, line1: '' });
      const smooth = build({ ...s, line1: '', pattern: 'smooth', ...RELIEF_DEFAULTS.smooth });
      const a = solidOf(patterned.result.body);
      const b = solidOf(smooth.result.body);
      // How far out each section reaches, every 15°: the outside, whatever the cavity under it.
      const reach = (m: any, z: number): number[] => {
        const cs = m.slice(z);
        const rings = ringsOf(cs);
        cs.delete();
        const out: number[] = [];
        for (let k = 0; k < 24; k++) {
          const a = (k * Math.PI) / 12;
          let far = 0;
          for (const ring of rings) for (const [x, y] of ring) if (Math.abs(Math.atan2(Math.sin(Math.atan2(y, x) - a), Math.cos(Math.atan2(y, x) - a))) < Math.PI / 24) far = Math.max(far, Math.hypot(x, y));
          out.push(far);
        }
        return out;
      };
      let worst = 0;
      for (let z = o.finial!.base; z < o.height - 0.2; z += 0.5) {
        const ra = reach(a, z);
        const rb = reach(b, z);
        for (let k = 0; k < ra.length; k++) worst = Math.max(worst, Math.abs(ra[k]! - rb[k]!));
      }
      check(worst < 0.1, `${tag}: no pattern on the finial (${DEFAULT_SETTINGS.pattern} against smooth, the outside within ${worst.toFixed(3)} mm)`);
      a.delete();
      b.delete();
      // The first screen's words, in their own colour: under where the finial starts.
      const worded = build({ style, size: 70, hangerType: kind, line1: DEFAULT_SETTINGS.line1 }, face);
      const words = worded.result.words;
      check(!!words && words.zMax < o.finial!.base - 1, `${tag}: the first screen's words end ${words ? (o.finial!.base - words.zMax).toFixed(1) : '?'} mm under where the finial starts`);
    }
}
lap('pattern and words');

// ---- the state ---------------------------------------------------------------------------------
{
  const values = HANGER_TYPE_TILES.map((t) => t.value);
  check(values.join(',') === 'screw,loop,hole', `three type tiles, Screw-in first (${values.join(', ')})`);
  const labels = HANGER_TYPE_TILES.map((t) => t.label);
  check(new Set(labels).size === labels.length && labels.every((l) => /^[A-Z][a-z-]+( [a-z]+)?$/.test(l)), `type labels short and distinct (${labels.join(', ')})`);
  check(DEFAULT_SETTINGS.hangerType === 'screw' && DEFAULT_SETTINGS.hanger === 'ring', 'the first screen screws in the Ring');
  const old = coerceSettings({ hanger: 'hole' });
  check(old.hangerType === 'hole' && old.hanger === 'ring', `an old "hanger: hole" loads as the Hole type (${old.hangerType}, head ${old.hanger})`);
  const oldTree = coerceSettings({ style: 'tree', hanger: 'hole' });
  check(oldTree.hangerType === 'hole' && oldTree.hanger === 'star', `…on a Tree, with the Tree's star as its head (${oldTree.hanger})`);
  for (const gone of ['slot', 'eye']) check(coerceSettings({ hangerType: gone }).hangerType === 'loop', `round 4's "${gone}" loads as the Built-in loop`);
  check(coerceSettings({ hangerType: 'loop', hanger: 'ball' }).hangerType === 'loop' && coerceSettings({ hangerType: 'loop', hanger: 'ball' }).hanger === 'ball', 'a top and the head kept beside it both load');
  check(coerceSettings({ hangerType: 'nonsense' }).hangerType === 'screw', 'an unknown type loads as Screw-in');
  const onNeck = BODY_STYLES.filter((st) => printsOnNeck(st));
  for (const st of onNeck) {
    check(hangerTypesOf(st).join() === 'screw', `${st} prints standing on its neck: Screw-in only`);
    check(coerceSettings({ style: st, hangerType: 'loop' }).hangerType === 'screw' && coerceSettings({ style: st, hangerType: 'eye' }).hangerType === 'screw', `${st} with a loop (or round 4's eye) loads as Screw-in`);
  }
  for (const { value } of STYLE_TILES) if (!printsOnNeck(value)) check(hangerTypesOf(value).length === 3, `${value} takes all three types`);
  const prep = prepare({ ...DEFAULT_SETTINGS, line1: '', hangerType: 'loop' }, null as never, () => true);
  const req = requestOf({ ...DEFAULT_SETTINGS, line1: '', hangerType: 'loop' }, prep, NONE);
  check(req.hanger === 'loop' && req.topApart === true, `the request sends the type (${req.hanger}), its own part in gold`);
  check(requestOf({ ...DEFAULT_SETTINGS, line1: '', hangerType: 'hole' }, prep, NONE).hanger === 'hole', 'the Hole sends the Hole');
  const one = requestOf({ ...DEFAULT_SETTINGS, line1: '', hangerType: 'loop', printMode: 'one' }, prep, NONE);
  const same = requestOf({ ...DEFAULT_SETTINGS, line1: '', hangerType: 'loop', hangerColor: DEFAULT_SETTINGS.bodyColor }, prep, NONE);
  check(one.topApart === false && same.topApart === false, 'One colour, or the body\'s colour: the loop is the body\'s');
  const screw = requestOf({ ...DEFAULT_SETTINGS, line1: '', hangerType: 'screw', hanger: 'star' }, prep, NONE);
  check(screw.hanger === 'star', 'Screw-in sends its head');
  check(!('finial' in finialFor('star')) && !('finial' in finialFor('ring')), 'a screw-in head keeps the neck');
}

// ---- no heap growth ----------------------------------------------------------------------------
{
  const round = () => {
    for (const kind of KINDS) {
      build({ hangerType: kind, pattern: 'smooth', resolution: 'coarse' } as Partial<OrnamentSettings>);
      build({ hangerType: kind, pattern: 'smooth', printMode: 'one', resolution: 'coarse' } as Partial<OrnamentSettings>);
      build({ hangerType: kind, pattern: 'smooth', printMode: 'one' } as Partial<OrnamentSettings>);
    }
  };
  round();
  const before = heapInUse(heap);
  for (let i = 0; i < 3; i++) round();
  const grew = heapInUse(heap) - before;
  check(grew < 4096, `no heap growth over 3 rounds of the loop and the Hole, apart and the body's (${grew} bytes)`);
}

console.log(rows.join('\n'));
console.log(`\ntops: ${checks - failures}/${checks} checks passed`);
if (failures) process.exit(1);

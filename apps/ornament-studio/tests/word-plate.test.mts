// "Under the words": Pattern, Outline (the old Smooth, saved as 'flat') and Plate (round 4), through
// the app's own path (settings → prepare → the worker's builders):
//
//   - the settings: the plate's Margin and Corners held to their ranges when loaded, an unknown
//     backdrop back to Pattern, 'flat' still the Outline, old saved settings given the defaults
//   - the bauble: the plate is a rectangle in the unwrapped surface frame (each upright side one
//     angle round the body at every height, top and bottom one height), where the Outline follows
//     the ink; Margin and Corners clamp in the build too; words and a symbol each get one, the
//     symbol's turned with it; body and words close and never overlap, and the letters key into
//     the plate's smooth wall
//   - the flat ornament with details: the details give way to a rounded rectangle round the words
//     and one round each symbol, right up to it and no further, with no sliver left
//
// Run: pnpm --filter ornament-studio test
import './no-vite.mts';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { withScope } from '@vostok/manifold';
import { toCS } from '@vostok/laser/csg2d';
import { offsetShapes, subtractShapes, intersectShapes } from '@vostok/laser/csg2d';
import { placeShapes, type Shapes } from '@vostok/shapes';
import { symbolShapes } from '@vostok/symbols';
import { RELIEF_DEFAULTS, type ReliefMask, type Ring } from '@vostok/turned';
import { coerceSettings, DEFAULT_SETTINGS, type OrnamentSettings } from '../src/state';
import { prepare, requestOf, symbolSpot, type SymbolOutlines } from '../src/prepare';
import { flatRequestOf, flatSymbolsOf, prepareFlat } from '../src/prepareFlat';
import { buildBauble, type MeshOut } from '../src/geometry/build';
import { buildFlat } from '../src/geometry/flat';
import { backdropMasks, flatPlates, PLATE } from '../src/geometry/backdrop';
import { TEMPLATES } from '../src/templates';
import type { Face } from '../src/words';

const ROOT = join(process.cwd(), '../..');
const FONTS_PKG = join(ROOT, 'packages/fonts');
const opentype = createRequire(join(FONTS_PKG, 'package.json'))('opentype.js');
const file = readFileSync(join(FONTS_PKG, 'src/fonts', `${DEFAULT_SETTINGS.font}.ttf`));
const face: Face = opentype.parse(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));
const supports = (text: string) => [...text].every((ch) => /\s/.test(ch) || face.charToGlyph(ch).index !== 0);

const Module = (await import(pathToFileURL(join(ROOT, 'packages/manifold-noeval/manifold.js')).href)).default;
const wasm = await Module();
wasm.setup();

let failures = 0;
let checks = 0;
function check(ok: boolean, what: string) {
  checks++;
  if (!ok) {
    failures++;
    console.log(`FAIL ${what}`);
  } else if (process.env.VERBOSE) console.log(`ok   ${what}`);
}
const f2 = (x: number) => x.toFixed(2);
const NONE = { body: '', hanger: '' };
const solidOf = (m: MeshOut) => new wasm.Manifold(new wasm.Mesh({ numProp: 3, vertProperties: m.vertProperties, triVerts: m.triVerts }));
const areaOf = (s: Shapes) => (s.length ? withScope((keep) => toCS(wasm, s, keep).area()) : 0);
const innermost = (m: MeshOut) => {
  let lo = Infinity;
  for (let i = 0; i < m.vertProperties.length; i += 3) lo = Math.min(lo, Math.hypot(m.vertProperties[i]!, m.vertProperties[i + 1]!));
  return lo;
};

// ---- the settings -------------------------------------------------------------------------------
{
  check(DEFAULT_SETTINGS.plateMargin === PLATE.marginDefault && DEFAULT_SETTINGS.plateCorners === PLATE.cornersDefault, 'defaults: the plate\'s margin and corners');
  check(PLATE.cornersMax < 100, `Corners stop short of a round end (${PLATE.cornersMax} %)`);
  const hi = coerceSettings({ ...DEFAULT_SETTINGS, backdrop: 'plate', plateMargin: 99, plateCorners: 400 });
  check(hi.backdrop === 'plate' && hi.plateMargin === PLATE.marginMax && hi.plateCorners === PLATE.cornersMax, `loaded too big: held to ${hi.plateMargin} mm, ${hi.plateCorners} %`);
  const lo = coerceSettings({ ...DEFAULT_SETTINGS, plateMargin: -4, plateCorners: -10 });
  check(lo.plateMargin === PLATE.marginMin && lo.plateCorners === PLATE.cornersMin, `loaded too small: held to ${lo.plateMargin} mm, ${lo.plateCorners} %`);
  const bad = coerceSettings({ ...DEFAULT_SETTINGS, backdrop: 'oval', plateMargin: 'wide', plateCorners: null });
  check(bad.backdrop === DEFAULT_SETTINGS.backdrop && bad.plateMargin === PLATE.marginDefault && bad.plateCorners === PLATE.cornersDefault, 'an unknown backdrop is the default one, a wrong type the default');
  const old = { ...DEFAULT_SETTINGS, backdrop: 'flat' } as Record<string, unknown>;
  delete old.plateMargin;
  delete old.plateCorners;
  const loaded = coerceSettings(old);
  check(loaded.backdrop === 'flat' && loaded.plateMargin === PLATE.marginDefault && loaded.plateCorners === PLATE.cornersDefault, 'settings saved before the plate: still the Outline, the plate at its defaults');
  const smooth = TEMPLATES.filter((t) => (t.settings as Partial<OrnamentSettings>).backdrop === 'flat');
  check(smooth.length > 0 && smooth.every((t) => coerceSettings({ ...DEFAULT_SETTINGS, ...t.settings }).backdrop === 'flat'), `the templates on a smooth patch load as the Outline (${smooth.length})`);
}

// ---- the bauble: a rectangle in the unwrapped frame -----------------------------------------
const outlines: SymbolOutlines = new Map([['tabler:star', (await symbolShapes('tabler:star')) as Ring[][]]]);
const baubleOf = (over: Partial<OrnamentSettings>): OrnamentSettings => ({ ...DEFAULT_SETTINGS, size: 70, pattern: 'ridges', ...RELIEF_DEFAULTS.ridges, line1: 'Noel\n2026', textSize: 10, ...over });
const masksOf = (s: OrnamentSettings) => {
  const prep = prepare(s, face, supports, outlines);
  const req = requestOf(s, prep, NONE);
  return { prep, req, masks: backdropMasks(req, req.words, req.symbols?.list ?? []) };
};
/** Where the field crosses its edge along a row (x rising) or a column, in the patch's frame. */
function crossings(m: ReliefMask, along: 'row' | 'column', at: number): number[] {
  const p = m.patch!;
  const out: number[] = [];
  const n = along === 'row' ? p.nx : p.ny;
  const k = Math.round(((along === 'row' ? at - p.y0 : at - p.x0)) / p.step);
  const d = (i: number) => (along === 'row' ? p.d[k * p.nx + i]! : p.d[i * p.nx + k]!);
  for (let i = 0; i + 1 < n; i++) {
    const a = d(i);
    const b = d(i + 1);
    if ((a < 0) !== (b < 0)) out.push((along === 'row' ? p.x0 : p.y0) + (i + a / (a - b)) * p.step);
  }
  return out;
}
/** The patch's inside, as the box round where its field is negative, in its frame. */
function extent(m: ReliefMask) {
  const p = m.patch!;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let j = 0; j < p.ny; j++)
    for (let i = 0; i < p.nx; i++)
      if (p.d[j * p.nx + i]! < 0) {
        x0 = Math.min(x0, p.x0 + i * p.step);
        x1 = Math.max(x1, p.x0 + i * p.step);
        y0 = Math.min(y0, p.y0 + j * p.step);
        y1 = Math.max(y1, p.y0 + j * p.step);
      }
  return { x0, x1, y0, y1 };
}
{
  const plate = masksOf(baubleOf({ backdrop: 'plate', plateCorners: 25 }));
  const outline = masksOf(baubleOf({ backdrop: 'flat' }));
  const none = masksOf(baubleOf({ backdrop: 'pattern' }));
  check(none.masks.length === 0, 'Pattern: no patch');
  check(plate.masks.length === 1 && outline.masks.length === 1, `one patch for the block of words (${plate.masks.length}, ${outline.masks.length})`);
  const pm = plate.masks[0]!;
  const om = outline.masks[0]!;
  const e = extent(pm);
  const h = e.y1 - e.y0;
  // Rows through the straight part of the sides: the plate's right edge is one x (one angle round
  // the body, a meridian), at every height; the Outline's follows the letters.
  const rights = (m: ReliefMask, box: ReturnType<typeof extent>) => {
    const xs: number[] = [];
    for (let t = 0.3; t <= 0.7 + 1e-9; t += 0.05) {
      const c = crossings(m, 'row', box.y0 + t * (box.y1 - box.y0));
      if (c.length) xs.push(c[c.length - 1]!);
    }
    return Math.max(...xs) - Math.min(...xs);
  };
  const tops = (m: ReliefMask, box: ReturnType<typeof extent>) => {
    const ys: number[] = [];
    for (let t = 0.3; t <= 0.7 + 1e-9; t += 0.05) {
      const c = crossings(m, 'column', box.x0 + t * (box.x1 - box.x0));
      if (c.length) ys.push(c[c.length - 1]!);
    }
    return Math.max(...ys) - Math.min(...ys);
  };
  const pr = rights(pm, e);
  const pt = tops(pm, e);
  const or = rights(om, extent(om));
  check(pr < 0.02 && pt < 0.02, `Plate: its right side one angle round the body at every height (spread ${f2(pr)} mm), its top one height (${f2(pt)} mm)`);
  check(or > 0.3, `Outline: its edge follows the letters (spread ${f2(or)} mm)`);
  // In the body's own terms: the right side's angle at the top and at the bottom of its straight part.
  const p = pm.patch!;
  const xr = crossings(pm, 'row', e.y0 + 0.35 * h).pop()!;
  const xr2 = crossings(pm, 'row', e.y0 + 0.65 * h).pop()!;
  check(Math.abs((xr - xr2) / p.rho) < 1e-3, `Plate: its side is a meridian (${(((xr - xr2) / p.rho) * 180 / Math.PI).toFixed(3)}° apart over ${f2(0.3 * h)} mm)`);
  check(e.x1 - e.x0 > extent(om).x1 - extent(om).x0 - 1 && plate.prep.layout!.cap === outline.prep.layout!.cap, 'Plate: the words are the same, the plate as wide as the outline patch or more');

  // Margin and Corners clamp in the build too: past the ends is the end.
  const same = (a: ReliefMask, b: ReliefMask) => a.patch!.d.length === b.patch!.d.length && a.patch!.d.every((v, i) => v === b.patch!.d[i]);
  const mMax = masksOf(baubleOf({ backdrop: 'plate', plateMargin: PLATE.marginMax })).masks[0]!;
  const mOver = backdropMasks({ ...plate.req, plate: { margin: 50, corners: DEFAULT_SETTINGS.plateCorners } }, plate.req.words, []);
  check(same(mOver[0]!, mMax), 'the build holds a margin past its end to the end');
  const cMax = masksOf(baubleOf({ backdrop: 'plate', plateCorners: PLATE.cornersMax })).masks[0]!;
  const cOver = backdropMasks({ ...plate.req, plate: { margin: DEFAULT_SETTINGS.plateMargin, corners: 100 } }, plate.req.words, []);
  check(same(cOver[0]!, cMax), 'the build holds corners past their end to the end');
  // Square, so no round corner grows it: the margin is all the difference.
  const wide = extent(masksOf(baubleOf({ backdrop: 'plate', plateMargin: PLATE.marginMax, plateCorners: 0 })).masks[0]!);
  const narrow = extent(masksOf(baubleOf({ backdrop: 'plate', plateMargin: PLATE.marginMin, plateCorners: 0 })).masks[0]!);
  check(Math.abs((wide.x1 - wide.x0) - (narrow.x1 - narrow.x0) - 2 * (PLATE.marginMax - PLATE.marginMin)) < 0.6, `Margin: ${PLATE.marginMin} → ${PLATE.marginMax} mm widens the plate by twice the difference (${f2(wide.x1 - wide.x0 - (narrow.x1 - narrow.x0))} mm)`);
  // Square corners: the corner of the box is on the edge; round ones keep it outside.
  const sq = masksOf(baubleOf({ backdrop: 'plate', plateCorners: 0 })).masks[0]!;
  const es = extent(sq);
  const at = (m: ReliefMask, x: number, y: number) => {
    const q = m.patch!;
    return q.d[Math.round((y - q.y0) / q.step) * q.nx + Math.round((x - q.x0) / q.step)]!;
  };
  check(at(sq, es.x1, es.y1) < 0.15 && at(cMax, es.x1, es.y1) > 1, `Corners: 0 % reaches the box's corner (${f2(at(sq, es.x1, es.y1))} mm), ${PLATE.cornersMax} % rounds it off (${f2(at(cMax, es.x1, es.y1))} mm out)`);
}

// ---- the bauble: words and a symbol on plates, built ----------------------------------------
{
  // Where the app puts a new one: below the words if it fits, else beside them.
  const spot = symbolSpot(prepare(baubleOf({}), face, supports), outlines.get('tabler:star')!, 12);
  const sym = { id: 'tabler:star', size: spot.size, rotate: 0, around: spot.around, upDown: spot.upDown, repeat: 1 };
  const base = baubleOf({ symbols: [sym] });
  const onPattern = buildBauble(wasm, requestOf({ ...base, backdrop: 'pattern' }, prepare({ ...base, backdrop: 'pattern' }, face, supports, outlines), NONE));
  const s: OrnamentSettings = { ...base, backdrop: 'plate' };
  const { prep, req, masks } = masksOf(s);
  check(prep.diagnostics.length === 0, `words and a star on a plate: no problems (${prep.diagnostics.map((d) => d.message).join('; ')})`);
  check(masks.length === 2, `one plate for the words, one for the symbol (${masks.length})`);
  const r = buildBauble(wasm, req);
  const body = solidOf(r.body);
  const words = solidOf(r.words!);
  const both = body.intersect(words);
  check(body.status() === 'NoError' && words.status() === 'NoError', 'plate: body and words close');
  check(both.volume() < 1e-3, `plate: body and words never overlap (${both.volume().toExponential(1)} mm³)`);
  check(innermost(r.words!) > innermost(onPattern.words!) + 0.5 * r.relief.depth, `plate: the letters key into its smooth wall, not the grooves (innermost r ${f2(innermost(r.words!))} vs ${f2(innermost(onPattern.words!))})`);
  const outline = buildBauble(wasm, requestOf({ ...base, backdrop: 'flat' }, prepare({ ...base, backdrop: 'flat' }, face, supports, outlines), NONE));
  check(r.relief.maskedShare > outline.relief.maskedShare, `plate: more kept smooth than the Outline (${(r.relief.maskedShare * 100).toFixed(1)} % vs ${(outline.relief.maskedShare * 100).toFixed(1)} %)`);
  for (const x of [body, words, both]) x.delete();
  console.log(`bauble on a plate: ${r.ms.toFixed(0)} ms, ${r.body.triVerts.length / 3} tris, ${(r.relief.maskedShare * 100).toFixed(1)} % smooth`);

  // A symbol turned 30°: its plate turns with it, the same size as the plate of the upright one.
  const turnedS = { ...s, symbols: [{ ...sym, rotate: 30 }] };
  const tm = masksOf(turnedS).masks[1]!;
  const um = masks[1]!;
  const ext = (m: ReliefMask) => {
    let n = 0;
    for (const v of m.patch!.d) if (v < 0) n++;
    return n * m.patch!.step ** 2;
  };
  check(Math.abs(ext(tm) - ext(um)) < 0.03 * ext(um), `a turned symbol's plate is the same plate, turned (${f2(ext(tm))} vs ${f2(ext(um))} mm²)`);
  const c = crossings(tm, 'row', (extent(tm).y0 + extent(tm).y1) / 2);
  const c2 = crossings(tm, 'row', extent(tm).y0 + 0.7 * (extent(tm).y1 - extent(tm).y0));
  check(Math.abs(c[c.length - 1]! - c2[c2.length - 1]!) > 0.5, 'a turned symbol\'s plate has slanted sides');
}

// ---- the flat ornament with details --------------------------------------------------------------
{
  const shapesOf = (id: string) => symbolShapes(id);
  const flatOf = async (over: Partial<OrnamentSettings>) => {
    const s: OrnamentSettings = { ...DEFAULT_SETTINGS, kind: 'flat', flatShape: 'gift', flatSize: 70, line1: 'Noel', ...over };
    const prep = prepareFlat(s, face, supports);
    const { symbols } = await flatSymbolsOf(s.flatSymbols, shapesOf);
    return { s, r: buildFlat(wasm, flatRequestOf(s, prep, NONE, symbols)) };
  };
  const pattern = await flatOf({ backdrop: 'pattern' });
  const outline = await flatOf({ backdrop: 'flat' });
  const plate = await flatOf({ backdrop: 'plate' });
  const w = plate.r.design!.words!;
  const ring = flatPlates([{ shapes: placeShapes(w.shapes, w.box.cx, w.box.cy, w.box.rotation), turn: 0 }], { margin: plate.s.plateMargin, corners: plate.s.plateCorners });
  const before = pattern.r.design!.details;
  const after = plate.r.design!.details;
  const reached = areaOf(intersectShapes(wasm, before, ring));
  check(reached > 5, `the gift's ribbon runs under the words' plate on the pattern (${f2(reached)} mm²)`);
  const left = areaOf(intersectShapes(wasm, after, ring));
  check(left < 0.05, `plate: the details give way inside the rounded rectangle (${f2(left)} mm² left)`);
  // Right up to it: just outside the plate, the details are as they were.
  const band = subtractShapes(wasm, offsetShapes(wasm, ring, 1.5), offsetShapes(wasm, ring, 0.6));
  const was = areaOf(intersectShapes(wasm, before, band));
  const now = areaOf(intersectShapes(wasm, after, band));
  check(was > 1 && now > 0.95 * was, `plate: the details run right up to it (${f2(now)} of ${f2(was)} mm² just outside)`);
  // No sliver: opened by half a nozzle line from either side, nothing goes.
  const open = withScope((keep) => keep(keep(toCS(wasm, after, keep).offset(-0.4, 'Round', 2, 32)).offset(0.4, 'Round', 2, 32)).area());
  check(open > 0.995 * areaOf(after), `plate: no sliver under two lines (${f2(areaOf(after) - open)} mm² under 0.8 mm)`);
  check(areaOf(after) < areaOf(outline.r.design!.details) - 1, `plate: it clears more than the Outline (${f2(areaOf(after))} vs ${f2(areaOf(outline.r.design!.details))} mm²)`);
  const parts = plate.r.parts.map((p) => solidOf(p.mesh));
  check(parts.every((x: any) => x.status() === 'NoError'), 'plate: every part a closed solid');
  for (let i = 0; i < parts.length; i++)
    for (let j = i + 1; j < parts.length; j++) {
      const both = parts[i].intersect(parts[j]);
      check(both.volume() < 1e-3, `plate: ${plate.r.parts[i]!.name} and ${plate.r.parts[j]!.name} never overlap`);
      both.delete();
    }
  for (const x of parts) x.delete();
  check(plate.r.diagnostics.filter((d) => d.level === 'error').length === 0, 'plate: no error');

  // A symbol on a plate of its own, turned with it; Corners square to round.
  const star = { id: 'tabler:star', size: 14, rotate: 20, x: 0, y: -16 };
  const withStar = await flatOf({ backdrop: 'plate', flatSymbols: [star] });
  const sd = withStar.r.design!.symbols[0]!;
  const starPlate = flatPlates([{ shapes: placeShapes(sd.shapes, sd.box.cx, sd.box.cy, sd.box.rotation), turn: sd.box.rotation }], { margin: withStar.s.plateMargin, corners: withStar.s.plateCorners });
  check(areaOf(intersectShapes(wasm, withStar.r.design!.details, starPlate)) < 0.05, 'plate: a symbol gets its own, turned with it');
  for (const corners of [PLATE.cornersMin, PLATE.cornersMax]) {
    const f = await flatOf({ backdrop: 'plate', plateCorners: corners });
    const fw = f.r.design!.words!;
    const fr = flatPlates([{ shapes: placeShapes(fw.shapes, fw.box.cx, fw.box.cy, fw.box.rotation), turn: 0 }], { margin: f.s.plateMargin, corners });
    check(areaOf(intersectShapes(wasm, f.r.design!.details, fr)) < 0.05, `plate at ${corners} % corners: cleared`);
  }
  // A shape with no details: the plate changes nothing.
  const round = await flatOf({ flatShape: 'round', backdrop: 'plate' });
  const roundP = await flatOf({ flatShape: 'round', backdrop: 'pattern' });
  check(round.r.parts.length === roundP.r.parts.length && round.r.parts.every((p, i) => p.mesh.volume === roundP.r.parts[i]!.mesh.volume), 'no details: the plate changes nothing');
}

console.log(`word plate: ${checks - failures}/${checks} checks passed`);
if (failures) process.exit(1);

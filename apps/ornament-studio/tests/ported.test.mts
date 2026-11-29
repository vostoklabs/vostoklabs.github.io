// The designs ported from Laser Studio (the names tree, the name ring, the crossword, the
// snowflake tag), through the app's own path with no browser: the settings, `preparePorted` on the
// main thread's side, `buildPorted` as the worker runs it.
//
//   - each design at its defaults (Laser Studio's samples), and with short and long words, other
//     sizes and its other choices: the base one closed solid, z = 0 to the thickness, one island;
//     every raised part closed, standing on the base's top face, inside its footprint, never in
//     the base or another part; nothing under two nozzle lines (no stroke between 0.4 and 0.8 mm
//     left in any part, and the raised parts' opening takes next to nothing); every letter at least
//     its face's printable size, or refused in words; the plate fits, or is refused in words
//   - the defaults build with no problem at all, and say what Laser Studio says
//   - the holders: loop, tab and hole all give one piece
//   - one colour, one part; a manual swap folds the raised colours into one
//   - the settings: defaults, coercion of the new choices
//   - the file: one object, the parts named, standing on z = 0 (and written for check-3mf.mjs)
//   - no heap growth over repeated builds; the build times
//
// Run: pnpm --filter ornament-studio test
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildThreeMF, type ExportPart } from '@vostok/export';
import { bboxOf, insideShapes, poleOf, type Ring } from '@vostok/shapes';
import { ringsOf } from '@vostok/manifold';
import { captureHeaps, heapInUse } from '../../../packages/laser/tests/heap-probe.mjs';
import type { MeshOut } from '../src/geometry/build';
import type { FlatResult } from '../src/geometry/flatTypes';
import { minCapOf } from '../src/prepare';
import { plateDiagnostics } from '../src/prepareFlat';
import { FLAT_PROCESS } from '../src/print';
import { coerceSettings, DEFAULT_SETTINGS, PORTED_SAMPLES, TAG_FLAKE_TILES, TREE_TOPPER_TILES, type OrnamentSettings } from '../src/state';
import type { Face } from '../src/words';
import { buildPorted, portedShapes } from '../src/ported/build';
import { portedDesignOf, portedFontsOf, portedRequestOf, preparePorted, RIM_FONT, type PreparedPorted } from '../src/ported/prepare';
import type { PortedDesign } from '../src/ported/types';
import { layoutNameRing } from '../src/ported/nameRing';
import { crosswordNames, layoutFamilyCrossword } from '../src/ported/familyCrossword';
import { layoutSnowflakeTag } from '../src/ported/snowflakeTag';

const ROOT = join(process.cwd(), '../..');
const FONTS_PKG = join(ROOT, 'packages/fonts');
const opentype = createRequire(join(FONTS_PKG, 'package.json'))('opentype.js');
const { unzipSync, strFromU8 } = createRequire(join(ROOT, 'packages/export/package.json'))('fflate');
const faces = new Map<string, Face>();
function faceOf(id: string): Face {
  let f = faces.get(id);
  if (!f) {
    const b = readFileSync(join(FONTS_PKG, 'src/fonts', `${id}.ttf`));
    f = opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)) as Face;
    faces.set(id, f);
  }
  return f;
}
/** Whether the face has every character (spaces aside). */
const supports = (id: string, text: string) => Array.from(text.replace(/\s/g, '')).every((ch) => (faceOf(id) as any).charToGlyph(ch).index !== 0);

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
/** The smallest Bambu plate (A1 mini), mm. */
const MINI: [number, number] = [180, 180];
const KIND: Record<PortedDesign, Partial<OrnamentSettings>> = {
  'names-tree': { kind: 'tree', treeStyle: 'names' },
  'name-ring': { kind: 'ring' as never },
  crossword: { kind: 'crossword' as never },
  'snowflake-tag': { kind: 'flat', flatShape: 'snowflake-tag' as never },
};
/** The settings a design opens with: the defaults, its kind, and its sample words. */
const settingsOf = (d: PortedDesign, o: Partial<OrnamentSettings> = {}): OrnamentSettings => ({ ...DEFAULT_SETTINGS, ...KIND[d], ...PORTED_SAMPLES[d], ...o });

const solidOf = (m: MeshOut) => new wasm.Manifold(new wasm.Mesh({ numProp: 3, vertProperties: m.vertProperties, triVerts: m.triVerts }));
function withSolids<R>(meshes: MeshOut[], fn: (...s: any[]) => R): R {
  const solids = meshes.map(solidOf);
  try {
    return fn(...solids);
  } finally {
    for (const s of solids) s.delete();
  }
}
/** Solid pieces: the provenance voids are shells of their own inside the base, and do not count. */
const pieces = (m: MeshOut) => withSolids([m], (s) => { const parts = s.decompose(); const n = parts.filter((p: any) => p.volume() > 0.5).length; for (const p of parts) p.delete(); return n; });
const overlap = (a: MeshOut, b: MeshOut) => withSolids([a, b], (x, y) => { const i = x.intersect(y); const v = i.volume(); i.delete(); return v; });
/** Area of `a`'s section at za that lies off `b`'s section at zb grown by `grow`, mm. */
function sectionPast(a: MeshOut, za: number, b: MeshOut, zb: number, grow: number): number {
  return withSolids([a, b], (x, y) => {
    const sa = x.slice(za);
    const sb = y.slice(zb);
    const gb = sb.offset(grow, 'Round', 2, 32);
    const i = sa.subtract(gb);
    const out = i.area();
    for (const c of [sa, sb, gb, i]) c.delete();
    return out;
  });
}
/**
 * The widest stroke the opening by 0.4 mm takes out of the section at z, mm: what is shrunk by a
 * hair under half a line and grown back, less the section, measured by the widest disc each piece
 * of the difference holds. A sharp corner gives way by a sliver well under 0.4; a stroke narrower
 * than two lines, left standing, gives way whole and holds a disc of half its width.
 */
function thinnest(m: MeshOut, z: number): number {
  return withSolids([m], (s) => {
    const cs = s.slice(z);
    const a = cs.offset(-0.39, 'Round');
    const b = a.offset(0.39, 'Round');
    const d = cs.subtract(b);
    const rings = ringsOf(d) as Ring[];
    for (const c of [cs, a, b, d]) c.delete();
    let widest = 0;
    for (const r of rings) {
      // The difference's own outlines only (anticlockwise); a hole in it is a corner of what stays.
      let area = 0;
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) area += (r[j]![0] - r[i]![0]) * (r[j]![1] + r[i]![1]);
      if (area >= 0) continue;
      widest = Math.max(widest, 2 * poleOf(r, 0.01).radius);
    }
    return widest;
  });
}
const baseOf = (r: FlatResult) => r.parts.find((p) => p.role === 'base')!;

interface Built {
  prep: PreparedPorted;
  r: FlatResult;
}
function build(d: PortedDesign, s: OrnamentSettings, seeds = NONE): Built {
  const prep = preparePorted(d, s, faceOf, supports);
  const r = buildPorted(wasm, { ...portedRequestOf(s, prep, seeds), resolution: 'full' });
  return { prep, r };
}

/** Every structural rule on one build. `refusals` are the error codes this case may give. */
function solidChecks(what: string, { prep, r }: Built, s: OrnamentSettings, refusals: string[] = []) {
  const T = s.thickness;
  const R = s.raise;
  const errors = [...prep.diagnostics, ...r.diagnostics].filter((d) => d.level === 'error');
  check(errors.every((e) => refusals.includes(e.code)), `${what}: only the expected refusals (${errors.map((e) => `${e.code}: ${e.message}`).join('; ') || 'none'})`);
  check(r.diagnostics.every((d) => d.code !== 'ported-loose' && d.code !== 'flat-shape'), `${what}: nothing loose, the holder joins (${r.diagnostics.map((d) => d.message).join('; ')})`);
  const base = baseOf(r);
  check(withSolids([base.mesh], (x) => x.status()) === 'NoError' && pieces(base.mesh) === 1, `${what}: the base is one closed solid (${pieces(base.mesh)} pieces)`);
  check(Math.abs(base.mesh.zMin) < 1e-6 && Math.abs(base.mesh.zMax - T) < 1e-4, `${what}: the base stands on z = 0, ${T} mm thick`);
  const tb = thinnest(base.mesh, T / 2);
  check(tb < 0.4, `${what}: no stroke of the base under two lines (widest taken by the opening ${tb.toFixed(2)} mm)`);
  for (const p of r.parts.filter((x) => x.role !== 'base')) {
    check(withSolids([p.mesh], (x) => x.status()) === 'NoError', `${what}: ${p.name} is closed`);
    check(Math.abs(p.mesh.zMin - T) < 1e-4 && Math.abs(p.mesh.zMax - T - R) < 1e-4, `${what}: ${p.name} stands on the base's top face`);
    check(overlap(base.mesh, p.mesh) < 1e-3, `${what}: ${p.name} never overlaps the base`);
    // Within 0.02 mm. With a hole, 0.15: the flat piece's own `keepClearOf` (geometry/flat.ts) reopens
    // every raised part round the hole's border with the kernel's default round joins, four sides
    // at 0.4 mm, which puts each corner back up to 0.12 mm proud of where it was.
    const past = sectionPast(p.mesh, T + R / 2, base.mesh, T - 0.01, s.flatHanger === 'hole' ? 0.15 : 0.02);
    check(past < 1e-3, `${what}: every island of ${p.name} stands on the base (${past.toFixed(4)} mm² past it)`);
    const tp = thinnest(p.mesh, T + R / 2);
    check(tp < 0.4, `${what}: no stroke of ${p.name} under two lines (${tp.toFixed(2)} mm)`);
  }
  for (let i = 0; i < r.parts.length; i++) for (let j = i + 1; j < r.parts.length; j++) check(overlap(r.parts[i]!.mesh, r.parts[j]!.mesh) < 1e-3, `${what}: ${r.parts[i]!.name} and ${r.parts[j]!.name} never overlap`);
  // One colour, one part.
  const colours = r.parts.map((p) => p.colour.toLowerCase());
  check(new Set(colours).size === colours.length, `${what}: one part per colour (${r.parts.map((p) => `${p.name} ${p.colour}`).join(', ')})`);
  // The raised parts' opening took next to nothing: the design survived it.
  const shaped = portedShapes(wasm, { layout: prep.layout });
  for (const x of shaped.raised) {
    const area = x.shapes.reduce((a, isl) => a + isl.reduce((b, ring) => b + ringArea(ring), 0), 0);
    check(area <= 0 || x.lost <= 0.03 * area + 2, `${what}: opening ${x.name} took ${x.lost.toFixed(1)} of ${area.toFixed(0)} mm²`);
  }
  // The plate: fits the smallest, or says so.
  const plate = plateDiagnostics(r, MINI, 'flat');
  check(plate.length === 0 || refusals.includes('plate'), `${what}: fits a 180 mm plate (${r.width.toFixed(0)} × ${r.height.toFixed(0)} mm)`);
  table.push(`${what.padEnd(34)} ${r.ms.toFixed(0).padStart(5)} ms  ${r.width.toFixed(1).padStart(6)} × ${r.height.toFixed(1).padStart(5)} mm  cap ${prep.layout.cap === null ? '  - ' : prep.layout.cap.toFixed(2)}  ${r.parts.map((p) => p.name).join('+')}  ${[...prep.diagnostics, ...r.diagnostics].map((d) => `${d.level.toUpperCase()}: ${d.message}`).concat(prep.notes).join('; ')}`);
}
function ringArea(r: Ring): number {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j]![0] + r[i]![0]) * (r[j]![1] - r[i]![1]);
  return a / 2;
}
const table: string[] = [];

// ---- the settings -----------------------------------------------------------------------------
{
  const d = DEFAULT_SETTINGS;
  check(d.treeStyle === 'names' && d.treeTopper === 'star' && d.treeFont === 'anton', 'settings: the stock tree is the names tree (fixes 1), a star on top, in Anton');
  check(d.ringSize === 90 && d.ringFont === 'pacifico', 'settings: the ring is 90 mm, its name in Pacifico (Laser Studio’s)');
  check(d.tagWidth === 50 && d.tagHeight === 80 && d.tagFlake === 'classic', 'settings: the tag is 50 × 80 with the classic flake (Laser Studio’s)');
  check(d.crosswordShape === 'round' && d.crosswordLayout === 1, 'settings: the crossword is round, its first interlock');
  const c = coerceSettings({ treeStyle: 'spiral', treeTopper: 'moon', crosswordShape: 'hex', tagFlake: 'frost', crosswordLayout: 3.6, tagFont: 'no-such-face', ringBaseColor: 'red', crosswordSize: 130 });
  check(c.treeStyle === 'names' && c.treeTopper === 'star' && c.crosswordShape === 'round' && c.tagFlake === 'classic', 'settings: unknown choices fall back');
  check(c.crosswordLayout === 4 && c.tagFont === d.tagFont && c.ringBaseColor === d.ringBaseColor && c.crosswordSize === 130, 'settings: the layout step is whole, a bad face and colour fall back, a size is kept');
  check(TAG_FLAKE_TILES.length === 6, 'settings: six snowflakes');
  check(portedDesignOf({ kind: 'tree', treeStyle: 'ladder', flatShape: 'round' }) === null && portedDesignOf({ kind: 'tree', treeStyle: 'names', flatShape: 'round' }) === 'names-tree', 'settings: the tree is ported only in its Names style');
  check(portedDesignOf({ kind: 'ring', treeStyle: 'ladder', flatShape: 'round' }) === 'name-ring' && portedDesignOf({ kind: 'crossword', treeStyle: 'ladder', flatShape: 'round' }) === 'crossword', 'settings: the ring and the crossword kinds');
  check(portedDesignOf({ kind: 'flat', treeStyle: 'ladder', flatShape: 'snowflake-tag' }) === 'snowflake-tag' && portedDesignOf({ kind: 'flat', treeStyle: 'ladder', flatShape: 'round' }) === null, 'settings: the tag among the flat shapes');
  check(portedFontsOf('name-ring', d).includes(RIM_FONT) && portedFontsOf('crossword', d).length === 2, 'settings: the faces each design needs');
}

// ---- the defaults: Laser Studio's samples, no problem at all -----------------------------------
const DESIGNS: PortedDesign[] = ['names-tree', 'name-ring', 'crossword', 'snowflake-tag'];
const defaults = new Map<PortedDesign, Built>();
for (const d of DESIGNS) {
  const s = settingsOf(d);
  const b = build(d, s, SEEDS);
  defaults.set(d, b);
  solidChecks(`${d} default`, b, s);
  check([...b.prep.diagnostics, ...b.r.diagnostics].length === 0, `${d} default: nothing to say (${[...b.prep.diagnostics, ...b.r.diagnostics].map((x) => x.message).join('; ')})`);
}
{
  // The names tree: five names, shortest at the top, the star, the year; letters ≥ Anton's least.
  const b = defaults.get('names-tree')!;
  const anton = minCapOf(faceOf('anton'));
  check(b.prep.layout.cap !== null && b.prep.layout.cap >= anton - 1e-6, `names tree: capitals ${b.prep.layout.cap?.toFixed(1)} mm, at least Anton's ${anton.toFixed(1)}`);
  check(['Tree', 'Names', 'Topper'].every((n) => b.r.parts.some((p) => p.name === n)), 'names tree: the tree, the names and the topper (the year in the names’ colour)');
  check(Math.abs(b.r.width - 90) < 0.5, `names tree: as wide as asked (${b.r.width.toFixed(1)} mm)`);
  const rows = b.prep.layout.raised[0]!.material.length;
  check(rows === 5 && b.prep.layout.raised.some((x) => x.role === 'year'), `names tree: five rows of names, and the year (${rows})`);
  check(b.prep.layout.hole !== null && b.prep.layout.hole.dia === 3, 'names tree: Laser Studio’s 3 mm hole in the star, for a holder that punches one');
  // The Hole hangs it from there: the topper's middle, not as high in its top point as a hole
  // walking in from the top edge first fits (the star's top point), and the tag likewise.
  for (const [d, o] of [
    ...TREE_TOPPER_TILES.map((t) => ['names-tree', { treeTopper: t.value, flatHanger: 'hole', holeSize: 3 }] as const),
    ['snowflake-tag', { flatHanger: 'hole', holeSize: 4.5 }] as const,
  ] as [PortedDesign, Partial<OrnamentSettings>][]) {
    const s = settingsOf(d, o);
    const { prep, r } = build(d, s);
    const base = bboxOf(portedShapes(wasm, prep).base);
    const want = [prep.layout.hole!.at[0] - (base.minX + base.maxX) / 2, prep.layout.hole!.at[1] - (base.minY + base.maxY) / 2];
    const at = r.design!.eye!.at;
    const moved = build(d, { ...s, holderDx: 6, holderDy: -8 }).r.design!;
    check(Math.hypot(at[0] - want[0], at[1] - want[1]) < 1e-6 && r.design!.footprint.length === 1, `${d} ${o.treeTopper ?? ''}: the Hole at the design's own (${at.map((v) => v.toFixed(2)).join(', ')})`);
    check(moved.holder!.rest[0] === at[0] && moved.holder!.rest[1] === at[1] && Math.hypot(moved.eye!.at[0] - at[0], moved.eye!.at[1] - at[1]) > 1, `${d} ${o.treeTopper ?? ''}: moved, the customer's place wins (${moved.eye!.at.map((v) => v.toFixed(1)).join(', ')})`);
  }
}
{
  const b = defaults.get('name-ring')!;
  const out = layoutNameRing({ diameter: 90, centre: 'Grandad', names: ['Mama', 'Dad', 'Ella', 'Jay'], centreFace: faceOf('pacifico'), centreMinCap: minCapOf(faceOf('pacifico')), rimFace: faceOf(RIM_FONT), rimMinCap: minCapOf(faceOf(RIM_FONT)), colours: { frame: '#ffffff', name: '#ffffff' } });
  check(out.rimCap >= minCapOf(faceOf(RIM_FONT)) - 1e-6 && out.centreCap >= minCapOf(faceOf('pacifico')) - 1e-6, `name ring: rim capitals ${out.rimCap.toFixed(2)}, centre ${out.centreCap.toFixed(1)} mm, both printable`);
  // Round figures reading inward at the foot (a 2, a 3) stand past the capitals' overshoot
  // allowance: four short names once refused the whole rim at the default size.
  const figures = layoutNameRing({ diameter: 90, centre: 'Surname', names: ['name1', 'Name2', 'Name3', 'Name4'], centreFace: faceOf('pacifico'), centreMinCap: minCapOf(faceOf('pacifico')), rimFace: faceOf(RIM_FONT), rimMinCap: minCapOf(faceOf(RIM_FONT)), colours: { frame: '#ffffff', name: '#ffffff' } });
  check(!figures.refused.length && figures.rimCap >= minCapOf(faceOf(RIM_FONT)) - 1e-6, `name ring: four short names with figures go round the rim (capitals ${figures.rimCap.toFixed(2)} mm, refused: ${figures.refused.join(', ') || 'none'})`);
  // Symbols on the ring, as on the flat ornament: placed where the 2D view says, raised in the
  // name's colour on the base, giving way to the frame and the name, never off the base.
  const star = { id: 'star', shapes: [[[[0, 0.5], [-0.15, 0.15], [-0.5, 0.1], [-0.2, -0.15], [-0.3, -0.5], [0, -0.28], [0.3, -0.5], [0.2, -0.15], [0.5, 0.1], [0.15, 0.15]]]] as Ring[][], size: 12, rotate: 0 };
  const s = settingsOf('name-ring', { flatPrint: 'ams', ringNameColor: '#c9a227' });
  const prep = preparePorted('name-ring', s, faceOf, supports);
  const clear = buildPorted(wasm, { ...portedRequestOf(s, prep, NONE, [{ ...star, x: 0, y: -22 }]), resolution: 'full' });
  const gold = clear.parts.find((p) => p.colour === '#c9a227');
  const plain = buildPorted(wasm, { ...portedRequestOf(s, prep, NONE, []), resolution: 'full' });
  const plainGold = plain.parts.find((p) => p.colour === '#c9a227')!;
  check(!!gold && gold.mesh.volume > plainGold.mesh.volume + 5 && !clear.diagnostics.length && clear.design!.symbols.length === 1, `name ring: a symbol clear of the name is raised in its colour (${plainGold.mesh.volume.toFixed(0)} → ${gold?.mesh.volume.toFixed(0)} mm³, ${clear.diagnostics.map((d) => d.code).join(', ') || 'no warnings'})`);
  check(withSolids([gold!.mesh, baseOf(clear).mesh], (g, bs) => { const i = g.intersect(bs); const v = i.volume(); i.delete(); return v; }) < 1e-3 && sectionPast(gold!.mesh, s.thickness + s.raise / 2, baseOf(clear).mesh, s.thickness / 2, 0.01) < 1e-3, 'name ring: the symbol stands on the base, never off it');
  const onFrame = buildPorted(wasm, { ...portedRequestOf(s, prep, NONE, [{ ...star, x: 0, y: 40 }]), resolution: 'full' });
  check(onFrame.diagnostics.some((d) => d.code === 'flat-symbol-words' && d.message.includes('the names')), `name ring: a symbol on the rim gives way to the names and says so (${onFrame.diagnostics.map((d) => d.message).join('; ')})`);
  const room = clear.design!.room!;
  check(!!room.length && !insideShapes(room, [0, 42]) && !insideShapes(room, [0, 0]) && insideShapes(room, [0, -22]), 'name ring: the room for a new symbol is inside the frame, off the name');
  check(Math.abs(b.r.width - 90) < 0.5, `name ring: 90 mm across (${b.r.width.toFixed(1)})`);
  check(b.r.parts.length === 2 && b.r.parts.some((p) => p.name === 'Backer'), 'name ring: the backer, and the frame and name in one light colour');
}
{
  const b = defaults.get('crossword')!;
  const out = layoutFamilyCrossword({ shape: 'round', size: 110, names: crosswordNames(['Sarah', 'Jordan', 'David', 'Chris']).names, familyName: 'The Millers', year: '2026', layout: 1, tileFace: faceOf('paytone-one'), tileMinCap: minCapOf(faceOf('paytone-one')), bandFace: faceOf('yellowtail'), bandMinCap: minCapOf(faceOf('yellowtail')), colours: { frame: '#ffffff', tiles: '#ffffff' } });
  check(out.strays.length === 0 && out.refused.length === 0, 'crossword: all four names interlock, nothing refused');
  check(out.letterCap >= minCapOf(faceOf('paytone-one')) - 1e-6 && out.letterCap >= 0.6 * out.tile && out.letterCap <= out.tile - 1.6, `crossword: tile ${out.tile.toFixed(1)} mm, letter ${out.letterCap.toFixed(2)} mm (printable, at least 60 % of the tile, 0.8 mm of tile round it)`);
  check(out.bandCap >= minCapOf(faceOf('yellowtail')) - 1e-6, `crossword: the family name's capitals ${out.bandCap.toFixed(1)} mm, printable`);
  const tiles = out.layout.raised[1]!.material[0]!.shapes.length;
  check(tiles === 'SARAHJORDANDAVIDCHRIS'.length - 3, `crossword: one tile per cell (${tiles}, three crossings)`);
  // At Laser Studio's 100 mm the same names make tiles too small for a printable letter: refused.
  const small = layoutFamilyCrossword({ shape: 'round', size: 90, names: crosswordNames(['Sarah', 'Jordan', 'David', 'Chris']).names, familyName: 'The Millers', year: '2026', layout: 1, tileFace: faceOf('paytone-one'), tileMinCap: minCapOf(faceOf('paytone-one')), bandFace: faceOf('yellowtail'), bandMinCap: minCapOf(faceOf('yellowtail')), colours: { frame: '#ffffff', tiles: '#ffffff' } });
  check(small.refused.includes('tiles') && small.tile < 8, `crossword: at 90 mm the tiles (${small.tile.toFixed(1)} mm) are refused, not printed too small`);
}
{
  const b = defaults.get('snowflake-tag')!;
  const out = layoutSnowflakeTag({ width: 50, height: 80, flake: 'classic', name: 'Noelle', face: faceOf('yellowtail'), minCap: minCapOf(faceOf('yellowtail')), colours: { name: '#c8102e' } });
  check(!out.refused && !out.shrunk && out.cap >= minCapOf(faceOf('yellowtail')), `snowflake tag: "Noelle" at ${out.cap.toFixed(1)} mm capitals, Laser Studio's size`);
  check(Math.abs(b.r.width - 50) < 0.5, `snowflake tag: 50 mm wide (${b.r.width.toFixed(1)})`);
  check(b.prep.layout.hole !== null && b.prep.layout.hole.dia === 4.5, 'snowflake tag: Laser Studio’s 4.5 mm ribbon hole, for a holder that punches one');
  // In Laser Studio's Sacramento the name would need 19 mm capitals: refused in words.
  const thin = build('snowflake-tag', settingsOf('snowflake-tag', { tagFont: 'sacramento' }));
  check(thin.prep.diagnostics.some((x) => x.code === 'tag-name'), 'snowflake tag: a hairline script is refused in words, not printed thin');
}

// ---- short and long words, other sizes and choices ---------------------------------------------
const LONG_NAMES = ['Bartholomew', 'Maximilian', 'Christopher', 'Elizabeth', 'Alexandra', 'Penelope', 'Sebastian', 'Josephine', 'Gwendolyn', 'Frederick', 'Ann', 'Łukasz'].join('\n');
const cases: [PortedDesign, string, Partial<OrnamentSettings>, string[]][] = [
  ['names-tree', 'two short names', { names: 'Jo\nAl', year: '' }, []],
  ['names-tree', 'twelve long names', { names: LONG_NAMES, year: '2026' }, ['plate']],
  ['names-tree', 'snowflake topper, 60 wide', { treeTopper: 'snowflake', treeWidth: 60 }, ['plate']],
  ['names-tree', 'angel topper, 160 wide', { treeTopper: 'angel', treeWidth: 160 }, ['plate']],
  ['names-tree', 'umlauts', { names: 'Zoë\nJürgen\nÅsa\nRené' }, []],
  ['name-ring', 'short', { line1: 'Mum', names: 'Al' }, []],
  ['name-ring', 'long', { line1: 'Grandmother', names: 'Christopher\nAlexandra\nSebastian\nJosephine\nPenelope\nFrederick' }, ['ring-names', 'ring-centre']],
  ['name-ring', '60 mm', { ringSize: 60 }, ['ring-names', 'ring-centre']],
  ['name-ring', '140 mm, no rim names', { ringSize: 140, names: '' }, []],
  ['name-ring', 'four short names with figures', { line1: 'Surname', names: 'name1\nName2\nName3\nName4' }, []],
  ['crossword', 'two names', { names: 'Ann\nNat' }, []],
  ['crossword', 'eight names', { names: 'Sarah\nJordan\nDavid\nChris\nEmma\nOliver\nMia\nNoah' }, ['crossword-tiles']],
  ['crossword', 'square, step 2', { crosswordShape: 'square', crosswordLayout: 2 }, []],
  ['crossword', '140 mm, a long family name', { crosswordSize: 140, line1: 'The Featherstonehaughs' }, ['crossword-band']],
  ['crossword', 'no band', { line1: '', year: '' }, []],
  ['crossword', 'a stray name', { names: 'Sarah\nJordan\nBob' }, []],
  ['snowflake-tag', 'short', { line1: 'Al' }, []],
  ['snowflake-tag', 'long', { line1: 'Maximilian' }, ['tag-name']],
  ['snowflake-tag', '40 × 60', { tagWidth: 40, tagHeight: 60 }, []],
  ['snowflake-tag', '60 × 100', { tagWidth: 60, tagHeight: 100 }, []],
  ...TAG_FLAKE_TILES.map((t): [PortedDesign, string, Partial<OrnamentSettings>, string[]] => ['snowflake-tag', `flake ${t.value}`, { tagFlake: t.value }, []]),
];
for (const [d, what, o, refusals] of cases) {
  const s = settingsOf(d, o);
  solidChecks(`${d} ${what}`, build(d, s), s, refusals);
}

// ---- the holders ------------------------------------------------------------------------------
for (const d of DESIGNS)
  for (const hanger of ['tab', 'hole'] as const) {
    const s = settingsOf(d, { flatHanger: hanger, holeSize: d === 'names-tree' ? 3 : d === 'snowflake-tag' ? 4.5 : 4 });
    solidChecks(`${d} ${hanger}`, build(d, s), s);
  }

// ---- colours ----------------------------------------------------------------------------------
{
  const ams = build('crossword', settingsOf('crossword', { crosswordTilesColor: '#c9a227' }));
  check(ams.r.parts.length === 3 && ams.r.parts.some((p) => p.name === 'Tiles' && p.colour === '#c9a227'), 'colours: gold tiles are their own part');
  const swap = build('crossword', settingsOf('crossword', { crosswordTilesColor: '#c9a227', flatPrint: 'swap' }));
  check(swap.r.parts.length === 2, 'colours: a manual swap folds the tiles into the frame’s colour');
  const tree = build('names-tree', settingsOf('names-tree', { flatPrint: 'swap' }));
  check(tree.r.parts.length === 2, 'colours: the names tree swapped is the tree and one colour on it');
  const tag = build('snowflake-tag', settingsOf('snowflake-tag', { tagNameColor: DEFAULT_SETTINGS.tagBaseColor }));
  check(tag.r.parts.length === 1, 'colours: a name in the tag’s colour is the tag’s own');
}

// ---- the file ---------------------------------------------------------------------------------
{
  const rgb = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
  const dir = join(process.cwd(), 'node_modules/.cache/ported');
  mkdirSync(dir, { recursive: true });
  for (const d of DESIGNS) {
    const { r } = defaults.get(d)!;
    const parts: ExportPart[] = r.parts.map((p) => ({ name: p.name, positions: p.mesh.vertProperties, indices: p.mesh.triVerts, color: rgb(p.colour), group: 'Ornament', plate: 1 }));
    const bytes = buildThreeMF(parts, { title: 'Ornament Studio', generator: 'ornament-studio', application: 'Vostok Labs Ornament Studio', plateSize: [256, 256], process: FLAT_PROCESS, plateNames: ['Ornament'] });
    writeFileSync(join(dir, `${d}.3mf`), bytes);
    const zip = unzipSync(bytes);
    const cfg = strFromU8(zip['Metadata/model_settings.config']!);
    check((cfg.match(/<object id=/g) ?? []).length === 1 && (cfg.match(/<part id=/g) ?? []).length === r.parts.length, `file ${d}: one object, ${r.parts.length} parts`);
    check(r.parts.every((p) => cfg.includes(`value="${p.name}"`)), `file ${d}: the parts are named`);
    const zs = [...strFromU8(zip['3D/3dmodel.model']!).matchAll(/ z="([-\d.e]+)"/g)].map((m) => Number(m[1]));
    check(zs.length > 0 && Math.abs(Math.min(...zs)) < 1e-3, `file ${d}: stands on z = 0`);
  }
}

// ---- heap -------------------------------------------------------------------------------------
{
  const heap = () => heapInUse(heapOf);
  const once = (i: number) => {
    const d = DESIGNS[i % 4]!;
    const s = settingsOf(d, { flatHanger: (['loop', 'tab', 'hole'] as const)[i % 3]! });
    const prep = preparePorted(d, s, faceOf, supports);
    buildPorted(wasm, { ...portedRequestOf(s, prep, SEEDS), resolution: i % 2 ? 'full' : 'coarse' });
  };
  for (let i = 0; i < 4; i++) once(i);
  const before = heap();
  for (let i = 0; i < 16; i++) once(i);
  check(heap() - before < 4096, `heap: no growth over 16 builds (${heap() - before} bytes)`);
}

// ---- timings ----------------------------------------------------------------------------------
for (const d of DESIGNS) {
  const s = settingsOf(d);
  const t0 = performance.now();
  const prep = preparePorted(d, s, faceOf, supports);
  const t1 = performance.now();
  const r = buildPorted(wasm, { ...portedRequestOf(s, prep, SEEDS), resolution: 'full' });
  console.log(`timing ${d.padEnd(14)} layout ${(t1 - t0).toFixed(0).padStart(4)} ms (main thread), build ${r.ms.toFixed(0).padStart(4)} ms (worker)`);
}
if (process.env.VERBOSE) console.log(table.join('\n'));

console.log(`\nornament-studio ported: ${checks - failures}/${checks} checks passed`);
if (failures) process.exit(1);

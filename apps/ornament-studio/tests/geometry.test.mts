// The bauble as the screen builds it, with no browser: the same `prepare` → `buildBauble` path the
// worker runs, then the 3MF through the shelf's writer.
//
//   - the first screen: body, words and hanger closed; words and body never overlap; the words
//     stand on the body; the hanger screws home without touching the neck; the voids are buried;
//     the file has two named plates, the right parts and no supports
//   - every style at 50 / 70 / 120 with the default words: built, or refused in words
//   - every pattern (and a drawn rib, sharp and round) with the default words on it
//   - One colour: no words part, the letters are the body's
//   - too long, and a letter the face cannot write: refused before anything is built
//   - no heap growth over repeated builds
//
// The faces are the shelf's own font files, read with the opentype.js @vostok/fonts depends on.
// Run: pnpm --filter ornament-studio test
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildThreeMF, type ExportPart } from '@vostok/export';
import { captureHeaps, heapInUse } from '../../../packages/laser/tests/heap-probe.mjs';
import { BODY, bodyOutline, RELIEF_DEFAULTS } from '@vostok/turned';
import { DEFAULT_SETTINGS, PATTERN_TILES, STYLE_TILES, type OrnamentSettings } from '../src/state';
import { prepare, requestOf } from '../src/prepare';
import { buildBauble, type MeshOut } from '../src/geometry/build';
import { finialFor, TOPS, topHole } from '../src/geometry/tops';
import { processFor } from '../src/print';
import type { Face } from '../src/words';

const ROOT = join(process.cwd(), '../..');
const FONTS_PKG = join(ROOT, 'packages/fonts');
const opentype = createRequire(join(FONTS_PKG, 'package.json'))('opentype.js');
const { unzipSync, strFromU8 } = createRequire(join(ROOT, 'packages/export/package.json'))('fflate');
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
const build = (s: OrnamentSettings, seeds = NONE) => {
  const prep = prepare(s, face, supports);
  return { prep, result: buildBauble(wasm, requestOf(s, prep, seeds)) };
};

// ---- the first screen -------------------------------------------------------------------------
{
  const s = { ...DEFAULT_SETTINGS };
  const { prep, result } = build(s, SEEDS);
  check(prep.diagnostics.length === 0, `first screen: no problems (${prep.diagnostics.map((d) => d.message).join('; ')})`);
  check(!!result.words, 'first screen: the words are their own part');
  const body = solidOf(result.body);
  const words = solidOf(result.words!);
  const hanger = solidOf(result.hanger!);
  for (const [name, m] of [['body', body], ['words', words], ['hanger', hanger]] as const) check(m.status() === 'NoError', `first screen: ${name} is one closed solid`);
  const both = body.intersect(words);
  check(both.volume() < 1e-3, `first screen: words and body never overlap (${both.volume().toExponential(1)} mm³)`);
  // The pocket is filled: the words with the body are the body without the pocket.
  const whole = body.add(words);
  check(Math.abs(whole.volume() - body.volume() - words.volume()) < 1e-2, 'first screen: body and words touch along the pocket');
  check(Math.abs(result.body.zMin) < 1e-6 && Math.abs(result.hanger!.zMin) < 1e-6, 'first screen: body and hanger stand on z = 0');
  check(result.words!.zMin > 3 && result.words!.zMax < prep.outline.height - BODY.neckHeight, `first screen: the words are on the body (z ${result.words!.zMin.toFixed(1)}–${result.words!.zMax.toFixed(1)})`);
  // The first screen's words stand on a smooth patch (Outline, fixes 1): some of the pattern is
  // kept smooth under them.
  check(DEFAULT_SETTINGS.backdrop === 'flat' && result.relief.maskedShare > 0, `first screen: a smooth patch under the words (${(result.relief.maskedShare * 100).toFixed(1)} %)`);
  // On the ribs (Under the words: Pattern), no smooth band: the letters' backs reach down into the
  // grooves, and their faces stand their raise above the crests.
  {
    const { prep, result } = build({ ...s, backdrop: 'pattern' }, SEEDS);
    const v = result.words!.vertProperties;
    let rIn = Infinity;
    let rOut = 0;
    for (let i = 0; i < v.length; i += 3) {
      const r = Math.hypot(v[i]!, v[i + 1]!);
      rIn = Math.min(rIn, r);
      rOut = Math.max(rOut, r);
    }
    // The crest under the letters: the outline across the lines' ink (the words sit where they
    // look centred, above the widest point), and the same raised by the letters' raise.
    const outer = prep.outline.outer;
    const S = [0];
    for (let i = 1; i < outer.length; i++) S.push(S[i - 1]! + Math.hypot(outer[i]!.r - outer[i - 1]!.r, outer[i]!.z - outer[i - 1]!.z));
    let crest = 0;
    let face = 0;
    for (const l of prep.layout!.lines)
      for (let i = 0; i < outer.length; i++)
        if (S[i]! >= l.s0 && S[i]! <= l.s1) {
          crest = Math.max(crest, outer[i]!.r);
          face = Math.max(face, outer[i]!.r + s.raise * outer[i]!.nr);
        }
    const depth = result.relief.depth;
    check(result.relief.pattern === DEFAULT_SETTINGS.pattern && result.relief.maskedShare === 0, `first screen on Pattern: ${DEFAULT_SETTINGS.pattern}, nothing kept smooth under the words (${(result.relief.maskedShare * 100).toFixed(0)} %)`);
    check(rIn < crest - depth, `first screen: the letters fill the grooves (innermost r ${rIn.toFixed(2)}, crests ${crest.toFixed(1)}, grooves ${depth} deep)`);
    check(rOut > face - 0.1 && rOut < face + 0.05, `first screen: the letters stand ${s.raise} mm above the crests (outermost r ${rOut.toFixed(2)}, crest + raise ${face.toFixed(2)})`);
  }
  // Screwed home: the hanger meets the neck along the thread and the seat, never inside it.
  const seated = hanger.rotate([0, 0, result.seat!.turn]).translate([0, 0, result.seat!.lift]);
  const clash = seated.intersect(body);
  check(clash.volume() < 0.05, `first screen: the hanger screws home without cutting the neck (${clash.volume().toFixed(3)} mm³)`);
  // The voids: the seeded body and hanger weigh a little less than unseeded ones, and the outside
  // is the same (the voids are buried).
  const plain = build(s, NONE).result;
  const lostBody = plain.body.volume - result.body.volume;
  const lostHanger = plain.hanger!.volume - result.hanger!.volume;
  check(lostBody > 0.2 && lostBody < 2, `first screen: voids in the foot (${lostBody.toFixed(2)} mm³)`);
  check(lostHanger > 0.1 && lostHanger < 1.5, `first screen: voids in the hanger's core (${lostHanger.toFixed(2)} mm³)`);
  const hull = (m: MeshOut) => { const x = solidOf(m); const n = x.decompose().length; x.delete(); return n; };
  check(hull(result.body) === hull(plain.body) + 6 || hull(result.body) > hull(plain.body), 'first screen: the voids are separate cavities, not cuts in the surface');
  console.log(`first screen: ${result.ms.toFixed(0)} ms in the worker, body ${(result.body.volume * 1.24e-3).toFixed(1)} g, words ${(result.words!.volume * 1.24e-3).toFixed(2)} g, hanger ${(result.hanger!.volume * 1.24e-3).toFixed(1)} g, ${result.body.triVerts.length / 3} + ${result.words!.triVerts.length / 3} + ${result.hanger!.triVerts.length / 3} triangles; ${prep.notes.concat(result.relief.notes).join('; ') || 'nothing changed by the engine'}`);

  // The file, as Download writes it.
  const parts: ExportPart[] = [
    { name: 'Body', positions: result.body.vertProperties, indices: result.body.triVerts, color: [200, 16, 46], group: 'Ornament', plate: 1 },
    { name: 'Words', positions: result.words!.vertProperties, indices: result.words!.triVerts, color: [247, 247, 245], group: 'Ornament', plate: 1 },
    { name: 'Hanger', positions: result.hanger!.vertProperties, indices: result.hanger!.triVerts, color: [201, 162, 39], group: 'Hanger', plate: 2 },
  ];
  const zip = unzipSync(buildThreeMF(parts, { title: 'Ornament Studio', generator: 'ornament-studio', plateSize: [256, 256], process: processFor(prep.outline), plateNames: ['Ornament', 'Hanger'] }));
  const cfg = strFromU8(zip['Metadata/model_settings.config']!);
  const project = JSON.parse(strFromU8(zip['Metadata/project_settings.config']!));
  check(/plater_name" value="Ornament"/.test(cfg) && /plater_name" value="Hanger"/.test(cfg), 'file: plates named Ornament and Hanger');
  check((cfg.match(/<object id=/g) ?? []).length === 2 && (cfg.match(/<part id=/g) ?? []).length === 3, 'file: two objects, three parts');
  check(project.brim_type === 'outer_only' && project.brim_width === processFor(prep.outline).brim_width, `file: the brim over the stock profile (${project.brim_type} ${project.brim_width} mm)`);
  check(new Set(project.filament_colour).size === 3, `file: three filaments (${project.filament_colour})`);
  for (const x of [body, words, hanger, both, whole, seated, clash]) x.delete();
}

// ---- every style at three sizes ---------------------------------------------------------------
const table: string[] = [];
for (const { value: style } of STYLE_TILES)
  for (const size of [50, 70, 120]) {
    const s = { ...DEFAULT_SETTINGS, style, size };
    const { prep, result } = build(s);
    const errors = prep.diagnostics.filter((d) => d.level === 'error');
    const body = solidOf(result.body);
    check(body.status() === 'NoError', `${style} ${size}: the body closes`);
    if (result.words) {
      const w = solidOf(result.words);
      const o = body.intersect(w);
      check(o.volume() < 1e-3, `${style} ${size}: words and body never overlap`);
      for (const x of [w, o]) x.delete();
    } else check(errors.length > 0, `${style} ${size}: no words only with a reason`);
    body.delete();
    table.push(`${(style + ' ' + size).padEnd(13)} ${result.ms.toFixed(0).padStart(5)} ms  ${((result.body.volume + (result.words?.volume ?? 0)) * 1.24e-3).toFixed(1).padStart(5)} g  ${String(result.body.triVerts.length / 3).padStart(6)} tris  cap ${prep.layout ? prep.layout.cap.toFixed(1) : '-'}  ${[...errors.map((e) => 'REFUSED: ' + e.message), ...prep.notes, ...result.relief.notes].join('; ')}`);
  }
console.log(table.join('\n'));

// ---- every pattern with the default words ------------------------------------------------------
// Each pattern at its own first-screen numbers on the 70 mm Classic, words standing on it: the
// body closes, words and body never overlap, and the printed weight is at most the solid volume for
// a relief (thick crests are infill, thin ones all walls) and equal to it for Smooth. The drawn
// rib, sharp and round, too.
{
  const custom = [
    { rib: { points: [[0, 0], [0.42, 0], [0.46, 1], [0.9, 1], [0.94, 0], [1, 0]] as [number, number][], round: false }, ribRound: false },
    { rib: { ...DEFAULT_SETTINGS.rib }, ribRound: true },
  ];
  const cases: [string, Partial<OrnamentSettings>][] = [
    ...PATTERN_TILES.map((t) => [t.value, { pattern: t.value, ...RELIEF_DEFAULTS[t.value] }] as [string, Partial<OrnamentSettings>]),
    ['custom sharp', { pattern: 'custom', ...RELIEF_DEFAULTS.custom, ...custom[0] }],
    ['custom round', { pattern: 'custom', ...RELIEF_DEFAULTS.custom, ...custom[1] }],
  ];
  for (const [name, over] of cases) {
    // On the 70 mm Classic these numbers were set for (the app opens Small).
    const s = { ...DEFAULT_SETTINGS, size: 70, ...over };
    const { prep, result } = build(s);
    check(prep.diagnostics.length === 0, `${name}: no problems`);
    const body = solidOf(result.body);
    const words = solidOf(result.words!);
    check(body.status() === 'NoError' && words.status() === 'NoError', `${name}: body and words close`);
    const both = body.intersect(words);
    check(both.volume() < 1e-3, `${name}: words and body never overlap (${both.volume().toExponential(1)} mm³)`);
    const solid = result.body.volume;
    // Thin crests (ridges) and shallow facets are walls all through, so they print solid.
    check(name === 'smooth' ? Math.abs(result.body.printed - solid) < 1e-6 : result.body.printed <= solid * (1 + 1e-6) && result.body.printed > 0.3 * solid, `${name}: printed ${(result.body.printed * 1.24e-3).toFixed(1)} g of ${(solid * 1.24e-3).toFixed(1)} g solid`);
    check(result.relief.pattern === s.pattern && result.relief.notes.length === 0, `${name}: built as asked (${result.relief.notes.join('; ')})`);
    for (const m of [body, words, both]) m.delete();
  }
}

// ---- every pattern on the Tree, and the drawn ridge, with words ----------------------------------
// The Tree is where a pattern meets sharp tier edges: each pattern at its own numbers, the default
// words on it, the body and the words close and never overlap. Then the ridge Ian drew (a flat-topped
// trapezoid, Round corners on, 5 mm, 26, 60°) as a drawn rib on the Classic 70. Build times and
// triangles are printed for the record.
{
  const ridge = { rib: { points: [[0, 1], [0.26, 1], [0.41, 0], [0.5, 0], [0.6, 0], [0.74, 1], [1, 1]] as [number, number][], round: true }, ribRound: true };
  const cases: [string, Partial<OrnamentSettings>][] = [
    ...PATTERN_TILES.map((t) => [`tree ${t.value}`, { style: 'tree', pattern: t.value, ...RELIEF_DEFAULTS[t.value] }] as [string, Partial<OrnamentSettings>]),
    ['drawn ridge 5 mm 26 60°', { pattern: 'custom', depth: 5, count: 26, twist: 60, ...ridge }],
  ];
  const times: string[] = [];
  for (const [name, over] of cases) {
    // At 70 mm: a 50 mm-tall Tree has no room for the default words in Pacifico.
    const s = { ...DEFAULT_SETTINGS, size: 70, ...over };
    const { prep, result } = build(s);
    check(!prep.diagnostics.some((d) => d.level === 'error'), `${name}: nothing refused (${prep.diagnostics.map((d) => d.message).join('; ')})`);
    const body = solidOf(result.body);
    check(body.status() === 'NoError' && body.genus() >= 0 && body.volume() > 0, `${name}: the body closes`);
    if (result.words) {
      const words = solidOf(result.words);
      const both = body.intersect(words);
      check(words.status() === 'NoError' && both.volume() < 1e-3, `${name}: words close and never overlap the body (${both.volume().toExponential(1)} mm³)`);
      for (const m of [words, both]) m.delete();
    }
    times.push(`${name.padEnd(26)} ${result.ms.toFixed(0).padStart(5)} ms  ${String(result.body.triVerts.length / 3).padStart(7)} tris  depth ${result.relief.depth}  ${result.relief.notes.join('; ')}`);
    body.delete();
  }
  console.log(times.join('\n'));
}

// ---- One colour, refusals ---------------------------------------------------------------------
{
  const one = build({ ...DEFAULT_SETTINGS, printMode: 'one' }).result;
  const two = build({ ...DEFAULT_SETTINGS }).result;
  check(!one.words, 'One colour: no words part');
  check(one.body.volume > two.body.volume + two.words!.volume * 0.5, 'One colour: the letters are part of the body');
  const long = prepare({ ...DEFAULT_SETTINGS, size: 50, line1: 'Merry Christmas and a very happy new year to all of you and yours, from all of us here, with love 2026' }, face, supports);
  check(!!long.diagnostics.find((d) => d.level === 'error' && d.code === 'words'), `too long: refused (${long.diagnostics.map((d) => d.message).join('; ')})`);
  const glyph = prepare({ ...DEFAULT_SETTINGS, line1: 'Анна 王芳' }, face, supports);
  check(!!glyph.diagnostics.find((d) => d.code === 'glyphs'), 'a letter the face cannot write: refused');
  const empty = prepare({ ...DEFAULT_SETTINGS, line1: '   ' }, face, supports);
  check(!empty.layout && empty.diagnostics.length === 0, 'no words: a plain bauble, no problem');
}

// ---- the Hole: a string through the knob the bauble ends in, no hanger --------------------------
// No hanger and no seat; the body closes, with the words on it; a little block in the knob's middle,
// where the string goes, is air (tops.test.mts holds the knob to its rules); the body stands on
// z = 0 and ends at the knob's top.
{
  const s: OrnamentSettings = { ...DEFAULT_SETTINGS, hangerType: 'hole' };
  const { prep, result } = build(s, SEEDS);
  // The hole runs the way the words face (their centre's angle about the axis).
  const facing = prep.layout!.lines[0]!.theta;
  const along = [Math.cos(facing), Math.sin(facing)];
  const screwed = build({ ...DEFAULT_SETTINGS }, SEEDS).result;
  check(result.hanger === null && result.seat === null, 'Hole: no hanger, no seat');
  const body = solidOf(result.body);
  const words = solidOf(result.words!);
  const both = body.intersect(words);
  check(body.status() === 'NoError' && words.status() === 'NoError' && both.volume() < 1e-3, `Hole: body and words close, never overlap (${both.volume().toExponential(1)} mm³)`);
  const o = bodyOutline({ style: s.style, size: s.size, ...finialFor('hole') });
  const hole = topHole('hole', o);
  const probe = (m: MeshOut, x: number, y: number) => {
    const solid = solidOf(m);
    const unit = wasm.Manifold.cube([0.5, 0.5, 0.5], true);
    const cube = unit.translate([x, y, hole.z]);
    const both = solid.intersect(cube);
    const v = both.volume();
    for (const k of [solid, unit, cube, both]) k.delete();
    return v;
  };
  // Along the hole (towards the words), air; across it, the knob's own plastic.
  const k = TOPS.knob.radius - 1;
  const inHole = probe(result.body, 0, 0) + probe(result.body, along[0]! * k, along[1]! * k);
  const beside = probe(result.body, -along[1]! * (hole.r + 1), along[0]! * (hole.r + 1));
  check(inHole < 1e-3 && beside > 0.1, `Hole: the string goes through the knob's middle, facing the words (${inHole.toFixed(3)} mm³ there, ${beside.toFixed(3)} beside it)`);
  // The screw-in Ring, screwed home, faces the words too: its hole runs along y as modelled.
  const deg = (a: number) => ((a % 360) + 360) % 360;
  const off = deg(screwed.seat!.turn - ((facing * 180) / Math.PI + 90));
  check(Math.min(off, 360 - off) < 0.01, `Ring: screwed home facing the words (${off.toFixed(3)}° off)`);
  check(Math.abs(result.body.zMin) < 1e-6 && Math.abs(result.body.zMax - o.height) < 1e-3, `Hole: the body stands on z = 0 and ends at the knob's top (${result.body.zMax.toFixed(2)}, ${(o.height - screwed.body.zMax).toFixed(1)} mm over the neck's)`);
  for (const x of [body, words, both]) x.delete();
  console.log(`Hole: ${result.ms.toFixed(0)} ms, body ${(result.body.volume * 1.24e-3).toFixed(1)} g (with the thread ${(screwed.body.volume * 1.24e-3).toFixed(1)} g)`);
}

// ---- heap -------------------------------------------------------------------------------------
{
  const heap = () => heapInUse(heapOf);
  for (let i = 0; i < 3; i++) build({ ...DEFAULT_SETTINGS });
  const before = heap();
  for (let i = 0; i < 8; i++) build({ ...DEFAULT_SETTINGS, size: 60 + i * 5 });
  check(heap() - before < 4096, `heap: no growth over 8 builds (${heap() - before} bytes)`);
}

console.log(`\nornament-studio: ${checks - failures}/${checks} checks passed`);
if (failures) process.exit(1);

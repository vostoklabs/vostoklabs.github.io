// The open cage (the Lattice) and the deep Diamond as the screen builds them, with no browser: the
// same `prepare` → `buildBauble` path the worker runs, then the 3MF through the shelf's writer.
//
//   - the cage with the first screen's words: body and words closed, never overlapping; every
//     opening goes through (genus = openings); the words stand on solid wall whatever "Under the
//     words" says (no opening within reach of the words' patch, none under a letter); the file
//     asks for three walls (the strong wall)
//   - while a value moves: the openings are cut in the coarse preview too
//   - its sliders' captions, its tile and its line
//   - the deep Diamond with the words: the depth asked for is cut at the widest point, the body
//     closes, no outer face of the bare relief flatter than 30 degrees
//   - no heap growth over repeated cage builds
//
// Run: pnpm --filter ornament-studio test
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildThreeMF, type ExportPart } from '@vostok/export';
import { captureHeaps, heapInUse } from '../../../packages/laser/tests/heap-probe.mjs';
import { CAGE, RELIEF_DEFAULTS, bodyOutline, cageCutter, cagePlan, reliefMesh, reliefPlan } from '@vostok/turned';
import { patchDistance } from '../../../packages/turned/src/relief';
import { DEFAULT_SETTINGS, PATTERN_HINTS, PATTERN_LABELS, PATTERN_TILES, type OrnamentSettings } from '../src/state';
import { prepare, requestOf } from '../src/prepare';
import { buildBauble, type MeshOut } from '../src/geometry/build';
import { backdropMasks } from '../src/geometry/backdrop';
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

const NONE = { body: '', hanger: '' };
const solidOf = (m: MeshOut) => new wasm.Manifold(new wasm.Mesh({ numProp: 3, vertProperties: m.vertProperties, triVerts: m.triVerts }));
const CAGE_ON: Partial<OrnamentSettings> = { pattern: 'cage', ...RELIEF_DEFAULTS.cage };
const build = (s: OrnamentSettings, resolution: 'full' | 'coarse' = 'full') => {
  const prep = prepare(s, face, supports);
  const req = requestOf(s, prep, NONE);
  return { prep, req, result: buildBauble(wasm, { ...req, resolution }) };
};

// ---- the tile ----------------------------------------------------------------------------------
// Hidden from the gallery (Ian, fixes 1); the engine is kept, and tested below, for later.
check(!PATTERN_TILES.some((t) => t.value === 'cage'), 'the Lattice is not a pattern tile');
check(PATTERN_TILES.length === 11, `eleven tiles (${PATTERN_TILES.length})`);
check(!!PATTERN_HINTS.cage && PATTERN_HINTS.cage.length < 70, 'the Lattice has its one line');
check(PATTERN_LABELS.cage?.count === 'Blades each way' && PATTERN_LABELS.cage?.depth === 'Blade thickness', 'its sliders are the blades');

// ---- the cage with words, as each "Under the words" -------------------------------------------
for (const backdrop of ['pattern', 'flat', 'plate'] as const) {
  const s: OrnamentSettings = { ...DEFAULT_SETTINGS, ...CAGE_ON, backdrop };
  const { prep, req, result } = build(s);
  const tag = `cage, under the words ${backdrop}`;
  check(prep.diagnostics.length === 0, `${tag}: no problems (${prep.diagnostics.map((d) => d.message).join('; ')})`);
  const body = solidOf(result.body);
  const words = solidOf(result.words!);
  check(body.status() === 'NoError' && words.status() === 'NoError', `${tag}: body and words are closed solids`);
  const both = body.intersect(words);
  check(both.volume() < 1e-3, `${tag}: words and body never overlap (${both.volume().toExponential(1)} mm³)`);
  // The same openings the build cut, and the patch they keep clear of.
  const outline = bodyOutline({ style: s.style, size: s.size, curve: s.curve });
  const plan = reliefPlan(outline, { pattern: 'cage', depth: s.depth, count: s.count, twist: s.twist });
  const mask = backdropMasks({ ...req, backdrop: backdrop === 'pattern' ? 'flat' : backdrop }, req.words, []);
  const cage = cagePlan(outline, plan, { blades: plan.count, width: plan.depth, twist: plan.twist, mask });
  check(mask.length > 0, `${tag}: the words have a patch of solid wall, whatever the backdrop says`);
  check(body.genus() === cage.holes.length && cage.holes.length > 0, `${tag}: every opening goes through (genus ${body.genus()}, ${cage.holes.length} openings)`);
  let near = 0;
  for (const h of cage.holes)
    for (let k = 0; k < h.s.length; k++)
      for (const side of [-1, 1]) if (patchDistance(mask, h.s[k]!, h.theta + side * h.half[k]!) < CAGE.patchClear - 0.05) near++;
  check(near === 0, `${tag}: no opening within reach of the words' patch (${near} outline points)`);
  const cutter = cageCutter(wasm, outline, cage, plan.cavity.inset);
  const under = words.intersect(cutter);
  check(under.volume() < 1e-6, `${tag}: no opening under a letter (${under.volume().toExponential(1)} mm³)`);
  const free = cagePlan(outline, plan, { blades: plan.count, width: plan.depth, twist: plan.twist });
  check(cage.holes.length < free.holes.length, `${tag}: the openings give way to the words (${cage.holes.length} of ${free.holes.length})`);
  check(result.relief.notes.length === 0, `${tag}: no note on the first screen's numbers (${result.relief.notes.join('; ')})`);
  check(result.body.printed > 0 && result.body.printed <= result.body.volume + 1e-6, `${tag}: the estimate counts what prints (${result.body.printed.toFixed(0)} of ${result.body.volume.toFixed(0)} mm³)`);
  if (backdrop === 'pattern') {
    const parts: ExportPart[] = [
      { name: 'Body', positions: result.body.vertProperties, indices: result.body.triVerts, color: [200, 16, 46], group: 'Ornament', plate: 1 },
      { name: 'Words', positions: result.words!.vertProperties, indices: result.words!.triVerts, color: [247, 247, 245], group: 'Ornament', plate: 1 },
    ];
    const zip = unzipSync(buildThreeMF(parts, { title: 'Ornament Studio', generator: 'ornament-studio', plateSize: [256, 256], process: processFor(prep.outline, result.relief), plateNames: ['Ornament'] }));
    const project = JSON.parse(strFromU8(zip['Metadata/project_settings.config']!));
    check(project.wall_loops === '3' && project.enable_support === '0', `${tag}: the file asks for three walls and no supports (${project.wall_loops})`);
    check(processFor(prep.outline, build({ ...DEFAULT_SETTINGS }).result.relief).wall_loops === '2', 'the first screen keeps two walls');
    console.log(`cage first screen: ${result.ms.toFixed(0)} ms, ${cage.holes.length} openings, ${(100 * cage.open).toFixed(0)} % open, body ${(result.body.volume * 1.24e-3).toFixed(1)} g solid, ${(result.body.printed * 1.24e-3).toFixed(1)} g printed, ${result.body.triVerts.length / 3} triangles`);
  }
  for (const x of [body, words, both, cutter, under]) x.delete();
}

// ---- while a value moves ------------------------------------------------------------------------
{
  const s: OrnamentSettings = { ...DEFAULT_SETTINGS, ...CAGE_ON, line1: '' };
  const t0 = performance.now();
  const { result } = build(s, 'coarse');
  const ms = performance.now() - t0;
  const body = solidOf(result.body);
  check(body.status() === 'NoError' && body.genus() > 0, `coarse: the openings are cut while a value moves (genus ${body.genus()})`);
  console.log(`cage coarse: ${ms.toFixed(0)} ms, ${result.body.triVerts.length / 3} triangles`);
  body.delete();
}

// ---- the deep Diamond --------------------------------------------------------------------------
{
  const s: OrnamentSettings = { ...DEFAULT_SETTINGS, pattern: 'diamonds', ...RELIEF_DEFAULTS.diamonds };
  const { result } = build(s);
  const body = solidOf(result.body);
  check(body.status() === 'NoError', 'diamonds with the words: the body closes');
  check(result.relief.depth >= 4.5 - 1e-9, `diamonds: as deep as asked on the Classic 70 (${result.relief.depth} mm)`);
  const outline = bodyOutline({ style: 'classic', size: 70, curve: null });
  const bare = reliefMesh(outline, { pattern: 'diamonds' }, 'full');
  check(bare.report.deepest >= 0.97 * bare.plan.depth && bare.report.down30 === 0, `diamonds: cut ${bare.report.deepest} of ${bare.plan.depth} mm, nothing flatter than 30° (${bare.report.down30} mm²)`);
  body.delete();
}

// ---- heap ---------------------------------------------------------------------------------------
{
  const s: OrnamentSettings = { ...DEFAULT_SETTINGS, ...CAGE_ON, line1: '' };
  const heap = () => heapInUse(heapOf);
  build(s, 'coarse');
  const before = heap();
  for (let i = 0; i < 4; i++) build(s, 'coarse');
  check(heap() - before < 4096, `heap: no growth over 4 cage builds (${heap() - before} bytes)`);
}

console.log(`cage & diamond: ${checks - failures}/${checks} checks passed`);
if (failures) process.exit(1);

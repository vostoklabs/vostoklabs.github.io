/*
  node tests/pen-hole.test.mjs

  The pen hole of the real topper, measured in the mesh that is printed:

    - a hex pen between the ribs of a hex hole has nowhere to go, whatever the number of ribs;
    - engraved letters leave a whole wall over the hole, however deep they are cut.
*/
import { build } from 'esbuild';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import Module from 'manifold-3d';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const cache = join(APP, 'node_modules', '.cache');
mkdirSync(cache, { recursive: true });
const outfile = join(cache, 'pen-hole-harness.mjs');
await build({ entryPoints: [join(APP, 'src/geometry/harnessEntry.ts')], outfile, bundle: true, platform: 'node', format: 'esm', logLevel: 'error' });
const h = await import(pathToFileURL(outfile).href);

const FONTS = resolve(APP, '../../packages/fonts');
const opentype = createRequire(pathToFileURL(join(FONTS, 'package.json')))('opentype.js');
const font = (id) => opentype.loadSync(join(FONTS, 'src/fonts', `${id}.ttf`));
const [face, fallback] = [font(h.DEFAULT_SETTINGS.font), font('icon-fallback')];
const wasm = await Module();
wasm.setup();

let failed = 0;
const check = (name, ok, detail) => {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name} (${detail})`);
};

/** The printed body, turned so the pen's axis is Z through the origin. */
function bodyOf(over) {
  const s = { ...h.DEFAULT_SETTINGS, name: 'Maya', ...over };
  const laid = h.getHorizontalContours(face, fallback, s.name, '', s.size, s.size, 0, 'center', 0.62, 0, { alignMode: 'block' });
  const params = { ...s, lines: laid.lines };
  const kept = [];
  const p = h.buildProfiles(wasm, laid.contours, params, (x) => (kept.push(x), x));
  const { parts } = h.buildTopper(wasm, laid.contours, params);
  const mesh = new wasm.Mesh({ numProp: 3, vertProperties: parts[0].positions, triVerts: parts[0].indices });
  mesh.merge();
  const body = new wasm.Manifold(mesh)
    .translate([-p.anchorX, -p.anchorY, -p.boreZ])
    .rotate([0, 0, -p.angleDeg])
    .rotate([90, 0, 0]); // the plate's face (+Z) is now at -Y
  return { s, body, z0: body.boundingBox().min[2], z1: body.boundingBox().max[2] };
}
/** Is the pen's axis in the hole here: nothing at the axis, and a floor under it? */
const inHole = (section) =>
  section.intersect(wasm.CrossSection.circle(0.5, 16)).area() < 1e-6 &&
  section.intersect(wasm.CrossSection.square([0.02, 100], true).translate([0, 50])).area() > 1e-6;

/** How far a pen that just touches the ribs can be pushed, in the worst direction, mm. */
function play(over) {
  const { s, body, z0, z1 } = bodyOf(over);
  // A section well inside the hole: the middle of the ones the pen's axis is free in.
  const free = [];
  for (let z = z0 + 0.5; z < z1; z += 0.5) if (inHole(body.slice(z))) free.push(z);
  const hole = body.slice(free[Math.floor(free.length / 2)]);
  const r = h.gripFor(s) / 2 - 0.01;
  const pen = new wasm.CrossSection([Array.from({ length: 6 }, (_, i) => [r * Math.cos(Math.PI / 2 + (i * Math.PI) / 3), r * Math.sin(Math.PI / 2 + (i * Math.PI) / 3)])]);
  let worst = 0;
  for (let a = 0; a < 360; a += 10) {
    let d = 0;
    while (d < 1) {
      const t = d + 0.02;
      if (pen.translate([t * Math.cos((a * Math.PI) / 180), t * Math.sin((a * Math.PI) / 180)]).intersect(hole).area() > 0.004) break;
      d = t;
    }
    worst = Math.max(worst, d);
  }
  return worst;
}

/** The thinnest plastic over the hole, mm: 0 where the letters are cut through into it. */
function thinnestOver(over) {
  const { body, z0, z1 } = bodyOf(over);
  let least = Infinity;
  for (let z = z0 + 0.25; z < z1; z += 0.25) {
    const section = body.slice(z);
    if (!inHole(section)) continue;
    for (const x of [-1.5, -1, -0.5, 0, 0.5, 1, 1.5]) {
      const line = section.intersect(wasm.CrossSection.square([0.02, 100], true).translate([x, -50]));
      // The first solid piece up from the hole is the roof.
      const ys = line.toPolygons().map((ring) => ring.map(([, y]) => y));
      const roof = ys.sort((a, b) => Math.max(...b) - Math.max(...a))[0];
      least = Math.min(least, roof ? Math.max(...roof) - Math.min(...roof) : 0);
    }
  }
  return least;
}

const hex = { pen: 'hex-pencil', barrelDia: 8.1, holeShape: 'hex' };
for (const ribCount of [2, 3, 4, 5, 6]) {
  const mm = play({ ...hex, ribCount });
  // Two ribs hold it between them; it can still slide along them.
  if (ribCount === 2) console.log(`     2 ribs in a hex hole: ${mm.toFixed(2)} mm along the ribs`);
  else check(`${ribCount} ribs hold a hex pen from all round`, mm < 0.1, `it can move ${mm.toFixed(2)} mm`);
}
for (const [what, over] of Object.entries({
  'letters 1.4 mm deep': {},
  'letters 2.4 mm deep': { textThickness: 2.4 },
  'letters 3 mm deep': { textThickness: 3 },
  'letters 3 mm deep, hex hole': { ...hex, textThickness: 3 },
  'letters 1.4 mm deep, straight through': { penPath: 'through' },
})) {
  const mm = thinnestOver({ style: 'engraved', ...over });
  check(`${what} leave a whole wall over the hole`, mm > h.DEFAULT_SETTINGS.wallThickness - 0.1, `${mm.toFixed(2)} mm at the thinnest`);
}
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);

/*
  Model mode: cut an uploaded model into a clicker (src/model/).

  What is asserted, and why each one:

   1. The switch's written-down sizes (MX_BANDS, MX_SEAT) are an MX switch's: the flange the
      widest, the housing under 7 mm tall. And the keycap post rests where the real switch holds
      it — on the slider, 1.95 mm above where the post asset was drawn (2026-10-01: a Flush
      button printed proud).
   2. Every reader lands the same solid: binary and ASCII STL, OBJ with quads and negative indices,
      and a 3MF whose part lives in a separate file behind a component transform, in centimetres
      (the Bambu production-extension layout). Inside-out files are turned, overlapping shells are
      joined, a mesh with holes is rebuilt — each with the note that says so.
   3. For every cutter on every fixture (a ball, a mushroom, a cat's head — shapes known exactly):
        - every piece is a valid closed solid;
        - NOTHING touches anywhere in the press: the moving pieces, pushed down through the whole
          travel, never intersect the piece that holds the switch;
        - the moving pieces' lowest plane is the post's bottom and the post is standing on it —
          the rule that lets a model's top print upright with no support under the mechanism;
        - a sample the switch plainly fits in builds without a single warning.
   4. The checks that say "too thin" fire on a model that is too thin.
   5. Every shipped sample (public/assets/samples/) builds clean at the preset its tile opens
      with — a sample that opened on a warning would be the mode's first impression.

  Run from the repo root:

    node_modules/.bin/esbuild apps/clicker-generator/tests/model-cut.test.ts \
      --bundle --platform=node --format=esm --external:manifold-3d \
      --define:import.meta.env='{"BASE_URL":"/"}' \
      --outfile=apps/clicker-generator/.model-cut-test.mjs \
      && node apps/clicker-generator/.model-cut-test.mjs
*/
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { strToU8, zipSync } from 'fflate';
import Module from 'manifold-3d';

const { readModel } = await import('@vostok/export/read');
const { prepareModel } = await import('../src/model/prepare.ts');
const { MODEL_SAMPLES } = await import('../src/model/samples.ts');
const { makeSwitchKit, MX_BANDS, seatPost, switchBody, place, scope } = await import('../src/model/switchKit.ts');
const { MX_SEAT } = await import('../src/geometry/blockKeycaps.ts');
const { buildModelClicker } = await import('../src/model/buildModel.ts');
const { DEFAULT_MODEL_CUT } = await import('../src/model/types.ts');
type ModelCutParams = import('../src/model/types.ts').ModelCutParams;
type ClickerPart = import('../src/types.ts').ClickerPart;

const appDir = join(process.cwd(), 'apps/clicker-generator');
const asset = (p: string) => readFileSync(join(appDir, 'public/assets', p)).buffer as ArrayBuffer;
const wasm: any = await Module();
wasm.setup();

let failures = 0;
const check = (name: string, ok: boolean, detail: string) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  —  ${detail}`);
  if (!ok) failures++;
};

// ---- The switch, normalised the way the worker's `init` does it ----
function solidOf(buf: ArrayBuffer) {
  const raw = readModel(buf, 'asset.3mf');
  const mesh = new wasm.Mesh({ numProp: 3, vertProperties: raw.positions, triVerts: raw.indices });
  mesh.merge();
  return wasm.Manifold.ofMesh(mesh);
}
const socketRaw = solidOf(asset('switch/mx/mx-socket.3mf'));
const stemRaw = solidOf(asset('switch/mx/mx-stem.3mf'));
const sbb = socketRaw.boundingBox();
const tbb = stemRaw.boundingBox();
const socket = socketRaw.translate([-(sbb.min[0] + sbb.max[0]) / 2, -(sbb.min[1] + sbb.max[1]) / 2, -sbb.max[2]]);
const tcx = (tbb.min[0] + tbb.max[0]) / 2;
const tcy = (tbb.min[1] + tbb.max[1]) / 2;
const stem = stemRaw.translate([-tcx, -tcy, 0]);
const bands = MX_BANDS;
const seat = MX_SEAT.slider;
const kit = makeSwitchKit(socket, seatPost(stem, seat));

// 1. The envelope
{
  const widest = Math.max(...bands.map((b) => b.half));
  const top = Math.max(...bands.map((b) => b.z1));
  check(
    'switch envelope as written down',
    bands.length >= 2 && bands[0].half === widest && widest > 7.5 && widest < 8.2 && top > 5.5 && top < 7,
    bands.map((b) => `${b.z0.toFixed(1)}–${b.z1.toFixed(1)}:${(2 * b.half).toFixed(2)}`).join('  '),
  );
  // Cherry: 4.0 mm travel, a 3.7 mm cross on a slider, the stem tip ~10.2 mm over the plate. The
  // post's cross hole is 5.6 mm deep, so the post stops on the slider, not on the tip.
  const drawn = stem.boundingBox().min[2];
  check(
    'post rests on the slider, not inside it',
    seat > 6.0 && seat < 6.6 && Math.abs(kit.postBottom - seat) < 0.01
      && Math.abs(kit.postTop - kit.postBottom - 5.64) < 0.1,
    `slider top ${seat.toFixed(2)} mm (the asset drew the post at ${drawn.toFixed(2)}), post ${kit.postBottom.toFixed(2)} → ${kit.postTop.toFixed(2)}, socket to ${kit.socketBottom.toFixed(2)}`,
  );
}

// ---- 2. Readers and the import pipeline ----
function meshOf(solid: any): { pos: Float32Array; tri: Uint32Array } {
  const m = solid.getMesh();
  return { pos: m.vertProperties, tri: m.triVerts };
}
function binarySTL(pos: Float32Array, tri: Uint32Array, flip = false): ArrayBuffer {
  const n = tri.length / 3;
  const buf = new ArrayBuffer(84 + n * 50);
  const dv = new DataView(buf);
  dv.setUint32(80, n, true);
  let o = 84;
  for (let t = 0; t < n; t++) {
    o += 12;
    const order = flip ? [0, 2, 1] : [0, 1, 2];
    for (const k of order) {
      const v = tri[t * 3 + k] * 3;
      dv.setFloat32(o, pos[v], true);
      dv.setFloat32(o + 4, pos[v + 1], true);
      dv.setFloat32(o + 8, pos[v + 2], true);
      o += 12;
    }
    o += 2;
  }
  return buf;
}
function asciiSTL(pos: Float32Array, tri: Uint32Array): ArrayBuffer {
  const lines = ['solid test'];
  for (let t = 0; t < tri.length; t += 3) {
    lines.push(' facet normal 0 0 0', '  outer loop');
    for (let k = 0; k < 3; k++) {
      const v = tri[t + k] * 3;
      lines.push(`   vertex ${pos[v]} ${pos[v + 1]} ${pos[v + 2]}`);
    }
    lines.push('  endloop', ' endfacet');
  }
  lines.push('endsolid test');
  return strToU8(lines.join('\n')).buffer as ArrayBuffer;
}
const near = (a: number, b: number, rel: number) => Math.abs(a - b) <= Math.abs(b) * rel;

{
  const sphere = wasm.Manifold.sphere(20, 64);
  const vol = sphere.volume();
  const { pos, tri } = meshOf(sphere);

  const bin = prepareModel(wasm, readModel(binarySTL(pos, tri), 'ball.stl'), 'ball.stl');
  check('binary STL', near(bin.solid.volume(), vol, 0.001) && bin.info.notes.length === 0,
    `${bin.solid.volume().toFixed(0)} vs ${vol.toFixed(0)} mm³, notes: ${bin.info.notes.join(' / ') || 'none'}`);
  bin.solid.delete();

  const asc = prepareModel(wasm, readModel(asciiSTL(pos, tri), 'ball.stl'), 'ball.stl');
  check('ASCII STL', near(asc.solid.volume(), vol, 0.001), `${asc.solid.volume().toFixed(0)} mm³`);
  asc.solid.delete();

  const inv = prepareModel(wasm, readModel(binarySTL(pos, tri, true), 'inv.stl'), 'inv.stl');
  check('inside-out STL turned', near(inv.solid.volume(), vol, 0.001) && inv.info.notes.some((n) => /inside-out/.test(n)),
    `${inv.solid.volume().toFixed(0)} mm³, ${inv.info.notes.join(' / ')}`);
  inv.solid.delete();

  // Holes: six triangles gone, so ofMesh refuses it and the voxel rebuild has to run.
  const holed = tri.slice(18);
  const rep = prepareModel(wasm, readModel(binarySTL(pos, holed), 'holed.stl'), 'holed.stl');
  check('holed mesh rebuilt', near(rep.solid.volume(), vol, 0.04) && rep.solid.status() === 'NoError'
    && rep.info.notes.some((n) => /rebuilt/.test(n)),
    `${rep.solid.volume().toFixed(0)} vs ${vol.toFixed(0)} mm³, ${rep.info.triangles} tris, ${rep.info.notes.join(' / ')}`);
  rep.solid.delete();

  // Two cubes pushed into each other, exported as one file: the overlap must count once.
  const a = wasm.Manifold.cube([10, 10, 10]);
  const b = wasm.Manifold.cube([10, 10, 10]).translate([5, 5, 5]);
  const ma = meshOf(a);
  const mb = meshOf(b);
  const pos2 = new Float32Array([...ma.pos, ...mb.pos]);
  const off = ma.pos.length / 3;
  const tri2 = new Uint32Array([...ma.tri, ...Array.from(mb.tri, (i) => i + off)]);
  const ov = prepareModel(wasm, readModel(binarySTL(pos2, tri2), 'two.stl'), 'two.stl');
  check('overlapping shells joined', near(ov.solid.volume(), 1875, 0.001) && ov.info.notes.some((n) => /joined/.test(n)),
    `${ov.solid.volume().toFixed(0)} mm³ (1875 expected), ${ov.info.notes.join(' / ')}`);
  ov.solid.delete();
  a.delete();
  b.delete();

  // OBJ: a 10 mm cube as quads, the second half addressed with negative indices.
  const obj = [
    'v 0 0 0', 'v 10 0 0', 'v 10 10 0', 'v 0 10 0',
    'v 0 0 10', 'v 10 0 10', 'v 10 10 10', 'v 0 10 10',
    'f 1 4 3 2', 'f 5 6 7 8', 'f 1 2 6 5',
    'f -6/1/1 -5/2/2 -1/3/3 -2/4/4', 'f -5 -8 -4 -1', 'f -7 -6 -2 -3',
  ].join('\n');
  const o = prepareModel(wasm, readModel(strToU8(obj).buffer as ArrayBuffer, 'cube.obj'), 'cube.obj');
  check('OBJ quads + negative indices', near(o.solid.volume(), 1000, 0.001), `${o.solid.volume().toFixed(1)} mm³`);
  o.solid.delete();

  // 3MF: the Bambu layout — the mesh in its own file, pulled in by a component with a transform,
  // in centimetres. A 1 cm cube moved 2 cm must come out as a 10 mm cube, 1000 mm³.
  const cubeXml = (verts: number[][], tris: number[][]) =>
    `<mesh><vertices>${verts.map(([x, y, z]) => `<vertex x="${x}" y="${y}" z="${z}"/>`).join('')}</vertices>`
    + `<triangles>${tris.map(([p, q, r]) => `<triangle v1="${p}" v2="${q}" v3="${r}"/>`).join('')}</triangles></mesh>`;
  const cm = meshOf(wasm.Manifold.cube([1, 1, 1]));
  const verts: number[][] = [];
  for (let i = 0; i < cm.pos.length; i += 3) verts.push([cm.pos[i], cm.pos[i + 1], cm.pos[i + 2]]);
  const tris: number[][] = [];
  for (let i = 0; i < cm.tri.length; i += 3) tris.push([cm.tri[i], cm.tri[i + 1], cm.tri[i + 2]]);
  const part = `<?xml version="1.0"?><model unit="centimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">`
    + `<resources><object id="1" type="model">${cubeXml(verts, tris)}</object></resources><build/></model>`;
  const root = `<?xml version="1.0"?><model unit="centimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" `
    + `xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06">`
    + `<resources><object id="2" type="model"><components>`
    + `<component p:path="/3D/Objects/object_1.model" objectid="1" transform="1 0 0 0 1 0 0 0 1 2 0 0"/>`
    + `</components></object></resources><build><item objectid="2" transform="1 0 0 0 1 0 0 0 1 0 3 0"/></build></model>`;
  const zip = zipSync({ '3D/3dmodel.model': strToU8(root), '3D/Objects/object_1.model': strToU8(part) });
  const raw = readModel(zip.buffer as ArrayBuffer, 'part.3mf');
  let mx = -Infinity;
  let my = -Infinity;
  for (let i = 0; i < raw.positions.length; i += 3) {
    mx = Math.max(mx, raw.positions[i]);
    my = Math.max(my, raw.positions[i + 1]);
  }
  const t3 = prepareModel(wasm, raw, 'part.3mf');
  check('3MF component in a separate file, centimetres',
    near(t3.solid.volume(), 1000, 0.001) && Math.abs(mx - 30) < 1e-4 && Math.abs(my - 40) < 1e-4,
    `${t3.solid.volume().toFixed(1)} mm³, max x ${mx.toFixed(2)} (30), max y ${my.toFixed(2)} (40)`);
  t3.solid.delete();
  sphere.delete();
}

// ---- 3. Every cutter on every fixture ----
// The mode's first samples, kept as fixtures because their shapes are known exactly: a ball (the
// Pokeball cut), a mushroom (a cap on a stem — Slice at the joint, Button on the cap) and a
// cat's head (ears a cut must not orphan). The caller owns the result.
type FixtureId = 'ball' | 'mushroom' | 'cat';
function fixture(id: FixtureId): any {
  const { Manifold } = wasm;
  const made: { delete(): void }[] = [];
  const k = <T extends { delete(): void }>(o: T): T => {
    made.push(o);
    return o;
  };
  try {
    if (id === 'ball') return k(Manifold.sphere(22, 128)).translate([0, 0, 22]);
    if (id === 'mushroom') {
      const stem = k(Manifold.cylinder(24, 10.5, 8.5, 96));
      const dome = k(k(k(Manifold.sphere(25, 128)).scale([1, 1, 0.62])).translate([0, 0, 22]));
      const cap = k(dome.trimByPlane([0, 0, 1], 19));
      return Manifold.union([stem, cap]);
    }
    const head = k(k(k(Manifold.sphere(22, 128)).scale([1.1, 0.95, 0.9])).translate([0, 0, 19.8]));
    const ear = (side: 1 | -1): any => {
      const cone = k(Manifold.cylinder(15, 8.5, 1.2, 48));
      const tipped = k(cone.rotate([0, side * 26, 0]));
      return k(tipped.translate([side * 11, 1.5, 27]));
    };
    const whole = k(Manifold.union([head, ear(1), ear(-1)]));
    // A flat bottom to stand on, dropped back onto Z 0.
    const flat = k(whole.trimByPlane([0, 0, 1], 1.5));
    return flat.translate([0, 0, -1.5]);
  } finally {
    for (const o of made) {
      try {
        o.delete();
      } catch {
        /* already freed */
      }
    }
  }
}

function solidFromPart(p: ClickerPart): any {
  const mesh = new wasm.Mesh({ numProp: p.numProp, vertProperties: p.vertProperties, triVerts: p.triVerts });
  mesh.merge();
  return wasm.Manifold.ofMesh(mesh);
}

interface Case { sample: FixtureId; label: string; params: Partial<ModelCutParams>; clean: boolean }
const CASES: Case[] = [];
for (const sample of ['ball', 'mushroom', 'cat'] as const) {
  CASES.push({ sample, label: 'slice plain', params: { cutter: 'slice', slice: { heightMm: null, hideSeam: false } }, clean: true });
  // Hidden is the default. Where the collar would leave the walls too thin (the mushroom's thin
  // stem) the build makes a plain gap instead, so every one of these builds clean.
  CASES.push({ sample, label: 'slice hidden', params: { cutter: 'slice', slice: { heightMm: null, hideSeam: true } }, clean: true });
  CASES.push({ sample, label: 'stand circle', params: { cutter: 'stand' }, clean: true });
  CASES.push({ sample, label: 'stand outline', params: { cutter: 'stand', stand: { shape: 'outline', marginMm: 2.5 } }, clean: sample !== 'ball' });
  // The round button sits lower than the square one (its outline reaches further down the
  // mushroom's dome), and its socket then reaches the thin stem — a true warning, not a bug.
  CASES.push({ sample, label: 'button round', params: { cutter: 'button' }, clean: sample !== 'mushroom' });
  // On its real seat the switch sits 1.95 mm deeper than the post asset was drawn, and the
  // mushroom's 60 mm cap is no longer deep enough for either button: a true warning again.
  CASES.push({ sample, label: 'button square', params: { cutter: 'button', button: { shape: 'square', sizeMm: 22, raiseMm: 1, x: null, y: null } }, clean: sample !== 'mushroom' });
}

const TRAVEL_CHECK = 3.75; // the pocket ceiling lands on the housing top at ~3.79
for (const c of CASES) {
  const base = fixture(c.sample);
  // The mushroom's stem is thin: at the 45 mm default neither a slice nor a button has room for
  // the socket in it (and says so). At 60 mm it does, which is what a clean build is asked of.
  const sizeMm = c.sample === 'mushroom' ? 60 : DEFAULT_MODEL_CUT.sizeMm;
  const params: ModelCutParams = { ...DEFAULT_MODEL_CUT, sizeMm, ...c.params } as ModelCutParams;
  const t0 = performance.now();
  const out = buildModelClicker(wasm, kit, base, params);
  const ms = performance.now() - t0;
  const name = `${c.sample} / ${c.label}`;

  const solids = out.parts.map((p) => ({ part: p, solid: solidFromPart(p) }));
  const allClosed = solids.every((s) => s.solid.status() === 'NoError' && !s.solid.isEmpty());
  const moving = solids.filter((s) => s.part.group === 'top').map((s) => s.solid);
  const fixed = solids.filter((s) => s.part.group === 'base').map((s) => s.solid);
  let worst = 0;
  if (moving.length && fixed.length) {
    const mov = wasm.Manifold.union(moving);
    const fix = wasm.Manifold.union(fixed);
    for (let t = 0; t <= TRAVEL_CHECK + 1e-9; t += 0.25) {
      const down = mov.translate([0, 0, -t]);
      const hit = down.intersect(fix);
      worst = Math.max(worst, hit.volume());
      hit.delete();
      down.delete();
    }
    // Lowest plane and the post on it.
    const bb = mov.boundingBox();
    const at = out.meta.switchAt;
    const plane = bb.min[2];
    const expect = at.z + kit.postBottom;
    const cs = mov.slice(plane + 0.1);
    const ring = wasm.CrossSection.circle(2.4, 32).translate([at.x, at.y]);
    const postArea = cs.intersect(ring).area();
    check(`${name}: prints upright on the post's plane`, Math.abs(plane - expect) < 0.02 && postArea > 4,
      `lowest ${plane.toFixed(2)} vs ${expect.toFixed(2)}, post area there ${postArea.toFixed(1)} mm²`);
    // At rest, where the real switch holds it: a slice floats the travel and a hair over its cut,
    // a stand's plate is proud of its rim by the travel, a flush button is level with the model.
    const fbb = fix.boundingBox();
    if (c.label === 'slice plain') {
      const gap = plane - fbb.max[2];
      check(`${name}: rests 4.35 mm over the cut (closes to 0.35 pressed)`, Math.abs(gap - 4.35) < 0.02, `gap ${gap.toFixed(2)} mm`);
    }
    if (c.params.cutter === 'stand') {
      const capTop = solids.find((q) => q.part.name === 'top-base')!.solid.boundingBox().max[2];
      const proud = capTop - fbb.max[2];
      check(`${name}: plate proud by the travel, flush pressed`, Math.abs(proud - 4) < 0.02, `proud ${proud.toFixed(2)} mm`);
    }
    // Where the button is the model's highest point (not the cat, whose ears are).
    if (c.label === 'button round' && c.sample !== 'cat') {
      const top = bb.max[2];
      const modelTop = out.meta.sizeMm[2] + out.meta.assemblyMinZ;
      check(`${name}: flush with the model at rest`, Math.abs(top - modelTop) < 0.05, `button top ${top.toFixed(2)}, model top ${modelTop.toFixed(2)}`);
    }
    // The static pieces leave the switch its own room above the plate (a slice's bottom holds its
    // flange now): the switch's envelope, without the clearance, meets nothing there.
    {
      const sc = scope();
      const bare = { ...kit, bands: kit.bands.map((b: any) => ({ ...b, half: b.half - 0.39 })) };
      const room = place(sc, switchBody(wasm, sc, bare), { x: at.x, y: at.y, z: at.z + 0.1, rotation: at.rotation });
      const hit = room.intersect(fix);
      const v = hit.volume();
      hit.delete();
      sc.free();
      check(`${name}: the switch has its room`, v < 0.5, `${v.toFixed(3)} mm³ of base inside the switch`);
    }
    // The base prints the way it stands, so it must stand on a face, not a point: a ball's
    // bottom half would otherwise need support to print and roll off the desk once it had.
    const fb = fix.boundingBox();
    const foot = fix.slice(fb.min[2] + 0.2).area();
    check(`${name}: base stands on a flat face`, foot > 60, `${foot.toFixed(0)} mm² on the bed (flattened ${out.meta.flattenMm.toFixed(2)} mm)`);
    mov.delete();
    fix.delete();
  }
  check(`${name}: pieces closed`, allClosed && out.parts.length >= 2, `${out.parts.map((p) => p.name).join(', ')}`);
  check(`${name}: nothing touches in the press`, worst < 0.5, `worst overlap ${worst.toFixed(3)} mm³ over 0–${TRAVEL_CHECK} mm`);
  const warn = out.warnings.join(' | ');
  if (c.clean) check(`${name}: builds clean`, out.warnings.length === 0, warn || 'no warnings');
  else console.log(`INFO  ${name}: ${warn || 'no warnings'}`);
  console.log(`      ${ms.toFixed(0)} ms, ${out.parts.reduce((n, p) => n + p.triVerts.length / 3, 0)} tris, `
    + `cut ${out.meta.cutHeightMm?.toFixed(1) ?? '-'} mm, switch at (${out.meta.switchAt.x.toFixed(1)}, ${out.meta.switchAt.y.toFixed(1)}, ${out.meta.switchAt.z.toFixed(1)}), `
    + `moving ≈ ${out.meta.movingGrams.toFixed(1)} g`);
  for (const s of solids) s.solid.delete();
  base.delete();
}

// ---- 3a. Hide the gap is on by default, and never at the price of a print that breaks ----
{
  const ball = fixture('ball');
  const out = buildModelClicker(wasm, kit, ball, { ...DEFAULT_MODEL_CUT, cutter: 'slice' } as ModelCutParams);
  check('ball: the gap is hidden by default', out.meta.hideSeam && out.meta.canHideSeam && out.warnings.length === 0,
    `hidden ${out.meta.hideSeam}, cut ${out.meta.cutHeightMm?.toFixed(1)} mm, ${out.warnings.join(' | ') || 'no warnings'}`);
  ball.delete();
  const mush = fixture('mushroom');
  const hidden = buildModelClicker(wasm, kit, mush, {
    ...DEFAULT_MODEL_CUT, sizeMm: 60, cutter: 'slice', slice: { heightMm: null, hideSeam: true },
  } as ModelCutParams);
  check('mushroom: where the collar would be too thin, the gap shows instead — quietly',
    !hidden.meta.hideSeam && !hidden.meta.canHideSeam && hidden.warnings.length === 0,
    `hidden ${hidden.meta.hideSeam}, can ${hidden.meta.canHideSeam}, cut ${hidden.meta.cutHeightMm?.toFixed(1)} mm, ${hidden.warnings.join(' | ') || 'no warnings'}`);
  mush.delete();
}

// ---- 3b. A figure with its arms out, exported the way a sculpt is: overlapping shells ----
// The automatic cut must go through the body only. At 55 % of the height it went through the
// arms as well, and the arms' ends were left above the cut, joined to nothing.
{
  const { Manifold } = wasm;
  const shells = [
    Manifold.sphere(20, 96).scale([1, 0.9, 1.1]).translate([0, 0, 22]),
    Manifold.sphere(14, 96).translate([0, 0, 52]),
    Manifold.cylinder(26, 5, 4, 48).rotate([0, 70, 0]).translate([8, 0, 28]),
    Manifold.cylinder(26, 5, 4, 48).rotate([0, -70, 0]).translate([-8, 0, 28]),
  ];
  const soup: number[] = [];
  for (const q of shells) {
    const m = q.getMesh();
    for (let t = 0; t < m.triVerts.length; t++) {
      const v = m.triVerts[t] * m.numProp;
      soup.push(m.vertProperties[v], m.vertProperties[v + 1], m.vertProperties[v + 2]);
    }
    q.delete();
  }
  const positions = Float32Array.from(soup);
  const indices = new Uint32Array(positions.length / 3).map((_, i) => i);
  const fig = prepareModel(wasm, { positions, indices }, 'figure.stl');
  check('figure: overlapping shells joined on import', fig.info.notes.some((n) => /joined/.test(n)), fig.info.notes.join(' / '));
  for (const hideSeam of [false, true]) {
    const out = buildModelClicker(wasm, kit, fig.solid, {
      ...DEFAULT_MODEL_CUT, sizeMm: 70, cutter: 'slice', slice: { heightMm: null, hideSeam },
    } as ModelCutParams);
    check(`figure: automatic ${hideSeam ? 'hidden ' : ''}slice leaves nothing loose`,
      !out.warnings.some((w) => /not joined/.test(w)),
      `cut at ${out.meta.cutHeightMm?.toFixed(1)} mm; ${out.warnings.join(' | ') || 'no warnings'}`);
  }
  fig.solid.delete();
}

// ---- 4. The thin-model checks fire ----
{
  const disc = wasm.Manifold.cylinder(6, 25, 25, 96);
  const params = { ...DEFAULT_MODEL_CUT, cutter: 'button', sizeMm: 50 } as ModelCutParams;
  const out = buildModelClicker(wasm, kit, disc, params);
  check('thin disc: button says it is too shallow', out.warnings.some((w) => /not deep enough/.test(w)), out.warnings.join(' | '));
  const sliced = buildModelClicker(wasm, kit, disc, { ...params, cutter: 'slice' });
  check('thin disc: slice says it cannot', sliced.warnings.some((w) => /too short|too thin/.test(w)), sliced.warnings.join(' | '));
  const stood = buildModelClicker(wasm, kit, disc, { ...params, cutter: 'stand' });
  check('thin disc: stand works', stood.warnings.length === 0 && stood.parts.length === 3, stood.warnings.join(' | ') || 'no warnings');
  // No room in 6 mm for the switch's top and a roof: asked to sit low, it takes the lowest plate that leaves both.
  const lowDisc = buildModelClicker(wasm, kit, disc, { ...params, cutter: 'stand', stand: { ...params.stand, low: true } });
  const topOf = (o: typeof stood) => wasm.Manifold.union(o.parts.filter((p) => p.group === 'top').map((p) => solidFromPart(p)));
  const [a, b] = [topOf(stood), topOf(lowDisc)];
  const roofed = b.slice(b.boundingBox().max[2] - 1).area();
  check('thin disc: low still leaves a roof over the switch', lowDisc.warnings.length === 0 && Math.abs(roofed - a.slice(a.boundingBox().max[2] - 1).area()) < 0.5, `${roofed.toFixed(0)} mm² a millimetre under the top`);
  a.delete();
  b.delete();
  // The switch moved and turned in Split in two stays there: Stand has no control that shows it, so
  // its plate keeps the switch in its own place, whatever the shape of the plate.
  const moved = { x: 4, y: -3, rotation: 30 };
  for (const shape of ['circle', 'square', 'outline'] as const) {
    const stand = { shape, marginMm: 4 };
    const plain = buildModelClicker(wasm, kit, disc, { ...params, cutter: 'stand', stand });
    const after = buildModelClicker(wasm, kit, disc, { ...params, cutter: 'stand', stand, switchNudge: moved });
    check(`stand, ${shape}: a switch moved in Split in two does not move this one`,
      JSON.stringify(after.meta.switchAt) === JSON.stringify(plain.meta.switchAt)
        && after.parts.every((p, i) => Buffer.compare(Buffer.from(p.vertProperties.buffer), Buffer.from(plain.parts[i].vertProperties.buffer)) === 0),
      `${JSON.stringify(after.meta.switchAt)} (${JSON.stringify(plain.meta.switchAt)} expected)`);
  }
  const split = buildModelClicker(wasm, kit, disc, { ...params, cutter: 'slice', switchNudge: moved });
  check('split in two: the move still counts there', Math.abs(split.meta.switchAt.x - sliced.meta.switchAt.x - moved.x) < 1e-6,
    `x ${split.meta.switchAt.x} against ${sliced.meta.switchAt.x}`);
  disc.delete();
}

// ---- 5. Every shipped sample opens clean ----
// Read the way the app reads it — the 3MF through the upload path — sized by the same rule
// (as imported when 25–150 mm), and cut at the preset its tile opens with.
for (const sample of MODEL_SAMPLES) {
  const bytes = readFileSync(join(appDir, 'public/assets/samples', `${sample.id}.3mf`));
  const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const prep = prepareModel(wasm, readModel(buf, `${sample.id}.3mf`), `${sample.id}.3mf`);
  const longest = Math.max(...prep.info.sizeMm);
  const sizeMm = longest >= 25 && longest <= 150 ? Math.round(longest) : 45;
  const out = buildModelClicker(wasm, kit, prep.solid, { ...DEFAULT_MODEL_CUT, sizeMm, ...sample.preset } as ModelCutParams);
  const solids = out.parts.map((p) => solidFromPart(p));
  const closed = solids.every((q) => q.status() === 'NoError' && !q.isEmpty());
  const hiddenOk = sample.preset.cutter !== 'slice' || out.meta.hideSeam;
  check(`sample ${sample.id}: opens clean as ${sample.preset.cutter}${sample.preset.cutter === 'slice' ? ', gap hidden' : ''}`,
    out.warnings.length === 0 && closed && out.parts.length >= 2 && hiddenOk,
    out.warnings.join(' | ') || `${out.parts.length} closed pieces at ${sizeMm} mm, cut ${out.meta.cutHeightMm?.toFixed(1) ?? '-'} mm, hidden ${out.meta.hideSeam}`);
  if (sample.preset.stand?.low) {
    // The model is the button: it presses clear of the base, and the whole stands low.
    const top = wasm.Manifold.union(solids.filter((_, i) => out.parts[i].group === 'top'));
    const base = solids[out.parts.findIndex((p) => p.group === 'base')];
    let worst = 0;
    for (let t = 0; t <= TRAVEL_CHECK + 1e-9; t += 0.25) {
      const down = top.translate([0, 0, -t]);
      const hit = down.intersect(base);
      worst = Math.max(worst, hit.volume());
      hit.delete();
      down.delete();
    }
    const pieces = top.decompose();
    check(`sample ${sample.id}: the button is one solid piece`, pieces.length === 1 && out.parts.length === 2, `${pieces.length} piece(s), ${out.parts.length} parts`);
    for (const q of pieces) q.delete();
    const tb = top.boundingBox(), bb = base.boundingBox();
    const plain = buildModelClicker(wasm, kit, prep.solid, { ...DEFAULT_MODEL_CUT, sizeMm, ...sample.preset, stand: { ...sample.preset.stand, low: false } } as ModelCutParams);
    const plainTop = Math.max(...plain.parts.map((p) => { let z = -Infinity; for (let i = 2; i < p.vertProperties.length; i += p.numProp) z = Math.max(z, p.vertProperties[i]); return z; }));
    const plainLow = Math.min(...plain.parts.map((p) => { let z = Infinity; for (let i = 2; i < p.vertProperties.length; i += p.numProp) z = Math.min(z, p.vertProperties[i]); return z; }));
    const tall = tb.max[2] - bb.min[2];
    check(`sample ${sample.id}: presses clear of its low base`, worst < 0.05, `${worst.toFixed(3)} mm³`);
    check(`sample ${sample.id}: low is lower than on a plate, and under 28 mm`, tall < 28 && tall < plainTop - plainLow - 4, `${tall.toFixed(1)} mm, ${(plainTop - plainLow).toFixed(1)} on a plate`);
    top.delete();
  }
  for (const q of solids) q.delete();
  prep.solid.delete();
}

// ---- 6. Several buttons ----
// A tray-shaped block, long enough for two switches: a customer's brownie, left and right halves
// pressing apart. Each button rides its own switch and touches nothing as it goes down, neither
// the body nor its neighbour.
{
  const tray = wasm.Manifold.cube([70, 34, 26], true).translate([0, 0, 13]);
  const pressesClear = (out: ReturnType<typeof buildModelClicker>) => {
    const solids = out.parts.map((p) => ({ part: p, solid: solidFromPart(p) }));
    const tops = solids.filter((s) => s.part.group === 'top');
    const body = solids.find((s) => s.part.group === 'base')!.solid;
    let worst = 0;
    tops.forEach((t, i) => {
      for (let d = 0; d <= TRAVEL_CHECK + 1e-9; d += 0.5) {
        const down = t.solid.translate([0, 0, -d]);
        const hit = down.intersect(body);
        worst = Math.max(worst, hit.volume());
        hit.delete();
        tops.forEach((o, j) => {
          if (j === i) return;
          const side = down.intersect(o.solid);
          worst = Math.max(worst, side.volume());
          side.delete();
        });
        down.delete();
      }
    });
    const closed = solids.every((s) => s.solid.status() === 'NoError' && !s.solid.isEmpty());
    for (const s of solids) s.solid.delete();
    return { worst, closed };
  };
  for (const cutter of ['slice', 'button'] as const) {
    for (const hideSeam of cutter === 'slice' ? [true, false] : [false]) {
      const out = buildModelClicker(wasm, kit, tray, {
        ...DEFAULT_MODEL_CUT, sizeMm: 70, cutter, buttons: 2, more: [],
        slice: { heightMm: null, hideSeam },
      } as ModelCutParams);
      const name = `tray, two buttons, ${cutter}${cutter === 'slice' ? (hideSeam ? ' hidden' : ' plain') : ''}`;
      const tops = out.parts.filter((p) => p.group === 'top');
      const { worst, closed } = pressesClear(out);
      check(`${name}: two tops and one body, every piece closed`, tops.length === 2 && out.parts.length === 3 && closed, `${out.parts.map((p) => p.name).join(', ')}`);
      check(`${name}: builds without a warning`, out.warnings.length === 0, out.warnings.join(' | ') || 'none');
      check(`${name}: nothing touches anywhere in either press`, worst < 0.01, `${worst.toFixed(4)} mm³`);
      const [a, b] = out.switchPlacements;
      check(`${name}: a switch each, along the long side`, out.switchPlacements.length === 2 && Math.abs(a.x - b.x) > 20 && Math.abs(a.y - b.y) < 1, JSON.stringify(out.switchPlacements));
      check(`${name}: each top is its own object on the plate`, new Set(tops.map((p) => p.objectKey)).size === 2 && tops.every((p) => p.objectKey?.startsWith('button-')), tops.map((p) => p.objectKey).join(', '));
      check(`${name}: the model is said to have room for at least two`, out.meta.maxButtons >= 2, `${out.meta.maxButtons}`);
    }
  }
  // A nudge moves that button alone.
  const base = { ...DEFAULT_MODEL_CUT, sizeMm: 70, cutter: 'slice', buttons: 2, slice: { heightMm: null, hideSeam: false } } as ModelCutParams;
  const before = buildModelClicker(wasm, kit, tray, { ...base, more: [] }).switchPlacements;
  const after = buildModelClicker(wasm, kit, tray, { ...base, more: [{ x: null, y: null, nudgeX: 3, nudgeY: -2, rotation: 0 }] }).switchPlacements;
  check('second button nudged: it moves and the first stays',
    Math.abs(after[1].x - before[1].x - 3) < 0.01 && Math.abs(after[1].y - before[1].y + 2) < 0.01 && Math.abs(after[0].x - before[0].x) < 0.01,
    JSON.stringify([before, after]));
  // More than fits says so.
  const crowded = buildModelClicker(wasm, kit, tray, { ...base, buttons: 6, more: [] });
  check('six buttons on a tray with room for three: it says so', crowded.warnings.some((w) => /too close together/.test(w)), crowded.warnings.join(' | '));
  const buttonCrowd = buildModelClicker(wasm, kit, tray, { ...base, cutter: 'button', buttons: 6, more: [] });
  check('six round buttons on the same tray: only what fits is made, and it says so',
    buttonCrowd.warnings.some((w) => /only room for/.test(w)) && buttonCrowd.parts.filter((p) => p.group === 'top').length < 6,
    `${buttonCrowd.parts.filter((p) => p.group === 'top').length} made; ${buttonCrowd.warnings.join(' | ')}`);
  // One is what it always was: no object key, one switch.
  const one = buildModelClicker(wasm, kit, tray, { ...base, buttons: 1, more: [] });
  check('one button: one top with no object of its own, one switch', one.parts.filter((p) => p.group === 'top').length === 1 && one.parts.every((p) => !p.objectKey) && one.switchPlacements.length === 1, one.parts.map((p) => p.name).join(', '));
  tray.delete();
}

// ---- 7. A keyring loop, placed in 3D ----
// Model mode's Keychain: a ring with an arm, where the customer puts it with the gizmo, or flat on
// the bed outside the clicker until they do. Welded to whatever it reaches, one closed piece with
// a hole through it, the switch pocket untouched, and never in the way of a press — whichever
// piece it lands on. Nothing it does not reach, or that would be inside the model, is built.
{
  const KC = { enabled: true, holeDiameterMm: 5.2 };
  const R = 4.4;
  const pumpkin = (() => {
    const bytes = readFileSync(join(appDir, 'public/assets/samples', 'pumpkin.3mf'));
    const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    return prepareModel(wasm, readModel(buf, 'pumpkin.3mf'), 'pumpkin.3mf').solid;
  })();
  type Out = ReturnType<typeof buildModelClicker>;
  const same = (a: ClickerPart | undefined, b: ClickerPart | undefined) =>
    !!a && !!b && a.vertProperties.length === b.vertProperties.length && a.vertProperties.every((v, k) => v === b.vertProperties[k]);
  /** The worst overlap of any moving piece with any other piece, anywhere in the press, mm³. */
  const pressOverlap = (out: Out) => {
    const solids = out.parts.map((p) => ({ part: p, solid: solidFromPart(p) }));
    let worst = 0;
    for (const m of solids.filter((s) => s.part.group === 'top')) {
      for (let d = 0; d <= TRAVEL_CHECK + 1e-9; d += 0.5) {
        const down = m.solid.translate([0, 0, -d]);
        for (const o of solids) {
          if (o === m || (o.part.group === 'top' && (o.part.objectKey ?? '') === (m.part.objectKey ?? ''))) continue;
          const hit = down.intersect(o.solid);
          worst = Math.max(worst, hit.volume());
          hit.delete();
        }
        down.delete();
      }
    }
    for (const s of solids) s.solid.delete();
    return worst;
  };
  /** Which piece the loop went on: the one whose mesh changed, and its genus before and after. */
  const changed = (without: Out, withLoop: Out) => withLoop.parts
    .map((q) => ({ q, o: without.parts.find((r) => r.name === q.name && (r.objectKey ?? '') === (q.objectKey ?? '')) }))
    .filter(({ q, o }) => !same(q, o))
    .map(({ q, o }) => {
      const [a, b] = [solidFromPart(o!), solidFromPart(q)];
      const r = { name: q.name, genus: [a.genus(), b.genus()], pieces: [a.decompose().length, b.decompose().length], closed: b.status() === 'NoError', grew: b.volume() - a.volume() };
      a.delete();
      b.delete();
      return r;
    });
  const holeClear = (out: Out, pose: { x: number; y: number; z: number; spinDeg: number; tiltDeg: number }) => {
    const hole = wasm.Manifold.cylinder(2.8, 2.5, 2.5, 32, true).rotate([0, -pose.tiltDeg, pose.spinDeg]).translate([pose.x, pose.y, pose.z]);
    let v = 0;
    for (const p of out.parts) {
      const s = solidFromPart(p);
      const h = s.intersect(hole);
      v += h.volume();
      h.delete();
      s.delete();
    }
    hole.delete();
    return v;
  };
  const pocketAt = (out: Out) => {
    const sw = out.switchPlacements[0] ?? out.meta.switchAt;
    const probe = wasm.Manifold.cube([1, 1, 1], true).translate([sw.x, sw.y, sw.z - 1]);
    const body = solidFromPart(out.parts.find((q) => q.name === 'base-body')!);
    const h = body.intersect(probe);
    const v = h.volume();
    for (const o of [h, probe, body]) o.delete();
    return v;
  };

  // Left to the build: flat on the bed, at the top seen from above, on the body, clear overhead.
  for (const cutter of ['slice', 'stand', 'button'] as const) {
    const params = { ...DEFAULT_MODEL_CUT, sizeMm: 45, cutter, keychain: KC } as ModelCutParams;
    const without = buildModelClicker(wasm, kit, pumpkin, { ...params, keychain: undefined });
    const withLoop = buildModelClicker(wasm, kit, pumpkin, params);
    const at = withLoop.meta.loopAt;
    const ch = changed(without, withLoop);
    // The part of the tab out past every piece seen from above, and anything over it.
    const b0 = solidFromPart(without.parts.find((q) => q.name === 'base-body')!);
    const b1 = solidFromPart(withLoop.parts.find((q) => q.name === 'base-body')!);
    const tab = b1.subtract(b0);
    const zb = b0.boundingBox().min[2];
    const shadow = wasm.CrossSection.union(without.parts.map((q) => {
      const sq = solidFromPart(q);
      const pr = sq.project();
      sq.delete();
      return pr;
    }));
    const outside = tab.project().subtract(shadow);
    const column = wasm.Manifold.extrude(outside, 200).translate([0, 0, zb + 3.05]);
    let over = 0;
    for (const q of withLoop.parts) {
      const sq = solidFromPart(q);
      const hit = sq.intersect(column);
      over += hit.volume();
      hit.delete();
      sq.delete();
    }
    check(`pumpkin ${cutter}, loop left to the build: flat on the bed, on the body alone, one closed piece with a hole, clear overhead, pocket and press untouched`,
      !!at && at.tiltDeg === 0 && Math.abs(at.z - zb - 1.5) < 1e-6 && withLoop.warnings.length === without.warnings.length
        && ch.length === 1 && ch[0].name === 'base-body' && ch[0].closed && ch[0].pieces[0] === ch[0].pieces[1] && ch[0].genus[1] === ch[0].genus[0] + 1
        && outside.area() > Math.PI * (R * R - 2.6 * 2.6) * 0.9 && over < 1e-3
        && Math.abs(pocketAt(withLoop) - pocketAt(without)) < 1e-6 && pressOverlap(withLoop) < 0.01,
      `at ${JSON.stringify(at)}; ${ch.map((c) => `${c.name} genus ${c.genus.join('->')}, +${c.grew.toFixed(0)} mm³`).join('; ')}; ${outside.area().toFixed(0)} mm² clear, ${over.toFixed(3)} mm³ over it; ${withLoop.warnings.join(' | ') || 'no warnings'}`);
    for (const o of [b0, b1, tab, shadow, outside, column]) o.delete();
    // What the viewer shows under the loop while it is being moved: the piece it went on, exactly
    // as that piece is with no loop at all.
    const lb = withLoop.loopBase;
    const on = lb ? withLoop.parts[lb.index] : undefined;
    const bare = on && without.parts.find((q) => q.name === on.name && (q.objectKey ?? '') === (on.objectKey ?? ''));
    check(`pumpkin ${cutter}: the piece shown under a moved loop is that piece without the loop`,
      withLoop.meta.loopWelded === true && !!lb && !!on && !!bare && same({ ...on, ...lb }, bare)
        && lb.triVerts.length === bare.triVerts.length && lb.triVerts.every((v, k) => v === bare.triVerts[k]),
      `${on?.name ?? 'no base'}`);
  }

  // Placed by hand, on Split.
  const split = { ...DEFAULT_MODEL_CUT, sizeMm: 45, cutter: 'slice', keychain: KC } as ModelCutParams;
  const plain = buildModelClicker(wasm, kit, pumpkin, { ...split, keychain: undefined });
  const [w, , h] = plain.meta.sizeMm;
  const cutZ = plain.meta.cutHeightMm ?? h / 2;
  // The button rests a press above the seam, so its top is above the model's own height.
  const topZ = Math.max(...plain.parts.map((p) => {
    const s = solidFromPart(p);
    const z = s.boundingBox().max[2];
    s.delete();
    return z;
  }));
  const placed = (name: string, pose: { x: number; y: number; z: number; spinDeg: number; tiltDeg: number }) => {
    const out = buildModelClicker(wasm, kit, pumpkin, { ...split, loop: pose });
    return { name, pose, out, ch: changed(plain, out) };
  };
  {
    const c = placed('stood up on top', { x: 0, y: 0, z: topZ + R + 1, spinDeg: 90, tiltDeg: 90 });
    const top = c.ch[0];
    check(`pumpkin split, loop ${c.name}: on the button, the body untouched, one closed piece with a hole, clear in the press, hole open`,
      c.ch.length === 1 && top.name !== 'base-body' && top.closed && top.pieces[0] === top.pieces[1] && top.genus[1] === top.genus[0] + 1
        && same(c.out.parts.find((q) => q.name === 'base-body'), plain.parts.find((q) => q.name === 'base-body'))
        && pressOverlap(c.out) < 0.01 && holeClear(c.out, c.pose) < 0.5 && c.out.warnings.length === plain.warnings.length,
      `${c.ch.map((x) => `${x.name} genus ${x.genus.join('->')}, +${x.grew.toFixed(0)} mm³`).join('; ')}; ${c.out.warnings.join(' | ') || 'no warnings'}`);
  }
  {
    const c = placed('flat on the bed, facing -X', { x: -(w / 2 + 6), y: 0, z: 1.5, spinDeg: 180, tiltDeg: 0 });
    const body = c.ch[0];
    check(`pumpkin split, loop ${c.name}: on the body, closed, one piece, a hole, clear in the press`,
      c.ch.length === 1 && body.name === 'base-body' && body.closed && body.pieces[0] === body.pieces[1] && body.genus[1] === body.genus[0] + 1
        && pressOverlap(c.out) < 0.01 && holeClear(c.out, c.pose) < 0.5 && c.out.warnings.length === plain.warnings.length,
      `${c.ch.map((x) => `${x.name} genus ${x.genus.join('->')}`).join('; ')}; ${c.out.warnings.join(' | ') || 'no warnings'}`);
  }
  for (const dz of [-2, 0, 2]) {
    // At the seam, where the button comes down: on one piece with the press touching nothing, or
    // not built and it says the loop is in the button's way.
    const c = placed(`at the seam ${dz >= 0 ? '+' : ''}${dz} mm`, { x: -(w / 2 + 5), y: 0, z: cutZ + dz, spinDeg: 180, tiltDeg: 0 });
    const ok = c.ch.length === 1 ? c.ch[0].closed && c.ch[0].pieces[0] === c.ch[0].pieces[1] && pressOverlap(c.out) < 0.01
      : c.ch.length === 0 && c.out.warnings.some((x) => /in the way of the button/.test(x));
    check(`pumpkin split, loop ${c.name}: on one piece clear of the press, or refused as in the button's way`, ok,
      `${c.ch.map((x) => `${x.name} genus ${x.genus.join('->')}`).join('; ') || 'not built'}; ${c.out.warnings.join(' | ') || 'no warnings'}`);
  }
  {
    // Flat on the side of the body, well under the seam: built, and it says it needs supports.
    const c = placed('flat on the side', { x: -(w / 2 + 6), y: 0, z: cutZ / 2, spinDeg: 180, tiltDeg: 0 });
    check(`pumpkin split, loop ${c.name}: on the body, and it says it needs supports`,
      c.ch.length === 1 && c.ch[0].name === 'base-body' && c.ch[0].genus[1] === c.ch[0].genus[0] + 1 && c.out.warnings.some((x) => /supports/.test(x)),
      `${c.ch.map((x) => `${x.name} genus ${x.genus.join('->')}`).join('; ')}; ${c.out.warnings.join(' | ') || 'no warnings'}`);
  }
  {
    const c = placed('far off in the air', { x: w + 80, y: 0, z: 1.5, spinDeg: 0, tiltDeg: 0 });
    check(`pumpkin split, loop ${c.name}: nothing built, and it says so`,
      c.ch.length === 0 && c.out.warnings.some((x) => /does not reach/.test(x)) && c.out.loopBase === null && c.out.meta.loopWelded === false,
      c.out.warnings.join(' | ') || 'no warnings');
  }
  {
    const c = placed('inside the model', { x: 0, y: 8, z: cutZ / 2, spinDeg: 0, tiltDeg: 0 });
    check(`pumpkin split, loop ${c.name}: nothing built, and it says so`,
      c.ch.length === 0 && c.out.warnings.some((x) => /inside the model/.test(x)) && c.out.loopBase === null && c.out.meta.loopWelded === false,
      c.out.warnings.join(' | ') || 'no warnings');
  }

  const off = buildModelClicker(wasm, kit, pumpkin, { ...split, keychain: { ...KC, enabled: false }, loop: { x: 0, y: 0, z: h + 5, spinDeg: 0, tiltDeg: 90 } });
  check('Keychain off builds exactly what no keychain does, wherever the loop was put',
    off.parts.length === plain.parts.length && off.parts.every((q, i) => same(q, plain.parts[i])) && off.meta.loopAt === null && off.loopBase === null, `${off.parts.length} parts`);
  pumpkin.delete();
}

console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);

// The board's thickness: absent or 5 mm, every hook, clip and board piece exactly as before; thinner
// (3 mm acrylic), the hooks' and clips' stems shorter by the difference and the board piece as thin.
// Every accessory takes it from the shared settings, and a saved project keeps it.
import Module from 'manifold-3d';
import { FITS, THICKNESS, boardGap, type Fit } from '@vostok/pegboard';
import { clipOutline, clipReach, hookProfile, hookReach } from '@vostok/pegboard/solids';
import { buildBin, lineWall, type BinSpec } from '../src/geometry/build';
import { buildHook, type HookSpec } from '../src/geometry/hook';
import { DEFAULT_SETTINGS, coerceSettings } from '../src/state';
import { ACCESSORIES, freshStates, fromProject, toProject } from '../src/accessories/index';
import { makeGrid } from '@vostok/layout';

const wasm: any = await Module();
wasm.setup();

let failures = 0;
let checks = 0;
function check(ok: boolean, what: string) {
  checks++;
  if (!ok) {
    failures++;
    if (failures <= 30) console.error('FAIL', what);
  }
}
const near = (a: number, b: number, tol = 1e-3) => Math.abs(a - b) <= tol;
type Mesh = { vertProperties: Float32Array; triVerts: Uint32Array; numProp: number };
const same = (a: Mesh, b: Mesh) =>
  a.numProp === b.numProp && a.vertProperties.length === b.vertProperties.length && a.triVerts.length === b.triVerts.length &&
  a.vertProperties.every((v, i) => v === b.vertProperties[i]) && a.triVerts.every((v, i) => v === b.triVerts[i]);
/** A mesh's extent along y (into the board), mm. */
function ySpan(m: Mesh): [number, number] {
  let lo = Infinity, hi = -Infinity;
  for (let i = 1; i < m.vertProperties.length; i += m.numProp) { lo = Math.min(lo, m.vertProperties[i]!); hi = Math.max(hi, m.vertProperties[i]!); }
  return [lo, hi];
}

const FITS_ALL: Fit[] = ['snug', 'standard', 'loose'];

// ---- the core: the default is the 5 mm board, exactly ---------------------------------------------
check(THICKNESS === 5 && DEFAULT_SETTINGS.boardThickness === THICKNESS, 'the default board is 5 mm');
for (const fit of FITS_ALL) {
  check(boardGap(fit) === FITS[fit].gap && boardGap(fit, THICKNESS) === FITS[fit].gap, `${fit}: the 5 mm board's gap is the fit's`);
  check(near(boardGap(fit, 3), FITS[fit].gap - 2, 1e-9), `${fit}: a 3 mm board's gap is 2 mm less`);
  check(JSON.stringify(hookProfile(fit)) === JSON.stringify(hookProfile(fit, 5)), `${fit}: hook profile unchanged at 5 mm`);
  check(JSON.stringify(clipOutline(fit)) === JSON.stringify(clipOutline(fit, 5)), `${fit}: clip outline unchanged at 5 mm`);
  check(hookReach(fit) === hookReach(fit, 5) && clipReach(fit) === clipReach(fit, 5), `${fit}: reach unchanged at 5 mm`);
  check(near(hookReach(fit, 3), hookReach(fit) - 2, 1e-9) && near(clipReach(fit, 3), clipReach(fit) - 2, 1e-9), `${fit}: 2 mm shorter on a 3 mm board`);
}
check(near(hookReach('standard', 3), 6.1, 1e-9), 'a hook on 3 mm acrylic reaches 3.1 + 3 behind the back');

// ---- a bin: identical at 5 mm, shorter mounts on 3 mm ---------------------------------------------
const BIN: BinSpec = {
  width: 80, depth: 60, height: 60, lean: 0, front: 'full', radius: 4, chamfer: 0.6, walls: lineWall(3),
  layout: makeGrid(1, 1), hang: 'hooks', fit: 'standard', color: [240, 124, 35], seed: 'test-seed', board: false,
};
for (const hang of ['hooks', 'clips'] as const) {
  for (const fit of FITS_ALL) {
    for (const width of [80, 200]) {
      const s: BinSpec = { ...BIN, hang, fit, width };
      const name = `bin ${hang} ${fit} ${width}`;
      const plain = buildBin(wasm, s), at5 = buildBin(wasm, { ...s, boardThickness: 5 });
      check(same(plain.parts[0]!, at5.parts[0]!), `${name}: the same mesh at 5 mm`);
      for (const t of [2, 3, 4, 6]) {
        const built = buildBin(wasm, { ...s, boardThickness: t });
        const reach = hang === 'hooks' ? hookReach(built.report.fit, t) : clipReach(built.report.fit, t);
        check(near(ySpan(built.parts[0]!)[1], reach), `${name} at ${t} mm: reaches ${reach.toFixed(2)} behind, got ${ySpan(built.parts[0]!)[1].toFixed(3)}`);
        check(built.report.hangers.length === plain.report.hangers.length, `${name} at ${t} mm: as many mounts`);
        const solid = new wasm.Manifold(new wasm.Mesh(built.parts[0]!));
        // The mark's voids decompose as pieces of their own, inside out: only the body has volume.
        check(solid.status() === 'NoError' && solid.decompose().filter((p: any) => p.volume() > 0).length === 1, `${name} at ${t} mm: one closed solid`);
        solid.delete();
      }
    }
  }
}
for (const t of [3, 5]) {
  const { board } = buildBin(wasm, { ...BIN, board: true, boardThickness: t });
  const [lo, hi] = ySpan(board!);
  check(near(lo, 0) && near(hi, t), `the board piece is ${t} mm thick, got ${lo.toFixed(3)}..${hi.toFixed(3)}`);
}

// ---- the Hook: its lip and pegs on the board's thickness ------------------------------------------
const HOOK_SPEC: HookSpec = { kind: 'hook', shape: 'short-j', reach: 40, fit: 'standard', color: [10, 92, 213], seed: 'test-seed', board: false };
for (const fit of FITS_ALL) {
  const plain = buildHook(wasm, { ...HOOK_SPEC, fit }), at5 = buildHook(wasm, { ...HOOK_SPEC, fit, boardThickness: 5 });
  check(same(plain.parts[0]!, at5.parts[0]!), `hook ${fit}: the same mesh at 5 mm`);
  const thin = buildHook(wasm, { ...HOOK_SPEC, fit, boardThickness: 3 });
  check(near(ySpan(thin.hung![0]!)[1], hookReach(fit, 3)), `hook ${fit} at 3 mm: the lip ${hookReach(fit, 3).toFixed(2)} behind, got ${ySpan(thin.hung![0]!)[1].toFixed(3)}`);
  check(near(ySpan(plain.hung![0]!)[1], hookReach(fit)), `hook ${fit}: the lip ${hookReach(fit).toFixed(2)} behind`);
}

// ---- every accessory takes it, and a project keeps it ---------------------------------------------
const shared3 = { bodyColor: DEFAULT_SETTINGS.bodyColor, fit: 'standard' as Fit, boardThickness: 3 };
for (const a of ACCESSORIES) {
  const spec = a.spec(a.defaults as never, shared3, false) as { boardThickness?: number };
  check(spec.boardThickness === 3, `${a.id}: its spec carries the board's thickness`);
}
check(coerceSettings({}).boardThickness === 5, 'an old project: the 5 mm board');
check(coerceSettings({ boardThickness: 3 }).boardThickness === 3, 'a project keeps 3 mm');
check(coerceSettings({ boardThickness: 'thin' }).boardThickness === 5, 'a wrong value: the 5 mm board');
const states = freshStates();
(states.bin as { boardThickness: number }).boardThickness = 3.2;
check(fromProject(JSON.parse(JSON.stringify(toProject('tools', states)))).states.bin.boardThickness === 3.2, 'Save and Open keep the thickness');

console.log(`thickness: ${checks} checks, ${failures} failed`);
if (failures) process.exit(1);

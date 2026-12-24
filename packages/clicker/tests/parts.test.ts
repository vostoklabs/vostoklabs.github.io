/*
  The parts every clicker is built from: the files, and what they are once loaded.

  - each file is the Clicker Generator's own, byte for byte: that app serves its copies from its
    own folder, so a part re-cut in one place has to be copied to the other;
  - the pocket, the post and the switch come out of the loader at the sizes and heights every
    clicker is built on;
  - each fit does what its number says;
  - a head from below, and the slot in its base, are the same for every clicker.

  Run: pnpm --filter @vostok/clicker test
*/
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import Module from 'manifold-3d';
import { readModel } from '@vostok/export/read';
import { ringsOf } from '@vostok/manifold';
import { ringBox } from '@vostok/shapes';
import { BLOCK_KEYCAPS, BLOCK_KEYCAP_IDS, BLOCK_TRAVEL_MM, MX_SEAT } from '../src/key-caps';
import { blockPocket, capBlank } from '../src/key-parts';
import { POCKET_FIT_PCT, TOP_FIT_MM } from '../src/fit';
import { SKIRT_MM, cutSlots, hollowHead } from '../src/head';
import { loadClickerParts, toKeycapAsset } from '../src/load';
import { SOCKET_FLOOR, movingPocket, postSolid, scope, socketCutter } from '../src/switch-kit';

const HERE = resolve(process.cwd());
const ASSETS = join(HERE, 'assets');
const CLICKER = resolve(HERE, '../../apps/clicker-generator/public/assets');

let failures = 0;
const check = (name: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  —  ${detail}` : ''}`);
  if (!ok) failures++;
};
const near = (a: number, b: number, by = 0.006) => Math.abs(a - b) <= by;

for (const [mine, theirs] of [['mx-socket.3mf', 'switch/mx/mx-socket.3mf'], ['mx-stem.3mf', 'switch/mx/mx-stem.3mf'], ['mx-switch.3mf', 'switch/mx/mx-switch.3mf'], ['standard.json', 'keycap.json'], ['low.json', 'keycaps/low.json'], ['thocky.json', 'keycaps/thocky.json']] as const) {
  // Text files may differ in line ends between two checkouts of the same file, never in content.
  const [a, b] = [join(ASSETS, mine), join(CLICKER, theirs)].map((p) => readFileSync(p));
  const same = mine.endsWith('.json') ? JSON.stringify(JSON.parse(a!.toString())) === JSON.stringify(JSON.parse(b!.toString())) : a!.equals(b!);
  check(`${mine} is the Clicker Generator's file`, same, `${a!.length} bytes`);
}

const wasm: any = await Module();
wasm.setup();
const mesh = (f: string) => readModel(readFileSync(join(ASSETS, f)), f);
const parts = loadClickerParts(wasm, { socket: mesh('mx-socket.3mf'), stem: mesh('mx-stem.3mf'), switch: mesh('mx-switch.3mf') });
const { kit } = parts;
const sc = scope();
/** The rings of a slice, widest first. */
const cut = (solid: any, z: number) => {
  const s = sc.keep(solid.slice(z)) as any;
  return (ringsOf(s) as [number, number][][]).map((r) => ringBox([r])).sort((a, b) => b.w - a.w);
};

const open = cut(kit.socket, -0.05)[0]!;
check('the pocket opens 13.86 wide, on its axis, its top on the plate', near(open.w, 13.86) && near(open.minX + open.maxX, 0) && near(kit.socket.boundingBox().max[2], 0), `${open.w.toFixed(3)} mm`);
check('…and is 7.85 deep', near(kit.socketBottom, -7.85), `${kit.socketBottom.toFixed(3)} mm`);

const post = cut(kit.stem, kit.postBottom + 1);
check('the post is 5.51 across with a 4.04 cross', near(post[0]!.w, 5.51, 0.01) && near(post[1]!.w, 4.04, 0.01), `${post[0]!.w.toFixed(3)}, ${post[1]!.w.toFixed(3)} mm`);
check('it stands on the slider, 6.30 over the plate', near(kit.postBottom, MX_SEAT.slider, 1e-6), `${kit.postBottom.toFixed(3)} mm`);

let tip = -Infinity;
let foot = Infinity;
for (let i = 2; i < parts.switchMesh.positions.length; i += 3) {
  tip = Math.max(tip, parts.switchMesh.positions[i]!);
  foot = Math.min(foot, parts.switchMesh.positions[i]!);
}
check('the switch of the picture is seated: its cross ends 10.00 over the plate, its pins end inside the pocket', near(tip, MX_SEAT.tip, 0.02) && foot > kit.socketBottom && foot < kit.socketBottom + 0.1, `${tip.toFixed(3)}, ${foot.toFixed(3)} mm`);

const cross = (mm: number) => cut(postSolid(wasm, sc, kit, mm).solid, kit.postBottom + 1)[1]!.w;
const [snug, stock, loose] = [TOP_FIT_MM.snugger, TOP_FIT_MM.standard, TOP_FIT_MM.looser].map(cross) as [number, number, number];
check('the cross is 4.14 as standard, and a step is 0.20 either way', near(stock, 4.14, 0.01) && near(stock - snug, 0.2, 0.01) && near(loose - stock, 0.2, 0.01), `${snug.toFixed(3)}, ${stock.toFixed(3)}, ${loose.toFixed(3)} mm`);
const pocket = (pct: number) => cut(socketCutter(sc, kit, pct), -0.05)[0]!.w;
check('a pocket step is 2 %, 0.28 across', near(pocket(POCKET_FIT_PCT.looser) - pocket(0), 0.277) && near(pocket(0) - pocket(POCKET_FIT_PCT.snugger), 0.277), `${pocket(-2).toFixed(3)}, ${pocket(0).toFixed(3)}, ${pocket(2).toFixed(3)} mm`);
const key = cut(blockPocket(wasm, kit.socket, 0, 0.27, (o) => sc.keep(o)), -0.05)[0]!;
check('a key\'s pocket opens 13.93 square', near(key.w, 13.93) && near(key.h, 13.93), `${key.w.toFixed(3)} × ${key.h.toFixed(3)} mm`);

const room = movingPocket(wasm, sc, kit, BLOCK_TRAVEL_MM).boundingBox();
check('a pressed button leaves the switch 0.4 all round, to the end of its travel', near(room.max[0], 7.384 + 0.4) && near(room.max[2], 6.2 + BLOCK_TRAVEL_MM), `${(2 * room.max[0]).toFixed(2)} mm wide, up to ${room.max[2].toFixed(2)}`);

// ---- the head from below, and the slot
const plate = (w: number, h: number) => sc.keep(wasm.CrossSection.square([w, h], true)) as any;
/** A flat face 2 thick on a post and a skirt, standing on z 0, as every head stands. */
const under = kit.postTop - kit.postBottom;
const stood = sc.keep(postSolid(wasm, sc, kit, TOP_FIT_MM.standard).solid.translate([0, 0, -kit.postBottom])) as any;
const headOf = (w: number, h: number, switches: { x: number; y: number }[]) => {
  const outline = plate(w, h);
  const face = sc.keep((sc.keep(outline.extrude(2)) as any).translate([0, 0, under])) as any;
  return hollowHead(wasm, (o) => sc.keep(o), { face, plate: outline, post: stood, switches, bottomZ: 0, undersideZ: under, topZ: under + 2 });
};
const wide = headOf(50, 30, [{ x: -10, y: 0 }, { x: 10, y: 0 }]);
const low = cut(wide.solid, 0.05);
const oneSolid = (s: any) => s.status() === 'NoError' && s.decompose().map((p: any) => sc.keep(p)).length === 1;
check('a head stands on its skirt and on a post for every switch, in one piece', oneSolid(wide.solid) && near(wide.solid.boundingBox().min[2], 0) && low.filter((r) => near(r.w, 5.51, 0.01)).length === 2, `${low.length} rings at the foot`);
check('its skirt is 1.4 thick all the way down, and hollow behind that', near((low[0]!.w - low[1]!.w) / 2, SKIRT_MM) && near(SKIRT_MM, 1.4) && near((low[0]!.h - low[1]!.h) / 2, SKIRT_MM), `${((low[0]!.w - low[1]!.w) / 2).toFixed(3)} mm`);
check('a head with room for its switch keeps its outline', wide.widenedMm2 < 1e-6 && near(wide.solid.boundingBox().max[0], 25) && near(wide.solid.boundingBox().max[1], 15));
const tight = headOf(50, 12, [{ x: 0, y: 0 }]);
check('one too narrow for it is made wider round the post, to the top', tight.widenedMm2 > 2 && near(tight.solid.boundingBox().max[1], 6 + SKIRT_MM) && near(cut(tight.solid, under + 1.95)[0]!.h, 12 + 2 * SKIRT_MM), `${tight.widenedMm2.toFixed(1)} mm²`);

const block = sc.keep((sc.keep(wasm.Manifold.cube([60, 30, SOCKET_FLOOR - kit.socketBottom + 5])) as any).translate([-30, -15, kit.socketBottom - SOCKET_FLOOR])) as any;
const well = sc.keep((sc.keep(wasm.Manifold.cube([56, 26, 10])) as any).translate([-28, -13, 0])) as any;
const base = sc.keep(block.subtract(well)) as any;
const socket = socketCutter(sc, kit, 0);
const cutOut = cutSlots((o) => sc.keep(o), base, socket, [{ x: -12, y: 0 }, { x: 12, y: 0, rotation: 90 }]) as any;
const gone = sc.keep(base.subtract(cutOut)) as any;
const bb = gone.boundingBox();
check('a slot is as deep as the measured socket, with 1.6 left under it', near(bb.max[2], 0) && near(bb.min[2], kit.socketBottom) && near(bb.min[2] - cutOut.boundingBox().min[2], 1.6), `${(-bb.min[2]).toFixed(3)} deep, ${(bb.min[2] - cutOut.boundingBox().min[2]).toFixed(3)} left`);
check('…and nothing else is taken from the base', near(gone.volume(), 2 * socket.volume(), 0.05), `${gone.volume().toFixed(2)} of ${(2 * socket.volume()).toFixed(2)} mm³`);
const mouths = cut(gone, -0.05);
check('…one under every switch, turned with it', mouths.length === 2 && mouths.some((r) => near(r.w, 13.864) && near(r.h, 13.838)) && mouths.some((r) => near(r.w, 13.838) && near(r.h, 13.864)), mouths.map((r) => `${r.w.toFixed(3)} × ${r.h.toFixed(3)}`).join(', '));

for (const id of BLOCK_KEYCAP_IDS) {
  const cap = toKeycapAsset(JSON.parse(readFileSync(join(ASSETS, `${id}.json`), 'utf8')))!;
  const solid = capBlank(wasm, cap, BLOCK_KEYCAPS[id].stemFitMm, (o) => sc.keep(o));
  const bb = solid.boundingBox();
  check(`the ${id} keycap is one closed solid of its own size`, solid.status() === 'NoError' && solid.decompose().map((s: any) => sc.keep(s)).length === 1 && near(bb.max[0] - bb.min[0], BLOCK_KEYCAPS[id].footMm, 0.01) && near(bb.max[2], BLOCK_KEYCAPS[id].topZ, 0.01), `${(bb.max[0] - bb.min[0]).toFixed(2)} wide, ${bb.max[2].toFixed(2)} tall`);
}
sc.free();

if (failures) {
  console.error(`\n${failures} failed`);
  process.exit(1);
}
console.log('\nclicker parts: all passed');

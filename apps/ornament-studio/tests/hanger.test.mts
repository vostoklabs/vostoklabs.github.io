// The hanger held to its rules, for every screw-in head, grip 8 and 10 mm, at every Fit:
//   - one closed solid, with the holes it is drawn with (genus);
//   - nothing flatter than 40° underneath but what is known and small: the Ring hole's crown, the
//     Star's knife edges and string hole. The newer heads have none at all above the grip;
//   - the grip: Ø 16 at its teeth, its 20 flutes cut, its top chamfered; and the stub, seat and
//     grip the same solid under every head as under the Ring (the tested thread, unchanged);
//   - the root: the section just above the grip, where plate A's loop snapped;
//   - the string hole: a string of its size passes through, a ribbon's Ø 3.5 or more;
//   - screwed into a real neck (Classic 70 at every Fit; Classic and Tree at 50, 70 and 120):
//     home without touching it, and 0.1 mm further hits the seat;
//   - it fits the hanger's plate: within Ø 32 and 45 mm tall (the Plates view stands it 24 mm
//     beyond the body);
//   - the tiles: every head, Ring first; no ridge unless asked; no heap growth.
// The finials printed with the bauble (the Built-in loop, the Hole's knob) and the hanger types
// are tops.test.mts.
//
// Run from apps/ornament-studio:
//   npx esbuild tests/hanger.test.mts --bundle --platform=node --format=esm --external:manifold-3d --outfile=node_modules/.cache/hanger.test.mjs --log-level=error && node node_modules/.cache/hanger.test.mjs
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { captureHeaps, heapInUse } from '../../../packages/laser/tests/heap-probe.mjs';
import { bodyMesh, bodyOutline, bodySolid, THREAD, threadBore, type BodyStyle } from '@vostok/turned';
import { buildHanger, collarTop, gripBottom, HANGER, HANGER_HEADS, stringHole, type HangerHead } from '../src/geometry/hanger';
import { HANGER_TILES } from '../src/state';
import { flatUndersideArea, hangerKnownFlat } from './plates/plate-lib.mjs';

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

/** Area of the solid's horizontal section at height z, mm², and its extent across. */
function section(m: any, z: number): { area: number; across: number } {
  const cs = m.slice(z);
  const area = cs.area();
  const b = cs.bounds();
  cs.delete();
  return { area, across: Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1]) };
}

/** Downward faces flatter than `limitDeg` with any corner above `z`, mm². */
function flatAbove(m: any, z: number, limitDeg = 40): number {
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

/** The farthest any vertex is from the axis, mm. */
function reach(m: any): number {
  const mesh = m.getMesh();
  let r = 0;
  for (let i = 0; i < mesh.vertProperties.length; i += mesh.numProp) r = Math.max(r, Math.hypot(mesh.vertProperties[i], mesh.vertProperties[i + 1]));
  return r;
}

/** A rod of radius r along x or y through (0, 0, z), `length` long: a string through a hole. */
function rod(axis: 'x' | 'y', z: number, r: number, length: number): any {
  const c = wasm.Manifold.cylinder(length, r, r, 48);
  const centred = c.translate([0, 0, -length / 2]);
  const turned = centred.rotate(axis === 'x' ? [0, 90, 0] : [90, 0, 0]);
  const out = turned.translate([0, 0, z]);
  for (const m of [c, centred, turned]) m.delete();
  return out;
}

/** Everything under height z, as a solid. */
function below(m: any, z: number): any {
  const box = wasm.Manifold.cube([100, 100, z + 10]);
  const placed = box.translate([-50, -50, -10]);
  const out = m.intersect(placed);
  box.delete();
  placed.delete();
  return out;
}

/** The hanger screwed home in `body` (stub tip lifted, the helix lined up), and 0.1 mm further. */
function seatIn(h: any, body: any, height: number, fit: number): { cut: number; past: number } {
  const lift = height - THREAD.boreLeadIn - (THREAD.depth + fit) - HANGER.stubLength;
  const turned = h.rotate([0, 0, (360 * lift) / THREAD.pitch]);
  const home = turned.translate([0, 0, lift]);
  const hit = home.intersect(body);
  const past = turned.translate([0, 0, lift - 0.1]);
  const hit2 = past.intersect(body);
  const out = { cut: hit.volume(), past: hit2.volume() };
  for (const x of [turned, home, hit, past, hit2]) x.delete();
  return out;
}

/** A body as the app builds it (coarse, smooth): with the thread's bore, or none. */
function bodyOf(style: BodyStyle, size: number, thread: boolean): { solid: any; outline: ReturnType<typeof bodyOutline> } {
  const outline = bodyOutline({ style, size });
  const raw = bodySolid(wasm, bodyMesh(outline, 'coarse'));
  if (!thread) return { solid: raw, outline };
  const bore = threadBore(wasm, { from: outline.threadFrom, to: outline.height });
  const solid = raw.subtract(bore);
  raw.delete();
  bore.delete();
  return { solid, outline };
}

// The holes each head is drawn with: its string hole, and for the Star the two loops its lower
// points make standing on the grip either side of the post.
const GENUS: Record<HangerHead, number> = { ring: 1, star: 3, ball: 1, bar: 1, cushion: 1, scalloped: 1 };
/** The smallest section just above the grip, mm²: the Ring's with its web (plate A's snapped
 *  loop had ≈ 24), the Star's post and points (printed, held), the rest at least 30. */
const ROOT_MIN: Record<HangerHead, number> = { ring: 7.9 * 3.6 * 1.25, star: 12, ball: 30, bar: 30, cushion: 30, scalloped: 30 };
const OLD = new Set<HangerHead>(['ring', 'star']);

// The neck: a real Classic 70 with its bore.
const t0 = performance.now();
const lap = (what: string) => process.env.VERBOSE && console.log(`${what}: ${((performance.now() - t0) / 1000).toFixed(1)} s`);
const classic70 = bodyOf('classic', 70, true);
const R = HANGER.collarRadius;
const { count, width, floor, depth } = HANGER.knurl;
const fluteArea = ((width + floor) / 2) * depth;
const rows: string[] = [];
/** The Ring's stub, seat and grip at each grip and Fit: every head must stand on the same. */
const base = new Map<string, any>();
const hangers = new Map<HangerHead, any>();

for (const head of HANGER_HEADS)
  for (const grip of [8, 10])
    for (const fit of [0.25, 0.35, 0.45]) {
      const tag = `${head} grip ${grip} fit ${fit}`;
      const h = buildHanger(wasm, { head, fit, grip });
      check(h.status() === 'NoError' && h.genus() === GENUS[head], `${tag}: one closed solid with ${GENUS[head]} hole(s) (genus ${h.genus()})`);
      const z0 = gripBottom(fit);
      const top = collarTop(fit, grip);

      // Undersides: only the known, small ones.
      const flat = flatUndersideArea(h, 40);
      if (OLD.has(head)) {
        const allowed = hangerKnownFlat(head as 'ring' | 'star', HANGER);
        check(flat < allowed * 1.1, `${tag}: nothing flatter than 40° underneath but the known (${flat.toFixed(2)} mm², allowed ${allowed.toFixed(2)})`);
      } else {
        const above = flatAbove(h, top);
        check(above < 1e-3, `${tag}: nothing above the grip flatter than 40° underneath (${above.toFixed(4)} mm²)`);
        // The rest is the grip's own: hairline slivers where it meets the seat cone, under every head.
        check(flat < 0.1, `${tag}: nothing flatter than 40° underneath anywhere (${flat.toFixed(3)} mm², the grip's slivers)`);
      }

      // The grip: Ø 16 at its teeth, the flutes cut out of it, the top chamfered.
      const mid = section(h, (z0 + top) / 2);
      const full = Math.PI * R * R;
      check(Math.abs(mid.across - 2 * R) < 0.05, `${tag}: grip Ø ${mid.across.toFixed(2)} at its middle`);
      const cut = full - mid.area;
      check(Math.abs(cut - count * fluteArea) < count * fluteArea * 0.1, `${tag}: ${count} flutes cut (${cut.toFixed(1)} mm² of ${(count * fluteArea).toFixed(1)})`);
      const nearTop = section(h, top - 0.1);
      check(nearTop.across < 2 * R - 0.1, `${tag}: the top edge is chamfered (Ø ${nearTop.across.toFixed(2)} 0.1 below the top)`);

      // Under the grip's chamfer, the hanger is the Ring's: the same stub, thread, seat and grip.
      // (The Star's lower points stand into the chamfer, as plate A printed them.) Solid for
      // solid at the product's grip and Fit; by volume at the others.
      const under = below(h, top - 0.7);
      const key = `${grip}:${fit}`;
      if (head === 'ring') base.set(key, under);
      else {
        const ref = base.get(key)!;
        if (grip === HANGER.grip && fit === 0.35) {
          const a = under.subtract(ref);
          const b = ref.subtract(under);
          const diff = a.volume() + b.volume();
          check(diff < 0.01, `${tag}: stub, thread, seat and grip the Ring's own, solid for solid (${diff.toFixed(4)} mm³ apart)`);
          a.delete();
          b.delete();
        } else {
          const diff = Math.abs(under.volume() - ref.volume());
          check(diff < 0.005, `${tag}: stub, thread, seat and grip the Ring's own volume (${diff.toFixed(4)} mm³ apart)`);
        }
        under.delete();
      }

      // The root: the section just above the grip.
      const root = section(h, top + 0.4);
      check(root.area > ROOT_MIN[head], `${tag}: the root is ${root.area.toFixed(1)} mm² just above the grip (at least ${ROOT_MIN[head].toFixed(1)})`);

      // The string hole: a string of its size passes, and a ribbon's Ø 3.5 or more.
      const s = stringHole(head, top);
      const string = rod(s.axis, s.z, s.r - 0.05, 60);
      const touch = string.intersect(h);
      check(touch.volume() < 0.01 && 2 * s.r >= 3.5, `${tag}: a Ø ${(2 * s.r - 0.1).toFixed(1)} string passes through along ${s.axis} (${touch.volume().toFixed(3)} mm³ in the way)`);
      string.delete();
      touch.delete();

      // Fits the hanger plate, clear of the body in the Plates view.
      const bb = h.boundingBox();
      check(reach(h) <= 16 && bb.max[2] <= 45 && bb.min[2] > -1e-6, `${tag}: within Ø ${(2 * reach(h)).toFixed(1)} and ${bb.max[2].toFixed(1)} mm tall, standing on z = 0`);

      // Screwed into the neck: the seat cone on the bore's lead-in, the helix lined up. Every head
      // at the product's grip; the Ring and the Star at plate A2's 10 mm too, as they were tested.
      if (grip === HANGER.grip || OLD.has(head)) {
        const seat = seatIn(h, classic70.solid, classic70.outline.height, fit);
        check(seat.cut < 0.05, `${tag}: screwed home without cutting the neck (${seat.cut.toFixed(3)} mm³)`);
        check(seat.past > 0.01, `${tag}: 0.1 mm further hits the seat: it is the stop (${seat.past.toFixed(2)} mm³)`);
      }

      if (grip === 8 && fit === 0.35) {
        rows.push(`${head.padEnd(9)} ${(h.volume() * 1.24e-3).toFixed(2)} g, ${bb.max[2].toFixed(1)} mm tall (head ${(bb.max[2] - top).toFixed(1)} over the grip), Ø ${(2 * reach(h)).toFixed(1)}, root ${root.area.toFixed(1)} mm²`);
        hangers.set(head, h);
      } else h.delete();
    }
for (const b of base.values()) b.delete();
classic70.solid.delete();
lap('heads');

// Screwed home on the round Classic and the Tree's tapered top, small to large: every head (the
// Classic 70 is above, at every Fit).
for (const style of ['classic', 'tree'] as BodyStyle[])
  for (const size of [50, 70, 120]) {
    if (style === 'classic' && size === 70) continue;
    const b = bodyOf(style, size, true);
    for (const head of HANGER_HEADS) {
      const seat = seatIn(hangers.get(head)!, b.solid, b.outline.height, 0.35);
      check(seat.cut < 0.05 && seat.past > 0.01, `${head} on ${style} ${size}: home touching nothing (${seat.cut.toFixed(3)} mm³), 0.1 further on the seat (${seat.past.toFixed(2)} mm³)`);
    }
    b.solid.delete();
  }
for (const h of hangers.values()) h.delete();
lap('seated on six bodies');

// The Hole is no hanger (its string goes through the body's knob: tops.test.mts): asking for one
// says so.
{
  let threw = false;
  try {
    buildHanger(wasm, { head: 'hole' as HangerHead, fit: 0.35 }).delete();
  } catch {
    threw = true;
  }
  check(threw, 'buildHanger refuses the Hole (it has no hanger: a string through the knob instead)');
}

// The tiles: every head once, the Ring (the default) first. The Hole is a hanger type now, beside
// Screw-in (`HANGER_TYPE_TILES`, tops.test.mts).
{
  const values = HANGER_TILES.map((t) => t.value);
  check(values[0] === 'ring', 'the Ring is the first tile');
  check(HANGER_HEADS.every((h) => values.includes(h)) && values.length === HANGER_HEADS.length, `a tile for every head (${values.join(', ')})`);
  const labels = HANGER_TILES.map((t) => t.label);
  check(new Set(labels).size === labels.length && labels.every((l) => /^[A-Z][a-z]+( [a-z]+)?$/.test(l)), `labels short and distinct (${labels.join(', ')})`);
}

// No ridge unless asked: the default is the plain thread.
{
  const plain = buildHanger(wasm, { head: 'ring', fit: 0.35 });
  const off = buildHanger(wasm, { head: 'ring', fit: 0.35, ridge: false });
  const on = buildHanger(wasm, { head: 'ring', fit: 0.35, ridge: true });
  check(Math.abs(plain.volume() - off.volume()) < 1e-6, 'no ridge by default');
  check(on.volume() > off.volume() + 1, `the ridge, when asked, adds plastic (${(on.volume() - off.volume()).toFixed(1)} mm³)`);
  for (const x of [plain, off, on]) x.delete();
}

// No heap growth.
{
  const round = () => {
    for (const head of HANGER_HEADS) buildHanger(wasm, { head, fit: 0.35 }).delete();
  };
  round();
  const before = heapInUse(heap);
  for (let i = 0; i < 3; i++) round();
  const grew = heapInUse(heap) - before;
  check(grew < 4096, `no heap growth over 3 rounds of every head (${grew} bytes)`);
}

console.log(rows.join('\n'));
console.log(`\nhanger: ${checks - failures}/${checks} checks passed`);
if (failures) process.exit(1);

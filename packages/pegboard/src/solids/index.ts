// The solids that hang a module on the board, built with manifold-3d from the lattice core's
// numbers. Module frame: x across, z up, the module's back face at y = 0 and the board behind it in
// +y. Everything made goes through `keep`, so the caller's scope frees it.
import { csOf, extrude, type Keep } from '@vostok/manifold';
import { prng } from '@vostok/watermark';
import { CLIP, CORNER_RADIUS, DIAGONAL_HEIGHT, FITS, MIN_CLIPS, boardGap, PITCH, SLOT, THICKNESS, clipFloorHeight, fitFor, fitsLattice, hangOptions, placeClips, placeGrid, placeHooks, slotsIn, spotsIn, type BackBox, type Clip, type Fit, type HangCount } from '../index';

type Pt = [number, number];
export type RGB = [number, number, number];
/** How a module hangs: snap-in clips, or hooks built into it. */
export type Hang = 'clips' | 'hooks';

/** A solid's mesh, ready to send out of the worker. */
export interface MeshOut {
  name: string;
  numProp: number;
  vertProperties: Float32Array;
  triVerts: Uint32Array;
  color: RGB;
}
export function meshOut(solid: any, name: string, color: RGB): MeshOut {
  const m = solid.getMesh();
  return { name, numProp: m.numProp, vertProperties: m.vertProperties, triVerts: m.triVerts, color };
}

/** A rectangle with its two FRONT corners rounded (the back stays square, flat on the board):
 *  x0..x1 across, front at yf, back at yb, counter-clockwise. */
export function frontRounded(x0: number, x1: number, yf: number, yb: number, r: number): Pt[] {
  const rr = Math.max(0, Math.min(r, (x1 - x0) / 2 - 0.01, yb - yf - 0.01));
  if (rr < 0.05) return [[x0, yf], [x1, yf], [x1, yb], [x0, yb]];
  const pts: Pt[] = [];
  const arc = (cx: number, cy: number, a0: number, a1: number) => {
    const n = Math.max(4, Math.ceil(rr * 1.5));
    for (let i = 0; i <= n; i++) {
      const a = a0 + ((a1 - a0) * i) / n;
      pts.push([cx + rr * Math.cos(a), cy + rr * Math.sin(a)]);
    }
  };
  arc(x0 + rr, yf + rr, Math.PI, 1.5 * Math.PI);
  arc(x1 - rr, yf + rr, 1.5 * Math.PI, 2 * Math.PI);
  pts.push([x1, yb], [x0, yb]);
  return pts;
}

/** A back plate standing on the bed: `width` across (centred), `height` tall, `thick` in front of
 *  y = 0, its back flat for the board and its front corners rounded. */
export function backPlate(wasm: any, keep: Keep, width: number, height: number, thick: number, r = 1.5): any {
  return keep(extrude(wasm, keep(csOf(wasm, frontRounded(-width / 2, width / 2, -thick, 0, r))), height));
}

/** A clip's two prongs: each this thick, this far apart. */
export const PRONG = { t: 1.5, gap: 1.9 } as const;
/** How far a clip's root reaches into the module's back, so the union is one solid. */
const ROOT = 0.5;
/** The barb's straight run at full width, between its 45° shoulder and its 45° lead-in. */
const FLAT = 1.6;

/** One clip seen from above (x across, y into the board), its two prongs mirrored about x = 0. The
 *  stem fills the board's thickness (the fit's gap); the barb starts behind it, so its shoulder
 *  pulls the module against the board. `thickness`: the board's, mm. */
export function clipOutline(fit: Fit, thickness: number = THICKNESS): Pt[][] {
  const gap = boardGap(fit, thickness), { barb } = FITS[fit];
  const x0 = PRONG.gap / 2, x1 = x0 + PRONG.t, xb = Math.max(x1, barb / 2), s = xb - x1;
  const right: Pt[] = [[x0, -ROOT], [x1, -ROOT], [x1, gap], [xb, gap + s], [xb, gap + s + FLAT], [x1, gap + 2 * s + FLAT], [x0, gap + 2 * s + FLAT]];
  const left = right.map(([x, y]): Pt => [-x, y]).reverse();
  return [right, left];
}

/** How far a clip reaches behind the module's back face, mm. */
export const clipReach = (fit: Fit, thickness: number = THICKNESS): number => {
  const gap = boardGap(fit, thickness), { barb } = FITS[fit];
  return gap + 2 * Math.max(0, barb / 2 - (PRONG.gap / 2 + PRONG.t)) + FLAT;
};

/** A cross-section drawn in the y-z plane (side view) and run `w` along x, centred on x = 0. */
export function sidewaysSection(wasm: any, keep: Keep, cs: any, w: number): any {
  const solid = keep(extrude(wasm, cs, w));
  // (a, b, c) -> (x = c, y = a, z = b): a turn, so the outline keeps its winding.
  return keep(keep(solid.transform([0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 1])).translate([-w / 2, 0, 0]));
}

/** A prism drawn in the y-z plane (side view) and run `w` along x, centred on x = 0. */
function sideways(wasm: any, keep: Keep, ring: Pt[], w: number): any {
  return sidewaysSection(wasm, keep, keep(csOf(wasm, ring)), w);
}

/** Everything under the 45° plane z = y, out to `reach`: the underside a clip or hook above the bed
 *  needs to print without support. */
function underside(wasm: any, keep: Keep, reach: number): any {
  const r = reach + 2;
  return sideways(wasm, keep, [[-ROOT - 1, -ROOT - 1], [r, -ROOT - 1], [r, r]], 20);
}

/** Snap-in clips at the engine's places: each 12 mm tall at the wall, the lowest row standing on the
 *  bed, every one above it with a 45° underside. Null for no clips. */
export function clipsSolid(wasm: any, keep: Keep, clips: readonly Clip[], fit: Fit, thickness: number = THICKNESS): any | null {
  if (!clips.length) return null;
  const one = keep(extrude(wasm, keep(csOf(wasm, clipOutline(fit, thickness))), CLIP.h));
  const lifted = keep(one.subtract(underside(wasm, keep, clipReach(fit, thickness))));
  const placed = clips.map((c) => keep((c.v > 1e-9 ? lifted : one).translate([c.u, 0, c.v])));
  return placed.length === 1 ? placed[0] : keep(wasm.Manifold.union(placed));
}

/** A built-in hook: a stem through the slot that rests on its bottom edge, and a lip that drops
 *  behind the board. Under 15 mm all told, so it goes in through the slot. */
export const HOOK = { w: 4.6, stem: 5, drop: 8, lip: 3 } as const;
/** How far a hook reaches behind the module's back face, mm. */
export const hookReach = (fit: Fit, thickness: number = THICKNESS): number => boardGap(fit, thickness) + HOOK.lip;
/** A hook's foot to the middle of the slot it hangs in: the stem rests on the slot's bottom end. */
export const HOOK_SLOT_ABOVE_FOOT = HOOK.drop + SLOT.h / 2;

/** One built-in hook seen from the side (y into the board, z up), its lip's foot at z = 0. Its stem
 *  spans a board `thickness` mm thick. */
export function hookProfile(fit: Fit, thickness: number = THICKNESS): Pt[] {
  const g = boardGap(fit, thickness), { stem, drop, lip } = HOOK;
  return [[-ROOT, drop], [g, drop], [g, 0], [g + lip, 0], [g + lip, drop + stem], [-ROOT, drop + stem]];
}

/** Built-in hooks at the given places, each with its lip's foot at the place's foot. One on the bed
 *  prints as it stands; the lip of one above the bed starts in the air, so it needs the slicer's
 *  supports. */
export function hooksSolid(wasm: any, keep: Keep, hooks: readonly Clip[], fit: Fit, thickness: number = THICKNESS): any | null {
  if (!hooks.length) return null;
  const one = sideways(wasm, keep, hookProfile(fit, thickness), HOOK.w);
  const placed = hooks.map((h) => keep(one.translate([h.u, 0, h.v])));
  return placed.length === 1 ? placed[0] : keep(wasm.Manifold.union(placed));
}

/** Where the clips or hooks go on a back `back` mm tall, bottom row first: `u` across, `v` the bottom
 *  of the root, which is the bottom end of its slot. A hook's lip stands at least on the bed, its
 *  root `HOOK.drop` above it, and the whole set of hooks stands as high as the back goes, every hook
 *  resting in its slot together. `count` is a chosen count (`placeGrid`); absent, the engine's. */
export function hangersOf(width: number, back: number, hang: Hang, count?: HangCount | null): Clip[] {
  return hangersIn(width, 0, back, hang, count);
}

/** The engine's own mounts on a back `width` wide (centred on u = 0) that runs from `v0` to `v1` up
 *  from the bed. Clips: the lowest row as low as the back goes. Hooks hang by their lips, so the
 *  load is best carried high: the whole set lifted until the top row's root meets the top of the
 *  back, the lowest lip never below the bed. `hangersOf` is the back that starts on the bed. */
export function hangersIn(width: number, v0: number, v1: number, hang: Hang, count?: HangCount | null): Clip[] {
  const base = Math.max(v0, hang === 'hooks' ? HOOK.drop : 0);
  const p = count ? placeGrid(width, v1 - base, count.across, count.rows) : hang === 'hooks' ? placeHooks(width, v1 - base) : placeClips(width, v1 - base);
  const top = Math.max(...p.clips.map((c) => c.v));
  const lift = hang === 'hooks' && p.clips.length ? Math.max(0, v1 - base - CLIP.h - top) : 0;
  return p.clips.map((c) => ({ u: c.u, v: +(c.v + base + lift).toFixed(6) }));
}

/** A back mounts can go on: the stretch it covers (module frame, mm), and for one that is not a
 *  rectangle (a model's flat side), whether a root fits whole at a spot. */
export interface Back extends BackBox {
  fits?: (c: Clip) => boolean;
}

/** Whether a mount's root fits at a spot: inside the back, and a hook's lip not below the bed. */
export function fitsBack(back: Back, hang: Hang, c: Clip): boolean {
  const e = 1e-9;
  return (
    c.u - CLIP.w / 2 >= back.u0 - e && c.u + CLIP.w / 2 <= back.u1 + e && c.v >= back.v0 - e && c.v + CLIP.h <= back.v1 + e &&
    (hang !== 'hooks' || c.v - HOOK.drop >= -e) &&
    (!back.fits || back.fits(c))
  );
}

/** How far the whole set of mounts can slide each way across and up the back, mm: half a column,
 *  a row up or down. */
export const SHIFT_RANGE = 20;

/** Where the customer put the mounts: the spots they picked (module frame, before the slide; null
 *  for the engine's own), and how far the whole set slides across and up the back, mm. */
export interface Placing {
  at?: readonly Clip[] | null;
  shift?: readonly [number, number];
}

/** The mounts a back carries, and where another one would fit. */
export interface Mounts {
  /** Built: bottom row first, left to right. */
  hangers: Clip[];
  /** Free spots on the same lattice: what the customer can press to add one. */
  spots: Clip[];
}

const spotKey = (c: Clip) => `${Math.round(c.u * 1000)},${Math.round(c.v * 1000)}`;
const bottomFirst = (a: Clip, b: Clip) => a.v - b.v || a.u - b.u;

/**
 * The mounts on a back and the free spots beside them. The engine's own (`count`, or Auto), or the
 * spots the customer picked; then the whole set slid by `shift`, every mount that slides off the
 * back left out. The free spots are the lattice the mounts are on, wherever a root fits.
 *
 * Unpicked and unslid, the mounts are exactly the engine's (`hangersIn`). A back that is not a
 * rectangle may turn the engine's spots down: then it hangs by its two lowest free ones.
 */
export function placeMounts(back: Back, hang: Hang, count?: HangCount | null, p: Placing = {}): Mounts {
  const [du, dv] = p.shift ?? [0, 0];
  const mid = (back.u0 + back.u1) / 2;
  const auto = hangersIn(back.u1 - back.u0, back.v0, back.v1, hang, count).map((c) => ({ u: c.u + mid, v: c.v }));
  const fits = (c: Clip) => fitsBack(back, hang, c);
  // A picked spot off the lattice of the first one cannot hang with it: a file edited by hand.
  const picked = p.at ? p.at.filter((c, i, all) => i === 0 || fitsLattice(c.u - all[0]!.u, c.v - all[0]!.v)) : null;
  const moved = (picked ?? auto).map((c) => ({ u: c.u + du, v: c.v + dv }));
  const untouched = !picked && du === 0 && dv === 0 && !back.fits;
  const seen = new Set<string>();
  let hangers = (untouched ? moved : moved.filter(fits)).filter((c) => !seen.has(spotKey(c)) && !!seen.add(spotKey(c))).sort(bottomFirst);
  const first = auto[0]!;
  const anchor = moved[0] ?? { u: first.u + du, v: first.v + dv };
  const free = spotsIn(anchor, back, CLIP, fits);
  // Auto on a back that turned the engine's spots down: never fewer than two mounts while two fit.
  // None left: the lowest row's two ends. One left: the free spot farthest from it.
  if (!picked && du === 0 && dv === 0 && hangers.length < MIN_CLIPS) {
    const have = new Set(hangers.map(spotKey));
    const pool = free.filter((c) => !have.has(spotKey(c)));
    if (!hangers.length && pool.length) {
      const low = pool.filter((c) => Math.abs(c.v - pool[0]!.v) < 1e-6);
      hangers = low.length > 1 ? [low[0]!, low[low.length - 1]!] : [pool[0]!];
    }
    const h0 = hangers[0];
    if (h0 && hangers.length === 1) {
      const far = pool.filter((c) => spotKey(c) !== spotKey(h0)).sort((a, b) => Math.hypot(b.u - h0.u, b.v - h0.v) - Math.hypot(a.u - h0.u, a.v - h0.v))[0];
      if (far) hangers = [h0, far].sort(bottomFirst);
    }
  }
  const taken = new Set(hangers.map(spotKey));
  return { hangers, spots: free.filter((c) => !taken.has(spotKey(c))) };
}

/** One mount at a spot of (0, 0), for the screen: a free spot drawn see-through where the customer
 *  can add one. Placed by moving it to the spot. */
export function mountAt(wasm: any, keep: Keep, hang: Hang, fit: Fit, thickness: number = THICKNESS): any {
  return hang === 'hooks' ? hooksSolid(wasm, keep, [{ u: 0, v: -HOOK.drop }], fit, thickness) : clipsSolid(wasm, keep, [{ u: 0, v: 0 }], fit, thickness);
}

/** What a back this size can carry: the core's `hangOptions` on the room it gives. */
export const hangOptionsFor = (width: number, back: number, hang: Hang) => hangOptions(width, back - (hang === 'hooks' ? HOOK.drop : 0));

/** The lowest height that still takes two clips or hooks at this width, mm (0: any height does). A
 *  narrow part needs the diagonal pair; with hooks that stands `HOOK.drop` higher, and a hook is
 *  13 mm tall all told. */
export function heightFloorOf(width: number, hang: Hang): number {
  const pair = clipFloorHeight(width);
  if (hang === 'clips') return pair;
  return Math.max(HOOK.drop + HOOK.stem, pair ? pair + HOOK.drop : 0);
}

/** The smallest back that carries this count, mm: a column per 40 mm across, rows 40 apart up it, the
 *  1 x 1 count being the diagonal pair (20 across, 20 up). For a part whose back is sized by what
 *  hangs it, not the other way round. */
export function backForCount(count: HangCount, hang: Hang): { width: number; height: number } {
  const lift = hang === 'hooks' ? HOOK.drop : 0;
  const diagonal = count.across === 1 && count.rows === 1;
  const width = diagonal ? 30 : count.across === 1 ? 14 : (count.across - 1) * PITCH + 20;
  const height = lift + (diagonal ? DIAGONAL_HEIGHT : (count.rows - 1) * PITCH + CLIP.h);
  return { width, height };
}

/** Grow the mounts out of a module's back. Many clips are hard to press in together, so the fit eases
 *  a step at four or more; a hook only drops into its slot. `thickness`: the board's, mm. */
export function mountsOn(wasm: any, keep: Keep, body: any, hangers: readonly Clip[], hang: Hang, fit: Fit, thickness: number = THICKNESS) {
  const hookAt = hang === 'hooks' ? hangers : [];
  const clipAt = hang === 'hooks' ? [] : hangers;
  const eased = fitFor(fit, clipAt.length);
  const hooks = hooksSolid(wasm, keep, hookAt.map((h) => ({ u: h.u, v: h.v - HOOK.drop })), eased.fit, thickness);
  const clips = clipsSolid(wasm, keep, clipAt, eased.fit, thickness);
  let out = body;
  for (const part of [hooks, clips]) if (part) out = keep(out.add(part));
  return {
    body: out,
    fit: eased.fit,
    loosened: eased.loosened,
    hooks: hookAt.length,
    clips: clipAt.length,
    /** How far they reach behind the back, mm. */
    reach: Math.max(hookAt.length ? hookReach(eased.fit, thickness) : 0, clipAt.length ? clipReach(eased.fit, thickness) : 0),
    /** A hook's lip above the bed starts in the air. */
    supports: hookAt.some((h) => h.v - HOOK.drop > 1e-9),
  };
}

/** Where the mark goes on a back: a stretch across clear of every root, the full height; or, on a
 *  back too narrow for that, a band up it between the rows, the full width. Null if neither. */
export function markZone(width: number, height: number, margin: number, hangers: readonly Clip[]): { u: [number, number]; v: [number, number] } | null {
  const lo = -width / 2 + margin + 1.2, hi = width / 2 - margin - 1.2;
  const blocked = [...new Set(hangers.map((h) => h.u))].sort((a, b) => a - b).map((u) => [u - 4.5, u + 4.5] as const);
  let best: [number, number] | null = null;
  let at = lo;
  for (const [a, b] of [...blocked, [hi, hi] as const]) {
    const end = Math.min(a, hi);
    if (end - at > (best ? best[1] - best[0] : 2)) best = [at, end];
    at = Math.max(at, b);
  }
  if (best && height > 6) return { u: best, v: [2, height - 2] };
  if (hi - lo < 1) return null;
  // Between the rows: every root is 12 mm tall from its `v`.
  const rows = [...new Set(hangers.map((h) => h.v))].sort((a, b) => a - b);
  let band: [number, number] | null = null;
  let from = 2;
  for (const v of [...rows, height - 1]) {
    const end = v - 1.5;
    if (end - from > (band ? band[1] - band[0] : 2)) band = [from, end];
    from = Math.max(from, v + CLIP.h + 1.5);
  }
  return band ? { u: [lo, hi], v: band } : null;
}

/** The covert mark: seven sub-millimetre voids, the same for the same seed, buried in the middle of a
 *  plate `thick` mm thick behind y = 0, in the zone given. The body back, and how many there are. */
export function markVoids(wasm: any, keep: Keep, body: any, seed: string, thick: number, zone: { u: readonly [number, number]; v: readonly [number, number] }) {
  const rnd = prng(seed);
  const spheres: any[] = [];
  for (let i = 0; i < 7; i++) {
    const d = 0.5 + rnd() * 0.2;
    const y = -thick / 2 + (rnd() - 0.5) * Math.max(0, thick - 2 * d - 1.2);
    spheres.push(keep(keep(wasm.Manifold.sphere(d / 2, 10)).translate([zone.u[0] + rnd() * (zone.u[1] - zone.u[0]), y, zone.v[0] + rnd() * (zone.v[1] - zone.v[0])])));
  }
  return { body: keep(body.subtract(keep(wasm.Manifold.union(spheres)))), voids: spheres.length };
}

const BOARD_RGB: RGB = [236, 235, 230];

/** The piece of board behind a module, for the screen: whole slots only, `beyond` mm past the module
 *  on each side, its edges between slot rows and columns. The first clip's slot is a slot of the store
 *  boards' lattice, so every clip lands in a real one. */
export function boardPiece(wasm: any, keep: Keep, W: number, H: number, depth: number, hangers: readonly Clip[], beyond = 2 * PITCH, thickness: number = THICKNESS): MeshOut {
  const c0 = hangers[0] ?? { u: 0, v: 0 };
  // A clip's or a hook's root rests on the bottom end of its slot.
  const above = SLOT.h / 2;
  // Board frame (x right, y down) to module frame (x across, z up): the first clip's slot at (280, 300).
  const AX = 280, AY = 300;
  const toX = (bx: number) => bx - AX + c0.u, toZ = (by: number) => AY - by + c0.v + above;
  const toBx = (x: number) => x + AX - c0.u, toBy = (z: number) => AY - (z - c0.v - above);
  const snap = (v: number) => Math.round((v - 30) / 20) * 20 + 30;
  const margin = Math.max(beyond, depth * 0.5);
  const X0 = snap(toBx(-W / 2 - margin)), X1 = snap(toBx(W / 2 + margin));
  const Y0 = snap(toBy(H + PITCH)), Y1 = snap(toBy(-PITCH));
  const slots = slotsIn(X0 + 3, Y0 + 8, X1 - 3, Y1 - 8);
  const r = SLOT.w / 2, straight = SLOT.h / 2 - r;
  const stadium = (cx: number, cz: number): Pt[] => {
    const pts: Pt[] = [];
    for (let i = 0; i <= 10; i++) { const a = Math.PI + (Math.PI * i) / 10; pts.push([cx + r * Math.cos(a), cz - straight + r * Math.sin(a)]); }
    for (let i = 0; i <= 10; i++) { const a = (Math.PI * i) / 10; pts.push([cx + r * Math.cos(a), cz + straight + r * Math.sin(a)]); }
    return pts;
  };
  const x0 = toX(X0), x1 = toX(X1), z0 = toZ(Y1), z1 = toZ(Y0);
  const plate = keep(keep(keep(wasm.CrossSection.square([x1 - x0 - 2 * CORNER_RADIUS, z1 - z0 - 2 * CORNER_RADIUS])).translate([x0 + CORNER_RADIUS, z0 + CORNER_RADIUS])).offset(CORNER_RADIUS, 'Round', 2, 32));
  const holes = keep(csOf(wasm, slots.map((q) => stadium(toX(q.x), toZ(q.y)))));
  const slab = keep(extrude(wasm, keep(plate.subtract(holes)), thickness));
  // Drawn in x/z and stood up, its front face against the module's back (y = 0).
  const stood = keep(keep(slab.rotate([90, 0, 0])).translate([0, thickness, 0]));
  return meshOut(stood, 'Board', BOARD_RGB);
}

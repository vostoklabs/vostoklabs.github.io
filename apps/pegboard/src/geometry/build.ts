// The Bin, built in the worker with manifold-3d. Takes plain data and no DOM, so a node test runs
// it as it is.
//
// Module frame: x across (centred), z up from the bed, the back face against the board at y = 0
// and the front toward -y. The board sits behind, in +y, and the clips reach into it.
//
// One solid block minus one cavity: the sections' union, rounded once, so every wall is exactly as
// thick as asked. A leaning bin is that same box turned forward as a whole, its opening toward
// you, so every wall, divider and corner stays square to the box. Its back stays upright on the
// board and its foot flat on the bed: the room between the turned box and those two planes is
// solid, and its top behind the box is level with the box's top back edge.
//
// What Width, Depth and Height measure on a turned bin: the box itself, as on an upright one.
// Depth runs along its floor and Height up its walls, square to the floor, so a size still says
// what fits inside (a 50 mm bit fits a 50 mm tall bin at any lean) and every slider keeps its whole
// range at every lean. Measuring the outside instead would tie the sliders together: at 40 degrees
// an outside 40 deep and 60 tall holds no box at all. The outside, which grows as the box turns,
// is `report.size`.
import { csOf, extrude, withScope, type Keep } from '@vostok/manifold';
import { fitWeights, solve, type Layout, type Rules } from '@vostok/layout';
import { CLIP, type Clip, type Fit, type HangCount } from '@vostok/pegboard';
import { boardPiece, frontRounded, hangOptionsFor, markVoids, markZone, meshOut, mountAt, mountsOn, placeMounts, type Hang, type MeshOut, type Placing, type RGB } from '@vostok/pegboard/solids';

export type { MeshOut, Placing, RGB };
type Pt = [number, number];

/** Bambu's standard lines: 0.42 outside, 0.45 inside, so n loops are 0.42 + 0.45 (n - 1) thick. */
export const lineWall = (lines: number): number => +(0.42 + 0.45 * (lines - 1)).toFixed(2);
/** What the walls are, from the dividers' thickness in mm: outer walls one line more, the back
 *  never under 3 mm (the clips, the hooks and the mark live in it), the floor 1.6. */
export function wallsOf(divider: number) {
  const outer = +(divider + 0.45).toFixed(2);
  return { divider, outer, back: Math.max(3, outer), floor: 1.6 };
}
/** Smallest inside of a section either way, mm. */
export const MIN_SECTION = 8;
/** The inside corner radius, mm: 8 mm sections keep their shape under it. */
export const INSIDE_RADIUS = 3;
export const rulesOf = (divider: number): Rules => ({ divider: wallsOf(divider).divider, minSection: MIN_SECTION });
/** The inside of the box that the sections share, mm. */
export function insideOf(width: number, depth: number, divider: number) {
  const w = wallsOf(divider);
  return { x: 0, y: 0, w: +(width - 2 * w.outer).toFixed(2), d: +(depth - w.outer - w.back).toFixed(2) };
}
/** Whether Width, Depth and Height are the outside of the box or the room inside it. */
export type Measure = 'outside' | 'inside';
/** What the walls add to the room inside, mm, each way. */
export function wallAllowance(measure: Measure, divider: number) {
  if (measure === 'outside') return { w: 0, d: 0, h: 0 };
  const w = wallsOf(divider);
  return { w: +(2 * w.outer).toFixed(2), d: +(w.outer + w.back).toFixed(2), h: w.floor };
}
/** The outside of the box from the numbers on the sliders. Everything is built from this. */
export function outsideOf(size: { width: number; depth: number; height: number }, measure: Measure, divider: number) {
  const a = wallAllowance(measure, divider);
  return { width: +(size.width + a.w).toFixed(2), depth: +(size.depth + a.d).toFixed(2), height: +(size.height + a.h).toFixed(2) };
}
/** A tray's front and sides drop to this, mm. */
export const lipOf = (height: number): number => Math.min(height, Math.max(10, height / 3));

export interface BinSpec {
  /** The box's own sizes, mm: across, along its floor, up its walls (see the top of this file). */
  width: number;
  depth: number;
  height: number;
  /** Degrees the box is turned forward, its opening toward you, over its upright back. */
  lean: number;
  front: 'full' | 'low';
  /** The front corners' radius, mm (the back stays square against the board). */
  radius: number;
  /** The foot's chamfer, mm. */
  chamfer: number;
  /** The dividers' thickness, mm. */
  walls: number;
  layout: Layout;
  hang: 'clips' | 'hooks';
  /** How many clips or hooks: columns across and rows up, held to what fits. Absent: the engine's
   *  choice. */
  hangCount?: HangCount | null;
  /** The spots the customer picked and how far the set is slid; absent, the engine's. */
  place?: Placing;
  fit: Fit;
  /** The board's thickness, mm: the hooks' and clips' stems span it. Absent, the 5 mm board. */
  boardThickness?: number;
  color: RGB;
  /** The covert mark's seed; empty for none. */
  seed: string;
  /** Build the piece of board the module hangs on, for the screen. */
  board: boolean;
}

export interface BinReport {
  /** The outside as it stands, mm: across, front to back, tall (a turned box grows both). */
  size: [number, number, number];
  /** On the bed, mm: across, front to back with the clips or hooks. */
  footprint: [number, number];
  sections: { id: number; w: number; d: number }[];
  /** Every clip and hook, bottom row first (module frame): `u` across, `v` the bottom of its root
   *  on the back, which is the bottom end of its slot. A hook's lip drops `HOOK.drop` below that. */
  hangers: Clip[];
  /** Where one more would fit, on their lattice (module frame, as `hangers`): what the screen offers
   *  to press. Empty for a part whose back is made for its mounts. */
  spots: Clip[];
  /** How many of them are built-in hooks (every one, when it hangs on hooks) and how many snap-in
   *  clips. */
  hooks: number;
  clips: number;
  /** Straight pegs that only steady it in their slots, under the Hook's one lip; absent, none. */
  pegs?: number;
  /** Something starts in the air as it prints (a hook's lip above the bed, an arm), so the customer
   *  turns on supports in the slicer. */
  supports: boolean;
  /** What starts in the air, for the status line: hooks above the bottom row, an arm. */
  supportsFor?: ('hooks' | 'arm')[];
  /** The fit built, and whether the engine eased it for many clips. */
  fit: Fit;
  loosened: boolean;
  /** Voids in the mark. */
  voids: number;
  /** Where the part reaches, module frame, mm: for a part that is not centred across (a model). */
  bounds?: { min: [number, number, number]; max: [number, number, number] };
  /** How much of the back is flat, mm²: for a back that is someone's model. */
  flat?: number;
  /** A column-major 4 x 4 from the frame it hangs in to the frame it prints in, when the two
   *  differ. */
  flatMatrix?: number[];
}

export interface BuildResult {
  /** What the file holds, as it prints. */
  parts: MeshOut[];
  /** The same part hanging on the board, when it does not print the way it hangs. */
  hung?: MeshOut[];
  /** For the screen only: the piece of board it hangs on. Never exported. */
  board: MeshOut | null;
  /** For the screen only: what it holds, drawn see-through. Never exported. */
  item?: MeshOut[];
  /** For the screen only: one mount at a spot of (0, 0), moved to each free spot and drawn
   *  see-through. Built with the board. Never exported. */
  ghost?: MeshOut;
  /** For the screen only: the body before its mounts, shown while the customer picks them, each
   *  mount a part of its own. Built with the board. Never exported. */
  bare?: MeshOut;
  report: BinReport;
}

/** The lean in degrees as built: 0 to 45. */
const leanOf = (lean: number): number => Math.max(0, Math.min(lean, 45));

/** The box's own frame (upright, its back at y = 0, floor on z = 0) to the module's, as a column-
 *  major 4 x 4: a turned box is turned about its back bottom edge and lifted onto the bed. */
export function boxFrameOf(depth: number, lean: number): number[] {
  const a = (leanOf(lean) * Math.PI) / 180, s = Math.sin(a), c = Math.cos(a);
  return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, depth * s, 1];
}

/** How tall the back stands on the board, mm: a turned box's back reaches up to the box's top back
 *  edge, `height cos a + depth sin a`; upright, the height. */
export function backHeightOf(depth: number, height: number, lean: number): number {
  const a = (leanOf(lean) * Math.PI) / 180;
  return height * Math.cos(a) + depth * Math.sin(a);
}

/** How far a body has to run on behind its back and below its floor, mm, so that once turned it
 *  still reaches the board and the bed. Upright, nothing. */
export const turnExtraOf = (depth: number, height: number, lean: number): number => (leanOf(lean) > 1e-6 ? depth + height : 0);

/** A solid in the box's own frame (upright, its back at y = 0, floor on z = 0) turned forward about
 *  its back bottom edge and lifted until its front bottom edge stands on the bed. Upright, the solid
 *  itself. */
export function turnForward(keep: Keep, solid: any, depth: number, lean: number): any {
  const a = leanOf(lean);
  if (a <= 1e-6) return solid;
  return keep(keep(solid.rotate([a, 0, 0])).translate([0, 0, depth * Math.sin((a * Math.PI) / 180)]));
}

/** A turned body cut by the board's plane, the bed and the level of its top back edge: what is left
 *  behind and below the box is solid, the back upright. Upright, the solid itself. */
export function standTurned(wasm: any, keep: Keep, solid: any, width: number, depth: number, height: number, lean: number): any {
  const a = leanOf(lean);
  if (a <= 1e-6) return solid;
  const far = depth + height + 5;
  return keep(solid.intersect(keep(keep(wasm.Manifold.cube([width + 2, far, backHeightOf(depth, height, a)])).translate([-width / 2 - 1, -far, 0]))));
}

/** What the Hooks steppers offer for a bin: what its back can carry. */
export const hangOptionsOf = (s: Pick<BinSpec, 'width' | 'depth' | 'height' | 'lean' | 'hang'>) => hangOptionsFor(s.width, backHeightOf(s.depth, s.height, s.lean), s.hang);

/** What every accessory hands over once its body is made. */
export interface FinishOptions {
  body: any;
  name: string;
  color: RGB;
  /** The back's width and how tall it stands, mm: what the mounts are placed on. */
  width: number;
  back: number;
  /** The plate's thickness, and how far the mark keeps from its sides, mm. */
  thick: number;
  margin: number;
  /** Round the back's two top corners, seen from the front, up to this, mm: never into a mount. */
  topRound?: number;
  hang: Hang;
  hangCount?: HangCount | null;
  place?: Placing;
  fit: Fit;
  /** The board's thickness, mm: the hooks' and clips' stems span it. Absent, the 5 mm board. */
  boardThickness?: number;
  seed: string;
  board: boolean;
  /** The outside as it stands, mm: across, front to back, tall. */
  size: [number, number, number];
  /** Some part of the body starts in the air as it prints. */
  supports?: boolean;
  sections?: BinReport['sections'];
  /** How far the board reaches past it, mm. */
  beyond?: number;
}

/** What needs supports, by name, when anything does. */
export const supportsFor = (hooks: boolean, arm: boolean): { supportsFor?: ('hooks' | 'arm')[] } => {
  const what = [...(hooks ? (['hooks'] as const) : []), ...(arm ? (['arm'] as const) : [])];
  return what.length ? { supportsFor: what } : {};
};

/** The radius a plain back's top corners take, mm: an upright reads as a bracket, not a cut board. */
export const BACK_TOP_R = 5;

/** How far a back's top corners can round, up to `r`, mm: a corner never reaches into a mount's root
 *  (taken as 4.5 either side of it and `CLIP.h` up, as the mark takes it). Under 2, none. */
export const cornerRoom = (width: number, back: number, r: number, hangers: readonly Clip[]): number => {
  const room = Math.min(r, ...hangers.map((h) => Math.max(width / 2 - Math.abs(h.u) - 4.5, back - h.v - CLIP.h)));
  return room >= 2 ? +room.toFixed(2) : 0;
};

/** What rounds a back's two top corners: the corner squares less their arcs, run through the plate's
 *  thickness only, so nothing standing in front of the plate is touched. */
function topCorners(wasm: any, keep: Keep, width: number, back: number, thick: number, r: number): any {
  // Drawn upside down (the top at -back) and turned up: frontRounded rounds the corners at its front.
  const face = keep(csOf(wasm, frontRounded(-width / 2, width / 2, -back, 1, r)));
  const band = keep(csOf(wasm, [[-width / 2 - 1, -back - 1], [width / 2 + 1, -back - 1], [width / 2 + 1, -back + r], [-width / 2 - 1, -back + r]]));
  const cut = keep(band.subtract(face));
  return keep(keep(keep(extrude(wasm, cut, thick + 0.02)).rotate([-90, 0, 0])).translate([0, -thick - 0.01, 0]));
}

/** Mounts on the back, the mark in the plate and the piece of board round it, and the result the
 *  screen and the file take. */
export function finishModule(wasm: any, keep: Keep, o: FinishOptions): BuildResult {
  const { hangers, spots } = placeMounts({ u0: -o.width / 2, u1: o.width / 2, v0: 0, v1: o.back }, o.hang, o.hangCount, o.place);
  const round = o.topRound ? cornerRoom(o.width, o.back, o.topRound, hangers) : 0;
  const shaped = round ? keep(o.body.subtract(topCorners(wasm, keep, o.width, o.back, o.thick, round))) : o.body;
  const on = mountsOn(wasm, keep, shaped, hangers, o.hang, o.fit, o.boardThickness);
  let body = on.body;
  let voids = 0;
  let zone = o.seed ? markZone(o.width, o.back, o.margin, hangers) : null;
  // Under rounded corners the mark keeps below them, never in the edge they cut.
  if (zone && round) {
    const top = Math.min(zone.v[1], o.back - round - 2);
    if (top - zone.v[0] >= 4) zone = { u: zone.u, v: [zone.v[0], top] };
  }
  if (zone) ({ body, voids } = markVoids(wasm, keep, body, o.seed, o.thick, zone));
  return {
    parts: [meshOut(body, o.name, o.color)],
    board: o.board ? boardPiece(wasm, keep, o.width, o.back, o.size[1], hangers, o.beyond, o.boardThickness) : null,
    ...(o.board ? { ghost: meshOut(mountAt(wasm, keep, o.hang, on.fit, o.boardThickness), 'Free spot', o.color), bare: meshOut(shaped, o.name, o.color) } : {}),
    report: {
      size: [o.size[0], +o.size[1].toFixed(2), +o.size[2].toFixed(2)],
      footprint: [o.size[0], +(o.size[1] + on.reach).toFixed(2)],
      sections: o.sections ?? [],
      hangers,
      spots,
      hooks: on.hooks,
      clips: on.clips,
      supports: on.supports || !!o.supports,
      ...supportsFor(on.supports, !!o.supports),
      fit: on.fit,
      loosened: on.loosened,
      voids,
    },
  };
}

export function buildBin(wasm: any, s: BinSpec): BuildResult {
  return withScope((keep) => {
    const W = s.width, D = s.depth, H = s.height;
    const walls = wallsOf(s.walls);
    const rules = rulesOf(s.walls);
    const inside = insideOf(W, D, s.walls);
    const layout = fitWeights(s.layout, inside, rules);
    const rects = solve(layout, inside, rules);
    const r = Math.max(0, Math.min(s.radius, W / 2, D / 2));
    const lean = leanOf(s.lean);
    const sin = Math.sin((lean * Math.PI) / 180), cos = Math.cos((lean * Math.PI) / 180);
    const turned = lean > 1e-6;
    const HB = backHeightOf(D, H, lean);
    // The chamfer: also held so it never reaches the cavity's front bottom edge (a turned box's
    // floor comes closer to the bed at the front), leaving at least one line of wall there.
    const c = Math.max(0, Math.min(s.chamfer, 3, H / 3, W / 4, D / 4, walls.outer * (cos + sin) + walls.floor * (cos - sin) - 0.6));

    // The box, in its own frame: upright, its back at y = 0, floor on z = 0. Turned, its block runs
    // on behind its back and below its floor, so that once turned it reaches the board and the bed.
    const ext = turnExtraOf(D, H, lean);
    const outerCs = keep(csOf(wasm, frontRounded(-W / 2, W / 2, -D, ext, r)));
    let body = keep(keep(extrude(wasm, outerCs, H + ext)).translate([0, 0, -ext]));

    // The cavity: every section's rectangle, one union, rounded once, kept inside the walls.
    const squares = rects.map(({ rect: q }) => keep(keep(wasm.CrossSection.square([q.w, q.d])).translate([-W / 2 + walls.outer + q.x, -walls.back - q.y - q.d])));
    if (squares.length) {
      const union = keep(wasm.CrossSection.union(squares));
      const rounded = keep(keep(union.offset(-INSIDE_RADIUS, 'Round', 2, 32)).offset(INSIDE_RADIUS, 'Round', 2, 32));
      const bound = keep(csOf(wasm, frontRounded(-W / 2 + walls.outer, W / 2 - walls.outer, -D + walls.outer, -walls.back, Math.max(0, r - walls.outer))));
      const shape = keep(rounded.intersect(bound));
      const cavity = keep(keep(extrude(wasm, shape, H)).translate([0, 0, walls.floor]));
      body = keep(body.subtract(cavity));
    }

    // A tray: the front and the sides drop to a lip; the back keeps its height for the clips.
    if (s.front === 'low') {
      const lip = lipOf(H);
      if (lip < H - 0.5) body = keep(body.subtract(keep(keep(wasm.Manifold.cube([W + 2, D + 1 - walls.back, H])).translate([-W / 2 - 1, -D - 1, lip]))));
    }

    // Lean: the box turned forward about its back bottom edge and lifted until its front bottom
    // edge stands on the bed, so that edge touches the bed and the back edge touches the board.
    // Then cut by the board's plane, the bed and the level of its top back edge: what is left
    // behind and below the box is solid, the back upright and at least as thick as the back wall.
    body = standTurned(wasm, keep, turnForward(keep, body, D, lean), W, D, H, lean);
    const far = D + H + 5;

    // The foot: chamfered 45 degrees in from the bed along the front and the sides, never at the
    // back. What stays is the bed's outline drawn in by the chamfer and growing back out 1 mm for
    // every mm up, as high as it takes to hold the whole box: a turned front leans out from the bed
    // at less than 45 degrees, so it is caught a little higher.
    if (c >= 0.05) {
      // The bed's outline: the box's plan as the turned box meets the bed (stretched front to back
      // by 1 / cos), run on behind the board so the back keeps its square foot.
      const k = D * sin * sin;
      const bed = keep(csOf(wasm, frontRounded(-W / 2, W / 2, -D, far, r).map(([x, y]): Pt => [x, (y + k) / cos])));
      const top = turned ? Math.min(HB, c / Math.max(0.05, 1 - sin / cos) + 0.2) : c;
      const low = keep(keep(extrude(wasm, keep(bed.offset(-c, 'Round', 2, 32)), 0.01)).translate([0, 0, -0.01]));
      const high = keep(keep(extrude(wasm, keep(bed.offset(top - c, 'Round', 2, 32)), 0.01)).translate([0, 0, top - 0.01]));
      const above = keep(keep(wasm.Manifold.cube([W + 2, far + 1, HB + 1])).translate([-W / 2 - 1, -far, top - 0.01]));
      body = keep(body.intersect(keep(keep(wasm.Manifold.hull([low, high])).add(above))));
    }

    // The front reaches furthest at its top front edge (a tray's at its lip), or at the top of the
    // back wall's face when a low tray turns far.
    const frontTop = s.front === 'low' && lipOf(H) < H - 0.5 ? lipOf(H) : H;
    const depthAll = Math.max(D * cos + frontTop * sin, walls.back * cos + H * sin);
    return finishModule(wasm, keep, {
      body, name: 'Bin', color: s.color, width: W, back: HB, thick: walls.back, margin: walls.outer,
      hang: s.hang, hangCount: s.hangCount ?? null, place: s.place, fit: s.fit, boardThickness: s.boardThickness, seed: s.seed, board: s.board,
      size: [W, depthAll, HB], sections: rects.map(({ id, rect: q }) => ({ id, w: q.w, d: q.d })),
    });
  });
}

/*
  Glue-in letters: raised words (or symbols) that print as pieces of their own, face down on a
  plate of their own, and are glued into slots in the body. One filament a plate: no colour change.

  A face that prints on the bed is flat, and the body curves both ways. So each piece is the flat
  letter laid on the plane that touches the body at the piece's middle (the middle of its box, in
  the line's frame, as `wrapLayout` placed it). Its face stands `raise` off the body where the body
  comes nearest, and further towards its ends, where the body falls away under it: the piece's
  sag. Its back follows the body `depth` under the surface, so the slot is that deep all over and
  the piece rests on the slot's floor at exactly its raise. Its sides run along the plane's normal,
  the way it goes in; the slot is the piece grown by `clearance` round its sides.

    t (along the normal)   0 at the touching plane, + out
    face                   t = top = raise (+ how far a concave body stands above the plane)
    back, slot floor       the outline moved in by `depth`, the same surface for both

  Each connected letter is one piece (an i's dot its own). A joined script word whose letters
  would sag more than `sagMax` under one flat face is cut at its joins: its letters, left to
  right, grouped into the fewest pieces that each lie flat enough, a `cut` gap left where one
  ends and the next begins, the cut's slivers rounded off. A letter alone that still sags more is
  refused, and so is a piece that does not hold a circle `minPiece` across: too small to handle.

  Printed face down: the face on the bed (z = 0), the back up. Seen from above it reads mirrored;
  turned over it reads right. Every layer is the last one or less (the back is a shallow dish), so
  nothing overhangs. The slots' sides run along each piece's normal: near the equator a slot's top
  edge is a short bridge from end to end, as any sunk letter in an upright wall prints, and higher
  up or lower down it leans with the body.
*/
import { csOf, extrude, revolve, ringsOf, withScope, type Keep } from '@vostok/manifold';
import type { BodyOutline } from './body';
import { profileOf, sample, signedArea, type Profile, type Ring, type WrapLayout, type WrapLine } from './wrap';

/** The fixed numbers of glue-in pieces, mm. */
export const GLUE = {
  /** Round each piece's sides, between it and its slot. */
  clearance: 0.2,
  /** How deep the slot is under the surface, all over: the piece's back follows the body there. */
  depth: 1.2,
  /** The most the body may fall away under a piece's flat face before a joined word is cut. */
  sagMax: 1.5,
  /** The smallest circle a piece must hold, across: smaller is too small to handle and glue. */
  minPiece: 1.2,
  /** The gap left where a joined word is cut into pieces. */
  cut: 0.2,
  /** The radius the cut's slivers are rounded off with: narrower than twice this is let go. */
  clean: 0.35,
} as const;

export type Vec3 = [number, number, number];

/** A piece's frame on the body: `origin` on the surface where the face's plane touches it, `e1`
 *  along the line (left to right seen from outside), `e2` up the outline, `n` out. */
export interface GlueFrame {
  origin: Vec3;
  e1: Vec3;
  e2: Vec3;
  n: Vec3;
}

export interface GluePiece extends GlueFrame {
  /** Which line of the layout it comes from. */
  line: number;
  /** Its outline in the line's frame (x along the line, y up from the baseline), mm: outer rings
   *  counter-clockwise, holes clockwise. */
  rings: Ring[];
  /** Where its plane touches the body, in the line's frame. */
  at: [number, number];
  /** Its box in the line's frame: x0, y0, x1, y1. */
  box: [number, number, number, number];
  /** From the touching plane out to the face, mm. */
  top: number;
  /** How far the body falls away under the face, mm, at the piece's furthest point. */
  sag: number;
}

export interface GluePlan {
  /** Line by line, left to right in each: the order they read in. */
  pieces: GluePiece[];
  /** What would not do, by line: 'big', a letter alone sagging more than `sagMax`; 'small', a
   *  piece under `minPiece` across. */
  refused: { why: 'big' | 'small'; line: number }[];
}

export interface GlueOptions {
  /** How far the face stands off the body where it comes nearest, mm. */
  raise: number;
  sagMax?: number;
  minPiece?: number;
}

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** A line's point (x, y) on the body's surface (t = 0), as `wrapSolid` maps it. */
function surfaceAt(p: Profile, line: WrapLine, x: number, y: number, at: Float64Array): Vec3 {
  sample(p, line.baselineS + y, at);
  const th = line.theta + x / line.rho;
  return [at[0]! * Math.cos(th), at[0]! * Math.sin(th), at[1]!];
}

/** The frame where the line's point (x, y) lies on the body. */
export function glueFrame(outline: BodyOutline, line: WrapLine, x: number, y: number, p: Profile = profileOf(outline)): GlueFrame {
  const at = new Float64Array(4);
  const origin = surfaceAt(p, line, x, y, at);
  const th = line.theta + x / line.rho;
  const c = Math.cos(th);
  const s = Math.sin(th);
  const nr = at[2]!;
  const nz = at[3]!;
  return { origin, n: [nr * c, nr * s, nz], e1: [-s, c, 0], e2: [-nz * c, -nz * s, nr] };
}

function boxOf(rings: Ring[]): [number, number, number, number] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of rings)
    for (const [x, y] of r) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  return [x0, y0, x1, y1];
}

/** How an outline lies under one flat face touching the body at its box's middle: the frame,
 *  how far the body falls away under it (sag) and stands above its plane (lift, a concave body). */
function lie(p: Profile, outline: BodyOutline, line: WrapLine, rings: Ring[]): GlueFrame & { at: [number, number]; box: [number, number, number, number]; sag: number; lift: number } {
  const box = boxOf(rings);
  const at: [number, number] = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
  const f = glueFrame(outline, line, at[0], at[1], p);
  const tmp = new Float64Array(4);
  let sag = 0;
  let lift = 0;
  for (const r of rings)
    for (const [x, y] of r) {
      const q = surfaceAt(p, line, x, y, tmp);
      const h = dot([q[0] - f.origin[0], q[1] - f.origin[1], q[2] - f.origin[2]], f.n);
      sag = Math.max(sag, -h);
      lift = Math.max(lift, h);
    }
  return { ...f, at, box, sag, lift };
}

/**
 * The most the body falls away under any one letter of a laid-out block, mm: each island (a
 * letter, an i's dot) under one flat face, as `gluePieces` lays it. No manifold, so a layout can be
 * checked before the build: a letter alone sagging more than `GLUE.sagMax` is refused there.
 */
export function glueSagOf(outline: BodyOutline, layout: WrapLayout, islands: Ring[][][]): number {
  const p = profileOf(outline);
  let most = 0;
  layout.lines.forEach((line, li) => {
    for (const island of islands[li] ?? []) if (island[0] && island[0].length >= 3) most = Math.max(most, lie(p, outline, line, [island[0]]).sag);
  });
  return most;
}

/** An island's rings as the positive rule fills them: the outer counter-clockwise, holes clockwise. */
const orient = (island: Ring[]): Ring[] => island.filter((r) => r.length >= 3).map((r, k) => ((signedArea(r) > 0) === (k === 0) ? r : [...r].reverse()));

/**
 * The pieces a laid-out block of lines makes. `islands[line]` as `wrapSolid` takes them (at the
 * fitted cap, x centred on 0, y up from the baseline). Plain numbers out; the solids are
 * `glueSolids`.
 */
export function gluePieces(wasm: any, outline: BodyOutline, layout: WrapLayout, islands: Ring[][][], o: GlueOptions): GluePlan {
  const p = profileOf(outline);
  const sagMax = o.sagMax ?? GLUE.sagMax;
  const minPiece = o.minPiece ?? GLUE.minPiece;
  const pieces: GluePiece[] = [];
  const refused: GluePlan['refused'] = [];
  withScope((keep) => {
    layout.lines.forEach((line, li) => {
      const isl = (islands[li] ?? []).map(orient).filter((r) => r.length);
      if (!isl.length) return;
      const all = keep(csOf(wasm, isl.flat(), 'Positive'));
      if (all.isEmpty()) return;
      const found: Ring[][] = [];
      for (const comp of all.decompose() as any[]) {
        keep(comp);
        const rings = ringsOf(comp);
        if (lie(p, outline, line, rings).sag <= sagMax) {
          found.push(rings);
          continue;
        }
        // Cut at the joins: the letters (islands) in it, left to right, grouped while they lie flat.
        const members = isl
          .map((r) => ({ cs: keep(csOf(wasm, r, 'Positive')), x: (boxOf(r)[0] + boxOf(r)[2]) / 2 }))
          .filter((m) => keep(m.cs.intersect(comp)).area() > 1e-6)
          .sort((a, b) => a.x - b.x);
        const groups: any[] = [];
        let cur = members[0]!.cs;
        for (const m of members.slice(1)) {
          const both = keep(cur.add(m.cs));
          if (lie(p, outline, line, ringsOf(both)).sag <= sagMax) cur = both;
          else {
            groups.push(cur);
            cur = m.cs;
          }
        }
        groups.push(cur);
        groups.forEach((g, j) => {
          const rest = groups.slice(j + 1);
          let piece = rest.length ? keep(g.subtract(keep(keep(wasm.CrossSection.union(rest)).offset(GLUE.cut, 'Round', 2, 32)))) : g;
          if (groups.length > 1) piece = keep(keep(piece.offset(-GLUE.clean, 'Round', 2, 32)).offset(GLUE.clean, 'Round', 2, 32));
          for (const part of piece.decompose() as any[]) {
            keep(part);
            const r = ringsOf(part);
            if (lie(p, outline, line, r).sag > sagMax) refused.push({ why: 'big', line: li });
            else found.push(r);
          }
        });
      }
      const placed = found.map((rings) => ({ rings, l: lie(p, outline, line, rings) })).sort((a, b) => a.l.at[0] - b.l.at[0]);
      for (const { rings, l } of placed) {
        if (keep(keep(csOf(wasm, rings, 'Positive')).offset(-minPiece / 2, 'Round', 2, 32)).isEmpty()) {
          refused.push({ why: 'small', line: li });
          continue;
        }
        pieces.push({ line: li, rings, at: l.at, box: l.box, origin: l.origin, e1: l.e1, e2: l.e2, n: l.n, top: o.raise + Math.max(0, l.lift), sag: l.sag });
      }
    });
  });
  return { pieces, refused };
}

/** From a piece's own frame (u along the line, v up, t out, mm from its touching point) to the
 *  body's coordinates. Column-major, as manifold takes it. */
export function localToBody(f: GlueFrame): number[] {
  const { e1, e2, n, origin: o } = f;
  return [e1[0], e1[1], e1[2], 0, e2[0], e2[1], e2[2], 0, n[0], n[1], n[2], 0, o[0], o[1], o[2], 1];
}

/** From the body's coordinates to the piece as it prints: face down on z = 0 (u stays x, v
 *  becomes -y, t becomes top - t: a half turn about x), its touching point over the origin. */
export function bodyToPrint(f: GluePiece): number[] {
  const { e1, e2, n, origin: o } = f;
  return [e1[0], -e2[0], -n[0], 0, e1[1], -e2[1], -n[1], 0, e1[2], -e2[2], -n[2], 0, -dot(e1, o), dot(e2, o), dot(n, o) + f.top, 1];
}

/** The solid inside the outline moved in by `depth` along its normal: the slots' floor and the
 *  pieces' back. Caller owns it. */
export function glueFloor(wasm: any, outline: BodyOutline, depth: number = GLUE.depth, segments = 360): any {
  return withScope((keep) => {
    const pts: Ring = outline.outer.map((q) => [Math.max(0, q.r - depth * q.nr), q.z - depth * q.nz] as [number, number]);
    const ring: Ring = [[0, pts[0]![1]], ...pts, [0, pts[pts.length - 1]![1]]];
    const cs = keep(keep(csOf(wasm, signedArea(ring) > 0 ? ring : [...ring].reverse(), 'Positive')).simplify(0.002));
    return revolve(wasm, cs, segments);
  });
}

export interface GlueSolids {
  /** One a piece, in the body's coordinates: cut them from the body. */
  slots: any[];
  /** One a piece, where it sits in its slot. */
  placed: any[];
  /** One a piece, as it prints: face down, its touching point over the origin. */
  printed: any[];
}

/**
 * The slots, and the pieces in place and as they print, one each a piece; the caller owns them
 * all. `floor`: `glueFloor` at the same depth (one for every piece of a build), or null to leave
 * the backs flat and deep, as a quick preview does (from outside they look the same).
 */
export function glueSolids(wasm: any, pieces: GluePiece[], floor: any | null, o: { depth?: number; clearance?: number } = {}): GlueSolids {
  const depth = o.depth ?? GLUE.depth;
  const clearance = o.clearance ?? GLUE.clearance;
  const out: GlueSolids = { slots: [], placed: [], printed: [] };
  for (const piece of pieces)
    withScope((keep: Keep) => {
      const local = piece.rings.map((r) => r.map(([x, y]) => [x - piece.at[0], y - piece.at[1]] as [number, number]));
      const cs = keep(csOf(wasm, local, 'Positive'));
      const t0 = -(depth + piece.sag + 1);
      const toBody = localToBody(piece) as any;
      const prism = keep(keep(keep(extrude(wasm, cs, piece.top - t0)).translate([0, 0, t0])).transform(toBody));
      const placed = floor ? prism.subtract(floor) : prism.translate([0, 0, 0]);
      const grown = keep(cs.offset(clearance, 'Round', 2, 32));
      const slotPrism = keep(keep(keep(extrude(wasm, grown, piece.top + 2 - t0)).translate([0, 0, t0])).transform(toBody));
      out.slots.push(floor ? slotPrism.subtract(floor) : slotPrism.translate([0, 0, 0]));
      out.placed.push(placed);
      out.printed.push(placed.transform(bodyToPrint(piece) as any));
    });
  return out;
}

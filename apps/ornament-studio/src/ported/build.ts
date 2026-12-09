// The designs ported from Laser Studio, built in the worker. The screen lays each one out
// (ported/*.ts, where the faces are); this does the booleans: the base unioned (filled, bridged
// as the design asks), its windows cut, and each raised part unioned, its inset letters cut out,
// kept on the base and clear of the parts before it, and opened so nothing under two nozzle lines
// is left standing. The loop, the provenance voids and the parts by colour are the flat
// ornament's own (`buildPiece`).
import type { Diagnostic } from '@vostok/ui-kit';
import { csOf, ringsOf, withScope, type Keep } from '@vostok/manifold';
import { bboxOf, circleRing, mapShapes, signedArea, type Pt, type Ring, type Shapes } from '@vostok/shapes';
import { fromCS, intersectShapes, offsetShapes, subtractShapes, toCS } from '@vostok/laser/csg2d';
import { BOX_CLEAR, buildPiece, holderDesign, holderFor, placeSymbols, WORD_CLEAR, type Raised } from '../geometry/flat';
import type { FlatDesign, FlatResult } from '../geometry/flatTypes';
import type { Grown, PortedRequest } from './types';

/** Half the thinnest stroke a 0.4 mm nozzle lays reliably: a raised part is shrunk by this and
 *  grown back, so whatever is narrower than two lines goes. */
const HALF_LINE = 0.4;
/** Segments in a full circle for these small offsets: the kernel's default, set by size, gives a
 *  0.4 mm round join four sides, and a corner put back that coarsely stands past what it opened. */
const ROUND = 32;

/** One CrossSection of everything in `list`, each grown by its own `grow`; null when empty. */
function unionOf(wasm: any, keep: Keep, list: Grown[] | undefined): any {
  let acc: any = null;
  for (const g of list ?? []) {
    if (!g.shapes.length) continue;
    let cs = toCS(wasm, g.shapes, keep);
    if (g.grow && Math.abs(g.grow) > 1e-4) cs = keep(keep(cs.offset(g.grow, 'Round', 2, ROUND)).simplify(1e-3));
    acc = acc ? keep(acc.add(cs)) : cs;
  }
  return acc;
}

/** The CrossSection with every hole filled: its outer loops only. */
function filled(wasm: any, keep: Keep, cs: any): any {
  const rings = ringsOf(cs);
  const outers = rings.filter((r: number[][]) => signedArea(r as Ring) > 0);
  return outers.length === rings.length ? cs : keep(csOf(wasm, outers));
}

const areaOf = (island: Ring[]): number => island.reduce((s, r) => s + signedArea(r), 0);

/**
 * Every island but the largest joined to it by a bar `w` wide, the shortest way, until one is
 * left (at most 64 rounds): a name the stack leaves standing apart, an umlaut over a capital.
 * The bar runs 0.3 mm into both ends. Returns the bars added.
 */
function bridged(wasm: any, keep: Keep, cs: any, w: number): { cs: any; bridges: number } {
  let out = cs;
  let bridges = 0;
  for (let pass = 0; pass < 64; pass++) {
    const islands = fromCS(out, keep) as Shapes;
    if (islands.length <= 1) break;
    const areas = islands.map(areaOf);
    const main = areas.indexOf(Math.max(...areas));
    const bars: Shapes = [];
    islands.forEach((island, i) => {
      if (i === main) return;
      const [a, b] = nearestPair(island[0]!, islands[main]!);
      bars.push([bar(a, b, w)]);
    });
    bridges += bars.length;
    out = keep(out.add(toCS(wasm, bars, keep)));
  }
  return { cs: out, bridges };
}

/** The closest point of `ring` to the island `to` (any of its rings), and that point on `to`. */
function nearestPair(ring: Ring, to: Ring[]): [Pt, Pt] {
  let best = Infinity;
  let pair: [Pt, Pt] = [ring[0]!, to[0]![0]!];
  const consider = (p: Pt, a: Pt, b: Pt, flip: boolean) => {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l = dx * dx + dy * dy;
    const u = l > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0;
    const q: Pt = [a[0] + u * dx, a[1] + u * dy];
    const d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2;
    if (d < best) {
      best = d;
      pair = flip ? [q, p] : [p, q];
    }
  };
  for (const target of to) {
    for (const p of ring) for (let i = 0; i < target.length; i++) consider(p, target[i]!, target[(i + 1) % target.length]!, false);
    for (const p of target) for (let i = 0; i < ring.length; i++) consider(p, ring[i]!, ring[(i + 1) % ring.length]!, true);
  }
  return pair;
}

/** A bar `w` wide from `a` to `b`, run 0.3 mm into both ends. */
function bar(a: Pt, b: Pt, w: number): Ring {
  let dx = b[0] - a[0];
  let dy = b[1] - a[1];
  const l = Math.hypot(dx, dy);
  if (l < 1e-6) return circleRing(a[0], a[1], w / 2, 16);
  dx /= l;
  dy /= l;
  const s: Pt = [a[0] - dx * 0.3, a[1] - dy * 0.3];
  const f: Pt = [b[0] + dx * 0.3, b[1] + dy * 0.3];
  const nx = (-dy * w) / 2;
  const ny = (dx * w) / 2;
  return [[s[0] + nx, s[1] + ny], [s[0] - nx, s[1] - ny], [f[0] - nx, f[1] - ny], [f[0] + nx, f[1] + ny]];
}

/** Shrunk by half a line and grown back, and held to what it was: whatever is narrower than two
 *  lines goes, and nothing grows past the edge it had. */
const opened = (keep: Keep, cs: any): any => keep(keep(keep(keep(keep(cs.offset(-HALF_LINE, 'Round', 2, ROUND)).simplify(1e-3)).offset(HALF_LINE, 'Round', 2, ROUND)).simplify(1e-3)).intersect(cs));

/** The base outline and the raised parts, booleans done, in the layout's frame. `solid` is all
 *  the raised material before anything was cut out of it (the frame with its names filled in):
 *  what a symbol gives way to. */
export function portedShapes(wasm: any, req: Pick<PortedRequest, 'layout'>): { base: Shapes; raised: (Omit<Raised, 'shapes'> & { shapes: Shapes; lost: number })[]; bridges: number; solid: Shapes } {
  const L = req.layout;
  return withScope((keep) => {
    let base = unionOf(wasm, keep, L.base);
    if (!base) return { base: [], raised: [], bridges: 0, solid: [] };
    if (L.fillBase) base = filled(wasm, keep, base);
    let bridges = 0;
    if (L.bridge > 0) {
      const b = bridged(wasm, keep, base, L.bridge);
      base = b.cs;
      bridges = b.bridges;
    }
    if (L.holes.length) base = keep(base.subtract(toCS(wasm, L.holes, keep)));
    let taken: any = null;
    let solid: any = null;
    const raised = L.raised.map((r) => {
      let m = unionOf(wasm, keep, r.material);
      if (!m) return { role: r.role, name: r.name, colour: r.colour, shapes: [] as Shapes, lost: 0 };
      solid = solid ? keep(solid.add(m)) : m;
      const cut = unionOf(wasm, keep, r.cut);
      if (cut) m = keep(m.subtract(cut));
      m = keep(m.intersect(base));
      if (taken) m = keep(m.subtract(taken));
      const before = m.area();
      m = opened(keep, m);
      taken = taken ? keep(taken.add(m)) : m;
      // `lost`: what the opening took, mm² (corners rounded, slivers gone), for the tests.
      return { role: r.role, name: r.name, colour: r.colour, shapes: fromCS(m, keep) as Shapes, lost: before - m.area() };
    });
    return { base: fromCS(base, keep) as Shapes, raised, bridges, solid: solid ? (fromCS(keep(solid.intersect(base)), keep) as Shapes) : [] };
  });
}

/** A design as it prints: the base `thickness` thick, the raised parts on it, the loop, the
 *  voids, one part per colour; centred on the base's box as every flat piece is. With it, the
 *  design as the 2D view draws it: the holder to drag, and the Family ring's symbols. */
export function buildPorted(wasm: any, req: PortedRequest): FlatResult {
  const t0 = performance.now();
  const diagnostics: Diagnostic[] = [];
  const { base, raised, solid } = portedShapes(wasm, req);
  if (base.length !== 1) {
    diagnostics.push({ level: 'error', code: 'ported-loose', message: 'Some of it would come loose: shorten or change the names' });
  }
  const b = bboxOf(base);
  const cx = Number.isFinite(b.minX) ? (b.minX + b.maxX) / 2 : 0;
  const cy = Number.isFinite(b.minY) ? (b.minY + b.maxY) / 2 : 0;
  const centred = (s: Shapes): Shapes => mapShapes(s, ([x, y]) => [x - cx, y - cy]);
  const outline = centred(base);
  // The design's own hole (the names tree's topper, the snowflake tag's top), moved with the
  // base: the Hole rests there, as Laser Studio hangs the design, and not wherever a hole walking
  // in from the top edge would first fit (high in the star's top point).
  const own: Pt | null = req.layout.hole ? [req.layout.hole.at[0] - cx, req.layout.hole.at[1] - cy] : null;
  // The holder first, and the raised parts held to the outline it leaves: welding a loop or
  // punching a hole redraws the outline's edges by a few microns, and the raised parts stand on
  // exactly what prints.
  const holder = req.hanger === 'spinner' || !outline.length ? null : holderFor(wasm, outline, req.hanger, req.holder, own);
  const onBase = (s: Shapes): Shapes => (holder && s.length ? intersectShapes(wasm, s, holder.footprint) : s);
  const roles: Raised[] = raised.map((r) => ({ role: r.role, name: r.name, colour: r.colour, shapes: onBase(centred(r.shapes)) }));
  // The Family ring's symbols, placed as the flat ornament's are: on the base and inside its edge,
  // giving way to the frame and the name (their solid, so none lands in a rim name's letters) and
  // to the holder, raised in the name's colour.
  const keepOff = holder?.keepOff ?? [];
  const inset = req.symbols ? offsetShapes(wasm, outline, -BOX_CLEAR) : [];
  const symbols = req.symbols?.length ? placeSymbols(wasm, req.symbols, inset, centred(solid), keepOff, diagnostics, 'the names') : [];
  const symbolShapes = onBase(symbols.flatMap((s) => s.shapes));
  if (symbolShapes.length) roles.push({ role: 'symbols', name: 'Symbols', colour: req.symbolColour ?? roles[roles.length - 1]?.colour ?? req.base.colour, shapes: symbolShapes });
  const piece = buildPiece(wasm, req, outline, roles, req.base, diagnostics, holder);
  const design: FlatDesign = {
    footprint: holder?.footprint ?? outline,
    details: [],
    words: null,
    symbols: symbols.map((s) => ({ id: s.id, shapes: s.local, box: s.box })),
    eye: holder ? { at: holder.eye, r: holder.eyeR } : null,
    ...(holder && req.hanger !== 'spinner' ? { holder: holderDesign(outline, req.hanger, holder) } : {}),
    raised: roles.filter((r) => r.role !== 'symbols').map((r) => ({ shapes: r.shapes, colour: r.colour })),
    // Where a new symbol fits: inside the edge, clear of the frame, the name and the holder.
    ...(req.symbols ? { room: subtractShapes(wasm, inset, [...offsetShapes(wasm, centred(solid), WORD_CLEAR), ...keepOff]) } : {}),
  };
  return { ...piece, diagnostics, notes: [], cap: req.layout.cap, design, resolution: req.resolution ?? 'full', ms: performance.now() - t0 };
}

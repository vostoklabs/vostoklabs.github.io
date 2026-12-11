import { csOf, extrude, type Keep, type Ring } from '@vostok/manifold';
import { pointInRing, type Shapes } from '@vostok/shapes';
import type { DecoratableFace, LidDecorationInput } from './types';
import {
  chamferedRectRing,
  ringArea,
  roundedBoxRing,
  carveDepthOf,
  subtractAll,
  unionAll,
} from './primitives';

const DETAIL = 0.01;

export interface DecoratedLidPart {
  id: string;
  name: string;
  role: 'pattern' | 'artwork';
  color: string;
  solid: any;
}

export interface DecorateResult {
  lidSolid: any;
  extraParts: DecoratedLidPart[];
}

interface RingBox {
  ring: Ring;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function boxed(ring: Ring): RingBox {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of ring) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  return { ring, minX, minY, maxX, maxY };
}

/** True when ring `a` lies inside ring `b`. Rings of one island do not cross, so a few of `a`'s
 *  points settle it; three are asked so one that sits on `b`'s line cannot decide alone. */
function ringInside(a: RingBox, b: RingBox): boolean {
  if (a.minX < b.minX - 1e-9 || a.maxX > b.maxX + 1e-9 || a.minY < b.minY - 1e-9 || a.maxY > b.maxY + 1e-9) return false;
  const n = a.ring.length;
  let inside = 0;
  for (const i of [0, Math.floor(n / 3), Math.floor((2 * n) / 3)]) {
    if (pointInRing(a.ring[i]!, b.ring)) inside++;
  }
  return inside >= 2;
}

/**
 * Map centered 2D lid shapes (mm) onto the print-pose face, mirroring Y when the face prints
 * face-down so art reads the right way up.
 *
 * Inside an island a ring is material or hole by how deep it is nested, not by its place in the
 * list: the outer ring is material, a ring inside it is a hole, a ring inside that hole is
 * material again (the pupil of an eye, a dot inside a ring). Winding every ring after the first
 * as a hole dropped such pieces, and the lid showed through where they should have been.
 */
function shapesToFaceRings(shapes: Shapes, face: DecoratableFace): Ring[] {
  const out: Ring[] = [];
  const signY = face.mirrorYForPrint ? -1 : 1;
  for (const island of shapes) {
    const rings: RingBox[] = [];
    for (const ring of island) {
      if (ring.length < 3) continue;
      const mapped: Ring = ring.map(([x, y]): [number, number] => [
        face.centerX + x,
        face.centerY + signY * y,
      ]);
      if (Math.abs(ringArea(mapped)) < 1e-6) continue;
      rings.push(boxed(mapped));
    }
    rings.forEach((r, idx) => {
      // The plain case, an outer and its holes, needs no nesting test.
      let depth = idx === 0 ? 0 : 1;
      if (idx > 0 && rings.length > 2) {
        depth = 0;
        for (let j = 0; j < rings.length; j++) if (j !== idx && ringInside(r, rings[j]!)) depth++;
        // A ring the outer does not hold is still a hole of this island, as it was before.
        if (depth === 0) depth = 1;
      }
      const wantCCW = depth % 2 === 0;
      out.push(ringArea(r.ring) > 0 === wantCCW ? r.ring : r.ring.slice().reverse());
    });
  }
  return out;
}

/**
 * Apply bed-facing flush multi-colour inlay and/or carved recesses to a box lid in print pose (Z = 0).
 * Supports combining a repeating background pattern with foreground text/symbol/SVG/image artwork,
 * automatically clearing a crisp knockout halo around foreground artwork when both are active.
 */
export function decorateLid(
  wasm: any,
  keep: Keep,
  lidSolid: any,
  lidColor: string,
  face: DecoratableFace,
  decor: LidDecorationInput,
  /** `mask`: the region to keep it to, in place of the face's rectangle (a CrossSection in the
   *  solid's print-pose frame). `where`: the face's name, for the parts it makes ('Lid'). */
  opts: { mask?: any; where?: string } = {},
): DecorateResult {
  const hasArt = decor.items.some((item) => item.layers.some((l) => l.shapes.length > 0));
  const hasPat = !!decor.pattern && decor.pattern.shapes.length > 0;
  if (!hasArt && !hasPat) {
    return { lidSolid, extraParts: [] };
  }

  const empty = () => keep(csOf(wasm, [], 'Positive'));
  const toCs = (shapes: Shapes) => {
    const rings = shapesToFaceRings(shapes, face);
    return rings.length ? keep(csOf(wasm, rings, 'Positive')) : empty();
  };

  // Safe clip boundary inside chamfers, bezels, grips and rims
  const clipRing =
    face.cornerStyle === 'chamfer'
      ? chamferedRectRing(
          face.centerX - face.width / 2,
          face.centerX + face.width / 2,
          face.centerY - face.height / 2,
          face.centerY + face.height / 2,
          face.cornerSize,
        )
      : roundedBoxRing(
          face.centerX - face.width / 2,
          face.centerX + face.width / 2,
          face.centerY - face.height / 2,
          face.centerY + face.height / 2,
          face.cornerSize,
          6,
        );
  const safeMask = opts.mask ?? keep(csOf(wasm, [clipRing], 'Positive'));
  const where = opts.where ?? 'Lid';

  const depth = carveDepthOf(face.maxDepth, decor.depth);
  const lidColorLow = lidColor.toLowerCase();

  // Build disjoint 2D regions: foreground artwork first (highest priority), then pattern (clipped by halo).
  interface ColourBucket {
    colour: string;
    role: 'artwork' | 'pattern';
    cs: any;
  }
  const inlayBuckets = new Map<string, ColourBucket>();
  const bucketOrder: string[] = [];
  let carvedCs = empty();
  let artUnion = empty();
  let claimed = empty();

  const addInlay = (colour: string, role: 'artwork' | 'pattern', cs: any) => {
    if (cs.isEmpty()) return;
    // Skip inlay that matches the lid's own filament colour (already solid lid!)
    if (colour.toLowerCase() === lidColorLow) return;
    const key = colour.toLowerCase();
    let b = inlayBuckets.get(key);
    if (!b) {
      b = { colour, role, cs: empty() };
      inlayBuckets.set(key, b);
      bucketOrder.push(key);
    }
    b.cs = keep(b.cs.add(cs));
    if (role === 'artwork') b.role = 'artwork';
  };

  // 1. The things on the lid, the top one first: what it takes, the ones under it do not get.
  //    Each one is laid in or carved on its own; one without a finish takes the lid's.
  let plaques = empty();
  for (let i = decor.items.length - 1; i >= 0; i--) {
    const item = decor.items[i]!;
    const carved = (item.finish ?? decor.finish) === 'carved';
    let whole = empty();
    for (const layer of item.layers) {
      if (!layer.shapes.length) continue;
      let s = toCs(layer.shapes);
      if (s.isEmpty()) continue;
      if (item.boldMm && Math.abs(item.boldMm) > 0.005) {
        s = keep(s.offset(item.boldMm, 'Round', 2, 12));
        if (s.isEmpty()) continue;
      }
      s = keep(s.intersect(safeMask));
      s = keep(s.simplify(DETAIL));
      if (s.isEmpty()) continue;
      whole = keep(whole.add(s));

      const own = keep(s.subtract(claimed));
      if (own.isEmpty()) continue;
      claimed = keep(claimed.add(own));

      if (carved) {
        carvedCs = keep(carvedCs.add(own));
      } else {
        addInlay(layer.colour, 'artwork', own);
      }
    }
    if (whole.isEmpty()) continue;
    artUnion = keep(artUnion.add(whole));

    // A band round the element. The pattern's halo is then measured from the band's outer edge.
    if (!carved && item.outline && item.outline.mm > 0.05) {
      const grown = keep(keep(keep(whole.offset(item.outline.mm, 'Round', 2, 10)).simplify(DETAIL)).intersect(safeMask));
      const band = keep(keep(grown.subtract(claimed)).simplify(DETAIL));
      if (!band.isEmpty()) {
        claimed = keep(claimed.add(band));
        addInlay(item.outline.colour, 'artwork', band);
      }
      artUnion = keep(artUnion.add(grown));
    }

    // A plate behind the element. It takes its ground from whatever lies under it, so a plain one
    // reads as bare lid and a colored one is laid in.
    if (item.plaque && item.plaque.shapes.length) {
      const plate = keep(toCs(item.plaque.shapes).intersect(safeMask));
      if (!plate.isEmpty()) {
        const own = keep(keep(plate.subtract(claimed)).simplify(DETAIL));
        if (!own.isEmpty()) {
          claimed = keep(claimed.add(own));
          if (!carved && item.plaque.colour) addInlay(item.plaque.colour, 'artwork', own);
        }
        plaques = keep(plaques.add(plate));
      }
    }
  }

  // 2. Background pattern, kept a halo away from the artwork and off every plaque
  if (hasPat && decor.pattern) {
    let patCs = toCs(decor.pattern.shapes);
    if (!patCs.isEmpty()) {
      patCs = keep(patCs.intersect(safeMask));
      if (!artUnion.isEmpty()) {
        const knockout =
          decor.haloMm > 0.05
            ? keep(artUnion.offset(decor.haloMm, 'Round', 2, 10))
            : artUnion;
        patCs = keep(patCs.subtract(knockout));
      }
      if (!plaques.isEmpty()) patCs = keep(patCs.subtract(plaques));
      patCs = keep(patCs.subtract(claimed));
      patCs = keep(patCs.simplify(DETAIL));

      if (!patCs.isEmpty()) {
        if (decor.pattern.finish === 'carved') {
          carvedCs = keep(carvedCs.add(patCs));
        } else {
          addInlay(decor.pattern.colour, 'pattern', patCs);
        }
      }
    }
  }

  // 3. Extrude inlay parts & carve matching pockets into the lid at Z = 0..depth
  const z0 = face.z;
  const extrudeRegion = (cs: any, lo: number, hi: number) => {
    if (cs.isEmpty() || hi - lo <= 1e-5) return null;
    const solid = keep(extrude(wasm, cs, hi - lo));
    return Math.abs(lo) > 1e-9 ? keep(solid.translate([0, 0, lo])) : solid;
  };

  const lidCutters: any[] = [];
  const extraParts: DecoratedLidPart[] = [];
  const allInlayCs: any[] = [];

  bucketOrder.forEach((key, idx) => {
    const b = inlayBuckets.get(key)!;
    if (b.cs.isEmpty()) return;
    const cleanCs = keep(b.cs.simplify(DETAIL));
    if (cleanCs.isEmpty()) return;
    allInlayCs.push(cleanCs);
    // Start 0.05 mm below z0 so solid.intersect(lidSolid) slices cleanly at lidSolid's z0 plane
    // instead of intersecting two coplanar Z = z0 faces (which causes triangulation/shading streaks
    // on complex traced images with outlines and plaques).
    const solid = extrudeRegion(cleanCs, z0 - 0.05, z0 + depth);
    if (solid && !solid.isEmpty()) {
      // Intersect with original lid solid so inlay never floats outside angled lid rims/grooves
      const clipped = keep(solid.intersect(lidSolid));
      if (!clipped.isEmpty()) {
        extraParts.push({
          id: `${where === 'Lid' ? '' : `${where.toLowerCase()}-`}${b.role}-${idx}`,
          name: b.role === 'pattern' ? `${where} Pattern` : `${where} Artwork${bucketOrder.length > 1 ? ` ${idx + 1}` : ''}`,
          role: b.role,
          color: b.colour,
          solid: clipped,
        });
      }
    }
  });

  if (allInlayCs.length) {
    const mergedInlayCs = allInlayCs.length > 1 ? keep(keep(wasm.CrossSection.union(allInlayCs)).simplify(DETAIL)) : allInlayCs[0];
    const pocket = extrudeRegion(mergedInlayCs, z0 - 0.05, z0 + depth);
    if (pocket) lidCutters.push(pocket);
  }
  if (!carvedCs.isEmpty()) {
    const carveSolid = extrudeRegion(carvedCs, z0 - 0.05, z0 + depth);
    if (carveSolid) lidCutters.push(carveSolid);
  }

  const finalLid = lidCutters.length ? subtractAll(wasm, keep, lidSolid, lidCutters) : lidSolid;
  // Ensure each inlay solid stays clean (no self-overlap)
  for (const p of extraParts) {
    if (!carvedCs.isEmpty()) {
      const carveSolid = extrudeRegion(carvedCs, z0 - 0.05, z0 + depth + 0.05);
      if (carveSolid) p.solid = subtractAll(wasm, keep, p.solid, [carveSolid]);
    }
  }

  return {
    lidSolid: finalLid,
    extraParts: extraParts.filter((p) => !p.solid.isEmpty()),
  };
}

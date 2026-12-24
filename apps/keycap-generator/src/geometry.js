import * as THREE from 'three';
import { computeBoundsTree, disposeBoundsTree, acceleratedRaycast } from 'three-mesh-bvh';
import { withScope } from '@vostok/manifold';
import { initManifold, geomToManifold, manifoldToGeom, legendPrism } from './manifold.js';

THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
THREE.BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree;
THREE.Mesh.prototype.raycast = acceleratedRaycast;

/** How far below the top a raised legend's outline reaches before it is cut to the cap: enough to
 *  meet the top everywhere under it, too little to reach down a wall. */
const RAISED_FOOT_MM = 0.5;

// Centre the SVG, scale the longer side to widthMM, flip SVG-Y, rotate, then position.
function transformContours(contours, box, { widthMM, centerX, centerY, rotationDeg, mirror }) {
  const cx = (box.min.x + box.max.x) / 2;
  const cy = (box.min.y + box.max.y) / 2;
  const span = Math.max(box.max.x - box.min.x, box.max.y - box.min.y) || 1;
  const s = widthMM / span;
  const sx = s * (mirror ? -1 : 1);
  const a = (rotationDeg * Math.PI) / 180;
  const ca = Math.cos(a), sa = Math.sin(a);
  return contours.map((c) =>
    c.map(([x, y]) => {
      const X = (x - cx) * sx;
      const Y = (y - cy) * -s; // flip SVG Y so the logo reads upright from the top
      return [X * ca - Y * sa + centerX, X * sa + Y * ca + centerY];
    })
  );
}

/**
 * Apply the same center/scale/flip/rotate/translate as transformContours but to a
 * THREE.BufferGeometry (used for stroke-ribbon geometries from SVGLoader.pointsToStroke).
 * Returns a cloned geometry with transformed XY positions; Z is left at 0.
 */
function transformStrokeGeom(geom, box, { widthMM, centerX, centerY, rotationDeg, mirror }) {
  const cx = (box.min.x + box.max.x) / 2;
  const cy = (box.min.y + box.max.y) / 2;
  const span = Math.max(box.max.x - box.min.x, box.max.y - box.min.y) || 1;
  const s = widthMM / span;
  const sx = s * (mirror ? -1 : 1);
  const a = (rotationDeg * Math.PI) / 180;
  const ca = Math.cos(a), sa = Math.sin(a);

  const clone = geom.clone();
  const pos = clone.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i);
    const X = (x - cx) * sx;
    const Y = (y - cy) * -s;
    pos.setXY(i, X * ca - Y * sa + centerX, X * sa + Y * ca + centerY);
  }
  pos.needsUpdate = true;
  return clone;
}

// Lowest/highest cap-surface height under the legend footprint (rays straight down).
// Accepts both contour arrays and transformed stroke BufferGeometries to build the AABB.
function sampleSurface(capGeom, contours, strokeGeoms, topZ) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;

  for (const c of contours) for (const [x, y] of c) {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  for (const sg of strokeGeoms) {
    const pos = sg.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i);
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    }
  }

  if (!capGeom.boundsTree) capGeom.computeBoundsTree();
  const mesh = new THREE.Mesh(capGeom);
  const rc = new THREE.Raycaster();
  rc.firstHitOnly = true;
  const down = new THREE.Vector3(0, 0, -1);
  const o = new THREE.Vector3();
  let lo = Infinity, hi = -Infinity;
  const N = 8;
  for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
    rc.set(o.set(minX + ((maxX - minX) * i) / N, minY + ((maxY - minY) * j) / N, topZ + 5), down);
    const h = rc.intersectObject(mesh, false)[0];
    if (h) { lo = Math.min(lo, h.point.z); hi = Math.max(hi, h.point.z); }
  }
  if (lo === Infinity) { lo = hi = topZ; }
  return { lo, hi, box: { minX, minY, maxX, maxY } };
}

/**
 * Split the keycap into two watertight, mating bodies with the Manifold engine.
 *
 *   prism      = logo silhouette extruded from (lowestSurface - depth) up past the top.
 *                Its filled shapes and its drawn lines are one outline (legendPrism).
 *   logoBody   = cap ∩ prism  -> top IS the real cap surface (follows any curvature),
 *                               >= depth thick, smooth.
 *   keycapBody = cap − prism  -> the exact matching pocket.
 *
 * Manifold keeps both closed by vertex number; that no edge lies on another by position either is
 * the outline's doing (tests/closed-solids.test.mjs).
 */
export async function buildBodies(capGeom, meta, icon, opts) {
  await initManifold();

  const contours    = icon.contours.length
    ? transformContours(icon.contours, icon.box, opts)
    : [];
  const strokeGeoms = (icon.strokeGeoms || []).map(g => transformStrokeGeom(g, icon.box, opts));

  const { lo, hi } = sampleSurface(capGeom, contours, strokeGeoms, meta.topZ);

  // Shine-through mode: extrude the prism the full height of the (now hollow, stem-removed)
  // shell so the legend punches clean through the top wall into the cavity — a light pipe in
  // transparent filament. With the stem gone there's no central material to leave ribbons on.
  //
  // A raised legend stands ON the top instead (see below). Its prism only has to reach a little
  // below the top: deeper, it would also take in the lifted walls where the outline overhangs
  // the edge, which a tapered wall puts just outside the real one.
  const raised = opts.raisedMM > 0 ? opts.raisedMM : 0;
  const capBottomZ = meta.bbox.min[2];
  const bottomZ = raised ? lo - RAISED_FOOT_MM : opts.through ? capBottomZ - 1 : lo - opts.depth;
  const height  = meta.topZ + 3 + raised - bottomZ;

  // Every manifold object the carve makes is kept, and freed when it ends even when a step
  // throws: the WASM heap only grows, and a legend that failed half way used to leave the cap
  // and the prism in it. What comes out is plain three.js geometry, copied out of WASM memory.
  //
  // A union's inputs are still freed the moment the union is made, as they always were: manifold
  // evaluates lazily and flattens a chain of unions only when nothing else holds its parts, so
  // keeping them alive to the end changes how it triangulates the result. The scope's second
  // free of an object already freed is a no-op.
  return withScope((keep) => {
    let cap = keep(geomToManifold(capGeom));

    if (opts.homingBump && opts.homingBumpGeom) {
      const homingBumpManifold = keep(geomToManifold(opts.homingBumpGeom));
      // Align homing bump from 1u coordinate system to current keycap's center and topZ height.
      const translateX = meta.center[0] - 0.7617388490000003;
      const translateY = meta.center[1] - (-0.5153479989999994);
      // Sunk a hair into the top. Tops sit at slightly different heights, and a bump that floats
      // 0.00005 mm above one is never joined to it: the file rounds the two skins onto each other.
      const translateZ = meta.topZ - 11.8322514 - 0.01;
      const translatedBump = keep(homingBumpManifold.translate([translateX, translateY, translateZ]));
      const mergedCap = keep(cap.add(translatedBump));
      cap.delete();
      homingBumpManifold.delete();
      translatedBump.delete();
      cap = mergedCap;
    }

    // Build the prism: the filled shapes and the drawn lines, one outline stood up.
    // `boldMM` grows the outline all round — a print concern more than a styling one, since a
    // legend thinner than a couple of extrusion widths comes out ragged. Absent (0) by default,
    // so the single-cap path is unchanged.
    const bold = opts.boldMM || 0;
    const prism = legendPrism(contours, strokeGeoms, bottomZ, height, bold);
    if (!prism) throw new Error('No geometry to extrude for this icon.');
    keep(prism);

    // Raised: the legend's body is the cap's own top lifted by `raised`, inside the outline, less
    // the cap. So it is exactly `raised` thick above whatever the top does (a dish, the bump, the
    // round-over at the edge), and the cap itself is not carved. Legends already on the cap
    // (`opts.avoid`, the earlier passes of carveCap) are taken out of it, so two raised legends
    // that touch never claim the same space.
    if (raised) {
      const lifted = keep(cap.translate([0, 0, raised]));
      const inside = keep(lifted.intersect(prism));
      let logo = keep(inside.subtract(cap));
      for (const g of opts.avoid ?? []) {
        if (!g) continue;
        const other = keep(geomToManifold(g));
        // Lifted a hair as well: the two tops are level but for rounding, which left a film of
        // this legend, with no thickness, lying on the other.
        const above = keep(other.translate([0, 0, 0.01]));
        const under = keep(logo.subtract(above));
        const less = keep(under.subtract(other));
        logo.delete();
        above.delete();
        under.delete();
        other.delete();
        logo = less;
      }
      return { keycapGeometry: manifoldToGeom(cap), logoGeometry: manifoldToGeom(logo), surfaceVariation: hi - lo };
    }

    // Single-colour mode: only carve the recess (cap − prism) and skip the separate legend
    // body, so the whole cap prints in one filament with the icon engraved into the top.
    const logoM  = opts.singleColor ? null : keep(cap.intersect(prism));
    const bodyM  = keep(cap.subtract(prism));

    const logoGeometry    = logoM ? manifoldToGeom(logoM) : null;
    const keycapGeometry  = manifoldToGeom(bodyM);
    return { keycapGeometry, logoGeometry, surfaceVariation: hi - lo };
  });
}

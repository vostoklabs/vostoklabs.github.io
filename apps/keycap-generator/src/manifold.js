import * as THREE from 'three';
import ManifoldModule from 'manifold-3d';
import wasmUrl from 'manifold-3d/manifold.wasm?url';
import { csOf, extrude, ringsOf, withScope } from '@vostok/manifold';
import { weldPositions } from './meshUtils.js';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

let api = null;

// Load the Manifold WASM once. `locateFile` points Emscripten at the asset Vite serves.
export async function initManifold() {
  if (api) return api;
  const wasm = await ManifoldModule({ locateFile: () => wasmUrl });
  wasm.setup();
  api = wasm;
  return api;
}

// The initialized module itself, for a caller that builds geometry directly against
// Manifold/CrossSection/Mesh rather than through this file's geomToManifold/manifoldToGeom pair
// (fitTest.js, which takes it as a dependency so it never has to import this file — see its own
// header comment for why). Null until initManifold() has resolved at least once.
export function getManifoldApi() {
  return api;
}

// three geometry -> Manifold solid (must be welded/watertight first).
export function geomToManifold(geom) {
  const g = weldPositions(geom);
  const { Manifold, Mesh } = api;
  const mesh = new Mesh({
    numProp: 3,
    vertProperties: new Float32Array(g.getAttribute('position').array),
    triVerts: new Uint32Array(g.getIndex().array),
  });
  return Manifold.ofMesh(mesh);
}

// Manifold solid -> three geometry. Copies out of WASM memory so it survives delete().
// Returns the clean, indexed, 2-manifold mesh exactly as Manifold produced it — this is
// what the 3MF export must use. (For preview shading, run it through creaseNormals.)
export function manifoldToGeom(man) {
  const m = man.getMesh();
  const np = m.numProp;
  const vp = m.vertProperties;
  const pos = new Float32Array(m.numVert * 3);
  for (let i = 0; i < m.numVert; i++) {
    pos[i * 3]     = vp[i * np];
    pos[i * 3 + 1] = vp[i * np + 1];
    pos[i * 3 + 2] = vp[i * np + 2];
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(m.triVerts), 1));
  g.computeVertexNormals();
  return g;
}

// Split vertex normals at sharp corners (>creaseAngle) while keeping curved surfaces
// smooth — for nicer PREVIEW shading only. Produces a non-indexed clone; never feed it to
// the 3MF export, since re-welding thin features (e.g. the stem cross) can fuse vertices
// and introduce non-manifold edges. Export manifoldToGeom()'s indexed output instead.
export function creaseNormals(geom, creaseAngleDeg = 30) {
  return toCreasedNormals(geom, (creaseAngleDeg * Math.PI) / 180);
}

/**
 * Fatten (or thin) a 2-D cross-section by `bold` mm all round.
 *
 * This is what a boldness control actually is on a carved legend: the outline grown outward,
 * not a heavier typeface. It matters for printing rather than for looks — a stroke thinner
 * than about two extrusion widths comes out flaky, and the thin faces in the bundled set
 * (and every lucide icon, which is a 2/24 stroke) sit right at that edge.
 *
 * Round joins because letters have curves and a mitre would grow spikes off every corner.
 * Frees `cs` once it has grown it and returns whichever section the caller should use, kept in
 * the caller's scope so a throw further on still frees it.
 */
function embolden(cs, bold, keep) {
  if (!bold) return cs;
  const grown = keep(cs.offset(bold, 'Round', 2, 16));
  cs.delete();
  return grown;
}

/**
 * The smallest gap or touch that survives being cut and written: a file keeps 0.0001 mm. Well
 * under what a nozzle can draw, so an outline moved by it is the same outline.
 */
const SEAM_MM = 0.002;

/**
 * Whether an outline touches itself at a point: two of its corners on one spot, as written. Corners
 * that follow each other onto one spot are only a very short side.
 */
function touchesItself(section) {
  const seen = new Set();
  for (const ring of ringsOf(section)) {
    const spots = ring.map(([x, y]) => `${Math.round(x * 1e4)},${Math.round(y * 1e4)}`);
    for (let i = 0; i < spots.length; i++) {
      if (spots[i] === spots[(i + 1) % spots.length]) continue;
      if (seen.has(spots[i])) return true;
      seen.add(spots[i]);
    }
  }
  return false;
}

/**
 * The lines of a drawing as one clean outline. Each line comes as a ribbon of flat triangles
 * (three's pointsToStroke) that overlap at the joins and, rounded, do not quite meet along their
 * sides: united as they are they leave hairline slits, hundreds in some icons. Growing the whole by
 * `SEAM_MM` and shrinking it back closes them, and the points that then say nothing are dropped.
 */
function ribbonSection(strokeGeoms, keep) {
  const triangles = [];
  for (const geom of strokeGeoms) {
    const pos = geom.getAttribute('position');
    const idx = geom.getIndex();
    const corners = idx ? idx.count : pos.count;
    const before = triangles.length;
    for (let i = 0; i < corners; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => {
        const v = idx ? idx.getX(i + k) : i + k;
        return [pos.getX(v), pos.getY(v)];
      });
      // Signed area: positive = CCW, negative = CW. A triangle with none has nothing to add.
      const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
      if (Math.abs(area) < 1e-12) continue;
      triangles.push(area > 0 ? [a, b, c] : [a, c, b]);
    }
    if (triangles.length === before) throw new Error('Stroke geometry produced no usable triangles.');
  }
  if (!triangles.length) return null;
  return keep(csOf(api, triangles, 'NonZero'));
}

/**
 * A legend's outline stood up as one prism from bottomZ to bottomZ + height: the filled shapes and
 * the drawn lines together, or null when there is neither. The caller owns the solid.
 *
 * NonZero fill matches SVG and unions paths that cross. Fills and lines are united flat, before
 * they are stood up: two prisms united as solids keep slivers where their walls cross.
 *
 * @param {Array<Array<[number, number]>>} contours  filled shapes, in mm
 * @param {THREE.BufferGeometry[]} strokeGeoms  lines, as flat triangles in mm
 */
export function legendPrism(contours, strokeGeoms, bottomZ, height, bold = 0) {
  return withScope((keep) => {
    const lines = ribbonSection(strokeGeoms, keep);
    let section = contours.length ? keep(csOf(api, contours, 'NonZero')) : lines;
    if (!section) return null;
    if (lines) {
      const whole = section === lines ? lines : keep(section.add(lines));
      const grown = keep(whole.offset(SEAM_MM, 'Miter', 2));
      const back = keep(grown.offset(-SEAM_MM, 'Miter', 2));
      section = keep(back.simplify(SEAM_MM));
    }
    if (section.isEmpty()) return null;
    section = embolden(section, bold, keep);
    // Thinned away to nothing: an empty solid, which takes nothing from the cap. Standing up an
    // empty outline gives an invalid one instead, and the cap it is cut from comes out empty too.
    if (section.isEmpty()) return api.Manifold.union([]);
    // Two shapes that meet at a corner (a pixel letter's diagonals) share one upright edge between
    // four walls, which no solid can have. A hair wider, they join there.
    for (let i = 0; i < 3 && touchesItself(section); i++) section = keep(section.offset(SEAM_MM, 'Miter', 2));
    const solid = keep(extrude(api, section, height));
    return solid.translate([0, 0, bottomZ]);
  });
}

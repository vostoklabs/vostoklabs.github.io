// Mesh to CAD: an STL made by a CAD package back into a solid with real faces and edges.
//
// Two steps, with a person's check between them if they want one: `readPart` finds the faces and
// what each is (flat, cylinder, cone, sphere, torus, revolved, extruded, or free-form);
// `makeStep` gives every free-form face a sheet, builds the solid and writes the file.
// `stlToStep` is both, unchecked.

import { type Mesh, type MeshInput, buildIndexedMesh, buildMesh, flattenSlivers, indexedToSoup, meshHealth, parseStl, triVerts, vtx } from './mesh';
import { type Region, type SegmentOptions } from './segment';
import { seedFaces, mainFirst } from './reading';
import { absorbSpecks, joinSameSurface } from './frames';
import { coverScraps, flatUnits, smoothParts } from './scraps';
import { mergeSmoothSheets, sheetsOver } from './regions';
import { floatPrecision } from './structure';
import { gaussExtrusions } from './extrude';
import { pullBsplineSeams } from './seam';
import { growOnSurfaces, readLeftovers, unprovenFree } from './features';
import { joinSwept } from './merge';
import { chainRounds } from './chains';
import { sheetAreas } from './regions';
import { type Surface, distance, fitPlane, normalAt } from './surfaces';
import { type V3, madd, maxOf } from './linalg';
import { freeformFaces } from './freeform';
import { writeStep } from './step';
import { buildBrep } from './topology';
import { closeMesh, orientClosedBodies } from './repair';
import { snapSurfaces } from './snap';
import { type FileCheck, checkFile } from './check';
import { type PreviewFace, previewSolid } from './preview';
import { type Reading } from './review';

export type { PreviewFace, FileCheck, MeshInput };
export { type Reading, type ReviewFace, type FaceKind, type EditResult, reviewFaces, setKind, joinFaces, describe } from './review';

export type ConvertOptions = Partial<SegmentOptions>;

export type ConvertReport = {
  triangles: number;
  openEdges: number;
  /** Edges shared by more than two triangles in the input mesh. */
  nonManifoldEdges: number;
  /** Holes in the mesh that were covered to make a solid. */
  holes: number;
  /** Small stray open sheets dropped when closed solids already existed. */
  droppedSheets: number;
  /** Triangles removed as part of dropped stray open sheets. */
  droppedTriangles: number;
  /** Enclosed internal cavities preserved with inward orientation. */
  cavities: number;
  faces: Record<string, number>;
  freeForm: number;
  edges: Record<string, number>;
  /** Largest distance from a mesh vertex to its face's surface (mm). */
  maxError: number;
  /** Largest distance from the solid's faces, as drawn, to the STL triangles they stand for (mm). */
  offMesh: number;
  /** Radii and angles rounded to the designer's numbers. */
  snapped: number;
  /** What a CAD program will make of the file. */
  check: FileCheck;
  options: SegmentOptions;
  ms: number;
};

/** How far a conversion has got: `done` rises from 0 and stays below 1 until the result is back. */
export type ConvertProgress = { done: number; text: string };

/**
 * Where each stage starts on the bar, from timed conversions of parts of 7,000 to 350,000
 * triangles: finding faces is a tenth of the time on a part that is all free-form and nearly
 * half on one that is mostly flat and round, the sheets most of the rest. A part with no
 * free-form areas simply jumps across the share for the sheets. Every stage that can take more
 * than a few seconds reports as it goes (faces, sheets, the solid, the drawing).
 */
/** Surfaces a CAD importer cannot trim as written (self-crossing torus or radius 50x wider than the face). */
function degenerateFaces(b: ReturnType<typeof buildBrep>): Set<number> {
  const across = b.faces.map(() => 0);
  const firstPoint: (V3 | null)[] = b.faces.map(() => null);
  for (const e of b.edges) for (const f of e.faces) for (const p of e.points) {
    const q = firstPoint[f];
    if (!q) firstPoint[f] = p;
    else across[f] = Math.max(across[f], Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]));
  }
  const bad = new Set<number>();
  b.faces.forEach((f, i) => {
    const s = f.surf;
    if (s.kind === 'torus' && s.R < s.r) { bad.add(i); return; }
    const radius = s.kind === 'cylinder' || s.kind === 'sphere' || s.kind === 'torus' ? s.r : 0;
    if (radius > 50 * Math.max(across[i] * 2, 1e-3) && radius > 10) bad.add(i);
  });
  return bad;
}

const BAR = { read: 0, faces: 0.02, swept: 0.16, struct: 0.19, grow: 0.25, sheets: 0.29, solid: 0.86, write: 0.94, view: 0.95 };

type Tell = (done: number, text: string) => void;

/** Passes a report on when the words change or the bar has moved half a percent, so a loop can report every step. */
function reporter(onProgress: (p: ConvertProgress) => void, from = 0, to = 1): Tell {
  let shown = -1, said = '';
  return (at, text) => {
    // Each step has a bar of its own: the share of the whole it covers, stretched to fill it.
    const done = Math.max(0, Math.min(1, (at - from) / (to - from)));
    if (text === said && done - shown < 0.005) return;
    shown = done;
    said = text;
    onProgress({ done, text });
  };
}

/** The STL itself, for drawing beside the solid: xyz per vertex and three vertices per triangle. */
export type PreviewMesh = { positions: Float32Array; indices: Uint32Array };

/** Tolerances scaled to the part, and the length of its diagonal. */
function defaults(mesh: Mesh, options: ConvertOptions): SegmentOptions & { diag: number } {
  let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let v = 0; v < mesh.pos.length / 3; v++) {
    const p = vtx(mesh.pos, v);
    lo = lo.map((x, i) => Math.min(x, p[i]));
    hi = hi.map((x, i) => Math.max(x, p[i]));
  }
  const diag = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
  const measured = floatPrecision(mesh);
  return {
    // CAD exporters put vertices on the surface to float precision (~1e-7 of the coordinates);
    // 3MF/OBJ/ASCII meshes quantized to 3–4 decimals get their measured planar precision.
    eps: Math.max(1e-4, 1e-6 * diag, measured),
    // Only a sanity bound on how far a facet may bow off its surface; evenFacets does the real work.
    chord: Math.max(0.5, 1e-2 * diag),
    smoothAngle: (40 * Math.PI) / 180,
    clean: true,
    ...options,
    diag,
  };
}

/** The input mesh as a closed, consistently oriented mesh, which is what every stage after this relies on. */
function readMesh(input: MeshInput) {
  let read: Mesh;
  if (input instanceof Uint8Array) {
    read = buildMesh(parseStl(input));
  } else {
    const indexed = buildIndexedMesh(input.positions, input.indices);
    const idxHealth = meshHealth(indexed);
    if (idxHealth.open === 0 && idxHealth.nonManifold === 0) {
      read = indexed;
    } else {
      const welded = buildMesh(indexedToSoup(input.positions, input.indices));
      const weldHealth = meshHealth(welded);
      // Prefer per-component indexed topology when global welding would fuse touching shells into massive non-manifold edges.
      read = idxHealth.open === 0 && idxHealth.nonManifold < weldHealth.nonManifold ? indexed : welded;
    }
  }
  if (!read.tri.length) throw new Error('there are no triangles in it');
  const health = meshHealth(read);
  if (!health.open) {
    const oriented = orientClosedBodies(read);
    return { mesh: oriented.mesh, health, holes: 0, droppedSheets: 0, droppedTriangles: 0, cavities: oriented.cavities };
  }
  const repaired = closeMesh(read);
  if (meshHealth(repaired.mesh).open) throw new Error('its surface could not be closed');
  return { ...repaired, health };
}

/** The mesh read into faces, each with what it is: what a person checks before the STEP is made. */
export function readPart(input: MeshInput, options: ConvertOptions = {}, onProgress: (p: ConvertProgress) => void = () => {}): Reading {
  const tell = reporter(onProgress, BAR.read, BAR.sheets);
  tell(BAR.read, 'Reading the mesh');
  const { mesh, health, holes, droppedSheets, droppedTriangles, cavities } = readMesh(input);
  const { diag, ...opt } = defaults(mesh, options);
  const { whole, ...read } = recogniseFaces(mesh, opt, tell, holes);
  return { mesh, opt, diag, health, holes, droppedSheets, droppedTriangles, cavities, ...read, joined: new Set(whole), version: 0 };
}

/** The STEP from a reading, as it stands after any corrections. */
export function makeStep(
  r: Reading, name = 'Part', onProgress: (p: ConvertProgress) => void = () => {},
): { step: string; report: ConvertReport; faces: PreviewFace[]; stl: PreviewMesh; regions?: Region[]; label?: Int32Array } {
  const t0 = performance.now();
  const tell = reporter(onProgress, BAR.sheets, 1);
  const { mesh, opt, diag } = r;
  const filled = fillFaces(mesh, opt, r, tell);
  let { label, regions } = filled;
  const { brokenJoins, facets } = filled;
  const free = regions.filter((g) => !g.surf).length;
  if (free) throw new Error(`${free} free-form face(s): not supported yet`);
  const snapped = snapSurfaces(mesh, regions, opt.eps);
  const tol = Math.max(opt.eps * 4, 1e-3);
  tell(BAR.solid, 'Building the solid');
  // On a part of thousands of faces these two take a minute between them, so they report too.
  let brep = buildBrep(mesh, label, regions, tol, (share) => tell(BAR.solid + (BAR.write - BAR.solid) * share, 'Building the solid'));
  // Only replace surfaces that are geometrically degenerate for STEP importers (e.g. self-crossing
  // tori or huge-radius fits) — and refit each as a single smooth B-spline sheet first, never
  // domino-shattering valid smooth faces into thousands of raw STL triangles over a seam gap.
  let flattened = 0;
  const bad = degenerateFaces(brep);
  if (bad.size) {
    const out = new Set<number>();
    for (const f of bad) for (const t of brep.facets?.tris[f] ?? []) if (label[t] >= 0 && regions[label[t]].surf?.kind !== 'plane') out.add(label[t]);
    if (out.size) {
      const keep = regions.filter((_, i) => !out.has(i));
      const replaced: Region[] = [];
      for (const i of out) {
        const sheets = sheetsOver(mesh, regions[i].tris);
        if (sheets) {
          replaced.push(...sheets);
        } else {
          for (const unit of flatUnits(mesh, regions[i].tris, opt.eps)) {
            const vs = [...new Set(unit.flatMap((t) => triVerts(mesh, t)))].map((v) => vtx(mesh.pos, v));
            const plane = fitPlane(vs);
            replaced.push({ tris: unit, surf: plane, err: maxOf(vs.map((p) => Math.abs(distance(plane, p)))) });
          }
          flattened++;
        }
      }
      regions = [...keep, ...replaced];
      label = new Int32Array(mesh.tri.length / 3).fill(-1);
      regions.forEach((g, i) => g.tris.forEach((t) => (label[t] = i)));
      tell(BAR.solid, 'Refining degenerate surfaces');
      brep = buildBrep(mesh, label, regions, tol, (share) => tell(BAR.solid + (BAR.write - BAR.solid) * share, 'Refining degenerate surfaces'));
    }
  }
  if (opt.clean !== false) brep = pullBsplineSeams(mesh, regions, brep, tol).brep;
  tell(BAR.write, 'Writing the STEP file');
  const step = writeStep(brep, name, tol);
  const check = checkFile(brep, tol, regions.map((g) => g.tris.reduce((a, t) => a + mesh.area[t], 0)));
  if (r.droppedSheets) check.notes.unshift(`${r.droppedSheets} small stray open ${r.droppedSheets === 1 ? 'sheet was' : 'sheets were'} removed (${r.droppedTriangles} triangles).`);
  if (r.holes) check.notes.unshift(`${r.holes} open ${r.holes === 1 ? 'hole was' : 'holes were'} covered to close the solid.`);
  if (r.cavities) check.notes.unshift(`${r.cavities} enclosed internal ${r.cavities === 1 ? 'cavity was' : 'cavities were'} preserved as ${r.cavities === 1 ? 'a void' : 'voids'}.`);
  if (flattened) check.notes.unshift(`${flattened} ${flattened === 1 ? 'face did' : 'faces did'} not close with ${flattened === 1 ? 'its' : 'their'} neighbours and ${flattened === 1 ? 'is' : 'are'} left as the STL's own flat facets, so the solid closes.`);
  if (facets) check.notes.unshift(`${facets} ${facets === 1 ? 'face is' : 'faces are'} left as the STL's own flat facets: no smooth surface holds ${facets === 1 ? 'it' : 'them'}.`);
  if (brokenJoins) check.notes.unshift(`${brokenJoins} joined ${brokenJoins === 1 ? 'face' : 'faces'} could not be one smooth face, and ${brokenJoins === 1 ? 'was' : 'were'} left as found.`);
  tell(BAR.view, 'Drawing the solid');
  const view = previewSolid(mesh, regions, brep, diag, (share) => tell(BAR.view + (1 - BAR.view) * share, 'Drawing the solid'));
  const faces: Record<string, number> = {};
  for (const g of regions) { const k = g.surf?.kind ?? 'free-form'; faces[k] = (faces[k] ?? 0) + 1; }
  const edges: Record<string, number> = {};
  for (const e of brep.edges) edges[e.curve.kind] = (edges[e.curve.kind] ?? 0) + 1;
  return {
    step,
    faces: view.faces,
    stl: { positions: new Float32Array(mesh.pos), indices: new Uint32Array(mesh.tri) },
    regions, label,
    report: {
      triangles: r.health.triangles,
      openEdges: r.health.open,
      nonManifoldEdges: r.health.nonManifold,
      holes: r.holes,
      droppedSheets: r.droppedSheets,
      droppedTriangles: r.droppedTriangles,
      cavities: r.cavities,
      faces, freeForm: free, edges,
      maxError: Math.max(0, maxOf(regions.map((g) => g.err))), offMesh: view.off, snapped, check, options: opt, ms: Math.round(performance.now() - t0),
    },
  };
}

export function stlToStep(
  input: MeshInput,
  name = 'Part',
  options: ConvertOptions = {},
  onProgress: (p: ConvertProgress) => void = () => {},
): { step: string; report: ConvertReport; faces: PreviewFace[]; stl: PreviewMesh } {
  // One bar for both steps: reading takes its share of it, making the rest.
  const r = readPart(input, options, (p) => onProgress({ done: p.done * BAR.sheets, text: p.text }));
  return makeStep(r, name, (p) => onProgress({ done: BAR.sheets + p.done * (1 - BAR.sheets), text: p.text }));
}

/** The point on the surface nearest p (two steps along the normal), or null without one. */
function projectOnto(s: Surface | null, p: V3): V3 | null {
  if (!s) return null;
  let q = p;
  for (let i = 0; i < 2; i++) q = madd(q, normalAt(s, q), -distance(s, q));
  return q;
}

/**
 * The faces, read the way the part was designed: analytic faces from the segmenter, revolved and
 * extruded ones from their profiles, one list of surfaces; then only the faces that prove their
 * surface are kept, grown over every triangle lying on them, and pieces of one surface joined,
 * until nothing changes. Then each round from start to end is one face, and each free-form area
 * one sheet. No pass undoes another.
 */
function recogniseFaces(mesh: Mesh, opt: SegmentOptions, tell: Tell, holes = 0): { found: Region[]; source: Int32Array; faces: Region[]; whole: Region[] } {
  const finding = 'Finding flat and round faces';
  tell(BAR.faces, finding);
  flattenSlivers(mesh, opt.eps);
  // The segmenter's faces: analytic, swept, one list of surfaces, simple faces joined.
  const found = seedFaces(mesh, opt, (share) => tell(BAR.faces + (BAR.swept - BAR.faces) * share, finding), () => tell(BAR.swept, 'Finding swept faces'));
  const source = new Int32Array(mesh.tri.length / 3);
  found.forEach((r, i) => r.tris.forEach((t) => (source[t] = i)));
  // The mesh's own structure, the exact main faces and the rounds rolled between them first (on a
  // CAD export). Today's reading then runs on the whole part with them inside it as fixed faces (see
  // Region.keep): with none, it is the reading the engine has always done.
  // A mesh with holes the reading had to cover is not a CAD export as written, and the covers are
  // no faces of the part: the engine's reading takes it whole.
  tell(BAR.struct, 'Analysing CAD structure');
  const first = (globalThis as { __oldOrder?: boolean }).__oldOrder || holes > 0 ? null : mainFirst(mesh, found, opt.eps);
  const stage = (globalThis as { __stage?: (name: string, faces: Region[]) => void }).__stage;
  tell(BAR.grow, 'Growing analytic surfaces');
  let faces: Region[];
  if (!first?.main) faces = todaysReading(mesh, found, opt, stage ? (name, f) => stage(name, f) : undefined, tell);
  else {
    stage?.('main faces', first.main);
    stage?.('rounds', first.frozen);
    faces = todaysReading(mesh, [...first.frozen, ...first.start], opt, stage, tell);
  }
  // A rolled round with a free centre-line stays one face for one sheet.
  return { found, source, faces, whole: faces.filter((f) => f.keep === 'round' && !f.surf) };
}

/**
 * The reading the engine has always done, on the faces it is given: proven faces grown over every
 * triangle that lies on their surfaces, the rest read whole, pieces of one surface joined, again
 * until nothing changes (a join can show a surface, a fan of wedges a torus, that the triangles
 * between the pieces lie on); then faces that never showed a surface are free-form, each round
 * from start to end is one face, and free-form areas and scraps take one sheet each.
 */
function todaysReading(mesh: Mesh, start: Region[], opt: SegmentOptions, stage?: (name: string, faces: Region[]) => void, tell?: Tell): Region[] {
  let faces = start;
  for (let round = 0; round < 4; round++) {
    tell?.(BAR.grow + (BAR.sheets - BAR.grow) * (0.5 * (round / 4)), 'Growing analytic surfaces');
    const grown = growOnSurfaces(mesh, faces, opt);
    const next = joinSwept(mesh, joinSameSurface(mesh, [...grown.faces, ...readLeftovers(mesh, grown.pool, opt)], opt), opt);
    const same = next.length === faces.length;
    faces = next;
    if (same) break;
  }
  faces = unprovenFree(mesh, faces);
  stage?.('leftover reading', faces);
  // Faces decided before this reading are not chained: a round is finished, a main face exact.
  if (!(globalThis as { __noChains?: boolean }).__noChains) {
    const fixed = faces.filter((f) => f.keep);
    faces = fixed.length ? [...chainRounds(mesh, faces.filter((f) => !f.keep), opt), ...fixed] : chainRounds(mesh, faces, opt);
  }
  // First let tiny specks join any neighbouring analytic surface that already holds their vertices.
  faces = absorbSpecks(mesh, faces);
  // A curved speck (< 0.01 mm², e.g. a tiny fake torus at a 3-round corner) or a flat speck smoothly
  // touching free-form facets becomes free-form so `sheetAreas` can merge it into one corner sheet;
  // an isolated exact-flat facet bounded by sharp creases (e.g. micro-text or fine knurling) keeps its plane.
  const speckLabel = new Int32Array(mesh.tri.length / 3).fill(-1);
  faces.forEach((f, i) => f.tris.forEach((t) => (speckLabel[t] = i)));
  const isSpeck = faces.map((f) => !f.keep && f.tris.reduce((a, t) => a + mesh.area[t], 0) < SPECK);
  const SHARP_COS = Math.cos((30 * Math.PI) / 180);
  faces = faces.map((f, i) => {
    if (!isSpeck[i] || f.surf?.kind === 'bspline') return f;
    if (f.surf?.kind === 'plane' && f.err <= opt.eps) {
      let touchesFreeOrCurvedSpeck = false;
      for (const t of f.tris) {
        for (let k = 0; k < 3; k++) {
          const w = mesh.adj[t * 3 + k];
          if (w < 0 || speckLabel[w] === i || speckLabel[w] < 0) continue;
          const d = mesh.normal[t * 3] * mesh.normal[w * 3] + mesh.normal[t * 3 + 1] * mesh.normal[w * 3 + 1] + mesh.normal[t * 3 + 2] * mesh.normal[w * 3 + 2];
          if (d < SHARP_COS) continue;
          const nb = faces[speckLabel[w]];
          if (!nb.surf || nb.surf.kind === 'bspline' || (isSpeck[speckLabel[w]] && nb.surf.kind !== 'plane')) {
            touchesFreeOrCurvedSpeck = true;
            break;
          }
        }
        if (touchesFreeOrCurvedSpeck) break;
      }
      if (!touchesFreeOrCurvedSpeck) return f;
    }
    return { ...f, surf: null, err: 0 };
  });
  tell?.(BAR.grow + (BAR.sheets - BAR.grow) * 0.7, 'Fitting swept and free-form areas');
  faces = gaussExtrusions(mesh, faces, opt);
  if (!(globalThis as { __noSheets?: boolean }).__noSheets) faces = sheetAreas(mesh, faces, opt);
  faces = absorbSpecks(mesh, faces);
  if (opt.clean !== false) faces = joinSameSurface(mesh, faces, opt);
  stage?.('chains and sheets', faces);
  return faces;
}

/**
 * Every free-form face given a sheet; what no sheet takes is covered by the rules for scraps
 * (`coverScraps`), never handed back as the one-triangle faces it was first found as.
 */
function fillFaces(mesh: Mesh, opt: SegmentOptions, r: Reading, tell: Tell): { label: Int32Array; regions: Region[]; brokenJoins: number; facets: number } {
  const free = r.faces.filter((f) => !f.surf);
  const toFit = free.map((f) => f.tris);
  // Copies: the reading stays as the person left it, whatever the sheets do.
  const given = r.faces.map((f) => ({ ...f }));
  let sheets = freeformFaces(mesh, given, {
    ...opt, project: projectOnto, distance: (s, p) => distance(s as Surface, p), patches: toFit,
    keepWhole: free.map((f) => r.joined.has(f)),
    progress: (share, text) => tell(BAR.sheets + (BAR.solid - BAR.sheets) * share, text),
  }) as Region[];
  // What a patch left, in smooth pieces, is offered to the fitter once more on its own: the cuts
  // that failed were made for the whole patch, and a piece of it can hold a sheet of its own.
  const unfitted: number[] = [];
  for (const g of sheets) if (!g.surf) for (const t of g.tris) unfitted.push(t);
  const again = smoothParts(mesh, unfitted).filter((p) => p.length >= REFIT_LEAST);
  if (again.length) {
    sheets = freeformFaces(mesh, sheets, {
      ...opt, project: projectOnto, distance: (s, p) => distance(s as Surface, p), patches: again,
      progress: (share, text) => tell(BAR.solid - 0.01 + 0.01 * share, text),
    }) as Region[];
  }
  const left: number[] = [];
  for (const g of sheets) if (!g.surf) for (const t of g.tris) left.push(t);
  const covered = coverScraps(mesh, sheets.filter((g) => g.surf), left, opt.eps, opt.clean !== false);
  const regions = mergeSmoothSheets(mesh, covered.faces, opt.clean !== false);
  const { facets } = covered;
  const label = new Int32Array(mesh.tri.length / 3).fill(-1);
  regions.forEach((g, i) => g.tris.forEach((t) => (label[t] = i)));
  // A joined free-form face that took no single sheet.
  const brokenJoins = free.filter((f) => r.joined.has(f) && label[f.tris[0]] >= 0 && regions[label[f.tris[0]]].tris.length !== f.tris.length).length;
  return { label, regions, brokenJoins, facets };
}

/** The smallest face there is (mm²). */
const SPECK = 0.01;

/** The fewest triangles a piece the sheets left is offered to the fitter again with. */
const REFIT_LEAST = 4;

/** Debugging: the faces found, without building a solid. */
export function analyse(input: MeshInput, options: ConvertOptions = {}) {
  const r = readPart(input, options);
  const { label, regions } = fillFaces(r.mesh, r.opt, r, () => {});
  return { mesh: r.mesh, opt: { ...r.opt, diag: r.diag }, label, regions };
}

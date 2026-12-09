// Someone's own model with clips or hooks grown onto its flattest side, built in the worker with
// manifold-3d. Takes plain data and no DOM, so a node test runs it as it is.
//
// The worker holds the model between builds (a file is read once, `loadModel`), and holds it turned
// to the board until the model or the side changes: a press on a hook rebuilds only the mounts.
// Until a file comes, the model is a sample pen cup with a flat back.
//
// Module frame, as every accessory's: x across, z up, the side against the board on y = 0 and the
// model in front of it, toward -y. A mount goes where its whole root lies on the flat of that side.
import { csOf, extrude, withScope } from '@vostok/manifold';
import { readModel } from '@vostok/export/read';
import { CLIP, PITCH, type Clip, type Fit, type HangCount } from '@vostok/pegboard';
import { boardPiece, meshOut, mountAt, mountsOn, placeMounts, type Back, type Hang, type Placing, type RGB } from '@vostok/pegboard/solids';
import { supportsFor, type BuildResult } from './build';
import { prepareModel, type ModelInfo, type PreparedModel } from '../model/prepare';
import { MODEL_MISSING, SAMPLE } from '../model/words';
import { buriedVoids, chosenSide, faceAt, flattestSide, placeSide, soupOf, unturn, type Placed, type Side, type Soup, type Vec3 } from '../model/orient';

export type { ModelInfo, Vec3 };
export { MODEL_MISSING, SAMPLE };

export interface ModelSpec {
  kind: 'model';
  /** Which model: a file brought in (`loadModel`), or '' for the sample. */
  key: string;
  /** The side against the board, a direction in the model's own frame; null for its largest flat
   *  side that stands upright. */
  back: Vec3 | null;
  hang: Hang;
  hangCount?: HangCount | null;
  place?: Placing;
  fit: Fit;
  /** The board's thickness, mm: the hooks' and clips' stems span it. Absent, the 5 mm board. */
  boardThickness?: number;
  color: RGB;
  /** The covert mark's seed; empty for none. */
  seed: string;
  board: boolean;
}

/** Read a file into the worker: it replaces the file before it. */
export interface ModelLoad {
  kind: 'model-load';
  key: string;
  name: string;
  bytes: ArrayBuffer;
}

/** Which way the face at a point of the model faces, in the model's own frame: the side a press on
 *  the stage chose. */
export interface ModelFace {
  kind: 'model-face';
  key: string;
  back: Vec3 | null;
  /** On the model as it hangs on the stage, module frame. */
  point: Vec3;
}


const held = new Map<string, PreparedModel>();

/** A model turned to the board, kept for the builds that follow. */
interface Turned {
  key: string;
  /** Which side, as asked: 'auto' or the direction. */
  asked: string;
  side: Side;
  placed: Placed;
  /** Module frame. */
  solid: any;
  /** The flat of the side (x across, z up), or null when it has none. */
  flat: any | null;
  /** Whether a root fits at a spot, by spot. */
  fits: Map<string, boolean>;
  soup: Soup;
  voids: { seed: string; at: { at: Vec3; d: number }[] } | null;
}
let turned: Turned | null = null;

function dropTurned() {
  if (!turned) return;
  turned.solid.delete();
  turned.flat?.delete();
  turned = null;
}

/** A pen cup with a flat back, the shape the sample shows: 70 wide, 45 deep, 90 tall. */
function sampleCup(wasm: any): PreparedModel {
  const W = 70, D = 45, H = 90, wall = 2, back = 3, floor = 2.5;
  const solid = withScope((keep) => {
    const ring: [number, number][] = [];
    for (let i = 0; i <= 64; i++) {
      const a = Math.PI + (Math.PI * i) / 64;
      ring.push([(W / 2) * Math.cos(a), D * Math.sin(a)]);
    }
    const outer = keep(csOf(wasm, ring));
    const front = keep(keep(wasm.CrossSection.square([W + 20, D + 20])).translate([-W / 2 - 10, -D - 20 - back]));
    const inner = keep(keep(outer.offset(-wall, 'Round', 2, 32)).intersect(front));
    const body = keep(keep(extrude(wasm, outer, H)).subtract(keep(keep(extrude(wasm, inner, H)).translate([0, 0, floor]))));
    // Out of the scope: the worker keeps it.
    return body.translate([0, 0, 0]);
  });
  const bb = solid.boundingBox();
  return { solid, info: { name: 'Sample pen cup', triangles: solid.numTri(), size: [bb.max[0] - bb.min[0], bb.max[1] - bb.min[1], bb.max[2] - bb.min[2]], notes: [] } };
}

function modelOf(wasm: any, key: string): PreparedModel {
  let m = held.get(key);
  if (!m && key === SAMPLE) held.set(SAMPLE, (m = sampleCup(wasm)));
  if (!m) throw new Error(MODEL_MISSING);
  return m;
}

/** Read a model file into the worker, in place of the one before it. */
export function loadModel(wasm: any, req: ModelLoad): ModelInfo {
  const prepared = prepareModel(wasm, readModel(req.bytes, req.name), req.name);
  for (const [key, m] of held) {
    if (key === SAMPLE) continue;
    m.solid.delete();
    held.delete(key);
  }
  if (turned && turned.key !== SAMPLE) dropTurned();
  held.set(req.key, prepared);
  return prepared.info;
}

/** The model turned so the side asked for faces the board. */
function turnedModel(wasm: any, key: string, back: Vec3 | null): Turned {
  const asked = back ? back.map((v) => v.toFixed(5)).join(',') : 'auto';
  if (turned && turned.key === key && turned.asked === asked) return turned;
  const m = modelOf(wasm, key);
  dropTurned();
  const mesh = m.solid.getMesh();
  const stride = mesh.numProp;
  const side = back ? chosenSide(mesh.vertProperties, mesh.triVerts, back, stride) : flattestSide(mesh.vertProperties, mesh.triVerts, stride);
  const placed = placeSide(mesh.vertProperties, mesh.triVerts, side, stride);
  const solid = m.solid.transform(placed.matrix);
  const out = solid.getMesh();
  const flat = placed.rings.length ? csOf(wasm, placed.rings) : null;
  turned = { key, asked, side, placed, solid, flat, fits: new Map(), soup: soupOf(out.vertProperties, out.triVerts, out.numProp), voids: null };
  return turned;
}

/** Whether a mount's whole root lies on the flat of the side at a spot. */
function rootFits(wasm: any, t: Turned, c: Clip): boolean {
  if (!t.flat) return false;
  const key = `${Math.round(c.u * 1000)},${Math.round(c.v * 1000)}`;
  let ok = t.fits.get(key);
  if (ok === undefined) {
    ok = withScope((keep) => {
      const root = keep(keep(wasm.CrossSection.square([CLIP.w, CLIP.h])).translate([c.u - CLIP.w / 2, c.v]));
      return keep(root.subtract(t.flat)).area() < 0.05;
    });
    t.fits.set(key, ok);
  }
  return ok;
}

export function buildModel(wasm: any, s: ModelSpec): BuildResult {
  const t = turnedModel(wasm, s.key, s.back);
  return withScope((keep) => {
    const back: Back = { ...t.placed.box, fits: (c) => rootFits(wasm, t, c) };
    const { hangers, spots } = t.flat ? placeMounts(back, s.hang, s.hangCount ?? null, s.place) : { hangers: [], spots: [] };
    const on = mountsOn(wasm, keep, t.solid, hangers, s.hang, s.fit, s.boardThickness);
    let body = on.body;
    // The mark: bubbles in the model just behind its flat side, where the model is thick enough.
    let voids = 0;
    if (s.seed) {
      if (t.voids?.seed !== s.seed) t.voids = { seed: s.seed, at: buriedVoids(t.soup, s.seed, t.placed.box) };
      const bubbles = t.voids.at.map((v) => keep(keep(wasm.Manifold.sphere(v.d / 2, 10)).translate(v.at)));
      if (bubbles.length) {
        body = keep(body.subtract(keep(wasm.Manifold.union(bubbles))));
        voids = bubbles.length;
      }
    }
    const bb = t.solid.boundingBox();
    const [w, d, h] = t.placed.size;
    const across = 2 * Math.max(Math.abs(bb.min[0]), Math.abs(bb.max[0]));
    return {
      parts: [meshOut(body, 'Model', s.color)],
      board: s.board ? boardPiece(wasm, keep, across, h, d, hangers, PITCH, s.boardThickness) : null,
      ...(s.board ? { ghost: meshOut(mountAt(wasm, keep, s.hang, on.fit, s.boardThickness), 'Free spot', s.color), bare: meshOut(t.solid, 'Model', s.color) } : {}),
      report: {
        size: [+w.toFixed(2), +d.toFixed(2), +h.toFixed(2)],
        footprint: [+w.toFixed(2), +(d + on.reach).toFixed(2)],
        sections: [],
        hangers,
        spots,
        hooks: on.hooks,
        clips: on.clips,
        supports: on.supports,
        ...supportsFor(on.supports, false),
        fit: on.fit,
        loosened: on.loosened,
        voids,
        bounds: { min: [bb.min[0], bb.min[1], bb.min[2]], max: [bb.max[0], bb.max[1], bb.max[2]] },
        flat: +t.side.area.toFixed(1),
      },
    };
  });
}

/** The side a press on the model chose: the direction, in the model's own frame, of the face under
 *  the point. Null when the point is not on it. */
export function modelFace(wasm: any, req: ModelFace): Vec3 | null {
  const t = turnedModel(wasm, req.key, req.back);
  const n = faceAt(t.soup, req.point);
  return n ? unturn(t.placed.turn, n) : null;
}

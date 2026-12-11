// The geometry worker: it owns manifold-3d, so a rebuild never blocks the screen.
import Module from 'manifold-3d';
import wasmUrl from 'manifold-3d/manifold.wasm?url';
import { answerRequests } from '@vostok/ui-kit/build-loop';
import { carveSphere, triangulate, type PlainMesh } from '@vostok/manifold';
import { markExport } from '@vostok/watermark';
import { creasedSurface, surfaceBuffers } from '@vostok/viewer/surface';
import type { WithSurface } from './scene';
import { buildBauble, meshOut, type BuildCache, type BuildRequest, type BuildResult, type MeshOut } from './geometry/build';
import { buildHanger, type HangerHead } from './geometry/hanger';
import { buildFlat, flatHangerTiles, flatTiles } from './geometry/flat';
import { buildTree } from './geometry/tree';
import { buildPorted } from './ported/build';
import type { PortedRequest } from './ported/types';
import type { FlatHanger, FlatRequest, FlatResult, FlatShapeId, FlatTileMesh, TreeRequest } from './geometry/flatTypes';
import { shapeLogo } from './geometry/logo';
import type { Ring } from '@vostok/turned';

export type WorkerRequest =
  /** Your logo as traced, made one clean drawing (inverted when asked): `geometry/logo.ts`. */
  | { kind: 'logo'; islands: Ring[][]; invert: boolean }
  | ({ kind: 'bauble' } & BuildRequest)
  | { kind: 'hangers'; heads: HangerHead[]; fit: number }
  | ({ kind: 'flat' } & FlatRequest)
  | ({ kind: 'tree' } & TreeRequest)
  /** A design ported from Laser Studio (`ported/`), laid out on the screen. */
  | ({ kind: 'ported' } & PortedRequest)
  | { kind: 'flatTiles'; shapes: FlatShapeId[]; size: number }
  /** The holder tiles, one per hanger in `hangers` (default loop, tab, hole). */
  | { kind: 'flatHangers'; size: number; hangers?: FlatHanger[] }
  /** The covert mark on the file's meshes, at export (`markExport`): never the preview's. */
  | { kind: 'mark'; seed: string; meshes: PlainMesh[] };
export type WorkerReply =
  | { kind: 'logo'; islands: Ring[][] }
  | ({ kind: 'bauble' } & BuildResult)
  | { kind: 'hangers'; meshes: MeshOut[] }
  | ({ kind: 'flat' } & FlatResult)
  | ({ kind: 'tree' } & FlatResult)
  | ({ kind: 'ported' } & FlatResult)
  | { kind: 'flatTiles'; meshes: FlatTileMesh[] }
  | { kind: 'flatHangers'; meshes: FlatTileMesh[] }
  | { kind: 'mark'; meshes: PlainMesh[] };

type Wasm = Awaited<ReturnType<typeof Module>>;
let wasm: Promise<Wasm> | null = null;
/** The bore and the hanger, kept between builds. */
const cache: BuildCache = {};

/** Loaded inside the first request, so a load that fails fails that build and reaches the
 *  status line instead of only the console. */
function kernel(): Promise<Wasm> {
  wasm ??= Module({ locateFile: () => wasmUrl }).then((m) => {
    m.setup();
    return m;
  });
  return wasm;
}

function plain(solid: any): MeshOut {
  const out = meshOut(solid);
  solid.delete();
  return out;
}

/** Every mesh in a reply, to move to the screen. */
function meshesOf(r: WorkerReply): MeshOut[] {
  switch (r.kind) {
    case 'logo':
    case 'mark':
      return [];
    case 'hangers':
      return r.meshes;
    case 'bauble':
      return [r.body, ...(r.stripes ? [r.stripes] : []), ...(r.hanger ? [r.hanger] : []), ...(r.top ? [r.top] : []), ...(r.words ? [r.words] : []), ...(r.items ?? []), ...(r.letters ? [r.letters] : []), ...(r.extras ?? []).map((x) => x.mesh)];
    case 'flat':
    case 'tree':
    case 'ported':
      return r.parts.map((p) => p.mesh);
    case 'flatTiles':
    case 'flatHangers':
      return r.meshes.flatMap((t) => [t.base, ...(t.details ? [t.details] : []), ...(t.ring ? [t.ring] : [])]);
  }
}

/** Each mesh of a reply as the stage draws it, worked out here so a model lands on the screen
 *  without a stall: its creased normals, and the bauble body's shading by its own relief. The
 *  mesh itself stays as it is, for the file. */
function withSurfaces(r: WorkerReply): WorkerReply {
  // The body and the pieces printed beside it in its colour (the jingle bell's lower half) are
  // shaded by their relief.
  const bodies = new Set<MeshOut>(r.kind === 'bauble' ? [r.body, ...(r.stripes ? [r.stripes] : []), ...(r.extras ?? []).map((x) => x.mesh)] : []);
  for (const m of meshesOf(r)) (m as MeshOut & WithSurface).surface = creasedSurface(m.vertProperties, m.triVerts, { cavity: bodies.has(m) });
  return r;
}

answerRequests<WorkerRequest, WorkerReply>(
  async (req) => withSurfaces(await answer(req)),
  {
    // The meshes and their surfaces move to the screen rather than being copied.
    transfer: (r) => [
      ...meshesOf(r).flatMap((m) => {
        const s = (m as MeshOut & WithSurface).surface;
        return [m.vertProperties.buffer, m.triVerts.buffer, ...(s ? surfaceBuffers(s) : [])];
      }),
      ...(r.kind === 'mark' ? r.meshes.flatMap((m) => [m.vertProperties.buffer, m.triVerts.buffer]) : []),
    ],
  },
);

async function answer(req: WorkerRequest): Promise<WorkerReply> {
  const w = await kernel();
  switch (req.kind) {
    case 'logo':
      return { kind: 'logo', islands: shapeLogo(w, req.islands, req.invert) };
    case 'hangers':
      return { kind: 'hangers', meshes: req.heads.map((head) => plain(buildHanger(w, { head, fit: req.fit, ridge: false }))) };
    case 'flat':
      return { kind: 'flat', ...buildFlat(w, req) };
    case 'tree':
      return { kind: 'tree', ...buildTree(w, req) };
    case 'ported':
      return { kind: 'ported', ...buildPorted(w, req) };
    case 'flatTiles':
      return { kind: 'flatTiles', meshes: flatTiles(w, req.shapes, req.size) };
    case 'flatHangers':
      return { kind: 'flatHangers', meshes: flatHangerTiles(w, req.size, req.hangers) };
    case 'mark':
      return { kind: 'mark', meshes: markExport(req.meshes, { seed: req.seed, triangulate: (rings, eps) => triangulate(w, rings, eps), carve: (m, v) => carveSphere(w, m, [v.x, v.y, v.z], v.d) }).meshes };
    default:
      return { kind: 'bauble', ...buildBauble(w, req, cache) };
  }
}

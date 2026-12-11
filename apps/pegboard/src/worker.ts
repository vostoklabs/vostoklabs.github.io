// The geometry worker: it owns manifold-3d, so a rebuild never blocks the screen. It also holds the
// customer's own model between builds: a file is read once.
import Module from 'manifold-3d';
import wasmUrl from 'manifold-3d/manifold.wasm?url';
import { answerRequests } from '@vostok/ui-kit/build-loop';
import { carveSphere, triangulate, type PlainMesh } from '@vostok/manifold';
import { markExport } from '@vostok/watermark';
import type { BuildResult } from './geometry/build';
import { buildAny, type AnySpec } from './geometry/index';
import { loadModel, modelFace, type ModelFace, type ModelInfo, type ModelLoad, type Vec3 } from './geometry/model';

type Wasm = Awaited<ReturnType<typeof Module>>;
let wasm: Promise<Wasm> | null = null;

/** Loaded inside the first build, so a load that fails fails that build and reaches the status
 *  line instead of only the console. */
function kernel(): Promise<Wasm> {
  wasm ??= Module({ locateFile: () => wasmUrl }).then((m) => {
    m.setup();
    return m;
  });
  return wasm;
}

/** The covert mark on the file's meshes, at export (`markExport`): never the preview's. */
export interface MarkRequest {
  kind: 'mark';
  seed: string;
  meshes: PlainMesh[];
}
export interface MarkAnswer {
  kind: 'mark';
  meshes: PlainMesh[];
}

/** Everything the worker is asked: a build, a model file to read, which way a face of it faces, or
 *  the mark on a file. */
export type WorkerRequest = AnySpec | ModelLoad | ModelFace | MarkRequest;
export type WorkerAnswer = BuildResult | ModelInfo | Vec3 | MarkAnswer | null;

const isBuild = (r: WorkerAnswer): r is BuildResult => !!r && typeof r === 'object' && 'parts' in r;
const isMark = (r: WorkerAnswer): r is MarkAnswer => !!r && typeof r === 'object' && (r as { kind?: unknown }).kind === 'mark';

answerRequests<WorkerRequest, WorkerAnswer>(
  async (request) => {
    const k = await kernel();
    if ('kind' in request && request.kind === 'model-load') return loadModel(k, request);
    if ('kind' in request && request.kind === 'model-face') return modelFace(k, request);
    if ('kind' in request && request.kind === 'mark') {
      return { kind: 'mark', meshes: markExport(request.meshes, { seed: request.seed, triangulate: (rings, eps) => triangulate(k, rings, eps), carve: (m, v) => carveSphere(k, m, [v.x, v.y, v.z], v.d) }).meshes };
    }
    return buildAny(k, request);
  },
  {
    // The meshes move to the screen rather than being copied.
    transfer: (r) =>
      isBuild(r)
        ? [...r.parts, ...(r.hung ?? []), ...(r.item ?? []), ...(r.board ? [r.board] : []), ...(r.ghost ? [r.ghost] : []), ...(r.bare ? [r.bare] : [])].flatMap((p) => [p.vertProperties.buffer, p.triVerts.buffer])
        : isMark(r)
          ? r.meshes.flatMap((m) => [m.vertProperties.buffer, m.triVerts.buffer])
          : [],
  },
);

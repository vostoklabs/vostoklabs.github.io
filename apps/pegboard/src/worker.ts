// The geometry worker: it owns manifold-3d, so a rebuild never blocks the screen. It also holds the
// customer's own model between builds: a file is read once.
import Module from 'manifold-3d';
import wasmUrl from 'manifold-3d/manifold.wasm?url';
import { answerRequests } from '@vostok/ui-kit/build-loop';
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

/** Everything the worker is asked: a build, a model file to read, or which way a face of it faces. */
export type WorkerRequest = AnySpec | ModelLoad | ModelFace;
export type WorkerAnswer = BuildResult | ModelInfo | Vec3 | null;

const isBuild = (r: WorkerAnswer): r is BuildResult => !!r && typeof r === 'object' && 'parts' in r;

answerRequests<WorkerRequest, WorkerAnswer>(
  async (request) => {
    const k = await kernel();
    if ('kind' in request && request.kind === 'model-load') return loadModel(k, request);
    if ('kind' in request && request.kind === 'model-face') return modelFace(k, request);
    return buildAny(k, request);
  },
  {
    // The meshes move to the screen rather than being copied.
    transfer: (r) =>
      isBuild(r)
        ? [...r.parts, ...(r.hung ?? []), ...(r.item ?? []), ...(r.board ? [r.board] : []), ...(r.ghost ? [r.ghost] : []), ...(r.bare ? [r.bare] : [])].flatMap((p) => [p.vertProperties.buffer, p.triVerts.buffer])
        : [],
  },
);

import Module from 'manifold-3d';
import wasmUrl from 'manifold-3d/manifold.wasm?url';
import { answerRequests } from '@vostok/ui-kit/build-loop';
import { buildTopper } from '../geometry/buildTopper';
import type { GeometryRequest, GeometryResult } from '../types';

/*
  Every CSG operation happens here, never on the main thread. A topper rebuild is
  200 ms of booleans on a bad day, and 200 ms on the main thread is a slider that
  stutters under the finger.
*/

type Wasm = Awaited<ReturnType<typeof Module>>;
let modulePromise: Promise<Wasm> | null = null;

async function getModule(): Promise<Wasm> {
  if (!modulePromise) {
    modulePromise = (async () => {
      const wasm = await Module({ locateFile: () => wasmUrl });
      wasm.setup(); // easy to forget; nothing works without it
      return wasm;
    })();
  }
  return modulePromise;
}

// One reply per topper, matched to its request by id. The WASM loads inside the first build, so a
// load failure fails that build, and reaches the screen, instead of only the console.
answerRequests<GeometryRequest, GeometryResult>(
  async ({ textContours, params }) => buildTopper(await getModule(), textContours, params),
  // The meshes' buffers move to the main thread rather than being copied.
  { transfer: ({ parts }) => parts.flatMap((p) => [p.positions.buffer, p.indices.buffer]) },
);

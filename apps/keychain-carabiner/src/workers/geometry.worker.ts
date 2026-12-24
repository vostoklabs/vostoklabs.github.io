import Module from 'manifold-3d';
import wasmUrl from 'manifold-3d/manifold.wasm?url';
import { answerRequests } from '@vostok/ui-kit/build-loop';
import { buildSet, type BuildResult } from '../geometry/buildSet';
import type { BuildParams } from '../types';

/*
  Every CSG operation happens here, never on the main thread: a set is a few dozen booleans, and a
  few dozen booleans on the main thread is a slider that stutters under the finger.
*/

type Wasm = Awaited<ReturnType<typeof Module>>;
let modulePromise: Promise<Wasm> | null = null;

async function getModule(): Promise<Wasm> {
  if (!modulePromise) {
    modulePromise = (async () => {
      const wasm = await Module({ locateFile: () => wasmUrl });
      wasm.setup();
      return wasm;
    })();
  }
  return modulePromise;
}

// One reply per build, matched to it by id. The WASM loads inside the first build, so a load
// failure fails that build, and reaches the screen, instead of only the console.
answerRequests<BuildParams, BuildResult>(
  async (params) => buildSet(await getModule(), params),
  // The meshes' buffers move to the main thread rather than being copied.
  { transfer: ({ parts, assembled }) => [...parts, ...assembled].flatMap((p) => [p.positions.buffer, p.indices.buffer]) },
);

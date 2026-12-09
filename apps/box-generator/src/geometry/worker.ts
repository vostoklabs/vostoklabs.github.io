// Geometry worker: owns the manifold-3d WASM kernel. Every CSG boolean runs here so the UI never blocks.
import Module from 'manifold-3d';
import wasmUrl from 'manifold-3d/manifold.wasm?url';
import { answerRequests } from '@vostok/ui-kit/build-loop';
import { buildBox } from './build';
import type { BoxBuildInput, BoxBuildOutput } from './types';

type Wasm = Awaited<ReturnType<typeof Module>>;
let modulePromise: Promise<Wasm> | null = null;

function getModule(): Promise<Wasm> {
  modulePromise ??= (async () => {
    const wasm = await Module({ locateFile: () => wasmUrl });
    wasm.setup();
    return wasm;
  })();
  return modulePromise;
}

answerRequests<BoxBuildInput, BoxBuildOutput>(
  async (msg) => buildBox(await getModule(), msg),
  {
    transfer: ({ parts }) => parts.flatMap((p) => [p.vertProperties.buffer, p.triVerts.buffer]),
  },
);

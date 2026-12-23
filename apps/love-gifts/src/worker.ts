// The geometry worker: it owns manifold-3d and the fonts' outlines, so a rebuild never blocks the
// screen.
import Module from 'manifold-3d';
import wasmUrl from 'manifold-3d/manifold.wasm?url';
import { answerRequests } from '@vostok/ui-kit/build-loop';
import { carveSphere, triangulate } from '@vostok/manifold';
import { markExport } from '@vostok/watermark';
import { parseFont } from '@vostok/fonts/parse';
import { clickerFiles } from './clicker-files';
import type { Answer, Built, BuildRequest, Request } from './engine';
import { giftById } from './gifts/index';
import { buildGift } from './kit/build';
import { smoothSurface } from './kit/surface';

type Wasm = Awaited<ReturnType<typeof Module>>;
let wasm: Promise<Wasm> | null = null;

/** Loaded inside the first build, so a load that fails fails that build and reaches the status
 *  line instead of only the console. */
function kernel(): Promise<Wasm> {
  wasm ??= Module({ locateFile: () => wasmUrl })
    .then((m) => {
      m.setup();
      return m;
    })
    .catch((e) => {
      wasm = null;
      throw e;
    });
  return wasm;
}

const faces = new Map<string, any>();
/** Kept by the file, not the id: where a face cannot write the words, another file stands in for it. */
async function loadFace(url: string): Promise<void> {
  if (faces.has(url)) return;
  const r = await fetch(url);
  if (!r.ok) throw new Error('The font did not load. Check your connection.');
  faces.set(url, parseFont(await r.arrayBuffer()));
}

async function build(req: BuildRequest): Promise<Built> {
  const gift = giftById(req.gift);
  if (!gift) throw new Error(`There is no gift called ${req.gift}.`);
  const [k] = await Promise.all([kernel(), ...Object.values(req.fonts).map(loadFace)]);
  if (gift.parts === 'clicker') Object.assign(k, { clicker: await clickerFiles(k, req.values.map((v) => String(v.keycap))) });
  const on = { wasm: k, face: (id: string) => faces.get(req.fonts[id]!), symbol: (id: string) => req.symbols[id] ?? null };
  const sets = req.values.map((v) => buildGift(on, gift, v));
  return {
    kind: 'built',
    sets,
    surfaces: sets.flatMap((s) => s.pieces.flatMap((p) => p.bodies.map((b) => smoothSurface(b.positions, b.indices, b.crease)))),
    props: sets.flatMap((s) => s.props.map((p) => smoothSurface(p.positions, p.indices))),
  };
}

answerRequests<Request, Answer>(
  async (req) => {
    if (req.kind === 'build') return build(req);
    const k = await kernel();
    const { meshes } = markExport(req.meshes, {
      seed: req.seed,
      triangulate: (rings, eps) => triangulate(k, rings, eps),
      carve: (m, v) => carveSphere(k, m, [v.x, v.y, v.z], v.d),
    });
    return { kind: 'marked', meshes };
  },
  {
    // The meshes move to the screen rather than being copied.
    transfer: (r) =>
      r.kind === 'marked'
        ? r.meshes.flatMap((m) => [m.vertProperties.buffer, m.triVerts.buffer])
        : [
            ...r.sets.flatMap((s) => [...s.pieces.flatMap((p) => p.bodies), ...s.props].flatMap((b) => [b.positions.buffer, b.indices.buffer])),
            ...[...r.surfaces, ...r.props].flatMap((s) => [s.positions.buffer, s.normals.buffer, s.indices.buffer]),
          ],
  },
);

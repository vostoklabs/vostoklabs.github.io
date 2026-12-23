// Geometry worker: owns the Manifold WASM kernel and the validated MX assets.
// All CSG happens here so the UI thread never blocks.
import Module from 'manifold-3d';
import wasmUrl from 'manifold-3d/manifold.wasm?url';
import { placeSocket, placeStem, placeSwitch, toKeycapAsset } from '@vostok/clicker/load';
import { readModel } from '@vostok/export/read';
import { buildFitStrip } from '../geometry/fitStrip';
import { buildClicker } from '../geometry/buildClicker';
import { buildBlocks, type KeycapSet } from '../geometry/buildBlocks';
import { BLOCK_KEYCAP_IDS, MX_SEAT } from '../geometry/blockKeycaps';
import { prepareModel } from '../model/prepare';
import { makeSwitchKit, seatPost } from '../model/switchKit';
import { buildModelClicker } from '../model/buildModel';
import type { GeometryRequest, GeometryResponse } from '../types';

type Wasm = Awaited<ReturnType<typeof Module>>;

let modulePromise: Promise<Wasm> | null = null;
let socket: any = null; // cached MX socket (negative), in mm
let stem: any = null; // cached MX stem (positive), in mm
// Letter blocks: the keycaps, by profile. Their bodies are generated per build (geometry/keyBody.ts),
// on the switch as written down (`MX_SEAT`).
let keycapAssets: KeycapSet = {};
// Model mode: the uploaded model as one prepared solid — cached, so a rebuild never re-sends or
// re-repairs it.
let modelBase: any = null;
// Model mode's keycap post, raised onto the slider it really rests on (`MX_SEAT.slider`). The
// image clicker keeps `stem` exactly as drawn.
let modelStem: any = null;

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

function post(msg: GeometryResponse, transfer: Transferable[] = []) {
  (self as unknown as Worker).postMessage(msg, transfer);
}

function assetToSolid(wasm: any, buf: ArrayBuffer): { solid: any; info: string; xy: number } {
  const raw = readModel(buf, 'asset.3mf');
  const mesh = new wasm.Mesh({
    numProp: 3,
    vertProperties: raw.positions,
    triVerts: raw.indices,
  });
  mesh.merge();
  const solid = wasm.Manifold.ofMesh(mesh);
  const bb = solid.boundingBox();
  const size = [bb.max[0] - bb.min[0], bb.max[1] - bb.min[1], bb.max[2] - bb.min[2]];
  const status = typeof solid.status === 'function' ? solid.status() : 'ok';
  const info = `${size.map((v: number) => v.toFixed(2)).join('×')} mm, Z[${bb.min[2].toFixed(
    2,
  )},${bb.max[2].toFixed(2)}], status=${status}`;
  return { solid, info, xy: Math.max(size[0], size[1]) };
}

self.onmessage = async (e: MessageEvent<GeometryRequest>) => {
  const msg = e.data;
  try {
    const wasm = await getModule();

    if (msg.type === 'init') {
      socket?.delete?.();
      stem?.delete?.();
      const a = assetToSolid(wasm, msg.socket);
      const b = assetToSolid(wasm, msg.stem);
      // The socket and stem are authored in independent local frames (separate exports), so each
      // is normalized into the shared assembly frame (@vostok/clicker/load).
      socket = placeSocket(a.solid);
      const placed = placeStem(b.solid);
      stem = placed.solid;
      a.solid.delete();
      b.solid.delete();
      modelStem?.delete?.();
      modelStem = seatPost(stem, MX_SEAT.slider);

      keycapAssets = {};
      for (const id of BLOCK_KEYCAP_IDS) {
        const asset = toKeycapAsset(msg.keycaps?.[id]);
        if (asset) keycapAssets[id] = asset;
      }

      // The switch is DISPLAY-ONLY (a preview toggle): parsed raw and placed in the assembly frame.
      const sw = readModel(msg.switch, 'switch.3mf');
      const v = sw.positions;
      const { lift, zmin, zmax } = placeSwitch(v, placed.x, placed.y);
      const switchMesh = { vertProperties: v, triVerts: sw.indices, numProp: 3 as const };
      const switchInfo = `${(sw.indices.length / 3) | 0} tris, seated +${lift.toFixed(
        2,
      )}mm, Z[${zmin.toFixed(2)},${zmax.toFixed(2)}]`;
      /* The clear column an MX switch needs, in millimetres, measured off the socket asset
         the way `buildClicker` measures it (`switchClear = socketDim + 3`). Reported rather
         than recomputed in the UI, because a second copy of the number — parsed from the same
         file by a second code path — would agree today and drift the first time the socket is
         re-cut. There is one asset and there should be one measurement. */
      post({
        type: 'initDone',
        socketInfo: a.info,
        stemInfo: b.info,
        switchInfo,
        switchMesh,
        switchColumnMm: a.xy + 3.0,
      }, [
        switchMesh.vertProperties.buffer,
        switchMesh.triVerts.buffer,
      ]);
      return;
    }

    if (msg.type === 'buildClicker') {
      if (!socket || !stem) throw new Error('Assets not initialized');
      // `blocking` (what will not print) and `layout` (the design from above, for the 2D view)
      // come only from this build: blocks and models have neither.
      const { parts, switchPlacements, warnings, blocking, layout } = buildClicker(
        wasm,
        socket,
        stem,
        msg.regions,
        msg.outline,
        msg.params,
      );
      const transfer: Transferable[] = [];
      for (const p of parts) transfer.push(p.vertProperties.buffer, p.triVerts.buffer);
      post({ type: 'parts', parts, switchPlacements, warnings, blocking, layout, requestId: msg.requestId }, transfer);
      return;
    }

    if (msg.type === 'buildBlocks') {
      if (!socket || !keycapAssets.standard) throw new Error('Block assets not initialized');
      const { parts, switchPlacements, warnings } = buildBlocks(
        wasm,
        socket,
        keycapAssets,
        msg.regions,
        msg.params,
        MX_SEAT,
      );
      const transfer: Transferable[] = [];
      for (const p of parts) transfer.push(p.vertProperties.buffer, p.triVerts.buffer);
      post({ type: 'parts', parts, switchPlacements, warnings, requestId: msg.requestId }, transfer);
      return;
    }

    if (msg.type === 'importModel') {
      // The samples come this way too: they are 3MF files, read like any upload.
      const prepared = prepareModel(wasm, readModel(msg.bytes, msg.name), msg.name);
      modelBase?.delete?.();
      modelBase = prepared.solid;
      post({ type: 'modelInfo', info: prepared.info });
      return;
    }

    if (msg.type === 'buildModel') {
      if (!socket || !modelStem) throw new Error('Assets not initialized');
      if (!modelBase) throw new Error('No model loaded');
      const kit = makeSwitchKit(socket, modelStem);
      const { parts, switchPlacements, warnings, meta, loopBase } = buildModelClicker(wasm, kit, modelBase, msg.params);
      const transfer: Transferable[] = [];
      for (const p of parts) transfer.push(p.vertProperties.buffer, p.triVerts.buffer);
      if (loopBase) transfer.push(loopBase.vertProperties.buffer, loopBase.triVerts.buffer);
      post({ type: 'parts', parts, switchPlacements, warnings, requestId: msg.requestId, modelMeta: meta, ...(loopBase ? { loopBase } : {}) }, transfer);
      return;
    }

    if (msg.type === 'buildFitStrip') {
      if (!stem) throw new Error('Assets not initialized');
      const { parts, warnings } = buildFitStrip(wasm, stem, {
        labels: msg.labels,
        colorRgb: msg.colorRgb,
        stemOuterMm: msg.stemOuterMm,
      });
      const transfer: Transferable[] = [];
      for (const p of parts) transfer.push(p.vertProperties.buffer, p.triVerts.buffer);
      // No switches to report: the strip has no sockets, only the posts under test.
      post({ type: 'parts', parts, switchPlacements: [], warnings, requestId: msg.requestId }, transfer);
      return;
    }
  } catch (err) {
    post({
      type: 'error',
      message: err instanceof Error ? (err.stack ?? err.message) : String(err),
      // Which request failed: the main thread cannot tell a design build's failure from a fit
      // test strip's or a model import's by the message alone.
      request: msg?.type,
      requestId: msg && 'requestId' in msg ? msg.requestId : undefined,
    });
  }
};

post({ type: 'ready' });

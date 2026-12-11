// The conversion runs here, so a big mesh never freezes the page. The worker keeps the part as it
// was read between requests: reading it again would take as long as the first time, and edits
// (`setKind`, `join`) update the reading in place before the STEP is rebuilt.
import { answerRequests } from '@vostok/ui-kit/build-loop';
import { readModel } from '@vostok/export/read';
import {
  type EditResult,
  type FaceKind,
  type PreviewMesh,
  type Reading,
  type ReviewFace,
  joinFaces,
  makeStep,
  readPart,
  reviewFaces,
  setKind,
} from '@vostok/mesh-to-cad';

export type ConvertRequest =
  | { op: 'read'; bytes: ArrayBuffer; name: string; clean: boolean }
  | { op: 'reparse'; clean: boolean }
  | { op: 'make'; name: string }
  | { op: 'setKind'; ids: number[]; kind: FaceKind }
  | { op: 'join'; ids: number[] };

/** The closed mesh as read + its editable face reading. */
export type ReadResult = { op: 'read'; stl: PreviewMesh; review: ReviewFace[]; triangles: number };
/** The STEP and its preview faces/report (without re-transferring the source mesh a second time). */
export type MadeResult = { op: 'made' } & Omit<ReturnType<typeof makeStep>, 'stl'>;
/** Result of a face-review edit (`setKind` or `join`). */
export type EditedResult = { op: 'edited'; edit: EditResult; review: ReviewFace[] };
export type ConvertResult = ReadResult | MadeResult | EditedResult;

let lastModel: { positions: Float32Array; indices: Uint32Array } | null = null;
let reading: Reading | null = null;

function transferReview(faces: ReviewFace[]): Transferable[] {
  return faces.flatMap((f) => [f.positions.buffer, f.indices.buffer, f.edges.buffer]);
}

// Progress reports go to the page as plain messages, ahead of the one reply.
answerRequests<ConvertRequest, ConvertResult>((req) => {
  if (req.op === 'read') {
    reading = null;
    lastModel = readModel(req.bytes, req.name);
    reading = readPart(lastModel, { clean: req.clean }, (p) => postMessage(p));
    return {
      op: 'read',
      stl: { positions: new Float32Array(reading.mesh.pos), indices: new Uint32Array(reading.mesh.tri) },
      review: reviewFaces(reading),
      triangles: reading.health.triangles,
    };
  }
  if (req.op === 'reparse') {
    if (!lastModel) throw new Error('Open a mesh file first.');
    reading = readPart(lastModel, { clean: req.clean }, (p) => postMessage(p));
    return {
      op: 'read',
      stl: { positions: new Float32Array(reading.mesh.pos), indices: new Uint32Array(reading.mesh.tri) },
      review: reviewFaces(reading),
      triangles: reading.health.triangles,
    };
  }
  if (!reading) throw new Error('Open a mesh file first.');
  if (req.op === 'setKind') {
    const edit = setKind(reading, req.ids, req.kind);
    return { op: 'edited', edit, review: reviewFaces(reading) };
  }
  if (req.op === 'join') {
    const edit = joinFaces(reading, req.ids);
    return { op: 'edited', edit, review: reviewFaces(reading) };
  }
  const { stl: _unused, ...made } = makeStep(reading, req.name, (p) => postMessage(p));
  return { op: 'made', ...made };
}, {
  // The meshes move to the screen rather than being copied.
  transfer: (r) => {
    if (r.op === 'read') return [r.stl.positions.buffer, r.stl.indices.buffer, ...transferReview(r.review)];
    if (r.op === 'edited') return transferReview(r.review);
    return r.faces.flatMap((f) => [f.positions.buffer, f.indices.buffer, f.edges.buffer]);
  },
});

// The model files brought in this visit, kept on the page: the worker holds only the newest, so an
// undo back to an earlier file, or a worker that restarted, sends that file again. Never saved in
// a project file: a project names its model, and the file is brought again.
import type { ModelInfo } from './model/prepare';
import { SAMPLE } from './model/words';

export interface ModelFile {
  key: string;
  name: string;
  bytes: ArrayBuffer;
  /** What the worker said of it once read. */
  info: ModelInfo | null;
}

const files = new Map<string, ModelFile>();
let next = 0;
/** The file the worker holds now. */
let inWorker: string = SAMPLE;

/** Keep a file. Its key is new each time, so the same file brought twice is two steps of undo. */
export function addModelFile(name: string, bytes: ArrayBuffer): ModelFile {
  const file = { key: `${name}#${++next}`, name, bytes, info: null };
  files.set(file.key, file);
  return file;
}
export const modelFile = (key: string): ModelFile | null => files.get(key) ?? null;
export function forgetModelFile(key: string) {
  files.delete(key);
}

/** Make sure the worker holds this file, reading it there if it does not. */
export async function ensureInWorker(ask: (request: unknown) => Promise<unknown>, key: string): Promise<ModelInfo | null> {
  const file = files.get(key);
  if (!file) return null;
  if (inWorker === key && file.info) return file.info;
  file.info = (await ask({ kind: 'model-load', key, name: file.name, bytes: file.bytes })) as ModelInfo;
  inWorker = key;
  return file.info;
}
/** The worker restarted, or said it does not hold the file: the next build sends it again. */
export function workerLost() {
  inWorker = SAMPLE;
}

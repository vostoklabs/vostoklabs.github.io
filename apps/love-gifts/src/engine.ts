// What the page asks the worker and what comes back.
import type { PlainMesh } from '@vostok/manifold';
import type { Values } from './gift';
import type { BuildOut } from './kit/build';
import type { Ring } from './kit/section';
import type { Surface } from './kit/surface';

export interface BuildRequest {
  kind: 'build';
  gift: string;
  /** One bag of values, or one for each name of a list: the set is built one after another. */
  values: Values[];
  /** Where the file of each face the build writes in is, by face id. The page picks the faces
   *  (faces.ts): the font library is not for a worker. */
  fonts: Record<string, string>;
  /** The outlines of a symbol picked from the library, by its id: the library comes in pieces,
   *  and a worker is one file. */
  symbols: Record<string, Ring[]>;
}

/** The build, its meshes for the file, and beside each body the surface the screen draws. */
export interface Built {
  kind: 'built';
  /** One for each bag of values asked for. */
  sets: BuildOut[];
  /** Surfaces in the order of the bodies: sets, pieces, bodies. Props after them. */
  surfaces: Surface[];
  props: Surface[];
}

/** The covert mark on the file's meshes, at export: never the preview's. */
export interface MarkRequest {
  kind: 'mark';
  seed: string;
  meshes: PlainMesh[];
}
export interface Marked {
  kind: 'marked';
  meshes: PlainMesh[];
}

export type Request = BuildRequest | MarkRequest;
export type Answer = Built | Marked;

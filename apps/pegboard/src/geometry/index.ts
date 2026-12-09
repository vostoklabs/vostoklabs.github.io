// Every accessory's builder, for the worker and for tests: a spec says which one it is by its `kind`.
import { buildBin, type BinSpec, type BuildResult } from './build';
import { buildHook, type HookSpec } from './hook';
import { buildRound, type RoundSpec } from './round';
import { buildShelf, type ShelfSpec } from './shelf';
import { buildHeadphones, type HeadphonesSpec } from './headphones';
import { buildCables, type CablesSpec } from './cables';
import { buildTools, type ToolsSpec } from './tools';
import { buildDrivers, type DriversSpec } from './drivers';
import { buildTape, type TapeSpec } from './tape';
import { buildModel, type ModelSpec } from './model';

/** Whatever a build can be asked for. A spec with no `kind` is a Bin. */
export type AnySpec = BinSpec | HookSpec | RoundSpec | ShelfSpec | HeadphonesSpec | CablesSpec | ToolsSpec | DriversSpec | TapeSpec | ModelSpec;

export function buildAny(wasm: any, spec: AnySpec): BuildResult {
  if (!('kind' in spec)) return buildBin(wasm, spec);
  switch (spec.kind) {
    case 'hook':
      return buildHook(wasm, spec);
    case 'round':
      return buildRound(wasm, spec);
    case 'shelf':
      return buildShelf(wasm, spec);
    case 'headphones':
      return buildHeadphones(wasm, spec);
    case 'cables':
      return buildCables(wasm, spec);
    case 'tools':
      return buildTools(wasm, spec);
    case 'drivers':
      return buildDrivers(wasm, spec);
    case 'tape':
      return buildTape(wasm, spec);
    case 'model':
      return buildModel(wasm, spec);
  }
}

import type { LineBox } from '@vostok/fonts/textLayout';
import type { BuildWarning } from './geometry/buildTopper';
import type { TopperSettings } from './state';

/**
 * What the worker needs to build a topper: the settings, plus the text already
 * laid out into 2D contours.
 *
 * The layout happens on the main thread because it needs opentype and the parsed
 * font, and a font the user imported lives in main-thread memory. The worker gets
 * plain arrays of numbers and never has to know what a glyph is.
 */
export interface BuildParams extends TopperSettings {
  /** Per-line bounding boxes from the text layout (1 or 2 entries). */
  lines: LineBox[];
}

/** One topper to build. A set is one of these per name, one after another. */
export interface GeometryRequest {
  textContours: number[][][];
  params: BuildParams;
}

/** The one part shape the viewer and the exporter both speak. */
export interface PartMesh {
  name: string;
  positions: Float32Array;
  indices: Uint32Array;
  color: [number, number, number];
}

export interface GeometryResult {
  parts: PartMesh[];
  warnings: BuildWarning[];
  /** Overall bounding box of the finished topper, mm. */
  size: [number, number, number];
  /** What the letters were grown by to hold the bore with no plate. 1 = untouched. */
  letterScale: number;
  /** How deep the hole actually came out, mm. */
  depth: number;
  /** How many separate pieces the plate is in. */
  pieces: number;
}

/** One topper of a set, moved to its place on its plate. */
export interface SetTopper {
  label: string;
  parts: PartMesh[];
  /** Which plate it landed on. 0 is the first. */
  plate: number;
}

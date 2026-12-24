// Model mode: cut an uploaded 3D model into a clicker.
import type { RGB } from '../types';

/**
 * The three ways a model becomes a clicker.
 *
 *  - `slice`:  one horizontal cut. Everything above it is the button.
 *  - `stand`:  the model is not cut; it rides on a pressable plate in a generated base.
 *  - `button`: a round or square button is cut down into the top of the model.
 */
export type CutterKind = 'slice' | 'stand' | 'button';
export type ButtonShape = 'round' | 'square';
export type PlateShape = 'circle' | 'square' | 'outline';

/** The most buttons one model can have. */
export const MAX_BUTTONS = 6;

/** A button after the first. `x`/`y` place a Button-cutter button (null = let the build choose);
 *  the nudges move a Split button's switch from where the build put it. */
export interface ExtraButton {
  x: number | null;
  y: number | null;
  nudgeX: number;
  nudgeY: number;
  rotation: number;
}

/** How many buttons a cut asks for: whole, at least one, at most `MAX_BUTTONS`. */
export function buttonCount(p: Pick<ModelCutParams, 'buttons'>): number {
  return Math.max(1, Math.min(MAX_BUTTONS, Math.round(p.buttons ?? 1)));
}

/** The keyring loop, as Model mode builds it: the app's Keychain switch and Hole size (a loop
 *  only; a tunnel needs a solid slab a model may not have). Where it goes is the cut's `loop`. */
export interface ModelKeychain {
  enabled: boolean;
  holeDiameterMm: number;
}

/**
 * Where the keyring loop sits, in the oriented model's frame (X/Y centred, bottom on Z 0), mm and
 * degrees. (x, y, z) is the middle of its ring. It faces out along `spinDeg` round the vertical
 * (0 = +X, counter-clockwise), raised `tiltDeg` from lying flat (0) to standing up (90), and its
 * arm runs back the other way, into the model.
 */
export interface ModelLoopPose {
  x: number;
  y: number;
  z: number;
  spinDeg: number;
  tiltDeg: number;
}

/** The loop's thickness, mm: the flat clicker's thickest. */
export const LOOP_TAB_MM = 3;
/** Tilt's range, degrees: lying flat to standing up. Both print without support. */
export const LOOP_TILT_DEG: readonly [number, number] = [0, 90];
/** How far the loop's arm reaches into the piece past where it meets it, mm, so it welds solid. */
export const LOOP_WELD_MM = 2.5;
/** How far back the loop's arm looks for the model, mm. */
export const LOOP_REACH_MM = 60;

/** The piece a build welded the loop to, as it was before: its index in the build's parts and
 *  its mesh. The viewer shows it under the loop's preview while the loop is being moved. */
export interface LoopBase {
  index: number;
  numProp: number;
  vertProperties: Float32Array;
  triVerts: Uint32Array;
}

/** The loop's ring for a hole size: its outer radius R and the hole's radius r, mm. */
export function loopRadii(holeDiameterMm: number): { R: number; r: number } {
  const r = Math.max(1.5, holeDiameterMm / 2);
  return { R: Math.max(3.2, r + 1.8), r };
}

/** Everything the worker needs to cut the cached model. Millimetres and degrees. */
export interface ModelCutParams {
  cutter: CutterKind;
  /** Rotation of the imported model about X, then Y, then Z, in degrees. The UI only ever
   *  offers quarter turns; the geometry takes any angle. */
  rotation: [number, number, number];
  /** Longest side of the oriented model, mm. */
  sizeMm: number;
  /** Shaved off the model's bottom so it stands — and prints — on a flat face, mm. `null` =
   *  let the build choose: nothing for a model that already has a base, just enough for a
   *  ball or an egg. */
  flattenMm: number | null;
  slice: {
    /** Height of the cut above the model's bottom, mm. `null` = let the build choose. */
    heightMm: number | null;
    /** Grow a pillar on the top into a walled well in the bottom, so the seam is a groove
     *  rather than a gap and the top cannot wobble ("Hide the gap"). On by default, and a
     *  preference rather than an order: built wherever the switch still fits inside the collar,
     *  a plain gap elsewhere — `ModelMeta.hideSeam` says which this build is. */
    hideSeam: boolean;
  };
  stand: {
    shape: PlateShape;
    /** Plate edge beyond the model's footprint, mm. */
    marginMm: number;
    /** The model is the button itself: it sits as low as it can, the switch reaching up inside it,
     *  in a base with a soft foot and rim. For a flat-backed model with room for the switch's top;
     *  one without keeps the plate it needs. Absent = on its plate, clear of the switch. */
    low?: boolean;
  };
  button: {
    shape: ButtonShape;
    /** Diameter (round) or side (square), mm. */
    sizeMm: number;
    /** How far the button stands proud of the surface at rest, mm. 0 = flush. */
    raiseMm: number;
    /** Centre, mm, in the oriented model's frame. `null` = let the build choose. */
    x: number | null;
    y: number | null;
  };
  /** Nudge of the switch from where the build put it (slice), and its turn (slice, button). A stand
   *  takes neither. */
  switchNudge: { x: number; y: number; rotation: number };
  /** Separate buttons, each on its own switch: Split and Button only. Absent (an old project) = 1. */
  buttons?: number;
  /** The buttons after the first, in order. Missing entries are left to the build. */
  more?: ExtraButton[];
  /** Slip fit between a sliding piece and its bore, mm. The image clicker's "Top / base gap". */
  tolerance: number;
  stemFitMm: number;
  /** The post's extra width, mm. Absent (an old project) or 0 = as drawn. */
  stemOuterMm?: number;
  socketFitPct: number;
  /** Switch press travel, mm. */
  travel: number;
  colors: { top: RGB; body: RGB; model: RGB };
  /** A keyring loop. Absent = none. It is the app's Keychain, sent with each build rather than
   *  kept in the cut. */
  keychain?: ModelKeychain;
  /** Where the loop goes, once it has been moved by hand. Absent or null = let the build choose:
   *  flat on the bed, just outside the clicker seen from above. */
  loop?: ModelLoopPose | null;
}

/** What the import made of the file. Shown on the file line and in the status. */
export interface ModelInfo {
  name: string;
  /** Triangles in the file. */
  fileTriangles: number;
  /** Triangles in the solid the cutters work on. */
  triangles: number;
  /** Size of the model as imported (after any unit fix), mm. */
  sizeMm: [number, number, number];
  /** What had to be done to make it a closed solid, in plain words. Empty = nothing. */
  notes: string[];
}

/** What a build tells the UI beyond the parts: slider ranges and where things landed. */
export interface ModelMeta {
  /** Oriented, scaled model size, mm. */
  sizeMm: [number, number, number];
  /** Cut height actually used (slice), mm above the model's bottom. */
  cutHeightMm: number | null;
  /** Heights a slice can go at all (the switch needs room under and over the cut), mm. Null when
   *  the model is too short for any. */
  cutRangeMm: [number, number] | null;
  /** Where the switch axis landed, in the model frame. */
  switchAt: { x: number; y: number; z: number; rotation: number };
  /** Button centre actually used (button). */
  buttonAt: { x: number; y: number } | null;
  /** Every button's centre (button), in order. */
  buttonsAt: { x: number; y: number }[];
  /** How many buttons this model has room for at these settings. */
  maxButtons: number;
  /** Estimated weight of the piece that moves, grams. */
  movingGrams: number;
  /** How much was shaved off the bottom, mm — the automatic amount when `flattenMm` is null. */
  flattenMm: number;
  /** Whether Hide the seam can be built at this cut, and whether this build did. */
  canHideSeam: boolean;
  hideSeam: boolean;
  /** Bottom of the parts in the assembly frame, so the viewer's overlays can follow the model
   *  the viewer re-seats on its plate. */
  assemblyMinZ: number;
  /** Where the keyring loop was built (or tried), the build's choice until it is moved by hand.
   *  Null with the keychain off. Absent from a build before loops were placed. */
  loopAt?: ModelLoopPose | null;
  /** Whether that build welded the loop on; false when it said why it could not. */
  loopWelded?: boolean;
}

export const DEFAULT_MODEL_CUT: ModelCutParams = {
  cutter: 'slice',
  rotation: [0, 0, 0],
  // The popular clickers are small and light; 45 mm is about the smallest a slice or a button
  // still has room for a switch in.
  sizeMm: 45,
  flattenMm: null,
  slice: { heightMm: null, hideSeam: true },
  stand: { shape: 'circle', marginMm: 2.5 },
  button: { shape: 'round', sizeMm: 24, raiseMm: 0, x: null, y: null },
  switchNudge: { x: 0, y: 0, rotation: 0 },
  buttons: 1,
  more: [],
  loop: null,
  tolerance: 0.4,
  stemFitMm: 0,
  socketFitPct: 0,
  travel: 4.0,
  colors: { top: [255, 106, 19], body: [240, 240, 240], model: [240, 240, 240] },
};

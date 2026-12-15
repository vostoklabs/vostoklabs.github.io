import type { Shapes } from '@vostok/shapes';
import type { Layout } from '@vostok/layout';

export type BoxStyleId =
  | 'open-top'
  | 'simple-lid'
  | 'drop-lid'
  | 'slide-lid-edc'
  | 'slide-lid-rail'
  | 'slide-body-round'
  | 'slide-body-squared'
  | 'pip-rugged'
  | 'pip-rugged-volume'
  | 'pip-clean';

export type BoxFamily = 'open' | 'lid' | 'slide-lid' | 'slide-body' | 'pip';
export type DimMode = 'inside' | 'outside';
export type FitMode = 'loose' | 'standard' | 'snug';
export type PoseMode = 'closed' | 'open' | 'print';
export type DecorFinish = 'inlay' | 'carved';
export type ArtworkSource = 'none' | 'text' | 'symbol' | 'svg' | 'image';

export interface BoxDiagnostic {
  severity: 'info' | 'warning' | 'error';
  message: string;
  fix?: string;
  /** The box is bigger than the plate. An error on screen, but one the customer is warned of
   *  and may still download past: a bigger printer, or a part to be cut, is theirs to judge. */
  oversize?: true;
}

/** Safe flat area on the lid / sleeve top where patterns and artwork may be laid in or carved. */
export interface DecoratableFace {
  /** Which built solid carries this decoration (matches PartSpec.id). */
  targetPart: 'body' | 'lid';
  /** Safe usable width along local X (mm). */
  width: number;
  /** Safe usable height along local Y (mm). */
  height: number;
  /** Center X in the target solid's print-pose frame (mm). */
  centerX: number;
  /** Center Y in the target solid's print-pose frame (mm). */
  centerY: number;
  /** Z plane of the decorated exterior surface in print pose (0 for bed-facing lids). */
  z: number;
  /** True when the decorated face lies on Z = 0 facing the PEI build plate. */
  bedFacing: boolean;
  /** Corner treatment of the safe decoration boundary. */
  cornerStyle: 'round' | 'chamfer';
  /** Corner radius or chamfer size of the safe boundary (mm). */
  cornerSize: number;
  /** Maximum safe inlay/carve depth (mm), always leaving solid backing layers behind it. */
  maxDepth: number;
  /** Mirror artwork in Y when mapping from top-down closed-box view onto face-down print plate. */
  mirrorYForPrint: boolean;
}

export interface DecorLayerInput {
  colour: string;
  shapes: Shapes;
  role: 'pattern' | 'artwork';
}

/** One thing on the lid (a text, an icon, an SVG or a traced picture), ready for the worker. */
export interface DecorItemInput {
  /** Its colour layers in centered lid coordinates (mm). Where two overlap, the earlier one wins. */
  layers: DecorLayerInput[];
  /** A band round the whole element in its own colour. Laid in only: a carved band would just
   *  make the carved element fatter. */
  outline?: { mm: number; colour: string } | null;
  /** A plate behind the element that the pattern and anything under it stay off.
   *  `colour: null` leaves it as plain lid. */
  plaque?: { shapes: Shapes; colour: string | null } | null;
  /** Laid in or carved, this element alone. Left out, it takes the decoration's `finish`. */
  finish?: DecorFinish;
  /** Outward (+) or inward (-) 2D offset in mm applied to the element's shapes (text boldness). */
  boldMm?: number;
}

export interface LidDecorationInput {
  /** The finish of an element that does not name its own. */
  finish: DecorFinish;
  /** Depth in mm (snapped to 0.2 mm layers in solid builder). */
  depth: number;
  /** Pattern shapes in centered lid coordinates (mm, [-w/2..w/2] x [-h/2..h/2]). */
  pattern?: {
    shapes: Shapes;
    colour: string;
    finish: DecorFinish;
  } | null;
  /** The things on the lid, bottom first: a later one lies on top of an earlier one. */
  items: DecorItemInput[];
  /** Knockout halo around artwork when a pattern is also active (mm). */
  haloMm: number;
  /** The pattern again on the bottom of the box, drawn over a square that covers the whole box
   *  (centred, mm). The worker lays it on the middle of the face the body stands on and trims it
   *  to that face. */
  bottom?: {
    shapes: Shapes;
    colour: string;
    finish: DecorFinish;
  } | null;
}

export type Vec3 = readonly [number, number, number];
export type ArticulationGroupId = 'body' | 'lid' | 'latch';
export type EasingName = 'linear' | 'easeIn' | 'easeOut' | 'easeInOut' | 'snapOut';

export interface MotionTrack {
  start: number;
  end: number;
  easing: EasingName;
  angleDeg?: number;
  translate?: Vec3;
}

export interface ArticulationJoint {
  groupId: ArticulationGroupId;
  parent?: ArticulationGroupId;
  pivot: Vec3;
  axis: Vec3;
  tracks: MotionTrack[];
}

export interface BoxArticulation {
  durationMs: number;
  joints: ArticulationJoint[];
}

export interface BoxBuildInput {
  style: BoxStyleId;
  dimMode: DimMode;
  length: number;
  width: number;
  height: number;
  /** Base height (used by Print-in-Place styles). */
  baseHeight: number;
  /** Lid height (used by Print-in-Place styles). */
  lidHeight: number;
  wall: number;
  cornerRadius: number;
  fit: FitMode;
  cols: number;
  rows: number;
  /** Optional custom compartment tree (from @vostok/layout). When null/omitted, uses even cols × rows. */
  dividerLayout?: Layout | null;
  dividerHeightRatio: number;
  floorScoop: boolean;
  grips: boolean;
  tread: boolean;
  badgeRecess: boolean;
  latchCount: 'auto' | '1' | '2';
  pose: PoseMode;
  bodyColor: string;
  lidColor: string;
  latchColor: string;
  plateWidth: number;
  plateDepth: number;
  decoration?: LidDecorationInput | null;
  /**
   * Colour by height. In print pose everything stands on the bed, so what prints below the
   * carve depth takes `color` and the rest keeps its own: one filament change for the whole
   * print, and a carved pattern shows the second colour through the first.
   */
  colorLayers?: { color: string } | null;
  /** On the plate, the lid lies with its face up instead of on the bed. Only for a box type
   *  whose lid prints that way without support (`hasFaceUpLid`), and not with `colorLayers`. */
  lidFaceUp?: boolean;
  /** Disable covert watermark voids during automated tests / dev previews. */
  watermark?: boolean;
  /**
   * When true in `print` pose, independently centers each plate at (0, 0) and applies
   * 90° Z plate-fit rotation for 3MF export. Defaults to false for stable side-by-side preview.
   */
  forExport?: boolean;
}

export interface BoxPartMesh {
  id: string;
  name: string;
  role: 'body' | 'lid' | 'latch' | 'pattern' | 'artwork';
  groupId: ArticulationGroupId;
  color: string;
  vertProperties: Float32Array;
  triVerts: Uint32Array;
  plate?: number;
}

export interface BoxBuildOutput {
  parts: BoxPartMesh[];
  diagnostics: BoxDiagnostic[];
  outerDims: [number, number, number];
  innerDims: [number, number, number];
  printFootprint: [number, number];
  decorFace: DecoratableFace | null;
  plateCount: number;
  articulation: BoxArticulation | null;
  /** Where the sizes sit in the closed box, in the parts' own coordinates: the box itself
   *  (`outerDims`, no latch or hinge) and the free space inside (`innerDims`). Null on the print
   *  plate, where the parts lie apart. */
  sizeBoxes: { outer: SizeBox3; inner: SizeBox3 } | null;
  /** Where the lid's decorated face is in the closed box, in the parts' own coordinates: the point
   *  the lid's artwork is centred on, and the way one millimetre of the artwork's +x and +y runs.
   *  Measured by carrying three points of the face through the same moves as the lid. Null in
   *  any other pose, and for a box with no lid face. */
  lidFace: LidFaceFrame | null;
}

export interface LidFaceFrame {
  origin: [number, number, number];
  ux: [number, number, number];
  uy: [number, number, number];
}

/** A box by two opposite corners, mm. */
export interface SizeBox3 {
  min: [number, number, number];
  max: [number, number, number];
}

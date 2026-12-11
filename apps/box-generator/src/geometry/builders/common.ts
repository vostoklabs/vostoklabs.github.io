import type { BoxArticulation, DecoratableFace } from '../types';

export interface BuiltSolidPart {
  id: 'body' | 'lid' | 'latch';
  name: string;
  role: 'body' | 'lid' | 'latch';
  /** Solid in PRINT POSE (flat on Z = 0). */
  solid: any;
  /** Transform solid from print pose into CLOSED assembled pose. */
  toClosed: (m: any) => any;
  /** Transform solid from print pose into OPEN inspection pose. */
  toOpen: (m: any) => any;
}

export interface WatermarkZone {
  cx: number;
  cy: number;
  zFloor: number;
  maxRadius: number;
}

export interface BuilderResult {
  parts: BuiltSolidPart[];
  decorFace: DecoratableFace | null;
  watermarkZone: WatermarkZone;
  /** Closed-pose (t = 0) -> Open-pose (t = 1) kinematic articulation metadata. */
  articulation: BoxArticulation;
  /**
   * What the sizes measure, in the CLOSED pose and the builder's own frame (before the scene is
   * centred). `outer` is the box itself, the one `outerL × outerW × outerH` describes: no latch,
   * hinge knuckle, lug or pull tab. `inner` is the free space inside, the one
   * `innerL × innerW × innerH` describes: nothing of the box stands in it.
   */
  measure: { outer: MeasureBox; inner: MeasureBox };
  /** A pattern on the body's bottom starts past this X (the builder's frame): the end before it,
   *  a pull-cap with grip grooves, stays plain. Unset: the whole bottom takes it. */
  bottomPatternFromX?: number;
}

/** A box by two opposite corners, mm. */
export interface MeasureBox {
  min: [number, number, number];
  max: [number, number, number];
}

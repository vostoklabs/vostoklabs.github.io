import { minBox, type Layout } from '@vostok/layout';
import type { BoxBuildInput, BoxDiagnostic, BoxFamily, BoxStyleId, DecoratableFace, FitMode } from './types';

export interface BoxStyleMeta {
  id: BoxStyleId;
  name: string;
  shortName: string;
  family: BoxFamily;
  blurb: string;
  /** Default interior dimensions [L, W, H] or [L, W, baseH, lidH] for PIP. */
  defaults: {
    innerL: number;
    innerW: number;
    innerH: number;
    baseH: number;
    lidH: number;
    wall: number;
    cornerRadius: number;
  };
  limits: {
    minInnerL: number;
    maxInnerL: number;
    minInnerW: number;
    maxInnerW: number;
    minInnerH: number;
    maxInnerH: number;
    minWall: number;
    maxWall: number;
  };
  hasLid: boolean;
  isPip: boolean;
  hasCornerRadius: boolean;
  hasFloorScoop: boolean;
  hasGrips: boolean;
  hasTread: boolean;
  hasBadgeRecess: boolean;
  hasLatchCount: boolean;
  /** The lid is a flat plate: face up on the plate it stands on its wider side and needs no
   *  support. Every other lid is a cap, a sleeve or half of a hinged box, and prints face down. */
  hasFaceUpLid: boolean;
  decoratable: boolean;
}

/** The drop-in lid: how thick the plate that rests on the walls is, and how far its lower part
 *  drops inside them, mm. */
export const DROP_LID = { top: 2.0, drop: 3.0 } as const;

export const BOX_STYLES: readonly BoxStyleMeta[] = [
  {
    id: 'pip-rugged',
    name: 'Rugged Case',
    shortName: 'Rugged',
    family: 'pip',
    blurb: 'Hinged box with snap latch and protective ribs.',
    defaults: { innerL: 70, innerW: 50, innerH: 26.2, baseH: 20, lidH: 11, wall: 2.4, cornerRadius: 2.4 },
    limits: { minInnerL: 42, maxInnerL: 200, minInnerW: 36, maxInnerW: 115, minInnerH: 18, maxInnerH: 100, minWall: 2.0, maxWall: 3.6 },
    hasLid: true,
    isPip: true,
    hasCornerRadius: false,
    hasFloorScoop: false,
    hasGrips: false,
    hasTread: true,
    hasBadgeRecess: false,
    hasLatchCount: true,
    hasFaceUpLid: false,
    decoratable: true,
  },
  {
    id: 'pip-rugged-volume',
    name: 'Deep Rugged Case',
    shortName: 'Deep Rugged',
    family: 'pip',
    blurb: 'Slimmer hinged rugged box with extra inside space.',
    defaults: { innerL: 56, innerW: 44, innerH: 25, baseH: 15, lidH: 10, wall: 2.0, cornerRadius: 1.0 },
    limits: { minInnerL: 34, maxInnerL: 200, minInnerW: 34, maxInnerW: 115, minInnerH: 16, maxInnerH: 90, minWall: 1.8, maxWall: 3.2 },
    hasLid: true,
    isPip: true,
    hasCornerRadius: false,
    hasFloorScoop: false,
    hasGrips: false,
    hasTread: false,
    hasBadgeRecess: true,
    hasLatchCount: false,
    hasFaceUpLid: false,
    decoratable: true,
  },
  {
    id: 'pip-clean',
    name: 'Smooth Hinged Box',
    shortName: 'Hinged',
    family: 'pip',
    blurb: 'Clean flat-lid hinged box that prints in one piece.',
    defaults: { innerL: 86, innerW: 46, innerH: 20, baseH: 10, lidH: 10, wall: 2.0, cornerRadius: 1.5 },
    limits: { minInnerL: 48, maxInnerL: 200, minInnerW: 34, maxInnerW: 115, minInnerH: 14, maxInnerH: 80, minWall: 1.8, maxWall: 3.2 },
    hasLid: true,
    isPip: true,
    hasCornerRadius: false,
    hasFloorScoop: false,
    hasGrips: true,
    hasTread: false,
    hasBadgeRecess: false,
    hasLatchCount: false,
    hasFaceUpLid: false,
    decoratable: true,
  },
  {
    id: 'slide-body-squared',
    name: 'Squared Slide Sleeve',
    shortName: 'Slide Sleeve',
    family: 'slide-body',
    blurb: 'Pull-out drawer inside a chamfered outer sleeve.',
    defaults: { innerL: 76, innerW: 41, innerH: 16.8, baseH: 16.8, lidH: 0, wall: 2.0, cornerRadius: 3.0 },
    limits: { minInnerL: 40, maxInnerL: 190, minInnerW: 26, maxInnerW: 110, minInnerH: 10, maxInnerH: 60, minWall: 1.5, maxWall: 3.0 },
    hasLid: true,
    isPip: false,
    hasCornerRadius: false,
    hasFloorScoop: false,
    hasGrips: true,
    hasTread: false,
    hasBadgeRecess: false,
    hasLatchCount: false,
    hasFaceUpLid: false,
    decoratable: true,
  },
  {
    id: 'slide-body-round',
    name: 'Rounded Pocket Sleeve',
    shortName: 'Pocket Sleeve',
    family: 'slide-body',
    blurb: 'Smooth rounded pull-out case for pockets.',
    defaults: { innerL: 64, innerW: 42, innerH: 11, baseH: 11, lidH: 0, wall: 2.0, cornerRadius: 10.0 },
    limits: { minInnerL: 38, maxInnerL: 185, minInnerW: 26, maxInnerW: 110, minInnerH: 8, maxInnerH: 50, minWall: 1.6, maxWall: 3.0 },
    hasLid: true,
    isPip: false,
    hasCornerRadius: true,
    hasFloorScoop: false,
    hasGrips: true,
    hasTread: false,
    hasBadgeRecess: false,
    hasLatchCount: false,
    hasFaceUpLid: false,
    decoratable: true,
  },
  {
    id: 'slide-lid-rail',
    name: 'Sliding Rail Lid',
    shortName: 'Slide Lid',
    family: 'slide-lid',
    blurb: 'Box with a flat lid that slides open on rails.',
    defaults: { innerL: 90, innerW: 36, innerH: 10, baseH: 10, lidH: 0, wall: 2.4, cornerRadius: 2.0 },
    limits: { minInnerL: 36, maxInnerL: 210, minInnerW: 24, maxInnerW: 115, minInnerH: 7, maxInnerH: 70, minWall: 2.0, maxWall: 3.4 },
    hasLid: true,
    isPip: false,
    hasCornerRadius: true,
    hasFloorScoop: true,
    hasGrips: true,
    hasTread: false,
    hasBadgeRecess: false,
    hasLatchCount: false,
    hasFaceUpLid: true,
    decoratable: true,
  },
  {
    id: 'slide-lid-edc',
    name: 'Slim Sliding Case',
    shortName: 'Slim Slide',
    family: 'slide-lid',
    blurb: 'Ultra-slim pocket box with a snap-on sliding lid.',
    defaults: { innerL: 68, innerW: 38, innerH: 13.5, baseH: 13.5, lidH: 0, wall: 1.4, cornerRadius: 5.0 },
    limits: { minInnerL: 36, maxInnerL: 190, minInnerW: 26, maxInnerW: 110, minInnerH: 8, maxInnerH: 60, minWall: 1.0, maxWall: 2.4 },
    hasLid: true,
    isPip: false,
    hasCornerRadius: true,
    hasFloorScoop: true,
    hasGrips: true,
    hasTread: false,
    hasBadgeRecess: false,
    hasLatchCount: false,
    hasFaceUpLid: false,
    decoratable: true,
  },
  {
    id: 'simple-lid',
    name: 'Lift-Off Lid Box',
    shortName: 'Lift Lid',
    family: 'lid',
    blurb: 'Classic box with a snug lift-off lid.',
    defaults: { innerL: 80, innerW: 50, innerH: 26, baseH: 26, lidH: 0, wall: 2.4, cornerRadius: 5.0 },
    limits: { minInnerL: 28, maxInnerL: 220, minInnerW: 24, maxInnerW: 115, minInnerH: 10, maxInnerH: 120, minWall: 1.8, maxWall: 3.6 },
    hasLid: true,
    isPip: false,
    hasCornerRadius: true,
    hasFloorScoop: true,
    hasGrips: false,
    hasTread: false,
    hasBadgeRecess: false,
    hasLatchCount: false,
    hasFaceUpLid: false,
    decoratable: true,
  },
  {
    id: 'drop-lid',
    name: 'Drop-In Lid Box',
    shortName: 'Drop-In Lid',
    family: 'lid',
    blurb: 'Box with a flat lid that drops into the walls.',
    defaults: { innerL: 80, innerW: 50, innerH: 26, baseH: 26, lidH: 0, wall: 2.4, cornerRadius: 5.0 },
    limits: { minInnerL: 28, maxInnerL: 220, minInnerW: 24, maxInnerW: 115, minInnerH: 10, maxInnerH: 120, minWall: 1.8, maxWall: 3.6 },
    hasLid: true,
    isPip: false,
    hasCornerRadius: true,
    hasFloorScoop: true,
    hasGrips: false,
    hasTread: false,
    hasBadgeRecess: false,
    hasLatchCount: false,
    hasFaceUpLid: false,
    decoratable: true,
  },
  {
    id: 'open-top',
    name: 'Open Tray',
    shortName: 'Open Tray',
    family: 'open',
    blurb: 'Lidless organizer tray for drawers and desks.',
    defaults: { innerL: 80, innerW: 50, innerH: 24, baseH: 24, lidH: 0, wall: 2.0, cornerRadius: 5.0 },
    limits: { minInnerL: 22, maxInnerL: 240, minInnerW: 20, maxInnerW: 240, minInnerH: 8, maxInnerH: 140, minWall: 1.4, maxWall: 4.0 },
    hasLid: false,
    isPip: false,
    hasCornerRadius: true,
    hasFloorScoop: true,
    hasGrips: false,
    hasTread: false,
    hasBadgeRecess: false,
    hasLatchCount: false,
    hasFaceUpLid: false,
    decoratable: false,
  },
];

export const STYLE_MAP: Record<BoxStyleId, BoxStyleMeta> = Object.fromEntries(
  BOX_STYLES.map((s) => [s.id, s]),
) as Record<BoxStyleId, BoxStyleMeta>;

export function styleMeta(id: BoxStyleId): BoxStyleMeta {
  return STYLE_MAP[id] ?? BOX_STYLES[0]!;
}

/** Clearance offset (mm) driven by the single human-friendly Fit selector. A step is 0.2 mm: at
 *  0.05 Loose was too small a change to free a box that printed tight. Every builder floors its
 *  gaps, so Snug stops at the smallest gap that still prints. */
export function fitDelta(fit: FitMode): number {
  if (fit === 'loose') return 0.2;
  if (fit === 'snug') return -0.2;
  return 0;
}

/** The Pocket Sleeve's sliding gap between tray and sleeve (mm), for the builder and every size
 *  worked out from it. */
export function pocketSleeveClear(fitOffset: number): number {
  return Math.max(0.18, 0.3 + fitOffset);
}


export interface ResolvedSpec {
  style: BoxStyleId;
  meta: BoxStyleMeta;
  /** Resolved interior cavity dimensions (mm). */
  innerL: number;
  innerW: number;
  innerH: number;
  /** For PIP boxes: exterior half heights to parting plane (mm). */
  baseH: number;
  lidH: number;
  /** Resolved exterior assembled dimensions (mm). */
  outerL: number;
  outerW: number;
  outerH: number;
  wall: number;
  floorT: number;
  cornerRadius: number;
  fitOffset: number;
  cols: number;
  rows: number;
  dividerLayout: Layout | null;
  dividerWall: number;
  dividerHeightRatio: number;
  floorScoop: boolean;
  grips: boolean;
  tread: boolean;
  badgeRecess: boolean;
  latchCount: 1 | 2;
  diagnostics: BoxDiagnostic[];
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const round2 = (v: number) => Math.round(v * 100) / 100;

export function resolveSpec(input: BoxBuildInput): ResolvedSpec {
  const meta = styleMeta(input.style);
  const diagnostics: BoxDiagnostic[] = [];
  const fitOffset = fitDelta(input.fit);
  const wall = round2(clamp(input.wall, meta.limits.minWall, meta.limits.maxWall));
  const floorT = round2(Math.max(1.4, Math.min(wall, 2.4)));

  // Convert outside <-> inside cleanly per style's actual wall & sleeve stackup.
  let innerL = input.length;
  let innerW = input.width;
  let innerH = input.height;
  let baseH = input.baseHeight;
  let lidH = input.lidHeight;

  const isOutside = input.dimMode === 'outside';

  if (input.style === 'open-top') {
    if (isOutside) {
      innerL = input.length - 2 * wall;
      innerW = input.width - 2 * wall;
      innerH = input.height - floorT;
    }
  } else if (input.style === 'simple-lid') {
    const lidTop = 2.0;
    if (isOutside) {
      innerL = input.length - 2 * wall;
      innerW = input.width - 2 * wall;
      innerH = input.height - floorT - lidTop;
    }
  } else if (input.style === 'drop-lid') {
    // The inside is the room under the lid's lower part, which the walls rise past.
    if (isOutside) {
      innerL = input.length - 2 * wall;
      innerW = input.width - 2 * wall;
      innerH = input.height - floorT - DROP_LID.drop - DROP_LID.top;
    }
  } else if (input.style === 'slide-lid-edc') {
    const edcBottom = Math.max(1.0, Math.min(wall, 1.6));
    const flare = 0.8;
    const clear = Math.max(0.15, 0.2 + fitOffset);
    const lidWall = 1.0;
    const extraXY = 2 * (wall + flare + clear + lidWall);
    const lidTop = 1.2;
    if (isOutside) {
      innerL = input.length - extraXY;
      innerW = input.width - extraXY;
      innerH = input.height - edcBottom - lidTop;
    }
  } else if (input.style === 'slide-lid-rail') {
    const lidT = 2.5;
    if (isOutside) {
      innerL = input.length - 2 * wall;
      innerW = input.width - 2 * wall;
      innerH = input.height - floorT - lidT;
    }
  } else if (input.style === 'slide-body-round') {
    const trayWall = 1.5;
    const trayFloor = 2.0;
    const sleeveWall = Math.max(1.6, Math.min(wall, 2.8)); // as the builder clamps it
    const clear = pocketSleeveClear(fitOffset);
    const capL = 20;
    if (isOutside) {
      innerL = input.length - capL - 2 * trayWall - sleeveWall - clear;
      innerW = input.width - 2 * (trayWall + sleeveWall + clear);
      innerH = input.height - trayFloor - sleeveWall - clear;
    }
  } else if (input.style === 'slide-body-squared') {
    const trayWall = 2.8;
    const trayEnd = 1.0;
    const trayFloor = 1.5;
    const sleeveWall = Math.max(1.5, Math.min(wall, 2.4));
    const sleeveBack = 2.0;
    const clear = Math.max(0.15, 0.2 + fitOffset);
    const capL = 13;
    if (isOutside) {
      innerL = input.length - capL - 2 * trayEnd - sleeveBack - clear;
      innerW = input.width - 2 * (trayWall + sleeveWall + clear);
      innerH = input.height - trayFloor - sleeveWall - clear;
    }
  } else if (meta.isPip) {
    if (isOutside) {
      innerL = input.length - 2 * wall;
      innerW = input.width - 2 * wall;
      // For PIP, baseHeight and lidHeight are already exterior half heights to parting plane.
    }
    const minHalf = input.style === 'pip-rugged' ? 11 : 8;
    baseH = round2(clamp(baseH, minHalf, 65));
    lidH = round2(clamp(lidH, minHalf, 55));
    innerH = round2(Math.max(6, baseH + lidH - 2 * floorT));
  }

  // Clamp interior dimensions to safe mechanical bounds
  const rawInnerL = innerL;
  const rawInnerW = innerW;
  const rawInnerH = innerH;
  innerL = round2(clamp(innerL, meta.limits.minInnerL, meta.limits.maxInnerL));
  innerW = round2(clamp(innerW, meta.limits.minInnerW, meta.limits.maxInnerW));
  // A hinged box is sized by its two halves, each held to its own limits above: its inside height
  // is what they leave, and is said as it is.
  if (!meta.isPip) innerH = round2(clamp(innerH, meta.limits.minInnerH, meta.limits.maxInnerH));

  if (Math.abs(rawInnerL - innerL) > 0.2 || Math.abs(rawInnerW - innerW) > 0.2 || (!meta.isPip && Math.abs(rawInnerH - innerH) > 0.2)) {
    diagnostics.push({
      severity: 'info',
      message: `Dimensions adjusted to safe printable limits for ${meta.name}.`,
    });
  }

  // Recompute exact assembled exterior dimensions
  let outerL = innerL + 2 * wall;
  let outerW = innerW + 2 * wall;
  let outerH = innerH + floorT;

  if (input.style === 'simple-lid') {
    outerH = innerH + floorT + 2.0;
  } else if (input.style === 'drop-lid') {
    outerH = innerH + floorT + DROP_LID.drop + DROP_LID.top;
  } else if (input.style === 'slide-lid-edc') {
    const clear = Math.max(0.15, 0.2 + fitOffset);
    const edcBottom = Math.max(1.0, Math.min(wall, 1.6));
    outerL = innerL + 2 * (wall + 0.8 + clear + 1.0);
    outerW = innerW + 2 * (wall + 0.8 + clear + 1.0);
    outerH = innerH + edcBottom + 1.2;
  } else if (input.style === 'slide-lid-rail') {
    outerH = innerH + floorT + 2.5;
  } else if (input.style === 'slide-body-round') {
    const clear = pocketSleeveClear(fitOffset);
    const sleeveWall = Math.max(1.6, Math.min(wall, 2.8)); // as the builder clamps it
    outerL = 20 + (innerL + 3.0) + sleeveWall + clear;
    outerW = innerW + 3.0 + 2 * (sleeveWall + clear);
    outerH = innerH + 2.0 + sleeveWall + clear;
  } else if (input.style === 'slide-body-squared') {
    const clear = Math.max(0.15, 0.2 + fitOffset);
    const sleeveWall = Math.max(1.5, Math.min(wall, 2.4));
    outerL = 13 + (innerL + 2.0) + 2.0 + clear;
    outerW = innerW + 5.6 + 2 * (sleeveWall + clear);
    outerH = innerH + 1.5 + sleeveWall + clear;
  } else if (meta.isPip) {
    outerL = innerL + 2 * wall;
    outerW = innerW + 2 * wall;
    outerH = baseH + lidH;
  }

  // Safe corner radius clamping
  const maxCorner = Math.max(1, Math.min(innerL, innerW) * 0.35);
  const cornerRadius = round2(clamp(input.cornerRadius, 1.0, maxCorner));

  // Divider validation
  const cols = Math.round(clamp(input.cols, 1, 6));
  const rows = Math.round(clamp(input.rows, 1, 6));
  const dividerLayout = input.dividerLayout ?? null;
  const dividerWall = 1.4;
  if (dividerLayout) {
    const need = minBox(dividerLayout, { divider: dividerWall, minSection: 6 });
    if (need.w > innerL + 0.01 || need.d > innerW + 0.01) {
      diagnostics.push({
        severity: 'error',
        message: `Custom sections need at least ${need.w.toFixed(0)} × ${need.d.toFixed(0)} mm inside.`,
        fix: 'Remove a section or make the box larger.',
      });
    }
  } else if (cols > 1 || rows > 1) {
    const bayX = (innerL - (cols - 1) * dividerWall) / cols;
    const bayY = (innerW - (rows - 1) * dividerWall) / rows;
    if (bayX < 6 || bayY < 6) {
      diagnostics.push({
        severity: 'error',
        message: `Compartments are too narrow (${Math.min(bayX, bayY).toFixed(1)} mm). Minimum bay width is 6 mm.`,
        fix: 'Reduce the number of columns/rows or make the box larger.',
      });
    }
  }

  // Latch count for PIP Rugged: auto 2 latches at outerL >= 95 mm, else 1
  let latchCount: 1 | 2 = outerL >= 95 ? 2 : 1;
  if (input.style === 'pip-rugged' && input.latchCount !== 'auto') {
    const requested = input.latchCount === '2' ? 2 : 1;
    if (requested === 2 && outerL < 72) {
      diagnostics.push({
        severity: 'warning',
        message: 'Box is too narrow for two latches; using one centered latch.',
      });
      latchCount = 1;
    } else {
      latchCount = requested;
    }
  }

  return {
    style: input.style,
    meta,
    innerL,
    innerW,
    innerH,
    baseH,
    lidH,
    outerL: round2(outerL),
    outerW: round2(outerW),
    outerH: round2(outerH),
    wall,
    floorT,
    cornerRadius,
    fitOffset,
    cols,
    rows,
    dividerLayout,
    dividerWall,
    dividerHeightRatio: clamp(input.dividerHeightRatio, 0.4, 1.0),
    floorScoop: input.floorScoop,
    grips: input.grips,
    tread: input.tread,
    badgeRecess: input.badgeRecess,
    latchCount,
    diagnostics,
  };
}

/**
 * The square the bottom's pattern is drawn over on the main thread: the whole box and 2 mm more
 * each way, so it covers whatever the body stands on. The worker centres it on that face and trims
 * it there (`build.ts`), so no box type needs its bottom worked out here.
 */
export function bottomPatternArea(input: BoxBuildInput): DecoratableFace | null {
  const s = resolveSpec(input);
  if (!s.meta.decoratable) return null;
  const side = Math.max(s.outerL, s.outerW) + 4;
  return {
    targetPart: 'body',
    width: side,
    height: side,
    centerX: 0,
    centerY: 0,
    z: 0,
    bedFacing: true,
    cornerStyle: 'round',
    cornerSize: 1,
    maxDepth: 0.6,
    mirrorYForPrint: true,
  };
}

/**
 * Pure synchronous safe lid-face dimensions for main-thread artwork & pattern layout
 * (avoids an extra worker round-trip before running CSG).
 */
export function decorFaceSize(input: BoxBuildInput): DecoratableFace | null {
  const s = resolveSpec(input);
  if (!s.meta.decoratable) return null;

  const base: Omit<DecoratableFace, 'width' | 'height' | 'cornerStyle' | 'cornerSize' | 'maxDepth'> = {
    targetPart: 'lid',
    centerX: 0,
    centerY: 0,
    z: 0,
    bedFacing: true,
    mirrorYForPrint: true,
  };

  switch (s.style) {
    case 'simple-lid':
    case 'drop-lid': {
      const m = 0.8 + 1.5;
      return {
        ...base,
        width: Math.max(8, s.outerL - 2 * m),
        height: Math.max(8, s.outerW - 2 * m),
        cornerStyle: 'round',
        cornerSize: Math.max(0.5, s.cornerRadius - m),
        maxDepth: 0.8,
      };
    }
    case 'slide-lid-edc': {
      const m = 2.0;
      return {
        ...base,
        width: Math.max(8, s.outerL - 2 * m),
        height: Math.max(8, s.outerW - 2 * m),
        cornerStyle: 'round',
        cornerSize: Math.max(0.5, s.cornerRadius + 0.8 + 1.0 - m),
        maxDepth: 0.6,
      };
    }
    case 'slide-lid-rail': {
      const clear = Math.max(0.14, 0.2 + s.fitOffset);
      const railGap = clear * 1.281;
      const lidLen = s.innerL + s.wall - clear;
      const gripSpan = s.grips ? 16 : 0;
      const w = Math.max(8, lidLen - 2.5 - (s.grips ? gripSpan + 1.5 : 2.5));
      const h = Math.max(8, s.innerW - 2 * railGap - 4.0);
      return { ...base, width: w, height: h, cornerStyle: 'round', cornerSize: 1.5, maxDepth: 0.8 };
    }
    case 'slide-body-round': {
      const clear = pocketSleeveClear(s.fitOffset);
      const sleeveWall = Math.max(1.6, Math.min(s.wall, 2.8));
      const sleeveL = s.innerL + 3.0 + sleeveWall + clear;
      const outerR = Math.min(s.cornerRadius, s.outerW * 0.42, 17);
      const padX = 3.5;
      const padY = 4.0;
      return {
        ...base,
        width: Math.max(8, sleeveL - padX - Math.max(padX, outerR * 0.6)),
        height: Math.max(8, s.outerW - 2 * padY),
        cornerStyle: 'round',
        cornerSize: Math.max(1.0, outerR - padY),
        maxDepth: Math.min(0.6, sleeveWall - 0.8),
      };
    }
    case 'slide-body-squared': {
      const clear = Math.max(0.14, 0.2 + s.fitOffset);
      const sleeveWall = Math.max(1.5, Math.min(s.wall, 2.4));
      const sleeveL = s.innerL + 2.0 + 2.0 + clear;
      return {
        ...base,
        width: Math.max(8, sleeveL - 5.0),
        height: Math.max(8, s.outerW - 8.4),
        cornerStyle: 'chamfer',
        cornerSize: 1.0,
        maxDepth: Math.min(0.6, sleeveWall - 0.7),
      };
    }
    case 'pip-rugged': {
      const baseC = Math.min(1.5, s.floorT * 0.7);
      const inset = s.tread ? 4.5 + 2.4 + 1.5 : baseC + 2.5;
      return {
        ...base,
        width: Math.max(8, s.outerL - 2 * inset),
        height: Math.max(8, s.outerW - 2 * inset),
        cornerStyle: 'chamfer',
        cornerSize: Math.min(2.4, s.wall),
        maxDepth: Math.min(0.8, s.floorT - 1.0),
      };
    }
    case 'pip-rugged-volume': {
      const baseCh = Math.min(2.0, s.floorT);
      const inset = baseCh + 2.0;
      return {
        ...base,
        width: Math.max(8, s.outerL - 2 * inset),
        height: Math.max(8, s.outerW - 2 * inset),
        cornerStyle: 'chamfer',
        cornerSize: 1.0,
        maxDepth: Math.min(0.6, s.floorT - 0.8),
      };
    }
    case 'pip-clean': {
      const cY = Math.min(3.46, Math.min(s.baseH, s.lidH) * 0.42);
      return {
        ...base,
        width: Math.max(8, s.outerL - 6.0),
        height: Math.max(8, s.outerW - 2 * (cY + 1.5)),
        cornerStyle: 'chamfer',
        cornerSize: 1.5,
        maxDepth: Math.min(0.8, s.floorT - 0.8),
      };
    }
    default:
      return null;
  }
}

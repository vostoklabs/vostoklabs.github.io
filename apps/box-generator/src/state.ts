import { decode, encode, type Layout } from '@vostok/layout';
import { STYLE_MAP, styleMeta } from './geometry/spec';
import type {
  BoxStyleId,
  DecorFinish,
  DimMode,
  FitMode,
  PoseMode,
} from './geometry/types';
import { coerceLidItems, type LidItem } from './lid-items';
import { PATTERN_LINE_MAX } from './pattern-fill';
import { showcaseLook } from './showcase';

export type { LidItem, LidItemKind, PlaqueMode, SavedArtLayer } from './lid-items';

/**
 * How the box is coloured. `one`: body, lid and latch in one filament, as a box printed in one
 * piece comes off the plate. `parts`: body, lid and latch each their own, for a lid printed
 * apart. `layers`: by height on the plate, the first layers one colour and the rest another.
 */
export type ColorMode = 'one' | 'parts' | 'layers';

/** Where the pattern goes: the top (the lid, or the sleeve) only, or the bottom of the box too. */
export type PatternPlace = 'top' | 'both';

/** The colouring a box type starts with: one filament for a box printed in one piece (or with no
 *  lid), a second one for a lid that prints as its own piece. */
export function defaultColorMode(style: BoxStyleId): ColorMode {
  const m = styleMeta(style);
  return m.isPip || !m.hasLid ? 'one' : 'parts';
}

export interface BoxSettings {
  style: BoxStyleId;
  dimMode: DimMode;
  length: number;
  width: number;
  height: number;
  baseHeight: number;
  lidHeight: number;
  wall: number;
  cornerRadius: number;
  fit: FitMode;
  cols: number;
  rows: number;
  /** Custom compartment tree (pegboard layout mode). Null means simple even cols × rows grid. */
  dividerLayout: Layout | null;
  dividerHeightRatio: number;
  floorScoop: boolean;
  grips: boolean;
  tread: boolean;
  badgeRecess: boolean;
  latchCount: 'auto' | '1' | '2';
  /** The lid prints with its face up instead of on the bed, on a box type whose lid can. */
  lidFaceUp: boolean;
  pose: PoseMode;

  // Colours
  colorMode: ColorMode;
  /** The first layers on the plate, in `layers` colouring. */
  layerColor: string;
  bodyColor: string;
  lidColor: string;
  latchColor: string;
  patternColor: string;

  // Background pattern
  patternEnabled: boolean;
  patternId: string;
  patternOn: PatternPlace;
  patternFinish: DecorFinish;
  patternScale: number;
  patternAngle: number;
  patternHalo: number;
  /** Width in mm of the pattern's lines, or of the bars between its shapes. 0 is the pattern's own. */
  patternLine: number;
  patternOffsetX: number;
  patternOffsetY: number;

  // What is on the lid: one depth for all of it (each element has its own finish)
  artDepth: number;
  /** The things on the lid, bottom first. Empty is a bare lid. */
  lidItems: LidItem[];
}

/** Widest pattern line the slider offers (mm). */
export { PATTERN_LINE_MAX };
/** How far the pattern can be slid either way (mm): more than any pattern's period. */
export const PATTERN_SHIFT_MAX = 30;

export const DEFAULT_STYLE: BoxStyleId = 'pip-rugged';

/**
 * The settings a box type opens with: its own sizes and its showcase look. A fresh object each
 * call, because the lid elements in it are edited in place.
 */
export function defaultSettings(style: BoxStyleId = DEFAULT_STYLE): BoxSettings {
  const d = styleMeta(style).defaults;
  return {
    style,
    dimMode: 'inside',
    length: d.innerL,
    width: d.innerW,
    height: d.innerH,
    baseHeight: d.baseH,
    lidHeight: d.lidH,
    wall: d.wall,
    cornerRadius: d.cornerRadius,
    fit: 'standard',
    dividerLayout: null,
    dividerHeightRatio: 0.9,
    floorScoop: true,
    grips: true,
    tread: true,
    badgeRecess: true,
    latchCount: 'auto',
    lidFaceUp: false,
    pose: 'closed',
    patternOn: 'top',
    patternHalo: 1.4,
    artDepth: 0.6,
    ...showcaseLook(style),
  };
}

/** The opening design. Read its plain values; take `defaultSettings()` for one to edit. */
export const DEFAULT_SETTINGS: BoxSettings = defaultSettings();

const VALID_STYLES = new Set<string>(Object.keys(STYLE_MAP));
const num = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);
const str = (v: unknown, fallback: string) => (typeof v === 'string' ? v : fallback);

/** What a saved design falls back to for a colour it does not name: the colours the app had
 *  before box types had looks of their own, so an old design opens as it was saved. */
const SAVED = {
  layerColor: '#f5f6f7',
  bodyColor: '#4f5d6b',
  lidColor: '#d4a359',
  latchColor: '#e6732c',
  patternColor: '#262b33',
};

/** JSON-safe form of settings for project files and undo snapshots. */
export function serializeSettings(s: BoxSettings): Record<string, unknown> {
  return {
    ...s,
    dividerLayout: s.dividerLayout ? encode(s.dividerLayout) : null,
  };
}

export function coerceSettings(raw: Record<string, unknown>): BoxSettings {
  const style: BoxStyleId =
    typeof raw.style === 'string' && VALID_STYLES.has(raw.style)
      ? (raw.style as BoxStyleId)
      : DEFAULT_SETTINGS.style;
  const meta = styleMeta(style);

  return {
    style,
    dimMode: raw.dimMode === 'outside' ? 'outside' : 'inside',
    length: num(raw.length, meta.defaults.innerL),
    width: num(raw.width, meta.defaults.innerW),
    height: num(raw.height, meta.defaults.innerH),
    baseHeight: num(raw.baseHeight, meta.defaults.baseH),
    lidHeight: num(raw.lidHeight, meta.defaults.lidH),
    wall: num(raw.wall, meta.defaults.wall),
    cornerRadius: num(raw.cornerRadius, meta.defaults.cornerRadius),
    fit: raw.fit === 'loose' || raw.fit === 'snug' ? raw.fit : 'standard',
    cols: Math.max(1, Math.min(6, Math.round(num(raw.cols, 1)))),
    rows: Math.max(1, Math.min(6, Math.round(num(raw.rows, 1)))),
    dividerLayout: raw.dividerLayout ? decode(raw.dividerLayout) : null,
    dividerHeightRatio: Math.max(0.4, Math.min(1, num(raw.dividerHeightRatio, 0.9))),
    floorScoop: bool(raw.floorScoop, true),
    grips: bool(raw.grips, true),
    tread: bool(raw.tread, true),
    badgeRecess: bool(raw.badgeRecess, true),
    latchCount: raw.latchCount === '1' || raw.latchCount === '2' ? raw.latchCount : 'auto',
    lidFaceUp: bool(raw.lidFaceUp, false),
    pose: raw.pose === 'open' || raw.pose === 'print' ? raw.pose : 'closed',

    // A design saved before there was a choice had its parts each in their own colour.
    colorMode: raw.colorMode === 'one' || raw.colorMode === 'layers' ? raw.colorMode : 'parts',
    layerColor: str(raw.layerColor, SAVED.layerColor),
    bodyColor: str(raw.bodyColor, SAVED.bodyColor),
    lidColor: str(raw.lidColor, SAVED.lidColor),
    latchColor: str(raw.latchColor, SAVED.latchColor),
    patternColor: str(raw.patternColor, SAVED.patternColor),

    patternEnabled: bool(raw.patternEnabled, false),
    patternId: str(raw.patternId, 'honeycomb'),
    patternOn: raw.patternOn === 'both' ? 'both' : 'top',
    patternFinish: raw.patternFinish === 'carved' ? 'carved' : 'inlay',
    patternScale: Math.max(0.4, Math.min(3.0, num(raw.patternScale, 1.0))),
    patternAngle: Math.max(-90, Math.min(90, num(raw.patternAngle, 0))),
    patternHalo: Math.max(0, Math.min(4, num(raw.patternHalo, 1.4))),
    patternLine: Math.max(0, Math.min(PATTERN_LINE_MAX, num(raw.patternLine, 0))),
    patternOffsetX: Math.max(-PATTERN_SHIFT_MAX, Math.min(PATTERN_SHIFT_MAX, num(raw.patternOffsetX, 0))),
    patternOffsetY: Math.max(-PATTERN_SHIFT_MAX, Math.min(PATTERN_SHIFT_MAX, num(raw.patternOffsetY, 0))),

    artDepth: Math.max(0.2, Math.min(0.8, num(raw.artDepth, 0.6))),
    lidItems: coerceLidItems(raw),
  };
}

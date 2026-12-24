import type { RGB } from '@vostok/trace';
import type {
  BaseShapeKind,
  MagnetMode,
  MagnetPlacement,
  MagnetPlacementEntry,
  MagnetShapeKind,
  PocketProfile,
  ProductType,
  SliderLayout,
} from './types';
import { MAGNET_PRESETS, sliderGridSpec, sliderMinBodySizeFor } from './types';

/** One color of the design: the one found in the picture, and the filament it prints in. */
export interface PaletteEntry {
  quantRgb: RGB;
  filamentRgb: RGB;
  /** How many steps the color stands up from the face (× `stepHeight`). */
  level: number;
  /** Chosen by the customer, so it survives a new trace of the same picture. */
  userSet?: boolean;
}

/**
 * Every setting of a magnet. Save writes exactly this object, so a name in here is a name in
 * people's files: add to it, never rename.
 */
export interface MagnetSettings {
  sourceName: string;
  colorCount: number;
  smoothing: number;
  removeBg: boolean;
  palette: PaletteEntry[];
  /** Shapes recolored one at a time, by part name (`inlay-<color>-<shape>`). They win over the
   *  palette, whose rows stand for every shape of a color. */
  componentColors: Record<string, RGB>;
  baseShape: BaseShapeKind;
  fitSizeMm: number;
  thickness: number;
  imageMargin: number;
  cornerRadius: number;
  bevelEdge: boolean;
  bevelSize: number;
  bodyRgb: RGB;
  colorBleed: number;
  stepHeight: number;
  extrudeChamfer: boolean;
  /** 'none' is a flat back, for adhesive magnetic sheet. */
  magnetMode: MagnetMode;
  magnetShape: MagnetShapeKind;
  magnetDiameter: number;
  /** A block magnet's width and length, or with 'none' the magnetic sheet's. */
  magnetX: number;
  magnetY: number;
  magnetDepth: number;
  backWall: number;
  sheetHelperEnabled: boolean;
  magnetCount: number;
  /** Added to the magnet's diameter, or its width and length: never to a radius. */
  pocketFit: number;
  pocketProfile: PocketProfile;
  magnetPlacement: MagnetPlacement;
  /** Where the customer put each magnet, mm from the body's middle. */
  magnets: MagnetPlacementEntry[];
  productType: ProductType;
  /** Magnets in each half of a slider. */
  sliderLayout: SliderLayout;
  sliderMirrorBlank: boolean;
  /** Plastic between a slider's pockets, on top of the 2 mm minimum, mm. */
  sliderGap: number;
  /** How far a slider's magnets, all together, stand from the body's middle, mm. */
  sliderArrayOffset: { x: number; y: number };
  text: string;
  textFont: string;
  /** Extra space between letters, as a share of their size. */
  letterSpacing: number;
}

export const DEFAULT_SETTINGS: MagnetSettings = {
  sourceName: '',
  colorCount: 4,
  smoothing: 0.5,
  removeBg: true,
  palette: [],
  componentColors: {},
  baseShape: 'outline',
  fitSizeMm: 70,
  thickness: 3,
  imageMargin: 1.5,
  cornerRadius: 6,
  bevelEdge: true,
  bevelSize: 0.6,
  bodyRgb: [232, 232, 236],
  colorBleed: 0.12,
  stepHeight: 0.6,
  extrudeChamfer: false,
  // ⌀10×2 discs are the commonest fridge magnets, and fit the 3 mm body with room to spare.
  magnetMode: 'glue-on',
  magnetShape: 'disc',
  magnetDiameter: 10,
  magnetX: 20,
  magnetY: 10,
  magnetDepth: 2,
  backWall: 0.8,
  sheetHelperEnabled: false,
  magnetCount: 1,
  pocketFit: 0.2,
  pocketProfile: 'round',
  magnetPlacement: 'auto',
  magnets: [],
  productType: 'magnet',
  sliderLayout: 6,
  sliderMirrorBlank: false,
  sliderGap: 3,
  sliderArrayOffset: { x: 0, y: 0 },
  text: 'Hello',
  textFont: 'luckiest-guy',
  letterSpacing: 0,
};

/** What each number may be: its control's ends and step, and what a loaded file is held to. */
export const RANGE = {
  colorCount: { min: 2, max: 12, step: 1 },
  smoothing: { min: 0, max: 1, step: 0.05 },
  fitSizeMm: { min: 20, max: 120, step: 1 },
  thickness: { min: 1.5, max: 8, step: 0.1 },
  imageMargin: { min: 0.5, max: 5, step: 0.1 },
  cornerRadius: { min: 0, max: 20, step: 0.5 },
  bevelSize: { min: 0.2, max: 2, step: 0.1 },
  magnetDiameter: { min: 3, max: 40, step: 0.5 },
  magnetX: { min: 3, max: 60, step: 0.5 },
  magnetY: { min: 3, max: 60, step: 0.5 },
  magnetDepth: { min: 0.5, max: 6, step: 0.5 },
  backWall: { min: 0.5, max: 1.5, step: 0.1 },
  magnetCount: { min: 1, max: 4, step: 1 },
  pocketFit: { min: 0, max: 1, step: 0.05 },
  sliderGap: { min: 0, max: 12, step: 0.5 },
  letterSpacing: { min: -0.15, max: 0.4, step: 0.01 },
} as const;

/** The widest magnetic sheet the preview shows, mm. */
export const SHEET_MAX = 200;
/** The most steps a color is raised. */
export const MAX_LEVEL = 3;
/** The longest text the field takes. */
export const TEXT_MAX = 24;
/** Solid body always kept over a magnet, toward the picture, mm. */
const COVER_MIN = 0.8;
/** A slider is a pocket toy, not a fridge magnet: the size one starts at. */
const SLIDER_DEFAULT_SIZE = 55;
/** The furthest a magnet can be put from the middle, mm. The builder keeps it inside the body. */
const PLACE_MAX = 200;

export const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
export const round1 = (n: number) => Math.round(n * 10) / 10;

export const rgbToHex = (rgb: RGB): string =>
  `#${rgb.map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('')}`;
export function hexToRgb(hex: string): RGB {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/* ------------------------------------------------------------------ what fits what */

/** The thinnest body that holds the magnet, mm. */
export function minThickness(s: MagnetSettings): number {
  if (s.magnetMode === 'none') return RANGE.thickness.min;
  return round1(s.magnetDepth + (s.magnetMode === 'embedded' ? s.backWall : 0) + COVER_MIN);
}

/** The pocket's shape. Only a disc has a choice: a block's is always its own, whatever was picked
 *  for a disc before. */
export const profileOf = (s: MagnetSettings): PocketProfile => (s.magnetShape === 'disc' ? s.pocketProfile : 'round');

/** A slider's magnets for these settings: the geometry's own sum, so the smallest size the
 *  Size slider allows is one the builder can cut. */
export const sliderGrid = (s: MagnetSettings) =>
  sliderGridSpec({
    layout: s.sliderLayout,
    magnetShape: s.magnetShape,
    magnetDiameter: s.magnetDiameter,
    magnetX: s.magnetX,
    magnetY: s.magnetY,
    pocketFit: s.pocketFit,
    pocketProfile: profileOf(s),
    gap: s.sliderGap,
  });

/** The smallest body, mm: a slider's has to hold every magnet. */
export function minSize(s: MagnetSettings): number {
  if (s.productType !== 'slider') return RANGE.fitSizeMm.min;
  return Math.max(RANGE.fitSizeMm.min, Math.ceil(sliderMinBodySizeFor(s.baseShape, s.cornerRadius, sliderGrid(s))));
}

/** The settings with the body grown to what the magnet needs: a thicker magnet brings a thicker
 *  body, rather than a pocket that cannot hold it. */
export function enforceFit(s: MagnetSettings): MagnetSettings {
  const out = { ...s };
  // A slider is two sets of magnets facing each other; magnetic sheet means nothing there.
  if (out.productType === 'slider' && out.magnetMode === 'none') out.magnetMode = 'glue-on';
  if (out.magnetMode !== 'none') {
    // The sheet's two sizes are the block magnet's, and a sheet is wider than any magnet.
    out.magnetX = Math.min(out.magnetX, RANGE.magnetX.max);
    out.magnetY = Math.min(out.magnetY, RANGE.magnetY.max);
  }
  out.thickness = Math.max(out.thickness, minThickness(out));
  out.fitSizeMm = Math.max(out.fitSizeMm, minSize(out));
  return out;
}

/** These settings as a slider's, and the size a slider of them should start at. */
export function asSlider(s: MagnetSettings): { settings: MagnetSettings; size: number } {
  const settings: MagnetSettings = {
    ...s,
    productType: 'slider',
    magnetMode: s.magnetMode === 'none' ? 'glue-on' : s.magnetMode,
    magnetPlacement: 'auto',
  };
  return { settings, size: Math.max(SLIDER_DEFAULT_SIZE, minSize(settings)) };
}

/** The stock size these settings hold, or 'custom'. */
export function presetId(s: MagnetSettings): string {
  const match = MAGNET_PRESETS.find(
    (p) =>
      p.shape === s.magnetShape &&
      p.height === s.magnetDepth &&
      (p.shape === 'disc' ? p.diameter === s.magnetDiameter : p.x === s.magnetX && p.y === s.magnetY),
  );
  return match?.id ?? 'custom';
}

/* ------------------------------------------------------------------ colors */

/**
 * The palette for a design just traced.
 *
 *  - 'fresh': a new picture, or Reset. Every color as it was found.
 *  - 'retrace': the same picture traced again (more colors, less smoothing). A color the customer
 *    chose stays; one nobody touched is found again.
 *  - 'resize': the same picture traced for another size. The same colors, but for one that is too
 *    small to print now, or was before.
 *  - 'restore': a project or an undo step. Everything they hold stays.
 */
export type PaletteFrom = 'fresh' | 'retrace' | 'resize' | 'restore';

export function fitPalette(found: readonly RGB[], old: readonly PaletteEntry[], from: PaletteFrom): PaletteEntry[] {
  // The colors come in the same order every time, unless a saved design now traces to more or
  // fewer of them: then each takes after the saved color nearest to it.
  const far = (a: RGB, b: RGB) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const nearest = (rgb: RGB) => [...old].sort((a, b) => far(a.quantRgb, rgb) - far(b.quantRgb, rgb))[0];
  return found.map((quantRgb, i) => {
    const prev = from === 'fresh' ? undefined
      : from === 'resize' ? old.find((p) => rgbToHex(p.quantRgb) === rgbToHex(quantRgb))
      : from === 'restore' && old.length !== found.length ? nearest(quantRgb) : old[i];
    // A file can hold a filament color without the mark: it was changed if it is not the color
    // found then.
    const chosen = prev && (prev.userSet || (from === 'restore' && rgbToHex(prev.filamentRgb) !== rgbToHex(prev.quantRgb)));
    return {
      quantRgb,
      filamentRgb: chosen ? prev.filamentRgb : quantRgb,
      userSet: Boolean(chosen),
      level: prev?.level ?? 0,
    };
  });
}

/** The recolored shapes without those of one color, which its palette row has just taken over. */
export function withoutColor(shapes: Record<string, RGB>, color: number): Record<string, RGB> {
  return Object.fromEntries(Object.entries(shapes).filter(([part]) => !part.startsWith(`inlay-${color}-`)));
}

/* ------------------------------------------------------------------ settings from a file */

const CHOICES: { [K in keyof MagnetSettings]?: readonly MagnetSettings[K][] } = {
  baseShape: ['outline', 'circle', 'roundedRect', 'rectangle', 'hexagon', 'square'],
  magnetMode: ['none', 'glue-on', 'embedded'],
  magnetShape: ['disc', 'block'],
  pocketProfile: ['round', 'hex'],
  magnetPlacement: ['auto', 'manual'],
  productType: ['magnet', 'slider'],
  sliderLayout: [4, 6, 8],
};

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown, fallback: number, lo: number, hi: number) =>
  typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : fallback;
const readRgb = (v: unknown): RGB | null =>
  Array.isArray(v) && v.length === 3 && v.every((c) => typeof c === 'number' && Number.isFinite(c))
    ? (v.map((c) => clamp(Math.round(c), 0, 255)) as RGB)
    : null;

/**
 * Settings from outside (a project file, a host) as settings this version can use: what is
 * unknown, of the wrong kind or out of range falls back or is held to what its control offers.
 */
export function readSettings(
  raw: Record<string, unknown>,
  hasFont: (id: string) => boolean,
): { settings: MagnetSettings; lostFont: boolean } {
  const settings: MagnetSettings = { ...DEFAULT_SETTINGS };
  const set = settings as unknown as Record<string, unknown>;
  for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof MagnetSettings)[]) {
    const value = raw[key];
    if (typeof value !== typeof DEFAULT_SETTINGS[key] || typeof value === 'object') continue;
    if (typeof value === 'number' && !Number.isFinite(value)) continue;
    const choices = CHOICES[key] as readonly unknown[] | undefined;
    if (choices && !choices.includes(value)) continue;
    set[key] = value;
  }

  // A magnetic sheet is wider than any magnet, and shares its two sizes.
  const sheet = settings.magnetMode === 'none' ? { max: SHEET_MAX } : {};
  const ranges = { ...RANGE, magnetX: { ...RANGE.magnetX, ...sheet }, magnetY: { ...RANGE.magnetY, ...sheet } };
  for (const key of Object.keys(ranges) as (keyof typeof ranges)[]) {
    // A slider's size can stand past the end of the Size slider, when its magnets need it to.
    const max = key === 'fitSizeMm' ? Math.max(ranges[key].max, settings.productType === 'slider' ? 400 : 0) : ranges[key].max;
    settings[key] = clamp(settings[key], ranges[key].min, max);
  }
  settings.colorCount = Math.round(settings.colorCount);
  settings.magnetCount = Math.round(settings.magnetCount);
  settings.colorBleed = clamp(settings.colorBleed, 0, 1);
  settings.stepHeight = clamp(settings.stepHeight, 0.1, 2);
  settings.text = settings.text.slice(0, TEXT_MAX);
  settings.bodyRgb = readRgb(raw.bodyRgb) ?? DEFAULT_SETTINGS.bodyRgb;

  settings.palette = (Array.isArray(raw.palette) ? raw.palette : []).flatMap((entry): PaletteEntry[] => {
    if (!isObject(entry)) return [];
    const quantRgb = readRgb(entry.quantRgb);
    const filamentRgb = readRgb(entry.filamentRgb);
    if (!quantRgb || !filamentRgb) return [];
    return [{ quantRgb, filamentRgb, level: Math.round(num(entry.level, 0, 0, MAX_LEVEL)), userSet: entry.userSet === true }];
  });
  settings.componentColors = {};
  for (const [part, value] of Object.entries(isObject(raw.componentColors) ? raw.componentColors : {})) {
    const rgb = readRgb(value);
    if (rgb && /^inlay-\d+-\d+$/.test(part)) settings.componentColors[part] = rgb;
  }
  settings.magnets = (Array.isArray(raw.magnets) ? raw.magnets : []).slice(0, RANGE.magnetCount.max).map((m) => {
    const at = isObject(m) ? m : {};
    return {
      x: num(at.x, 0, -PLACE_MAX, PLACE_MAX),
      y: num(at.y, 0, -PLACE_MAX, PLACE_MAX),
      rotation: num(at.rotation, 0, 0, 355),
    };
  });
  const offset = isObject(raw.sliderArrayOffset) ? raw.sliderArrayOffset : {};
  settings.sliderArrayOffset = {
    x: num(offset.x, 0, -PLACE_MAX, PLACE_MAX),
    y: num(offset.y, 0, -PLACE_MAX, PLACE_MAX),
  };

  const lostFont = !hasFont(settings.textFont);
  if (lostFont) settings.textFont = DEFAULT_SETTINGS.textFont;
  return { settings: enforceFit(settings), lostFont };
}

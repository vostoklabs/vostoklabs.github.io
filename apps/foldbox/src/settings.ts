import { LOGO_TEXT_FONTS } from './logoFonts';
import {
  CUSTOM_SIZE_LIMITS,
  DEFAULT_PARAMS,
  MACHINES,
  SHEETS,
  STOCKS,
  type BoxParams,
  type MakeMode,
} from './types';
import { STYLES, hangModes } from './geometry/styles';
import { machineById } from './geometry/solve';

/** The layer heights a sheet can be printed at, mm. */
export const LAYER_HEIGHTS = [0.08, 0.1, 0.12, 0.15, 0.16, 0.2, 0.24, 0.28, 0.3];

/** The ranges of the settings only a cut box has. The print-only build has no slider for them, so
 *  `readSettings` holds a loaded file to them. Every other number is held by its slider. */
export const CUT_LIMITS = {
  caliperMm: { min: 0.1, max: 2, step: 0.01 },
  kerfMm: { min: 0, max: 0.4, step: 0.01 },
  perfCutMm: { min: 0.5, max: 20, step: 0.5 },
  perfGapMm: { min: 0.5, max: 20, step: 0.5 },
  glueTabMm: { min: 6, max: 22, step: 1 },
  filmMarginMm: { min: 3, max: 12, step: 0.5 },
} satisfies { [K in keyof BoxParams]?: { min: number; max: number; step: number } };

/** The longest words kept from a file: past this a logo is a paragraph no face holds. */
const WORDS_MAX = 200;

/** The settings that are one of a few values. */
const CHOICES: { [K in keyof BoxParams]?: readonly BoxParams[K][] } = {
  style: STYLES.map((s) => s.id),
  makeMode: ['cut', 'print'],
  dimBasis: ['inside', 'outside'],
  units: ['mm', 'in'],
  tuckLock: ['slit', 'friction', 'none'],
  hangTab: ['none', 'hole', 'single', 'double'],
  hangEnd: ['left', 'right', 'both'],
  hangHole: ['euro', 'round'],
  logo: ['none', 'text', 'svg'],
  logoRotation: [0, 90, 180, 270],
  stockId: STOCKS.map((s) => s.id),
  machineId: MACHINES.map((m) => m.id),
  sheetId: SHEETS.map((s) => s.id),
  foldMode: ['perf', 'score', 'draw', 'none'],
};

const clamp = (v: number, [lo, hi]: readonly [number, number]) => Math.min(hi, Math.max(lo, v));

/** What a box is laid out on when nothing says otherwise: a sheet of card, or a build plate. */
export function defaultSheet(make: MakeMode): string {
  return make === 'cut' ? DEFAULT_PARAMS.sheetId : SHEETS.find((s) => s.kind === 'plate')!.id;
}

export interface LoadedSettings {
  params: BoxParams;
  /** The logo's typeface is not one this version has. */
  lostFont: boolean;
}

/**
 * Settings from outside (a project file, a host's project) as settings this version can use.
 *
 * Everything missing, unknown or of the wrong kind falls back to the default, so a damaged file
 * opens as a box that can be built. Two settings that disagree are settled here too, for the
 * screen cannot show both: a build plate under a sheet of card, a fold the machine cannot make,
 * a hang tab the box has no place for.
 */
export function readSettings(raw: Record<string, unknown>): LoadedSettings {
  const params: BoxParams = { ...DEFAULT_PARAMS };
  const set = params as unknown as Record<string, unknown>;
  for (const key of Object.keys(DEFAULT_PARAMS) as (keyof BoxParams)[]) {
    const value = raw[key];
    if (typeof value !== typeof DEFAULT_PARAMS[key] || value === null) continue;
    if (typeof value === 'number' && !Number.isFinite(value)) continue;
    const choices = CHOICES[key] as readonly unknown[] | undefined;
    if (choices && !choices.includes(value)) continue;
    set[key] = value;
  }

  const modes: BoxParams['logoSvgModes'] = {};
  for (const [part, mode] of Object.entries(params.logoSvgModes)) {
    if (mode === 'fill' || mode === 'outline' || mode === 'off') modes[part] = mode;
  }
  params.logoSvgModes = modes;
  params.logoText = params.logoText.slice(0, WORDS_MAX);

  for (const [key, { min, max }] of Object.entries(CUT_LIMITS)) set[key] = clamp(set[key] as number, [min, max]);
  params.customSheetWMm = clamp(params.customSheetWMm, CUSTOM_SIZE_LIMITS.sheet);
  params.customSheetHMm = clamp(params.customSheetHMm, CUSTOM_SIZE_LIMITS.sheet);
  // A list and not a slider, so the nearest one on it.
  params.layerHeightMm = LAYER_HEIGHTS.reduce((best, h) =>
    Math.abs(h - params.layerHeightMm) < Math.abs(best - params.layerHeightMm) ? h : best);

  const kind = params.makeMode === 'cut' ? 'sheet' : 'plate';
  if (SHEETS.find((s) => s.id === params.sheetId)!.kind !== kind) params.sheetId = defaultSheet(params.makeMode);
  const machine = machineById(params.machineId);
  if (!machine.foldModes.includes(params.foldMode)) params.foldMode = machine.foldMode;
  if (!hangModes(params.style).includes(params.hangTab)) params.hangTab = 'none';

  const lostFont = !LOGO_TEXT_FONTS.includes(params.logoFont);
  if (lostFont) params.logoFont = DEFAULT_PARAMS.logoFont;
  return { params, lostFont };
}

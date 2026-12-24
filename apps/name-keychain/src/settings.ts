import { SYMBOL_SET, upgradeSymbols } from './symbols';

/**
 * Every setting of a keychain. Save writes exactly this object, a share link carries it and a
 * host stores it, so a name in here is a name in people's files: add to it, never rename.
 */
export interface KeychainSettings {
  name: string;
  secondLine: string;
  /** A face of @vostok/fonts, or one the customer imported, by id. */
  font: string;
  layout: 'horizontal' | 'vertical';
  style: 'raised' | 'engraved';
  plateShape: 'outline' | 'rectangle';
  /** Letter height, mm. */
  size: number;
  /** The second line's height, as a share of the first's. */
  line2Scale: number;
  line2Align: 'left' | 'center' | 'right';
  baseThickness: number;
  textThickness: number;
  outlineWidth: number;
  smoothing: number;
  ringStyle: 'loop' | 'corner';
  holeDia: number;
  ringThickness: number;
  /** How far the tab has been moved from its own place, mm. */
  ringPosX: number;
  ringPosY: number;
  ringAngle: number;
  /** The "halo" is the outline round the letters, the third colour. */
  haloWidth: number;
  haloThickness: number;
  plate: string;
  halo: string;
  text: string;
  /** Whether there are three colours. Follows `colorScheme`; kept because saved files carry it. */
  haloOn: boolean;
  colorScheme: 'single' | 'plate-text' | 'plate-halo-text';
  /** A multiple of the font's own gap between lines. */
  lineSpacing: number;
  /** Extra space between letters, as a share of their size. */
  letterSpacing: number;
  /** How far symbols sit above the middle of the letters, as a share of their size. */
  symbolShift: number;
  /** Added to every stroke's edge, mm; negative thins it. */
  boldness: number;
  chamferOn: boolean;
  chamfer: number;
  printMode: 'ams' | 'noams';
  layerHeight: number;
  /** Which symbols the text's characters stand for. A project without it is from before it (symbols.ts). */
  symbolSet: string;
}

export const DEFAULT_SETTINGS: KeychainSettings = {
  name: 'Name',
  secondLine: '',
  font: 'luckiest-guy',
  layout: 'horizontal',
  style: 'raised',
  plateShape: 'outline',
  size: 18,
  line2Scale: 1.0,
  line2Align: 'center',
  baseThickness: 2.0,
  textThickness: 1.6,
  outlineWidth: 2.5,
  smoothing: 2.0,
  ringStyle: 'loop',
  holeDia: 4.0,
  ringThickness: 2.2,
  ringPosX: 0,
  ringPosY: 0,
  ringAngle: 180,
  haloWidth: 1.2,
  haloThickness: 0.8,
  plate: '#1d2027',
  halo: '#5b9dff',
  text: '#f2f4f8',
  haloOn: true,
  colorScheme: 'plate-halo-text',
  lineSpacing: 1.0,
  letterSpacing: 0,
  symbolShift: 0,
  boldness: 0,
  chamferOn: true,
  chamfer: 0.4,
  printMode: 'ams',
  layerHeight: 0.2,
  symbolSet: SYMBOL_SET,
};

/** Where the tab points on its own, for each direction: out of the left side, or up from the top. */
export const TAB_ANGLE: Record<KeychainSettings['layout'], number> = { horizontal: 180, vertical: 90 };

/** The furthest the tab moves from its own place, mm: past the end of the longest name. */
export const TAB_MOVE_MAX = 200;

/** The longest line kept from a file or a link. The fields stop typing at `TYPED_MAX`, but a
 *  symbol goes in past that, so a saved name can be longer. */
const LINE_MAX = 60;
export const TYPED_MAX = 18;

/** The settings that are one of a few words. */
const CHOICES: { [K in keyof KeychainSettings]?: readonly KeychainSettings[K][] } = {
  layout: ['horizontal', 'vertical'],
  style: ['raised', 'engraved'],
  plateShape: ['outline', 'rectangle'],
  line2Align: ['left', 'center', 'right'],
  ringStyle: ['loop', 'corner'],
  colorScheme: ['single', 'plate-text', 'plate-halo-text'],
  printMode: ['ams', 'noams'],
};

const HEX = /^#[0-9a-f]{6}$/i;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export interface LoadedSettings {
  settings: KeychainSettings;
  /** Symbols the text had that no longer exist, taken out. */
  lostSymbols: number;
  /** The design's font is not here (someone imported it, and it is not in the file). */
  lostFont: boolean;
}

/**
 * Settings from outside (a project file, a share link, a host) as settings this version can use.
 *
 * Everything unknown or of the wrong kind falls back to the default; older symbols become
 * today's. The sliders own the ranges of what they set, and `showSettings()` in mount.ts holds
 * every loaded number to its slider; the few numbers without one are held here.
 */
export function readSettings(raw: Record<string, unknown>, hasFont: (id: string) => boolean): LoadedSettings {
  const { params, lost } = upgradeSymbols(raw);
  const settings = { ...DEFAULT_SETTINGS };
  const set = settings as unknown as Record<string, unknown>;
  for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof KeychainSettings)[]) {
    const value = params[key];
    if (typeof value !== typeof DEFAULT_SETTINGS[key]) continue;
    if (typeof value === 'number' && !Number.isFinite(value)) continue;
    const choices = CHOICES[key] as readonly unknown[] | undefined;
    if (choices && !choices.includes(value)) continue;
    set[key] = value;
  }
  for (const key of ['plate', 'halo', 'text'] as const) {
    if (!HEX.test(settings[key])) settings[key] = DEFAULT_SETTINGS[key];
  }
  settings.name = settings.name.slice(0, LINE_MAX) || DEFAULT_SETTINGS.name;
  settings.secondLine = settings.secondLine.slice(0, LINE_MAX);
  settings.ringPosX = clamp(settings.ringPosX, -TAB_MOVE_MAX, TAB_MOVE_MAX);
  settings.ringPosY = clamp(settings.ringPosY, -TAB_MOVE_MAX, TAB_MOVE_MAX);
  settings.layerHeight = clamp(settings.layerHeight, 0.04, 0.6);
  settings.haloOn = settings.colorScheme === 'plate-halo-text';
  settings.symbolSet = SYMBOL_SET;
  const lostFont = !hasFont(settings.font);
  if (lostFont) settings.font = DEFAULT_SETTINGS.font;
  return { settings, lostSymbols: lost, lostFont };
}

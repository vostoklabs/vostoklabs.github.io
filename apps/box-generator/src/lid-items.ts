import type { Shapes } from '@vostok/shapes';
import type { DecorFinish } from './geometry/types';

/** One colour of an imported SVG or a traced picture, in a unit box round the whole artwork. */
export interface SavedArtLayer {
  colour: string;
  shapes: Shapes;
  detected?: string;
}

export type LidItemKind = 'text' | 'symbol' | 'svg' | 'image';
export type PlaqueMode = 'none' | 'plain' | 'color';

/**
 * One thing on the lid. Every kind carries every field, so switching what an element is never
 * loses what was typed, and the controls can always be synced from it.
 */
export interface LidItem {
  id: string;
  kind: LidItemKind;

  // Text
  text: string;
  font: string;
  textSize: number;
  textBold: number;
  letterSpacing: number;

  // Icon
  symbolId: string;
  symbolLabel: string;

  // Imported SVG or traced picture
  fileName: string;
  layers: SavedArtLayer[];
  imageColours: number;
  imageRemoveBg: boolean;

  // Place on the lid
  scale: number;
  rotate: number;
  offsetX: number;
  offsetY: number;

  // Look
  /** Laid in its own colors, or carved into the lid: each element its own. */
  finish: DecorFinish;
  color: string;
  outline: boolean;
  outlineWidth: number;
  outlineColor: string;
  plaque: PlaqueMode;
  plaqueColor: string;
}

/** More than this and the lid is a jumble, and every element is another pass in the build. */
export const MAX_LID_ITEMS = 6;

export const OUTLINE_MIN = 0.8;
export const OUTLINE_MAX = 3;
export const TEXT_BOLD_MIN = -0.3;
export const TEXT_BOLD_MAX = 0.8;

const ITEM_DEFAULTS: Omit<LidItem, 'id' | 'kind'> = {
  text: 'VOSTOK',
  font: 'russo-one',
  textSize: 12,
  textBold: 0,
  letterSpacing: 0,
  symbolId: 'material:star',
  symbolLabel: 'Star',
  fileName: '',
  layers: [],
  imageColours: 3,
  imageRemoveBg: true,
  scale: 0.65,
  rotate: 0,
  offsetX: 0,
  offsetY: 0,
  finish: 'inlay',
  color: '#f7f7f5',
  outline: false,
  outlineWidth: 1.2,
  outlineColor: '#161616',
  plaque: 'none',
  plaqueColor: '#f7f7f5',
};

let seq = 0;
const nextId = () => `el-${Date.now().toString(36)}-${(seq++).toString(36)}`;

export function makeLidItem(kind: LidItemKind, patch: Partial<Omit<LidItem, 'id' | 'kind'>> = {}): LidItem {
  return { ...ITEM_DEFAULTS, layers: [], ...patch, id: nextId(), kind };
}

/** An element's settings, the ones its tab holds, back to how a new element starts: its size,
 *  spacing, turn, place on the lid, outline and backing. What it says or shows (its words, font,
 *  icon or picture) and its colors stay. */
export function resetLidItemSettings(item: LidItem): void {
  const { textSize, textBold, letterSpacing, scale, rotate, offsetX, offsetY, outline, outlineWidth, plaque } = ITEM_DEFAULTS;
  Object.assign(item, { textSize, textBold, letterSpacing, scale, rotate, offsetX, offsetY, outline, outlineWidth, plaque });
}

/** A copy that shares nothing with the original but its (never mutated) shape arrays. */
export function cloneLidItem(item: LidItem): LidItem {
  return { ...item, layers: item.layers.map((l) => ({ ...l })) };
}

/** Short name of an element, for its tile and its color rows. */
export function lidItemLabel(item: LidItem): string {
  if (item.kind === 'text') {
    const first = item.text.split(/\r?\n/).map((l) => l.trim()).find(Boolean) ?? '';
    return first ? (first.length > 14 ? `${first.slice(0, 13)}…` : first) : 'Text';
  }
  if (item.kind === 'symbol') return item.symbolLabel || 'Icon';
  const name = item.fileName.replace(/\.[a-z0-9]+$/i, '');
  if (name) return name.length > 14 ? `${name.slice(0, 13)}…` : name;
  return item.kind === 'svg' ? 'SVG' : 'Image';
}

const TITLE_WORD: Record<LidItemKind, string> = { text: 'Lid text', symbol: 'Lid icon', svg: 'Lid SVG', image: 'Lid image' };

/** The heading over a picked element's settings: what it is and which one, "Lid text · VOSTOK",
 *  "Lid SVG · star.svg". Two of a kind with the same name are told apart by their number. */
export function lidItemTitle(item: LidItem, all: readonly LidItem[]): string {
  const nameOf = (i: LidItem) => {
    if ((i.kind === 'svg' || i.kind === 'image') && i.fileName) {
      return i.fileName.length > 18 ? `${i.fileName.slice(0, 17)}…` : i.fileName;
    }
    return lidItemLabel(i);
  };
  const name = nameOf(item);
  const twins = all.filter((i) => i.kind === item.kind && nameOf(i) === name);
  const which = twins.length > 1 ? ` ${twins.indexOf(item) + 1}` : '';
  return `${TITLE_WORD[item.kind]} · ${name}${which}`;
}

const num = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);
const str = (v: unknown, fallback: string) => (typeof v === 'string' ? v : fallback);
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function coerceLayers(raw: unknown): SavedArtLayer[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((l): l is SavedArtLayer => !!l && typeof l === 'object' && typeof (l as SavedArtLayer).colour === 'string' && Array.isArray((l as SavedArtLayer).shapes))
    .map((l) => ({ colour: l.colour, shapes: l.shapes, ...(typeof l.detected === 'string' ? { detected: l.detected } : {}) }));
}

const KINDS = new Set<string>(['text', 'symbol', 'svg', 'image']);

function coerceItem(raw: unknown, finish: DecorFinish = ITEM_DEFAULTS.finish): LidItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.kind !== 'string' || !KINDS.has(r.kind)) return null;
  const d = ITEM_DEFAULTS;
  return {
    id: nextId(),
    kind: r.kind as LidItemKind,
    text: str(r.text, d.text),
    font: str(r.font, d.font),
    textSize: clamp(num(r.textSize, d.textSize), 4, 40),
    textBold: clamp(num(r.textBold, d.textBold), TEXT_BOLD_MIN, TEXT_BOLD_MAX),
    letterSpacing: clamp(num(r.letterSpacing, d.letterSpacing), -10, 40),
    symbolId: str(r.symbolId, d.symbolId),
    symbolLabel: str(r.symbolLabel, d.symbolLabel),
    fileName: str(r.fileName, ''),
    layers: coerceLayers(r.layers),
    imageColours: clamp(Math.round(num(r.imageColours, d.imageColours)), 2, 4),
    imageRemoveBg: bool(r.imageRemoveBg, true),
    scale: clamp(num(r.scale, d.scale), 0.15, 3),
    rotate: clamp(num(r.rotate, 0), -180, 180),
    offsetX: clamp(num(r.offsetX, 0), -60, 60),
    offsetY: clamp(num(r.offsetY, 0), -60, 60),
    finish: r.finish === 'carved' || r.finish === 'inlay' ? r.finish : finish,
    color: str(r.color, d.color),
    outline: bool(r.outline, false),
    outlineWidth: clamp(num(r.outlineWidth, d.outlineWidth), OUTLINE_MIN, OUTLINE_MAX),
    outlineColor: str(r.outlineColor, d.outlineColor),
    plaque: r.plaque === 'plain' || r.plaque === 'color' ? r.plaque : 'none',
    plaqueColor: str(r.plaqueColor, d.plaqueColor),
  };
}

/**
 * The things on the lid of a saved design. A design saved when the lid took one artwork has no
 * list: its `art*` fields become the one element they described, so it opens looking as it did.
 * A design saved when the lid had one finish for everything gives that finish to each element.
 */
export function coerceLidItems(raw: Record<string, unknown>): LidItem[] {
  const finish: DecorFinish = raw.artFinish === 'carved' ? 'carved' : 'inlay';
  if (Array.isArray(raw.lidItems)) {
    return raw.lidItems.map((r) => coerceItem(r, finish)).filter((i): i is LidItem => i !== null).slice(0, MAX_LID_ITEMS);
  }
  const source = raw.artSource;
  if (source !== 'text' && source !== 'symbol' && source !== 'svg' && source !== 'image') return [];
  const layers = coerceLayers(raw.artLayers);
  if ((source === 'svg' || source === 'image') && !layers.length) return [];
  if (source === 'text' && !str(raw.artText, ITEM_DEFAULTS.text).trim()) return [];
  const item = coerceItem({
    kind: source,
    text: raw.artText,
    font: raw.artFont,
    textSize: raw.artTextSize,
    letterSpacing: raw.artLetterSpacing,
    symbolId: raw.artSymbolId,
    symbolLabel: raw.artSymbolLabel,
    fileName: raw.artFileName,
    layers,
    imageColours: raw.imageColours,
    imageRemoveBg: raw.imageRemoveBg,
    scale: raw.artScale,
    rotate: raw.artRotate,
    offsetX: raw.artOffsetX,
    offsetY: raw.artOffsetY,
    color: raw.artColor,
  }, finish);
  return item ? [item] : [];
}

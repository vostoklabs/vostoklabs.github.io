// The state each stamped tile picture is drawn from, and its digest. The renderers
// (scripts/pictures, scripts/templates) draw every stamped tile from exactly this state and record
// its digest beside the picture (`src/pictures/stamps.json`, `src/templates/stamps.json`), with a
// digest of the geometry code it was drawn by. `tests/pictures.test.mts` works both out afresh and
// fails when either has moved on and the picture has not: a template or a kind's opening changed,
// or a shape, a hanger or a pattern did. The fix is always the same: render them again.
import { RELIEF_DEFAULTS, type BodyStyle, type ReliefPattern } from '@vostok/turned';
import { DEFAULT_SETTINGS, HANGER_TYPE_TILES, KIND_TILES, PATTERN_TILES, STYLE_TILES, type OrnamentKind, type OrnamentSettings } from './state';
import { TEMPLATES, applyTemplate } from './templates';
import { kindOpening } from './openings';

/** The picture groups whose tiles are stamped. */
export const STAMPED_GROUPS = ['kind', 'style', 'pattern', 'hanger-type'] as const;
export type StampedGroup = (typeof STAMPED_GROUPS)[number];

/** A stamp file: each tile's state digest and the geometry code's digest it was drawn by. */
export type Stamps = Record<string, { state: string; engine: string }>;

/** What a style or pattern tile shows: a body alone, in a pattern and the first screen's colour. */
export interface BodyTile {
  style: BodyStyle;
  pattern: ReliefPattern;
  depth: number;
  count: number;
  twist: number;
  size: number;
  colour: string;
}

/** The style tile's body: smooth, so the tile shows the shape and nothing else, at the first
 *  screen's size and colour. */
export function styleTile(style: BodyStyle): BodyTile {
  const d = DEFAULT_SETTINGS;
  return { style, pattern: 'smooth', ...RELIEF_DEFAULTS.smooth, size: d.size, colour: d.bodyColor };
}

/** The pattern tile's body: a first-screen Classic in the pattern at its own numbers. */
export function patternTile(pattern: ReliefPattern): BodyTile {
  const d = DEFAULT_SETTINGS;
  return { style: 'classic', pattern, ...RELIEF_DEFAULTS[pattern], size: d.size, colour: d.bodyColor };
}

/** The hanger type's tile: the first screen's bauble wearing it, with no words. */
export function hangerTypeTile(type: OrnamentSettings['hangerType']): OrnamentSettings {
  return { ...JSON.parse(JSON.stringify(DEFAULT_SETTINGS)), line1: '', hangerType: type };
}

/** The template's tile: the template picked on the first screen, as the screen picks it. */
export function templateTile(id: string): OrnamentSettings {
  const t = TEMPLATES.find((x) => x.id === id);
  if (!t) throw new Error(`no template ${id}`);
  return applyTemplate(JSON.parse(JSON.stringify(DEFAULT_SETTINGS)), t);
}

/** The state a stamped tile is drawn from, by its group and id. */
export function tileState(group: StampedGroup, id: string): unknown {
  switch (group) {
    case 'kind':
      return kindOpening(id as OrnamentKind);
    case 'style':
      return styleTile(id as BodyStyle);
    case 'pattern':
      return patternTile(id as ReliefPattern);
    case 'hanger-type':
      return hangerTypeTile(id as OrnamentSettings['hangerType']);
  }
}

/** Every stamped tile the rail shows, as "group/id". */
export function stampedTiles(): string[] {
  const ids: Record<StampedGroup, { value: string }[]> = { kind: KIND_TILES, style: STYLE_TILES, pattern: PATTERN_TILES, 'hanger-type': HANGER_TYPE_TILES };
  return STAMPED_GROUPS.flatMap((g) => ids[g].map((t) => `${g}/${t.value}`));
}

/** A value's JSON with its keys sorted, so the same state always reads the same. */
function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v as object).sort().map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`).join(',')}}`;
  return JSON.stringify(v) ?? 'null';
}

/** A short digest of a string: two 32-bit FNV-1a passes, as 16 hex digits. Not cryptographic; it
 *  only has to change when the text does. */
export function digestText(text: string): string {
  let a = 0x811c9dc5;
  let b = 0x01000193 ^ 0x5bd1e995;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c ^ (i & 0xff), 0x01000193) >>> 0;
  }
  return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0');
}

/** The digest of a state, its keys in any order. */
export const stateDigest = (v: unknown): string => digestText(stable(v));

// 1. STATE — every setting the Bin has, in one plain object. Save / Load serialise exactly this
//    (the layout in its compact file form).
import { decode, encode, makeGrid, type Layout } from '@vostok/layout';
import { THICKNESS, type Clip, type Fit } from '@vostok/pegboard';
import type { Measure } from './geometry/build';
import { coerceFields, coerceHangAt, type AccessoryId } from './accessories/common';
import type { HookShape } from './geometry/hook';

/** How far the body leans forward, degrees: one of four pictures. */
export const LEANS = ['0', '15', '30', '40'] as const;
export type Lean = (typeof LEANS)[number];
export type Hang = 'clips' | 'hooks';
export type { Measure };
export type Walls = 'thin' | 'standard' | 'strong' | 'custom';

export interface BinSettings {
  // Shape
  lean: Lean;
  front: 'full' | 'low';
  radius: number;
  chamfer: number;
  // Size
  /** Whether Width, Depth and Height below are the outside of the bin or the room inside it. */
  measure: Measure;
  width: number;
  depth: number;
  height: number;
  /** Thin, Standard, Strong, or Custom for `wallCustom`. */
  walls: Walls;
  /** The dividers' thickness while Walls is Custom, mm. */
  wallCustom: number;
  // Sections
  layout: Layout;
  // Colours
  bodyColor: string;
  // Hooks
  hang: Hang;
  /** How many hooks or clips, across and in rows; null for Auto, the engine's own choice. */
  hangCount: HangCount | null;
  /** The spots picked on the back, before the slide; null for the engine's own. */
  hangAt: Clip[] | null;
  /** How far every hook slides across and up the back, mm. */
  moveAcross: number;
  moveUp: number;
  fit: Fit;
  /** The board's thickness, mm: the hooks' and clips' stems span it. */
  boardThickness: number;
  /** Print with supports: the file turns them on where a part needs them. */
  supports: boolean;
}

/** A chosen number of hooks or clips: columns across the back, and rows up it. */
export interface HangCount {
  across: number;
  rows: number;
}

export const DEFAULT_LAYOUT: Layout = makeGrid(1, 1);

export const DEFAULT_SETTINGS: BinSettings = {
  lean: '0',
  front: 'full',
  radius: 4,
  chamfer: 0.6,
  measure: 'outside',
  width: 80,
  depth: 60,
  height: 60,
  walls: 'standard',
  wallCustom: 1.32,
  layout: DEFAULT_LAYOUT,
  bodyColor: '#0a5cd5',
  hang: 'hooks',
  hangCount: null,
  hangAt: null,
  moveAcross: 0,
  moveUp: 0,
  fit: 'standard',
  boardThickness: THICKNESS,
  supports: true,
};
/** The Board thickness slider's range, mm: 3 mm acrylic and the like up to a thick board. */
export const BOARD_THICKNESS = { min: 2, max: 6 } as const;

/** The Walls tabs: each the dividers' thickness in mm, two, three and four nozzle lines. */
export const WALL_PRESETS = { thin: 0.87, standard: 1.32, strong: 1.77 } as const;
/** The Custom wall's range, mm: from one nozzle line, the least that prints at all. */
export const WALL_RANGE = { min: 0.42, max: 3 } as const;
/** Under this a wall is a single nozzle line: it prints, and it can snap. */
export const WALL_SINGLE_LINE = 0.84;

/** The Hook's own settings: its colour and fit are the customer's, shared with the Bin. */
export interface HookSettings {
  shape: HookShape;
  /** How far it reaches out from the board, mm. */
  reach: number;
  hang: Hang;
  hangCount: HangCount | null;
  /** Never picked: the Hook's plate is made for its count. Kept so it is a Hanging like the rest. */
  hangAt: Clip[] | null;
  moveAcross: number;
  moveUp: number;
}
export const HOOK_SHAPES: { value: HookShape; label: string }[] = [
  { value: 'peg', label: 'Peg' },
  { value: 'short-j', label: 'Short J' },
  { value: 'long-j', label: 'Long J' },
  { value: 'double', label: 'Double' },
  { value: 'angled', label: 'Angled' },
];
export const DEFAULT_HOOK: HookSettings = { shape: 'short-j', reach: 40, hang: 'hooks', hangCount: null, hangAt: null, moveAcross: 0, moveUp: 0 };
export const HOOK_REACH = { min: 20, max: 150 } as const;
export interface ReadyHook {
  id: string;
  name: string;
  settings: Pick<HookSettings, 'shape' | 'reach'>;
}
export const READY_HOOKS: ReadyHook[] = [
  { id: 'scissors-hook', name: 'Scissors hook', settings: { shape: 'short-j', reach: 28 } },
  { id: 'cable-hook', name: 'Cable hook', settings: { shape: 'long-j', reach: 58 } },
  { id: 'small-peg', name: 'Small peg', settings: { shape: 'peg', reach: 25 } },
  { id: 'tool-hook', name: 'Tool hook', settings: { shape: 'double', reach: 60 } },
];

/** A hook's settings from a project file: anything wrong falls back to the default. The reach's
 *  range is its slider's to clamp. */
export const coerceHook = (raw: unknown): HookSettings => coerceFields(raw, DEFAULT_HOOK, { shape: HOOK_SHAPES.map((x) => x.value) });

/** What can be being made. Each remembers its own settings for the visit. */
export const ACCESSORY_IDS: readonly AccessoryId[] = ['bin', 'shelf', 'hook', 'round', 'headphones', 'cables', 'tools', 'drivers', 'tape', 'model'];
/** Which accessory a project file is of: a file from before there was a choice is a Bin. */
export const accessoryOf = (raw: unknown): AccessoryId => {
  const id = (raw as { accessory?: unknown } | null)?.accessory;
  return ACCESSORY_IDS.includes(id as AccessoryId) ? (id as AccessoryId) : 'bin';
};

/** The dividers' thickness these settings ask for, mm. */
export const dividerOf = (s: Pick<BinSettings, 'walls' | 'wallCustom'>): number => (s.walls === 'custom' ? s.wallCustom : WALL_PRESETS[s.walls]);

/** A ready-made bin: what it sets. Colour, walls and how it hangs stay the customer's. */
export interface ReadyBin {
  id: string;
  name: string;
  settings: Pick<BinSettings, 'width' | 'depth' | 'height' | 'lean' | 'front' | 'layout'>;
}
export const READY_BINS: ReadyBin[] = [
  { id: 'pen-cup', name: 'Pen cup', settings: { width: 60, depth: 60, height: 100, lean: '0', front: 'full', layout: makeGrid(1, 1) } },
  { id: 'parts-tray', name: 'Parts tray', settings: { width: 160, depth: 80, height: 30, lean: '0', front: 'full', layout: makeGrid(3, 2) } },
  { id: 'desk-tidy', name: 'Desk tidy', settings: { width: 140, depth: 80, height: 70, lean: '0', front: 'full', layout: decode({ v: 1, next: 4, root: ['y', [1, 1], [1, ['x', [1, 2], [1, 3]]]] }) } },
  { id: 'deep-bin', name: 'Deep bin', settings: { width: 80, depth: 120, height: 90, lean: '0', front: 'full', layout: makeGrid(1, 3) } },
  { id: 'small-parts', name: 'Small parts', settings: { width: 160, depth: 60, height: 50, lean: '30', front: 'full', layout: makeGrid(3, 1) } },
  { id: 'slim-pocket', name: 'Slim pocket', settings: { width: 100, depth: 30, height: 80, lean: '0', front: 'full', layout: makeGrid(1, 1) } },
  { id: 'tape-measure', name: 'Tape measure', settings: { width: 90, depth: 50, height: 45, lean: '0', front: 'full', layout: makeGrid(1, 1) } },
];

const HEX = /^#[0-9a-f]{6}$/i;

/** The settings as a project file holds them: the layout in its compact form. */
export const toFile = (s: BinSettings) => ({ ...s, layout: encode(s.layout) });
/** Merge a loaded project over the defaults, dropping anything unrecognised or of the wrong type.
 *  Ranges are the controls' job: `showSettings()` in main.ts clamps every loaded value to its
 *  control, and the layout to the box. A setting with no control is checked here instead. */
export function coerceSettings(raw: unknown): BinSettings {
  const out: BinSettings = { ...DEFAULT_SETTINGS };
  if (!raw || typeof raw !== 'object') return out;
  const set = out as unknown as Record<string, unknown>;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!(k in out) || k === 'layout' || k === 'hangAt') continue;
    const current = set[k];
    if (typeof current === 'number' && typeof v === 'number' && isFinite(v)) set[k] = v;
    else if (typeof current === 'string' && typeof v === 'string') set[k] = v;
    else if (typeof current === 'boolean' && typeof v === 'boolean') set[k] = v;
  }
  out.layout = decode((raw as { layout?: unknown }).layout);
  if (!HEX.test(out.bodyColor)) out.bodyColor = DEFAULT_SETTINGS.bodyColor;
  if (out.walls !== 'custom' && !(out.walls in WALL_PRESETS)) out.walls = DEFAULT_SETTINGS.walls;
  if (out.measure !== 'outside' && out.measure !== 'inside') out.measure = DEFAULT_SETTINGS.measure;
  // A count is two whole numbers of at least 1, or Auto. Its range is the Hooks control's to
  // clamp (it depends on the box's size).
  const hc = (raw as { hangCount?: { across?: unknown; rows?: unknown } }).hangCount;
  const whole = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 1;
  out.hangCount = hc && typeof hc === 'object' && whole(hc.across) && whole(hc.rows) ? { across: Math.round(hc.across), rows: Math.round(hc.rows) } : null;
  out.hangAt = coerceHangAt((raw as { hangAt?: unknown }).hangAt);
  return out;
}

// What every accessory is made of: the contract a module in this folder fills in, the small things
// they all need, and short ways to make a kit control that writes one setting.
import { segmentedControl, sliderRow, stepperRow, toast, type Diagnostic, type ValueRow } from '@vostok/ui-kit';
import type { Clip, Fit, HangCount } from '@vostok/pegboard';
import type { Hang, Placing } from '@vostok/pegboard/solids';
import type { BuildResult, RGB } from '../geometry/build';
import type { AnySpec } from '../geometry/index';

export type AccessoryId = 'bin' | 'shelf' | 'hook' | 'round' | 'headphones' | 'cables' | 'tools' | 'drivers' | 'tape' | 'model';
export type Group = 'Basics' | 'Workshop';
/** The rail's stops an accessory fills in. Colours and Hooks are the same for all of them. */
export type Stop = 'model' | 'shape' | 'size' | 'sections';
export type StageView = '3d' | 'inside' | 'plate';
export type Axis3 = 'x' | 'y' | 'z';

/** The builds bury no voids of their own any more: the covert mark goes on the file at export
 *  (`withMark` in main.ts), keyed to `FILE_MARK_SEED`. Every accessory's spec passes this. */
export const MARK_SEED = '';
/** The covert mark's seed: the same marks for every copy of this app. */
export const FILE_MARK_SEED = 'vostok-labs/pegboard-studio/2026';
/** Kept clear round a part on the plate, mm. */
export const PLATE_MARGIN = 12;
/** About how far the clips or hooks reach behind the back, mm: keeps a slider from offering what
 *  cannot fit. The over-plate check uses the built part's own footprint. */
export const REACH_BEHIND = 12;

export const rgb = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as RGB;
export const mm = (v: number) => String(Math.round(v));
export const sizeWords = (v: number) => `${+v.toFixed(1)} mm`;
export const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
/** A slider's `onLimit`: a number typed past its range is held at the end of it, and a line says
 *  so in the setting's own name ("Width goes up to 244 mm."). */
export const saysLimit = (label: string, show: (v: number) => string = (v) => `${+v.toFixed(2)} mm`) =>
  (limit: number, typed: number) => toast(`${label} ${typed > limit ? 'goes up to' : 'starts at'} ${show(limit)}.`);

/** What the customer takes from accessory to accessory. */
export interface Shared {
  bodyColor: string;
  fit: Fit;
  /** The board's thickness, mm. */
  boardThickness: number;
  /** Print with supports: the file turns them on where the part needs them. */
  supports: boolean;
}
/** What every accessory's settings have, for the Hooks stop. */
export interface Hanging {
  hang: Hang;
  /** How many across and in rows; null for Auto, the engine's own choice. Only the Hook's: its plate
   *  is made for its count. */
  hangCount: HangCount | null;
  /** The spots the customer picked on the back, module frame, before the slide; null for the
   *  engine's own. */
  hangAt: Clip[] | null;
  /** How far every hook slides across and up the back, mm. */
  moveAcross: number;
  moveUp: number;
}
/** How every accessory hangs until the customer changes it, but for clips or hooks. */
export const HANGING = { hangCount: null, hangAt: null, moveAcross: 0, moveUp: 0 } as const;

/** Where the customer put the hooks, for the builder: absent while it is all the engine's. */
export function placingOf(s: Hanging): Placing | undefined {
  const shift: [number, number] = [finite(s.moveAcross) ? s.moveAcross : 0, finite(s.moveUp) ? s.moveUp : 0];
  if (!s.hangAt && !shift[0] && !shift[1]) return undefined;
  return { at: s.hangAt, shift };
}
/** How it hangs, as every builder's spec says it. */
export function hangingSpec(s: Hanging): { hang: Hang; hangCount?: HangCount; place?: Placing } {
  const place = placingOf(s);
  return { hang: s.hang, ...(s.hangCount ? { hangCount: s.hangCount } : {}), ...(place ? { place } : {}) };
}
/** What the printer can make, mm, with the plate's margin taken off. */
export interface Room {
  w: number;
  d: number;
  h: number;
  name: string;
}
export interface HangOptions {
  auto: HangCount;
  min: HangCount;
  max: HangCount;
}
export interface Ready<S> {
  id: string;
  name: string;
  settings: Partial<S>;
}
/** The build on the stage, with the settings it was made from. */
export interface Built<S = any> {
  accessory: AccessoryId;
  s: S;
  shared: Shared;
  result: BuildResult;
  diagnostics: Diagnostic[];
}
/** The size lines drawn over the 3D and Plate views. */
export interface ArrowSet {
  min: [number, number, number];
  max: [number, number, number];
  labels: Partial<Record<Axis3, string>>;
  matrix?: number[];
}
/** Which setting each size line changes when pressed. */
export type Sizes<S> = Partial<Record<Axis3, { key: keyof S & string; name: string }>>;
/** One value row per setting, in the order a settings sync must walk them. */
export type Controls = Record<string, ValueRow<any>>;

/** What the app gives an accessory's controls. */
export interface Host<S> {
  /** The settings now. Always read through this: a reset, a load or an undo replaces the object. */
  state(): S;
  /** A value moved: rebuild, one undo step once changes stop (so a slider drag is one). */
  changed(refit?: boolean): void;
  /** That was a whole step: make it one undo step now. */
  commit(): void;
  /** Show every setting again through the one state path (limits, hidden rows, clamps). */
  resync(): void;
  /** What the back can carry changed: the Hooks counts follow. */
  syncHang(): void;
  /** Only for the Bin's Inside view. */
  view(): StageView;
  showView(v: StageView): void;
  openStop(id: string): void;
  /** Whether this accessory is the one on the stage, and put it there. */
  onStage(): boolean;
  takeStage(): void;
  sizesOn(): boolean;
  hintChanged(): void;
  typeSize(axis: Axis3, host: HTMLElement, at: readonly [number, number]): void;
  /** The next press on the part on the stage: where it landed, in the part's frame as it hangs, or
   *  null for a press beside it or a cancel. The stage says `prompt` until then. */
  pickOnPart(prompt: string, done: (at: [number, number, number] | null) => void): void;
  cancelPick(): void;
  /** Ask the geometry worker something of its own: read a model file, which way a face faces. */
  ask(request: unknown): Promise<unknown>;
  /** Say something on the status line until the next build: a file that could not be read. */
  say(message: string): void;
}

/** The Inside view, for the accessory that has one. */
export interface InsideView {
  root: HTMLElement;
  picked(): number | null;
  clearPick(): void;
  pickDefault(): void;
  paint(): void;
  /** Repaint what follows the view on the rail. */
  repaint(): void;
  hintSeen(): boolean;
}

export interface Accessory<S extends Hanging = any> {
  id: AccessoryId;
  /** On its picture. */
  name: string;
  /** In a sentence: "Reset this bin", "The bin is 240 mm tall". */
  word: string;
  /** Where its picture is in the Accessory stop. Absent: it has a stop of its own (My model). */
  group?: Group;
  file: string;
  /** Still being built: left off the screen. */
  draft?: boolean;
  defaults: S;
  coerce(raw: unknown): S;
  /** The settings as a project file holds them, when that is not the settings as they are. */
  toFile?(s: S): unknown;
  spec(s: S, shared: Shared, board?: boolean): AnySpec;
  /** Made once. Keys in the order a settings sync walks them. */
  controls(host: Host<S>): Controls;
  /** Which of the controls fill which rail stop, in order: every setting is on the rail, what the
   *  part holds first. The right panel is the ready-mades and Download. */
  rail: Partial<Record<Stop, string[]>>;
  ready: Ready<S>[];
  /** Pressing its picture makes what the picture shows: what to set when a ready-made had made it
   *  something else. Absent or null: its settings stay as they were left. */
  asPictured?(s: S): Partial<S> | null;
  readyHeading: string;
  /** What the Hooks steppers offer. */
  hangOptions(s: S): HangOptions;
  /** Whether the customer picks the hooks on the back and slides them. Default true; false for a
   *  part whose back is made for its count (the Hook), which keeps the steppers. */
  pickable?(s: S): boolean;
  /** Whether it hangs on hooks whatever the customer chose for the rest (a flat shelf): the clips or
   *  hooks choice is hidden while it does. Default false. */
  hooksOnly?(s: S): boolean;
  /** Set the limits that follow the printer, or other settings, before any sync. */
  bounds?(controls: Controls, s: S, room: Room): void;
  /** Hide the rows that do not apply just now. */
  refine?(controls: Controls, s: S): void;
  /** Problems of its own: the plate and how many hooks are the app's. */
  diagnose?(s: S, shared: Shared, result: BuildResult, room: Room): Diagnostic[];
  /** The start of the status line: "80 × 60 × 60 mm", "Reach 40 mm". */
  headline(b: Built<S>): string;
  arrows(b: Built<S>, scene: '3d' | 'plate'): ArrowSet | null;
  /** Which setting a size line changes when pressed. */
  sizes: Sizes<S> | ((s: S) => Sizes<S>);
  /** Where the camera looks from, model towards camera, when the default is wrong for it. */
  look?: [number, number, number];
  /** Settings Reset leaves as they are: the model brought in. */
  resetKeeps?: (keyof S & string)[];
  /** The file the part was made from, when the shape is someone else's: the 3MF says whose. */
  sourceModel?(s: S): string | undefined;
  inside?(host: Host<S>): InsideView;
}

/** An outline of an accessory, typed to its own settings. */
export const defineAccessory = <S extends Hanging>(a: Accessory<S>): Accessory<S> => a;

/** The usual count: a chosen count, or Auto, held to whole numbers (the steppers hold the range). */
export function coerceHangCount(raw: unknown): HangCount | null {
  const c = raw as { across?: unknown; rows?: unknown } | null | undefined;
  const whole = (v: unknown): v is number => finite(v) && v >= 1;
  return c && typeof c === 'object' && whole(c.across) && whole(c.rows) ? { across: Math.round(c.across), rows: Math.round(c.rows) } : null;
}
export const coerceHang = (raw: unknown, fallback: Hang): Hang => (raw === 'clips' || raw === 'hooks' ? raw : fallback);
/** The most spots a file may pick: more than any back the printer can make has. */
const MOST_SPOTS = 400;
/** Picked spots: a list of points, or the engine's own (null). Which are on the lattice and on the
 *  back is the builder's to decide. */
export function coerceHangAt(raw: unknown): Clip[] | null {
  if (!Array.isArray(raw)) return null;
  const out = raw.filter((c): c is Clip => !!c && typeof c === 'object' && finite((c as Clip).u) && finite((c as Clip).v)).slice(0, MOST_SPOTS);
  return out.map((c) => ({ u: c.u, v: c.v }));
}

/** Settings from a project file: only the keys it knows, of the right type. Ranges are the controls'
 *  to clamp. */
export function coerceFields<S extends Hanging>(raw: unknown, defaults: S, choices: Partial<Record<keyof S, readonly unknown[]>> = {}): S {
  const out = { ...defaults } as Record<string, unknown>;
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  for (const key of Object.keys(defaults)) {
    if (key === 'hang' || key === 'hangCount' || key === 'hangAt') continue;
    const v = r[key], d = (defaults as Record<string, unknown>)[key];
    const allowed = choices[key as keyof S];
    if (allowed) {
      if (allowed.includes(v)) out[key] = v;
    } else if (typeof d === 'number' ? finite(v) : typeof v === typeof d) out[key] = v;
  }
  out.hang = coerceHang(r.hang, defaults.hang);
  out.hangCount = coerceHangCount(r.hangCount);
  out.hangAt = coerceHangAt(r.hangAt);
  return out as S;
}

/** Short ways to make a kit control that writes one setting. Every change also re-reads what the back
 *  can carry, and `whole` makes the change one undo step at once. */
export function controlsFor<S extends Hanging>(host: Host<S>) {
  const set = (key: keyof S, v: unknown) => {
    (host.state() as Record<string, unknown>)[key as string] = v;
    host.syncHang();
    host.changed();
  };
  const num = (key: keyof S) => host.state()[key] as number;
  return {
    slider: (key: keyof S & string, o: { label: string; min: number; max: number; step: number; unit?: string; help?: string; format?: (v: number) => string }) =>
      sliderRow({ ...o, value: num(key), onInput: (v) => set(key, v), onLimit: saysLimit(o.label, o.format) }),
    stepper: (key: keyof S & string, o: { label: string; min: number; max: number; step?: number; help?: string }) =>
      stepperRow({ step: 1, ...o, value: num(key), onInput: (v) => set(key, v) }),
    tiles: <T extends string>(key: keyof S & string, o: { label?: string; ariaLabel?: string; help?: string; columns?: number; options: { value: T; label: string; image: string }[]; after?: () => void }) =>
      segmentedControl<T>({
        variant: 'tiles', columns: o.columns ?? 2, ...(o.label ? { label: o.label } : {}), ...(o.ariaLabel ? { ariaLabel: o.ariaLabel } : {}), ...(o.help ? { help: o.help } : {}),
        options: o.options, value: host.state()[key] as unknown as T,
        onChange: (v) => { set(key, v); o.after?.(); },
      }),
    tabs: <T extends string>(key: keyof S & string, o: { label: string; help?: string; options: { value: T; label: string }[]; after?: () => void }) =>
      segmentedControl<T>({
        label: o.label, fit: 'content', ...(o.help ? { help: o.help } : {}),
        options: o.options, value: host.state()[key] as unknown as T,
        onChange: (v) => { set(key, v); o.after?.(); },
      }),
  };
}

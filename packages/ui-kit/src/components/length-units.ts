import { segmentedControl, type SegmentedOptions, type SegmentedRow } from './controls';

/*
  Millimetres or inches, one choice for a whole app: every length it shows (rulers, dimensions,
  the status line, a slider's value box), every length typed into it, and the mm | in switch that
  sets it. Remembered per browser, under the app's own key.

  Laser Studio still has its own units module, written before this block; it moves onto this one
  when Studio adopts the block. An app that wants the same choice imports this rather than copying
  that. Millimetres read the way the house writes numbers, with no trailing zero the step does not
  need ("120 mm", not "120.0 mm"); one fixed decimal, the way Studio's module writes them, is an
  option. Both round the same way, so the option only ever drops a zero, never moves a number.

  Make one per app, in one module, and import it wherever a length is shown: the choice lives in
  the object, so two of them would be two choices.
*/

export type LengthUnit = 'mm' | 'in';

export interface LengthUnitsOptions {
  /** Where the choice is remembered in this browser: one key per app ('laser-studio-unit').
   *  Without one it is not remembered: for an app whose projects carry the unit. */
  storageKey?: string;
  /** Millimetres without a trailing zero: "120 mm" and "48.5 mm". Default true; false keeps one
   *  decimal always, "120.0 mm". Inches show two, unless `fractions` is given. */
  trimZeros?: boolean;
  /** Inches as a tape measure reads, to the nearest of this many parts of an inch (a power of
   *  two): with 16, 3 1/2" and 13/16". A typed fraction is then read too, in either unit.
   *  Default: decimal inches, "3.50 in". */
  fractions?: number;
}

export interface LengthUnits {
  /** The unit in use. */
  get(): LengthUnit;
  /** Change it, remember it, and tell every listener (and every switch). */
  set(unit: LengthUnit): void;
  /** Called with the unit after every `set`. Returns the unsubscribe. */
  onChange(fn: (unit: LengthUnit) => void): () => void;
  /** A length in the unit in use: "48.7 mm" or "1.92 in". */
  format(mm: number): string;
  /** Two lengths, one unit: "48.7 × 14.4 mm" or "1.92 × 0.57 in". */
  formatSize(widthMm: number, heightMm: number): string;
  /** A number typed into a length box, in millimetres. A unit written after it is read as
   *  written, whichever unit is showing: "12 mm", "1.2 cm", "2 in" and 2" are 12, 12, 50.8 and
   *  50.8 mm. With none, the number is in the unit in use. */
  parse(typed: number, raw?: string): number;
  /** The mm | in switch, kept in step with the unit however it is changed. For a switch that
   *  lives as long as the app: it is never unsubscribed. A screen reader calls it "Units" unless
   *  it is given a caption or another `ariaLabel`. */
  unitSwitch(opts?: Pick<SegmentedOptions<LengthUnit>, 'fit' | 'size' | 'label' | 'help' | 'ariaLabel'>): SegmentedRow<LengthUnit>;
}

const MM_PER_IN = 25.4;
/** The unit written after a typed number. The quote can come curled from a phone's keyboard. */
const WRITTEN_UNIT = /[\d.\s](mm|cm|in(?:ch(?:es)?)?|"|″|”)\s*$/i;
/** "3 1/2", "3-1/2" or "1/2". The whole number needs a gap after it, or 13/16 reads as 1 3/16. */
const FRACTION = /(-)?(?:(\d+)(?:\s+|-))?(\d+)\s*\/\s*(\d+)/;

/** A number as a whole and a fraction in its lowest terms: 3.5 is "3 1/2". */
function asFraction(value: number, parts: number): string {
  const total = Math.round(Math.abs(value) * parts);
  const whole = Math.floor(total / parts);
  let over = total % parts;
  let under = parts;
  while (over && over % 2 === 0) {
    over /= 2;
    under /= 2;
  }
  const text = over ? `${whole ? `${whole} ` : ''}${over}/${under}` : String(whole);
  return value < 0 && total ? `-${text}` : text;
}

/** The fraction in a typed length, or null when there is none. */
function readFraction(raw: string): number | null {
  const m = FRACTION.exec(raw);
  if (!m || !Number(m[4])) return null;
  const value = Number(m[2] ?? 0) + Number(m[3]) / Number(m[4]);
  return m[1] ? -value : value;
}

export function lengthUnits(opts: LengthUnitsOptions): LengthUnits {
  let unit: LengthUnit = 'mm';
  try {
    if (opts.storageKey && localStorage.getItem(opts.storageKey) === 'in') unit = 'in';
  } catch {
    /* storage refused (private mode): the choice lasts the visit */
  }
  const listeners = new Set<(unit: LengthUnit) => void>();

  const trimZeros = opts.trimZeros ?? true;
  // Both ways round with toFixed, so they agree on every number: -1.25 is -1.3 either way.
  // Number() then drops the zero, and turns a "-0.0" into a plain 0.
  const mm = (v: number): string => {
    if (!trimZeros) return v.toFixed(1);
    const r = Number(v.toFixed(1));
    return Number.isInteger(r) ? String(r) : r.toFixed(1);
  };
  const { fractions } = opts;
  const inches = (v: number): string => (fractions ? asFraction(v / MM_PER_IN, fractions) : (v / MM_PER_IN).toFixed(2));
  const inchMark = fractions ? '"' : ' in';

  const units: LengthUnits = {
    get: () => unit,
    set(next) {
      unit = next;
      try {
        if (opts.storageKey) localStorage.setItem(opts.storageKey, next);
      } catch {
        /* storage refused */
      }
      for (const fn of [...listeners]) fn(next);
    },
    onChange(fn) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    format: (v) => (unit === 'in' ? `${inches(v)}${inchMark}` : `${mm(v)} mm`),
    formatSize: (w, h) => (unit === 'in' ? `${inches(w)} × ${inches(h)}${inchMark}` : `${mm(w)} × ${mm(h)} mm`),
    parse(typed, raw = '') {
      if (fractions) typed = readFraction(raw) ?? typed;
      const written = WRITTEN_UNIT.exec(raw)?.[1]?.toLowerCase() ?? unit;
      return written === 'mm' ? typed : written === 'cm' ? typed * 10 : typed * MM_PER_IN;
    },
    unitSwitch(o = {}) {
      const control = segmentedControl<LengthUnit>({
        ariaLabel: 'Units',
        ...o,
        options: [
          { value: 'mm', label: 'mm' },
          { value: 'in', label: 'in' },
        ],
        value: unit,
        onChange: (next) => units.set(next),
      });
      listeners.add((next) => control.setValue(next));
      return control;
    },
  };
  return units;
}

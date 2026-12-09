// The print estimate: what a multi-colour print costs in plastic, time and colour changes, worked
// out from what an app already knows about its parts (colour, volume, height range, plate) before
// anything is sliced.
//
// It is our own estimate, and an uncalibrated one: a simple model of where a slicer spends
// filament and time on colour changes, not a slicer. The constants below are round numbers, to be
// calibrated against real slices; until then show the result as "about", never as a quote.
//
// The model, layer by layer (layer i spans i·layer to (i+1)·layer above the bed, and a part is in
// it when the layer's mid-height is inside the part's height range, which is where a slicer cuts):
//
//  - a layer holding k ≥ 2 colours costs k−1 changes at best and 2(k−1) at worst: the slicer
//    orders the filaments so each layer starts on the colour the last one ended on, when it can;
//  - a layer that shares no colour with the layer printed before it costs one more change, on the
//    same plate (a part stacked on another) or across plates (a plate starting on a different
//    colour than the previous plate ended);
//  - every change purges a flush, scaled by the flush multiplier, plus a prime;
//  - a plate with a change inside it gets a prime tower, built up to the last layer that holds
//    one. A change onto a plate's first layer is made before printing starts, so needs none.
import { BAMBU_BASE, BAMBU_FILAMENT } from './bambuProfile.generated';

/** One part of the print. */
export interface EstimatePart {
  /** Its filament. Parts with equal strings are one colour, one filament. */
  colour: string;
  /** Its volume, mm³. */
  volume: number;
  /** Its lowest and highest point, mm above the bed. */
  zMin: number;
  zMax: number;
  /** The build plate it is printed on, 1-based, as `ExportPart.plate`. Default 1. */
  plate?: number;
}

export interface EstimateOptions {
  /** Layer height, mm. Default: the file's profile, 0.2. */
  layer?: number;
  /** Filament density, g/cm³. Default: the file's filament preset, 1.26 for its PLA. */
  density?: number;
  /** The flush multiplier the print is sliced with. Default 0.8. */
  flushMultiplier?: number;
  /** Prime tower width, mm. Default: the file's profile, 35. */
  primeTowerWidth?: number;
  /** Seconds a colour change takes on the printer, at best and at worst. Default [45, 90]. */
  swapSeconds?: [number, number];
  /**
   * Seconds to print one layer of a plate, given the plate (1-based) and the layer's mid-height
   * in mm, if the app can say (from its perimeters and speeds). Called once for every layer that
   * holds a part. Default: the plate's volume at an average rate, plus a fixed time per layer.
   */
  layerSeconds?: (plate: number, z: number) => number;
}

export interface PrintEstimate {
  /** Everything: the parts, the purge (its midpoint) and the prime towers, g. */
  grams: number;
  /** The parts' own plastic per colour, in the order the colours first appear, g. Purge and
   *  tower come on top. */
  byColour: { colour: string; grams: number }[];
  /** Plastic purged by the colour changes, at best and at worst, g. */
  purge: [number, number];
  /** Plastic in the prime towers, g. */
  tower: number;
  /** Colour changes, at best and at worst. */
  changes: [number, number];
  /** Print time, at best and at worst, s. */
  seconds: [number, number];
  /** Plates that hold a part. */
  plates: number;
}

/** Flushed per change before the multiplier, mm³: a change between close colours, and between far
 *  ones. */
const FLUSH_MM3: [number, number] = [110, 300];
/** The share of a prime tower's square footprint that is printed, layer by layer. */
const TOWER_FILL = 0.3;
/** Seconds per prime tower layer. */
const TOWER_LAYER_SECONDS = 3;
/** Average rate a model is printed at, mm³/s of model volume, for the default layer time. */
const MODEL_MM3_PER_SECOND = 12;
/** Fixed seconds per layer on top of that: the moves and the layer change. */
const LAYER_SECONDS = 2;
const FLUSH_MULTIPLIER = 0.8;
const SWAP_SECONDS: [number, number] = [45, 90];
/** Within this many layers of a layer's mid-height counts as not reaching it. */
const EPS = 1e-6;

/** A profile value, which the presets keep as a string or a list of one string per filament. */
const profileNumber = (v: unknown): number => Number(Array.isArray(v) ? v[0] : v);

/** What the file's filament preset primes after every change, mm³: its prime volume, plus the least
 *  it purges into the tower. */
const PRIME_MM3 =
  profileNumber(BAMBU_FILAMENT.filament_prime_volume) + profileNumber(BAMBU_FILAMENT.filament_minimal_purge_on_wipe_tower);

const plateOf = (p: EstimatePart): number => Math.max(1, Math.floor(p.plate ?? 1));

const shares = (a: Set<string>, b: Set<string>): boolean => {
  for (const c of b) if (a.has(c)) return true;
  return false;
};

/** An estimate of a multi-colour print: see the model at the top of this file. */
export function estimatePrint(parts: EstimatePart[], o: EstimateOptions = {}): PrintEstimate {
  const layer = o.layer ?? profileNumber(BAMBU_BASE.layer_height);
  const gramsPerMm3 = (o.density ?? profileNumber(BAMBU_FILAMENT.filament_density)) / 1000;
  const flush = o.flushMultiplier ?? FLUSH_MULTIPLIER;
  const width = o.primeTowerWidth ?? profileNumber(BAMBU_BASE.prime_tower_width);
  const [swapBest, swapWorst] = o.swapSeconds ?? SWAP_SECONDS;

  const byColour = new Map<string, number>();
  for (const p of parts) byColour.set(p.colour, (byColour.get(p.colour) ?? 0) + p.volume * gramsPerMm3);

  let best = 0;
  let worst = 0;
  let towerLayers = 0;
  let printSeconds = 0;
  /** The colours of the last layer printed, on the plates so far. */
  let below: Set<string> | undefined;

  const plates = [...new Set(parts.map(plateOf))].sort((a, b) => a - b);
  for (const plate of plates) {
    const on = parts.filter((p) => plateOf(p) === plate);
    // Layers [from, to) whose mid-height is inside the part.
    const spans = on.map((p) => [Math.max(0, Math.floor(p.zMin / layer - 0.5 + EPS) + 1), Math.ceil(p.zMax / layer - 0.5 - EPS)] as const);
    const top = Math.max(0, ...spans.map((s) => s[1]));
    const layers = Array.from({ length: top }, () => new Set<string>());
    on.forEach((p, j) => {
      for (let i = spans[j]![0]; i < spans[j]![1]; i++) layers[i]!.add(p.colour);
    });

    let lastChange = -1;
    let printed = 0;
    let firstOnPlate = true;
    for (let i = 0; i < top; i++) {
      const here = layers[i]!;
      if (!here.size) continue;
      printed++;
      const k = here.size;
      const onto = below !== undefined && !shares(below, here) ? 1 : 0;
      best += k - 1 + onto;
      worst += 2 * (k - 1) + onto;
      // A change onto a plate's first layer is made before it prints, off the tower.
      if (k > 1 || (onto && !firstOnPlate)) lastChange = i;
      if (o.layerSeconds) printSeconds += o.layerSeconds(plate, (i + 0.5) * layer);
      below = here;
      firstOnPlate = false;
    }
    towerLayers += lastChange + 1;
    if (!o.layerSeconds) {
      printSeconds += on.reduce((s, p) => s + p.volume, 0) / MODEL_MM3_PER_SECOND + printed * LAYER_SECONDS;
    }
  }

  const purgePerChange = (flushMm3: number) => (flushMm3 * flush + PRIME_MM3) * gramsPerMm3;
  const purge: [number, number] = [best * purgePerChange(FLUSH_MM3[0]), worst * purgePerChange(FLUSH_MM3[1])];
  const tower = towerLayers * width * width * layer * TOWER_FILL * gramsPerMm3;
  const models = [...byColour.values()].reduce((s, g) => s + g, 0);
  const base = printSeconds + towerLayers * TOWER_LAYER_SECONDS;

  return {
    grams: models + (purge[0] + purge[1]) / 2 + tower,
    byColour: [...byColour].map(([colour, grams]) => ({ colour, grams })),
    purge,
    tower,
    changes: [best, worst],
    seconds: [base + best * swapBest, base + worst * swapWorst],
    plates: plates.length,
  };
}

/** An estimate in one short line: "About 41 g · 3 h 10 min · 37 colour changes". The grams and the
 *  time are the midpoints, the changes the best case; no changes, no clause for them. */
export function formatEstimate(e: PrintEstimate): string {
  const grams = e.grams > 0 ? Math.max(1, Math.round(e.grams)) : 0;
  const mid = (e.seconds[0] + e.seconds[1]) / 2;
  const minutes = mid > 0 ? Math.max(1, Math.round(mid / 60)) : 0;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const time = h ? (m ? `${h} h ${m} min` : `${h} h`) : `${m} min`;
  const n = e.changes[0];
  return [`About ${grams} g`, time, ...(n ? [`${n} colour change${n === 1 ? '' : 's'}`] : [])].join(' · ');
}

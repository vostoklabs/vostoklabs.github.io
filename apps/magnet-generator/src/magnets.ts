/* Where the magnets stand: placing them by hand on the model, and the markers that show them. */
import { round1, type MagnetSettings } from './settings';
import type { MagnetPlacementEntry, MagnetReport } from './types';

type Point = readonly [number, number];

/** Plastic kept between two magnets placed by hand, mm. */
const APART = 2;

/** One marker for each magnet, mm from the body's middle, and how to draw them. */
export interface Markers {
  positions: [number, number][];
  rotations: number[];
  outline: 'circle' | 'hex' | 'rect';
  /** The magnet's own radius, and a block's or a sheet's width and length. */
  radius: number;
  size: [number, number];
}

/** The magnets as the list the settings hold, starting from where the builder put them, so taking
 *  hold of one does not move the others. */
export function placedByHand(s: MagnetSettings, placed: readonly Point[]): MagnetPlacementEntry[] {
  return Array.from({ length: s.magnetCount }, (_, i) => {
    const own = s.magnets[i];
    const at = s.magnetPlacement === 'manual' && own ? [own.x, own.y] : placed[i];
    return { x: at?.[0] ?? 0, y: at?.[1] ?? 0, rotation: own?.rotation ?? 0 };
  });
}

/** Put magnet `index` at a point, held clear of the others. */
export function placeMagnet(
  s: MagnetSettings,
  placed: readonly Point[],
  index: number,
  [x, y]: Point,
): Partial<MagnetSettings> {
  const magnets = placedByHand(s, placed);
  const width = s.magnetShape === 'disc' ? s.magnetDiameter : Math.hypot(s.magnetX, s.magnetY);
  const least = width + APART;
  for (let i = 0; i < magnets.length; i++) {
    if (i === index) continue;
    const other = magnets[i];
    const away = Math.hypot(x - other.x, y - other.y);
    if (away >= least) continue;
    // Straight on top of another there is no direction to go in, so it goes sideways.
    const angle = away < 0.001 ? 0 : Math.atan2(y - other.y, x - other.x);
    x = other.x + Math.cos(angle) * least;
    y = other.y + Math.sin(angle) * least;
  }
  magnets[index] = { ...magnets[index], x: round1(x), y: round1(y) };
  return { magnetPlacement: 'manual', magnets };
}

/** One magnet more, clear of the others when they were placed by hand. */
export function addMagnet(s: MagnetSettings, placed: readonly Point[]): Partial<MagnetSettings> {
  const magnetCount = s.magnetCount + 1;
  if (s.magnetPlacement === 'auto') return { magnetCount };
  return { magnetCount, ...placeMagnet({ ...s, magnetCount }, placed, magnetCount - 1, [0, 0]) };
}

export function removeMagnet(s: MagnetSettings, index: number): Partial<MagnetSettings> {
  return { magnetCount: s.magnetCount - 1, magnets: s.magnets.filter((_, i) => i !== index) };
}

/** Turn a block magnet, or with no magnet the sheet, wherever it stands. */
export function turnMagnet(s: MagnetSettings, index: number, rotation: number): Partial<MagnetSettings> {
  const magnets = Array.from({ length: Math.max(index + 1, s.magnets.length) }, (_, i) =>
    s.magnets[i] ?? { x: 0, y: 0, rotation: 0 });
  magnets[index] = { ...magnets[index], rotation };
  return { magnets };
}

/**
 * The markers over the model: the magnets where the builder put them, or, for an edit it has not
 * built yet, where they are going. `built`: the settings the report was made from.
 */
export function markersFor(s: MagnetSettings, report: MagnetReport, built: MagnetSettings): Markers | null {
  const size: [number, number] = [s.magnetX, s.magnetY];
  if (s.magnetMode === 'none') {
    if (!s.sheetHelperEnabled) return null;
    const at = s.magnets[0] ?? { x: 0, y: 0, rotation: 0 };
    return { positions: [[at.x, at.y]], rotations: [at.rotation], outline: 'rect', radius: Math.hypot(...size) / 2, size };
  }
  if (!report.positions.length) return null;

  const slider = s.productType === 'slider';
  // From where the builder really put them: it holds them inside the body.
  const from = report.sliderArrayOffset ?? s.sliderArrayOffset;
  const moved = [s.sliderArrayOffset.x - from.x, s.sliderArrayOffset.y - from.y];
  const waiting = s.magnetPlacement === 'manual' && s.magnets !== built.magnets;
  let positions = report.positions.map(([x, y], i): [number, number] => {
    if (slider) return [x + moved[0], y + moved[1]];
    const own = waiting ? s.magnets[i] : undefined;
    return own ? [own.x, own.y] : [x, y];
  });
  let rotations = report.rotations.map((r, i) => (slider ? r : s.magnets[i]?.rotation ?? r));
  if (slider && report.sliderOffsetX) {
    // The report has the first half's magnets; the second half's are the same, one piece along.
    const across = report.sliderOffsetX;
    positions = [...positions, ...positions.map(([x, y]): [number, number] => [x + across, y])];
    rotations = [...rotations, ...rotations];
  }
  return {
    positions,
    rotations,
    outline: s.magnetShape === 'block' ? 'rect' : s.pocketProfile === 'hex' ? 'hex' : 'circle',
    radius: report.magnetRadius,
    size,
  };
}

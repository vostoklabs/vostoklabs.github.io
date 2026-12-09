import { fillShape, patternById, resolveParams, type PatternDef } from '@vostok/patterns';
import { signedArea, type Shapes } from '@vostok/shapes';
import { chamferedRectRing, roundedBoxRing } from './geometry/primitives';
import type { DecoratableFace } from './geometry/types';

/** The thinnest band a 0.4 mm nozzle lays in a second colour without it breaking up. */
export const PRINT_BAND = 0.7;
/** The widest line a pattern can be asked for. */
export const PATTERN_LINE_MAX = 3;
/** The most of the lid a line pattern may cover: past it the lines run together into a plate. */
const LINES_COVER_MOST = 0.55;
/** The least of the lid a pattern of shapes may cover: under it the shapes shrink to specks. */
const SHAPES_COVER_LEAST = 0.3;
const FALLBACK_PATTERN = 'honeycomb';

let libraryPromise: Promise<PatternDef[]> | null = null;

export async function patternDefFor(id: string): Promise<PatternDef> {
  if (id.startsWith('pm-')) {
    libraryPromise ??= import('@vostok/patterns/library').then((m) => m.LIBRARY);
    const lib = await libraryPromise;
    const found = lib.find((d) => d.id === id);
    if (found) return found;
  }
  return patternById(id) ?? patternById(FALLBACK_PATTERN)!;
}

/**
 * What "line width" means for a pattern. A pattern drawn in lines has a stroke; a pattern of
 * shapes has the bar of lid left between two shapes; a few have neither (dots at a spacing),
 * and for those there is nothing to set.
 */
export interface PatternLine {
  kind: 'stroke' | 'gap' | 'none';
  /** The width in mm the pattern has when nothing is asked, at this scale. */
  own: number;
  /** The widest width in mm the pattern takes at this scale and is still a pattern: lines that
   *  do not run together, shapes that have not shrunk to specks. */
  max: number;
}

interface Probe {
  /** The pattern is drawn in lines. */
  lines: boolean;
  /** Length of line per area of lid (mm per mm²), at scale 1. */
  density: number;
  /** The share of the lid its shapes cover, at scale 1 with the pattern's own settings. */
  cover: number;
}

const PROBE = 40;
const probes = new Map<string, Probe>();

/** What the pattern is like, asked of the pattern itself: filled once over a small square with
 *  no width given, whatever comes back as a path is a line it draws. */
function probeOf(def: PatternDef): Probe {
  let known = probes.get(def.id);
  if (!known) {
    const h = PROBE / 2;
    const fill = fillShape([[[[-h, -h], [h, -h], [h, h], [-h, h]]]], def, { op: 'engrave', params: {}, inset: 0, strokeWidth: 0 });
    const covered = fill.shapes.reduce(
      (sum, island) => sum + island.reduce((a, ring, i) => a + (i === 0 ? 1 : -1) * Math.abs(signedArea(ring)), 0),
      0,
    );
    known = { lines: fill.paths.length > 0, density: fill.stats.lineLength / (PROBE * PROBE), cover: covered / (PROBE * PROBE) };
    probes.set(def.id, known);
  }
  return known;
}

const within = (v: number) => Math.max(PRINT_BAND, Math.min(PATTERN_LINE_MAX, Math.floor(v * 10) / 10));

export function patternLineOf(def: PatternDef, scale: number): PatternLine {
  const p = resolveParams(def, {});
  const probe = probeOf(def);
  if (probe.lines) {
    // A line w wide covers w x its length: the length per area shrinks as the pattern grows.
    const max = probe.density > 0 ? within((LINES_COVER_MOST * scale) / probe.density) : PATTERN_LINE_MAX;
    return { kind: 'stroke', own: Math.max(PRINT_BAND, def.strokeWidth?.(p) ?? 0), max };
  }
  const gap = def.params.find((spec) => spec.key === 'gap' && spec.kind === 'number');
  if (gap && typeof p.gap === 'number') {
    // Shapes on a pitch P with a bar g between them cover about ((P - g) / P)^2 of the lid:
    // the pitch is read from what they cover now, and the bar may grow until they cover the least.
    const share = Math.sqrt(Math.min(0.98, Math.max(0.02, probe.cover)));
    const pitch = p.gap > 0 ? p.gap / (1 - share) : 0;
    const max = pitch > 0 ? within((1 - Math.sqrt(SHAPES_COVER_LEAST)) * pitch * scale) : PATTERN_LINE_MAX;
    return { kind: 'gap', own: p.gap * scale, max };
  }
  return { kind: 'none', own: 0, max: 0 };
}

export interface PatternFillSettings {
  patternScale: number;
  patternAngle: number;
  /** Asked line width in mm; 0 keeps the pattern's own. */
  patternLine: number;
  patternOffsetX: number;
  patternOffsetY: number;
}

/** The pattern's shapes over the whole safe face of the lid, in centered lid coordinates (mm). */
export function fillLidPattern(def: PatternDef, s: PatternFillSettings, face: DecoratableFace): Shapes {
  const safeW = Math.max(4, face.width);
  const safeH = Math.max(4, face.height);
  const regionRing =
    face.cornerStyle === 'chamfer'
      ? chamferedRectRing(-safeW / 2, safeW / 2, -safeH / 2, safeH / 2, face.cornerSize)
      : roundedBoxRing(-safeW / 2, safeW / 2, -safeH / 2, safeH / 2, face.cornerSize, 6);
  const line = patternLineOf(def, s.patternScale);
  const asked = s.patternLine > 0 ? Math.max(PRINT_BAND, Math.min(line.max, s.patternLine)) : 0;
  const fill = fillShape([[regionRing]], def, {
    op: 'engrave',
    // The bar between two shapes is a pattern setting in pattern units, so the scale is taken out.
    params: line.kind === 'gap' && asked > 0 ? { gap: asked / s.patternScale } : {},
    scale: s.patternScale,
    angle: s.patternAngle,
    dx: s.patternOffsetX,
    dy: s.patternOffsetY,
    inset: 0.6,
    strokeWidth: line.kind === 'stroke' && asked > 0 ? asked : Math.max(PRINT_BAND, line.kind === 'stroke' ? line.own : 0),
  });
  return fill.shapes;
}

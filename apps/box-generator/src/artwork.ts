import { getFont, getHorizontalContours } from '@vostok/fonts';
import { bboxOf, islandsFromContours, mapShapes, type Shapes } from '@vostok/shapes';
import { symbolShapes } from '@vostok/symbols';
import type { DecoratableFace, DecorItemInput, DecorLayerInput, LidDecorationInput } from './geometry/types';
import type { LidItem } from './lid-items';
import { place, placeOptionsOf } from './lid-place';
import { fillLidPattern, patternDefFor } from './pattern-fill';
import type { BoxSettings } from './state';

/** Bare lid left between an element (and its outline) and the edge of its plaque. */
const PLAQUE_MARGIN = 2;

const textShapeCache = new Map<string, Shapes>();
const symbolShapeCache = new Map<string, Shapes>();
/** The last pattern drawn for the lid and for the bottom, each with what it was drawn from. */
const patternCache: Record<'lid' | 'bottom', { key: string; shapes: Shapes } | null> = { lid: null, bottom: null };

/** The pattern's shapes over a face, drawn again only when the pattern or the face changed. */
async function patternOver(s: BoxSettings, face: DecoratableFace, which: 'lid' | 'bottom'): Promise<Shapes> {
  const key = JSON.stringify([
    s.patternId,
    s.patternScale,
    s.patternAngle,
    s.patternLine,
    s.patternOffsetX,
    s.patternOffsetY,
    face.width,
    face.height,
    face.cornerStyle,
    face.cornerSize,
  ]);
  const hit = patternCache[which];
  if (hit && hit.key === key) return hit.shapes;
  const shapes = fillLidPattern(await patternDefFor(s.patternId), s, face);
  patternCache[which] = { key, shapes };
  return shapes;
}

/** The colour layers of one element, in its own units, before it is put on the lid. */
async function rawLayers(item: LidItem): Promise<{ colour: string; shapes: Shapes }[]> {
  if (item.kind === 'text') {
    if (!item.text.trim()) return [];
    const key = JSON.stringify([item.font, item.text, item.textSize, item.letterSpacing]);
    let all = textShapeCache.get(key);
    if (!all) {
      const font = await getFont(item.font);
      const lines = item.text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      const lineGap = item.textSize * 1.25;
      all = [];
      lines.forEach((line, idx) => {
        const layout = getHorizontalContours(font, null, line, '', item.textSize, item.textSize, 0, 'center', 0, item.letterSpacing, { segments: 8 });
        const islands = islandsFromContours(layout.contours);
        if (!islands.length) return;
        const b = bboxOf(islands);
        const cx = (b.minX + b.maxX) / 2;
        const cy = (b.minY + b.maxY) / 2;
        const yOff = ((lines.length - 1) / 2 - idx) * lineGap;
        all!.push(...mapShapes(islands, ([x, y]) => [x - cx, y - cy + yOff]));
      });
      if (textShapeCache.size > 24) textShapeCache.clear();
      textShapeCache.set(key, all);
    }
    return all.length ? [{ colour: item.color, shapes: all }] : [];
  }
  if (item.kind === 'symbol') {
    if (!item.symbolId) return [];
    try {
      let shapes = symbolShapeCache.get(item.symbolId);
      if (!shapes) {
        shapes = await symbolShapes(item.symbolId, 1);
        if (symbolShapeCache.size > 32) symbolShapeCache.clear();
        symbolShapeCache.set(item.symbolId, shapes);
      }
      return shapes.length ? [{ colour: item.color, shapes }] : [];
    } catch {
      // A symbol the library no longer has: the lid is built without it.
      return [];
    }
  }
  return item.layers.filter((l) => l.shapes.length > 0).map((l) => ({ colour: l.colour, shapes: l.shapes }));
}

/** One element, placed on a lid whose safe face is `safeW` x `safeH`. `carvedOnly`: the lid is
 *  colored by height, which shows through what is carved and not through what is laid in. */
export async function buildLidItem(item: LidItem, safeW: number, safeH: number, carvedOnly = false): Promise<DecorItemInput | null> {
  const raw = await rawLayers(item);
  if (!raw.length) return null;
  const placed = place(
    raw.map((l) => l.shapes),
    placeOptionsOf(item, safeW, safeH),
  );
  if (!placed) return null;
  const layers: DecorLayerInput[] = placed.groups
    .map((shapes, i): DecorLayerInput => ({ colour: raw[i]!.colour, shapes, role: 'artwork' }))
    .filter((l) => l.shapes.length > 0);
  if (!layers.length) return null;

  const outlineMm = item.outline ? item.outlineWidth : 0;
  const boldMm = item.kind === 'text' ? item.textBold : 0;
  return {
    layers,
    outline: outlineMm > 0 ? { mm: outlineMm, colour: item.outlineColor } : null,
    plaque:
      item.plaque === 'none'
        ? null
        : { shapes: placed.frame(outlineMm + Math.max(0, boldMm) + PLAQUE_MARGIN), colour: item.plaque === 'color' ? item.plaqueColor : null },
    finish: carvedOnly ? 'carved' : item.finish,
    ...(Math.abs(boldMm) > 0.005 ? { boldMm } : {}),
  };
}

/**
 * Prepare 2D lid pattern & artwork shapes on the main thread (where fonts, symbols,
 * and the pattern library live) into a pure JSON-serializable payload for the geometry worker.
 */
export async function buildLidDecoration(
  s: BoxSettings,
  face: DecoratableFace | null,
  bottomArea: DecoratableFace | null = null,
): Promise<LidDecorationInput | null> {
  if (!face) return null;
  const hasPattern = s.patternEnabled && !!s.patternId;
  if (!hasPattern && s.lidItems.length === 0) return null;

  const safeW = Math.max(4, face.width);
  const safeH = Math.max(4, face.height);

  const items: DecorItemInput[] = [];
  const carvedOnly = s.colorMode === 'layers';
  for (const item of s.lidItems) {
    const built = await buildLidItem(item, safeW, safeH, carvedOnly);
    if (built) items.push(built);
  }

  let pattern: LidDecorationInput['pattern'] = null;
  let bottom: LidDecorationInput['bottom'] = null;
  if (hasPattern) {
    const shapes = await patternOver(s, face, 'lid');
    if (shapes.length) {
      pattern = {
        shapes,
        colour: s.patternColor,
        finish: s.patternFinish,
      };
    }
    if (bottomArea && s.patternOn === 'both') {
      const under = await patternOver(s, bottomArea, 'bottom');
      if (under.length) bottom = { shapes: under, colour: s.patternColor, finish: s.patternFinish };
    }
  }

  if (!pattern && !bottom && items.length === 0) return null;

  return {
    finish: carvedOnly ? 'carved' : 'inlay',
    depth: s.artDepth,
    pattern,
    items,
    haloMm: s.patternHalo,
    bottom,
  };
}

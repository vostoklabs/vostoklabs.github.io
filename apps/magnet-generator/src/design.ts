/*
  The design on the magnet: where it comes from (a picture, an SVG or text), and how it becomes the
  shapes the geometry worker builds.
*/
import { FALLBACK_FONT_ID, getFont } from '@vostok/fonts';
import { parseSvg, processImage, type PreprocessParams, type RegionSet, type RgbaImage, type RGB, type Ring } from '@vostok/trace';
import { buildTextRegionSet } from './image/text';
import { profileOf, rgbToHex, type MagnetSettings } from './settings';
import type { BuildRegion, GeometryRequest } from './types';

export type SourceMode = 'image' | 'svg' | 'text';

/** A picture as it came in, and as "Adjust image" left it: the second one is traced. */
export interface Picture {
  base: RgbaImage;
  image: RgbaImage;
  adjust: PreprocessParams;
}

/** The three sources. Each keeps what it holds while another one is in use, so going back to it
 *  brings its design back. */
export interface Source {
  mode: SourceMode;
  picture: Picture | null;
  svg: string | null;
  /** Goes up with every new picture or file. */
  version: number;
}

/** There is nothing to build, in the customer's words. */
export class DesignError extends Error {}

/** How big the picture is on the magnet, mm: what is too small to print at that size is not traced.
 *  In steps, so that a small change of size does not trace the picture again. */
export const tracedMm = (s: MagnetSettings): number =>
  Math.max(10, Math.round((s.fitSizeMm - 2 * s.imageMargin) / 5) * 5);

/** Everything a trace reads: while this stays the same, so do the shapes. */
export function traceKey({ mode, version }: Source, s: MagnetSettings, mm = tracedMm(s)): string {
  const reads =
    mode === 'text'
      ? [s.text, s.textFont, s.letterSpacing]
      : mode === 'svg'
        ? [version, s.removeBg]
        : [version, s.removeBg, s.colorCount, s.smoothing, mm];
  return JSON.stringify([mode, ...reads]);
}

/** Turn the source into its colored shapes. */
export async function traceDesign(source: Source, s: MagnetSettings): Promise<RegionSet> {
  let found: RegionSet;
  if (source.mode === 'text') {
    if (!s.text.trim()) throw new DesignError('Type something to put on the magnet.');
    const [font, fallbackFont] = await Promise.all([
      getFont(s.textFont),
      getFont(FALLBACK_FONT_ID).catch(() => null),
    ]);
    found = buildTextRegionSet({ text: s.text, font, fallbackFont, letterSpacing: s.letterSpacing });
  } else if (source.mode === 'svg' && source.svg) {
    found = parseSvg(source.svg, { removeBg: s.removeBg, asPainted: true });
  } else if (source.mode === 'image' && source.picture) {
    const { data, width, height } = source.picture.image;
    // A copy: tracing writes into the picture it is given.
    const copy = { data: new Uint8ClampedArray(data), width, height };
    found = processImage(copy, s.colorCount, { removeBg: s.removeBg, smoothing: s.smoothing, designMm: tracedMm(s) });
  } else {
    throw new DesignError('Bring in a picture, an SVG or text first.');
  }
  if (!found.regions.length) {
    throw new DesignError(
      s.removeBg && source.mode !== 'text'
        ? 'No shape found. Turn off Remove background under Colors, or adjust the image.'
        : 'No shape found. Try another picture.',
    );
  }
  return found;
}

/** The shapes recolored one by one, after the same picture was traced for another size: small shapes
 *  come and go with the size, so the others may be numbered anew. Each is found by its place. */
export function carryRecolored(from: RegionSet, to: RegionSet, colors: Record<string, RGB>): Record<string, RGB> {
  const box = (rings: Ring[]) => {
    const b = [Infinity, Infinity, Infinity, Infinity];
    for (const [x, y] of rings.flat()) [x, y, -x, -y].forEach((v, k) => { b[k] = Math.min(b[k], v); });
    return b;
  };
  const kept: Record<string, RGB> = {};
  for (const [part, color] of Object.entries(colors)) {
    const [i, j] = part.split('-').slice(1).map(Number);
    const shape = from.regions[i]?.components[j];
    const region = to.regions.findIndex((r) => rgbToHex(r.quantRgb) === rgbToHex(from.regions[i]?.quantRgb ?? r.quantRgb));
    if (!shape || region < 0) continue;
    const place = box(shape.rings);
    const at = to.regions[region].components.findIndex((c) => box(c.rings).every((v, k) => Math.abs(v - place[k]) < 0.01));
    if (at >= 0) kept[`inlay-${region}-${at}`] = color;
  }
  return kept;
}

/** What the geometry worker is asked for: these shapes with these settings. */
export function buildRequest(design: RegionSet, s: MagnetSettings): GeometryRequest {
  const regions: BuildRegion[] = [];
  const componentHeights: Record<string, number> = {};
  design.regions.forEach((region, i) => {
    const color = s.palette[i];
    region.components.forEach(({ rings }, j) => {
      const partName = `inlay-${i}-${j}`;
      regions.push({
        filamentRgb: s.componentColors[partName] ?? color?.filamentRgb ?? region.quantRgb,
        coverage: region.coverage,
        rings,
        partName,
      });
      componentHeights[partName] = color?.level ?? 0;
    });
  });
  const slider = s.productType === 'slider';
  return {
    type: 'buildMagnet',
    regions,
    outline: design.outline,
    params: {
      baseShape: s.baseShape,
      fitSizeMm: s.fitSizeMm,
      thickness: s.thickness,
      imageMargin: s.imageMargin,
      cornerRadius: s.cornerRadius,
      edgeStyle: s.bevelEdge ? 'bevel' : 'flat',
      edgeRadius: s.bevelSize,
      bodyRgb: s.bodyRgb,
      colorBleed: s.colorBleed,
      stepHeight: s.stepHeight,
      componentHeights,
      extrudeChamfer: s.extrudeChamfer,
      magnetMode: s.magnetMode,
      magnetShape: s.magnetShape,
      magnetDiameter: s.magnetDiameter,
      magnetX: s.magnetX,
      magnetY: s.magnetY,
      magnetDepth: s.magnetDepth,
      backWall: s.backWall,
      magnetCount: slider ? s.sliderLayout : s.magnetCount,
      pocketFit: s.pocketFit,
      pocketProfile: profileOf(s),
      sheetHelperEnabled: s.sheetHelperEnabled,
      magnetPlacement: slider ? 'auto' : s.magnetPlacement,
      magnets: slider ? [] : s.magnets,
      productType: s.productType,
      sliderLayout: s.sliderLayout,
      sliderMirrorBlank: s.sliderMirrorBlank,
      sliderGap: s.sliderGap,
      sliderArrayOffset: s.sliderArrayOffset,
    },
  };
}

/* ------------------------------------------------------------------ a project's picture */

/** The picture as a PNG inside the project file, which so carries its own artwork. */
export function pictureToDataUrl({ data, width, height }: RgbaImage): string {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const pixels = ctx.createImageData(width, height);
  pixels.data.set(data);
  ctx.putImageData(pixels, 0, 0);
  return canvas.toDataURL('image/png');
}

export async function dataUrlToPicture(url: string): Promise<RgbaImage> {
  const img = new Image();
  await new Promise((resolve, reject) => {
    img.onload = resolve;
    img.onerror = () => reject(new Error('The picture in this project could not be read.'));
    img.src = url;
  });
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, 0, 0);
  const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return { data, width, height };
}

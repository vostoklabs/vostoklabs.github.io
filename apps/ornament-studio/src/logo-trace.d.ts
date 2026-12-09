// The four calls `logo.ts` makes into the shelf's image tracer and SVG reader (`@vostok/trace`,
// through `@vostok/laser/trace`), as their source declares them. See `logo-trace.js`.
type Ring = [number, number][];

export interface RgbaImage {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

/** Normalised rings per colour: the silhouette fits a unit box, centred, Y up. */
export interface RegionSet {
  regions: { quantRgb: [number, number, number]; components: { rings: Ring[]; coverage: number }[]; coverage: number }[];
  outline: Ring[];
  aspect: number;
}

export function loadFileToImage(file: File, maxSize?: number): Promise<RgbaImage>;

export function processImage(
  img: RgbaImage,
  colorCount: number,
  opts?: { removeBg?: boolean; background?: 'edge' | 'everywhere'; smoothing?: number; designMm?: number },
): RegionSet;

export interface SvgPart {
  index: number;
  kind: 'fill' | 'stroke' | 'none';
  hex: string;
  area: number;
  strokeWidth?: number;
  why?: 'white' | 'artboard';
}

export function describeSvg(svgText: string): { parts: SvgPart[]; issues: string[] };

export function parseSvg(
  svgText: string,
  opts?: { removeBg?: boolean; overrides?: Record<number, { mode: 'fill' | 'outline' | 'off'; hex?: string }>; asPainted?: boolean },
): RegionSet;

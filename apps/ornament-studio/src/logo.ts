// Your logo: the picture or SVG the customer brings in (the right panel's drop zone), kept here,
// outside the settings, under a key made from its content. The settings item is a symbol whose id
// is `logo:<key>` with its own Invert and Detail (`logo-item.ts`); undo, a link and a template
// carry the key alone, and a project file carries the sources too (`logoAssetsOf`,
// `restoreLogoAssets`).
//
//   an SVG       read by the shelf's SVG reader through its import window (the parts to keep),
//                every part in one colour
//   a picture    PNG, JPG or WebP, through the shelf's image tracer in one colour, the background
//                taken away; kept as a PNG of the size it is traced at, so a project file holds
//                exactly the pixels that were traced
//
// What either gives is joined into one clean drawing in the worker (`geometry/logo.ts`), inverted
// there when asked, and held here by the item's look until the build asks for it (`logoReady`).
import { flattenSvgStyles, openSvgImport, themeColor, toast, type SvgImportChoice, type SvgImportPart, type SvgImportTrace } from '@vostok/ui-kit';
import { islandsFromContours } from '@vostok/shapes';
import type { Ring } from '@vostok/turned';
import type { OrnamentSettings } from './state';
import { isLogoId, logoKeyOf, logoLook, logoPath, outlineKeyOf } from './logo-item';
import type { RgbaImage } from './logo-trace.js';

/** A logo as it was brought in, JSON-safe: an SVG's text (styles flattened) and the parts kept in
 *  its import window, or a picture as a PNG data URL. */
export interface LogoSource {
  type: 'svg' | 'image';
  data: string;
  /** SVG only: each part's choice in the import window, by its index in the file. */
  parts?: Record<string, 'fill' | 'outline' | 'off'>;
}

/** What the drop zone takes. */
export const LOGO_ACCEPT = '.svg,image/svg+xml,.png,image/png,.jpg,.jpeg,image/jpeg,.webp,image/webp';

/** The longest side a picture is traced at, mm: the Size slider's top, so the tracer keeps every
 *  part that could print at any size (the engine drops what will not at the size it is). */
const TRACE_MM = 40;
/** The most a file brought in or loaded may be. */
const MAX_BYTES = 12 * 1024 * 1024;

const sources = new Map<string, LogoSource>();
/** The pictures decoded, by key. */
const pictures = new Map<string, Promise<RgbaImage>>();
/** Each look traced (`outlineKeyOf`): islands in the symbol frame, or null when it drew nothing. */
const traces = new Map<string, Promise<Ring[][] | null>>();
const finished = new Map<string, Ring[][] | null>();
const listeners = new Set<() => void>();

type Shaper = (islands: Ring[][], invert: boolean) => Promise<Ring[][]>;
/** Joins the traced outlines into one drawing, inverted when asked (the worker's `shapeLogo`). */
let shaper: Shaper | null = null;

/** The worker's `shapeLogo`, handed in by the app (and by a test, with its own manifold). */
export function setLogoShaper(fn: Shaper): void {
  shaper = fn;
}

/** Told when a logo's outline lands or sources come back from a file (a chip repaints). */
export function onLogos(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
const notify = () => {
  for (const fn of listeners) fn();
};

/** The tracer and the SVG reader, loaded the first time a logo is brought in: most pages never
 *  bring one. */
const trace = () => import('./logo-trace.js');

/** A short key from the source's content: the same file brought in twice is one logo. */
function keyOf(src: LogoSource): string {
  const text = `${src.type}\n${src.data}\n${JSON.stringify(src.parts ?? {})}`;
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return ((h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0')).slice(0, 14);
}

/** A picture logo, or an SVG one (null while its key is not known here). */
export function logoKind(item: { id: string }): LogoSource['type'] | null {
  return sources.get(logoKeyOf(item.id))?.type ?? null;
}

/** The item's outline if it is traced already (the symbol frame), for a chip. */
export function logoTraced(item: { id: string; invert?: unknown; detail?: unknown }): Ring[][] | null | undefined {
  return finished.get(outlineKeyOf(item));
}

/** The item's outline as its look asks, traced the first time it is asked for: the symbol frame,
 *  or null when its source is not here (a key nothing brought in) or it drew nothing. */
export function logoReady(item: { id: string; invert?: unknown; detail?: unknown }): Promise<Ring[][] | null> {
  const key = outlineKeyOf(item);
  const have = traces.get(key);
  if (have) return have;
  const logo = logoKeyOf(item.id);
  const src = sources.get(logo);
  if (!src) return Promise.resolve(null);
  const look = logoLook(item);
  const work = (async () => {
    const raw = src.type === 'svg' ? await svgIslands(src) : await pictureIslands(logo, src, look.detail);
    if (!raw.length) return null;
    const shaped = shaper ? await shaper(raw, look.invert) : raw;
    return shaped.length ? shaped : null;
  })().then(
    (r) => r,
    () => null,
  );
  traces.set(key, work);
  void work.then((r) => {
    finished.set(key, r);
    notify();
  });
  return work;
}

// ---- reading -----------------------------------------------------------------------------------

/** An SVG's parts as kept, every one filled as the file paints it, in one colour. */
async function svgIslands(src: LogoSource): Promise<Ring[][]> {
  const { parseSvg } = await trace();
  return svgShapes(parseSvg, src.data, src.parts ?? {});
}

function svgShapes(parseSvg: typeof import('./logo-trace.js').parseSvg, svg: string, parts: Record<string, string>): Ring[][] {
  const overrides: Record<number, { mode: 'fill' | 'outline' | 'off' }> = {};
  for (const [i, mode] of Object.entries(parts)) if (mode === 'fill' || mode === 'outline' || mode === 'off') overrides[Number(i)] = { mode };
  const set = parseSvg(svg, { overrides, asPainted: true, removeBg: true });
  // Each part filled by itself, as it looks; overlaps are joined in the worker.
  return islandsFromContours(set.regions.flatMap((r) => r.components.flatMap((c) => c.rings))) as Ring[][];
}

/** A data URL's bytes as a file the decoder takes. */
function fileOf(url: string): File {
  const comma = url.indexOf(',');
  const type = /^data:([^;,]+)/.exec(url)?.[1] ?? 'image/png';
  const bin = atob(url.slice(comma + 1));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new File([bytes], 'logo', { type });
}

/** The picture's pixels, decoded once. */
function pictureOf(key: string, src: LogoSource): Promise<RgbaImage> {
  let p = pictures.get(key);
  if (!p) {
    p = trace().then((t) => t.loadFileToImage(fileOf(src.data)));
    pictures.set(key, p);
    p.catch(() => pictures.delete(key));
  }
  return p;
}

/** A picture in one colour, the background taken away: its islands. Detail is the tracer's
 *  smoothing turned round. */
async function pictureIslands(key: string, src: LogoSource, detail: number): Promise<Ring[][]> {
  const [t, img] = await Promise.all([trace(), pictureOf(key, src)]);
  // The tracer works on the pixels it is given: a copy, so the next look starts from the picture.
  const copy = { data: new Uint8ClampedArray(img.data), width: img.width, height: img.height };
  // One colour prints only ink or no ink, so a light area is background wherever it is: a line
  // drawing keeps its lines, not the outline filled in.
  const set = t.processImage(copy, 1, { removeBg: true, background: 'everywhere', smoothing: (100 - detail) / 100, designMm: TRACE_MM });
  return set.regions.flatMap((r) => r.components.map((c) => c.rings)) as Ring[][];
}

/** Pixels as a PNG data URL. */
function pngOf(img: RgbaImage): string {
  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
  return canvas.toDataURL('image/png');
}

const isSvgFile = (f: File) => f.type === 'image/svg+xml' || /\.svg$/i.test(f.name);
const isPictureFile = (f: File) => /^image\/(png|jpeg|webp)$/.test(f.type) || /\.(png|jpe?g|webp)$/i.test(f.name);

/**
 * A file brought in: an SVG through its import window, a picture straight in. Its key, or null
 * when it was cancelled or cannot be read (the customer is told why). Nothing in the settings
 * changes here.
 */
export async function importLogo(file: File): Promise<string | null> {
  if (file.size > MAX_BYTES) {
    toast('That file is too big: use one under 12 MB.', { kind: 'error' });
    return null;
  }
  try {
    if (isSvgFile(file)) return await importSvg(file);
    if (isPictureFile(file)) return await importPicture(file);
    toast('Use an SVG, PNG, JPG or WebP file.', { kind: 'error' });
  } catch {
    toast('That file could not be read. Try another one.', { kind: 'error' });
  }
  return null;
}

async function importPicture(file: File): Promise<string> {
  const t = await trace();
  // Kept as the pixels it is traced at, then traced from that very file, so a project loads the
  // same outline.
  const data = pngOf(await t.loadFileToImage(file));
  const src: LogoSource = { type: 'image', data };
  const key = keyOf(src);
  if (!sources.has(key)) sources.set(key, src);
  return key;
}

async function importSvg(file: File): Promise<string | null> {
  const { describeSvg, parseSvg } = await trace();
  const svg = flattenSvgStyles(await file.text());
  const read = describeSvg(svg);
  // One colour: no part gets a swatch, and the reader's word on filaments is left out.
  const parts: SvgImportPart[] = read.parts.map(({ index, kind, strokeWidth, why }) => ({
    index,
    kind,
    ...(strokeWidth !== undefined ? { strokeWidth } : {}),
    ...(why ? { why } : {}),
  }));
  const issues = parts.length ? [] : read.issues;
  const modesOf = (choices: Record<number, SvgImportChoice>) => {
    const out: Record<string, 'fill' | 'outline' | 'off'> = {};
    for (const p of parts) out[String(p.index)] = choices[p.index]?.mode ?? 'off';
    return out;
  };
  const preview = (choices: Record<number, SvgImportChoice>): SvgImportTrace | null => {
    try {
      const shapes = svgShapes(parseSvg, svg, modesOf(choices));
      if (!shapes.length) return null;
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const isl of shapes)
        for (const [x, y] of isl[0] ?? []) {
          x0 = Math.min(x0, x);
          x1 = Math.max(x1, x);
          y0 = Math.min(y0, y);
          y1 = Math.max(y1, y);
        }
      const k = 1 / Math.max(x1 - x0, y1 - y0, 1e-9);
      const unit = shapes.map((isl) => isl.map((r) => r.map(([x, y]) => [(x - (x0 + x1) / 2) * k, (y - (y0 + y1) / 2) * k] as [number, number])));
      return { viewBox: '-0.55 -0.55 1.1 1.1', paths: [{ d: logoPath(unit), fill: themeColor('--text', '#e6ebf2') }], summary: 'Prints in one colour.' };
    } catch {
      return null;
    }
  };
  const choices = await openSvgImport({ svgText: svg, name: file.name, parts, issues, thinAt: 'ornament size', trace: preview });
  if (!choices) return null;
  const src: LogoSource = { type: 'svg', data: svg, parts: modesOf(choices) };
  if (!svgShapes(parseSvg, svg, src.parts!).length) {
    toast('Nothing in that file prints as a shape. Try another SVG.', { kind: 'error' });
    return null;
  }
  const key = keyOf(src);
  if (!sources.has(key)) sources.set(key, src);
  return key;
}

// ---- a project file ----------------------------------------------------------------------------

/** Every logo the settings place (on a bauble, a flat ornament and the Family ring), by key: what a
 *  project file must carry for them, JSON-safe. A key nothing here knows is left out. */
export function logoAssetsOf(s: Pick<OrnamentSettings, 'symbols' | 'flatSymbols'> & Partial<Pick<OrnamentSettings, 'ringSymbols'>>): Record<string, LogoSource> {
  const out: Record<string, LogoSource> = {};
  for (const item of [...s.symbols, ...s.flatSymbols, ...(s.ringSymbols ?? [])]) {
    if (!isLogoId(item.id)) continue;
    const key = logoKeyOf(item.id);
    const src = sources.get(key);
    if (src && !out[key]) out[key] = { type: src.type, data: src.data, ...(src.parts ? { parts: { ...src.parts } } : {}) };
  }
  return out;
}

const KEY = /^[0-9a-f]{6,32}$/;
const PICTURE_URL = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/;

/** One saved source, checked; null when it is not one. */
function cleanSource(v: unknown): LogoSource | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  if (typeof o.data !== 'string' || o.data.length > MAX_BYTES * 1.4) return null;
  if (o.type === 'image') return PICTURE_URL.test(o.data) ? { type: 'image', data: o.data } : null;
  if (o.type !== 'svg' || !/<svg[\s>]/i.test(o.data)) return null;
  const parts: Record<string, 'fill' | 'outline' | 'off'> = {};
  if (o.parts && typeof o.parts === 'object')
    for (const [i, mode] of Object.entries(o.parts as Record<string, unknown>))
      if (/^\d+$/.test(i) && (mode === 'fill' || mode === 'outline' || mode === 'off')) parts[i] = mode;
  return { type: 'svg', data: o.data, parts };
}

/**
 * The logos a project file carried (`logoAssetsOf`'s shape), put back under their keys. Anything
 * that is not one is skipped; this never throws. Each is traced by the first build that places it
 * (`logoReady`, which the build waits on), in the look its item asks for.
 */
export async function restoreLogoAssets(assets: unknown): Promise<void> {
  if (!assets || typeof assets !== 'object' || Array.isArray(assets)) return;
  let any = false;
  for (const [key, v] of Object.entries(assets as Record<string, unknown>)) {
    try {
      const src = KEY.test(key) ? cleanSource(v) : null;
      if (!src) continue;
      sources.set(key, src);
      // A look traced before under this key (a source loaded again) is traced again from it.
      for (const k of [...traces.keys()]) if (k.startsWith(`logo:${key}|`)) {
        traces.delete(k);
        finished.delete(k);
      }
      pictures.delete(key);
      any = true;
    } catch {
      // Skipped: a bad entry never stops the rest.
    }
  }
  if (any) notify();
}

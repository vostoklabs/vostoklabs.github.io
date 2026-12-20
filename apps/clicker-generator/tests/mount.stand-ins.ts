/*
  What tests/mount.test.mjs gives the clicker in place of the modules node cannot run.

  Each export stands in for one the real mount.ts (or ui/modelMode.ts) imports, under the same
  name: the WebGL viewer, the sidebars, the image tracer, the wizard, the 3MF writer, the paid and
  host seams. They do the least that keeps the app's own logic honest, and they say what happened
  to them in `seen`, so a scenario can ask what is on screen, what was written, and what the cover
  shows. `knobs` are the conditions a scenario sets up: a font that loads slowly, a trace that
  throws, a cover that takes time to draw.

  A trace names itself: its first ring's first point carries an index into `traces`, which the
  test's worker reads back, so a built part is named after the design it came from
  ("built:image:cc=4|w=40|st=0") and a check can say exactly which build reached the file.
*/
import type { ClickerPart, RegionSet } from '../src/types';

/** What the stand-ins saw, for the scenarios to read back. */
export const seen = {
  /** The parts the viewer was last given: what is on screen. */
  screen: [] as ClickerPart[],
  /** Whether the viewer was told to keep its camera where it was when it was last given parts. */
  keptCamera: undefined as boolean | undefined,
  /** Every 3MF the browser path wrote: its parts, its file name and its options (cover, credit). */
  downloads: [] as { parts: ClickerPart[]; name: string; opts: Record<string, unknown> }[],
  /** Every 3MF made in memory for a desktop host: its parts and options. */
  built: [] as { parts: ClickerPart[]; opts: Record<string, unknown> }[],
  /** The parts of every OBJ made for the MakerLab host. */
  objs: [] as ClickerPart[][],
  /** …and what each was told about the design (whose shape it is). */
  objOpts: [] as Record<string, unknown>[],
  /** What each cover drawing shows: the name of the part on screen when the picture was taken. */
  covers: [] as string[],
  /** createUi's callbacks: the controls a scenario presses. */
  ui: null as any,
  /** The state the sidebars were last asked to show. */
  state: null as any,
  /** createModelPanel's options: Model mode's own controls. */
  modelPanel: null as any,
  /** createDesignView's options: what a drag on the Design view calls. */
  designView: null as any,
  /** What the Design view was last asked to draw. */
  designInput: null as any,
  /** The switch the viewer was last told to outline, or null. */
  switchMark: null as null | { x: number; y: number; z: number; rotation: number },
  /** Every other file the browser path saved (a project, a render): what was in it, and its name. */
  files: [] as { data: unknown; name: string }[],
  /** Every artifact set handed to the MakerLab host. */
  sdkExports: [] as any[],
  /** The seams handed to the paid panel, in the MakerWorld build. */
  pro: null as any,
  /** Every colour picker the app opened: where, on which colour, offering what, and its handlers. */
  popovers: [] as { x: number; y: number; hex: string; options: number[][]; handlers: { onSelect(hex: string): void; onClose?(): void } }[],
  /** The viewer's part-pick handler: what a click on the model calls. */
  partPick: null as null | ((index: number | null, x: number, y: number, shift: boolean) => void),
  /** The options the picture window was opened with, every time it was opened. */
  wizards: [] as any[],
  /** The options the image tracer was called with, every time it traced. */
  imageTraces: [] as any[],
  /** Every time the colour finder was asked for a picture's colours: how, and how finely. */
  colourFinds: [] as { removeBg: boolean; detail: number; picture?: any }[],
};

/** The colours the finder gives the picture, by detail (the last one answers every detail past
 *  it), biggest first: four at detail 0, and one more at detail 1, as shaded art splits. */
const PICTURE_COLOURS = [
  [{ rgb: [20, 20, 20], coverage: 0.4 }, { rgb: [240, 240, 240], coverage: 0.3 }, { rgb: [200, 30, 40], coverage: 0.2 }, { rgb: [190, 40, 50], coverage: 0.1 }],
  [{ rgb: [20, 20, 20], coverage: 0.38 }, { rgb: [240, 240, 240], coverage: 0.3 }, { rgb: [200, 30, 40], coverage: 0.18 }, { rgb: [190, 40, 50], coverage: 0.1 }, { rgb: [30, 120, 60], coverage: 0.04 }],
];

/** The conditions a scenario sets up. `reset()` puts them back. */
export const knobs = {
  /** The MakerWorld build, connected to its host. Read when the app mounts. */
  makerlab: false,
  /** How long a cover takes to draw, ms. The picture is taken when it is done, as a viewer that
   *  waited for a frame would take it. */
  coverMs: 0,
  /** A message for the image tracer, or the SVG reader, to throw. */
  imageTraceThrows: null as string | null,
  svgTraceThrows: null as string | null,
  /** How long a face takes to load, ms, by id; faces that fail to load; faces already loaded. */
  fontMs: {} as Record<string, number>,
  fontFails: new Set<string>(),
  fontsLoaded: new Set<string>(),
  /** Faces that cannot write the text typed into them. */
  cantWrite: new Set<string>(),
  /** What the MakerLab host answers an export with. */
  sdkAnswer: { success: true, format: '3mf' } as Record<string, unknown>,
  /** The colours the colour finder finds in the picture, by detail. */
  pictureColours: PICTURE_COLOURS as { rgb: [number, number, number]; coverage: number }[][],
  /** What the picture window confirms was taken out of the picture; null = the edits it opened
   *  with, untouched. */
  wizardEdits: null as unknown[] | null,
  /** What the picture window confirms as the crop, boxed; null = the crop it opened with. */
  wizardCrop: null as { crop: unknown } | null,
  /** The colours the picture window confirms and the filament each prints in; null = none (the
   *  result then carries no mapping, as the stand-in always did). */
  wizardMapping: null as { colors: { rgb: number[]; group: number }[]; filaments: number[][] } | null,
};

/** Every trace made, so the worker can name a build after the design it came from. */
export const traces: string[] = [];

export function reset() {
  seen.screen = [];
  seen.keptCamera = undefined;
  seen.downloads.length = 0;
  seen.built.length = 0;
  seen.objs.length = 0;
  seen.objOpts.length = 0;
  seen.covers.length = 0;
  seen.ui = null;
  seen.state = null;
  seen.modelPanel = null;
  seen.designInput = null;
  seen.switchMark = null;
  seen.files.length = 0;
  seen.sdkExports.length = 0;
  seen.pro = null;
  seen.popovers.length = 0;
  seen.partPick = null;
  seen.wizards.length = 0;
  seen.imageTraces.length = 0;
  seen.colourFinds.length = 0;
  knobs.pictureColours = PICTURE_COLOURS as typeof knobs.pictureColours;
  knobs.wizardEdits = null;
  knobs.wizardCrop = null;
  knobs.wizardMapping = null;
  Object.assign(knobs, { makerlab: false, coverMs: 0, imageTraceThrows: null, svgTraceThrows: null, fontMs: {}, sdkAnswer: { success: true, format: '3mf' } });
  knobs.fontFails = new Set();
  knobs.fontsLoaded = new Set(['helvetiker-regular', 'helvetiker-bold']);
  knobs.cantWrite = new Set();
  traces.length = 0;
}
reset();

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const noop = () => {};
/** An object whose every method does nothing, apart from the ones given. */
const quiet = <T extends object>(own: T): T & Record<string, any> =>
  new Proxy(own as T & Record<string, any>, { get: (t, p) => (p in t ? t[p as string] : noop) });

/** A trace of `describe`: one region, one ring, whose first point names it. */
function traced(describe: string): RegionSet {
  const id = traces.push(describe) - 1;
  return {
    regions: [{ quantRgb: [10, 20, 30], coverage: 1, components: [{ rings: [[[id, 0], [1, 0], [0, 1]]], coverage: 1 }] }],
    outline: [[[id, 0], [1, 0], [0, 1]]],
    aspect: 1,
  } as unknown as RegionSet;
}

/* ------------------------------------------------- virtual:makerlab, virtual:pro-pack */

export let MAKERLAB = false;
/** Called by the scenarios before mounting: `MAKERLAB` is read when the app mounts. */
export function setMakerlab(on: boolean) {
  MAKERLAB = on;
}
export const SELLER_PACK = 'seller_pack';
export const ensureAccess = async () => false;
export const initMakerlab = async () => null;
export const isEmbedded = () => knobs.makerlab;
export const isReady = () => knobs.makerlab;
export const can = () => knobs.makerlab;
export const needsUpdate = () => false;
export async function sdkExport(options: any) {
  seen.sdkExports.push(options);
  return knobs.sdkAnswer;
}
export const isExportCancelled = (o: any) => o?.errorCode === 'EXPORT_USER_CANCELLED' || o?.code === 'EXPORT_USER_CANCELLED';
export const sdkToast = async () => {};
export function mountProFeatures(deps: any) {
  seen.pro = deps;
  return { refresh() {}, gateShape: async () => false, destroy() {}, afterExport() {}, paramsPatch: () => ({}) };
}
export const openShapeEditor = async () => null;

/* ------------------------------------------------------------- viewer/viewer, plates */

export function createViewer() {
  return quiet({
    setParts(parts: ClickerPart[], keepCamera?: boolean) {
      seen.screen = parts;
      seen.keptCamera = keepCamera;
    },
    async renderCoverPng() {
      if (knobs.coverMs) await wait(knobs.coverMs);
      const shows = seen.screen[0]?.name ?? '';
      seen.covers.push(shows);
      return new TextEncoder().encode(shows);
    },
    renderThumbnail: () => null,
    setSwitchMark(m: typeof seen.switchMark) {
      seen.switchMark = m;
    },
    renderToPng: async () => null,
    onPartPick(fn: typeof seen.partPick) {
      seen.partPick = fn;
    },
  });
}
export const mountPlatePicker = () => quiet({ root: { hidden: false } });

/* ------------------------------------------------------- the sidebars and Model mode's panel */

export function createUi(_left: unknown, _right: unknown, _status: unknown, callbacks: any) {
  seen.ui = callbacks;
  return quiet({
    update(state: any) {
      seen.state = state;
    },
    showColorPopoverAt(x: number, y: number, hex: string, options: number[][], handlers: (typeof seen.popovers)[number]['handlers']) {
      seen.popovers.push({ x, y, hex, options, handlers });
    },
  });
}
export function createModelPanel(options: any) {
  seen.modelPanel = options;
  return quiet({ right: quiet({}), parts: { cut: quiet({}), model: quiet({}), colours: quiet({}) } });
}
/** The Design view draws SVG on the stage; a scenario reaches its edits through `seen.designView`. */
export function createDesignView(options: any) {
  seen.designView = options;
  return quiet({
    render(input: unknown) {
      seen.designInput = input;
    },
  });
}

/* ------------------------------------------------------------ @vostok/trace, the wizard */

export async function loadFileToImage() {
  return { width: 4, height: 4, data: new Uint8ClampedArray(64) };
}
export function processImage(_image: unknown, colorCount: number, options?: unknown) {
  seen.imageTraces.push(options);
  if (knobs.imageTraceThrows) throw new Error(knobs.imageTraceThrows);
  return traced(`image:cc=${colorCount}`);
}
export function parseSvg(text: string) {
  if (knobs.svgTraceThrows) throw new Error(knobs.svgTraceThrows);
  return traced(`svg:${text}`);
}
/* The colour finder is scripted (`knobs.pictureColours`); how its colours merge is the tracer's
   own code, so a scenario sees the groups the app would make. */
export function findColours(_image: unknown, removeBg: boolean, picture: unknown, detail = 0) {
  seen.colourFinds.push({ removeBg, detail, picture });
  const lists = knobs.pictureColours;
  return lists[Math.min(detail, lists.length - 1)].map((c) => ({ rgb: [...c.rgb], coverage: c.coverage }));
}
export { closestPairMapping } from '../../../packages/trace/src/pipeline';
export { DETAIL_MAX, LIST_MAX } from '../../../packages/trace/src/colours';
/* A saved project's edits are read by the tracer's own cleaner. */
export { cleanCropBox, cleanPictureEdits } from '../../../packages/trace/src/edits';
/* …and its picture window sliders over the tracer's own defaults. */
export { DEFAULT_PREPROCESS } from '../../../packages/trace/src/types';
export function runWizard(options: any) {
  seen.wizards.push(options);
  options.onComplete({
    adjusted: options.baseImage,
    preprocess: { keepBackground: false },
    colorCount: 4,
    smoothing: 0.1,
    colorMode: 'normal',
    limitedColors: [],
    paletteOverrides: [],
    pictureEdits: knobs.wizardEdits ?? options.initialEdits ?? [],
    pictureCrop: knobs.wizardCrop ? knobs.wizardCrop.crop : options.initialCrop ?? null,
    ...(knobs.wizardMapping ? { mappedColors: knobs.wizardMapping.colors, mappedFilaments: knobs.wizardMapping.filaments } : {}),
  });
}
export async function openSvgPreview() {
  return { options: {} };
}

/* ----------------------------------------------------------------- the writers */

export function clickerThreeMF(parts: ClickerPart[], opts: Record<string, unknown> = {}) {
  seen.built.push({ parts, opts });
  return new Uint8Array(0);
}
export function downloadClickerThreeMF(parts: ClickerPart[], name: string, opts: Record<string, unknown> = {}) {
  seen.downloads.push({ parts, name, opts });
}
/** The print settings handed to the MakerLab host with an OBJ; nothing here reads them. */
export const CLICKER_HOST_PRINT: Record<string, string> = {};
export function clickerObjPlates(parts: ClickerPart[], opts: Record<string, unknown> = {}) {
  seen.objs.push(parts);
  seen.objOpts.push(opts);
  return { objs: [''], mtl: '' };
}
export const textToArrayBuffer = () => new ArrayBuffer(0);
export function downloadFile(data: unknown, name: string) {
  seen.files.push({ data, name });
}
export const assemblyMinZ = () => 0;
export const groupBBox = () => ({ minX: 0, maxX: 10, minY: 0, maxY: 10 });
export const plateWarnings = () => [] as string[];

/* ----------------------------------------------- shapes, samples, letters, icons */

export const allShapes = () => [];
export const findShape = () => null;
export const loadPackShapes = async () => {};
export const SAMPLES = [{ name: 'Vostok Labs', src: 'sample.png', load: loadFileToImage }];
export const SVG_SAMPLES: { name: string; src: string }[] = [];
export const LUCIDE_ICONS = [{ name: 'circle', node: [] }];
export const buildSvg = () => '<svg/>';

export const currentFontIdOf = (id: string) => id;
export const fontOptions = () => [
  { id: 'helvetiker-regular', name: 'Standard' },
  { id: 'pacifico', name: 'Pacifico' },
  { id: 'gothic-a1', name: 'Gothic A1' },
];
export const alphabetOf = () => 'Korean';
export const fontWritesText = (id: string) => !knobs.cantWrite.has(id);
export const facesThatWrite = () => fontOptions().map((f) => f.id).filter((id) => !knobs.cantWrite.has(id));
/** As the real one: false when the face cannot be had, and the trace then falls back. */
export async function ensureFont(id: string) {
  if (knobs.fontMs[id]) await wait(knobs.fontMs[id]);
  if (knobs.fontFails.has(id)) return false;
  knobs.fontsLoaded.add(id);
  return true;
}
/** As the real one, a face that is not loaded yet draws as Standard. */
export function parseLetter(text: string, fontId: string) {
  const face = knobs.fontsLoaded.has(fontId) ? fontId : 'helvetiker-regular';
  return { ...traced(`text:${text}:font=${face}`), sizeMul: 1 };
}
export function parseBlockChain(_slots: unknown, fontId: string) {
  return traced(`blocks:font=${fontId}`);
}
export const importFontFile = async () => ({ fonts: [], failed: [] });

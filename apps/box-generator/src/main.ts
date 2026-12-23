import '@vostok/ui-kit/styles.css';
import '@vostok/plates/plates.css';
import '@vostok/fonts/fonts.css';
import '@vostok/layout/ui.css';
import './style.css';

import {
  appShell,
  assertExportable,
  buildLoop,
  busyChip,
  button,
  buttonRow,
  compactFontChooser,
  compactItemStrip,
  dialog,
  divider,
  effectiveMotion,
  el,
  FILAMENTS,
  generatorHeader,
  historyControls,
  iconButton,
  ICONS,
  lengthUnits,
  licenseAfterExport,
  markProject,
  nudgePad,
  openImageEditor,
  openLaunchedProject,
  openSvgImport,
  paletteRow,
  panelCredit,
  previewBar,
  projectFileName,
  readProjectFile,
  section,
  segmentedControl,
  settingsRail,
  sidebarFooter,
  sliderRow,
  stageHelp,
  stageHeader,
  stageValueBox,
  emptyState,
  stageStatus,
  stepperRow,
  syncControls,
  textareaField,
  themeColor,
  themeColorHex,
  toast,
  toggleSwitch,
  topbarLinks,
  undoHistory,
  uploadCta,
  workerClient,
  type Diagnostic,
  type ImageEditorState,
  type ProjectShape,
  type SliderRowHandle,
  type SvgImportChoice,
  type SvgImportTrace,
} from '@vostok/ui-kit';
import { compactSymbolChooser } from '@vostok/ui-kit/symbol-compact';
import { NO_PATTERN, patternChooser } from '@vostok/patterns/ui';
import { BRAND } from '@vostok/brand';
import { createViewer, type ViewerPart } from '@vostok/viewer';
import { sizeArrows } from '@vostok/viewer/size-arrows';
import { creasedSurface } from '@vostok/viewer/surface';
import { mountPlatePicker, plateSize, loadPlateChoice } from '@vostok/plates';
import { downloadThreeMF, downloadFile, type ExportPart } from '@vostok/export';
import { FONTS, toPickerFont, fontSupportsText, importFontFiles } from '@vostok/fonts';
import { describeSvg, parseSvg, type SvgPartChoice } from '@vostok/trace/svg';
import { closestPairMapping, DEFAULT_PREPROCESS, findColours, loadFileToImage, preprocessImage, processImage, type RgbaImage, type TraceFrame } from '@vostok/trace';
import { applyEditorEdits, openingColours, pictureLongSideMm, pictureMarkAt, pictureViewOf, sizeAsksForTrace, type PictureView } from './lid-picture';
import { bboxOf, islandsFromContours, mapShapes } from '@vostok/shapes';

import { applyTransformToPoint, evaluateArticulation, evaluateLidHint, undoTransformOnPoint } from './geometry/kinematics';
import { BOX_STYLES, bottomPatternArea, decorFaceSize, DROP_LID, pocketSleeveClear, resolveSpec, styleMeta } from './geometry/spec';
import type {
  ArticulationGroupId,
  BoxArticulation,
  BoxBuildInput,
  BoxBuildOutput,
  BoxDiagnostic,
  BoxPartMesh,
  BoxStyleId,
  DecorFinish,
  DimMode,
  FitMode,
  PoseMode,
} from './geometry/types';
import { buildLidDecoration, buildLidItem } from './artwork';
import { CHANGELOG } from './changelog';
import { cloneLidItem, lidItemLabel, lidItemTitle, makeLidItem, MAX_LID_ITEMS, OUTLINE_MAX, OUTLINE_MIN, resetLidItemSettings, TEXT_BOLD_MAX, TEXT_BOLD_MIN } from './lid-items';
import { faceScreenView, ITEM_SCALE_RANGE, OFFSET_MAX, ROTATE_RANGE, TEXT_SIZE_RANGE, type FaceView, type Placement } from './lid-box';
import { createLidView, type LidScene } from './lid-view';
import { lookPicture, plaquePicture, type ItemLook } from './look-tiles';
import { PRINT_BAND, patternDefFor, patternLineOf, type PatternLine } from './pattern-fill';
import { showcaseLook } from './showcase';
import {
  coerceSettings,
  defaultSettings,
  PATTERN_LINE_MAX,
  PATTERN_SHIFT_MAX,
  serializeSettings,
  type BoxSettings,
  type ColorMode,
  type LidItem,
  type LidItemKind,
  type PatternPlace,
  type PlaqueMode,
  type SavedArtLayer,
} from './state';
import { createDividersPanel } from './dividers-panel';
import { travelNearest } from './lidDrag';
import { PART_CREASE, styleTileDirection, styleTileParts } from './tiles';
import { GUIDED_PALETTE, isOnboardingDismissed, openOnboarding, type OnboardingHost } from './onboarding';

// ---------------------------------------------------------------------------
// 1. STATE & HELPERS
// ---------------------------------------------------------------------------
let settings: BoxSettings = defaultSettings();
/** The lid element whose input and settings are on screen. */
let selectedId: string | null = settings.lidItems[settings.lidItems.length - 1]?.id ?? null;
const selectedItem = (): LidItem | null => settings.lidItems.find((i) => i.id === selectedId) ?? null;
const selectLast = () => {
  selectedId = settings.lidItems[settings.lidItems.length - 1]?.id ?? null;
};
/** The picture behind a traced lid element, kept while the page is open so it can be edited
 *  again. It is not saved with a project: a loaded design has the traced shapes only. */
interface LoadedPicture {
  image: RgbaImage;
  state: ImageEditorState | null;
  /** The longest side, mm, the picture was last traced for. */
  tracedMm?: number;
}
const loadedPictures = new Map<string, LoadedPicture>();
/** The wait before a picture is traced again for a new size (see `traceForNewSize`). */
let sizeTrace = 0;
let userEditedSize = false;
/** The customer changed a color, the pattern, the dividers or what is on the lid: from then on
 *  another box type keeps their look instead of opening with its own. */
let userEditedLook = false;
const touchLook = () => {
  userEditedLook = true;
};
/** The pattern finish that coloring by height replaced with carved, given back on leaving it. */
let finishesBeforeLayers: { pattern: DecorFinish } | null = null;
let syncing = false;

// Smooth Closed <-> Open 3D articulation state (zero CSG rebuilds)
let currentT = settings.pose === 'open' ? 1 : 0;
let targetT = currentT;
let lastFrameMs = 0;
let activeArticulation: BoxArticulation | null = null;

/** The lid while the customer holds it: which group, and the point of it under the pointer as
 *  it lies in the closed box. */
interface LidGrab {
  pointerId: number;
  group: ArticulationGroupId;
  local: [number, number, number];
  x: number;
  y: number;
  at: number;
  moved: boolean;
}
let lidGrab: LidGrab | null = null;
/** The Dividers tab opened a closed box to show its inside: it closes again on the way to another
 *  tab, unless the customer has set the lid themself since. */
let openedForDividers = false;
/** Lid design: the closed box from the top, its lid's elements picked, moved, resized and turned
 *  on it. On while the Top view is on a box with a lid face. */
let lidShown = false;
/** Sections 2D layout editor (pegboard divider mode) is open over the stage. */
let sectionsShown = false;
/** The camera preset last asked for. */
let camAngle: 'iso' | 'top' = 'iso';
/** The pose the box had when Lid design shut it, given back on leaving. */
let poseBefore: PoseMode | null = null;
/** Whether the view's own controls were on before Lid design locked it. */
let controlsBefore: { enabled: boolean } | null = null;
/** Everything the rail's `onChange` reaches exists: it fires once while the rail is built. */
let railReady = false;

// The hint that the box opens: the lid hops a little. Once soon after the box first shows, then
// twice more, further apart, for as long as the box has only ever sat closed. A customer who
// has opened it is not told again.
/** How long the box sits closed and untouched before each hop, ms. */
const HINT_WAITS = [1600, 20000, 45000];
let hintsShown = 0;
/** When the next hop is due, and when the one under way began; 0 for neither. */
let hintDue = 0;
let hintStart = 0;
/** The customer has seen the box open. */
let lidKnown = false;
/** The customer is turning or zooming the view. */
let viewHeld = false;

// The style tiles: what each was last drawn from, and the pass that is drawing them.
const tileDrawnFrom = new Map<BoxStyleId, string>();
let tilesTimer = 0;
let tilesPass = 0;
/** Steps the travel is sampled at to find the pointer on it. */
const PATH_STEPS = 96;
/** How much quicker than the Open button's own pace a held lid catches up with the hand. */
const HAND_PACE = 3;
/** How far along its travel a dragged lid has to be let go to finish the move. */
const LID_COMMIT = 0.15;

const PROJECT_FILE: ProjectShape = {
  app: 'box-generator',
  keys: ['style', 'length', 'width'] satisfies (keyof BoxSettings)[],
  // Its own file type, which the installed app opens on a double-click. The same as
  // "projectFile" in generators.json, which the site's manifest declares it from.
  fileType: 'vlbox',
};

const SIZES_KEY = 'box-generator-sizes';
const readSizesPref = () => {
  try {
    return localStorage.getItem(SIZES_KEY) !== 'off';
  } catch {
    return true;
  }
};
const writeSizesPref = (on: boolean) => {
  try {
    localStorage.setItem(SIZES_KEY, on ? 'on' : 'off');
  } catch {
    /* ignore storage errors in private/embedded contexts */
  }
};
let showSizes = readSizesPref();

const units = lengthUnits({ storageKey: 'box-generator-units' });
const unitSwitch = units.unitSwitch({ label: 'Units' });
units.onChange(() => {
  refreshUnitDisplays();
  if (loop.latest) updateStatusLine(loop.latest);
  paintArrows();
  dividersPanel.paint();
});

const clampNum = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

const hexToRgb = (hex: string): [number, number, number] => {
  const clean = hex.replace('#', '');
  const n = parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

const rgbToHex = ([r, g, b]: readonly [number, number, number]): string =>
  '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');

function toDiagnostics(list: BoxDiagnostic[]): Diagnostic[] {
  return list.map((d) => ({
    level: d.severity,
    message: d.message,
    ...(d.fix ? { fix: d.fix } : {}),
  }));
}

/** What refuses a download: everything that will not print, except a box bigger than the plate.
 *  That one stays red on the stage and is asked about at the download, not refused. */
function blocking(list: BoxDiagnostic[]): Diagnostic[] {
  return toDiagnostics(list.filter((d) => !d.oversize));
}

/** Ask before a download the plate cannot hold. Resolves true when the customer goes ahead. */
function askOversize(print: readonly [number, number], plate: readonly [number, number]): Promise<boolean> {
  const size = (wd: readonly [number, number]) => `${Math.round(wd[0])} × ${Math.round(wd[1])} mm`;
  return new Promise((resolve) => {
    let go = false;
    dialog({
      title: 'Too big for the plate',
      content: `The print is ${size(print)} and the plate is ${size(plate)}, so it will not fit as it is.`,
      actions: [
        { label: 'Cancel' },
        { label: 'Download anyway', primary: true, onClick: () => void (go = true) },
      ],
      onClose: () => resolve(go),
    });
  });
}

function toViewerParts(parts: BoxPartMesh[], useLayers: boolean): ViewerPart[] {
  return parts.map((p) => ({
    name: p.name,
    positions: p.vertProperties,
    indices: p.triVerts,
    color: hexToRgb(p.color),
    surface: creasedSurface(p.vertProperties, p.triVerts, { creaseDeg: PART_CREASE }),
    ...(useLayers ? { layer: p.groupId } : {}),
  }));
}

/**
 * The box as the file writers take it. With `objectPerPiece`, each piece that prints apart (the
 * body, a lid or a sleeve, with whatever is laid into it) is an object of its own in the slicer,
 * named as the piece is. A box whose lid prints in place on its hinge stays one object, so the
 * slicer cannot pull the hinge apart.
 */
function toExportParts(parts: BoxPartMesh[], objectPerPiece = false): ExportPart[] {
  const pieceName = new Map(parts.filter((p) => p.id === p.groupId).map((p) => [p.groupId, p.name]));
  const split = objectPerPiece && pieceName.size > 1;
  return parts.map((p) => ({
    name: p.name,
    positions: p.vertProperties,
    indices: p.triVerts,
    color: hexToRgb(p.color),
    ...(split ? { group: pieceName.get(p.groupId) ?? p.groupId } : {}),
    // The box counts its plates from 0, the file from 1 (read as 0 and 1, both went on plate 1).
    ...(p.plate !== undefined ? { plate: p.plate + 1 } : {}),
  }));
}

function formatTriple(l: number, w: number, h: number): string {
  const bare = (v: number) => units.format(v).replace(/\s*(mm|in)$/, '');
  return `${bare(l)}×${bare(w)}×${bare(h)}`;
}

function sizeBoundsFor(style: BoxStyleId, dimMode: DimMode) {
  const m = styleMeta(style);
  const w = clampNum(settings.wall, m.limits.minWall, m.limits.maxWall);
  const floorT = Math.max(1.4, Math.min(w, 2.4));
  let addL = 0;
  let addW = 0;
  let addH = 0;

  if (dimMode === 'outside') {
    if (style === 'open-top') {
      addL = 2 * w;
      addW = 2 * w;
      addH = floorT;
    } else if (style === 'simple-lid') {
      addL = 2 * w;
      addW = 2 * w;
      addH = floorT + 2.0;
    } else if (style === 'drop-lid') {
      addL = 2 * w;
      addW = 2 * w;
      addH = floorT + DROP_LID.drop + DROP_LID.top;
    } else if (style === 'slide-lid-rail') {
      addL = 2 * w;
      addW = 2 * w;
      addH = floorT + 2.5;
    } else if (style === 'slide-lid-edc') {
      const edcBottom = Math.max(1.0, Math.min(w, 1.6));
      addL = 2 * (w + 2.0);
      addW = 2 * (w + 2.0);
      addH = edcBottom + 1.2;
    } else if (style === 'slide-body-round') {
      const clear = pocketSleeveClear(0);
      addL = 23 + w + clear;
      addW = 3 + 2 * (w + clear);
      addH = 2 + w + clear;
    } else if (style === 'slide-body-squared') {
      const sleeveWall = Math.max(1.5, Math.min(w, 2.4));
      addL = 17.2;
      addW = 5.6 + 2 * (sleeveWall + 0.2);
      addH = 1.5 + sleeveWall + 0.2;
    } else if (m.isPip) {
      addL = 2 * w;
      addW = 2 * w;
    }
  }

  const minHalf = style === 'pip-rugged' ? 11 : 8;
  return {
    minL: Math.round(m.limits.minInnerL + addL),
    maxL: Math.round(m.limits.maxInnerL + addL),
    minW: Math.round(m.limits.minInnerW + addW),
    maxW: Math.round(m.limits.maxInnerW + addW),
    minH: Math.round((m.limits.minInnerH + addH) * 2) / 2,
    maxH: Math.round((m.limits.maxInnerH + addH) * 2) / 2,
    minWall: m.limits.minWall,
    maxWall: m.limits.maxWall,
    minHalf,
  };
}

/** The colouring in use. A box with no lid has nothing to colour apart, nor a face to show a
 *  second colour through. */
function colorModeOf(s: BoxSettings): ColorMode {
  return styleMeta(s.style).hasLid ? s.colorMode : 'one';
}

/** The colours a build takes, from the colouring in use. */
function partColorsOf(s: BoxSettings): Pick<BoxBuildInput, 'bodyColor' | 'lidColor' | 'latchColor' | 'colorLayers'> {
  const mode = colorModeOf(s);
  const apart = mode === 'parts';
  return {
    bodyColor: s.bodyColor,
    lidColor: apart ? s.lidColor : s.bodyColor,
    latchColor: apart ? s.latchColor : s.bodyColor,
    colorLayers: mode === 'layers' ? { color: s.layerColor } : null,
  };
}

function buildInputOf(
  s: BoxSettings,
  poseOverride?: PoseMode,
  watermark = false,
  forExport = false,
): BoxBuildInput {
  const [plateWidth, plateDepth] = plateSize(loadPlateChoice());
  return {
    style: s.style,
    dimMode: s.dimMode,
    length: s.length,
    width: s.width,
    height: s.height,
    baseHeight: s.baseHeight,
    lidHeight: s.lidHeight,
    wall: s.wall,
    cornerRadius: s.cornerRadius,
    fit: s.fit,
    cols: s.cols,
    rows: s.rows,
    dividerLayout: s.dividerLayout,
    dividerHeightRatio: s.dividerHeightRatio,
    floorScoop: s.floorScoop,
    grips: s.grips,
    tread: s.tread,
    badgeRecess: s.badgeRecess,
    latchCount: s.latchCount,
    lidFaceUp: s.lidFaceUp,
    pose: poseOverride ?? s.pose,
    ...partColorsOf(s),
    plateWidth,
    plateDepth,
    decoration: null,
    watermark,
    forExport,
  };
}

// ---------------------------------------------------------------------------
// 2. WORKER, ARTICULATION & BUILD LOOP
// ---------------------------------------------------------------------------
interface BuiltState {
  seq: number;
  input: BoxBuildInput;
  output: BoxBuildOutput;
  diagnostics: Diagnostic[];
}

/** Monotonic edit counter so an in-flight build that finishes after a newer edit (e.g. removing
 *  a newly added text) never paints its stale mesh onto the stage. */
let buildSeq = 0;

const worker = workerClient<BoxBuildInput, BoxBuildOutput>(
  () => new Worker(new URL('./geometry/worker.ts', import.meta.url), { type: 'module' }),
);

let refitNext = true;
const busy = busyChip({ defaultText: 'Building…', delay: 250 });

function resetLayers() {
  for (const name of ['body', 'lid', 'latch'] as const) {
    const g = viewer.layer(name);
    g.position.set(0, 0, 0);
    g.quaternion.set(0, 0, 0, 1);
  }
}

function applyPoseAt(t: number) {
  resetLayers();
  if (!activeArticulation) return;
  const transforms = evaluateArticulation(activeArticulation, t);
  for (const [groupId, tf] of transforms) {
    const g = viewer.layer(groupId);
    g.position.set(tf.position[0], tf.position[1], tf.position[2]);
    g.quaternion.set(tf.quaternion[0], tf.quaternion[1], tf.quaternion[2], tf.quaternion[3]);
  }
}

function ensureLidVisible() {
  const m = styleMeta(settings.style);
  if (!m.hasLid) return;
  if (settings.pose === 'print') {
    settings.pose = 'closed';
    currentT = 0;
    targetT = 0;
    poseBar.setValue('closed');
    return;
  }
  if (settings.pose === 'open' && m.isPip) {
    settings.pose = 'closed';
    poseBar.setValue('closed');
    targetT = 0;
    if (effectiveMotion() === 'reduced') {
      currentT = 0;
      applyPoseAt(0);
    } else {
      lastFrameMs = performance.now();
    }
  }
}

function applyLivePartColor(role: 'body' | 'latch', hex: string) {
  const latest = loop.latest;
  if (latest && !loop.busy) {
    const rgb = hexToRgb(hex);
    latest.output.parts.forEach((p, idx) => {
      if (p.role === role) {
        p.color = hex;
        viewer.setPartColor(idx, rgb);
      }
    });
    if (role === 'body') latest.input.bodyColor = hex;
    else latest.input.latchColor = hex;
  } else {
    triggerRebuild();
  }
}

function updateStatusLine(built: BuiltState) {
  const [oL, oW, oH] = built.output.outerDims;
  const [iL, iW, iH] = built.output.innerDims;
  const plateNote = built.output.plateCount > 1 ? ` · ${built.output.plateCount} plates` : '';
  const unit = units.get();
  const dimText =
    settings.dimMode === 'outside'
      ? `Outside ${formatTriple(oL, oW, oH)} ${unit}${plateNote}`
      : `Inside ${formatTriple(iL, iW, iH)} ${unit}${plateNote}`;
  status.setDiagnostics(built.diagnostics, dimText);
  // In Lid design mode, hide the plain dimension pill so the bottom stage stays uncluttered
  // alongside the navigation card; still show it if there are warnings or errors.
  status.root.hidden = lidShown && built.diagnostics.length === 0;
}

const loop = buildLoop<BuiltState>({
  run: async () => {
    const seq = buildSeq;
    const s: BoxSettings = { ...settings, lidItems: settings.lidItems.map(cloneLidItem) };
    const input = buildInputOf(s, s.pose === 'print' ? 'print' : 'closed', false, false);
    const face = decorFaceSize(input);
    input.decoration = await buildLidDecoration(s, face, bottomPatternArea(input));
    const output = await worker.call(input);
    return {
      seq,
      input,
      output,
      diagnostics: toDiagnostics(output.diagnostics),
    };
  },
  debounceMs: 65,
  diagnose: (b) => blocking(b.output.diagnostics),
  onStart: () => busy.show(),
  onIdle: () => busy.hide(),
  onResult: (built) => {
    // A newer edit arrived while this build was running in the worker: skip painting the stale
    // mesh (the build loop immediately starts the newer build next).
    if (built.seq !== buildSeq) return;
    const refit = refitNext;
    refitNext = false;
    if (built.input.pose === 'print') {
      activeArticulation = null;
      resetLayers();
      viewer.setParts(toViewerParts(built.output.parts, false), refit);
    } else {
      viewer.setParts(toViewerParts(built.output.parts, true), refit, [0, 0, 0]);
      activeArticulation = built.output.articulation;
      if (currentT !== targetT) lastFrameMs = performance.now();
      applyPoseAt(currentT);
    }
    lidView.clearGhost();
    if (refit) {
      // A new box (Reset, Load) is framed in 3D: Lid design ends, and the pose the new box came
      // with is kept rather than the one before Lid design.
      camAngle = 'iso';
      viewHeader.setValue('iso');
      poseBefore = null;
      syncLidDesign();
    }

    updateStatusLine(built);
    paintArrows();
    frameLid();
    scheduleStyleTiles();
  },
  onError: (err) => {
    refitNext = false;
    status.set(`Could not build the box: ${err.message}`, 'error');
  },
});

function triggerRebuild(refit = false, immediate = false) {
  buildSeq++;
  if (refit) refitNext = true;
  loop.request();
  if (immediate) loop.flush();
  if (lidShown && !lidView.dragging()) void lidView.render();
  traceForNewSize();
  history.note();
}

/** A picture is traced for the size it has on the lid. Once that size has settled a good deal
 *  bigger or smaller (the picture was resized, or the box was), it is traced again: detail too
 *  fine to print at the old size shows at the new one, and the other way round. */
function traceForNewSize() {
  window.clearTimeout(sizeTrace);
  if (loadedPictures.size === 0) return;
  sizeTrace = window.setTimeout(() => {
    for (const item of settings.lidItems) {
      const picture = item.kind === 'image' ? loadedPictures.get(item.id) : undefined;
      if (!picture?.tracedMm) continue;
      const mm = lidPictureMm(item.scale, tracedAspect(picture.image, picture.state?.crop ?? null));
      if (sizeAsksForTrace(picture.tracedMm, mm)) retraceImage(item, true);
    }
  }, 600);
}

// ---------------------------------------------------------------------------
// 3. LEFT RAIL CONTROLS (every value control kept in `controls` for syncControls)
// ---------------------------------------------------------------------------
type SizeKey = 'length' | 'width' | 'height' | 'baseHeight' | 'lidHeight';

/** Each size slider's lowest and highest value and its step, for the box type and wall in use. */
function sizeRanges(): Record<SizeKey, [min: number, max: number, step: number]> {
  const b = sizeBoundsFor(settings.style, settings.dimMode);
  return {
    length: [b.minL, b.maxL, 1],
    width: [b.minW, b.maxW, 1],
    height: [b.minH, b.maxH, 0.5],
    baseHeight: [b.minHalf, 65, 0.5],
    lidHeight: [b.minHalf, 55, 0.5],
  };
}

/**
 * A slider's range, moved so that its whole steps pass through `value`. A slider rests only on
 * its lowest value plus whole steps, so a size typed to a finer number (over an arrow on the
 * stage, in inches, or as the outside of a box sized by its inside) would be moved to the
 * nearest of them. With the range starting where the steps from the size itself start, the
 * number typed is the number kept, and dragging steps on from it.
 */
function stepsThrough(value: number, min: number, max: number, step: number): [number, number] {
  const v = clampNum(value, min, max);
  const lo = v - step * Math.floor((v - min) / step + 1e-9);
  const hi = lo + step * Math.floor((max - lo) / step + 1e-9);
  return [Number(lo.toFixed(4)), Number(hi.toFixed(4))];
}

/** The layer the lid's colors and carvings are counted in, mm. */
const DEPTH_STEP = 0.2;

/** How deep this box type's lid can be cut, in whole layers. */
function maxArtDepth(): number {
  const max = decorFaceSize(buildInputOf(settings))?.maxDepth ?? DEPTH_STEP;
  return Math.max(DEPTH_STEP, Number((Math.floor(max / DEPTH_STEP + 1e-6) * DEPTH_STEP).toFixed(2)));
}

/**
 * "Depth": how deep what is on the lid goes into it. The pattern and every lid element share one
 * depth, so the row under the pattern's finish and the row with an element's settings are the
 * same setting, and each follows the other.
 */
function depthRow(): SliderRowHandle {
  return sliderRow({
    label: 'Depth',
    min: DEPTH_STEP,
    max: 0.8,
    step: DEPTH_STEP,
    value: settings.artDepth,
    unit: 'mm',
    help: 'How deep the color or the carving goes into the lid. A light color on a dark lid may need more.',
    onInput: (v) => {
      settings.artDepth = v;
      controls.artDepth.setValue(v);
      itemDepthRow.setValue(v);
      touchLook();
      triggerRebuild();
    },
  });
}

/** Grip on or off, from either of its two switches. */
function setGrips(on: boolean) {
  settings.grips = on;
  controls.grips.setValue(on);
  lidGripRow.setValue(on);
  triggerRebuild();
}

function syncSizeBounds() {
  const b = sizeBoundsFor(settings.style, settings.dimMode);
  const ranges = sizeRanges();
  for (const key of Object.keys(ranges) as SizeKey[]) {
    controls[key].setBounds(...stepsThrough(settings[key], ...ranges[key]));
  }
  controls.wall.setBounds(b.minWall, b.maxWall);
  controls.artDepth.setBounds(DEPTH_STEP, maxArtDepth());
  itemDepthRow.setBounds(DEPTH_STEP, maxArtDepth());
}

/** A size typed into its slider's box, in mm: the slider's steps are moved to pass through it
 *  before the slider takes it, so it is kept as typed. */
function typedSize(key: SizeKey, mm: number): number {
  const exact = Math.round(mm * 100) / 100;
  controls[key].setBounds(...stepsThrough(exact, ...sizeRanges()[key]));
  return exact;
}

/** The sizes in `s`, said the other way: the same box, measured from the inside or the outside.
 *  A hinged box's two halves are outside heights either way. */
function measureAs(s: BoxSettings, next: DimMode) {
  if (next === s.dimMode) return;
  const spec = resolveSpec(buildInputOf(s));
  const fine = (v: number) => Math.round(v * 100) / 100;
  const inside = next === 'inside';
  s.dimMode = next;
  s.length = fine(inside ? spec.innerL : spec.outerL);
  s.width = fine(inside ? spec.innerW : spec.outerW);
  if (!styleMeta(s.style).isPip) s.height = fine(inside ? spec.innerH : spec.outerH);
}

/**
 * Say the sizes from the inside or from the outside, from the Size tab or from the stage. The
 * box stays the box it is: only its numbers change, and the arrows on the stage go with them.
 */
function setMeasure(next: DimMode) {
  if (next === settings.dimMode) return;
  measureAs(settings, next);
  showSettings();
  triggerRebuild();
}

/**
 * The settings the box would have as another box type: its sizes kept (held to that type's
 * limits) once the customer has set a size, the type's own otherwise; and the look kept once the
 * customer has changed it, the type's own otherwise. Nothing on screen is touched: the style
 * tiles are drawn from this, so each shows the box that picking it opens.
 */
function settingsAs(next: BoxStyleId): BoxSettings {
  const m = styleMeta(next);
  const s: BoxSettings = { ...settings, style: next };
  if (userEditedSize) {
    const b = sizeBoundsFor(next, s.dimMode);
    s.length = clampNum(s.length, b.minL, b.maxL);
    s.width = clampNum(s.width, b.minW, b.maxW);
    if (m.isPip) {
      s.baseHeight = clampNum(s.baseHeight, b.minHalf, 65);
      s.lidHeight = clampNum(s.lidHeight, b.minHalf, 55);
    } else {
      s.height = clampNum(s.height, b.minH, b.maxH);
    }
    s.wall = clampNum(s.wall, b.minWall, b.maxWall);
    s.cornerRadius = clampNum(s.cornerRadius, 1, Math.max(1, Math.min(s.length, s.width) * 0.35));
  } else {
    // The box type's own size, said the way the sizes are being said.
    const measure = s.dimMode;
    s.dimMode = 'inside';
    s.length = m.defaults.innerL;
    s.width = m.defaults.innerW;
    s.height = m.defaults.innerH;
    s.baseHeight = m.defaults.baseH;
    s.lidHeight = m.defaults.lidH;
    s.wall = m.defaults.wall;
    s.cornerRadius = m.defaults.cornerRadius;
    measureAs(s, measure);
  }
  if (!m.decoratable) s.patternEnabled = false;
  // Nothing of the look is the customer's yet: the box type opens with its own.
  if (!userEditedLook) Object.assign(s, showcaseLook(next));
  if (!m.hasLid) s.pose = 'closed';
  return s;
}

function applyStyleDefaults(next: BoxStyleId) {
  settings = settingsAs(next);
  if (!userEditedLook) {
    loadedPictures.clear();
    finishesBeforeLayers = null;
    selectLast();
  }
  if (!styleMeta(next).hasLid) {
    currentT = 0;
    targetT = 0;
  }
  showSettings();
  // Another box of much the same size: the camera stays where the customer put it.
  triggerRebuild();
}

const styleBlurb = el('p', {
  className: 'bg-style-blurb',
  text: styleMeta(settings.style).blurb,
});

const controls = {
  // Style: a tile for each box type, each a render of that box (paintStyleTiles fills them in)
  style: segmentedControl<BoxStyleId>({
    ariaLabel: 'Box style',
    variant: 'tiles',
    columns: 2,
    size: 'compact',
    value: settings.style,
    options: BOX_STYLES.map((s) => ({
      value: s.id,
      label: s.shortName,
    })),
    onChange: (v) => {
      if (syncing) return;
      applyStyleDefaults(v);
    },
  }),

  // Size
  length: sliderRow({
    label: 'Length',
    min: 22,
    max: 240,
    step: 1,
    value: settings.length,
    format: (v) => units.format(v),
    parse: (typed, raw) => typedSize('length', units.parse(typed, raw)),
    onInput: (v) => {
      userEditedSize = true;
      settings.length = v;
      triggerRebuild();
    },
  }),
  width: sliderRow({
    label: 'Width',
    min: 20,
    max: 200,
    step: 1,
    value: settings.width,
    format: (v) => units.format(v),
    parse: (typed, raw) => typedSize('width', units.parse(typed, raw)),
    onInput: (v) => {
      userEditedSize = true;
      settings.width = v;
      triggerRebuild();
    },
  }),
  height: sliderRow({
    label: 'Height',
    min: 7,
    max: 140,
    step: 0.5,
    value: settings.height,
    format: (v) => units.format(v),
    parse: (typed, raw) => typedSize('height', units.parse(typed, raw)),
    onInput: (v) => {
      userEditedSize = true;
      settings.height = v;
      triggerRebuild();
    },
  }),
  baseHeight: sliderRow({
    label: 'Bottom height',
    min: 8,
    max: 65,
    step: 0.5,
    value: settings.baseHeight,
    format: (v) => units.format(v),
    parse: (typed, raw) => typedSize('baseHeight', units.parse(typed, raw)),
    help: 'Height of the lower half up to the lid seam.',
    onInput: (v) => {
      userEditedSize = true;
      settings.baseHeight = v;
      triggerRebuild();
    },
  }),
  lidHeight: sliderRow({
    label: 'Top height',
    min: 8,
    max: 55,
    step: 0.5,
    value: settings.lidHeight,
    format: (v) => units.format(v),
    parse: (typed, raw) => typedSize('lidHeight', units.parse(typed, raw)),
    help: 'Height of the lid half; hinges adjust automatically.',
    onInput: (v) => {
      userEditedSize = true;
      settings.lidHeight = v;
      triggerRebuild();
    },
  }),
  wall: sliderRow({
    label: 'Wall thickness',
    min: 1.0,
    max: 4.0,
    step: 0.2,
    value: settings.wall,
    unit: 'mm',
    onInput: (v) => {
      settings.wall = v;
      if (settings.dimMode === 'outside') syncSizeBounds();
      triggerRebuild();
    },
  }),
  cornerRadius: sliderRow({
    label: 'Corner radius',
    min: 1,
    max: 20,
    step: 0.5,
    value: settings.cornerRadius,
    unit: 'mm',
    onInput: (v) => {
      settings.cornerRadius = v;
      triggerRebuild();
    },
  }),
  dimMode: segmentedControl<DimMode>({
    label: 'Measure from',
    value: settings.dimMode,
    options: [
      { value: 'inside', label: 'Inside' },
      { value: 'outside', label: 'Outside' },
    ],
    onChange: (v) => {
      if (syncing) return;
      setMeasure(v);
    },
  }),

  // Dividers (compartments)
  cols: stepperRow({
    label: 'Columns',
    min: 1,
    max: 6,
    step: 1,
    value: settings.cols,
    onInput: (v) => {
      settings.cols = v;
      touchLook();
      applyVisibility();
      triggerRebuild();
    },
  }),
  rows: stepperRow({
    label: 'Rows',
    min: 1,
    max: 6,
    step: 1,
    value: settings.rows,
    onInput: (v) => {
      settings.rows = v;
      touchLook();
      applyVisibility();
      triggerRebuild();
    },
  }),
  dividerHeightRatio: sliderRow({
    label: 'Divider height',
    min: 0.4,
    max: 1.0,
    step: 0.05,
    value: settings.dividerHeightRatio,
    format: (v) => `${Math.round(v * 100)}%`,
    // Stored 0-1, shown as a percentage: a typed "100%" is 1, not 100 held at the top of the range.
    parse: (typed) => typed / 100,
    onInput: (v) => {
      settings.dividerHeightRatio = v;
      triggerRebuild();
    },
  }),
  floorScoop: toggleSwitch({
    label: 'Curved floor edges',
    checked: settings.floorScoop,
    help: 'Rounded bottom corners make tiny items easy to grab.',
    onChange: (on) => {
      settings.floorScoop = on;
      triggerRebuild();
    },
  }),

  // Pattern
  patternOn: segmentedControl<PatternPlace>({
    label: 'Pattern on',
    value: settings.patternOn,
    options: [
      { value: 'top', label: 'Top' },
      { value: 'both', label: 'Top and bottom' },
    ],
    onChange: (v) => {
      settings.patternOn = v;
      triggerRebuild();
    },
  }),
  patternFinish: segmentedControl<DecorFinish>({
    label: 'Finish',
    value: settings.patternFinish,
    options: [
      { value: 'inlay', label: 'Color inlay' },
      { value: 'carved', label: 'Carved' },
    ],
    onChange: (v) => {
      settings.patternFinish = v;
      touchLook();
      applyVisibility();
      triggerRebuild();
    },
  }),
  artDepth: depthRow(),
  patternScale: sliderRow({
    label: 'Pattern size',
    min: 0.4,
    max: 2.5,
    step: 0.05,
    value: settings.patternScale,
    format: (v) => `${Math.round(v * 100)}%`,
    parse: (typed) => typed / 100,
    onInput: (v) => {
      settings.patternScale = v;
      touchLook();
      void showPatternLine();
      triggerRebuild();
    },
  }),
  patternAngle: sliderRow({
    label: 'Pattern angle',
    min: -90,
    max: 90,
    step: 5,
    value: settings.patternAngle,
    unit: '°',
    onInput: (v) => {
      settings.patternAngle = v;
      touchLook();
      triggerRebuild();
    },
  }),
  patternHalo: sliderRow({
    label: 'Gap around art',
    min: 0,
    max: 4,
    step: 0.2,
    value: settings.patternHalo,
    unit: 'mm',
    help: 'Blank margin around your lid text or logo.',
    onInput: (v) => {
      settings.patternHalo = v;
      touchLook();
      triggerRebuild();
    },
  }),


  // Colors (compact single-line palette rows)
  colorMode: segmentedControl<ColorMode>({
    label: 'Colors',
    help: 'Parts: the body, the lid and the latch each in its own color. Layers: the first layers on the plate print in one color and the rest in another, with one filament change.',
    value: settings.colorMode,
    options: [
      { value: 'one', label: 'One' },
      // One short word each: a longer one is cut off when the panel is at its narrowest.
      { value: 'parts', label: 'Parts' },
      { value: 'layers', label: 'Layers' },
    ],
    onChange: (v) => {
      settings.colorMode = v;
      touchLook();
      // The second color shows through what is carved, not through what is laid in. Leaving
      // this coloring gives back the pattern's finish it replaced. What is on the lid is built
      // carved meanwhile (`buildLidDecoration`), each element keeping its own finish for after.
      if (v === 'layers') {
        finishesBeforeLayers ??= { pattern: settings.patternFinish };
        settings.patternFinish = 'carved';
      } else if (finishesBeforeLayers) {
        settings.patternFinish = finishesBeforeLayers.pattern;
        finishesBeforeLayers = null;
      }
      showSettings();
      triggerRebuild();
    },
  }),
  layerColor: paletteRow({
    label: 'First layers',
    value: settings.layerColor,
    onChange: (hex) => {
      settings.layerColor = hex;
      touchLook();
      triggerRebuild();
    },
  }),
  bodyColor: paletteRow({
    label: 'Body',
    value: settings.bodyColor,
    onChange: (hex) => {
      settings.bodyColor = hex;
      touchLook();
      applyLivePartColor('body', hex);
    },
  }),
  lidColor: paletteRow({
    label: 'Lid',
    value: settings.lidColor,
    onChange: (hex) => {
      settings.lidColor = hex;
      touchLook();
      triggerRebuild();
    },
  }),
  latchColor: paletteRow({
    label: 'Latch',
    value: settings.latchColor,
    onChange: (hex) => {
      settings.latchColor = hex;
      touchLook();
      applyLivePartColor('latch', hex);
    },
  }),
  patternColor: paletteRow({
    label: 'Pattern',
    value: settings.patternColor,
    onChange: (hex) => {
      settings.patternColor = hex;
      touchLook();
      triggerRebuild();
    },
  }),
  // Fit & box extras (under the tiles on Style)
  fit: segmentedControl<FitMode>({
    label: 'Lid fit',
    help: 'Pick Loose if the lid feels tight after printing, or Snug if it feels loose.',
    value: settings.fit,
    options: [
      { value: 'loose', label: 'Loose' },
      { value: 'standard', label: 'Normal' },
      { value: 'snug', label: 'Snug' },
    ],
    onChange: (v) => {
      settings.fit = v;
      triggerRebuild();
    },
  }),
  latchCount: segmentedControl<'auto' | '1' | '2'>({
    label: 'Latches',
    help: 'Auto uses 1 latch under 95 mm and 2 latches on wider boxes.',
    value: settings.latchCount,
    options: [
      { value: 'auto', label: 'Auto' },
      { value: '1', label: '1' },
      { value: '2', label: '2' },
    ],
    onChange: (v) => {
      settings.latchCount = v;
      triggerRebuild();
    },
  }),
  grips: toggleSwitch({
    label: 'Grip ribs',
    checked: settings.grips,
    help: 'Raised side ridges for an easier grip.',
    onChange: (on) => setGrips(on),
  }),
  tread: toggleSwitch({
    label: 'Non-slip base',
    checked: settings.tread,
    help: 'Textured pattern on the bottom to reduce sliding.',
    onChange: (on) => {
      settings.tread = on;
      triggerRebuild();
    },
  }),
  badgeRecess: toggleSwitch({
    label: 'Front label slot',
    checked: settings.badgeRecess,
    help: 'Recessed front window for a printed or stick-on label.',
    onChange: (on) => {
      settings.badgeRecess = on;
      triggerRebuild();
    },
  }),
  lidFaceUp: toggleSwitch({
    label: 'Print lid face up',
    checked: settings.lidFaceUp,
    help: 'The lid lies top side up on the plate, so carved lines print as open grooves. Off, its top prints on the plate.',
    onChange: (on) => {
      settings.lidFaceUp = on;
      triggerRebuild();
    },
  }),

};

// Non-ValueRow shelf blocks synced explicitly inside showSettings()
// "None" is the first tile, so the lid pattern has no on/off switch of its own.
// The picks shown first in the panel, and the "Popular" category of the "All patterns" window:
// one of each kind of look, all of them bold enough to print cleanly on a lid.
const PATTERN_TILES = [
  'honeycomb', 'triangles', 'asanoha', 'cubes', 'dots',
  'herringbone', 'seigaiha', 'shippo', 'chevron', 'diamonds',
  'kagome', 'waves', 'basketweave', 'stars', 'voronoi', 'pm-chinese-6',
];
const shownPattern = () => (settings.patternEnabled ? settings.patternId : NO_PATTERN);
const patternPicker = patternChooser({
  value: shownPattern(),
  curated: PATTERN_TILES,
  allowNone: true,
  // It fills the right panel on the Pattern tab.
  rows: 6,
  caption: 'Pattern',
  library: { title: 'Choose a lid pattern' },
  allButton: 'tonal',
  onChange: (id) => {
    settings.patternEnabled = id !== NO_PATTERN;
    if (settings.patternEnabled) {
      settings.patternId = id;
      // Another pattern has lines of its own: the width asked of the last one does not carry over.
      settings.patternLine = 0;
      ensureLidVisible();
    }
    touchLook();
    applyVisibility();
    void showPatternLine();
    triggerRebuild();
  },
});

/** What "line width" is for the pattern in use; known once its definition is loaded. */
let patternLine: PatternLine = { kind: 'none', own: 0, max: 0 };
const patternLineRow = sliderRow({
  label: 'Line width',
  min: PRINT_BAND,
  max: PATTERN_LINE_MAX,
  step: 0.1,
  value: PRINT_BAND,
  unit: 'mm',
  onInput: (v) => {
    if (syncing) return;
    settings.patternLine = v;
    touchLook();
    triggerRebuild();
  },
});

/** Show the line width in use: the one asked for, or the pattern's own until one is. The
 *  pattern's definition may still be loading, so the newest call is the one that lands. */
let patternLineAsked = 0;
async function showPatternLine() {
  const ticket = ++patternLineAsked;
  const def = await patternDefFor(settings.patternId);
  if (ticket !== patternLineAsked) return;
  patternLine = patternLineOf(def, settings.patternScale);
  const most = Math.max(PRINT_BAND, patternLine.max);
  const own = clampNum(Math.round(patternLine.own * 10) / 10, PRINT_BAND, most);
  // A width this pattern cannot take at this size is not kept: the lines would run together.
  if (settings.patternLine > most) settings.patternLine = most;
  const was = syncing;
  syncing = true;
  try {
    patternLineRow.setBounds(PRINT_BAND, most);
    patternLineRow.setValue(settings.patternLine > 0 ? settings.patternLine : own);
  } finally {
    syncing = was;
  }
  applyVisibility();
}

/** With "None" picked every pattern row hides; this keeps the tab, and says where to look. */
const patternNote = el('p', { className: 'bg-art-note', text: 'Pick a pattern on the right.' });

const patternNudge = nudgePad({
  label: 'Position (mm)',
  unit: '',
  step: 0.5,
  x: { label: 'X', value: settings.patternOffsetX, max: PATTERN_SHIFT_MAX },
  y: { label: 'Y', value: settings.patternOffsetY, max: PATTERN_SHIFT_MAX },
  onChange: (x, y) => {
    if (syncing) return;
    settings.patternOffsetX = x;
    settings.patternOffsetY = y;
    touchLook();
    triggerRebuild();
  },
});

/**
 * Change the lid element that is picked, then rebuild. Every control of an element goes through
 * here, so none of them can write to an element that is no longer the one on screen.
 */
function editItem(change: (item: LidItem) => void, also: { picture?: boolean; colors?: boolean; shown?: boolean } = {}) {
  if (syncing) return;
  const item = selectedItem();
  if (!item) return;
  change(item);
  touchLook();
  if (also.picture) showLidStrip();
  if (also.colors) showArtColors();
  if (also.shown) applyVisibility();
  triggerRebuild();
}

// The settings of the picked lid element, keyed by its fields for syncControls
const itemControls = {
  textSize: sliderRow({
    label: 'Text size',
    min: TEXT_SIZE_RANGE.min,
    max: TEXT_SIZE_RANGE.max,
    step: TEXT_SIZE_RANGE.step,
    value: 12,
    unit: 'mm',
    help: 'Long text shrinks automatically to fit inside the lid border.',
    onInput: (v) => editItem((it) => { it.textSize = v; }),
  }),
  letterSpacing: sliderRow({
    label: 'Letter spacing',
    min: -10,
    max: 40,
    step: 1,
    value: 0,
    unit: '%',
    onInput: (v) => editItem((it) => { it.letterSpacing = v; }),
  }),
  textBold: sliderRow({
    label: 'Boldness',
    min: TEXT_BOLD_MIN,
    max: TEXT_BOLD_MAX,
    step: 0.05,
    value: 0,
    unit: 'mm',
    help: 'Make letters thicker (+) or thinner (−) for cleaner printing.',
    onInput: (v) => editItem((it) => { it.textBold = v; }),
  }),
  scale: sliderRow({
    label: 'Size',
    min: ITEM_SCALE_RANGE.min,
    max: ITEM_SCALE_RANGE.max,
    step: ITEM_SCALE_RANGE.step,
    value: 0.65,
    format: (v) => `${Math.round(v * 100)}%`,
    parse: (typed) => typed / 100,
    onInput: (v) => editItem((it) => { it.scale = v; }),
  }),
  rotate: sliderRow({
    label: 'Rotate',
    min: ROTATE_RANGE.min,
    max: ROTATE_RANGE.max,
    step: ROTATE_RANGE.step,
    value: 0,
    unit: '°',
    onInput: (v) => editItem((it) => { it.rotate = v; }),
  }),
  outlineWidth: sliderRow({
    label: 'Outline width',
    min: OUTLINE_MIN,
    max: OUTLINE_MAX,
    step: 0.1,
    value: 1.2,
    unit: 'mm',
    onInput: (v) => editItem((it) => { it.outlineWidth = v; }),
  }),
  plaque: segmentedControl<PlaqueMode>({
    label: 'Plaque',
    help: 'A plate behind it that the pattern stays off: bare lid, or in a color of its own.',
    value: 'none',
    variant: 'tiles',
    columns: 3,
    size: 'compact',
    options: [
      { value: 'none', label: 'None' },
      { value: 'plain', label: 'Plain' },
      { value: 'color', label: 'Colored' },
    ],
    onChange: (v) =>
      editItem(
        (it) => {
          it.plaque = v;
          // A plaque in the element's own color would hide it.
          if (v === 'color' && sameColor(it.plaqueColor, mainColorOf(it))) it.plaqueColor = contrastOn(mainColorOf(it));
        },
        { colors: true, shown: true },
      ),
  }),

  // Trace cleanup of a picture brought in this session
  imageColours: stepperRow({
    label: 'Colors',
    min: 2,
    max: 4,
    step: 1,
    value: 3,
    onInput: (v) => {
      if (syncing) return;
      const item = selectedItem();
      if (!item) return;
      item.imageColours = v;
      retraceImage(item);
    },
  }),
  imageRemoveBg: toggleSwitch({
    label: 'Remove background',
    checked: true,
    onChange: (on) => {
      if (syncing) return;
      const item = selectedItem();
      if (!item) return;
      item.imageRemoveBg = on;
      retraceImage(item);
    },
  }),
};

/** How the picked element sits in the lid, as one choice: laid in, carved, or laid in with a
 *  band round it. Its value is the element's `finish` and `outline` together. */
const lookOf = (it: LidItem): ItemLook => (it.finish === 'carved' ? 'carved' : it.outline ? 'outlined' : 'inlay');
const lookRow = segmentedControl<ItemLook>({
  label: 'Finish',
  help: 'Inlay: laid in its own color, flush with the lid. Carved: cut into the lid. Outline: laid in with a band of another color around it.',
  value: 'inlay',
  variant: 'tiles',
  columns: 3,
  size: 'compact',
  options: [
    { value: 'inlay', label: 'Inlay' },
    { value: 'carved', label: 'Carved' },
    { value: 'outlined', label: 'Outline' },
  ],
  onChange: (v) =>
    editItem(
      (it) => {
        it.finish = v === 'carved' ? 'carved' : 'inlay';
        it.outline = v === 'outlined';
        // An outline in the element's own color would only make it fatter.
        if (it.outline && sameColor(it.outlineColor, mainColorOf(it))) it.outlineColor = contrastOn(mainColorOf(it));
        // Carved, the lid has no second color for a plaque: it is bare lid.
        if (it.finish === 'carved' && it.plaque === 'color') it.plaque = 'plain';
      },
      { colors: true, shown: true },
    ),
});

/** The line between the settings most people change and the rest. */
const itemDivider = divider();

/** The lid's one depth again, with the picked element's settings (see `depthRow`). */
const itemDepthRow = depthRow();

/** The Slide Lid's grip is not ribs on its sides but grooves across the top of the lid, beside
 *  the design: the same setting, under the name of what it is on that box. */
const lidGripRow = toggleSwitch({
  label: 'Thumb grooves',
  checked: settings.grips,
  help: 'Grooves on the lid to push it open. Off, your lid design gets that space.',
  onChange: (on) => setGrips(on),
});

/** The finish and plaque pictures, in the lid's and the picked element's colors. */
function showLookPictures(item: LidItem) {
  const lid = lidColorNow();
  const color = mainColorOf(item);
  const other = contrastOn(color);
  const band = sameColor(item.outlineColor, color) ? other : item.outlineColor;
  const plate = sameColor(item.plaqueColor, color) ? other : item.plaqueColor;
  const dots = settings.patternEnabled && !sameColor(settings.patternColor, lid) ? settings.patternColor : contrastOn(lid);
  for (const look of ['inlay', 'carved', 'outlined'] as const) lookRow.setOptionImage(look, lookPicture(look, lid, color, band, item.kind));
  for (const mode of ['none', 'plain', 'color'] as const) itemControls.plaque.setOptionImage(mode, plaquePicture(mode, lid, color, plate, dots, item.kind));
}

// Five tiles, five different looks: a wide display face, a tall narrow one, a chunky one, a plain
// one and a script. Every other face is behind "All fonts".
const FONT_CARDS = ['russo-one', 'bebas-neue', 'bungee', 'montserrat', 'pacifico'];
const sampleOf = (text: string) => text.trim().split(/\r?\n/)[0]?.slice(0, 12) || 'VOSTOK';
const fonts = compactFontChooser({
  fonts: FONTS.map(toPickerFont),
  curated: FONT_CARDS,
  caption: 'Font',
  featuredLabel: 'Crisp on a box lid',
  allButton: 'tonal',
  value: selectedItem()?.font ?? 'russo-one',
  sample: sampleOf(selectedItem()?.text ?? ''),
  checkText: selectedItem()?.text ?? '',
  supports: (f, text) => fontSupportsText(f.id, text),
  onChange: (id) => editItem((it) => { it.font = id; }, { picture: true }),
  onImport: async (file) => {
    const { fonts: imported, failed } = await importFontFiles(file);
    return { fonts: imported.map(toPickerFont), failed };
  },
});

function showFontSample() {
  const text = selectedItem()?.text ?? '';
  fonts.setSample(sampleOf(text), text);
}

const artNudge = nudgePad({
  label: 'Position (mm)',
  unit: '',
  step: 1,
  x: { label: 'X', value: 0, max: OFFSET_MAX },
  y: { label: 'Y', value: 0, max: OFFSET_MAX },
  onChange: (x, y) => editItem((it) => { it.offsetX = x; it.offsetY = y; }),
});

/** What the picked element is called on its tab and on its reset. */
const KIND_WORD: Record<LidItem['kind'], string> = { text: 'text', symbol: 'icon', svg: 'SVG', image: 'image' };

/** The picked element's settings back to how a new one starts, and nothing else: the box, the
 *  pattern and the other elements stay as they are. */
const itemResetBtn = button({
  label: 'Reset text settings',
  icon: ICONS.rotateLeft,
  emphasis: 'secondary',
  onClick: () => {
    const item = selectedItem();
    if (!item) return;
    resetLidItemSettings(item);
    touchLook();
    showSettings();
    triggerRebuild();
    const word = KIND_WORD[item.kind];
    toast(`${word[0]!.toUpperCase()}${word.slice(1)} settings reset`, { kind: 'ok' });
  },
});
const itemResetRow = buttonRow(itemResetBtn);

/** The color rows of what is on the lid. They live on the left rail under Colors, and are
 *  drawn from the elements each time, since their number follows what is on the lid. */
const artColorsMount = el('div', { className: 'bg-palette-list' });

function refreshUnitDisplays() {
  controls.length.setValue(settings.length);
  controls.width.setValue(settings.width);
  controls.height.setValue(settings.height);
  controls.baseHeight.setValue(settings.baseHeight);
  controls.lidHeight.setValue(settings.lidHeight);
}

// ---------------------------------------------------------------------------
// 4. LEFT SETTINGS RAIL (6 customer-order categories)
// ---------------------------------------------------------------------------
/** The box's own color under the name each coloring gives it: the whole box, or what prints
 *  after the first layers. Both are the body's color, kept in step by `showSettings`. */
const boxColorRow = paletteRow({
  label: 'Box',
  value: settings.bodyColor,
  onChange: (hex) => {
    settings.bodyColor = hex;
    touchLook();
    triggerRebuild();
  },
});
const restColorRow = paletteRow({
  label: 'Rest of the box',
  value: settings.bodyColor,
  onChange: (hex) => {
    settings.bodyColor = hex;
    touchLook();
    triggerRebuild();
  },
});

const dividersPanel = createDividersPanel({
  getSettings: () => settings,
  getDims: () => {
    const spec = resolveSpec(buildInputOf(settings, 'closed'));
    return {
      outerL: spec.outerL,
      outerW: spec.outerW,
      innerL: spec.innerL,
      innerW: spec.innerW,
      wall: spec.wall,
      cornerRadius: spec.cornerRadius,
    };
  },
  getUnits: () => units,
  getShowSizes: () => showSizes,
  isSectionsView: () => sectionsShown,
  setSectionsView: (on) => setSectionsView(on),
  onChange: (commitStep) => {
    touchLook();
    showSettings();
    triggerRebuild();
    if (commitStep) history.commit();
  },
});

const rail = settingsRail({
  label: 'Box settings',
  flush: true,
  fitHeight: true,
  onChange: (id) => {
    // Compartments are inside the box: it opens, so what is being added can be seen, and closes
    // again on the way to another tab.
    if (id === 'dividers') {
      if (settings.pose === 'closed' && styleMeta(settings.style).hasLid && !lidShown) {
        setLidOpen(true);
        openedForDividers = true;
      }
    } else if (openedForDividers) {
      openedForDividers = false;
      if (settings.pose === 'open') setLidOpen(false);
    }
    if (id === 'style') scheduleStyleTiles();
    // The right panel follows the open tab.
    if (railReady) applyVisibility();
  },
  items: [
    {
      id: 'style',
      label: 'Style',
      title: 'Box style',
      icon: ICONS.box,
      body: [controls.style, styleBlurb, controls.fit, controls.latchCount, controls.grips, lidGripRow, controls.tread, controls.badgeRecess, controls.lidFaceUp],
    },
    {
      id: 'size',
      label: 'Size',
      title: 'Box size',
      icon: ICONS.dimensions,
      body: [
        controls.length,
        controls.width,
        controls.height,
        controls.baseHeight,
        controls.lidHeight,
        controls.wall,
        controls.cornerRadius,
        controls.dimMode,
        unitSwitch,
      ],
    },
    {
      id: 'dividers',
      label: 'Dividers',
      title: 'Compartments',
      icon: ICONS.grid,
      body: [controls.cols, controls.rows, ...dividersPanel.railNodes, controls.dividerHeightRatio, controls.floorScoop],
    },
    {
      id: 'pattern',
      label: 'Pattern',
      title: 'Pattern',
      icon: ICONS.pattern,
      body: [patternNote, controls.patternOn, controls.patternFinish, controls.artDepth, patternLineRow, controls.patternScale, controls.patternAngle, patternNudge, controls.patternHalo],
    },
    {
      id: 'artwork',
      label: 'Text',
      title: 'Lid text',
      icon: ICONS.lettering,
      body: [
        // What most people change first: the size, how it sits in the lid, a plate behind it.
        itemControls.textSize,
        itemControls.scale,
        lookRow,
        itemControls.plaque,
        itemDivider,
        itemDepthRow,
        itemControls.letterSpacing,
        itemControls.textBold,
        itemControls.outlineWidth,
        itemControls.rotate,
        artNudge,
        itemResetRow,
      ],
    },
    {
      id: 'colors',
      label: 'Colors',
      title: 'Filament colors',
      icon: ICONS.droplet,
      body: [
        controls.colorMode,
        boxColorRow,
        controls.layerColor,
        restColorRow,
        controls.bodyColor,
        controls.lidColor,
        controls.latchColor,
        controls.patternColor,
        artColorsMount,
      ],
    },
  ],
});

// ---------------------------------------------------------------------------
// 5. RIGHT PANEL — LID INPUT ONLY (what the customer types or brings in)
// ---------------------------------------------------------------------------
const paletteOptions = () => FILAMENTS.map(([name, hex]) => ({ name, hex }));

/** The filament a traced color starts on: the nearest one in the list, by an eye-weighted RGB
 *  distance. A picture's near-black is then the same filament as a black lid, not a second one. */
function nearestFilament(hex: string): string {
  const [r, g, b] = hexToRgb(hex);
  let best = hex;
  let bestD = Infinity;
  for (const [, f] of FILAMENTS) {
    const [fr, fg, fb] = hexToRgb(f);
    const rm = (r + fr) / 2;
    const d = (2 + rm / 256) * (r - fr) ** 2 + 4 * (g - fg) ** 2 + (2 + (255 - rm) / 256) * (b - fb) ** 2;
    if (d < bestD) {
      bestD = d;
      best = f;
    }
  }
  return best;
}

/** The color most of a lid element is drawn in. */
function mainColorOf(item: LidItem): string {
  return item.kind === 'text' || item.kind === 'symbol' ? item.color : (item.layers[0]?.colour ?? item.color);
}

function sameColor(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/** White on a dark ground, black on a light one: what is drawn on it so that it shows. */
function contrastOn(hex: string): string {
  const [r, g, b] = hexToRgb(hex);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 > 0.55 ? '#161616' : '#f7f7f5';
}

const lidColorNow = () => partColorsOf(settings).lidColor;
const lidFace = () => decorFaceSize(buildInputOf(settings, 'print'));

function showArtColors() {
  artColorsMount.replaceChildren();
  // Colored by height, everything on the lid is carved: it takes no color of its own.
  if (colorModeOf(settings) === 'layers') return;
  for (const item of settings.lidItems) {
    // Carved, an element is the lid's own color.
    if (item.finish === 'carved') continue;
    const name = lidItemLabel(item);
    const row = (label: string, value: string, set: (hex: string) => void, detected?: string) =>
      artColorsMount.append(
        paletteRow({
          label,
          value,
          options: paletteOptions(),
          ...(detected ? { detected } : {}),
          onChange: (hex) => {
            set(hex);
            touchLook();
            showLidStrip();
            triggerRebuild();
          },
        }),
      );
    if (item.kind === 'text' || item.kind === 'symbol') {
      row(name, item.color, (hex) => { item.color = hex; });
    } else {
      item.layers.forEach((layer, idx) =>
        row(item.layers.length > 1 ? `${name} ${idx + 1}` : name, layer.colour, (hex) => { layer.colour = hex; }, layer.detected),
      );
    }
    if (item.outline) row(`${name} outline`, item.outlineColor, (hex) => { item.outlineColor = hex; });
    if (item.plaque === 'color') row(`${name} plaque`, item.plaqueColor, (hex) => { item.plaqueColor = hex; });
  }
}

// ---- The row of things on the lid ----

const SVG_NS = 'http://www.w3.org/2000/svg';
const identityOf = (() => {
  const ids = new WeakMap<object, number>();
  let next = 0;
  return (o: object) => {
    let id = ids.get(o);
    if (id === undefined) ids.set(o, (id = ++next));
    return id;
  };
})();
const pictures = new Map<string, { key: string; node: SVGSVGElement }>();

/**
 * A small picture of a lid element as it prints: its own shapes, in its own colors, on the lid
 * color. The same node is handed back while nothing it shows has changed, so the strip leaves
 * the tile alone; the shapes are drawn in when they are ready (a font may still be loading).
 */
function itemPicture(item: LidItem): SVGSVGElement {
  const lid = lidColorNow();
  const key = JSON.stringify([
    item.kind, item.text, item.font, item.letterSpacing, item.symbolId, item.color, lid,
    item.layers.map((l) => [l.colour, identityOf(l.shapes)]),
  ]);
  const known = pictures.get(item.id);
  if (known && known.key === key) return known.node;

  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '-12 -12 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const ground = document.createElementNS(SVG_NS, 'rect');
  for (const [k, v] of [['x', '-12'], ['y', '-12'], ['width', '24'], ['height', '24'], ['rx', '3'], ['fill', lid]] as const) ground.setAttribute(k, v);
  svg.append(ground);
  pictures.set(item.id, { key, node: svg });

  const plain: LidItem = { ...item, textSize: 10, scale: 1, rotate: 0, offsetX: 0, offsetY: 0, outline: false, plaque: 'none' };
  void buildLidItem(plain, 20, 20)
    .then((built) => {
      if (!built) return;
      const b = bboxOf(built.layers.flatMap((l) => l.shapes));
      const cx = (b.minX + b.maxX) / 2;
      const cy = (b.minY + b.maxY) / 2;
      const k = 19 / Math.max(b.maxX - b.minX, b.maxY - b.minY, 1e-6);
      // Bottom layer first, so the layer that wins on the lid is drawn last here too.
      for (const layer of [...built.layers].reverse()) {
        const path = document.createElementNS(SVG_NS, 'path');
        path.setAttribute(
          'd',
          layer.shapes
            .flat()
            .map((r) => `M${r.map(([x, y]) => `${((x - cx) * k).toFixed(2)},${((cy - y) * k).toFixed(2)}`).join('L')}Z`)
            .join(''),
        );
        path.setAttribute('fill-rule', 'evenodd');
        path.setAttribute('fill', layer.colour);
        svg.append(path);
      }
    })
    .catch(() => {
      /* the tile keeps the lid color; the element itself still builds on the stage */
    });
  return svg;
}

function showLidStrip() {
  for (const id of pictures.keys()) if (!settings.lidItems.some((i) => i.id === id)) pictures.delete(id);
  lidStrip.setItems(
    settings.lidItems.map((item) => ({ id: item.id, label: lidItemLabel(item), picture: itemPicture(item) })),
    selectedId,
  );
}

/** Where a new element lands so it is not on top of the ones already there: the middle first,
 *  then under it, then over it. */
function freeSpot(): number {
  const face = lidFace();
  const step = Math.min((face ? face.height : 30) * 0.28, 12);
  const taken = settings.lidItems.map((i) => i.offsetY);
  for (const y of [0, -step, step]) {
    if (!taken.some((t) => Math.abs(t - y) < step * 0.5)) return Math.round(y);
  }
  return 0;
}

function lidIsFull(): boolean {
  if (settings.lidItems.length < MAX_LID_ITEMS) return false;
  toast(`The lid holds up to ${MAX_LID_ITEMS} things. Remove one to add another.`, { kind: 'warn' });
  return true;
}

function pushLidItem(item: LidItem) {
  settings.lidItems.push(item);
  touchLook();
  ensureLidVisible();
  pickLidItem(item.id);
  triggerRebuild(false, true);
}

/** Pick a lid element everywhere: its tab opens on the rail, its tile is ringed, and the Lid view
 *  puts its handles on it. */
function pickLidItem(id: string) {
  selectedId = id;
  showSettings();
  rail.open('artwork');
}

/** A changed element is shown again: its tile, its input, its settings and its color rows. */
function lidItemChanged() {
  touchLook();
  ensureLidVisible();
  showSettings();
  triggerRebuild();
}

function addLidItem(kind: LidItemKind) {
  if (lidIsFull()) return;
  // A picture is brought in first; its element is made when it has been read.
  if (kind === 'svg') return void svgAddCta.querySelector('input')?.click();
  if (kind === 'image') return void imageAddCta.querySelector('input')?.click();
  const crowded = settings.lidItems.length > 0;
  pushLidItem(
    makeLidItem(kind, {
      offsetY: freeSpot(),
      color: contrastOn(lidColorNow()),
      ...(kind === 'text' ? { text: 'TEXT', textSize: crowded ? 8 : 12 } : { scale: crowded ? 0.35 : 0.65 }),
    }),
  );
  // Straight to what makes it its own: the words, selected so typing replaces them.
  if (kind === 'text') {
    const field = artTextField.querySelector('textarea');
    field?.focus({ preventScroll: true });
    field?.select();
  }
}

function removeLidItem(id: string) {
  const at = settings.lidItems.findIndex((i) => i.id === id);
  if (at < 0) return;
  settings.lidItems.splice(at, 1);
  loadedPictures.delete(id);
  if (selectedId === id) selectedId = settings.lidItems[Math.min(at, settings.lidItems.length - 1)]?.id ?? null;
  touchLook();
  showSettings();
  triggerRebuild(false, true);
}

/** What can be put on the lid. */
const ADD_CHOICES = [
  { id: 'text', label: 'Text', icon: ICONS.lettering },
  { id: 'symbol', label: 'Icon', icon: ICONS.heart },
  { id: 'image', label: 'Image', icon: ICONS.image },
  { id: 'svg', label: 'SVG', icon: ICONS.svg },
];

const lidStrip = compactItemStrip({
  label: 'On the lid',
  items: [],
  selected: null,
  max: MAX_LID_ITEMS,
  onSelect: (id) => pickLidItem(id),
  onRemove: removeLidItem,
  add: {
    label: 'Add to the lid',
    layout: 'cards',
    choices: ADD_CHOICES,
    onAdd: (kind) => addLidItem(kind as LidItemKind),
  },
});

/** Over the add buttons while the lid is bare: what to do. It goes once something is on it. */
const emptyLidHint = emptyState({
  icon: ICONS.layout,
  title: 'Your lid is empty',
  body: 'Pick what to put on it below. Then drag it on the lid, resize it by a corner or turn it.',
});

const artTextField = textareaField({
  label: 'Lid text',
  value: selectedItem()?.text ?? '',
  placeholder: 'Type text for the lid',
  rows: 2,
  compact: true,
  onInput: (v) => {
    if (syncing) return;
    const item = selectedItem();
    if (!item) return;
    item.text = v;
    touchLook();
    showFontSample();
    showLidStrip();
    showArtColors();
    ensureLidVisible();
    triggerRebuild();
  },
});

const symbolPick = compactSymbolChooser({
  value: selectedItem()?.symbolId ?? 'material:star',
  title: 'Choose lid icon',
  allButton: 'tonal',
  onChange: (choice) => {
    if (syncing) return;
    const item = selectedItem();
    if (!item) return;
    item.symbolId = choice.id;
    item.symbolLabel = choice.label;
    touchLook();
    showLidStrip();
    showArtColors();
    ensureLidVisible();
    triggerRebuild();
  },
});

function normaliseRegionsToLayers(
  regions: { quantRgb: readonly [number, number, number]; components: { rings: [number, number][][] }[] }[],
  /** Told how the rings were centred and scaled, for a caller that maps a point back. */
  onFit?: (fit: { cx: number; cy: number; k: number }) => void,
): SavedArtLayer[] {
  const layers: SavedArtLayer[] = [];
  for (const reg of regions) {
    const rings = reg.components.flatMap((c) => c.rings);
    const islands = islandsFromContours(rings);
    if (!islands.length) continue;
    const hex = rgbToHex(reg.quantRgb);
    layers.push({ colour: hex, detected: hex, shapes: islands });
  }
  const all = layers.flatMap((l) => l.shapes);
  if (!all.length) return [];
  const b = bboxOf(all);
  const k = 1 / Math.max(b.maxX - b.minX, b.maxY - b.minY, 1e-6);
  const cx = (b.minX + b.maxX) / 2;
  const cy = (b.minY + b.maxY) / 2;
  onFit?.({ cx, cy, k });
  return layers.map((l) => ({
    ...l,
    shapes: mapShapes(l.shapes, ([x, y]) => [(x - cx) * k, (y - cy) * k]),
  }));
}

/** Read an SVG onto the lid: into `target` when one is given (a replacement), else as a new element. */
async function importSvgFile(file: File, target: LidItem | null) {
  const svgText = await file.text();
  const { parts, issues } = describeSvg(svgText);
  const trace = (choices: Record<number, SvgImportChoice>): SvgImportTrace | null => {
    try {
      const overrides: Record<number, SvgPartChoice> = {};
      for (const [index, c] of Object.entries(choices)) overrides[Number(index)] = { ...c };
      const set = parseSvg(svgText, { overrides, asPainted: true });
      const layers = normaliseRegionsToLayers(set.regions);
      if (!layers.length) return null;
      const paths = layers.map((l) => ({
        d: l.shapes
          .flat()
          .map((r) => `M${r.map(([x, y]) => `${(x * 96).toFixed(2)},${(-y * 96).toFixed(2)}`).join('L')}Z`)
          .join(''),
        fill: layers.length === 1 ? themeColor('--text', '#e6ebf2') : l.colour,
      }));
      return {
        viewBox: '-55 -55 110 110',
        paths,
        summary: layers.length > 1 ? `Prints in ${layers.length} colors.` : 'Prints as one crisp color.',
      };
    } catch {
      return null;
    }
  };
  const choices = await openSvgImport({
    svgText,
    name: file.name,
    parts,
    issues,
    thinAt: 'box lid size',
    trace,
  });
  if (!choices) return;
  const overrides: Record<number, SvgPartChoice> = {};
  for (const [index, c] of Object.entries(choices)) overrides[Number(index)] = { ...c };
  const set = parseSvg(svgText, { overrides, asPainted: true });
  const layers = normaliseRegionsToLayers(set.regions);
  if (!layers.length) {
    toast('Nothing in that SVG prints as a shape. Try another file.', { kind: 'error' });
    return;
  }
  if (target && settings.lidItems.includes(target)) {
    Object.assign(target, { kind: 'svg', fileName: file.name, layers });
    loadedPictures.delete(target.id);
    lidItemChanged();
  } else {
    if (lidIsFull()) return;
    pushLidItem(makeLidItem('svg', { fileName: file.name, layers, offsetY: freeSpot(), scale: settings.lidItems.length > 0 ? 0.4 : 0.65 }));
  }
  toast(`Loaded ${file.name}`, { kind: 'ok' });
}

function rgbaToCanvas(img: RgbaImage): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const ctx = c.getContext('2d')!;
  ctx.putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
  return c;
}

function toneToPreprocess(tone: ImageEditorState['tone'], removeBg: boolean) {
  const scale = (v: number) => Math.max(0.2, 1 + v / 100);
  return {
    ...DEFAULT_PREPROCESS,
    contrast: scale(tone.contrast),
    exposure: scale(tone.exposure),
    saturation: scale(tone.saturation),
    brightness: scale(tone.brightness),
    keepBackground: !removeBg,
  };
}

const PLAIN_TONE: ImageEditorState['tone'] = { contrast: 0, exposure: 0, saturation: 0, brightness: 0 };

/** The longest side in mm that a picture `aspect` wide for its height has on the lid at `scale`:
 *  what decides the smallest feature worth tracing, so nothing is kept that would be too fine. */
function lidPictureMm(scale: number, aspect = 1): number {
  const face = lidFace();
  return Math.max(10, pictureLongSideMm((face?.width ?? 40) * 0.92, (face?.height ?? 40) * 0.92, aspect, scale));
}

/** How wide the part of a picture that is traced is for its height: the crop's shape, or the
 *  picture's own. */
function tracedAspect(image: RgbaImage, crop: ImageEditorState['crop']): number {
  return ((crop?.w ?? 1) * image.width) / Math.max(1, (crop?.h ?? 1) * image.height);
}

/** How many colors a new picture opens with: one for each filament it has a color for, up to
 *  four. Three for every picture turned an orange beard grey. */
const openingColoursOf = (image: RgbaImage): number =>
  openingColours(
    findColours(preprocessImage(image, toneToPreprocess(PLAIN_TONE, true)), true).map((c) => nearestFilament(rgbToHex(c.rgb))),
  );

/** The drawing units one unit of a traced layer is shown as in the picture editor. */
const ART_UNITS = 96;

/**
 * Trace a picture into color layers. The picture's own colors are found first and handed to the
 * tracer, which merges the two most alike until `state.colours` are left: a color that looks
 * like nothing else in the picture keeps a filament however small it is. Asked only for a count,
 * the tracer keeps the biggest colors and a small one is folded into its neighbour.
 */
function traceImageWithState(
  base: RgbaImage,
  state: ImageEditorState,
  designMm: number,
  /** Told where the traced result sits in the picture, so a tap on it can be turned into a pixel. */
  onView?: (view: PictureView) => void,
): SavedArtLayer[] {
  const adjusted = preprocessImage(base, toneToPreprocess(state.tone, state.removeBg));
  // What the customer took out, put back, or recolored by tapping, applied in order.
  const edits = state.edits ?? [];
  const hasRecolor = edits.some((e) => e.op === 'recolor');
  const source = hasRecolor
    ? applyEditorEdits(adjusted, { removeBg: state.removeBg, edits, crop: state.crop }).image
    : adjusted;
  const traceRemoveBg = hasRecolor ? false : state.removeBg;
  const traceEdits = hasRecolor ? [] : edits.filter((e): e is { op: 'remove' | 'restore'; x: number; y: number } => e.op !== 'recolor');
  const candidates = findColours(source, traceRemoveBg, { crop: state.crop, edits: traceEdits });
  const found: { frame: TraceFrame | null } = { frame: null };
  const opts = {
    removeBg: traceRemoveBg,
    smoothing: clampNum(state.smoothing / 4, 0, 1),
    crop: state.crop,
    edits: traceEdits,
    designMm,
    onFrame: (frame: TraceFrame) => {
      found.frame = frame;
    },
  };
  const set =
    candidates.length > 0
      ? processImage(source, state.colours, {
          ...opts,
          customColors: candidates.map((c) => c.rgb),
          mergeInto: closestPairMapping(candidates, state.colours, sameFilament(candidates.map((c) => rgbToHex(c.rgb)))),
        })
      : processImage(source, state.colours, opts);
  return normaliseRegionsToLayers(set.regions, (fit) => {
    if (found.frame) onView?.(pictureViewOf(found.frame, fit, ART_UNITS));
  }).map((l) => ({ ...l, colour: nearestFilament(l.colour) }));
}

/** One id per found color, the same for two that start on the same filament: they print as one
 *  color, so they are one color from the start and a shade of black does not take the place a
 *  color of its own could have had. */
function sameFilament(found: string[]): number[] {
  const filaments = found.map(nearestFilament);
  return filaments.map((f) => filaments.indexOf(f));
}

/** The filament picked for each traced color of a picture, by the color it was traced as. */
const picksOf = (layers: SavedArtLayer[]): Record<string, string> =>
  Object.fromEntries(layers.filter((l) => l.detected).map((l) => [l.detected!.toLowerCase(), l.colour]));

function layersToSvgPaths(layers: SavedArtLayer[]) {
  return layers.map((l) => ({
    d: l.shapes
      .flat()
      .map((r) => `M${r.map(([x, y]) => `${(x * ART_UNITS).toFixed(2)},${(-y * ART_UNITS).toFixed(2)}`).join('L')}Z`)
      .join(''),
    detected: l.detected ?? l.colour,
    colour: l.colour,
  }));
}

/** Open the image editor on a picture: for `target` when one is given (edit or replace), else
 *  for a new element. */
async function openImageWizardFor(base: RgbaImage, name: string, target: LidItem | null) {
  const known = target ? loadedPictures.get(target.id) : undefined;
  const again = !!known && known.image === base;
  // The size the picture will have on the lid: its own, or the size a new one starts at.
  const scale = target?.scale ?? (settings.lidItems.length > 0 ? 0.4 : 0.65);
  const designMmFor = (state: ImageEditorState) => lidPictureMm(scale, tracedAspect(base, state.crop));
  let latestLayers: SavedArtLayer[] = [];
  /** Where the last trace sits in the picture; null when it found nothing. */
  const shown: { view: PictureView | null } = { view: null };
  const initial: Partial<ImageEditorState> =
    again && known.state
      ? known.state
      : {
          colours: target?.imageColours ?? openingColoursOf(base),
          removeBg: target?.imageRemoveBg ?? true,
          smoothing: 2,
          crop: null,
          tone: PLAIN_TONE,
        };

  const result = await openImageEditor({
    name,
    initial,
    // A picture just brought in is cropped first; one opened again goes straight to its result.
    startWithCrop: !again,
    ...(again && target ? { initialColourPicks: picksOf(target.layers) } : {}),
    renderOriginal: (tone) => rgbaToCanvas(preprocessImage(base, toneToPreprocess(tone, false))),
    trace: (state) => {
      shown.view = null;
      try {
        const layers = traceImageWithState(base, state, designMmFor(state), (view) => {
          shown.view = view;
        });
        latestLayers = layers;
        if (!layers.length) return null;
        return {
          viewBox: '-55 -55 110 110',
          layers: layersToSvgPaths(layers),
          summary: layers.length === 1 ? 'Prints in 1 crisp color.' : `Prints in ${layers.length} colors.`,
        };
      } catch {
        latestLayers = [];
        return null;
      }
    },
    // A tap on the result: the part of the picture under it, to take out or to bring back.
    markAt: (state, x, y) => {
      const view = shown.view;
      if (!view) return null;
      const accent = themeColorHex('--accent', 0x4c8dff);
      const mark = pictureMarkAt(
        preprocessImage(base, toneToPreprocess(state.tone, state.removeBg)),
        { removeBg: state.removeBg, edits: state.edits ?? [], crop: state.crop },
        view.x + x * view.scale,
        view.y + y * view.scale,
        [(accent >> 16) & 255, (accent >> 8) & 255, accent & 255],
      );
      if (!mark) return null;
      const { box } = mark;
      return {
        op: mark.op,
        edit: mark.edit,
        image: rgbaToCanvas({ data: mark.rgba, width: box.w, height: box.h }),
        x: (box.x - view.x) / view.scale,
        y: (box.y - view.y) / view.scale,
        width: box.w / view.scale,
        height: box.h / view.scale,
      };
    },
  });

  if (!result) return;
  const traced = latestLayers.length ? latestLayers : traceImageWithState(base, result.state, designMmFor(result.state));
  if (!traced.length) {
    toast('Could not trace foreground shapes from this image.', { kind: 'warn' });
    return;
  }
  const picture = {
    fileName: name,
    layers: traced.map((l, idx) => ({ ...l, colour: result.colours[idx] ?? l.colour })),
    imageColours: result.state.colours,
    imageRemoveBg: result.state.removeBg,
  };
  if (target && settings.lidItems.includes(target)) {
    Object.assign(target, { kind: 'image', ...picture });
    loadedPictures.set(target.id, { image: base, state: result.state, tracedMm: designMmFor(result.state) });
    lidItemChanged();
  } else {
    if (lidIsFull()) return;
    const item = makeLidItem('image', { ...picture, offsetY: freeSpot(), scale: settings.lidItems.length > 0 ? 0.4 : 0.65 });
    loadedPictures.set(item.id, { image: base, state: result.state, tracedMm: designMmFor(result.state) });
    pushLidItem(item);
  }
  toast(`Loaded ${name}`, { kind: 'ok' });
}

/** Trace an element's picture again after its color count or background choice changed, or
 *  (`forSize`) its size on the lid. A filament picked for a color stays with that color. */
function retraceImage(item: LidItem, forSize = false) {
  const picture = loadedPictures.get(item.id);
  if (!picture) return;
  const state: ImageEditorState = {
    ...(picture.state ?? { smoothing: 2, crop: null, tone: PLAIN_TONE }),
    colours: item.imageColours,
    removeBg: item.imageRemoveBg,
  };
  picture.state = state;
  const mm = lidPictureMm(item.scale, tracedAspect(picture.image, state.crop));
  picture.tracedMm = mm;
  const layers = traceImageWithState(picture.image, state, mm);
  if (!layers.length) {
    // A size that leaves nothing to trace keeps the shapes it had, and says nothing.
    if (!forSize) toast('Could not trace foreground shapes from this image.', { kind: 'warn' });
    return;
  }
  const picks = picksOf(item.layers);
  item.layers = layers.map((l) => ({ ...l, colour: picks[(l.detected ?? l.colour).toLowerCase()] ?? l.colour }));
  // The size path changes no choice of the customer's and leaves the box as it is posed.
  if (forSize) {
    showSettings();
    triggerRebuild();
  } else lidItemChanged();
}

async function importImageFile(file: File, target: LidItem | null) {
  if (!target && lidIsFull()) return;
  if (file.type === 'image/svg+xml' || file.name.toLowerCase().endsWith('.svg')) {
    await importSvgFile(file, target);
    return;
  }
  try {
    const img = await loadFileToImage(file);
    await openImageWizardFor(img, file.name, target);
  } catch (err) {
    toast(`Could not load image: ${err instanceof Error ? err.message : String(err)}`, { kind: 'error' });
  }
}

// A picture dropped anywhere on the page goes to the lid as a new element: an SVG through the
// SVG import, a photo through the image editor. On `window`, so a file dropped beside a drop
// zone does not navigate the page to it.
let dropImportOpen = false;
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => {
  e.preventDefault();
  const f = e.dataTransfer?.files?.[0];
  if (!f || dropImportOpen) return;
  if (!f.type.startsWith('image/') && !/\.(svg|png|jpe?g|webp)$/i.test(f.name)) {
    toast('That file type is not supported. Drop a PNG, JPG or SVG.', { kind: 'warn' });
    return;
  }
  if (!styleMeta(settings.style).decoratable) {
    toast('Open Tray has no lid. Pick a box with a lid to add a picture.', { kind: 'warn' });
    return;
  }
  dropImportOpen = true;
  void importImageFile(f, null).finally(() => {
    dropImportOpen = false;
  });
});

const PICTURE_TYPES = 'image/png,image/jpeg,image/webp';
const SVG_TYPES = '.svg,image/svg+xml';
const firstOf = (use: (file: File) => void) => (files: File[]) => {
  const f = files[0];
  if (f) use(f);
};

// Never shown: the "SVG" and "Image" choices of the plus tile open these two file dialogs.
const svgAddCta = uploadCta({ label: 'Add SVG', accept: SVG_TYPES, onFiles: firstOf((f) => void importImageFile(f, null)) });
const imageAddCta = uploadCta({ label: 'Add image', accept: PICTURE_TYPES, onFiles: firstOf((f) => void importImageFile(f, null)) });
svgAddCta.hidden = true;
imageAddCta.hidden = true;

const svgReplace = uploadCta({
  label: 'Replace SVG',
  accept: SVG_TYPES,
  icon: ICONS.upload,
  onFiles: firstOf((f) => void importImageFile(f, selectedItem())),
});

const imageEditBtn = button({
  label: 'Edit image…',
  icon: ICONS.image,
  emphasis: 'secondary',
  onClick: () => {
    const item = selectedItem();
    const picture = item ? loadedPictures.get(item.id) : undefined;
    if (item && picture) void openImageWizardFor(picture.image, item.fileName || 'image', item);
  },
});
const imageEditRow = buttonRow(imageEditBtn);

const imageReplace = uploadCta({
  label: 'Replace image',
  accept: PICTURE_TYPES,
  icon: ICONS.upload,
  onFiles: firstOf((f) => void importImageFile(f, selectedItem())),
});

const openTopArtNote = el('p', {
  className: 'bg-art-note',
  text: 'Open Tray has no lid. Pick any lidded or hinged box on the left to add patterns, text, icons, SVGs, or images.',
});

const symbolRow = symbolPick;
const artworkBody = [
  openTopArtNote,
  emptyLidHint,
  lidStrip.root,
  artTextField,
  fonts,
  symbolRow,
  svgReplace,
  imageEditRow,
  imageReplace,
  itemControls.imageColours,
  itemControls.imageRemoveBg,
  svgAddCta,
  imageAddCta,
];
const artSection = section({ title: 'On the lid', body: artworkBody });

// ---------------------------------------------------------------------------
// 6. VISIBILITY & SINGLE STATE SYNC PATH
// ---------------------------------------------------------------------------
function applyVisibility() {
  const m = styleMeta(settings.style);
  const isCustomDividers = settings.dividerLayout !== null;
  const hasDividers = dividersPanel.hasDividers();
  const item = m.decoratable ? selectedItem() : null;
  const hasArt = m.decoratable && settings.lidItems.length > 0;
  const hasPat = m.decoratable && settings.patternEnabled;
  const isText = item?.kind === 'text';
  const isSym = item?.kind === 'symbol';
  const isSvg = item?.kind === 'svg';
  const isImg = item?.kind === 'image';
  const hasLoadedLayers = !!item && (isSvg || isImg) && item.layers.length > 0;
  // Colored by height, what is on the lid is carved, whatever each element's own finish.
  const layered = colorModeOf(settings) === 'layers';
  const carvedItem = !!item && (layered || item.finish === 'carved');

  // A box with a lid face has "Lid design" where another has a plain "Top" view.
  viewHeader.setViewVisible('lid', m.decoratable);
  viewHeader.setViewVisible('top', !m.decoratable);
  viewHeader.setViewVisible('sections', isCustomDividers || sectionsShown);
  if (sectionsShown) {
    viewHeader.setValue('sections');
  } else {
    viewHeader.setValue(viewOf(camAngle));
    // Lid design starts or ends with it; that shows everything again itself.
    if (syncLidDesign()) return;
  }

  // Style blurb & stage pose bar (about the 3D model: away in Lid design or Sections)
  styleBlurb.textContent = m.blurb;
  poseBar.root.hidden = !m.hasLid || lidShown || sectionsShown;
  showStageHint();

  // Fit & box extras (under the tiles on Style; hides completely on Open Tray)
  controls.fit.hidden = !m.hasLid;
  controls.latchCount.hidden = !m.hasLatchCount;
  const gripOnLid = settings.style === 'slide-lid-rail';
  controls.grips.hidden = !m.hasGrips || gripOnLid;
  lidGripRow.hidden = !gripOnLid;
  controls.tread.hidden = !m.hasTread;
  controls.badgeRecess.hidden = !m.hasBadgeRecess;
  // Colored by height, the lid's face is its first layers: it has to stay on the plate.
  controls.lidFaceUp.hidden = !m.hasFaceUpLid || colorModeOf(settings) === 'layers';

  // Size
  controls.height.hidden = m.isPip;
  controls.baseHeight.hidden = !m.isPip;
  controls.lidHeight.hidden = !m.isPip;
  controls.cornerRadius.hidden = !m.hasCornerRadius;

  // Dividers
  controls.cols.hidden = isCustomDividers;
  controls.rows.hidden = isCustomDividers;
  controls.dividerHeightRatio.hidden = !hasDividers;
  controls.floorScoop.hidden = !m.hasFloorScoop;
  dividersPanel.paint();

  // Pattern (the picker is on the right; with "None" picked one quiet line keeps the tab)
  patternNote.hidden = !(m.decoratable && !hasPat);
  controls.patternOn.hidden = !hasPat;
  controls.patternFinish.hidden = !hasPat;
  // One layer is all some lids take: nothing to choose.
  const depthChoice = maxArtDepth() > DEPTH_STEP;
  controls.artDepth.hidden = !(hasPat && depthChoice);
  // With no room between the thinnest line that prints and the widest the pattern takes,
  // there is nothing to choose.
  patternLineRow.hidden = !(hasPat && patternLine.kind !== 'none' && patternLine.max > PRINT_BAND + 0.05);
  controls.patternScale.hidden = !hasPat;
  controls.patternAngle.hidden = !hasPat;
  patternNudge.hidden = !hasPat;
  controls.patternHalo.hidden = !(hasPat && hasArt);

  // Left rail: the tab is named after the lid element that is picked, its heading names that
  // element, and it holds its settings (it hides when every row is hidden: nothing on the lid)
  const named = (fallback: string) => (item ? lidItemTitle(item, settings.lidItems) : fallback);
  if (isSym) {
    rail.setLabel('artwork', 'Icon', { title: named('Lid icon'), icon: ICONS.heart });
  } else if (isSvg) {
    rail.setLabel('artwork', 'SVG', { title: named('Lid SVG'), icon: ICONS.image });
  } else if (isImg) {
    rail.setLabel('artwork', 'Image', { title: named('Lid image'), icon: ICONS.image });
  } else {
    rail.setLabel('artwork', 'Text', { title: named('Lid text'), icon: ICONS.lettering });
  }
  itemControls.textSize.hidden = !isText;
  itemControls.letterSpacing.hidden = !isText;
  itemControls.textBold.hidden = !isText;
  itemControls.scale.hidden = !(isSym || hasLoadedLayers);
  lookRow.hidden = !item || layered;
  itemControls.outlineWidth.hidden = !(item && !carvedItem && item.outline);
  itemControls.plaque.hidden = !item;
  itemControls.plaque.setOptionVisible('color', !carvedItem);
  itemDivider.hidden = !item;
  itemDepthRow.hidden = !(item && depthChoice);
  if (item) showLookPictures(item);
  itemControls.rotate.hidden = !item;
  artNudge.hidden = !item;
  itemResetRow.hidden = !item;
  if (item) itemResetBtn.setLabel(`Reset ${KIND_WORD[item.kind]} settings`);

  // Colors
  const coloring = colorModeOf(settings);
  controls.colorMode.hidden = !m.hasLid;
  boxColorRow.hidden = coloring !== 'one';
  controls.layerColor.hidden = coloring !== 'layers';
  restColorRow.hidden = coloring !== 'layers';
  controls.bodyColor.hidden = coloring !== 'parts';
  controls.lidColor.hidden = coloring !== 'parts';
  controls.latchColor.hidden = !(coloring === 'parts' && settings.style === 'pip-rugged');
  controls.patternColor.hidden = !(hasPat && settings.patternFinish === 'inlay');
  // Carved, an element has the lid's color: there is nothing to pick for it.
  artColorsMount.hidden = !(hasArt && !layered && settings.lidItems.some((i) => i.finish !== 'carved'));

  // Right panel: what the open tab is about. Pattern: the pattern picker, three to a row down
  // the panel. Every other tab: what is on the lid, then the picked element's input.
  const rightIsPatterns = m.decoratable && rail.getValue() === 'pattern';
  patternPicker.hidden = !rightIsPatterns;
  artSection.hidden = rightIsPatterns;
  const picture = item ? loadedPictures.get(item.id) : undefined;
  openTopArtNote.hidden = m.decoratable;
  lidStrip.root.hidden = !m.decoratable;
  emptyLidHint.hidden = !(m.decoratable && settings.lidItems.length === 0);
  artTextField.hidden = !isText;
  fonts.hidden = !isText;
  symbolRow.hidden = !isSym;
  svgReplace.hidden = !isSvg;
  imageEditRow.hidden = !(isImg && picture);
  imageReplace.hidden = !isImg;
  itemControls.imageColours.hidden = !(isImg && picture);
  itemControls.imageRemoveBg.hidden = !(isImg && picture);

  rail.refresh();
}

function showSettings() {
  syncing = true;
  try {
    if (!selectedItem()) selectLast();
    syncSizeBounds();
    syncControls(settings, controls);
    boxColorRow.setValue(settings.bodyColor);
    restColorRow.setValue(settings.bodyColor);
    patternPicker.setValue(shownPattern());
    patternNudge.setValue({ x: settings.patternOffsetX, y: settings.patternOffsetY });
    itemDepthRow.setValue(settings.artDepth);
    lidGripRow.setValue(settings.grips);
    const item = selectedItem();
    if (item) {
      syncControls(item, itemControls);
      lookRow.setValue(lookOf(item));
      artTextField.setValue(item.text);
      if (item.kind === 'text') {
        fonts.setValue(item.font);
        item.font = fonts.getValue();
      }
      if (item.kind === 'symbol') symbolPick.setValue(item.symbolId);
      artNudge.setValue({ x: item.offsetX, y: item.offsetY });
    }
    showFontSample();
    poseBar.setValue(settings.pose);
    measureBar.setValue(settings.dimMode);
    showLidStrip();
    showArtColors();
    refreshUnitDisplays();
    applyVisibility();
    if (lidShown) lidView.select(selectedId);
  } finally {
    syncing = false;
  }
  void showPatternLine();
}

// ---------------------------------------------------------------------------
// 7. CHROME, STAGE & EXPORT
// ---------------------------------------------------------------------------
const header = generatorHeader({
  title: '3D Box Generator',
  hideCredit: true,
});

const historyRow = historyControls({
  onUndo: () => history.undo(),
  onRedo: () => history.redo(),
});

const history = undoHistory({
  snapshot: () => JSON.stringify(serializeSettings(settings)),
  apply: (snap) => {
    const raw = JSON.parse(snap) as Record<string, unknown>;
    settings = coerceSettings(raw);
    if (!settings.dividerLayout && sectionsShown) sectionsShown = false;
    if (!selectedItem()) selectLast();
    currentT = settings.pose === 'open' ? 1 : 0;
    targetT = currentT;
    showSettings();
    triggerRebuild(false);
  },
  onState: (s) => historyRow.setState(s),
  keys: true,
});

const guideBtn = iconButton({
  icon: ICONS.help,
  label: 'Box guide & tour',
  emphasis: 'secondary',
  onClick: () => openOnboarding(onboardingHost),
});

const resetBtn = button({
  label: 'Reset all settings',
  icon: ICONS.rotateLeft,
  emphasis: 'secondary',
  onClick: () => {
    settings = defaultSettings();
    loadedPictures.clear();
    finishesBeforeLayers = null;
    selectLast();
    userEditedSize = false;
    userEditedLook = false;
    currentT = settings.pose === 'open' ? 1 : 0;
    targetT = currentT;
    showSettings();
    triggerRebuild(true);
    history.commit();
    toast('Settings reset', { kind: 'ok' });
  },
});

const footer = sidebarFooter({
  formats: [{ id: '3mf', label: '3MF' }],
  onExport: async (format) => {
    if (format !== '3mf') throw new Error(`Unknown format: ${format}`);
    const built = await loop.settled();
    const tooBig = built.output.diagnostics.some((d) => d.oversize);
    if (tooBig && !(await askOversize(built.output.printFootprint, [built.input.plateWidth, built.input.plateDepth]))) return;

    // Always export the flat Z = 0 print-plate pose with export centering & rotation
    const wantWatermark = !import.meta.env.DEV;
    const exportOutput = await worker.call({
      ...built.input,
      ...partColorsOf(settings),
      pose: 'print',
      forExport: true,
      watermark: wantWatermark,
    });
    assertExportable(blocking(exportOutput.diagnostics));

    const m = styleMeta(settings.style);
    // The picture a slicer shows for the file: the box as the stage shows it.
    const cover = await viewer.renderCoverPng(512).catch(() => null);
    downloadThreeMF(
      toExportParts(exportOutput.parts, !m.isPip),
      {
        title: `3D Box — ${m.name}`,
        generator: 'box-generator',
        application: 'Vostok Labs 3D Box Generator',
        buildId: import.meta.env.VITE_BUILD_ID,
        plateSize: plateSize(loadPlateChoice()),
        ...(cover ? { cover: new Uint8Array(await cover.arrayBuffer()) } : {}),
      },
      `${settings.style}-box.3mf`,
    );
    licenseAfterExport({ lifetimeHref: BRAND.urls.boxGeneratorLifetimeLicence });
  },
  onSave: () =>
    downloadFile(
      JSON.stringify(markProject(PROJECT_FILE, serializeSettings(settings)), null, 2),
      projectFileName(PROJECT_FILE, 'box-generator-project'),
      'application/json',
    ),
  onLoad: (file?: File) => file && openProjectFile(file),
  projectFileType: PROJECT_FILE.fileType,
  themeStorageKey: 'box-generator-theme',
});

/** Load's one path: a picked file and a file the installed app was opened with both come here. */
function openProjectFile(file: File) {
  return readProjectFile(
    file,
    (data) => {
      settings = coerceSettings((data && typeof data === 'object' ? data : {}) as Record<string, unknown>);
      loadedPictures.clear();
      finishesBeforeLayers = null;
      selectLast();
      userEditedSize = false;
      // The file says how the box looks: that is a choice made.
      userEditedLook = true;
      currentT = settings.pose === 'open' ? 1 : 0;
      targetT = currentT;
      showSettings();
      triggerRebuild(true);
      history.reset();
      toast('Project loaded', { kind: 'ok' });
    },
    PROJECT_FILE,
  );
}

const status = stageStatus('Building…');

const stageCanvas = el('div', { className: 'bg-stage-canvas' });

const poseBar = previewBar<PoseMode>({
  label: 'Pose',
  modes: {
    label: 'Pose',
    options: [
      { value: 'closed', label: 'Closed' },
      { value: 'open', label: 'Open' },
      { value: 'print', label: 'Print Plate' },
    ],
    value: settings.pose,
    onChange: (v) => {
      if (syncing) return;
      setPose(v);
    },
  },
});

/** Show the box closed, open or on the print plate. */
function setPose(v: PoseMode) {
  const prev = settings.pose;
  settings.pose = v;
  poseBar.setValue(v);
  openedForDividers = false;
  showStageHint();
  if (prev !== 'print' && v !== 'print') {
    targetT = v === 'open' ? 1 : 0;
    if (effectiveMotion() === 'reduced') {
      currentT = targetT;
      applyPoseAt(currentT);
    } else {
      lastFrameMs = performance.now();
    }
  } else {
    currentT = targetT = v === 'open' ? 1 : 0;
    if (v === 'print') {
      activeArticulation = null;
      resetLayers();
    }
    triggerRebuild(false);
  }
}

/** A camera preset asked for: the view moves to it, as it always has. From the top, a box with a
 *  lid face is in Lid design. */
function setAngle(angle: 'iso' | 'top') {
  if (sectionsShown) {
    sectionsShown = false;
    dividersPanel.clearPick();
    dividersPanel.paint();
  }
  viewer.setView(angle);
  camAngle = angle;
  viewHeader.setValue(viewOf(angle));
  syncLidDesign();
  applyVisibility();
  paintArrows();
}

function setSectionsView(on: boolean) {
  if (on === sectionsShown) return;
  sectionsShown = on;
  if (on) {
    if (lidShown) {
      camAngle = 'iso';
      viewer.setView('iso');
      syncLidDesign();
    }
    dividersPanel.pickDefault();
  } else {
    dividersPanel.clearPick();
  }
  applyVisibility();
  paintArrows();
}
/** The header's view for a camera preset: from the top, a box with a lid face is in Lid design. */
const viewOf = (angle: 'iso' | 'top'): 'iso' | 'lid' | 'top' =>
  angle === 'iso' ? 'iso' : styleMeta(settings.style).decoratable ? 'lid' : 'top';

const sizesBar = previewBar({
  label: 'Overlay',
  toggles: [
    {
      id: 'sizes',
      label: 'Sizes',
      pressed: showSizes,
      title: 'Show length, width and height on the 3D preview.',
      onToggle: (on) => {
        showSizes = on;
        writeSizesPref(on);
        showStageHint();
        paintArrows();
        dividersPanel.paint();
      },
    },
  ],
});

/** What the size arrows measure, beside the switch that shows them: the same choice as "Measure
 *  from" in the Size tab, where the arrows are. */
const measureBar = previewBar<DimMode>({
  label: 'Measure from',
  modes: {
    label: 'Measure from',
    options: [
      { value: 'inside', label: 'Inside' },
      { value: 'outside', label: 'Outside' },
    ],
    value: settings.dimMode,
    onChange: (v) => setMeasure(v),
  },
});

const VIEW_HELP = [
  { input: 'Drag', does: 'Rotate' },
  { input: 'Right-drag', does: 'Pan' },
  { input: 'Scroll', does: 'Zoom' },
];
const LID_HELP = [{ input: 'Drag or click the lid', does: 'Open or close' }];
const SIZE_HELP = [
  { input: 'Drag a size', does: 'Resize' },
  { input: 'Click a size', does: 'Type your own' },
];
const LID_VIEW_HELP = [
  { input: 'Drag', does: 'Move' },
  { input: 'Drag a corner', does: 'Resize' },
  { input: 'Round grip', does: 'Turn' },
  { input: 'Arrow keys', does: 'Nudge' },
  { input: 'Delete', does: 'Remove' },
];
const SECTIONS_VIEW_HELP = [
  { input: 'Drag a divider', does: 'Resize sections' },
  { input: 'Click +', does: 'Add or split section' },
  { input: 'Click a size', does: 'Type exact size' },
  { input: 'Delete', does: 'Remove section' },
];
const stageHelpList = stageHelp({ rows: VIEW_HELP });
/** The hint names the lid only while there is one to take hold of. */
function showStageHint() {
  if (sectionsShown) {
    sizesBar.root.hidden = false;
    measureBar.root.hidden = true;
    stageHelpList.setRows(SECTIONS_VIEW_HELP);
    if (loop.latest) updateStatusLine(loop.latest);
    return;
  }
  // The sizes and what they measure are about the 3D model: away while the Lid view is shown.
  sizesBar.root.hidden = lidShown;
  if (loop.latest) updateStatusLine(loop.latest);
  if (lidShown) {
    measureBar.root.hidden = true;
    stageHelpList.setRows(LID_VIEW_HELP);
    return;
  }
  hideRotateHint?.();
  const lid = styleMeta(settings.style).hasLid && settings.pose !== 'print';
  const sizes = showSizes && settings.pose !== 'print';
  // Inside or outside is asked only while there are arrows to say it of.
  measureBar.root.hidden = !sizes;
  stageHelpList.setRows([...VIEW_HELP, ...(lid ? LID_HELP : []), ...(sizes ? SIZE_HELP : [])]);
}

/** The toolbar over the stage: 3D, Lid design (Top on a box with no lid), or Sections when custom
 *  dividers are active; with the plate picker and the view's own switches under it. */
const viewHeader = stageHeader<'iso' | 'lid' | 'top' | 'sections'>({
  label: 'View',
  views: {
    label: 'View',
    options: [
      { value: 'iso', label: '3D', icon: ICONS.rotate3d },
      { value: 'lid', label: 'Lid design', icon: ICONS.layout },
      { value: 'top', label: 'Top', icon: ICONS.frame },
      { value: 'sections', label: 'Sections', icon: ICONS.grid },
    ],
    value: 'iso',
    onChange: (v) => {
      if (v === 'sections') setSectionsView(true);
      else setAngle(v === 'iso' ? 'iso' : 'top');
    },
  },
  below: [poseBar.root, sizesBar.root, measureBar.root],
});

const shell = appShell({
  topbar: topbarLinks({
    themeToggle: false,
    // Sold on Buy Me a Coffee; the terms match the licence document the buyer receives.
    lifetimeLicence: {
      product: '3D Box Generator',
      href: BRAND.urls.boxGeneratorLifetimeLicence,
      terms: [
        'Sell digital files',
        'Pay once, get a lifetime license',
        'Sell physical prints',
        'No subscription',
        'No credit or attribution required',
      ],
    },
  }),
  phone: true,
  left: {
    compact: true,
    header: [header],
    scroll: [rail],
    footer: [buttonRow(historyRow, resetBtn, guideBtn)],
    credit: panelCredit({ title: '3D Box Generator', updates: { entries: CHANGELOG, title: 'Updates' } }),
  },
  stage: [
    stageCanvas,
    dividersPanel.stageRoot,
    viewHeader.root,
    busy,
    status.root,
    stageHelpList,
  ],
  right: {
    scroll: [artSection, patternPicker],
    footer: [footer],
  },
});

document.getElementById('app')!.append(shell.root);

const viewer = createViewer(stageCanvas, { frame: { fill: 0.56 }, alpha: true });
const arrows = sizeArrows(viewer);

function partsBounds(parts: BoxPartMesh[]): { min: [number, number, number]; max: [number, number, number] } | null {
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (const p of parts) {
    const v = p.vertProperties;
    for (let i = 0; i < v.length; i += 3) {
      const x = v[i]!;
      const y = v[i + 1]!;
      const z = v[i + 2]!;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (z < minZ) minZ = z;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
      if (z > maxZ) maxZ = z;
    }
  }
  if (!Number.isFinite(minX)) return null;
  return { min: [minX, minY, minZ], max: [maxX, maxY, maxZ] };
}

type SizeSide = 'length' | 'width' | 'height';

function paintArrows() {
  const built = loop.latest;
  const whole = showSizes && built && !lidShown && !sectionsShown ? partsBounds(built.output.parts) : null;
  if (!built || !whole) {
    arrows.set(null);
    return;
  }
  const boxes = built.output.sizeBoxes;
  if (!boxes) {
    // The print plate: how much of the plate the parts take, to read and not to change.
    arrows.set({
      min: whole.min,
      max: whole.max,
      labels: {
        x: units.format(whole.max[0] - whole.min[0]),
        y: units.format(whole.max[1] - whole.min[1]),
        z: units.format(whole.max[2] - whole.min[2]),
      },
    });
    return;
  }
  // The arrows say what the Size tab says: the room inside the box, or the box itself. Either
  // way they end on what is measured and stand clear of the whole model, so a latch or a hinge
  // is never taken for the size of the box.
  const inside = built.input.dimMode === 'inside';
  const box = inside ? boxes.inner : boxes.outer;
  const [l, w, h] = inside ? built.output.innerDims : built.output.outerDims;
  arrows.set({
    min: box.min,
    max: box.max,
    labels: {
      x: `Length ${units.format(l)}`,
      y: `Width ${units.format(w)}`,
      z: `Height ${units.format(h)}`,
    },
    onPress: (axis, at) => {
      const side: SizeSide = axis === 'x' ? 'length' : axis === 'y' ? 'width' : 'height';
      const label = axis === 'x' ? 'Length' : axis === 'y' ? 'Width' : 'Height';
      const shown = axis === 'x' ? l : axis === 'y' ? w : h;
      stageValueBox({
        host: stageCanvas,
        at,
        label,
        value: Number(bareSize(shown)),
        unit: units.get(),
        onCommit: (v) => typeSize(side, String(v), shown),
      });
    },
  });
}

/** A size as its number alone, in the unit in use: what a size's field opens holding. */
function bareSize(mm: number): string {
  return units.format(mm).replace(/\s*(mm|in)$/, '');
}

/**
 * A size typed over an arrow on the stage. What is typed is taken as a change to the size
 * shown, and the setting behind the arrow moves by the same amount: a hinged box's height is
 * its two halves, which share the change. The slider's own limits hold, and the arrow then says
 * what the box became.
 */
function typeSize(side: SizeSide, typed: string, shown: number) {
  const n = parseFloat(typed.replace(',', '.'));
  if (!Number.isFinite(n) || n <= 0) return;
  const change = units.parse(n, typed) - shown;
  const b = sizeBoundsFor(settings.style, settings.dimMode);
  // To a hundredth: `showSettings` moves each slider's steps to pass through its size, so the
  // number typed is the number the arrow then says.
  const fine = (v: number) => Math.round(v * 100) / 100;
  if (side === 'length') settings.length = clampNum(fine(settings.length + change), b.minL, b.maxL);
  else if (side === 'width') settings.width = clampNum(fine(settings.width + change), b.minW, b.maxW);
  else if (styleMeta(settings.style).isPip) {
    // Two halves make the height: each takes its share of the change, the bottom's to a tenth.
    const whole = settings.baseHeight + settings.lidHeight;
    const base = clampNum(Math.round((settings.baseHeight + (change * settings.baseHeight) / whole) * 10) / 10, b.minHalf, 65);
    settings.lidHeight = clampNum(fine(whole + change - base), b.minHalf, 55);
    settings.baseHeight = base;
  } else settings.height = clampNum(fine(settings.height + change), b.minH, b.maxH);
  userEditedSize = true;
  showSettings();
  triggerRebuild();
}

/**
 * A size arrow dragged on the stage: the sizes of the box the drag began on (`from`), moved by
 * as far as the arrow was dragged, in the slider's own steps. Worked out from that box every
 * time, so a long drag does not add up the rounding of its steps. Nothing is rebuilt until the
 * drag reaches the next step.
 */
function dragSize(side: SizeSide, from: BoxBuildInput, change: number) {
  const b = sizeBoundsFor(settings.style, settings.dimMode);
  const half = (v: number) => Math.round(v * 2) / 2;
  let changed = false;
  const put = (key: SizeKey, v: number) => {
    if (settings[key] === v) return;
    settings[key] = v;
    changed = true;
  };
  if (side === 'length') put('length', clampNum(Math.round(from.length + change), b.minL, b.maxL));
  else if (side === 'width') put('width', clampNum(Math.round(from.width + change), b.minW, b.maxW));
  else if (styleMeta(settings.style).isPip) {
    const whole = from.baseHeight + from.lidHeight;
    const base = clampNum(half(from.baseHeight + (change * from.baseHeight) / whole), b.minHalf, 65);
    put('lidHeight', clampNum(half(whole + change - base), b.minHalf, 55));
    put('baseHeight', base);
  } else put('height', clampNum(half(from.height + change), b.minH, b.maxH));
  if (!changed) return;
  userEditedSize = true;
  showSettings();
  triggerRebuild();
}
viewer.controls.addEventListener('start', () => {
  refitNext = false;
  viewHeld = true;
});
viewer.controls.addEventListener('end', () => {
  viewHeld = false;
});

/** One hop of the lid, start (0) to finish (1), as a share of how far the hint moves it: up and
 *  back, then a smaller one. */
const hop = (u: number) => (u < 0.6 ? Math.sin((Math.PI * u) / 0.6) : 0.4 * Math.sin((Math.PI * (u - 0.6)) / 0.4));

/**
 * The hint that the box opens, on a frame where the lid is at rest. Only the lid's layer moves:
 * the camera, the framing and the sizes stay as they are. With reduced motion there is no hint;
 * the stage's help still says the lid opens.
 */
function playLidHint() {
  if (settings.pose === 'open' || lidGrab) lidKnown = true;
  const art = activeArticulation;
  const can =
    !lidKnown &&
    hintsShown < HINT_WAITS.length &&
    !!art &&
    art.durationMs > 0 &&
    settings.pose === 'closed' &&
    currentT === 0 &&
    !viewHeld &&
    !lidShown &&
    !document.hidden &&
    effectiveMotion() !== 'reduced';
  if (!can || !art) {
    // Cut short, the lid goes back where it belongs; the wait starts over.
    if (hintStart) applyPoseAt(currentT);
    hintStart = 0;
    hintDue = 0;
    return;
  }
  const now = performance.now();
  if (!hintStart) {
    if (!hintDue) hintDue = now + HINT_WAITS[hintsShown]!;
    if (now < hintDue) return;
    hintStart = now;
  }
  // A hop takes as long as the lid takes to open.
  const u = (now - hintStart) / art.durationMs;
  if (u >= 1) {
    hintStart = 0;
    hintDue = 0;
    hintsShown++;
    applyPoseAt(0);
    return;
  }
  for (const [groupId, tf] of evaluateLidHint(art, hop(u))) {
    const g = viewer.layer(groupId);
    g.position.set(tf.position[0], tf.position[1], tf.position[2]);
    g.quaternion.set(tf.quaternion[0], tf.quaternion[1], tf.quaternion[2], tf.quaternion[3]);
  }
}

viewer.onFrame(() => {
  if (currentT === targetT) return playLidHint();
  hintStart = 0;
  hintDue = 0;
  // A lid in the hand follows it whatever the motion setting: that is the hand's own movement,
  // not an animation.
  const still = !lidGrab && effectiveMotion() === 'reduced';
  if (still || !activeArticulation || activeArticulation.durationMs <= 0) {
    currentT = targetT;
    applyPoseAt(currentT);
    return;
  }
  const now = performance.now();
  const dt = Math.min(50, Math.max(0, now - lastFrameMs));
  lastFrameMs = now;
  const step = (dt / activeArticulation.durationMs) * (lidGrab ? HAND_PACE : 1);
  if (targetT > currentT) {
    currentT = Math.min(targetT, currentT + step);
  } else {
    currentT = Math.max(targetT, currentT - step);
  }
  applyPoseAt(currentT);
});

// ---------------------------------------------------------------------------
// 8. THE LID IN THE HAND
// ---------------------------------------------------------------------------
// Press on the part of the box that moves and drag: it opens and closes under the pointer.
// A press anywhere else turns the view, as before. Let go and the lid finishes its way to the
// nearer end, so the box is always either open or closed; a click without a drag flips it.
const stageView = viewer.renderer.domElement;
const screenPoint = viewer.root.position.clone();

/** The moving group under the pointer, or null: nothing moves on the print plate. */
function grabbableAt(clientX: number, clientY: number): ArticulationGroupId | null {
  const art = activeArticulation;
  if (!art || art.durationMs <= 0 || settings.pose === 'print') return null;
  const index = viewer.pickPart(clientX, clientY);
  const group = index === null ? undefined : loop.latest?.output.parts[index]?.groupId;
  return group && art.joints.some((j) => j.groupId === group) ? group : null;
}

/** The grabbed point on screen at every step of the travel, closed first. */
function grabbedPath(grab: LidGrab, art: BoxArticulation): [number, number][] {
  const rect = stageView.getBoundingClientRect();
  viewer.camera.updateMatrixWorld();
  const path: [number, number][] = [];
  for (let i = 0; i <= PATH_STEPS; i++) {
    const tf = evaluateArticulation(art, i / PATH_STEPS).get(grab.group);
    const p = tf ? applyTransformToPoint(grab.local, tf) : grab.local;
    screenPoint.set(p[0], p[1], p[2]).add(viewer.root.position).project(viewer.camera);
    path.push([
      rect.left + ((screenPoint.x + 1) / 2) * rect.width,
      rect.top + ((1 - screenPoint.y) / 2) * rect.height,
    ]);
  }
  return path;
}

function setLidOpen(open: boolean) {
  settings.pose = open ? 'open' : 'closed';
  poseBar.setValue(settings.pose);
  if (currentT === targetT) lastFrameMs = performance.now();
  targetT = open ? 1 : 0;
}

// On the stage, before the view's own listeners: a press that takes the lid never starts a turn.
stageCanvas.addEventListener(
  'pointerdown',
  (e) => {
    if (lidShown || lidGrab || e.button !== 0 || !e.isPrimary || e.target !== stageView) return;
    const art = activeArticulation;
    const group = grabbableAt(e.clientX, e.clientY);
    const hit = group ? viewer.pickPoint(e.clientX, e.clientY) : null;
    if (!art || !group || !hit) return;
    e.stopPropagation();
    e.preventDefault();
    stageView.setPointerCapture(e.pointerId);
    const tf = evaluateArticulation(art, currentT).get(group);
    lidGrab = {
      pointerId: e.pointerId,
      group,
      local: tf ? undoTransformOnPoint(hit, tf) : hit,
      x: e.clientX,
      y: e.clientY,
      at: performance.now(),
      moved: false,
    };
    stageView.style.cursor = 'grabbing';
  },
  true,
);

stageCanvas.addEventListener(
  'pointermove',
  (e) => {
    const grab = lidGrab;
    if (!grab || e.pointerId !== grab.pointerId) return;
    e.stopPropagation();
    if (!grab.moved && Math.hypot(e.clientX - grab.x, e.clientY - grab.y) < 4) return;
    grab.moved = true;
    if (!activeArticulation) return;
    if (currentT === targetT) lastFrameMs = performance.now();
    targetT = travelNearest(grabbedPath(grab, activeArticulation), e.clientX, e.clientY, targetT);
  },
  true,
);

function letLidGo(e: PointerEvent) {
  const grab = lidGrab;
  if (!grab || e.pointerId !== grab.pointerId) return;
  e.stopPropagation();
  lidGrab = null;
  if (stageView.hasPointerCapture(e.pointerId)) stageView.releasePointerCapture(e.pointerId);
  stageView.style.cursor = 'grab';
  const wasOpen = settings.pose === 'open';
  const clicked = e.type === 'pointerup' && !grab.moved && performance.now() - grab.at < 500;
  openedForDividers = false;
  // A drag counts once the lid has left its end by a clear step; short of that it falls back.
  setLidOpen(clicked ? !wasOpen : wasOpen ? targetT > 1 - LID_COMMIT : targetT > LID_COMMIT);
}
stageCanvas.addEventListener('pointerup', letLidGo, true);
stageCanvas.addEventListener('pointercancel', letLidGo, true);

// After the view's own hover listener, which shows a plain pointer over every part.
stageView.addEventListener('pointermove', (e) => {
  if (lidShown || lidGrab || e.buttons !== 0) return;
  if (grabbableAt(e.clientX, e.clientY)) stageView.style.cursor = 'grab';
});

mountPlatePicker(viewHeader.end, viewer, () => triggerRebuild());

// ---------------------------------------------------------------------------
// 9. LID DESIGN
// ---------------------------------------------------------------------------
// The closed box from the top, and on it the kit's design canvas as a see-through layer: the
// handles of what is on the lid, nothing else. The picture is the real box; the camera is locked on
// the whole lid (`frameLid`) and neither turns, pans nor zooms; every edit goes through the one
// state path.

/** What Lid design arranges, from the settings. */
function lidScene(): LidScene | null {
  const face = lidFace();
  if (!face || !styleMeta(settings.style).decoratable) return null;
  return { items: settings.lidItems, selected: selectedId, face };
}

/** A drag in Lid design, under way: the rail's rows show where it is. */
function showPlacement(p: Placement) {
  const was = syncing;
  syncing = true;
  try {
    itemControls.textSize.setValue(p.textSize);
    itemControls.scale.setValue(p.scale);
    itemControls.rotate.setValue(p.rotate);
    artNudge.setValue({ x: p.offsetX, y: p.offsetY });
  } finally {
    syncing = was;
  }
}

const lidView = createLidView({
  stage: shell.stage,
  scene: lidScene,
  onSelect: (id) => pickLidItem(id),
  // While dragging, the 60 fps SVG ghost moves smoothly under the cursor and the rail's readouts
  // follow live; the 3D CSG rebuild runs once on drop (`onEdit`) with zero debounce.
  onLive: (id, p) => {
    const item = settings.lidItems.find((i) => i.id === id);
    if (!item) return;
    Object.assign(item, p);
    touchLook();
    if (id === selectedId) showPlacement(p);
  },
  onEdit: (id, p) => {
    const item = settings.lidItems.find((i) => i.id === id);
    if (!item) return;
    Object.assign(item, p);
    selectedId = id;
    touchLook();
    showSettings();
    triggerRebuild(false, true);
  },
  onDelete: (id) => removeLidItem(id),
});

// When the customer tries to rotate the box by dragging on the empty stage while in Lid design
// mode, show a high-contrast accent banner near the top-center with a one-click "Switch to 3D"
// action and pulse the 3D button.
const rotateHintSwitchBtn = button({
  label: 'Switch to 3D',
  emphasis: 'secondary',
  className: 'bg-rotate-hint__btn',
  onClick: () => {
    hideRotateHint();
    setAngle('iso');
  },
});
const rotateHintBanner = el('div', { className: 'bg-rotate-hint', attrs: { role: 'status', 'aria-live': 'polite' } }, [
  el('span', { text: 'Currently in Lid design — switch to 3D mode to rotate' }),
  rotateHintSwitchBtn,
]);
rotateHintBanner.hidden = true;
shell.stage.append(rotateHintBanner);

let rotateHintAt = 0;
let rotateHintTimer = 0;
let highlight3dTimer = 0;
let lidBgDrag: { id: number; x: number; y: number; hinted: boolean } | null = null;
function hideRotateHint() {
  if (!rotateHintBanner) return;
  window.clearTimeout(rotateHintTimer);
  rotateHintBanner.hidden = true;
}
function nudgeSwitchTo3d() {
  const now = performance.now();
  if (now - rotateHintAt < 2800 && !rotateHintBanner.hidden) return;
  rotateHintAt = now;
  rotateHintBanner.hidden = false;
  window.clearTimeout(rotateHintTimer);
  rotateHintTimer = window.setTimeout(hideRotateHint, 3600);
  const btn3d = Array.from(viewHeader.root.querySelectorAll<HTMLButtonElement>('button')).find(
    (b) => b.textContent?.trim() === '3D',
  );
  if (btn3d) {
    btn3d.classList.remove('bg-3d-highlight');
    void btn3d.offsetWidth;
    btn3d.classList.add('bg-3d-highlight');
    window.clearTimeout(highlight3dTimer);
    highlight3dTimer = window.setTimeout(() => btn3d.classList.remove('bg-3d-highlight'), 2000);
  }
}
stageCanvas.addEventListener('pointerdown', (e: PointerEvent) => {
  if (!lidShown || e.button !== 0 || lidView.dragging()) return;
  lidBgDrag = { id: e.pointerId, x: e.clientX, y: e.clientY, hinted: false };
});
stageCanvas.addEventListener('pointermove', (e: PointerEvent) => {
  if (!lidBgDrag || lidBgDrag.id !== e.pointerId || lidBgDrag.hinted) return;
  if (!lidShown || lidView.dragging()) {
    lidBgDrag = null;
    return;
  }
  if (Math.hypot(e.clientX - lidBgDrag.x, e.clientY - lidBgDrag.y) >= 12) {
    lidBgDrag.hinted = true;
    nudgeSwitchTo3d();
  }
});
const clearLidBgDrag = (e: PointerEvent) => {
  if (lidBgDrag?.id === e.pointerId) lidBgDrag = null;
};
stageCanvas.addEventListener('pointerup', clearLidBgDrag);
stageCanvas.addEventListener('pointercancel', clearLidBgDrag);

/**
 * Start or end Lid design to match the camera and the box: on from the top on a box with a lid
 * face. In it the box is shut (the pose it had comes back after), the camera is locked on the lid, and the
 * pose, the sizes, Inside / Outside, the arrows, the lid in the hand and the lid's hop are away.
 * True when it started or ended.
 */
function syncLidDesign(): boolean {
  const on = camAngle === 'top' && styleMeta(settings.style).decoratable;
  if (on === lidShown) return false;
  lidShown = on;
  const c = viewer.controls;
  if (on) {
    poseBefore = settings.pose;
    if (settings.pose !== 'closed') setPose('closed');
    // A locked picture of the whole lid: the view neither turns, pans nor zooms, so it never
    // reads as the 3D view. The camera is framed on the lid by `frameLid`.
    controlsBefore = { enabled: c.enabled };
    viewer.setOrbitEnabled(false);
    lidFrameKey = '';
  } else {
    if (controlsBefore) {
      viewer.setOrbitEnabled(controlsBefore.enabled);
      controlsBefore = null;
    }
    const back = poseBefore;
    poseBefore = null;
    if (back && back !== settings.pose && styleMeta(settings.style).hasLid) setPose(back);
  }
  faceViewKey = '';
  lidView.show(on);
  applyVisibility();
  paintArrows();
  if (on) {
    frameLid();
    lidView.select(selectedId);
  }
  return true;
}

/** The closed box and the stage size the lid was last framed for. */
let lidFrameKey = '';
/** How much of the stage the whole closed box takes in Lid design, each way at most. */
const LID_FILL = 0.8;
/**
 * Lid design's one camera: straight down on the closed box, the whole of it in view and as big
 * as the stage allows. Framed again only when the box or the stage changed size, never by an
 * edit on the lid, so the lid stays put under the hand.
 */
function frameLid() {
  if (!lidShown) return;
  const built = loop.latest;
  if (!built || built.input.pose !== 'closed') return;
  const b = partsBounds(built.output.parts);
  const w = stageView.clientWidth;
  const h = stageView.clientHeight;
  if (!b || !w || !h) return;
  const key = `${b.min.map((v) => v.toFixed(1)).join()} ${b.max.map((v) => v.toFixed(1)).join()} ${w}x${h}`;
  if (key === lidFrameKey) return;
  lidFrameKey = key;
  const cam = viewer.camera;
  const c = viewer.controls;
  // From the top preset: its direction and its screen axes say which way the box lies.
  viewer.setView('top');
  cam.updateMatrixWorld();
  const right = facePoint.clone().setFromMatrixColumn(cam.matrixWorld, 0);
  const up = facePoint.clone().setFromMatrixColumn(cam.matrixWorld, 1);
  const along = facePoint.clone().copy(cam.position).sub(c.target).normalize();
  const L = b.max[0] - b.min[0];
  const D = b.max[1] - b.min[1];
  const across = Math.abs(right.x) * L + Math.abs(right.y) * D;
  const tall = Math.abs(up.x) * L + Math.abs(up.y) * D;
  const tan = Math.tan(((cam.fov ?? 45) * Math.PI) / 360);
  const dist = Math.max(tall / (2 * LID_FILL * tan), across / (2 * LID_FILL * tan * (w / h)));
  const top = facePoint.clone().set((b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, b.max[2]).add(viewer.root.position);
  c.target.copy(top);
  cam.position.copy(top).addScaledVector(along, dist);
  c.update();
}
new ResizeObserver(() => frameLid()).observe(stageView);

/** Where the lid's face was last put on the screen, so a frame that changed nothing does nothing. */
let faceViewKey = '';
/** The face point the layer's view is exact at. */
let lidAnchor: [number, number] = [0, 0];
const facePoint = viewer.root.position.clone();
/**
 * Put the layer's millimetres on the lid's face as the camera shows it now: the face's middle and
 * a step along each of its axes, measured in the closed box by the build, through the camera.
 * Only once the box is shut and built shut; until then the handles wait.
 */
function placeLidLayer() {
  if (!lidShown) return;
  const built = loop.latest;
  const frame = built && built.input.pose === 'closed' && currentT === 0 ? built.output.lidFace : null;
  const w = stageView.clientWidth;
  const h = stageView.clientHeight;
  let view: FaceView | null = null;
  if (frame && w > 0 && h > 0) {
    viewer.camera.updateMatrixWorld();
    const mm = 20;
    const at = (x: number, y: number): [number, number] => {
      facePoint
        .set(
          frame.origin[0] + frame.ux[0] * x + frame.uy[0] * y,
          frame.origin[1] + frame.ux[1] * x + frame.uy[1] * y,
          frame.origin[2] + frame.ux[2] * x + frame.uy[2] * y,
        )
        .add(viewer.root.position)
        .project(viewer.camera);
      return [((facePoint.x + 1) / 2) * w, ((1 - facePoint.y) / 2) * h];
    };
    // Exact round the picked element (or the face's middle); held still while it is dragged, so
    // the drag is read in one view from start to end.
    if (!lidView.dragging()) {
      const item = settings.lidItems.find((i) => i.id === selectedId);
      lidAnchor = item ? [item.offsetX, item.offsetY] : [0, 0];
    }
    const [x0, y0] = lidAnchor;
    view = faceScreenView(lidAnchor, at(x0, y0), at(x0 + mm, y0), at(x0, y0 + mm), mm);
  }
  const key = view ? `${view.s.toFixed(4)} ${view.ox.toFixed(2)} ${view.oy.toFixed(2)}` : 'none';
  if (key === faceViewKey) return;
  faceViewKey = key;
  lidView.setView(view);
}
viewer.onFrame(placeLidLayer);

/**
 * Each style's tile is a picture of the box that picking it opens: that box type with the sizes
 * and the look it would be given (`settingsAs`), its lid bare. The tiles are built one after
 * another on the worker that is already warm, a moment after the box on the stage has settled
 * and only while they can be seen, so the stage is not kept waiting for them. A tile whose box
 * has not changed is left as it is.
 */
function scheduleStyleTiles() {
  // Before the first box is on the stage there is nothing to follow; its arrival calls again.
  if (!loop.latest) return;
  // Once drawn, the tiles are brought up to date only while the Style tab shows them.
  if (tileDrawnFrom.size > 0 && rail.getValue() !== 'style') return;
  tilesPass++;
  window.clearTimeout(tilesTimer);
  tilesTimer = window.setTimeout(() => void paintStyleTiles(tilesPass), tileDrawnFrom.size > 0 ? 450 : 0);
}

async function paintStyleTiles(pass: number) {
  for (const s of BOX_STYLES) {
    // The box changed again, or is being rebuilt: this pass is dropped, the next one draws.
    if (pass !== tilesPass) return;
    const input = buildInputOf(settingsAs(s.id), 'closed');
    const key = JSON.stringify(input);
    if (tileDrawnFrom.get(s.id) === key) continue;
    try {
      const output = await worker.call(input);
      const src = viewer.renderThumbnail(240, styleTileParts(s.id, output), {
        direction: styleTileDirection(s.id),
        height: 200,
      });
      if (src) {
        controls.style.setOptionImage(s.id, src);
        tileDrawnFrom.set(s.id, key);
      }
    } catch {
      /* the tile keeps its name; the style itself still builds on the stage */
    }
  }
}

const onboardingHost: OnboardingHost = {
  getUnits: () => units,
  applyGuided: (result) => {
    const m = styleMeta(result.style);
    const decorated = result.lidChoice === 'decorated' && m.decoratable;
    const starterItems = decorated
      ? [
          makeLidItem('symbol', {
            symbolId: 'material:star',
            symbolLabel: 'Star',
            scale: 0.34,
            offsetX: 0,
            offsetY: Math.min(10, Math.max(4, result.width * 0.16)),
            color: GUIDED_PALETTE.symbol,
            plaque: 'plain',
          }),
          makeLidItem('text', {
            text: 'MY BOX',
            textSize: Math.max(6, Math.min(11, Math.round(result.width * 0.2))),
            offsetX: 0,
            offsetY: -Math.min(10, Math.max(4, result.width * 0.16)),
            color: GUIDED_PALETTE.text,
            plaque: 'plain',
          }),
        ]
      : [];

    settings = {
      ...defaultSettings(result.style),
      colorMode: m.hasLid ? 'parts' : 'one',
      bodyColor: GUIDED_PALETTE.body,
      lidColor: GUIDED_PALETTE.lid,
      latchColor: GUIDED_PALETTE.latch,
      patternColor: GUIDED_PALETTE.pattern,
      patternEnabled: decorated,
      patternId: 'honeycomb',
      patternFinish: 'inlay',
      patternScale: 1.0,
      lidItems: starterItems,
      cols: 1,
      rows: 1,
      dividerLayout: null,
      dimMode: result.dimMode,
      length: result.length,
      width: result.width,
      height: result.height,
      baseHeight: result.baseHeight,
      lidHeight: result.lidHeight,
    };
    loadedPictures.clear();
    finishesBeforeLayers = null;
    selectedId = starterItems[starterItems.length - 1]?.id ?? null;
    userEditedSize = true;
    // Keep Style menu template tiles in their colorful showcase looks.
    userEditedLook = false;
    sectionsShown = false;
    currentT = 0;
    targetT = 0;
    showSettings();
    if (decorated) {
      rail.open('artwork');
      setAngle('top');
    } else {
      rail.open('style');
    }
    triggerRebuild(!decorated);
    history.commit();
  },
  getTourSteps: () => [
    {
      title: 'Settings tabs',
      body: 'Use these icon tabs on the far left to switch between Style, Size, Dividers, Pattern, and Colors.',
      target: () => (rail.querySelector('.vl-settings-rail__rail') as HTMLElement | null) ?? rail,
      onEnter: () => {
        if (sectionsShown) setSectionsView(false);
        rail.open('style');
      },
    },
    {
      title: 'Box templates',
      body: 'Pick any of the 10 box styles here — each starts with its own ready-to-print look.',
      target: () => controls.style,
      onEnter: () => rail.open('style'),
    },
    {
      title: 'On the lid',
      body: 'Add text, icons, SVGs, or traced images to the lid here, then drag or resize them in Lid design.',
      target: () => artSection,
      onEnter: () => rail.open('style'),
    },
    {
      title: 'Download your 3MF',
      body: 'When you are happy with the preview, export a ready-to-slice 3MF or save/load your project here.',
      target: () => footer,
    },
  ],
  getLidTutorialSteps: () => [
    {
      title: 'Move, resize & rotate on the lid',
      body: 'Click the text or star right on the lid to drag it, pull any corner to resize, or grab the round handle on top to rotate.',
      target: () => stageCanvas,
      onEnter: () => setAngle('top'),
    },
    {
      title: 'Edit or add lid elements',
      body: 'Use this panel to change the text, swap the icon, or add new text, symbols, SVGs, or photos.',
      target: () => artSection,
      onEnter: () => rail.open('artwork'),
    },
    {
      title: 'Customize the lid pattern',
      body: 'Click the Pattern tab on the left to pick a different background pattern, adjust its scale, or switch between Color inlay and Carved.',
      target: () => (rail.querySelector('.vl-settings-rail__rail') as HTMLElement | null) ?? rail,
    },
    {
      title: 'Switch back to 3D & Download',
      body: 'Click 3D up here anytime to inspect your box from every angle, then press Download 3MF at the bottom right.',
      target: () => viewHeader.root,
    },
  ],
};

railReady = true;
showSettings();
history.reset();
triggerRebuild(true);
// Opened by double-clicking a saved project: load it, now that everything above is ready.
openLaunchedProject(openProjectFile);
if (!isOnboardingDismissed()) {
  openOnboarding(onboardingHost);
}

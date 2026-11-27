import '@vostok/ui-kit/styles.css';
import '@vostok/plates/plates.css';
import '@vostok/fonts/fonts.css';
import './style.css';

import {
  appShell,
  topbarLinks,
  generatorHeader,
  panelCredit,
  sidebarFooter,
  settingsRail,
  section,
  sliderRow,
  stepperRow,
  dpad,
  effectiveMotion,
  segmentedControl,
  toggleSwitch,
  profileEditor,
  textField,
  textareaField,
  sampleGrid,
  fontChooser,
  filamentRow,
  button,
  buttonRow,
  iconButton,
  historyControls,
  previewBar,
  modeBar,
  stageTools,
  stageRow,
  stageStatus,
  busyChip,
  stagePanel,
  diagnosticsList,
  setExportNote,
  toast,
  dialog,
  licenseAfterExport,
  buildLoop,
  workerClient,
  syncControls,
  ICONS,
  el,
  type Diagnostic,
} from '@vostok/ui-kit';
import { createViewer } from '@vostok/viewer';
import { mountPlatePicker, plateSize, loadPlateChoice } from '@vostok/plates';
import { downloadThreeMF, estimatePrint, formatEstimate, pauseForPocket, type ExportPart, type EstimatePart } from '@vostok/export';
import { FONTS, getFont, toPickerFont, fontSupportsText, importFontFiles } from '@vostok/fonts';
import { markSeed } from '@vostok/watermark';
import {
  BODY,
  BODY_STYLE_SIZE,
  BODY_CURVE,
  curveAt,
  curveFrame,
  styleCurve,
  RELIEF_CONTROLS,
  RELIEF_DEFAULTS,
  RELIEF_RANGE,
  WRAP,
  bodyOutline,
  type BodyStyle,
  type ReliefPattern,
  type ReliefPlan,
} from '@vostok/turned';
import {
  BACKDROP_TILES,
  BODY_LOOK_TILES,
  DEFAULT_SETTINGS,
  FLAT_RANGE,
  FLAT_DETAILED,
  FLAT_HANGER_TILES,
  HOLDER_RANGE,
  defaultFontOf,
  FLAT_LOOKS,
  FLAT_SHAPE_TILES,
  GOLD,
  HANGER_TILES,
  HANGER_TYPE_TILES,
  defaultHead,
  hangerTypesOf,
  KIND_TILES,
  CROSSWORD_SHAPE_TILES,
  TAG_FLAKE_TILES,
  TREE_STYLE_TILES,
  TREE_TOPPER_TILES,
  PATTERN_HINTS,
  PATTERN_LABELS,
  PATTERN_TILES,
  STYLE_TILES,
  TREE,
  coerceSettings,
  flatColours,
  linesOf,
  backdropOf,
  namesOf,
  textsTyped,
  type Backdrop,
  type BodyLook,
  type FitChoice,
  type FlatPrint,
  type HangerHead,
  type HangerType,
  type FlatTileId,
  type OrnamentKind,
  type OrnamentSettings,
  type PrintMode,
} from './state';
import type { Face } from './words';
import { PLATE } from './geometry/backdrop';
import { prepare, requestOf, stripesOn, symbolSpot, type Prepared } from './prepare';
import { symbolShapes } from '@vostok/symbols';
import { symbolsUi } from './symbols-ui';
import { logoAssetsOf, logoReady, restoreLogoAssets, setLogoShaper } from './logo';
import { isLogoId, outlineKeyOf } from './logo-item';
import { flatRequestOf, flatSymbolsOf, plateDiagnostics, prepareFlat, prepareTree, treeRequestOf } from './prepareFlat';
import { createEditor2D, type Edit2D } from './editor2d';
import { flatTextsOf, textsReset } from './flat-texts';
import { textsUi } from './texts-ui';
import { baubleDrag, type DragItem, type DragPlace } from './bauble-drag';
import { FLAT_PROCESS, GLUE_PIECES_PROCESS, bodyLayerSeconds, flatLayerSeconds, piecesLayerSeconds, processFor, swapSeconds } from './print';
import type { BuildResult } from './geometry/build';
import type { FlatHanger, FlatResult } from './geometry/flatTypes';
import type { WorkerReply, WorkerRequest } from './worker';
import { CHANGELOG } from './changelog';
import { projectFile } from './project';
import { surpriseState } from './surprise';
import { TEMPLATES, applyTemplate, isSample } from './templates';
import { chooseKindState, followDesignState } from './openings';
import { portedDesignOf, portedFontsOf, portedRequestOf, preparePorted } from './ported/prepare';
import { fontKeyOf, followSamples, portedControls, wordLabels } from './ported-ui';
import { baubleParts, flatParts, rgb, type View } from './scene';
import { isJingle, piecesFit } from './geometry/bells';
import { finialFor } from './geometry/tops';

/*
  Ornament Studio: three kinds of ornament, chosen at the first rail stop.

    Bauble        a hollow bauble with a pattern, your words wrapped round it in a second colour,
                  and a hanger that screws into its neck, printed upright with no supports
    Flat ornament an outline lying face up with your words raised on it, hung by a loop or spun
                  in a ring printed round it
    Family tree   the names stacked into a tree, each welded to its rung, a star on top and the
                  year in the trunk

  The house layout, as the template builds it:

    LEFT   the name, the settings rail (Kind · Shape · Pattern · Font · Lettering · Hanger ·
           Colors; each kind hides the stops and rows that are not its own), undo / redo / Reset
           at its foot, the credit strip
    STAGE  the preview: View (Ornament · Plates) top-left, the plate picker top-right, the status
           line bottom-left, the hint bottom-right, "What to fix" over it while anything is wrong
    RIGHT  the words (the tree's names and year), and nothing else; Download 3MF with the
           estimate at its foot, Help, Theme

  One state path: undo, redo and Reset all end in `showSettings()`, which pushes `settings` into
  the controls and takes back what each control can show (`syncControls`).
*/

// ---------------------------------------------------------------------------
// 1. STATE and its history
// ---------------------------------------------------------------------------
let settings: OrnamentSettings = { ...DEFAULT_SETTINGS };

const history = { stack: [JSON.stringify(settings)], at: 0 };
let historyTimer: ReturnType<typeof setTimeout> | undefined;

/** A burst of slider moves is one undo step: the step is taken once the settings rest. */
function noteHistory() {
  clearTimeout(historyTimer);
  historyTimer = setTimeout(commitHistory, 400);
}

function commitHistory() {
  clearTimeout(historyTimer);
  const snap = JSON.stringify(settings);
  if (snap === history.stack[history.at]) return;
  history.stack.splice(history.at + 1);
  history.stack.push(snap);
  if (history.stack.length > 60) history.stack.shift();
  history.at = history.stack.length - 1;
  paintHistory();
}

function stepHistory(by: -1 | 1) {
  commitHistory();
  const next = history.at + by;
  if (next < 0 || next >= history.stack.length) return;
  history.at = next;
  settings = coerceSettings(JSON.parse(history.stack[next]!));
  showSettings();
  rebuild();
  paintHistory();
  markTemplate(null);
}

/** Every control ends here: one undo step per pause, one rebuild per change. */
function changed() {
  noteHistory();
  rebuild();
  // A design picked from the templates is the customer's own once anything changes.
  markTemplate(null);
}
/** Marks the template just picked on its tile, until anything is changed (set with the grid). */
let markTemplate: (id: string | null) => void = () => {};

/**
 * While values are moving the preview builds coarse, which is quick; once they have rested for
 * REST ms it builds again in full, the model the file gets. Download asks for the full build
 * itself if the one on screen is coarse.
 */
const REST = 600;
let lastChange = 0;
let restTimer: ReturnType<typeof setTimeout> | undefined;
let forceFull = false;

function rebuild() {
  lastChange = performance.now();
  loop.request();
  clearTimeout(restTimer);
  restTimer = setTimeout(() => loop.request(), REST + 50);
}

// ---------------------------------------------------------------------------
// 2. REBUILD: one build at a time in the worker, always from the newest settings. Download
//    waits on it (`loop.settled()`), so it exports the model on screen.
// ---------------------------------------------------------------------------
/** The provenance mark (invariant 2): the body's tier keyed to a seed written here, the hanger's
 *  to the build's secret. A dev build buries none. */
const SEED = 'vostok-labs/ornament-studio/2026';
const seeds = import.meta.env.DEV ? { body: '', hanger: '' } : { body: SEED, hanger: markSeed() };

const worker = workerClient<WorkerRequest, WorkerReply>(() => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }));
// Your logo's traced outline is made one clean drawing (inverted when asked) in the worker.
setLogoShaper(async (islands, invert) => {
  const r = await worker.call({ kind: 'logo', islands, invert });
  return r.kind === 'logo' ? r.islands : [];
});

interface BaubleBuilt {
  kind: 'bauble';
  s: OrnamentSettings;
  prep: Prepared;
  result: BuildResult;
  diagnostics: Diagnostic[];
}

/** A flat ornament, a family tree, a name ring or a crossword: the worker's parts, and what main
 *  and the worker said. */
interface FlatBuilt {
  kind: Exclude<OrnamentKind, 'bauble'>;
  s: OrnamentSettings;
  result: FlatResult;
  diagnostics: Diagnostic[];
  notes: string[];
}

type Built = BaubleBuilt | FlatBuilt;

function reliefDiagnostics(plan: ReliefPlan): Diagnostic[] {
  return plan.warnings.map((message) => ({ level: 'error' as const, code: 'relief', message }));
}

let shown: Built | null = null;

/** The bauble's symbols' outlines, by id, for `prepare` (the shelf loads each set once). One
 *  that cannot be loaded is left out of the build rather than failing it. Your logo's, by its
 *  look (`outlineKeyOf`), traced first if it is not yet: the build waits for it. */
async function symbolOutlines(s: OrnamentSettings): Promise<Map<string, [number, number][][][]>> {
  const ids = [...new Set(s.symbols.filter((x) => !isLogoId(x.id)).map((x) => x.id))];
  const got = await Promise.all(ids.map((id) => symbolShapes(id).then((sh) => [id, sh] as const, () => null)));
  const logos = await Promise.all(s.symbols.filter((x) => isLogoId(x.id)).map(async (x) => {
    const unit = await logoReady(x);
    return unit ? ([outlineKeyOf(x), unit] as const) : null;
  }));
  return new Map([...got, ...logos].filter((x) => x !== null));
}

const loop = buildLoop<Built>({
  run: async () => {
    const s = { ...settings };
    const face = (await getFont(s.font)) as Face;
    const supports = (text: string) => fontSupportsText(s.font, text);
    const resolution = forceFull || performance.now() - lastChange >= REST ? 'full' : 'coarse';
    if (s.kind !== 'bauble') return buildFlatKind(s, face, supports, resolution);
    const prep = prepare(s, face, supports, await symbolOutlines(s));
    // An outline with no room inside is refused (the reason is the body's diagnostic): there is
    // nothing the worker could build.
    if (!prep.outline.inner.length) throw new Error(prep.outline.diagnostics.refused ?? 'This outline cannot be made');
    const reply = await worker.call({ kind: 'bauble', ...requestOf(s, prep, seeds), resolution });
    if (reply.kind !== 'bauble') throw new Error('The worker answered the wrong question');
    // The jingle bell's three pieces share plate 1: they must fit it (`bells.ts`).
    // A problem said before the build and by it (glue-in's too-big letter) is said once.
    const all = [...prep.diagnostics, ...reliefDiagnostics(reply.relief), ...reply.diagnostics, ...piecesFit(prep.outline, plateSize(loadPlateChoice()))];
    return { kind: 'bauble', s, prep, result: reply, diagnostics: all.filter((d, i) => all.findIndex((x) => x.code === d.code && x.message === d.message) === i) };
  },
  debounceMs: 60,
  diagnose: (b) => b.diagnostics,
  // "Building…" until the first model; after that the last model stays on screen, and the stage
  // says it is busy to a screen reader.
  onStart: () => {
    shell.stage.setAttribute('aria-busy', 'true');
    if (!shown) status.set('Building…', 'busy');
    // A small mark over the last model while the next one builds: it shows only once the build
    // outlasts the motion layer's wait, so a quick change never flickers it.
    else busy.show();
  },
  onIdle: () => {
    shell.stage.setAttribute('aria-busy', 'false');
    busy.hide();
  },
  onResult: (b) => {
    // A new kind is a new scene: framed afresh, as the first model is.
    const first = !shown || shown.kind !== b.kind;
    shown = b;
    showModel(first);
    status.setDiagnostics(b.diagnostics, describe(b));
    // While there is a problem, the panel lists every one with its fix, in place of the hint.
    const trouble = b.diagnostics.length > 0;
    problems.set(b.diagnostics);
    problemPanel.setOpen(trouble);
    hint.hidden = trouble || editor.isShown();
    status.root.hidden = trouble;
    showEstimate(b);
    showDesign(b);
    if (b.kind !== 'bauble') {
      const z = pauseOf(b);
      pauseNote.textContent = z === null ? '' : `The print pauses at ${z} mm: load the second colour, then resume.`;
      applyVisibility();
    }
  },
  onError: (err) => {
    busy.hide();
    problemPanel.setOpen(false);
    status.root.hidden = false;
    status.set(`Could not build the ornament: ${err.message}`, 'error');
  },
});

/** The flat ornament or the tree: prepared here, built in the worker, held to the plate. */
async function buildFlatKind(s: OrnamentSettings, face: Face, supports: (text: string) => boolean, resolution: 'coarse' | 'full'): Promise<FlatBuilt> {
  const kind = s.kind as FlatBuilt['kind'];
  // Laser Studio's designs (the names tree, the name ring, the crossword, the snowflake tag): laid
  // out here in their own faces, built in the worker, printed as every flat piece is.
  const design = portedDesignOf(s);
  if (design) {
    const ids = portedFontsOf(design, s);
    const faces = new Map(await Promise.all(ids.map(async (id) => [id, (await getFont(id)) as Face] as const)));
    const prep = preparePorted(design, s, (id) => faces.get(id)!, (id, text) => fontSupportsText(id, text));
    const reply = await worker.call({ kind: 'ported', ...portedRequestOf(s, prep, seeds), resolution });
    if (reply.kind !== 'ported') throw new Error('The worker answered the wrong question');
    const diagnostics = [...prep.diagnostics, ...reply.diagnostics, ...plateDiagnostics(reply, plateSize(loadPlateChoice()), 'flat')];
    return { kind, s, result: reply, diagnostics, notes: [...prep.notes, ...reply.notes] };
  }
  if (s.kind === 'tree') {
    const prep = prepareTree(s, face, supports);
    const reply = await worker.call({ kind: 'tree', ...treeRequestOf(s, prep, seeds), resolution });
    if (reply.kind !== 'tree') throw new Error('The worker answered the wrong question');
    const diagnostics = [...prep.diagnostics, ...reply.diagnostics, ...plateDiagnostics(reply, plateSize(loadPlateChoice()), 'tree')];
    return { kind: 'tree', s, result: reply, diagnostics, notes: [...prep.notes, ...reply.notes] };
  }
  const prep = prepareFlat(s, face, supports);
  // Your logo's outline in its look, traced first if it is not yet (the build waits for it).
  const sym = await flatSymbolsOf(s.flatSymbols, (id, item) => (isLogoId(id) ? logoReady(item).then((u) => u ?? Promise.reject(new Error('No logo'))) : symbolShapes(id)));
  const txt = flatTextsOf(s, face, supports);
  const reply = await worker.call({ kind: 'flat', ...flatRequestOf(s, prep, seeds, sym.symbols, txt.texts), resolution });
  if (reply.kind !== 'flat') throw new Error('The worker answered the wrong question');
  const diagnostics = [...prep.diagnostics, ...sym.diagnostics, ...txt.diagnostics, ...reply.diagnostics, ...plateDiagnostics(reply, plateSize(loadPlateChoice()), 'flat')];
  return { kind: 'flat', s, result: reply, diagnostics, notes: [...prep.notes, ...sym.notes, ...reply.notes] };
}

/** The status line: how big it is, and anything the engine changed. */
function describe(b: Built): string {
  if (b.kind !== 'bauble') return describeFlat(b);
  const o = b.prep.outline;
  const across = `${Math.round(2 * o.maxR)} mm across`;
  const tall = `${Math.round(o.height)} mm tall`;
  const size = BODY_STYLE_SIZE[b.s.style] === 'width' ? `${across}, ${tall}` : `${tall}, ${across}`;
  return [size, platesOf(b.result), ...(b.result.letters ? ['letters to glue in'] : []), ...b.prep.notes, ...b.result.relief.notes].join(' · ');
}

/** How many plates a bauble's file has: the ornament, glue-in letters, a screw-in hanger. */
function platesOf(r: BuildResult): string {
  const n = 1 + (r.letters ? 1 : 0) + (r.hanger ? 1 : 0);
  return n === 1 ? '1 plate' : `${n} plates`;
}

/** Said on the Download card in glue-in: the plates and the pieces to glue. */
function glueNote(r: BuildResult): string {
  const l = r.letters;
  if (!l) return '';
  const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
  const pieces = [l.letters ? count(l.letters, 'letter') : '', l.symbols ? count(l.symbols, 'symbol') : ''].filter(Boolean).join(' and ');
  return ` · ${platesOf(r)} · ${pieces} to glue`;
}

function describeFlat(b: FlatBuilt): string {
  const { result, s } = b;
  const size = `${Math.round(result.width)} × ${Math.round(result.height)} mm, ${s.thickness} mm thick`;
  const count = b.kind === 'tree' || b.kind === 'crossword' ? [`${namesOf(s).length} names`] : [];
  return [size, ...count, '1 plate', ...b.notes].join(' · ');
}

/** With a manual swap, the file is one filament and the printer pauses before the first raised
 *  layer: the height, or null when nothing above the base is another colour. */
function pauseOf(b: FlatBuilt): number | null {
  if (b.s.flatPrint !== 'swap') return null;
  const raised = b.result.parts.some((p) => p.role !== 'base' && p.role !== 'ring');
  return raised ? pauseForPocket(b.s.thickness, FLAT_PROCESS) : null;
}

/** The estimate for a flat piece: one plate, its colours layers above the base. A manual swap is
 *  one filament as the file has it, plus the pause. */
function showFlatEstimate(b: FlatBuilt) {
  const { result, s } = b;
  const pause = pauseOf(b);
  const base = result.parts.find((p) => p.role === 'base')?.colour ?? '#ffffff';
  const parts: EstimatePart[] = result.parts.map((p) => ({ colour: pause === null ? p.colour : base, volume: p.mesh.volume, zMin: p.mesh.zMin, zMax: p.mesh.zMax, plate: 1 }));
  const e = estimatePrint(parts, {
    flushMultiplier: 0.8,
    primeTowerWidth: 25,
    swapSeconds: swapSeconds(loadPlateChoice()),
    layerSeconds: (_plate, z) => flatLayerSeconds(result.layers, s.thickness, z),
  });
  setExportNote(footer, formatEstimate(e) + (pause === null ? '' : ' · 1 pause') + logoNote(b));
}

/** Said once on the Download card while your logo is on the ornament: it prints in one colour,
 *  the symbols'. */
function logoNote(b: Built): string {
  const placed = b.kind === 'bauble' ? b.s.symbols : b.kind === 'flat' && !portedDesignOf(b.s) ? b.s.flatSymbols : [];
  return placed.some((x) => isLogoId(x.id)) ? ' · Logo in one colour' : '';
}

/** The estimate under Download: grams, time and colour changes, from the parts as built. */
function showEstimate(b: Built) {
  if (b.kind !== 'bauble') return showFlatEstimate(b);
  const { result, s, prep } = b;
  const parts: EstimatePart[] = [{ colour: s.bodyColor, volume: result.body.printed, zMin: result.body.zMin, zMax: result.body.zMax, plate: 1 }];
  // Glue-in: the pieces on a plate of their own (2), the hanger on the next; nothing changes colour.
  const glued = result.letters;
  if (glued) parts.push({ colour: s.wordsColor, volume: glued.volume, zMin: glued.zMin, zMax: glued.zMax, plate: 2 });
  else if (result.words) parts.push({ colour: s.wordsColor, volume: result.words.volume, zMin: result.words.zMin, zMax: result.words.zMax, plate: 1 });
  // A top printed with the bauble in the hanger's colour: one change where the neck ends.
  if (result.top) parts.push({ colour: s.hangerColor, volume: result.top.volume, zMin: result.top.zMin, zMax: result.top.zMax, plate: 1 });
  // Only the screw-in prints a hanger: its own plate.
  if (result.hanger) parts.push({ colour: s.hangerColor, volume: result.hanger.volume, zMin: result.hanger.zMin, zMax: result.hanger.zMax, plate: glued ? 3 : 2 });
  // The jingle bell's lower half and ball, beside the top half on plate 1.
  for (const x of result.extras ?? []) parts.push({ colour: s.bodyColor, volume: x.mesh.printed, zMin: x.mesh.zMin, zMax: x.mesh.zMax, plate: 1 });
  const options = {
    flushMultiplier: 0.8,
    primeTowerWidth: 25,
    swapSeconds: swapSeconds(loadPlateChoice()),
    layerSeconds: (plate: number, z: number) => (plate === 1 ? bodyLayerSeconds(prep.outline, z) : glued && plate === 2 ? piecesLayerSeconds(glued.area, glued.perimeter) : 6),
  };
  const st = result.stripes;
  // Glue-in: each plate is one filament, swapped by hand between prints, so no change is counted
  // (with an AMS, a plate starting in another colour is one).
  const counted = glued ? parts.map((p) => ({ ...p, colour: s.bodyColor })) : parts;
  const e = estimatePrint(st ? [...counted, { colour: s.stripeColor, volume: st.printed, zMin: st.zMin, zMax: st.zMax, plate: 1 }] : counted, options);
  // "About …": an estimate, until it is calibrated against real slices.
  setExportNote(footer, formatEstimate(e) + glueNote(result) + logoNote(b));
  // Stripes change colour on every layer: what they add, against the same body in one colour.
  stripeNote.textContent = '';
  if (st) {
    const plain = estimatePrint(parts.map((p, i) => (i === 0 ? { ...p, volume: p.volume + st.printed } : p)), options);
    const changes = e.changes[0] - plain.changes[0];
    const minutes = Math.round((e.seconds[0] + e.seconds[1] - plain.seconds[0] - plain.seconds[1]) / 120);
    const grams = Math.round(e.grams - plain.grams);
    const time = minutes >= 90 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${minutes} min`;
    stripeNote.textContent = `Stripes change colour on every layer: about ${changes} more changes, ${time} and ${grams} g more than one colour.`;
  }
  stripeNote.hidden = !stripeNote.textContent;
}

// ---------------------------------------------------------------------------
// 3. THE PREVIEW: the parts as the viewer draws them
// ---------------------------------------------------------------------------
let view: View = 'ornament';

function showModel(refit = false) {
  if (!shown) return;
  const parts = shown.kind === 'bauble' ? baubleParts(shown.result, shown.s, shown.prep.outline.maxR, view) : flatParts(shown.result, shown.s.thickness, view);
  viewer.setParts(parts, refit);
  // A flat piece hangs facing you, so it is framed square on (it faces the front: scene.ts
  // `upright`). The bauble keeps the view from a little above, which its words are centred for.
  if (refit && shown.kind !== 'bauble' && view === 'ornament') viewer.setView('front');
}

// ---------------------------------------------------------------------------
// 4. SETTINGS (left panel): every control kept in `controls`, so `showSettings` can sync it
// ---------------------------------------------------------------------------
const SWATCHES: [string, string][] = [['Gold', GOLD]];

/** Another kind: its own stops and rows, its own settings as it left them. */
function chooseKind(k: OrnamentKind) {
  // The settings that follow a kind (its face, its sample words, its holder) are worked out in
  // openings.ts, which the Kind tiles' pictures are drawn from too (`kindOpening`).
  chooseKindState(settings, k);
  showDesignChange();
}

/**
 * After a change of design (the tree's style, another flat outline): the words nobody typed become
 * the new design's samples and the holder follows the design's own while the customer has not
 * picked one (`followDesignState`); then the controls show it.
 */
function followDesign(was: OrnamentSettings) {
  followDesignState(settings, was);
  showDesignChange();
}

/** The controls after a change of kind or design, and the Font stop the new design's face. */
function showDesignChange() {
  syncControls(settings, { line1: controls.line1, flatHanger: controls.flatHanger, holeSize: controls.holeSize });
  if (namesBox.value !== settings.names) namesBox.setValue(settings.names);
  fonts.setValue(settings[fontKeyOf(settings)]);
  showSample();
  applyVisibility();
  changed();
}

/** Another outline. Its colours follow it while the customer has not changed them: a candy cane
 *  comes white with red stripes, unless the colours were already the customer's own. */
function chooseFlatShape(id: FlatTileId) {
  const was = FLAT_LOOKS[settings.flatShape];
  const now = FLAT_LOOKS[id];
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  if (same(settings.flatBaseColor, was.base)) settings.flatBaseColor = now.base;
  if (same(settings.flatDetailsColor, was.details)) settings.flatDetailsColor = now.details;
  if (same(settings.flatWordsColor, was.words)) settings.flatWordsColor = now.words;
  const before = { ...settings };
  settings.flatShape = id;
  // Words placed on one outline are fitted afresh on another.
  settings.flatWordsAt = null;
  syncControls(settings, { flatBaseColor: controls.flatBaseColor, flatDetailsColor: controls.flatDetailsColor, flatWordsColor: controls.flatWordsColor });
  // Words nobody typed follow the outline as its colours do (each has its own, flat-samples.ts);
  // into or out of the snowflake tag, a design of its own, its holder follows too.
  followDesign(before);
}

/** A new pattern starts from its own good numbers. */
function choosePattern(p: ReliefPattern) {
  settings.pattern = p;
  settings.depth = RELIEF_DEFAULTS[p].depth;
  settings.count = RELIEF_DEFAULTS[p].count;
  settings.twist = RELIEF_DEFAULTS[p].twist;
  patternControls();
  syncControls(settings, { depth: controls.depth, count: controls.count, twist: controls.twist });
  applyVisibility();
  changed();
}

/** The hanger a style comes with: the Tree wears a star on top, the rest a ring. */
const hangerOf = (style: BodyStyle): HangerHead => defaultHead(style);

/** Another style: its own outline (a drawn one goes), and its own hanger unless the customer
 *  picked one. A style that prints standing on its neck takes the screw-in only. */
function chooseStyle(v: BodyStyle) {
  if (settings.hanger === hangerOf(settings.style)) settings.hanger = hangerOf(v);
  if (!hangerTypesOf(v).includes(settings.hangerType)) settings.hangerType = 'screw';
  // The face follows the style while the customer has not picked one: the jingle bell's top half
  // takes the bold face (`defaultFontOf`).
  const faceWas = defaultFontOf(settings);
  settings.style = v;
  if (settings.font === faceWas && faceWas !== defaultFontOf(settings)) {
    settings.font = defaultFontOf(settings);
    fonts.setValue(settings.font);
  }
  settings.curve = null;
  syncControls(settings, { hangerType: controls.hangerType, hanger: controls.hanger });
  showOutline(true);
  applyVisibility();
  changed();
}

const controls = {
  // What are you making?
  kind: segmentedControl<OrnamentKind>({
    variant: 'tiles', columns: 3, size: 'compact', options: KIND_TILES, value: settings.kind,
    onChange: (v) => chooseKind(v),
  }),
  // Shape
  style: segmentedControl<BodyStyle>({
    variant: 'tiles', columns: 3, size: 'compact', options: STYLE_TILES, value: settings.style,
    onChange: (v) => chooseStyle(v),
  }),
  size: sliderRow({
    label: 'Size', min: BODY.sizeMin, max: BODY.sizeMax, step: 1, unit: 'mm', value: settings.size,
    help: 'Across for a round ornament, foot to top for a tall one.',
    onInput: (v) => { settings.size = v; showOutline(true); changed(); },
  }),
  // Shape: the flat ornament's and the tree's
  flatShape: segmentedControl<FlatTileId>({
    variant: 'tiles', columns: 3, size: 'compact', options: FLAT_SHAPE_TILES, value: settings.flatShape,
    onChange: (v) => chooseFlatShape(v),
  }),
  flatSize: sliderRow({
    label: 'Size', min: FLAT_RANGE.sizeMin, max: FLAT_RANGE.sizeMax, step: 1, unit: 'mm', value: settings.flatSize,
    help: 'How tall it is, without the loop.',
    onInput: (v) => { settings.flatSize = v; changed(); },
  }),
  treeWidth: sliderRow({
    label: 'Width', min: TREE.widthMin, max: TREE.widthMax, step: 1, unit: 'mm', value: settings.treeWidth,
    help: 'How wide the tree is. More names make it taller.',
    onInput: (v) => { settings.treeWidth = v; changed(); },
  }),
  thickness: sliderRow({
    label: 'Thickness', min: FLAT_RANGE.thicknessMin, max: FLAT_RANGE.thicknessMax, step: 0.2, unit: 'mm', value: settings.thickness,
    onInput: (v) => { settings.thickness = v; changed(); },
  }),
  // Pattern
  pattern: segmentedControl<ReliefPattern>({
    variant: 'tiles', columns: 3, size: 'compact', options: PATTERN_TILES, value: settings.pattern,
    onChange: (v) => choosePattern(v),
  }),
  depth: sliderRow({
    label: 'Depth', min: RELIEF_RANGE.depth[0], max: RELIEF_RANGE.depth[1], step: 0.1, unit: 'mm', value: settings.depth,
    onInput: (v) => { settings.depth = v; changed(); },
  }),
  count: stepperRow({
    label: 'Count', min: RELIEF_RANGE.count[0], max: RELIEF_RANGE.count[1], step: 1, value: settings.count,
    help: 'How many times the pattern goes round.',
    onInput: (v) => { settings.count = v; changed(); },
  }),
  twist: sliderRow({
    label: 'Twist', min: RELIEF_RANGE.twist[0], max: RELIEF_RANGE.twist[1], step: 5, unit: '°', value: settings.twist,
    onInput: (v) => { settings.twist = v; changed(); },
  }),
  // Custom: the customer's own rib, then Count, Twist and Depth as for any rib.
  rib: profileEditor({
    label: 'Rib shape',
    help: 'Drag the dots to shape one rib. Double-click to add or remove a dot.',
    points: settings.rib.points,
    round: settings.rib.round,
    onInput: (v) => { settings.rib = { points: v.points.map(([u, d]) => [u, d] as [number, number]), round: v.round }; changed(); },
    onCommit: (v) => { settings.rib = { points: v.points.map(([u, d]) => [u, d] as [number, number]), round: v.round }; changed(); },
  }),
  ribRound: toggleSwitch({
    label: 'Round corners',
    checked: settings.ribRound,
    onChange: (v) => {
      settings.ribRound = v;
      settings.rib = { ...settings.rib, round: v };
      controls.rib.setValue(settings.rib);
      changed();
    },
  }),
  // Lettering
  textSize: sliderRow({
    label: 'Text size', min: WRAP.capMin, max: 20, step: 0.5, unit: 'mm', value: settings.textSize,
    help: 'The most the capitals get: the words are as big as the front takes.',
    onInput: (v) => { settings.textSize = v; changed(); },
  }),
  flatTextSize: sliderRow({
    label: 'Text size', min: WRAP.capMin, max: FLAT_RANGE.textMax, step: 0.5, unit: 'mm', value: settings.flatTextSize,
    help: 'How tall the capitals are. Long words are made smaller to fit.',
    onInput: (v) => { settings.flatTextSize = v; changed(); },
  }),
  raise: sliderRow({
    label: 'Raised by', min: WRAP.raiseMin, max: WRAP.raiseMax, step: 0.1, unit: 'mm', value: settings.raise,
    onInput: (v) => { settings.raise = v; changed(); },
  }),
  letterSpacing: sliderRow({
    label: 'Letter spacing', min: -10, max: 40, step: 1, unit: '%', value: settings.letterSpacing,
    onInput: (v) => { settings.letterSpacing = v; changed(); },
  }),
  lineSpacing: sliderRow({
    label: 'Line spacing', min: 110, max: 250, step: 5, unit: '%', value: settings.lineSpacing,
    onInput: (v) => { settings.lineSpacing = v; changed(); },
  }),
  around: sliderRow({
    label: 'Around', min: -180, max: 180, step: 1, unit: '°', value: settings.around,
    help: '0° faces you.',
    onInput: (v) => { settings.around = v; changed(); },
  }),
  upDown: sliderRow({
    label: 'Up / down', min: -30, max: 30, step: 0.5, unit: 'mm', value: settings.upDown,
    onInput: (v) => { settings.upDown = v; changed(); },
  }),
  // Under the words and the symbols: the pattern runs on, or a smooth patch is kept round them,
  // following their outline or a plate; the plate's margin and corners show with the plate.
  backdrop: segmentedControl<Backdrop>({
    variant: 'tiles', columns: 3, size: 'compact', options: BACKDROP_TILES,
    label: 'Under the words', value: settings.backdrop,
    help: 'Outline and Plate keep the words and symbols on smooth ground.',
    onChange: (v) => { settings.backdrop = v; applyVisibility(); changed(); },
  }),
  plateMargin: sliderRow({
    label: 'Margin', min: PLATE.marginMin, max: PLATE.marginMax, step: 0.5, unit: 'mm', value: settings.plateMargin,
    help: 'How far the plate reaches past the words.',
    onInput: (v) => { settings.plateMargin = v; changed(); },
  }),
  plateCorners: sliderRow({
    label: 'Corners', min: PLATE.cornersMin, max: PLATE.cornersMax, step: 5, unit: '%', value: settings.plateCorners,
    help: '0 % is square; more is rounder.',
    onInput: (v) => { settings.plateCorners = v; changed(); },
  }),
  // Hanger: the type, then the screw-in's top and Fit under Screw-in.
  hangerType: segmentedControl<HangerType>({
    variant: 'tiles', columns: 3, size: 'compact', options: HANGER_TYPE_TILES, value: settings.hangerType,
    // The outline editor draws the finial a loop or the Hole puts in place of the neck.
    onChange: (v) => { settings.hangerType = v; traceOutline(); applyVisibility(); changed(); },
  }),
  hanger: segmentedControl<HangerHead>({
    label: 'Top', variant: 'tiles', columns: 2, size: 'compact', options: HANGER_TILES, value: settings.hanger,
    onChange: (v) => { settings.hanger = v; applyVisibility(); changed(); },
  }),
  fit: segmentedControl<FitChoice>({
    label: 'Fit', help: 'Looser if the hanger is hard to screw in.', value: settings.fit,
    options: [{ value: 'tighter', label: 'Tighter' }, { value: 'standard', label: 'Normal' }, { value: 'looser', label: 'Looser' }],
    onChange: (v) => { settings.fit = v; changed(); },
  }),
  // The flat kinds' holder: a loop, a tab or a hole, how big its eye is, and where on the edge.
  flatHanger: segmentedControl<FlatHanger>({
    variant: 'tiles', columns: 3, size: 'compact', options: FLAT_HANGER_TILES, value: settings.flatHanger,
    onChange: (v) => { settings.flatHanger = v; changed(); },
  }),
  holeSize: sliderRow({
    label: 'Hole size', min: HOLDER_RANGE.eyeMin, max: HOLDER_RANGE.eyeMax, step: 0.5, unit: 'mm', value: settings.holeSize,
    help: '4 mm takes a ribbon or a hook.',
    onInput: (v) => { settings.holeSize = v; changed(); },
  }),
  holderAlong: sliderRow({
    label: 'Along the edge', min: HOLDER_RANGE.alongMin, max: HOLDER_RANGE.alongMax, step: 1, unit: '%', value: settings.holderAlong,
    help: 'At 0 it hangs straight.',
    onInput: (v) => { settings.holderAlong = v; changed(); },
  }),
  // Colors
  bodyColor: filamentRow({
    label: 'Body', value: settings.bodyColor, extra: SWATCHES,
    onChange: (hex) => { settings.bodyColor = hex; applyVisibility(); changed(); },
  }),
  // The body in one colour, or in stripes of a second (`geometry/stripes.ts`).
  bodyLook: segmentedControl<BodyLook>({
    variant: 'tiles', columns: 2, size: 'compact', options: BODY_LOOK_TILES, value: settings.bodyLook,
    onChange: (v) => { settings.bodyLook = v; applyVisibility(); changed(); },
  }),
  stripeColor: filamentRow({
    label: 'Stripes', value: settings.stripeColor, extra: SWATCHES,
    onChange: (hex) => { settings.stripeColor = hex; applyVisibility(); changed(); },
  }),
  wordsColor: filamentRow({
    label: 'Words', value: settings.wordsColor, extra: SWATCHES,
    onChange: (hex) => { settings.wordsColor = hex; changed(); },
  }),
  hangerColor: filamentRow({
    label: 'Hanger', value: settings.hangerColor, extra: SWATCHES,
    onChange: (hex) => { settings.hangerColor = hex; changed(); },
  }),
  printMode: segmentedControl<PrintMode>({
    label: 'How will you print it?', value: settings.printMode,
    help: 'No AMS? One colour prints the words in the body colour; Glue-in prints them as pieces you glue in.',
    options: [{ value: 'ams', label: 'AMS' }, { value: 'one', label: 'One colour' }, { value: 'glue', label: 'Glue-in' }],
    onChange: (v) => {
      settings.printMode = v;
      // Glue-in pieces stand on smooth ground: "Pattern" under the words becomes the Outline.
      if (gluePatchOnly()) controls.backdrop.setValue(settings.backdrop);
      applyVisibility();
      changed();
    },
  }),
  // Colors: the flat ornament's
  flatBaseColor: filamentRow({
    label: 'Ornament', value: settings.flatBaseColor, extra: SWATCHES,
    onChange: (hex) => { settings.flatBaseColor = hex; changed(); },
  }),
  flatDetailsColor: filamentRow({
    label: 'Details', value: settings.flatDetailsColor, extra: SWATCHES,
    onChange: (hex) => { settings.flatDetailsColor = hex; changed(); },
  }),
  flatWordsColor: filamentRow({
    label: 'Words', value: settings.flatWordsColor, extra: SWATCHES,
    onChange: (hex) => { settings.flatWordsColor = hex; changed(); },
  }),
  // Colors: the tree's
  treeColor: filamentRow({
    label: 'Tree', value: settings.treeColor, extra: SWATCHES,
    onChange: (hex) => { settings.treeColor = hex; changed(); },
  }),
  namesColor: filamentRow({
    label: 'Names', value: settings.namesColor, extra: SWATCHES,
    onChange: (hex) => { settings.namesColor = hex; changed(); },
  }),
  starColor: filamentRow({
    label: 'Star', value: settings.starColor, extra: SWATCHES,
    onChange: (hex) => { settings.starColor = hex; changed(); },
  }),
  yearColor: filamentRow({
    label: 'Year', value: settings.yearColor, extra: SWATCHES,
    onChange: (hex) => { settings.yearColor = hex; changed(); },
  }),
  flatPrint: segmentedControl<FlatPrint>({
    label: 'How will you print it?', value: settings.flatPrint,
    help: 'Manual swap: one filament, and the printer pauses once for you to load the second colour.',
    options: [{ value: 'ams', label: 'AMS' }, { value: 'swap', label: 'Manual swap' }],
    onChange: (v) => { settings.flatPrint = v; applyVisibility(); changed(); },
  }),
  year: textField({
    label: 'Year', value: settings.year, placeholder: 'Empty: no year',
    help: 'Printed at the foot.',
    onInput: (v) => { settings.year = v; showSample(); applyVisibility(); changed(); },
  }),
  // The right panel's fields, held here with the rest so they sync with them. The words go on the
  // lines the customer types: Enter starts a new one.
  line1: textareaField({
    label: 'Words', value: settings.line1, placeholder: 'Type your words', rows: 2, compact: true,
    onInput: (v) => { settings.line1 = v; fitWordRows(); showSample(); applyVisibility(); changed(); },
  }),
  // Laser Studio's designs: the tree's style and topper, the name ring, the crossword, the tag.
  ...portedControls(() => settings, changed, (was) => followDesign(was)),
};

// ---- Edit the curve: the body's half outline in mm, the customer's own once a point moves.
/** The outline the editor shows: the customer's, or the style's own, at the size on screen. */
const shownCurve = () => curveAt(settings.curve ?? styleCurve(settings.style, settings.size), settings.size);
const outlineEditor = profileEditor({
  label: 'Outline',
  help: 'Drag the dots to reshape the body. Double-click adds or removes one; Shift drags without snapping.',
  points: shownCurve().points,
  round: shownCurve().round,
  outline: {
    ...curveFrame(settings.style, settings.size),
    step: BODY_CURVE.step,
    grid: 10,
    minPoints: BODY_CURVE.minPoints,
    maxPoints: BODY_CURVE.maxPoints,
    neck: { radius: BODY.neckOD / 2, height: BODY.neckHeight },
  },
  onInput: (v) => {
    settings.curve = { points: v.points.map(([r, z]) => [r, z] as [number, number]), round: v.round, size: settings.size };
    traceOutline();
    backToStyle.hidden = false;
    rail.refresh();
    changed();
  },
});
/** The solid the editor draws under its dots: the outline as it will be made, after the print
 *  rules, with the finial a loop or the Hole ends it in. */
function traceOutline() {
  outlineEditor.setTrace(bodyOutline({ style: settings.style, size: settings.size, curve: settings.curve, ...finialFor(settings.hangerType) }).outer.map((p) => [p.r, p.z] as [number, number]));
}
let outlineTimer: ReturnType<typeof setTimeout> | undefined;
/** The editor shows the state's outline: its frame for the size, its dots, the solid. A style's own
 *  outline takes tens of ms to fit, so while the Size slider moves it waits for a pause. */
function showOutline(soon = false) {
  clearTimeout(outlineTimer);
  const go = () => {
    outlineEditor.setFrame(curveFrame(settings.style, settings.size));
    outlineEditor.setValue(shownCurve());
    traceOutline();
  };
  if (soon) outlineTimer = setTimeout(go, 120);
  else go();
}
/** Back to the style's own outline: one undo step. Shown only while the outline is the customer's. */
const backToStyle = button({
  label: 'Back to the style', icon: ICONS.rotateLeft, emphasis: 'ghost',
  onClick: () => {
    commitHistory();
    settings.curve = null;
    showOutline();
    backToStyle.hidden = true;
    rail.refresh();
    changed();
    commitHistory();
  },
});

/** The d-pad's steps: a few degrees round the body, about a millimetre up or down the surface. */
const NUDGE = { around: 3, upDown: 1 } as const;
let lastNudge = 0;
/** Turn an angle back into the Around slider's −180…180. */
const aroundOf = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180;

/** One press of the d-pad: one undo step, however long it is held (its repeats come every 50 ms
 *  after the first 300). */
function nudgeWords(dAround: number, dUp: number) {
  const now = performance.now();
  if (now - lastNudge > 350) commitHistory();
  lastNudge = now;
  settings.around = aroundOf(settings.around + dAround);
  settings.upDown += dUp;
  syncControls(settings, { around: controls.around, upDown: controls.upDown });
  changed();
}

/** Moves the words in steps, above the Around and Up / down sliders, which stay. Right turns them
 *  towards the camera's right (Around grows), Up moves them up the surface. The centre puts them
 *  back in the middle. */
const wordsPad = dpad({
  rotate: false,
  onMove: (dir) =>
    dir === 'left' ? nudgeWords(-NUDGE.around, 0)
    : dir === 'right' ? nudgeWords(NUDGE.around, 0)
    : dir === 'up' ? nudgeWords(0, NUDGE.upDown)
    : nudgeWords(0, -NUDGE.upDown),
  onReset: () => {
    commitHistory();
    settings.around = 0;
    settings.upDown = 0;
    syncControls(settings, { around: controls.around, upDown: controls.upDown });
    changed();
    commitHistory();
  },
});

/** The faces shown as cards, a grid that fills the Font stop and scrolls, as the clicker's does: the
 *  first screen's script and the bold faces first, then scripts, rounded, comic, hand-drawn, slab,
 *  serif and clean faces whose thinnest stroke prints (0.8 mm) at capitals of 15 mm or less, so each
 *  one fits a 70 mm bauble. Measured from the faces themselves (`faceMetrics` stroke); no spooky,
 *  pixel or monospaced faces. "Browse all" has the rest. */
const FONT_CARDS = [
  'pacifico', 'paytone-one', 'luckiest-guy', 'cherry-bomb-one', 'rubik-one', 'russo-one', 'righteous', 'bungee', 'rammetto-one',
  'yellowtail', 'lobster', 'cookie', 'courgette', 'damion', 'grand-hotel', 'satisfy',
  'shrikhand', 'titan-one', 'sigmar-one', 'secular-one', 'passion-one', 'lilita-one', 'chewy', 'bangers', 'concert-one',
  'fredoka', 'baloo-2', 'sniglet', 'permanent-marker', 'gochi-hand', 'patrick-hand', 'kalam',
  'alfa-slab-one', 'ultra', 'bree-serif', 'merriweather', 'archivo-black', 'bebas-neue', 'anton', 'audiowide',
];
/** The words a design writes in the face the Font stop chooses: the tree's and the crossword's
 *  names... except the crossword's chosen face is its family name's. */
const namesFirst = (s: OrnamentSettings) => s.kind === 'tree';
const sampleOf = (s: OrnamentSettings) => (namesFirst(s) ? namesOf(s)[0] : linesOf(s)[0])?.slice(0, 12) || 'Merry';
/** Everything the face has to write: the font block marks a face that cannot. */
const checkOf = (s: OrnamentSettings) => (namesFirst(s) ? [...namesOf(s), s.year] : [...linesOf(s), ...addedTexts(s)]).join(' ');
/** The texts added on the flat ornament or the bauble, as typed (texts-ui.ts): its face writes them
 *  too. */
const addedTexts = (s: OrnamentSettings) => {
  const list = s.kind === 'flat' && !portedDesignOf(s) ? s.flatTexts : s.kind === 'bauble' ? s.baubleTexts : [];
  return list.map((t) => t.text.trim()).filter(Boolean);
};

/** The kit's font block. Not in `controls` (it is not a ValueRow): `showSettings()` syncs it. */
const fonts = fontChooser({
  fonts: FONTS.map(toPickerFont),
  curated: FONT_CARDS,
  featuredLabel: 'Good on an ornament',
  value: settings.font,
  sample: sampleOf(settings),
  checkText: checkOf(settings),
  fill: true,
  supports: (f, text) => fontSupportsText(f.id, text),
  // The face of what is on screen: the app's own, or a ported design's (`fontKeyOf`).
  onChange: (id) => { settings[fontKeyOf(settings)] = id; changed(); },
  onImport: async (file) => {
    const { fonts: imported, failed } = await importFontFiles(file);
    return { fonts: imported.map(toPickerFont), failed };
  },
});

function showSample() {
  fonts.setSample(sampleOf(settings), checkOf(settings));
}

/** With a manual swap: where the print pauses for the second colour. Filled in as each build lands. */
const pauseNote = el('p', { className: 'vl-hint' });

/** Under Stripes: what changing colour on every layer adds, from the estimate as each build lands. */
const stripeNote = el('p', { className: 'vl-hint' });

/** Under the pattern tiles: one line on what the pattern picked looks like (`patternControls`). */
const patternHint = el('p', { className: 'vl-hint' });

/** What each category's own Reset puts back, for the kind on screen. "Reset all settings" in the
 *  left foot still does the lot. What was typed is never a setting. */
type SectionId = 'shape' | 'pattern' | 'font' | 'lettering' | 'symbols' | 'hanger' | 'colors';
const HOLDER_KEYS: (keyof OrnamentSettings)[] = ['flatHanger', 'holeSize', 'holderAlong'];
const SECTION_KEYS: Record<SectionId, Record<OrnamentKind, (keyof OrnamentSettings)[]>> = {
  shape: {
    bauble: ['style', 'size', 'curve'],
    flat: ['flatShape', 'flatSize', 'thickness'],
    tree: ['treeStyle', 'treeTopper', 'treeWidth', 'thickness'],
    ring: ['ringSize', 'thickness'],
    crossword: ['crosswordShape', 'crosswordSize', 'crosswordLayout', 'thickness'],
  },
  pattern: { bauble: ['pattern', 'depth', 'count', 'twist', 'rib', 'ribRound'], flat: [], tree: [], ring: [], crossword: [] },
  font: { bauble: ['font'], flat: ['font'], tree: ['font', 'treeFont'], ring: ['ringFont'], crossword: ['crosswordBandFont'] },
  lettering: {
    bauble: ['textSize', 'raise', 'letterSpacing', 'lineSpacing', 'around', 'upDown', 'backdrop', 'plateMargin', 'plateCorners'],
    flat: ['flatTextSize', 'raise', 'letterSpacing', 'lineSpacing', 'backdrop', 'plateMargin', 'plateCorners', 'flatWordsAt'],
    tree: ['raise', 'letterSpacing'],
    ring: ['raise'],
    crossword: ['raise'],
  },
  symbols: { bauble: ['symbols'], flat: ['flatSymbols'], tree: [], ring: [], crossword: [] },
  hanger: { bauble: ['hangerType', 'hanger', 'fit'], flat: HOLDER_KEYS, tree: HOLDER_KEYS, ring: HOLDER_KEYS, crossword: HOLDER_KEYS },
  colors: {
    bauble: ['bodyColor', 'bodyLook', 'stripeColor', 'wordsColor', 'hangerColor', 'printMode'],
    flat: ['flatBaseColor', 'flatDetailsColor', 'flatWordsColor', 'flatPrint'],
    tree: ['treeColor', 'namesColor', 'starColor', 'yearColor', 'flatPrint'],
    ring: ['ringBaseColor', 'ringFrameColor', 'ringNameColor', 'flatPrint'],
    crossword: ['crosswordBaseColor', 'crosswordFrameColor', 'crosswordTilesColor', 'flatPrint'],
  },
};
/** The snowflake tag is a flat ornament with settings of its own. */
const TAG_KEYS: Partial<Record<SectionId, (keyof OrnamentSettings)[]>> = {
  shape: ['flatShape', 'tagFlake', 'tagWidth', 'tagHeight', 'thickness'],
  font: ['tagFont'],
  lettering: ['raise'],
  symbols: [],
  colors: ['tagBaseColor', 'tagNameColor', 'flatPrint'],
};
const sectionKeys = (id: SectionId): (keyof OrnamentSettings)[] =>
  (portedDesignOf(settings) === 'snowflake-tag' ? TAG_KEYS[id] : undefined) ?? SECTION_KEYS[id][settings.kind];

/** One category back to its defaults, as one undo step. A flat ornament's colours go back to its
 *  outline's own, and follow a reset outline as they follow a picked one. */
function resetSection(id: SectionId, done: string) {
  commitHistory();
  const fresh = JSON.parse(JSON.stringify(DEFAULT_SETTINGS)) as Record<string, unknown>;
  const flatShapeWas = settings.flatShape;
  const styleWas = settings.style;
  const out = settings as unknown as Record<string, unknown>;
  for (const k of sectionKeys(id)) out[k] = fresh[k];
  if (settings.kind === 'flat' && id === 'shape' && flatShapeWas !== settings.flatShape) {
    const was = FLAT_LOOKS[flatShapeWas];
    const now = FLAT_LOOKS[settings.flatShape];
    const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
    if (same(settings.flatBaseColor, was.base)) settings.flatBaseColor = now.base;
    if (same(settings.flatDetailsColor, was.details)) settings.flatDetailsColor = now.details;
    if (same(settings.flatWordsColor, was.words)) settings.flatWordsColor = now.words;
    // And words nobody typed, as picking the outline does.
    followSamples(settings, isSample);
  }
  // The bauble's hanger is its style's own (the Tree's star), and follows a reset style.
  if (settings.kind === 'bauble' && id === 'hanger') settings.hanger = hangerOf(settings.style);
  if (settings.kind === 'bauble' && id === 'shape' && styleWas !== settings.style && settings.hanger === hangerOf(styleWas)) settings.hanger = hangerOf(settings.style);
  if (settings.kind === 'flat' && id === 'colors') {
    const own = FLAT_LOOKS[settings.flatShape];
    settings.flatBaseColor = own.base;
    settings.flatDetailsColor = own.details;
    settings.flatWordsColor = own.words;
  }
  // The added texts are typed, so they stay where they were put: their size and turn go back.
  if (settings.kind === 'flat' && id === 'lettering') settings.flatTexts = textsReset(settings.flatTexts);
  if (settings.kind === 'bauble' && id === 'lettering') settings.baubleTexts = textsReset(settings.baubleTexts);
  // The face goes back to the design's own (`defaultFontOf`).
  if (id === 'font' && sectionKeys(id).includes('font')) settings.font = defaultFontOf(settings);
  showSettings();
  changed();
  commitHistory();
  toast(done, { kind: 'ok' });
}

const resetOf = (id: SectionId, what: string) => ({ label: `Reset ${what}`, onReset: () => resetSection(id, `${what[0]!.toUpperCase()}${what.slice(1)} reset`) });

// The Symbols stop (`symbols-ui.ts`): a new one goes where the model on screen has room for it.
const symbols = symbolsUi({
  get: () => settings,
  changed,
  commit: commitHistory,
  refresh: () => rail.refresh(),
  // "Under the words" shows once there is a symbol, even with no words.
  listed: () => applyVisibility(),
  spot: (unit) => (shown?.kind === 'bauble' ? symbolSpot(shown.prep, unit) : null),
  design: () => (shown?.kind === 'flat' ? shown.result.design ?? null : null),
  // A logo brought in on the right: its rows are in the Symbols stop.
  open: () => rail.open('symbols'),
});

// The texts added on a flat ornament or a bauble (`texts-ui.ts`): fields under the words on the
// right, their size and turn (and on a bauble their place) in Lettering; moved with the mouse on
// the bauble and in the flat ornament's 2D view.
const textsBlock = textsUi({
  get: () => settings,
  kind: () => (settings.kind === 'flat' && !portedDesignOf(settings) ? 'flat' : settings.kind === 'bauble' ? 'bauble' : null),
  changed,
  commit: commitHistory,
  refresh: () => rail.refresh(),
  listed: () => applyVisibility(),
  typed: () => showSample(),
  design: () => (shown?.kind === 'flat' ? shown.result.design ?? null : null),
  bauble: () => (shown?.kind === 'bauble' && settings.kind === 'bauble' ? shown.prep : null),
  picked: (i) => {
    if (settings.kind === 'flat') editor.select(`text:${i}`);
  },
});

const rail = settingsRail({
  label: 'Ornament settings',
  flush: true,
  items: [
    // The first stop. One place, so a gallery front door could take its job later.
    { id: 'kind', label: 'Kind', title: 'What are you making?', icon: ICONS.grid, body: [controls.kind] },
    {
      id: 'shape', label: 'Shape', title: 'Shape & size', icon: ICONS.bauble,
      // How big first, on every kind, then the shapes: a flat ornament's gallery is nine rows
      // long, and Size and Thickness under it were out of sight (round 4).
      body: [
        controls.size, controls.flatSize, controls.tagWidth, controls.tagHeight, controls.ringSize, controls.crosswordSize, controls.treeWidth, controls.thickness,
        controls.style, outlineEditor, backToStyle,
        controls.treeStyle, controls.treeTopper,
        controls.flatShape, controls.tagFlake,
        controls.crosswordShape, controls.crosswordLayout,
      ],
      reset: resetOf('shape', 'shape'),
    },
    { id: 'pattern', label: 'Pattern', icon: ICONS.pattern, body: [controls.pattern, patternHint, controls.rib, controls.ribRound, controls.depth, controls.count, controls.twist], reset: resetOf('pattern', 'pattern') },
    { id: 'font', label: 'Font', icon: ICONS.text, fill: true, body: [fonts], reset: resetOf('font', 'font') },
    {
      id: 'lettering', label: 'Lettering', icon: ICONS.lettering,
      body: [controls.textSize, controls.flatTextSize, controls.raise, controls.backdrop, controls.plateMargin, controls.plateCorners, controls.letterSpacing, controls.lineSpacing, wordsPad.root, controls.around, controls.upDown, ...textsBlock.rows],
      reset: resetOf('lettering', 'lettering'),
    },
    { id: 'symbols', label: 'Symbols', icon: ICONS.heart, body: symbols.body, reset: resetOf('symbols', 'symbols') },
    { id: 'hanger', label: 'Hanger', icon: ICONS.hanger, body: [controls.hangerType, controls.hanger, controls.fit, controls.flatHanger, controls.holeSize, controls.holderAlong], reset: resetOf('hanger', 'hanger') },
    {
      id: 'colors', label: 'Colors', icon: ICONS.droplet,
      reset: resetOf('colors', 'colors'),
      body: [
        controls.bodyColor, controls.bodyLook, controls.stripeColor, stripeNote, controls.wordsColor, controls.hangerColor, controls.printMode,
        controls.flatBaseColor, controls.flatDetailsColor, controls.flatWordsColor,
        controls.treeColor, controls.namesColor, controls.starColor, controls.yearColor,
        controls.ringBaseColor, controls.ringFrameColor, controls.ringNameColor,
        controls.crosswordBaseColor, controls.crosswordFrameColor, controls.crosswordTilesColor,
        controls.tagBaseColor, controls.tagNameColor,
        controls.flatPrint, pauseNote,
      ],
    },
  ],
});

/** The pattern's own sliders and their ranges (`RELIEF_CONTROLS`); the rest are hidden. Called
 *  before a sync too, so the sync clamps to the pattern's range. */
function patternControls() {
  patternHint.textContent = PATTERN_HINTS[settings.pattern] ?? '';
  const own = RELIEF_CONTROLS[settings.pattern];
  const custom = settings.pattern === 'custom' && settings.kind === 'bauble';
  controls.rib.hidden = !custom;
  controls.ribRound.hidden = !custom;
  // Their captions follow the pattern: the cage's are its blades (`PATTERN_LABELS`).
  const words = { depth: 'Depth', count: 'Count', twist: 'Twist', ...PATTERN_LABELS[settings.pattern] };
  for (const k of ['depth', 'count', 'twist'] as const) {
    const range = own[k];
    controls[k].hidden = !range;
    if (range) controls[k].setBounds(range[0], range[1], words[k]);
  }
}

/** Hide what does not apply, never grey it. */
function applyVisibility() {
  patternControls();
  const words = linesOf(settings).length > 0;
  for (const c of [controls.textSize, controls.raise, controls.letterSpacing, controls.around, controls.upDown, wordsPad.root]) c.hidden = !words;
  // Two lines typed or more have a line spacing.
  controls.lineSpacing.hidden = linesOf(settings).length < 2;
  // Symbols and added texts print in the words' part: its raise and colour show with them, words
  // or not; the texts are spaced as the words are.
  const placed = settings.kind === 'bauble' ? settings.symbols.length > 0 || settings.baubleTexts.length > 0 : settings.kind === 'flat' && settings.flatSymbols.length > 0;
  controls.raise.hidden = !words && !placed;
  controls.wordsColor.hidden = (!words && !placed) || settings.printMode === 'one';
  if (settings.kind === 'bauble' && settings.baubleTexts.length) controls.letterSpacing.hidden = false;
  applyKindVisibility(words);
  rail.refresh();
}

/** Each kind shows its own stops and rows; the bauble's are exactly as they were. */
function applyKindVisibility(words: boolean) {
  const kind = settings.kind;
  const bauble = kind === 'bauble';
  const flat = kind === 'flat';
  const tree = kind === 'tree';
  const ring = kind === 'ring';
  const cross = kind === 'crossword';
  // The Crossword is not offered for now: its tile shows only on a Crossword that was loaded.
  controls.kind.setOptionVisible('crossword', cross);
  // Laser Studio's designs (the names tree, the ring, the crossword, the snowflake tag) lay
  // themselves out: no symbols, no 2D, no text size or spacing, their own shape and colour rows.
  const design = portedDesignOf(settings);
  const tag = design === 'snowflake-tag';
  const namesTree = design === 'names-tree';
  const plainFlat = flat && !tag;
  const swap = settings.flatPrint === 'swap';
  rail.setVisible('pattern', bauble);
  // Symbols on a bauble and on a flat ornament. Under the words and symbols, the pattern or a
  // smooth patch: shown while there is something on it and a pattern or details to give way.
  rail.setVisible('symbols', bauble || plainFlat);
  // Your logo goes where the symbols go.
  logoSection.hidden = !(bauble || plainFlat);
  // The added texts are raised in the words' part as the symbols are.
  const placed = bauble ? settings.symbols.length > 0 || settings.baubleTexts.length > 0 : plainFlat && (settings.flatSymbols.length > 0 || settings.flatTexts.length > 0);
  controls.backdrop.hidden = !(words || placed) || (bauble ? settings.pattern === 'smooth' : !plainFlat || !FLAT_DETAILED.has(settings.flatShape));
  // Glue-in pieces stand on smooth ground: no Pattern under them.
  controls.backdrop.setOptionVisible('pattern', !(bauble && settings.printMode === 'glue'));
  // The plate's own two, with the plate only; its pictures are the kind's own.
  controls.plateMargin.hidden = controls.backdrop.hidden || settings.backdrop !== 'plate';
  controls.plateCorners.hidden = controls.plateMargin.hidden;
  showBackdropPictures(bauble ? 'backdrop' : 'flat-backdrop');
  symbols.show();
  textsBlock.show();
  const only = (show: boolean, ...rows: HTMLElement[]) => {
    if (!show) for (const r of rows) r.hidden = true;
  };
  // The bauble's own rows: shown with the bauble, hidden for the other kinds. Those with a rule
  // of their own above keep it for the bauble.
  backToStyle.hidden = !bauble || !settings.curve;
  for (const r of [controls.style, controls.size, outlineEditor, controls.hanger, controls.fit, controls.bodyColor, controls.hangerColor, controls.printMode]) r.hidden = !bauble;
  // The jingle bell's outline is its band, where its halves join: no drawn outline.
  if (isJingle(settings.style)) outlineEditor.hidden = backToStyle.hidden = true;
  // Stripes need a second filament (AMS) and a body that prints in one piece (not the jingle bell);
  // their colour and their cost show only while they are picked.
  controls.bodyLook.hidden = !bauble || settings.printMode !== 'ams' || isJingle(settings.style);
  controls.stripeColor.hidden = controls.bodyLook.hidden || settings.bodyLook !== 'stripes';
  if (!stripesOn(settings)) stripeNote.hidden = true;
  only(bauble, controls.textSize, controls.around, controls.upDown, wordsPad.root, controls.wordsColor);
  // The type tiles while the style takes more than the screw-in (one that prints standing on its
  // neck does not). The heads and the Fit only under Screw-in. The Hole has nothing to colour; a
  // top printed with the bauble is the body's colour in One colour mode.
  controls.hangerType.hidden = !bauble || hangerTypesOf(settings.style).length < 2;
  if (bauble && settings.hangerType !== 'screw') {
    controls.hanger.hidden = true;
    controls.fit.hidden = true;
    controls.hangerColor.hidden = settings.hangerType === 'hole' || settings.printMode !== 'ams';
  }
  // The words are on the lines typed (the engine never breaks one): spacing shows from two.
  const twoLines = linesOf(settings).length >= 2;
  const detailed = FLAT_DETAILED.has(settings.flatShape);
  if (plainFlat) {
    controls.lineSpacing.hidden = !twoLines;
    // A shape's details are raised too, and its symbols.
    controls.raise.hidden = !words && !detailed && !placed;
    // The added texts are spaced as the words are.
    if (settings.flatTexts.length) controls.letterSpacing.hidden = false;
  }
  if (tree) {
    controls.lineSpacing.hidden = true;
    controls.raise.hidden = false;
    controls.letterSpacing.hidden = false;
  }
  if (design) {
    controls.lineSpacing.hidden = true;
    controls.letterSpacing.hidden = true;
    controls.raise.hidden = false;
  }
  controls.flatShape.hidden = !flat;
  controls.flatSize.hidden = !plainFlat;
  controls.flatTextSize.hidden = !plainFlat || !words;
  controls.treeStyle.hidden = !tree;
  controls.treeTopper.hidden = !namesTree;
  controls.treeWidth.hidden = !tree;
  controls.tagFlake.hidden = !tag;
  controls.tagWidth.hidden = !tag;
  controls.tagHeight.hidden = !tag;
  controls.ringSize.hidden = !ring;
  controls.crosswordShape.hidden = !cross;
  controls.crosswordSize.hidden = !cross;
  controls.crosswordLayout.hidden = !cross;
  controls.thickness.hidden = bauble;
  // One hanger left (the Loop): nothing to choose, so the stop goes for the flat kinds.
  controls.flatHanger.hidden = bauble || FLAT_HANGER_TILES.length < 2;
  // The Family ring's rim is all names: no hole through it (`followDesign`).
  controls.flatHanger.setOptionVisible('hole', !ring);
  controls.holeSize.hidden = bauble;
  controls.holderAlong.hidden = bauble;
  // Colours: with a manual swap there is one filament above the base (`flatColours`).
  controls.flatBaseColor.hidden = !plainFlat;
  controls.flatDetailsColor.hidden = !plainFlat || !detailed || (swap && (words || textsTyped(settings)));
  controls.flatWordsColor.hidden = !plainFlat || (!words && !placed);
  controls.ringBaseColor.hidden = !ring;
  controls.ringFrameColor.hidden = !ring;
  controls.ringNameColor.hidden = !ring || swap;
  controls.crosswordBaseColor.hidden = !cross;
  controls.crosswordFrameColor.hidden = !cross;
  controls.crosswordTilesColor.hidden = !cross || swap;
  controls.tagBaseColor.hidden = !tag;
  controls.tagNameColor.hidden = !tag;
  controls.treeColor.hidden = !tree;
  controls.namesColor.hidden = !tree;
  controls.starColor.hidden = !tree || swap;
  controls.yearColor.hidden = !tree || swap || !settings.year.trim();
  controls.flatPrint.hidden = bauble;
  pauseNote.hidden = bauble || !swap || !pauseNote.textContent;
  // The bauble's words, texts and symbols move with the mouse on the model itself.
  hint.textContent = bauble ? HINT_BAUBLE : HINT;
  arrangeWords(design);
  applyStageMode();
}

/** What the right panel last showed, so its fields are only moved when that changes (moving a
 *  field while it is typed in would take the focus out of it). */
let wordsArranged = '';

/**
 * The right panel: the words and the texts added under them (the snowflake tag's one name has
 * none), or the names, one a line, with what goes with them: the tree's year, the ring's name in
 * the middle, the crossword's family name and year.
 * One section in the other's place, swapped rather than hidden: the kit draws a section's top rule
 * unless it is the first, and a hidden first one still counts.
 */
function arrangeWords(design: ReturnType<typeof portedDesignOf>) {
  const kind = settings.kind;
  const names = kind === 'tree' || kind === 'ring' || kind === 'crossword';
  const key = `${kind}:${design ?? ''}`;
  if (key !== wordsArranged) {
    wordsArranged = key;
    const body = (sec: HTMLElement) => sec.querySelector('.vl-section__body')!;
    if (kind === 'ring') body(treeSection).replaceChildren(controls.line1, namesBox);
    else if (kind === 'crossword') body(treeSection).replaceChildren(namesBox, controls.line1, controls.year);
    else if (kind === 'tree') body(treeSection).replaceChildren(namesBox, controls.year);
    else body(textSection).replaceChildren(controls.line1, textsBlock.list, textsBlock.addButton);
    const labels = wordLabels(design);
    controls.line1.setLabel(labels.line1);
    namesBox.setLabel(labels.names);
    fitWordRows();
  }
  const want = names ? treeSection : textSection;
  const other = names ? textSection : treeSection;
  if (other.isConnected) other.replaceWith(want);
}

/** Put `settings` into every control and keep only what they can show. After undo, redo, Reset. */
/** A glue-in bauble never has the pattern under its words (`backdropOf`): the state says so too, so
 *  the control shows what is built. True when it changed the state. */
function gluePatchOnly(): boolean {
  if (settings.kind !== 'bauble' || backdropOf(settings) === settings.backdrop) return false;
  settings.backdrop = backdropOf(settings);
  return true;
}

function showSettings() {
  gluePatchOnly();
  // The drawing follows the Round switch.
  settings.rib = { points: settings.rib.points.map(([u, d]) => [u, d] as [number, number]), round: settings.ribRound };
  patternControls();
  syncControls(settings, controls);
  // Not in `controls`: the selected symbol's rows edit one item of a list.
  symbols.sync();
  // Not in `controls`: the added texts' fields and rows edit one item of a list.
  textsBlock.sync();
  fitWordRows();
  // Not in `controls`: the editor's value is mm at the size on screen, the state's a curve.
  showOutline();
  if (namesBox.value !== settings.names) namesBox.setValue(settings.names);
  // The Font stop shows the face of what is on screen (a ported design has its own).
  const fontKey = fontKeyOf(settings);
  fonts.setValue(settings[fontKey]);
  settings[fontKey] = fonts.getValue();
  showSample();
  applyVisibility();
}

// ---------------------------------------------------------------------------
// 5. PICTURES on the tiles: made once, at build time, from the real geometry in each option's own
//    colours (scripts/pictures/render.mjs writes src/pictures/<group>/<id>.webp). Nothing is drawn
//    for a tile while the app runs.
// ---------------------------------------------------------------------------
const PICTURES = import.meta.glob('./pictures/*/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
/** A clear pixel: a tile whose picture has not been made yet shows its name alone. */
const NO_PICTURE = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';

function showPictures<T extends string>(control: { setOptionImage(value: T, src: string | null): void }, group: string, tiles: { value: T }[]) {
  for (const { value } of tiles) control.setOptionImage(value, PICTURES[`./pictures/${group}/${value}.webp`] ?? NO_PICTURE);
}
/** "Under the words" shows the bauble's pictures or the flat ornament's, for the kind on screen
 *  (`applyKindVisibility`): swapped only when the kind changes. */
let backdropPictures = '';
function showBackdropPictures(group: 'backdrop' | 'flat-backdrop') {
  if (group === backdropPictures) return;
  backdropPictures = group;
  showPictures(controls.backdrop, group, BACKDROP_TILES);
}
showPictures(controls.kind, 'kind', KIND_TILES);
showPictures(controls.style, 'style', STYLE_TILES);
showPictures(controls.pattern, 'pattern', PATTERN_TILES);
showPictures(controls.hangerType, 'hanger-type', HANGER_TYPE_TILES);
showPictures(controls.hanger, 'hanger', HANGER_TILES);
showPictures(controls.bodyLook, 'body-look', BODY_LOOK_TILES);
showPictures(controls.flatShape, 'flat-shape', FLAT_SHAPE_TILES);
showPictures(controls.flatHanger, 'flat-hanger', FLAT_HANGER_TILES);
showPictures(controls.treeStyle, 'tree-style', TREE_STYLE_TILES);
showPictures(controls.treeTopper, 'tree-topper', TREE_TOPPER_TILES);
showPictures(controls.crosswordShape, 'crossword-shape', CROSSWORD_SHAPE_TILES);
showPictures(controls.tagFlake, 'tag-flake', TAG_FLAKE_TILES);

// ---------------------------------------------------------------------------
// 6. WHAT THE CUSTOMER TYPES (right panel): the words, and nothing else
// ---------------------------------------------------------------------------
// The words, then each text added under them (its own item, placed, sized and turned on its own),
// then Add text.
const textSection = section({ title: 'Text', body: [controls.line1, textsBlock.list, textsBlock.addButton] });
// Your logo, brought in: placed as a symbol is, its rows in the Symbols stop (`symbols-ui.ts`).
const logoSection = section({ title: 'Your logo', body: [symbols.logoZone] });

/** The words field is as tall as the lines typed in it, two to three: room for the next line, and
 *  never a line out of sight. A design that writes one name (the Family ring's middle, the
 *  crossword's family name, the snowflake tag's name) has a one-line field. */
function fitWordRows() {
  controls.line1.field.rows = portedDesignOf(settings) ? 1 : Math.min(3, Math.max(2, settings.line1.split('\n').length));
}

/** The templates' pictures (`scripts/templates/render.mjs` renders them), by id. */
const TEMPLATE_PICTURES = import.meta.glob('./templates/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
/** A template's picture, or a clear pixel until one has been rendered. */
const templatePicture = (id: string) => TEMPLATE_PICTURES[`./templates/${id}.webp`] ?? 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';

// Ready-made designs above the words: pick one, type, export. A pick sets the whole design and
// keeps what the customer typed; it is one undo step.
const templateGrid = sampleGrid({
  bare: true,
  // Two across in the right panel: six big pictures, the words to type under them.
  minPx: 120,
  items: TEMPLATES.map((t) => ({ id: t.id, label: t.label, src: templatePicture(t.id) })),
  onPick: (item) => {
    const t = TEMPLATES.find((x) => x.id === item.id);
    if (!t) return;
    commitHistory();
    settings = applyTemplate(settings, t);
    showSettings();
    changed();
    commitHistory();
    markTemplate(t.id);
  },
});
markTemplate = (id) => templateGrid.setSelected(id);
const templateSection = section({ title: 'Designs', body: [templateGrid] });

// The family tree's: the names, one a line, and the year for the trunk. Not in `controls` (a
// multi-line field is not a ValueRow): `showSettings()` syncs it.
const namesBox = textareaField({
  label: 'One a line', value: settings.names, rows: 8, placeholder: 'Mia\nLeo\nGrandma',
  onInput: (v) => { settings.names = v; showSample(); applyVisibility(); changed(); },
});
const treeSection = section({ title: 'Names', body: [namesBox, controls.year] });

// ---------------------------------------------------------------------------
// 7. CHROME: the header, undo / redo / Reset, the credit strip, the Download footer
// ---------------------------------------------------------------------------
const header = generatorHeader({ title: 'Ornament Studio', hideCredit: true });

const historyBar = historyControls({ onUndo: () => stepHistory(-1), onRedo: () => stepHistory(1) });
function paintHistory() {
  historyBar.setState({ canUndo: history.at > 0, canRedo: history.at < history.stack.length - 1 });
}

// Resets the settings and keeps what was typed: the words and names are the customer's, not a
// setting, and so is what they are making.
const reset = button({
  label: 'Reset all settings', icon: ICONS.rotateLeft, emphasis: 'ghost',
  onClick: () => {
    const { kind, line1, names, year } = settings;
    // The added texts are typed too: they stay where they were put, their size and turn go back.
    settings = { ...DEFAULT_SETTINGS, kind, line1, names, year, font: defaultFontOf({ kind, style: DEFAULT_SETTINGS.style }), flatTexts: textsReset(settings.flatTexts), baubleTexts: textsReset(settings.baubleTexts) };
    showSettings();
    changed();
    toast('Settings reset', { kind: 'ok' });
  },
});

/**
 * Surprise me (`surprise.ts`): another look for the kind on screen, one undo step, the camera where
 * it is. A draw that this side of the build would warn about (words that no longer fit, a piece
 * too big for the plate) is drawn again, so what shows builds clean.
 */
let surprising = false;
async function surpriseMe() {
  // One at a time: a second press while a look is still being checked waits for the next click.
  if (surprising) return;
  surprising = true;
  try {
    commitHistory();
    let next = surpriseState(settings);
    for (let i = 0; i < 12 && (await quickDiagnostics(next)).length > 0; i++) next = surpriseState(settings);
    // Words typed while the look was checked are kept.
    settings = { ...next, line1: settings.line1, names: settings.names, year: settings.year };
    showSettings();
    changed();
    commitHistory();
  } finally {
    surprising = false;
  }
}
const surprise = iconButton({ icon: ICONS.dice, label: 'Surprise me', title: 'Surprise me: another look, your words kept', onClick: () => void surpriseMe() });

/** What the main thread's side of a build says about `s` (`loop`'s `run` without the worker). */
async function quickDiagnostics(s: OrnamentSettings): Promise<Diagnostic[]> {
  const face = (await getFont(s.font)) as Face;
  const supports = (text: string) => fontSupportsText(s.font, text);
  if (s.kind === 'bauble') {
    const prep = prepare(s, face, supports, await symbolOutlines(s));
    if (!prep.outline.inner.length) return [{ level: 'error', code: 'outline', message: prep.outline.diagnostics.refused ?? 'No room inside' }];
    return [...prep.diagnostics, ...piecesFit(prep.outline, plateSize(loadPlateChoice()))];
  }
  const design = portedDesignOf(s);
  if (design) {
    const ids = portedFontsOf(design, s);
    const faces = new Map(await Promise.all(ids.map(async (id) => [id, (await getFont(id)) as Face] as const)));
    return preparePorted(design, s, (id) => faces.get(id)!, (id, text) => fontSupportsText(id, text)).diagnostics;
  }
  if (s.kind === 'tree') return prepareTree(s, face, supports).diagnostics;
  return [...prepareFlat(s, face, supports).diagnostics, ...flatTextsOf(s, face, supports).diagnostics];
}

/** After a glue-in download: what to do with the plates. */
function glueToast(r: BuildResult): string {
  if (r.extras?.length) return r.hanger ? 'Print the 3 plates, glue each letter into its slot, put the ball in, screw the halves together, then the hanger' : 'Print both plates, glue each letter into its slot, put the ball in, then screw the halves together';
  return r.hanger ? 'Print the 3 plates, glue each letter into its slot, then screw the hanger in' : 'Print both plates, then glue each letter into its slot';
}

const slug = (s: string) => s.normalize('NFKD').replace(/[^\w\s-]/g, '').trim().toLowerCase().replace(/\s+/g, '-').slice(0, 40) || 'ornament';

const HELP: Record<OrnamentKind, string> = {
  ring: 'Type the name for the middle and the names for the rim on the right; every setting is on the left. Download gives a 3MF for Bambu Studio: one plate, printed face up with no supports.',
  crossword: 'Type the names on the right, one a line, then the family name and the year; every setting is on the left. Download gives a 3MF for Bambu Studio: one plate, printed face up with no supports.',
  bauble: 'Type your words on the right; every setting is on the left. Download gives a 3MF for Bambu Studio: print plate 1 (the ornament). A screw-in hanger prints on its own plate: screw it in by hand. With Glue-in, the words print as pieces on their own plate: glue each into its slot.',
  flat: 'Type your words on the right; every setting is on the left. Download gives a 3MF for Bambu Studio: one plate, printed face up with no supports.',
  tree: 'Type the names on the right, one a line, and the year for the trunk; every setting is on the left. Download gives a 3MF for Bambu Studio: one plate, printed face up with no supports.',
};

/**
 * A flat ornament's or a tree's file: one object, a part per colour, face up on one plate. With
 * a manual swap every part is the base's filament and the file pauses before the first raised
 * layer, so a printer without an AMS prints the second colour too.
 */
function exportFlat(b: FlatBuilt) {
  const { result, s } = b;
  const pause = pauseOf(b);
  const base = result.parts.find((p) => p.role === 'base')!.colour;
  const group = b.kind === 'tree' ? 'Family tree' : b.kind === 'ring' ? 'Family ring' : b.kind === 'crossword' ? 'Crossword' : 'Ornament';
  const parts: ExportPart[] = result.parts.map((p) => ({
    name: p.name,
    positions: p.mesh.vertProperties,
    indices: p.mesh.triVerts,
    color: rgb(pause === null ? p.colour : base),
    group,
    plate: 1,
  }));
  const name = b.kind === 'tree' ? `family tree ${s.year}` : (linesOf(s)[0] ?? 'ornament');
  downloadThreeMF(parts, {
    title: 'Ornament Studio',
    generator: 'ornament-studio',
    application: 'Vostok Labs Ornament Studio',
    buildId: import.meta.env.VITE_BUILD_ID,
    plateSize: plateSize(loadPlateChoice()),
    process: FLAT_PROCESS,
    plateNames: [group],
    ...(pause === null ? {} : { pauseAt: [pause] }),
  }, `${slug(name)}.3mf`);
  // Full modal on the first download, corner reminder after (invariant 3).
  licenseAfterExport();
  const said = pause !== null ? `The print pauses at ${pause} mm: load the second colour, then resume` : 'Print it face up, with no supports';
  toast(said, { kind: 'ok' });
}

const project = projectFile({
  get: () => settings,
  apply: (next) => {
    commitHistory();
    settings = next;
    showSettings();
    changed();
    commitHistory();
  },
  name: (s) => slug(s.kind === 'bauble' || s.kind === 'flat' ? (linesOf(s)[0] ?? 'ornament') : (namesOf(s)[0] ?? s.kind)),
  // A logo's own picture travels with the design (logo.ts keeps it out of the undo steps).
  assets: { of: logoAssetsOf, restore: restoreLogoAssets },
});

const footer = sidebarFooter({
  // 3MF only, as every generator: the ornament on plate 1, its hanger on plate 2.
  formats: [{ id: '3mf', label: '3MF' }],
  onExport: async (format) => {
    if (format !== '3mf') throw new Error('Unknown format: ' + format);
    // The build on screen: waits for one still running, and refuses one with an error, in the
    // error's own words.
    let b = await loop.settled();
    if (b.result.resolution !== 'full') {
      forceFull = true;
      loop.request();
      try {
        b = await loop.settled();
      } finally {
        forceFull = false;
      }
    }
    if (b.kind !== 'bauble') return exportFlat(b);
    const { result, s } = b;
    // The jingle bell is three objects on plate 1: the top half (with its words), the lower half
    // and the ball, each in the body's colour.
    const group = result.extras?.length ? 'Top half' : 'Ornament';
    const parts: ExportPart[] = [{ name: 'Body', positions: result.body.vertProperties, indices: result.body.triVerts, color: rgb(s.bodyColor), group, plate: 1 }];
    // Stripes: the body's second colour, a part of the ornament.
    if (result.stripes) parts.push({ name: 'Stripes', positions: result.stripes.vertProperties, indices: result.stripes.triVerts, color: rgb(s.stripeColor), group, plate: 1 });
    // Glue-in: the pieces face down on their own plate, in the words' colour, with no brim on
    // their faces; the pieces in their slots (`words`) are the preview's only.
    if (result.letters) parts.push({ name: 'Letters', positions: result.letters.vertProperties, indices: result.letters.triVerts, color: rgb(s.wordsColor), group: 'Letters', plate: 2, settings: GLUE_PIECES_PROCESS });
    else if (result.words) parts.push({ name: 'Words', positions: result.words.vertProperties, indices: result.words.triVerts, color: rgb(s.wordsColor), group, plate: 1 });
    // A top printed with the bauble: a part of the ornament, in the hanger's colour, on plate 1.
    if (result.top) parts.push({ name: 'Hanger', positions: result.top.vertProperties, indices: result.top.triVerts, color: rgb(s.hangerColor), group, plate: 1 });
    for (const x of result.extras ?? []) parts.push({ name: x.name, positions: x.mesh.vertProperties, indices: x.mesh.triVerts, color: rgb(s.bodyColor), group: x.name, plate: 1 });
    // Only the screw-in prints a hanger: plate 2. The Hole and the tops are one plate.
    if (result.hanger) parts.push({ name: 'Hanger', positions: result.hanger.vertProperties, indices: result.hanger.triVerts, color: rgb(s.hangerColor), group: 'Hanger', plate: result.letters ? 3 : 2 });
    downloadThreeMF(parts, {
      title: 'Ornament Studio',
      generator: 'ornament-studio',
      application: 'Vostok Labs Ornament Studio',
      buildId: import.meta.env.VITE_BUILD_ID,
      plateSize: plateSize(loadPlateChoice()),
      process: processFor(b.prep.outline, result.relief),
      plateNames: ['Ornament', ...(result.letters ? ['Letters'] : []), ...(result.hanger ? ['Hanger'] : [])],
    }, `${slug(linesOf(s)[0] ?? 'ornament')}.3mf`);
    // Full modal on the first download, corner reminder after (invariant 3).
    licenseAfterExport();
    toast(result.letters ? glueToast(result) : result.extras?.length ? (result.hanger ? 'Print both plates, put the ball in, screw the halves together, then the hanger' : 'Print it, put the ball in, then screw the halves together') : result.hanger ? 'Print both plates, then screw the hanger in' : 'Print it upright, then thread a ribbon through', { kind: 'ok' });
  },
  // The whole design as a file, and back (`project.ts`): Load ends in the one state path.
  onSave: () => project.save(),
  onLoad: (file) => project.load(file),
  onHelp: () =>
    dialog({
      title: 'Ornament Studio',
      content: HELP[settings.kind],
      actions: [{ label: 'Got it', primary: true }],
    }),
  themeStorageKey: 'ornament-studio-theme',
});

// ---------------------------------------------------------------------------
// 8. STAGE: the preview and its overlays
// ---------------------------------------------------------------------------
const status = stageStatus('Building…');
/** While a new model builds over the last one: over the middle of the stage, never in the pointer's
 *  way, after the motion layer's wait. */
const busy = busyChip({ defaultText: 'Building…', delay: 'wait', place: 'middle' });
const stageCanvas = el('div', { className: 'os-stage-canvas' });

// How the preview is shown. It changes what you see, never the model.
const viewBar = previewBar<View>({
  label: 'View',
  modes: {
    label: 'View',
    options: [{ value: 'ornament', label: 'Ornament' }, { value: 'plates', label: 'Plates' }],
    value: 'ornament',
    onChange: (v) => {
      view = v;
      // The ornament hangs in the air, snow falling behind it; the plates stand on the printer's plate.
      viewer.setPlateVisible(v === 'plates');
      showSnow();
      // A different scene, not a different value: framed afresh.
      showModel(true);
    },
  },
  // Snow behind the ornament, on at first. It only changes what you see.
  toggles: [{ id: 'snow', label: 'Snow', pressed: true, title: 'Snow falling behind the ornament', onToggle: (on) => { snowOn = on; showSnow(); } }],
});

/** The snow switch's state; the viewer shows the snow only in the Ornament view, and never while
 *  the page asks for reduced motion, when the switch goes too. */
let snowOn = true;
function showSnow() {
  viewBar.setToggleVisible('snow', view === 'ornament' && effectiveMotion() !== 'reduced');
  viewer.setSnow(snowOn && view === 'ornament');
}

const HINT = 'Hold left click to rotate, right click to pan, scroll to zoom.';
/** On a bauble the words, the texts and the symbols move with the mouse (`bauble-drag.ts`). */
const HINT_BAUBLE = 'Drag the words or a symbol to move it; drag elsewhere to rotate.';
const hint = el('p', { className: 'vl-stage__hint', text: HINT });
const problems = diagnosticsList();
const problemPanel = stagePanel({ title: 'What to fix', body: [problems.root] });

// ---------------------------------------------------------------------------
// 9. ASSEMBLE
// ---------------------------------------------------------------------------
const shell = appShell({
  topbar: topbarLinks({ themeToggle: false }),
  phone: true,
  left: {
    compact: true,
    header: [header],
    scroll: [rail],
    footer: [buttonRow(historyBar, surprise, reset)],
    credit: panelCredit({ title: 'Ornament Studio', updates: { entries: CHANGELOG, title: 'Updates' } }),
  },
  stage: [stageCanvas, stageTools([stageRow([viewBar.root])]), status.root, hint, problemPanel.root, busy],
  // The tree's names take the words' place when it is chosen (`applyKindVisibility`).
  right: { scroll: [templateSection, textSection, logoSection], footer: [footer] },
});

document.getElementById('app')!.append(shell.root);

// ---- The 2D view (editor2d.ts): a flat ornament from above, its words and symbols dragged,
// resized and turned there. An explicit 3D / 2D switch at the top of the stage, shown for the
// flat ornament only (the tree lays its names out itself); the view never switches by itself.
let mode2d = false;
const stageMode = modeBar<'3d' | '2d'>({
  modes: [
    { value: '3d', label: '3D', icon: ICONS.box },
    { value: '2d', label: '2D', icon: ICONS.frame },
  ],
  value: '3d',
  onChange: (v) => {
    mode2d = v === '2d';
    applyStageMode();
  },
});
stageMode.root.setAttribute('aria-label', 'View');
shell.stage.append(stageMode.root);

/** One undo step per finished drag or nudge. */
function editDesign(e: Edit2D) {
  commitHistory();
  if (e.kind === 'words') settings.flatWordsAt = e.at;
  else if (e.kind === 'symbol') settings.flatSymbols = settings.flatSymbols.map((x, i) => (i === e.index ? { ...x, ...e.place } : x));
  else if (e.kind === 'symbol-delete') settings.flatSymbols = settings.flatSymbols.filter((_, i) => i !== e.index);
  else if (e.kind === 'text') settings.flatTexts = settings.flatTexts.map((x, i) => (i === e.index ? { ...x, ...e.place } : x));
  else settings.flatTexts = settings.flatTexts.filter((_, i) => i !== e.index);
  // An added text's rows show its new size and turn; one taken off goes from the right panel.
  if (e.kind === 'text') textsBlock.sync();
  if (e.kind === 'text-delete') applyVisibility();
  changed();
  commitHistory();
}
// Picking a symbol in the 2D view picks its chip in the Symbols stop, and an added text its rows
// in Lettering. Enter or a double-click on the words or a text puts the caret in its field.
const editor = createEditor2D({
  stage: shell.stage,
  onEdit: editDesign,
  onSelect: (t) => {
    if (typeof t === 'number') symbols.select(t);
    else if (t !== null && typeof t === 'object') textsBlock.select(t.text);
  },
  onOpen: (t) => {
    if (t !== 'words') return textsBlock.focus(t.text);
    controls.line1.field.focus();
    controls.line1.field.select();
  },
});

/** The 2D view while it is chosen and the flat ornament is on screen; the 3D view, its bar and the
 *  hint otherwise. */
function applyStageMode() {
  // The flat ornament's own outlines; the snowflake tag lays itself out.
  const flat = settings.kind === 'flat' && !portedDesignOf(settings);
  stageMode.root.hidden = !flat;
  const on = mode2d && flat;
  if (on === editor.isShown()) return;
  editor.show(on);
  stageCanvas.hidden = on;
  viewBar.root.hidden = on;
  hint.hidden = on || (shown?.diagnostics.length ?? 0) > 0;
  if (!on) showModel();
}

/** The last flat build, drawn in the 2D view. */
function showDesign(b: Built) {
  if (b.kind !== 'flat' || !b.result.design) return editor.render(null);
  editor.render({ design: b.result.design, colours: flatColours(b.s), maxCap: FLAT_RANGE.textMax, textOf: (i) => b.s.flatTexts[i]?.text ?? '' });
}

// It draws only when something changed (its shadows only when the model or the camera moved),
// keeps its shader programs from one model to the next, and builds no plate until Plates shows one.
const viewer = createViewer(stageCanvas, { frame: { fill: 0.6 }, look: 'relief', environment: 'room', onDemand: true, keepPrograms: true, plateHidden: true });
// A different plate changes the estimate's printer, not the model. A flat piece is held to the
// plate's size, so it is checked again.
mountPlatePicker(shell.stage, viewer, () => {
  // The jingle bell's pieces are held to plate 1 too.
  if (shown?.kind === 'bauble' && !shown.result.extras?.length) showEstimate(shown);
  else if (shown) loop.request();
});
// The Ornament view, the first one, has no plate: the ornament hangs in the air, snow behind it.
viewer.setPlateVisible(false);
showSnow();
// Reduced motion asked for while the page is open (the system, or a host's `data-motion`): the
// viewer stops the snow itself; the switch follows.
matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', showSnow);
new MutationObserver(showSnow).observe(document.documentElement, { attributes: true, attributeFilter: ['data-motion'] });

// ---- The bauble's words, added texts and symbols move with the mouse, or one finger, on the model
// itself (`bauble-drag.ts`): a press on one picks it up and the camera stays where it is; a press
// anywhere else turns the camera as before. Builds coarse while it moves, in full once it rests;
// one undo step a drag. In the Ornament view, as it hangs.
/** Where an item on the bauble is, by its settings. */
function placeOfItem(item: DragItem): DragPlace | null {
  if (item.kind === 'words') return linesOf(settings).length ? { around: settings.around, upDown: settings.upDown } : null;
  const x = item.kind === 'text' ? settings.baubleTexts[item.index] : settings.symbols[item.index];
  return x ? { around: x.around, upDown: x.upDown } : null;
}
/** An item moved by a drag: the settings, the rows that show it, and a coarse build. */
function moveItem(item: DragItem, at: DragPlace) {
  if (item.kind === 'words') {
    settings.around = at.around;
    settings.upDown = at.upDown;
    syncControls(settings, { around: controls.around, upDown: controls.upDown });
  } else if (item.kind === 'text') {
    settings.baubleTexts = settings.baubleTexts.map((t, i) => (i === item.index ? { ...t, ...at } : t));
    textsBlock.select(item.index);
  } else {
    settings.symbols = settings.symbols.map((x, i) => (i === item.index ? { ...x, ...at } : x));
    symbols.select(item.index);
  }
  rebuild();
}
baubleDrag({
  surface: stageCanvas,
  viewer,
  prepared: () => (settings.kind === 'bauble' && shown?.kind === 'bauble' && view === 'ornament' && !editor.isShown() ? shown.prep : null),
  placeOf: placeOfItem,
  // Picking one up closes the undo step so far, and shows its rows.
  start: (item) => {
    commitHistory();
    if (item.kind === 'text') textsBlock.select(item.index);
    else if (item.kind === 'symbol') symbols.select(item.index);
  },
  move: moveItem,
  end: (_item, moved) => {
    if (!moved) return;
    commitHistory();
    markTemplate(null);
  },
});

// Undo and redo from the keyboard, except while typing.
document.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey)) return;
  const t = e.target as HTMLElement | null;
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
  const k = e.key.toLowerCase();
  if (k === 'z' && !e.shiftKey) stepHistory(-1);
  else if ((k === 'z' && e.shiftKey) || k === 'y') stepHistory(1);
  else return;
  e.preventDefault();
});

// For the browser drives, in a dev build only (a shipped build leaves it out): the stage's viewer,
// the settings and the model on screen, to find an item on the bauble and watch the camera.
if (import.meta.env.DEV) Object.assign(window, { __ornament: { viewer, settings: () => settings, shown: () => shown, undoSteps: () => history.at } });

showSettings();
paintHistory();
loop.request();

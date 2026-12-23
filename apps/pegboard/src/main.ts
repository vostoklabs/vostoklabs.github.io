import '@vostok/ui-kit/styles.css';
import '@vostok/plates/plates.css';
import '@vostok/layout/ui.css';
import './style.css';

import {
  appShell,
  topbarLinks,
  generatorHeader,
  panelCredit,
  sidebarFooter,
  settingsRail,
  stepperRow,
  sliderRow,
  segmentedControl,
  toggleSwitch,
  sampleGrid,
  filamentRow,
  button,
  buttonRow,
  sourceTag,
  uploadCta,
  stageStatus,
  stageTools,
  stageRow,
  stageValueBox,
  previewBar,
  historyControls,
  undoHistory,
  dialog,
  toast,
  licenseAfterExport,
  buildLoop,
  workerClient,
  syncControls,
  readProjectFile,
  markProject,
  ICONS,
  el,
  themeColorHex,
  type Diagnostic,
  type SliderRowHandle,
  type ProjectShape,
  type ValueRow,
} from '@vostok/ui-kit';
import { BRAND } from '@vostok/brand';
import { createViewer, type ViewerPart } from '@vostok/viewer';
import { sizeArrows } from '@vostok/viewer/size-arrows';
import { buildHeight, mountPlatePicker, plateSize, loadPlateChoice, plateLabel, type PlateChoice } from '@vostok/plates';
import { downloadThreeMF, downloadFile, buildObjMtl, exportPartOf, type ExportPart } from '@vostok/export';
import { markSeed } from '@vostok/watermark';
import { BLANK_COVER, exportToHost, modelExport, type HostLink, type HostModelExportOptions } from '@vostok/export/makerlab';
// MakerLab's glue in `--mode makerworld`; everywhere else a stand-in whose `MAKERLAB` is false.
import { MAKERLAB, can, initMakerlab, isEmbedded, isExportCancelled, isReady, licenceButton, needsUpdate, sdkExport, sdkToast } from 'virtual:makerlab';
import { MIN_CLIPS, type Clip, type Fit } from '@vostok/pegboard';
import { HOOK, SHIFT_RANGE } from '@vostok/pegboard/solids';
import { BOARD_THICKNESS, DEFAULT_SETTINGS, type BinSettings, type Hang, type HangCount } from './state';
import type { BuildResult, MeshOut } from './geometry/build';
import type { AnySpec } from './geometry/index';
import type { MarkAnswer, WorkerAnswer, WorkerRequest } from './worker';
import { MODEL_MISSING, SAMPLE } from './model/words';
import { ensureInWorker, modelFile, workerLost } from './model-files';
import { ACCESSORIES, POPULAR_READY, GROUPS, accessoryById, freshStates, fromProject, toProject, type States } from './accessories/index';
import { FILE_MARK_SEED, PLATE_MARGIN, mm, saysLimit, type Accessory, type AccessoryId, type Axis3, type Built, type Controls, type Host, type InsideView, type Room, type Shared, type Sizes, type StageView, type Stop } from './accessories/common';
import { modelUpload } from './accessories/model';
import { hangPicture } from './pictures';
import { CHANGELOG } from './changelog';

/*
  Pegboard Studio: accessories that hang on a pegboard, built to size in a manifold-3d worker.
  The screen follows apps/generator-template (its README is the reference for where things go). What
  each accessory is lives in src/accessories: this file is the screen they share.
*/

// Inside MakerLab the handshake starts at once and is not awaited: the editor opens while it is in
// flight, and only an export pressed before the host has answered waits for it.
if (MAKERLAB) void initMakerlab();

// ---------------------------------------------------------------------------
// 1. STATE — every accessory's settings, kept for the visit; Save/Load serialise them all. Colour
//    and fit are the customer's and go with them (they live in the Bin's settings).
// ---------------------------------------------------------------------------
let states: States = freshStates();
/** What is being made. */
let accessoryId: AccessoryId = 'bin';
const acc = () => accessoryById(accessoryId);
const state = () => states[accessoryId];
const bin = () => states.bin as BinSettings;
const shared = (): Shared => ({ bodyColor: bin().bodyColor, fit: bin().fit, boardThickness: bin().boardThickness, supports: bin().supports });

/** What the stage shows: the part in 3D, its sections from above, or on the plate. Never saved. */
let view: StageView = '3d';
/** Picking hooks on the part's back (section 6). Never saved. */
let picking = false;
/** What each part on the stage is while picking: from `mounts` the built ones, from `spots` the
 *  free ones. */
let pickable: { mounts: number; spots: number; hangers: Clip[]; free: Clip[] } | null = null;
/** A press on the part an accessory is waiting for, and what the stage says meanwhile. */
let partPick: { prompt: string; done: (at: [number, number, number] | null) => void } | null = null;
/** The stage exists: the rail can call in before it does. */
let stageReady = false;

/** This browser's own choices, kept with try/catch: a private window may refuse storage. */
const remember = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string) {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* Not remembered; the page works the same. */
    }
  },
};
/** Sizes on the stage: on until turned off, remembered per browser, never in the project file. */
let showSizes = remember.get('pegboard-sizes') !== 'off';
/** The piece of board behind the part in 3D: on until turned off, remembered per browser. */
let showBoard = remember.get('pegboard-board') !== 'off';

const PROJECT_FILE: ProjectShape = {
  app: 'pegboard',
  keys: ['width', 'depth', 'height'] satisfies (keyof BinSettings)[],
};

// ---------------------------------------------------------------------------
// 2. REBUILD — one build at a time in the geometry worker, always from the newest settings.
//    Download waits on it, and is refused while an error stands (`diagnose`).
// ---------------------------------------------------------------------------
const worker = workerClient<WorkerRequest, WorkerAnswer>(() => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }), {
  // A new worker holds no model file: the next build sends it again.
  onCrash: () => workerLost(),
});
const ask = (request: unknown) => worker.call(request as WorkerRequest);
/** Build a spec in the worker. A model file goes there first when the worker does not hold it, and
 *  once more if the worker says it lost it on the way. */
async function buildOn(spec: AnySpec): Promise<BuildResult> {
  const file = 'kind' in spec && spec.kind === 'model' ? spec.key : '';
  if (file) await ensureInWorker(ask, file);
  try {
    return (await worker.call(spec)) as BuildResult;
  } catch (err) {
    if (!file || (err as Error).message !== MODEL_MISSING) throw err;
    workerLost();
    await ensureInWorker(ask, file);
    return (await worker.call(spec)) as BuildResult;
  }
}

/** Where the camera looks from, model towards camera: 20 degrees right of the front, from above. */
const LOOK: [number, number, number] = [Math.sin(0.35), -Math.cos(0.35), 0.62];
const SIDE_ON: [number, number, number] = [-1, -0.22, 0.14];
/** From behind the board: 20 degrees right of straight behind, from a little above. */
const LOOK_BACK: [number, number, number] = [-Math.sin(0.35), Math.cos(0.35), 0.5];
const toViewer = (m: MeshOut): ViewerPart => ({ name: m.name, positions: m.vertProperties, indices: m.triVerts, color: m.color, stride: m.numProp });

let refitNext = false;
const loop = buildLoop<Built>({
  run: async () => {
    const a = acc();
    const s = { ...state() };
    const sh = shared();
    const result = await buildOn(a.spec(s, sh));
    return { accessory: a.id, s, shared: sh, result, diagnostics: diagnose(a, s, sh, result) };
  },
  debounceMs: 30,
  diagnose: (b) => b.diagnostics,
  onStart: () => status.set('Building…'),
  onResult: (b) => {
    onScreen = b.result;
    shownBuild = b;
    showParts(refitNext);
    refitNext = false;
    status.setDiagnostics(b.diagnostics, describe(b));
    // Whose they are, in words: the tag beside the line says only Auto or Yours.
    const picked = accessoryById(b.accessory).pickable?.(b.s) ?? true;
    hangLine.textContent = `${hangWords(b.result.report, b.accessory)}, ${(picked ? b.s.hangAt : b.s.hangCount) ? 'as you set them' : 'placed for you'}`;
    // Print with supports is a choice only for a part that needs them: hidden, never greyed.
    sharedControls.supports.hidden = !b.result.report.supports;
    paintHint();
    paintArrows();
    if (!readyPainted) void paintReady();
  },
  onError: (err) => status.set(`Could not build the model: ${err.message}`, 'error'),
});

/** Every change rebuilds, and becomes one undo step once changes stop (a slider drag is one). */
function triggerRebuild(refit = false) {
  if (refit) refitNext = true;
  loop.request();
  history.note();
}

/** The build on the stage: what the size arrows read. */
let shownBuild: Built | null = null;
/** Made once the stage exists (section 7). */
let arrows: ReturnType<typeof sizeArrows> | null = null;
let platePicker: ReturnType<typeof mountPlatePicker> | null = null;

/** The plate's short name for a sentence: "Fits the A1 plate". */
const PLATE_SHORT: Record<PlateChoice, string> = { a1: 'A1', a1mini: 'A1 mini', h2d: 'H2D', grid: 'grid' };
const plateName = () => PLATE_SHORT[loadPlateChoice()] ?? plateLabel(loadPlateChoice()).replace(/^Plate:\s*/, '');
/** What the printer picked can make, a margin kept clear round the part. */
function roomNow(): Room {
  const plate = loadPlateChoice();
  const [pw, pd] = plateSize(plate);
  return { w: pw - PLATE_MARGIN, d: pd - PLATE_MARGIN, h: buildHeight(plate), name: plateName() };
}

/** "Normal", not "Standard": three to a row on the rail, the longer word was cut short. */
const FIT_NAME: Record<Fit, string> = { snug: 'Snug', standard: 'Normal', loose: 'Loose' };

/** Every problem with the part as built: an error refuses the download in its own words. */
function diagnose(a: Accessory, s: unknown, sh: Shared, result: BuildResult): Diagnostic[] {
  const r = result.report;
  const room = roomNow();
  const out: Diagnostic[] = [];
  if (r.footprint[0] > room.w || r.footprint[1] > room.d) {
    out.push({
      level: 'error', code: 'over-plate',
      message: `The ${a.word} takes ${mm(r.footprint[0])} × ${mm(r.footprint[1])} mm of the bed and the ${room.name} plate has ${mm(room.w)} × ${mm(room.d)} mm.`,
      fix: 'Make it smaller, or pick a bigger plate.',
    });
  }
  // A part that lies on its side is as tall as it is thick.
  if (!r.flatMatrix && r.size[2] > room.h) {
    out.push({
      level: 'error', code: 'over-height',
      message: `The ${a.word} is ${mm(r.size[2])} mm tall and the ${room.name} printer builds ${room.h} mm.`,
      fix: 'Make it lower, or pick a bigger printer.',
    });
  }
  out.push(...(a.diagnose?.(s, sh, result, room) ?? []));
  // Picked or slid, it may be left with too few to hang by.
  const one = (s as { hang: Hang }).hang === 'hooks' ? 'hook' : 'clip';
  if (!r.hangers.length) {
    out.push(r.spots.length
      ? { level: 'error', code: 'no-mounts', message: `Nothing holds the ${a.word} up: there is no ${one} on its back.`, fix: `Click a see-through ${one} to add one.` }
      : { level: 'error', code: 'no-room', message: `There is no flat room for a ${one} on this side of the ${a.word}.`, fix: 'Choose another side for the board.' });
  } else if (r.hangers.length < MIN_CLIPS) {
    out.push({ level: 'warning', code: 'one-mount', message: `One ${one} lets the ${a.word} turn on the board.`, fix: r.spots.length ? `Add a second ${one}.` : 'Choose another side for the board.' });
  }
  const count = (s as { hangCount: HangCount | null }).hangCount;
  if (count) {
    const auto = a.hangOptions(s).auto;
    if (count.across < auto.across || count.rows < auto.rows) {
      const many = `${countedWord(a.id, (s as { hang: Hang }).hang).toLowerCase()}s`;
      out.push({ level: 'warning', code: 'few-hooks', message: `Fewer ${many} than advised for a ${a.word} this size: it may tilt or lean forward.`, fix: `Add ${many}, or go back to Auto.` });
    }
  }
  // Switched off by the customer where the part needs them: their choice, and said every time.
  if (r.supports && !sh.supports) {
    const what = r.supportsFor?.length ? r.supportsFor.map((w) => SUPPORTED[w]).join(' and ') : 'part of it';
    out.push({ level: 'warning', code: 'supports-off', message: `Supports are off: ${what} would print in the air.`, fix: 'Turn on Print with supports, or add them in your slicer.' });
  }
  if (r.loosened) out.push({ level: 'info', code: 'fit-eased', message: `Fit eased to ${FIT_NAME[r.fit]}: ${r.hangers.length} clips press in together.` });
  return out;
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
/** What goes into the board, as the Hanging stop counts it. A Hook is itself a hook, so its own are
 *  counted by the slots they fill: "hook" then means one thing on its screen. */
const countedWord = (id: AccessoryId, hang: Hang) => (hang === 'clips' ? 'Clip' : id === 'hook' ? 'Slot' : 'Hook');
/** How it hangs, in words: "4 hooks", "6 clips"; a Hook "holds in 2 slots", the straight stems
 *  under its one lip counted with it. */
const hangWords = (r: BuildResult['report'], id: AccessoryId) => {
  if (!r.hooks) return count(r.clips, 'clip', 'clips');
  return id === 'hook' ? `Holds in ${count(r.hooks + (r.pegs ?? 0), 'slot', 'slots')}` : count(r.hooks, 'hook', 'hooks');
};

/** What needs supports, as the status line names it. */
const SUPPORTED: Record<'hooks' | 'arm', string> = { hooks: 'the hooks', arm: 'the arm' };
/** "Prints with supports for the hooks": which part needs them. While Print with supports is on,
 *  the file has them turned on in every build: the site's 3MF carries the settings, and inside
 *  MakerLab the host writes them into the 3MF it makes. */
const supportedFor = (r: BuildResult['report']) => (r.supportsFor?.length ? ` for ${r.supportsFor.map((w) => SUPPORTED[w]).join(' and ')}` : '');
const supportWords = (r: BuildResult['report']) => `Prints with supports${supportedFor(r)}`;
/** Turned on in the 3MF when the part needs them: normal supports, snug style. */
const SUPPORTS_ON = { enable_support: '1', support_type: 'normal(auto)', support_style: 'snug' };
/** The same, as MakerLab's host takes it with the model: its own field for the switch, the slicer's
 *  keys for the rest. */
const HOST_SUPPORTS_ON = { enableSupport: '1', support_type: SUPPORTS_ON.support_type, support_style: SUPPORTS_ON.support_style };

/** The status line when nothing is wrong: its size, how it hangs (and a fit the engine eased), whether
 *  it needs supports, and the plate. */
function describe(b: Built): string {
  const r = b.result.report;
  const eased = r.loosened ? `, fit eased to ${FIT_NAME[r.fit]}` : '';
  // Switched off, the warning says so instead (`diagnose`).
  const supports = r.supports && b.shared.supports ? ` · ${supportWords(r)}` : '';
  return `${accessoryById(b.accessory).headline(b)} · ${hangWords(r, b.accessory)}${eased}${supports} · Fits the ${plateName()} plate`;
}

// ---------------------------------------------------------------------------
// 3. SETTINGS (left panel) — every accessory's own rows, and the Colours and Hooks every accessory
//    shares. Each row is held in a map, so one sync reaches them all.
// ---------------------------------------------------------------------------
/** What each accessory's controls may ask of the screen. */
const hostFor = <S,>(a: Accessory): Host<S> => ({
  state: () => states[a.id],
  changed: (refit) => triggerRebuild(refit),
  commit: () => history.commit(),
  resync: () => showSettings(),
  syncHang: () => void syncControls(state(), { hangCount: hanging.hangCount }),
  view: () => view,
  showView: (v) => showView(v),
  openStop: (id) => rail.open(id),
  onStage: () => accessoryId === a.id,
  takeStage: () => setAccessory(a.id),
  sizesOn: () => showSizes,
  hintChanged: () => paintHint(),
  typeSize,
  pickOnPart: (prompt, done) => startPartPick(prompt, done),
  cancelPick: () => endPartPick(null),
  ask,
  say: (message) => status.set(message, 'error'),
});

/** How many hooks or clips: across the back and in rows up it. Each count reads Auto while it is
 *  the engine's own choice; a press makes it Yours, with a reset back to Auto. One value in the
 *  state (`hangCount`, null for Auto), clamped to what this accessory can carry. */
const hangRow = (() => {
  let current: HangCount | null = null;
  const options = () => acc().hangOptions(state());
  const toAuto = () => setHangCount(null);
  const tags = [sourceTag({ label: 'Auto', onReset: toAuto }), sourceTag({ label: 'Auto', onReset: toAuto })] as const;
  const shown = () => current ?? options().auto;
  const across = stepperRow({
    label: 'Hooks across', min: 1, max: 8, step: 1, value: 1,
    help: 'Columns across the back, 40 mm apart.',
    onInput: (v) => setHangCount({ across: v, rows: shown().rows }),
  });
  const rows = stepperRow({
    label: 'Hook rows', min: 1, max: 8, step: 1, value: 1,
    help: 'Rows up the back.',
    onInput: (v) => setHangCount({ across: shown().across, rows: v }),
  });
  across.setTag(tags[0]);
  rows.setTag(tags[1]);
  const row = el('div', { className: 'pe-hangs' }, [across, rows]) as unknown as ValueRow<HangCount | null>;
  /** Held to what it can carry; the engine's own choice is Auto (null). */
  const clamp = (c: HangCount | null): HangCount | null => {
    if (!c) return null;
    const o = options();
    const next = {
      across: Math.min(o.max.across, Math.max(o.min.across, c.across)),
      rows: Math.min(o.max.rows, Math.max(o.min.rows, c.rows)),
    };
    if (next.across === o.auto.across && next.rows === o.auto.rows) return null;
    return next.across === c.across && next.rows === c.rows ? c : next;
  };
  /** What the steppers count: clips, hooks, or on a Hook the slots it fills. */
  const counted = () => countedWord(accessoryId, state().hang);
  const paint = () => {
    const o = options();
    const v = shown();
    const word = counted();
    across.setBounds(o.min.across, o.max.across, `${word}s across`);
    rows.setBounds(o.min.rows, o.max.rows, `${word} rows`);
    across.setValue(v.across);
    rows.setValue(v.rows);
    // A count with nothing to choose from is not a choice: hidden, never greyed.
    across.hidden = o.min.across === o.max.across;
    rows.hidden = o.min.rows === o.max.rows;
    for (const t of tags) t.set({ label: current ? 'Yours' : 'Auto', local: !!current });
  };
  row.setValue = (c) => {
    current = c;
    paint();
  };
  row.getValue = () => {
    current = clamp(current);
    paint();
    return current;
  };
  row.setDisabled = () => {};
  return row;
})();

function setHangCount(c: HangCount | null) {
  state().hangCount = c;
  showSettings();
  triggerRebuild();
  history.commit();
}

/** The whole set of hooks slid across or up the back, on the board's grid. */
const slide = (key: 'moveAcross' | 'moveUp', label: string, help: string) =>
  sliderRow({ label, min: -SHIFT_RANGE, max: SHIFT_RANGE, step: 1, unit: 'mm', value: 0, help, onLimit: saysLimit(label), onInput: (v) => { state()[key] = v; triggerRebuild(); } });

const hanging = {
  hang: segmentedControl<Hang>({
    label: 'How it hangs', variant: 'tiles', columns: 2,
    help: 'Hooks lift on and off the board. Clips snap into the slots and stay put, and print without supports.',
    options: [{ value: 'clips', label: 'Snap-in clips', image: hangPicture('clips') }, { value: 'hooks', label: 'Hooks', image: hangPicture('hooks') }],
    value: DEFAULT_SETTINGS.hang,
    // Once chosen it goes with the customer, like the colour: every accessory hangs that way now.
    // Picked spots keep their pattern: a hook stands its lip on the bed, as the engine's do, so it
    // sits a lip's drop higher than a clip.
    onChange: (v) => {
      for (const a of ACCESSORIES) {
        const s = states[a.id];
        if (s.hang !== v && s.hangAt) s.hangAt = (s.hangAt as Clip[]).map((c) => ({ u: c.u, v: c.v + (v === 'hooks' ? HOOK.drop : -HOOK.drop) }));
        s.hang = v;
      }
      showSettings();
      triggerRebuild();
    },
  }),
  hangCount: hangRow,
  moveAcross: slide('moveAcross', 'Move across', 'Slides them all sideways on the back.'),
  moveUp: slide('moveUp', 'Move up', 'Slides them all up or down the back.'),
};
/** Whether the hooks of what is on the stage are picked on its back (not counted). */
const pickableNow = () => acc().pickable?.(state()) ?? true;
const sharedControls = {
  bodyColor: filamentRow({
    label: 'Body', value: DEFAULT_SETTINGS.bodyColor,
    onChange: (hex) => { bin().bodyColor = hex; triggerRebuild(); paintReadySoon(); },
  }),
  fit: segmentedControl<Fit>({
    label: 'Fit on the board', help: 'How tight it holds the board. Loose suits an older or thinner board.',
    options: (['snug', 'standard', 'loose'] as const).map((value) => ({ value, label: FIT_NAME[value] })),
    value: DEFAULT_SETTINGS.fit,
    onChange: (v) => { bin().fit = v; triggerRebuild(); },
  }),
  boardThickness: sliderRow({
    label: 'Board thickness', min: BOARD_THICKNESS.min, max: BOARD_THICKNESS.max, step: 0.1, unit: 'mm',
    value: DEFAULT_SETTINGS.boardThickness, help: 'Most pegboards are 5 mm; set yours if it is not, like 3 mm acrylic.',
    onLimit: saysLimit('Board thickness'),
    onInput: (v) => { bin().boardThickness = v; triggerRebuild(); },
  }),
  // On until switched off, and the customer's like the colour: it goes from accessory to accessory.
  supports: toggleSwitch({
    label: 'Print with supports', checked: DEFAULT_SETTINGS.supports,
    help: 'Turns supports on in the file for the parts that start in the air, so there is nothing to set in the slicer.',
    onChange: (v) => { bin().supports = v; triggerRebuild(); },
  }),
};
const hangLine = el('p', { className: 'vl-hint' });
/** Auto, or Yours once a hook is picked on the back, with the way back to Auto. */
const pickTag = sourceTag({
  label: 'Auto',
  onReset: () => {
    state().hangAt = null;
    showSettings();
    triggerRebuild();
    history.commit();
  },
});
const hangLineRow = el('div', { className: 'pe-hang-line' }, [hangLine, pickTag]);
/** How hooks are picked, said beside their count: the model has no button that says it. */
const pickHint = el('p', { className: 'vl-hint' });

/** Every accessory's controls, made once. Those of the one not showing are hidden. */
const controlsOf = Object.fromEntries(ACCESSORIES.map((a) => [a.id, a.controls(hostFor(a))])) as Record<AccessoryId, Controls>;
const insideViews = Object.fromEntries(ACCESSORIES.flatMap((a) => (a.inside ? [[a.id, a.inside(hostFor(a))]] : []))) as Partial<Record<AccessoryId, InsideView>>;
const insideNow = () => insideViews[accessoryId] ?? null;

/** The rows of a rail stop, for all the accessories at once. */
const railRows = (stop: Stop) => ACCESSORIES.flatMap((a) => (a.rail[stop] ?? []).map((k) => controlsOf[a.id][k]!));

const accessorySlot = el('div');
const phoneAccessorySlot = el('div', { className: 'pe-phone-only' });

const rail = settingsRail({
  label: 'Pegboard Studio settings',
  flush: true,
  items: [
    { id: 'accessory', label: 'Accessory', icon: ICONS.box, title: 'What are you making?', body: [accessorySlot] },
    { id: 'model', label: 'My model', icon: ICONS.upload, title: 'Upload my model', body: railRows('model') },
    // Above the line, what it is; below it, how it is made.
    { id: 'shape', label: 'Shape', icon: ICONS.leaning, body: railRows('shape'), divider: true },
    { id: 'size', label: 'Size', icon: ICONS.ruler, body: railRows('size') },
    { id: 'sections', label: 'Sections', icon: ICONS.layout, body: railRows('sections') },
    { id: 'colours', label: 'Colours', icon: ICONS.droplet, body: [sharedControls.bodyColor] },
    { id: 'hooks', label: 'Hanging', icon: ICONS.hang, body: [hanging.hang, hanging.hangCount, hangLineRow, pickHint, hanging.moveAcross, hanging.moveUp, sharedControls.boardThickness, sharedControls.fit, sharedControls.supports] },
  ],
  // The Hooks stop turns the part round to its back, where the hooks are picked.
  onChange: () => followPicking(),
});

// On a phone the choice of accessory is under the stage, not behind Settings.
if (matchMedia('(max-width: 760px)').matches) {
  rail.setVisible('accessory', false);
  rail.open('shape');
}

/** My model's file: on the rail whatever is on the stage. */
const uploadRow = controlsOf.model.model!;

/** The limits each accessory's controls follow: set before any sync, so the sync clamps to them. */
function applyBounds() {
  acc().bounds?.(controlsOf[accessoryId], state(), roomNow());
}

/** Put the settings into every control and keep only what the controls can show: Load, Reset, a
 *  ready-made, undo and every change that moves a limit end here. */
function showSettings() {
  const a = acc();
  applyBounds();
  // Each accessory's rows, hidden for the others: a stop with nothing left leaves the rail.
  for (const other of ACCESSORIES) {
    for (const row of Object.values(controlsOf[other.id])) row.hidden = other !== a && row !== uploadRow;
  }
  uploadRow.setValue(states.model.model);
  a.refine?.(controlsOf[a.id], state());
  // Picked on the back and slid, or (the Hook) counted: only the rows that apply show.
  const picked = pickableNow();
  hanging.hang.hidden = !!a.hooksOnly?.(state());
  hanging.hangCount.hidden = picked;
  hanging.moveAcross.hidden = !picked;
  hanging.moveUp.hidden = !picked;
  pickTag.hidden = !picked;
  pickHint.hidden = !picked;
  pickHint.textContent = `On the model, click a see-through ${state().hang === 'hooks' ? 'hook' : 'clip'} to add it, or a solid one to remove it.`;
  pickTag.set({ label: state().hangAt ? 'Yours' : 'Auto', local: !!state().hangAt });
  syncControls(state(), controlsOf[a.id]);
  syncControls(state(), hanging);
  syncControls(bin(), sharedControls);
  rail.refresh();
  insideNow()?.paint();
  // A change that makes the hooks counted (a shelf made flat) ends picking.
  followPicking();
}

/** Which setting each size line changes when pressed. */
const sizesOf = (a: Accessory, s: unknown): Sizes<any> => (typeof a.sizes === 'function' ? a.sizes(s) : a.sizes);

/** A size line pressed on the stage: a box to type the new size in, where it was pressed. It comes
 *  back through the one state path, so the slider's limits hold it. */
function typeSize(axis: Axis3, host: HTMLElement, at: readonly [number, number]) {
  const line = sizesOf(acc(), state())[axis];
  if (!line) return;
  stageValueBox({
    host, at, label: line.name, value: state()[line.key], unit: 'mm',
    onCommit: (v) => {
      state()[line.key] = v;
      showSettings();
      // Held at the end of its slider's range: said, as the slider's own box says it.
      const range = (controlsOf[accessoryId][line.key] as Partial<SliderRowHandle> | undefined)?.getBounds?.();
      if (range && (v < range.min || v > range.max)) saysLimit(line.name)(state()[line.key], v);
      triggerRebuild();
      history.commit();
    },
  });
}

// ---------------------------------------------------------------------------
// 4. RIGHT PANEL AND PICTURES — the ready-mades of what is on the stage, on top where a choice on
//    the left is answered; Popular, always the same, under them; and the accessories' own pictures.
//    A ready-made sets what it is made of; the colour, the walls and how it hangs stay the
//    customer's. Every picture is the engine's own build: the part alone, no board, so it fills
//    a small tile. Every setting is on the left rail.
// ---------------------------------------------------------------------------
const readySlot = el('div');
let readyPainted = false;
let readyTimer = 0;
let readyGrid: ReturnType<typeof sampleGrid> | null = null;
let accessoryGrids: ReturnType<typeof sampleGrid>[] = [];
/** The newest paint: one overtaken by a newer accessory or colour stops there. */
let paintToken = 0;
/** The accessories' and Popular's pictures, by what moves them: the colour, and the theme (a picture
 *  carries the stage's background). */
const tilePictures = new Map<string, string>();
const pictureKey = (id: string, colour: string) => `${id} ${colour} ${document.documentElement.getAttribute('data-theme') ?? ''}`;

/** The board as the screen draws it. On the light theme its own off-white is the stage's colour, so
 *  there it takes the theme's line colour and still reads as a board. */
function boardShown(board: MeshOut): MeshOut {
  if (document.documentElement.getAttribute('data-theme') !== 'light') return board;
  const c = themeColorHex('--line', 0xcfd7e4);
  return { ...board, color: [(c >> 16) & 255, (c >> 8) & 255, c & 255] };
}

/** A picture of a build: on its piece of board, or alone and side on when it lies down to print,
 *  where its shape can be seen at that size. */
const pictureOf = (result: BuildResult, edge = 240) =>
  (result.hung
    ? viewer.renderThumbnail(edge, result.hung.map(toViewer), { direction: SIDE_ON, tight: true })
    : viewer.renderThumbnail(edge, [...result.parts, ...(result.board ? [boardShown(result.board)] : [])].map(toViewer), { direction: LOOK })) ?? '';

/** A ready-made's picture: the part with what it holds, no board, so both fill a small tile. */
const readyPictureOf = (result: BuildResult) =>
  (result.hung ? pictureOf(result) : viewer.renderThumbnail(240, [...result.parts, ...(result.item ?? [])].map(toViewer), { direction: LOOK, tight: true })) ?? '';

/** Popular: ready-mades of every accessory, a press from anywhere. */
const popular = POPULAR_READY.map(({ accessory, ready }) => ({ key: `${accessory}/${ready}`, a: accessoryById(accessory), r: accessoryById(accessory).ready.find((x) => x.id === ready)! }));
const popularGrid = sampleGrid({
  heading: 'Popular',
  items: popular.map(({ key, r }) => ({ id: key, label: r.name, src: '' })),
  onPick: (item) => {
    const { a, r } = popular.find((x) => x.key === item.id)!;
    if (a.id !== accessoryId) {
      accessoryId = a.id;
      followAccessory();
    }
    useReady(r.id);
  },
});
/** Mark the ready-made on the stage, wherever it shows; '' for none. */
function markReady(id: string) {
  readyGrid?.setSelected(id);
  popularGrid.setSelected(id && `${accessoryId}/${id}`);
}

/** The accessories by name, at once: each picture follows as it is built (`paintReady`). */
function showAccessories() {
  const colour = bin().bodyColor;
  const tile = (x: Accessory) => tilePictures.get(pictureKey(x.id, colour)) ?? '';
  accessoryGrids = GROUPS.flatMap((group) => {
    const members = ACCESSORIES.filter((x) => x.group === group);
    if (!members.length) return [];
    return [sampleGrid({
      heading: group,
      items: members.map((x) => ({ id: x.id, label: x.name, src: tile(x) })),
      onPick: (item) => setAccessory(item.id as AccessoryId),
    })];
  });
  accessorySlot.replaceChildren(...accessoryGrids);
  // On a phone: one row of the same pictures that scrolls sideways, whatever is on the stage.
  const phoneRow = sampleGrid({
    heading: 'What are you making?',
    items: ACCESSORIES.filter((x) => x.group).map((x) => ({ id: x.id, label: x.name, src: tile(x) })),
    onPick: (item) => setAccessory(item.id as AccessoryId),
    row: true,
  });
  accessoryGrids.push(phoneRow);
  phoneAccessorySlot.replaceChildren(phoneRow, uploadCta({ label: 'Upload my model', icon: ICONS.upload, accept: modelUpload.accept, onFiles: (files) => modelUpload.take(files) }));
  for (const grid of accessoryGrids) grid.setSelected(accessoryId);
}

/** Which accessory's ready-mades the right panel holds. */
let readyFor: AccessoryId | null = null;
/** The ready-mades of what is on the stage, by name, at once. Kept while it stays on the stage, so a
 *  new colour swaps each picture in place rather than blanking them all. */
function showReadyNames() {
  const a = acc();
  if (readyFor === a.id) return;
  readyFor = a.id;
  if (a.ready.length) {
    readyGrid = sampleGrid({
      heading: a.readyHeading,
      items: a.ready.map((r) => ({ id: r.id, label: r.name, src: '' })),
      onPick: (item) => useReady(item.id!),
    });
    readySlot.replaceChildren(readyGrid);
  } else {
    readyGrid = null;
    readySlot.replaceChildren();
  }
}

/** Every picture the panels show, built one at a time behind the part on the stage: the accessories
 *  (the first thing read, and kept once made), the ready-mades of what is on the stage, then
 *  Popular. Each goes on its tile as it comes. */
async function paintReady() {
  readyPainted = true;
  const token = ++paintToken;
  const a = acc();
  showReadyNames();
  const grid = readyGrid;
  // Colour is the one setting that moves Popular's and the accessories' pictures.
  const colour = bin().bodyColor;
  const tile = async (id: string, x: Accessory, s: unknown) => {
    const key = pictureKey(id, colour);
    if (!tilePictures.has(key)) {
      const result = await buildOn(x.spec(s, { bodyColor: colour, fit: DEFAULT_SETTINGS.fit, boardThickness: DEFAULT_SETTINGS.boardThickness, supports: DEFAULT_SETTINGS.supports }, true));
      if (token !== paintToken) return null;
      tilePictures.set(key, readyPictureOf(result));
    }
    return tilePictures.get(key)!;
  };
  for (const other of ACCESSORIES.filter((x) => x.group)) {
    const src = await tile(other.id, other, other.defaults);
    if (src === null) return;
    for (const g of accessoryGrids) g.setPicture(other.id, src);
  }
  for (const r of a.ready) {
    const result = await buildOn(a.spec({ ...state(), ...r.settings }, shared(), true));
    if (token !== paintToken) return;
    grid?.setPicture(r.id, readyPictureOf(result));
  }
  for (const { key, a: x, r } of popular) {
    const src = await tile(key, x, { ...x.defaults, ...r.settings });
    if (src === null) return;
    popularGrid.setPicture(key, src);
  }
}
function paintReadySoon() {
  clearTimeout(readyTimer);
  readyTimer = window.setTimeout(() => void paintReady(), 400);
}
function useReady(id: string) {
  const a = acc();
  const r = a.ready.find((x) => x.id === id);
  if (!r) return;
  states[a.id] = { ...state(), ...r.settings };
  insideNow()?.clearPick();
  showSettings();
  insideNow()?.pickDefault();
  triggerRebuild(true);
  markReady(id);
}

/** Make something else. Your work on the one you leave is kept for the visit, and a press of undo
 *  comes back to it. */
function setAccessory(next: AccessoryId) {
  const change = accessoryById(next).asPictured?.(states[next]);
  if (next === accessoryId && !change) return;
  if (change) states[next] = { ...states[next], ...change };
  accessoryId = next;
  followAccessory();
  showSettings();
  triggerRebuild(true);
  history.commit();
}

/** Everything that follows from which accessory is on the stage. Every path that changes it (a
 *  press, undo, Load) comes through here. */
function followAccessory() {
  const a = acc();
  endPartPick(null);
  if (!a.inside && view === 'inside') showView('3d');
  viewBar.setModeVisible('inside', !!a.inside);
  for (const v of Object.values(insideViews)) if (v !== insideNow()) v!.clearPick();
  for (const grid of accessoryGrids) grid.setSelected(a.id);
  reset.setLabel(`Reset this ${a.word}`);
  showReadyNames();
  markReady('');
  clearTimeout(readyTimer);
  void paintReady();
  followPicking();
}

// ---------------------------------------------------------------------------
// 5. CHROME — the header, Reset, the credit strip, and the export/save/load/help footer.
// ---------------------------------------------------------------------------
const header = generatorHeader({ title: 'Pegboard Studio', hideCredit: true });

const reset = button({
  label: 'Reset this bin',
  icon: ICONS.rotateLeft,
  emphasis: 'secondary',
  onClick: () => {
    const keeps = Object.fromEntries((acc().resetKeeps ?? []).map((k) => [k, state()[k]]));
    states[accessoryId] = { ...acc().defaults, ...keeps };
    insideNow()?.clearPick();
    showSettings();
    insideNow()?.pickDefault();
    markReady('');
    triggerRebuild(true);
  },
});

/** The words of the file's provenance mark (invariant #2): the 3MF's and the OBJ's. */
const PROVENANCE = { title: 'Pegboard Studio', generator: 'pegboard', application: 'Vostok Labs Pegboard Studio', buildId: import.meta.env.VITE_BUILD_ID };

/** The covert mark's seed: the app's own, and the build's secret. */
const MARK_SEEDS = [FILE_MARK_SEED, markSeed()].filter(Boolean).join('|');

/** The covert mark (invariant #2) on the file's meshes, never the screen's: one void 0.01 mm
 *  across deep in the thickest plastic, and the V in the triangles of the face on the bed
 *  (`markExport`, in the worker). The meshes go there as copies: the preview keeps its own. */
async function withMark(parts: ExportPart[]): Promise<ExportPart[]> {
  const r = (await worker.call({ kind: 'mark', seed: MARK_SEEDS, meshes: parts.map((p) => ({ vertProperties: p.positions, triVerts: p.indices })) })) as MarkAnswer;
  return parts.map((p, i) => ({ ...p, positions: r.meshes[i]!.vertProperties, indices: r.meshes[i]!.triVerts }));
}

/** The glue, as the shelf's `exportToHost` takes it. Outside MakerLab these are the stand-in's
 *  no-ops, and `MAKERLAB` keeps the call from ever being made. */
const HOST: HostLink<HostModelExportOptions> = {
  isEmbedded, isReady, can, needsUpdate, isCancelled: isExportCancelled, hostToast: sdkToast,
  connect: () => initMakerlab(),
  send: (options) => sdkExport(options),
};

/** Inside MakerLab the model goes to the host, which makes the 3MF from it and asks which printer:
 *  OBJ text with the provenance mark in its header and a material a colour, and the part as the
 *  stage shows it for its picture. There is no download there, and no licence window. */
async function sendToMakerlab(built: Built, parts: ExportPart[]) {
  const a = accessoryById(built.accessory);
  await exportToHost(
    HOST,
    { status: (text, kind) => status.set(text, kind), toast: (text, kind) => toast(text, { kind }) },
    async () => {
      const { obj, mtl } = buildObjMtl(parts, { provenance: PROVENANCE });
      const needsSupports = built.result.report.supports;
      const supportsOn = needsSupports && built.shared.supports;
      const supports = supportsOn ? ` Supports${supportedFor(built.result.report)} are on in the file.` : needsSupports ? ` It needs supports${supportedFor(built.result.report)}: turn them on in the slicer.` : ' No supports needed.';
      return modelExport({
        fileName: a.file.replace(/\.3mf$/i, '.obj'),
        obj,
        mtl,
        coverImage: pictureOf(built.result, 720) || BLANK_COVER,
        description: `${a.name}, made with Pegboard Studio. Print with a 0.4 mm nozzle and 0.2 mm layers.${supports}`,
        printConfig: { layerHeight: '0.2', ...(supportsOn ? HOST_SUPPORTS_ON : {}) },
      });
    },
    { what: 'the model' },
  );
}

const footer = sidebarFooter({
  // Inside MakerLab the label starts with "Export", which the kit passes through untouched: the
  // file goes to MakerLab, not to Downloads.
  formats: [{ id: '3mf', label: MAKERLAB ? 'Export 3MF' : '3MF' }],
  onExport: async (format) => {
    if (format !== '3mf') throw new Error('Unknown format: ' + format);
    // The build on the screen; refused, in the problem's own words, while an error stands.
    const built = await loop.settled();
    const parts = await withMark(built.result.parts.map((m) => exportPartOf(m, { name: m.name, color: m.color })));
    if (MAKERLAB) return sendToMakerlab(built, parts);
    downloadThreeMF(
      parts,
      {
        ...PROVENANCE,
        plateSize: plateSize(loadPlateChoice()),
        sourceModel: accessoryById(built.accessory).sourceModel?.(built.s),
        ...(built.result.report.supports && built.shared.supports ? { process: SUPPORTS_ON } : {}),
      },
      accessoryById(built.accessory).file,
    );
    // Full modal on the first download, corner reminder after (invariant #3).
    licenseAfterExport({ lifetimeHref: BRAND.urls.pegboardLifetimeLicence });
  },
  // Save and Load are here in every build. Inside MakerLab too: the project file is a plain
  // download and a file picker, neither of them an export.
  onSave: () => {
    downloadFile(JSON.stringify(markProject(PROJECT_FILE, toProject(accessoryId, states)), null, 2), 'pegboard-project.json', 'application/json');
    // The download itself says nothing here. A model of the customer's own is not in the file.
    toast(modelFile(states.model.model) ? 'Project saved. Your model file is not in it: keep that file too.' : 'Project saved.');
  },
  onLoad: (file?: File) =>
    file &&
    readProjectFile(file, (data) => {
      ({ id: accessoryId, states } = fromProject(data));
      for (const v of Object.values(insideViews)) v!.clearPick();
      followAccessory();
      showSettings();
      insideNow()?.pickDefault();
      markReady('');
      triggerRebuild(true);
      // A loaded project starts a history of its own.
      history.reset();
      // It names a model that is not here: the sample stands in, and a line says what to do.
      if (accessoryId === 'model' && states.model.model !== SAMPLE && !modelFile(states.model.model)) toast('Upload your model again: the project file does not hold it.');
    }, PROJECT_FILE),
  onHelp: () =>
    dialog({
      title: 'Pegboard Studio help',
      content: `${BRAND.pegboard.subtitle} Pick what you are making on the left, then a ready-made on the right or set your own, one category at a time. To put hooks on a model of yours, open My model. ${MAKERLAB ? 'Export 3MF sends it to MakerLab, which makes the file for your printer.' : 'Download 3MF gives a file for your slicer.'} A part that needs supports has them turned on in the file, unless you switch Print with supports off under Hanging. ${BRAND.pegboard.disclaimer}`,
      actions: [{ label: 'Got it', primary: true }],
    }),
  themeStorageKey: 'pegboard-theme',
});

// ---------------------------------------------------------------------------
// 6. STAGE — the part hanging on a piece of board, and its overlays.
// ---------------------------------------------------------------------------
// Every error and warning on the status line, each on a line of its own (invariant 13).
const status = stageStatus('Building…', { every: true });
const stageCanvas = el('div', { className: 'pe-stage-canvas' });
const HINTS: Record<StageView, string> = {
  '3d': 'Hold left click to rotate, right click to pan, scroll to zoom.',
  inside: 'Drag a line to resize. Press + to add a column or row.',
  plate: 'Hold left click to rotate, right click to pan, scroll to zoom.',
};
/** While the sizes are drawn: they can be pressed, which nothing else says. */
const SIZES_HINT = 'Drag to turn, scroll to zoom. Press a size to type it.';
const hint = el('p', { className: 'vl-stage__hint', text: HINTS['3d'] });

// Undo: every setting is in one step, a slider drag or a divider drag is one step, and a step
// comes back through the one state path. Its buttons sit at the foot of the settings, beside
// Reset, where the clicker keeps them; its keys work anywhere.
const historyRow = historyControls({ onUndo: () => history.undo(), onRedo: () => history.redo() });
const history = undoHistory({
  snapshot: () => JSON.stringify(toProject(accessoryId, states)),
  apply: (snap) => {
    const had = insideNow()?.picked() ?? null;
    const was = accessoryId;
    ({ id: accessoryId, states } = fromProject(JSON.parse(snap)));
    if (accessoryId !== was) followAccessory();
    showSettings();
    // The step took the picked section away: the rail keeps a section's controls showing.
    if (had !== null && (insideNow()?.picked() ?? null) === null) insideNow()?.pickDefault();
    markReady('');
    triggerRebuild(accessoryId !== was);
  },
  onState: (s) => historyRow.setState(s),
  keys: true,
});

const viewBar = previewBar<StageView>({
  label: 'View',
  modes: {
    label: 'What the stage shows',
    options: [{ value: '3d', label: '3D' }, { value: 'inside', label: 'Inside' }, { value: 'plate', label: 'Plate' }],
    value: '3d',
    onChange: (v) => showView(v),
  },
});
// The switches are a bar of their own: on a phone it wraps under the views, clear of the plate
// picker and the zoom tools in the top right corner.
const switchBar = previewBar({
  label: 'Show',
  toggles: [
    {
      id: 'sizes', label: 'Sizes', pressed: showSizes, title: 'The sizes, drawn on the part.',
      onToggle: (on) => {
        showSizes = on;
        remember.set('pegboard-sizes', on ? 'on' : 'off');
        paintArrows();
        paintHint();
        insideNow()?.paint();
      },
    },
    {
      id: 'board', label: 'Board', pressed: showBoard, title: 'The piece of board it hangs on.',
      onToggle: (on) => {
        showBoard = on;
        remember.set('pegboard-board', on ? 'on' : 'off');
        showParts(false);
      },
    },
  ],
});
const tools = stageTools([stageRow([viewBar.root, switchBar.root])]);
tools.classList.add('pe-tools');

/** The build on screen, for the views that show it differently without building it again. */
let onScreen: BuildResult | null = null;
/** Which scene the viewer holds: the part on its board, or the part on the plate. */
let scene: '3d' | 'plate' = '3d';
/** Put the build on the stage as the view shows it: on the board in 3D (the board when it is
 *  on), alone on the plate as it prints in Plate. `frame` re-frames it: only for a new view or a
 *  new subject, never for a changed value. */
function showParts(frame: boolean) {
  if (!onScreen) return;
  pickable = null;
  if (scene === '3d' && picking && onScreen.bare && onScreen.ghost) {
    // Picking: the body without its mounts, each mount a part of its own, and a see-through one
    // at every free spot, so a press says which.
    const r = onScreen.report, ghost = onScreen.ghost;
    const mounts = r.hangers.map((c) => mountPart(ghost, c, 1));
    const spots = r.spots.map((c) => mountPart({ ...ghost, color: tint(ghost.color) }, c, 0.45));
    pickable = { mounts: 1, spots: 1 + mounts.length, hangers: r.hangers, free: r.spots };
    viewer.setParts([toViewer(onScreen.bare), ...mounts, ...spots], frame);
  } else {
    // The board is left out while a press is waited for on the part: it would be in the way.
    const board = scene === '3d' && showBoard && !partPick && onScreen.board ? [boardShown(onScreen.board)] : [];
    // Hanging on the board in 3D, and as it prints on the plate.
    const body = scene === '3d' ? (onScreen.hung ?? onScreen.parts) : onScreen.parts;
    // What it holds, see-through, on the board only: it is never in the file.
    const held = scene === '3d' ? (onScreen.item ?? []).map((m) => ({ ...toViewer(m), opacity: 0.5 })) : [];
    viewer.setParts([...body, ...board].map(toViewer).concat(held), frame);
  }
  if (frame) (scene === '3d' ? (picking ? faceTheBack : faceTheFront) : framePlate)();
}

/** A free spot's colour: the part's, half way to white, so it reads against the part behind it. */
const tint = (c: [number, number, number]): [number, number, number] => [0, 1, 2].map((i) => Math.round(c[i]! + (255 - c[i]!) * 0.55)) as [number, number, number];

/** One mount, moved to a spot of the back: the worker's mount at (0, 0) carried there. */
function mountPart(m: MeshOut, at: Clip, opacity: number): ViewerPart {
  const positions = new Float32Array(m.vertProperties);
  for (let i = 0; i < positions.length; i += m.numProp) {
    positions[i] = positions[i]! + at.u;
    positions[i + 2] = positions[i + 2]! + at.v;
  }
  return { name: m.name, positions, indices: m.triVerts, color: m.color, stride: m.numProp, ...(opacity < 1 ? { opacity } : {}) };
}

// ---------------------------------------------------------------------------
// Picking hooks on the back: while the Hooks stop is open on the 3D view, the part turns round to
// its back, every free spot shows a see-through hook, and a press adds it or takes a solid one away.
// The first press on an Auto part makes the engine's hooks the customer's own, then changes one.
// ---------------------------------------------------------------------------
function followPicking() {
  if (!stageReady) return;
  const next = rail.getValue() === 'hooks' && view === '3d' && pickableNow() && !partPick;
  if (next === picking) return;
  picking = next;
  paintSwitches();
  // Turned round to its back, or to its front again, framed afresh: the board comes and goes.
  showParts(view === '3d');
  paintHint();
}

const spotKey = (c: Clip) => `${Math.round(c.u * 1000)},${Math.round(c.v * 1000)}`;
/** The hooks as the customer has them, before the slide: theirs, or the engine's on the stage. */
function picksNow(): Clip[] {
  const own = state().hangAt as Clip[] | null;
  if (own) return own;
  const b = shownBuild;
  if (!b) return [];
  return b.result.report.hangers.map((c) => ({ u: c.u - (b.s.moveAcross ?? 0), v: c.v - (b.s.moveUp ?? 0) }));
}
/** A press on a spot of the stage's build, as a hook before the slide that build was made with. */
function unslid(c: Clip): Clip {
  const s = shownBuild?.s ?? {};
  return { u: c.u - (s.moveAcross ?? 0), v: c.v - (s.moveUp ?? 0) };
}
function setPicks(next: Clip[]) {
  state().hangAt = next;
  showSettings();
  triggerRebuild();
  history.commit();
}

// ---------------------------------------------------------------------------
// A press on the part, asked for by an accessory (My model: which side goes on the board).
// ---------------------------------------------------------------------------
function startPartPick(prompt: string, done: (at: [number, number, number] | null) => void) {
  endPartPick(null);
  if (view !== '3d') showView('3d');
  partPick = { prompt, done };
  followPicking();
  paintSwitches();
  showParts(false);
  paintHint();
}
function endPartPick(at: [number, number, number] | null) {
  const was = partPick;
  if (!was) return;
  partPick = null;
  paintSwitches();
  showParts(false);
  paintHint();
  followPicking();
  was.done(at);
}

/** The Board switch is for the 3D view, while the board is drawn there. */
function paintSwitches() {
  switchBar.setToggleVisible('board', view === '3d' && !picking && !partPick);
}

/** Show the part in 3D, its sections from above, or on the build plate. Only a press changes it,
 *  never a setting. */
function showView(next: StageView) {
  view = next;
  viewBar.setValue(next);
  const inside = insideNow();
  for (const v of Object.values(insideViews)) v!.root.hidden = next !== 'inside' || v !== inside;
  viewer.setPlateVisible(next === 'plate');
  if (platePicker) platePicker.root.hidden = next === 'inside';
  // A pick is a thing of the Inside view: elsewhere the steppers are the whole box's again.
  if (next !== 'inside') inside?.clearPick();
  // Between 3D and Plate the scene changes (the board, the plate): frame it afresh.
  if (next !== 'inside' && next !== scene) {
    scene = next;
    showParts(true);
  }
  inside?.paint();
  // Inside opens with a section picked and its controls in front.
  if (next === 'inside' && inside) {
    if (inside.picked() === null) inside.pickDefault();
    rail.open('sections');
  }
  // Leaving the 3D view drops a press waited for on the part.
  if (next !== '3d') endPartPick(null);
  followPicking();
  paintSwitches();
  paintArrows();
  paintHint();
  inside?.repaint();
}

function paintHint() {
  const one = state().hang === 'hooks' ? 'hook' : 'clip';
  const sized = showSizes && view !== 'inside' && !!shownBuild && !!accessoryById(shownBuild.accessory).arrows(shownBuild, scene);
  hint.textContent = partPick ? partPick.prompt : picking ? `Click a see-through ${one} to add it, a solid one to remove it.` : sized ? SIZES_HINT : HINTS[view];
  hint.hidden = !partPick && !picking && view === 'inside' && !!insideNow()?.hintSeen();
}

/** The accessory's own sizes, drawn over the 3D and Plate views while Sizes is on. Press one to type
 *  a new size. */
function paintArrows() {
  if (!arrows) return;
  const b = shownBuild;
  if (!b || !showSizes || view === 'inside') return arrows.set(null);
  const a = accessoryById(b.accessory);
  const set = a.arrows(b, scene);
  if (!set) return arrows.set(null);
  // Only a size that can be typed takes a press.
  const sizes = sizesOf(a, b.s);
  const readOnly = (['x', 'y', 'z'] as Axis3[]).filter((axis) => set.labels[axis] && !sizes[axis]);
  // A turned box's Height runs nearly toward the camera: still worth saying.
  arrows.set({ ...set, readOnly, onPress: (axis, at) => typeSize(axis as Axis3, stageCanvas, at), shortest: 18 });
}

// ---------------------------------------------------------------------------
// 7. ASSEMBLE
// ---------------------------------------------------------------------------
/** Inside MakerLab, the licence button the glue offers, above the rail where it is always seen;
 *  nothing anywhere else (`licenceButton` is null in the stand-in). */
const licence = MAKERLAB ? licenceButton() : null;

const shell = appShell({
  // Inside MakerLab the host owns the way out: no top bar of links.
  topbar: MAKERLAB ? undefined : topbarLinks({
    themeToggle: false,
    // Sold on Buy Me a Coffee; the terms match the licence document the buyer receives.
    lifetimeLicence: {
      product: 'Pegboard Studio',
      href: BRAND.urls.pegboardLifetimeLicence,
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
    header: licence ? [header, licence] : [header],
    scroll: [rail],
    footer: [buttonRow(historyRow, reset)],
    credit: panelCredit({ title: 'Pegboard Studio', hostOwnsLinks: MAKERLAB, updates: { entries: CHANGELOG, title: 'Updates' } }),
  },
  stage: [stageCanvas, ...Object.values(insideViews).map((v) => v!.root), tools, status.root, hint],
  right: {
    scroll: [phoneAccessorySlot, readySlot, popularGrid],
    footer: [footer],
  },
});

document.getElementById('app')!.append(shell.root);

const viewer = createViewer(stageCanvas, { frame: { fill: 0.6 } });
// The part hangs on a piece of board, which reaches below the bed: the plate model stays out of the
// way, and the plate check is on the status line.
viewer.setPlateVisible(false);

/** Looking at the part's front from a little to its right and above: the viewer's own three-quarter
 *  angle looks along the board, so it reads side-on. Used whenever the scene is framed afresh, never
 *  on an ordinary rebuild (nothing jumps). */
function faceTheFront() {
  faceFrom(acc().look ?? LOOK);
}
/** Looking at the part's back from behind the board, a little to its right and above: where its
 *  hooks are picked. */
function faceTheBack() {
  faceFrom(LOOK_BACK);
}
function faceFrom([x, y, z]: [number, number, number]) {
  const target = viewer.controls.target;
  const dist = viewer.camera.position.distanceTo(target);
  const len = Math.hypot(x, y, z);
  viewer.camera.position.set(target.x + (x / len) * dist, target.y + (y / len) * dist, target.z + (z / len) * dist);
  viewer.controls.update();
}
// A new printer moves the size limits (bounds), so the settings are shown again.
/** The whole plate in view, from where the camera already looks: the Plate view is for seeing how
 *  the part sits on it, so it frames the plate rather than the part. */
function framePlate() {
  const [pw, pd] = plateSize(loadPlateChoice());
  const target = viewer.controls.target;
  const out = viewer.camera.position.clone().sub(target).normalize();
  const halfFov = Math.atan(Math.tan((viewer.camera.fov * Math.PI) / 360) * Math.min(1, viewer.camera.aspect));
  viewer.camera.position.copy(target).addScaledVector(out, (0.6 * Math.hypot(pw, pd)) / Math.tan(halfFov));
  viewer.controls.update();
}
platePicker = mountPlatePicker(shell.stage, viewer, () => {
  showSettings();
  triggerRebuild();
  if (scene === 'plate') framePlate();
});
// Drawn over the canvas, never into it: no picture taken of the stage carries them.
arrows = sizeArrows(viewer);
stageReady = true;

// A new theme: the board is drawn for it, and every picture carries the stage's background.
new MutationObserver(() => {
  showParts(false);
  paintReadySoon();
}).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

// A press on the stage: a free spot adds a hook, a built one takes it away, while picking; the part
// itself, while an accessory waits for a press on it.
viewer.onPartPick((index, e) => {
  if (partPick) {
    viewer.clearHighlight();
    endPartPick(index === null ? null : viewer.pickPoint(e.clientX, e.clientY));
    return;
  }
  if (!picking || !pickable || index === null) return;
  viewer.clearHighlight();
  const p = pickable;
  if (index >= p.spots) {
    const spot = p.free[index - p.spots];
    if (spot) setPicks([...picksNow(), unslid(spot)]);
  } else if (index >= p.mounts) {
    const mount = p.hangers[index - p.mounts];
    if (mount) {
      const gone = spotKey(unslid(mount));
      setPicks(picksNow().filter((c) => spotKey(c) !== gone));
    }
  }
});

showSettings();
history.reset();
showView('3d');
showAccessories();
showReadyNames();
triggerRebuild(true);

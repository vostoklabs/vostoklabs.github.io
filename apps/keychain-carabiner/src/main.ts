import '@vostok/ui-kit/styles.css';
import '@vostok/plates/plates.css';
import './style.css';

import {
  appShell, topbarLinks, generatorHeader, panelCredit, settingsRail, section, sampleGrid, qualityCallout,
  sliderRow, stepperRow, segmentedControl, toggleSwitch, filamentRow, thumbGrid, thumbTile,
  sidebarFooter, button, buttonRow, historyControls, undoHistory,
  previewBar, stageTools, stageRow, stageStatus, busyChip,
  buildLoop, workerClient, syncControls,
  toast, dialog, licenseAfterExport, el, readParamsFromHash, readProjectFile, markProject, ICONS,
  type Diagnostic, type ProjectShape, type ThumbTileHandle,
} from '@vostok/ui-kit';
import { createViewer } from '@vostok/viewer';
import { mountPlatePicker, plateSize, loadPlateChoice } from '@vostok/plates';
import { downloadFile, downloadThreeMF, type ExportPart } from '@vostok/export';
import {
  DEFAULT_SETTINGS, coerceSettings, hexToRgb, rgbToHex,
  type SetSettings, type RGB, type Attach, type CharmFill, type CharmIconStyle, type CharmMount, type ChainMode,
  type EdgeStyle, type GateFit, type PipAspect, type PipRoot,
} from './state';
import type { BuildResult } from './geometry/buildSet';
import type { BuildParams, PartMesh } from './types';
import { allShapes, geomOf, hasShape, loadSvgShapes, shapeById, thumbOf } from './shapes';
import { centroid, frameAt, radialAt, tAtAngle } from './shapes/ring';
import { symbolContours, symbolExists, symbolPicker } from './symbols';
import { PIP_BAR, PIP_SIZE, fitPip, presetSettings } from './pipFit';
import { PRESETS } from './presets';
import { dangle } from './dangle';
import { diagnose } from './diagnose';
import { CHANGELOG } from './changelog';

/*
  Keychain Carabiner: a hook and a chain to hang something on, and a charm if one is wanted.

    - every shape is a silhouette the geometry turns into a band, so the tiles are drawn from the
      same points the model is built from;
    - the symbol on the hook is placed by dragging it on the model. While the pointer is down the
      mesh slides; the rebuild happens once, on release;
    - two views of the same parts: the set hanging as worn, and the print layout;
    - the geometry (`src/geometry/`, `src/shapes/`) imports nothing from this file, so it can be
      lifted into another host as a unit.
*/

/** Every project saved carries the hook's shape and size, so a file without them, or one another
 *  generator saved, is refused on Load. */
const PROJECT_FILE: ProjectShape = { app: 'keychain-carabiner', keys: ['hookShape', 'hookSize'] };

let settings: SetSettings = { ...DEFAULT_SETTINGS };

type View = 'assembled' | 'print';
let view = 'assembled' as View;

// ---------------------------------------------------------------------------
// 1. BUILD: the outlines are gathered here, and the solids are made in the worker.
// ---------------------------------------------------------------------------

/** A build with what it has to say. */
interface Built extends BuildResult {
  diagnostics: Diagnostic[];
}

const worker = workerClient<BuildParams, BuildResult>(
  () => new Worker(new URL('./workers/geometry.worker.ts', import.meta.url), { type: 'module' }),
);

/** The SVG shapes are fetched, so they arrive a moment after the page. They join the pickers then. */
const seasonalShapes = loadSvgShapes(`${import.meta.env.BASE_URL}assets/shapes/`).then(({ added, issues }) => {
  for (const issue of issues) console.warn(`[shapes] ${issue}`);
  if (issues.length) toast('The seasonal shapes did not load. Reload the page to try again.', { kind: 'warn' });
  if (added.length) for (const picker of shapePickers) picker.draw();
});

const shapesThere = (s: SetSettings) => [s.hookShape, s.linkShape, s.charmShape].every(hasShape);

async function buildOf(s: SetSettings): Promise<BuildResult> {
  const [iconContours, charmIconContours] = await Promise.all([symbolContours(s.icon), symbolContours(s.charmIcon)]);
  return worker.call({
    ...s,
    hookGeom: geomOf(s.hookShape),
    linkGeom: geomOf(s.linkShape),
    charmGeom: geomOf(s.charmShape),
    iconContours,
    charmIconContours,
    plate: plateSize(loadPlateChoice()),
  });
}

async function runBuild(): Promise<Built> {
  const s = { ...settings };
  // A design can name a shape that is still on its way.
  if (!shapesThere(s)) await seasonalShapes;
  const built = await buildOf(s);
  const lostSymbol = !symbolExists(s.icon) || (s.charm && s.charmFill === 'solid' && !symbolExists(s.charmIcon));
  return { ...built, diagnostics: diagnose(built.warnings, !shapesThere(s), lostSymbol) };
}

/** The last build that worked: what is on the stage. */
let onStage: Built | null = null;
/** The next build shows a new model (first build, Load, Reset, a ready-made set), so the camera frames it. */
let refitNext = false;

// Export awaits `loop.settled()`: the build of what the controls show now, never just the last one
// to finish, and refused when that build failed or carries an error.
const loop = buildLoop<Built>({
  run: runBuild,
  debounceMs: 90,
  diagnose: (built) => built.diagnostics,
  onStart: () => busy.show(),
  onIdle: () => busy.hide(),
  onResult: (built) => {
    onStage = built;
    show(refitNext);
    refitNext = false;
    say();
    listParts(built.parts);
    void paintSets();
  },
  onError: (err) => {
    // A failed build must not leave the next slider move to jump the camera.
    refitNext = false;
    console.error(err);
    status.set(`Could not build the model: ${err.message}`, 'error');
  },
});

/** Every change to the model ends here: it rebuilds, and becomes one undo step once changes stop. */
function triggerRebuild(refit = false) {
  if (refit) refitNext = true;
  loop.request();
  history.note();
}

/** The status line: every problem, or the size of what will print. */
function say() {
  if (!onStage) return;
  const [w, d, h] = onStage.size;
  // A problem can run the width of the stage, where the hint is.
  stageHint.hidden = onStage.diagnostics.length > 0;
  status.setDiagnostics(onStage.diagnostics, `${w.toFixed(0)} × ${d.toFixed(0)} × ${h.toFixed(1)} mm on the plate`);
}

// ---------------------------------------------------------------------------
// 2. THE STAGE'S MODEL
// ---------------------------------------------------------------------------
type ColorKey = 'hookColor' | 'iconColor' | 'linkColor' | 'charmColor';

/** Which color a part wears, by its name. The swivel's ring is part of the hook. */
function colorKeyOf(name: string): ColorKey {
  if (name === 'Symbol' || name === 'Charm symbol') return 'iconColor';
  if (name.startsWith('Link') || name.startsWith('Connector')) return 'linkColor';
  return name === 'Charm' ? 'charmColor' : 'hookColor';
}
const colorOf = (s: SetSettings, name: string): RGB => s[s.oneColor ? 'hookColor' : colorKeyOf(name)];

/** The parts in the design's colors. Colors never reach the builder, so changing one costs no rebuild. */
const painted = (parts: readonly PartMesh[], s = settings): ExportPart[] =>
  parts.map((p) => ({ ...p, color: colorOf(s, p.name) }));

const shownParts = () => (view === 'print' ? onStage?.parts : onStage?.assembled) ?? [];

function applyColors() {
  shownParts().forEach((p, i) => viewer.setPartColor(i, colorOf(settings, p.name)));
  history.note();
}

type Vec3 = [number, number, number];

/** The hook's center in the view that is showing: the one point an edit must never move. */
function hookCenter({ hookFrame: f }: Built): Vec3 {
  const [x, y] = centroid(f.ring);
  return view === 'print'
    ? [x + f.printOffset[0], y + f.printOffset[1], 0]
    : [x + f.assembledOffset[0], -f.thick / 2, y + f.assembledOffset[1]];
}

/** Where the whole model has its center. The print layout stands on the plate instead. */
function modelCenter(parts: readonly PartMesh[]): Vec3 {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const { positions } of parts) {
    for (let i = 0; i < positions.length; i++) {
      lo[i % 3] = Math.min(lo[i % 3]!, positions[i]!);
      hi[i % 3] = Math.max(hi[i % 3]!, positions[i]!);
    }
  }
  return [(lo[0]! + hi[0]!) / 2, (lo[1]! + hi[1]!) / 2, view === 'print' ? 0 : (lo[2]! + hi[2]!) / 2];
}

/** Where the hook stands on the stage. Set when a model is framed or the view changes, with the
 *  whole model in the middle; every edit after that keeps the hook there. */
let hookAt: Vec3 | null = null;

function show(refit = false) {
  if (!onStage) return;
  const hook = hookCenter(onStage);
  if (refit || !hookAt) {
    const middle = modelCenter(shownParts());
    hookAt = [hook[0] - middle[0], hook[1] - middle[1], hook[2] - middle[2]];
  }
  viewer.setParts(painted(shownParts()), refit, [hook[0] - hookAt[0], hook[1] - hookAt[1], hook[2] - hookAt[2]]);
  swinging.reset(swing && view === 'assembled' ? onStage.chain : null);
}

function setView(next: View) {
  view = next;
  viewBar.setToggleVisible('swing', view === 'assembled');
  viewer.setPlateVisible(view === 'print');
  platePicker.root.hidden = view !== 'print';
  hookAt = null;
  // The other layout can be the larger one, and the viewer would step back for it: the camera is
  // the customer's, so it stays exactly where it is.
  const { camera, controls: orbit } = viewer;
  const at = camera.position.clone();
  const target = orbit.target.clone();
  show();
  camera.position.copy(at);
  orbit.target.copy(target);
}

// ---------------------------------------------------------------------------
// 3. SETTINGS (left panel). Every control is held by the name of its setting, so a loaded project
//    reaches all of them through `showSettings()`.
// ---------------------------------------------------------------------------

type NumberKey = { [K in keyof SetSettings]: SetSettings[K] extends number ? K : never }[keyof SetSettings];
/** A slider over one setting, in millimeters unless `more` says otherwise. */
const mmSlider = (key: NumberKey, label: string, min: number, max: number, step: number, more: { unit?: string; help?: string; onCommit?: () => void } = {}) =>
  sliderRow({
    label, min, max, step, unit: 'mm', ...more, value: settings[key], defaultValue: DEFAULT_SETTINGS[key],
    onInput: (v) => { settings[key] = v; triggerRebuild(); },
  });
/** A plus and minus over one setting that counts things. */
const countRow = (key: NumberKey, label: string, max: number, help?: string) =>
  stepperRow({
    label, min: 0, max, step: 1, help, value: settings[key], defaultValue: DEFAULT_SETTINGS[key],
    onInput: (v) => { settings[key] = v; applyVisibility(); triggerRebuild(); },
  });

const controls = {
  // Hook
  hookSize: mmSlider('hookSize', 'Size', 25, 70, 1, { help: 'The long side. Shop-bought clips are 35 to 46 mm.' }),
  hookBar: mmSlider('hookBar', 'Bar width', 2.5, 6, 0.1),
  hookThick: mmSlider('hookThick', 'Thickness', 3, 8, 0.5),
  gateFit: segmentedControl<GateFit>({
    label: 'Gate', value: settings.gateFit,
    help: 'Firm snaps shut the hardest. Pick Soft if your printer fuses the cut.',
    options: [{ value: 'soft', label: 'Soft' }, { value: 'normal', label: 'Normal' }, { value: 'firm', label: 'Firm' }],
    onChange: (v) => { settings.gateFit = v; triggerRebuild(); },
  }),

  // Symbol
  iconSize: mmSlider('iconSize', 'Size', 4, 20, 0.5),
  iconRaise: mmSlider('iconRaise', 'Raised by', 0, 4, 0.2, { help: 'At 0 the symbol is flush with the hook.' }),
  iconRotate: mmSlider('iconRotate', 'Turn', -180, 180, 5, { unit: '°' }),
  iconAngle: mmSlider('iconAngle', 'Around the hook', 0, 360, 1, { unit: '°' }),
  iconOffset: mmSlider('iconOffset', 'In or out', -6, 6, 0.5),

  // Chain
  mode: segmentedControl<ChainMode>({
    label: 'Links', value: settings.mode,
    help: 'Open links are threaded together by hand. Print in place links come off the plate already joined.',
    options: [{ value: 'open', label: 'Open' }, { value: 'pip', label: 'Print in place' }],
    onChange: (v) => { settings.mode = v; applyVisibility(); triggerRebuild(); },
  }),
  attach: segmentedControl<Attach>({
    label: 'Hangs from', value: settings.attach,
    help: 'The swivel turns. If your printer fuses it, pick the loop.',
    options: [{ value: 'swivel', label: 'Swivel' }, { value: 'loop', label: 'Loop' }, { value: 'none', label: 'The hook' }],
    onChange: setAttach,
  }),
  swivelStem: mmSlider('swivelStem', 'Swivel stem', 2.4, 6, 0.2, { help: 'The pin that holds the chain. A thicker one is stronger and needs a thicker hook.' }),
  loopBar: mmSlider('loopBar', 'Loop width', 1.5, 4, 0.1),
  linkCount: countRow('linkCount', 'How many', 12),
  linkSize: mmSlider('linkSize', 'Link size', 8, 40, 1),
  linkBar: mmSlider('linkBar', 'Link bar width', 2, 5, 0.1),
  linkThick: mmSlider('linkThick', 'Link thickness', 3, 7, 0.5),
  connectorRings: countRow('connectorRings', 'Connector rings', 4, 'Round rings at the ends of the chain, to join it to the hook and to what hangs on it.'),
  pipLinkCount: countRow('pipLinkCount', 'How many', 16),
  pipLinkAspect: segmentedControl<PipAspect>({
    label: 'Link shape', columns: 2, value: settings.pipLinkAspect,
    options: [
      { value: 'round', label: 'Round' }, { value: 'oval', label: 'Oval' },
      { value: 'long', label: 'Long' }, { value: 'cuban', label: 'Cuban' },
    ],
    onChange: (v) => { settings.pipLinkAspect = v; keepPrintable(); triggerRebuild(); },
  }),
  // On release, not on every tick of the drag: the bar follows the size down to what still prints.
  pipLinkSize: mmSlider('pipLinkSize', 'Link size', PIP_SIZE.min, PIP_SIZE.max, 1, { onCommit: keepPrintable }),
  pipLinkBar: mmSlider('pipLinkBar', 'Link bar width', PIP_BAR.min, PIP_BAR.max, 0.1),
  pipLinkThick: mmSlider('pipLinkThick', 'Link thickness', 4, 10, 0.5),
  pipRoot: segmentedControl<PipRoot>({
    label: 'First link', value: settings.pipRoot,
    options: [{ value: 'link', label: 'Like the others' }, { value: 'loop', label: 'Small loop' }],
    onChange: (v) => { settings.pipRoot = v; triggerRebuild(); },
  }),
  pipConnectorRings: countRow('pipConnectorRings', 'Connector rings', 2, 'Round rings at the end of the chain, for what hangs on it.'),
  connectorExtra: mmSlider('connectorExtra', 'Room in the rings', 0, 8, 0.5, { help: 'Extra space in the connector rings, so they swing freely.' }),

  // Charm
  charm: toggleSwitch({
    label: 'Add a charm', checked: settings.charm,
    onChange: (on) => { settings.charm = on; applyVisibility(); triggerRebuild(); },
  }),
  charmMount: segmentedControl<CharmMount>({
    label: 'Hangs on', value: settings.charmMount,
    options: [{ value: 'chain', label: 'The chain' }, { value: 'swivel', label: 'The swivel' }],
    onChange: (v) => { settings.charmMount = v; applyVisibility(); triggerRebuild(); },
  }),
  charmSize: mmSlider('charmSize', 'Size', 12, 50, 1),
  charmThick: mmSlider('charmThick', 'Thickness', 3, 8, 0.5),
  charmFill: segmentedControl<CharmFill>({
    label: 'Body', value: settings.charmFill,
    options: [{ value: 'solid', label: 'Filled' }, { value: 'frame', label: 'Frame' }],
    onChange: (v) => { settings.charmFill = v; applyVisibility(); triggerRebuild(); },
  }),
  charmBar: mmSlider('charmBar', 'Frame width', 2, 6, 0.1),
  charmIconStyle: segmentedControl<CharmIconStyle>({
    label: 'Symbol style', value: settings.charmIconStyle,
    options: [{ value: 'cut', label: 'Cut out' }, { value: 'engrave', label: 'Engraved' }, { value: 'raise', label: 'Raised' }],
    onChange: (v) => { settings.charmIconStyle = v; applyVisibility(); triggerRebuild(); },
  }),
  charmIconSize: mmSlider('charmIconSize', 'Symbol size', 4, 30, 0.5),

  // Edges
  edge: segmentedControl<EdgeStyle>({
    label: 'Style', value: settings.edge,
    options: [{ value: 'chamfer', label: 'Flat bevel' }, { value: 'round', label: 'Rounded' }],
    onChange: (v) => { settings.edge = v; triggerRebuild(); },
  }),
  edgeSize: mmSlider('edgeSize', 'Edge size', 0.2, 1.5, 0.1),

  // Colors
  oneColor: toggleSwitch({
    label: 'One color for everything', checked: settings.oneColor,
    onChange: (on) => { settings.oneColor = on; applyVisibility(); applyColors(); },
  }),
};

/** Stands for `pipAttached`, so `showSettings()` syncs it by hand; the switch for `icon` likewise. */
const joins = segmentedControl<'grown' | 'ring'>({
  label: 'Joins the hook', value: 'grown',
  help: 'Grown on is one piece with the hook. With a ring, the chain prints on its own and can be another color.',
  options: [{ value: 'grown', label: 'Grown on' }, { value: 'ring', label: 'With a ring' }],
  onChange: (v) => {
    settings.pipAttached = v === 'grown';
    if (settings.pipAttached && settings.attach === 'none') {
      settings.attach = 'loop';
      controls.attach.setValue('loop');
      toast('The chain needs something to grow from, so the hook got a loop.', { kind: 'ok' });
    }
    applyVisibility();
    triggerRebuild();
  },
});

/** The symbol last chosen, so switching the symbol off and on brings the same one back. */
let lastIcon = DEFAULT_SETTINGS.icon;
const symbolOn = toggleSwitch({
  label: 'Add a symbol', checked: true,
  onChange: (on) => {
    settings.icon = on ? lastIcon : '';
    hookSymbol.setValue(settings.icon);
    applyVisibility();
    triggerRebuild();
  },
});
const hookSymbol = symbolPicker(settings.icon, (id) => { settings.icon = lastIcon = id; triggerRebuild(); });
const charmSymbol = symbolPicker(settings.charmIcon, (id) => { settings.charmIcon = id; triggerRebuild(); });

/** Every shape as a tile, drawn from the outline the part is built from. */
function shapePicker(key: 'hookShape' | 'linkShape' | 'charmShape') {
  const root = el('div');
  const tiles = new Map<string, ThumbTileHandle>();
  const setValue = (id: string) => { for (const [shape, tile] of tiles) tile.setSelected(shape === id); };
  function draw() {
    tiles.clear();
    for (const s of allShapes()) {
      tiles.set(s.id, thumbTile({
        svgPath: thumbOf(s), label: s.name, selected: false,
        onClick: () => { settings[key] = s.id; setValue(s.id); triggerRebuild(); },
      }));
    }
    root.replaceChildren(thumbGrid({ minPx: 44, tiles: [...tiles.values()] }));
    setValue(settings[key]);
  }
  draw();
  return { root, draw, setValue: () => setValue(settings[key]) };
}
const hookShapes = shapePicker('hookShape');
const linkShapes = shapePicker('linkShape');
const charmShapes = shapePicker('charmShape');
const shapePickers = [hookShapes, linkShapes, charmShapes];

const HOOK_COLOR_LABEL = 'kc-hook-color';
const colorRow = (label: string, key: ColorKey, labelId?: string) =>
  filamentRow({ label, labelId, value: rgbToHex(settings[key]), onChange: (hex) => { settings[key] = hexToRgb(hex); applyColors(); } });
const colors = {
  hookColor: colorRow('Hook', 'hookColor', HOOK_COLOR_LABEL),
  iconColor: colorRow('Symbol', 'iconColor'),
  linkColor: colorRow('Chain', 'linkColor'),
  charmColor: colorRow('Charm', 'charmColor'),
};

function setAttach(v: Attach) {
  settings.attach = v;
  // A charm on the swivel has nowhere to hang without one, so it goes back on the chain.
  if (v !== 'swivel' && settings.charmMount === 'swivel') {
    settings.charmMount = 'chain';
    controls.charmMount.setValue('chain');
  }
  if (v === 'none' && settings.mode === 'pip' && settings.pipAttached) {
    settings.pipAttached = false;
    joins.setValue('ring');
    toast('The chain now joins the hook with a ring.', { kind: 'ok' });
  }
  applyVisibility();
  triggerRebuild();
}

/** Move the print-in-place numbers to what prints, and say so. */
function keepPrintable() {
  const { bar, size } = fitPip(settings);
  if (bar === undefined && size === undefined) return;
  controls.pipLinkBar.setValue(settings.pipLinkBar);
  controls.pipLinkSize.setValue(settings.pipLinkSize);
  toast(
    size === undefined ? `Link bar set to ${bar} mm, so the links stay apart.` : `Links made ${size} mm long, the smallest that prints.`,
    { kind: 'ok' },
  );
  triggerRebuild();
}

/** The ready-made sets, as pictures of the sets themselves (`paintSets`). */
const sets = sampleGrid({
  items: PRESETS.map(({ name }) => ({ id: name, label: name, src: '' })),
  minPx: 100,
  bare: true,
  onPick: ({ id }) => {
    const preset = PRESETS.find((p) => p.name === id);
    if (preset) useSettings(presetSettings(preset), true);
  },
});
const setKeys = new Map(PRESETS.map((p) => [JSON.stringify(presetSettings(p)), p.name]));

/** How to move about in the preview, at the foot of the stage. */
const stageHint = el('p', { className: 'vl-stage__hint' });
const noChain = el('p', { className: 'vl-hint', text: 'The charm hangs straight from the swivel, so there is no chain.' });

const rail = settingsRail({
  label: 'Carabiner settings',
  flush: true,
  items: [
    { id: 'sets', label: 'Sets', title: 'Ready-made sets', icon: ICONS.grid, body: [sets] },
    {
      id: 'hook', label: 'Hook', icon: ICONS.hook,
      body: [hookShapes.root, controls.hookSize, controls.hookBar, controls.hookThick, controls.gateFit],
    },
    {
      id: 'symbol', label: 'Symbol', icon: ICONS.heart,
      body: [
        symbolOn, hookSymbol.root, controls.iconSize, controls.iconRaise, controls.iconRotate, controls.iconAngle, controls.iconOffset,
      ],
    },
    {
      id: 'chain', label: 'Chain', icon: ICONS.link,
      body: [
        controls.mode, noChain, controls.linkCount, controls.pipLinkCount,
        linkShapes.root, controls.pipLinkAspect,
        controls.linkSize, controls.linkBar, controls.linkThick,
        controls.pipLinkSize, controls.pipLinkBar, controls.pipLinkThick,
        controls.attach, controls.swivelStem, controls.loopBar, joins, controls.pipRoot,
        controls.connectorRings, controls.pipConnectorRings, controls.connectorExtra,
      ],
    },
    {
      id: 'charm', label: 'Charm', icon: ICONS.tag,
      body: [
        controls.charm, charmShapes.root, controls.charmMount, controls.charmSize, controls.charmThick,
        controls.charmFill, controls.charmBar, charmSymbol.root, controls.charmIconStyle, controls.charmIconSize,
      ],
    },
    { id: 'edges', label: 'Edges', icon: ICONS.edge, body: [controls.edge, controls.edgeSize] },
    {
      id: 'colors', label: 'Colors', icon: ICONS.droplet,
      body: [controls.oneColor, colors.hookColor, colors.iconColor, colors.linkColor, colors.charmColor],
    },
  ],
});

/** Hide what does not apply, never grey it. */
function applyVisibility() {
  const s = settings;
  const only = (on: boolean, ...rows: HTMLElement[]) => { for (const row of rows) row.hidden = !on; };
  const swivel = s.attach === 'swivel';
  const onSwivel = s.charm && swivel && s.charmMount === 'swivel';
  const open = !onSwivel && s.mode === 'open';
  const pip = !onSwivel && s.mode === 'pip';

  only(!!s.icon, hookSymbol.root, controls.iconSize, controls.iconRaise, controls.iconRotate, controls.iconAngle, controls.iconOffset);

  stageHint.textContent = s.icon
    ? 'Drag the symbol to place it. Drag beside it to rotate.'
    : 'Hold left click to rotate, right click to pan, scroll to zoom.';

  only(onSwivel, noChain);
  only(!onSwivel, controls.mode);
  only(swivel, controls.swivelStem);
  only(s.attach !== 'none' || s.charm, controls.loopBar);
  only(open, controls.linkCount, controls.connectorRings);
  only(open && s.linkCount > 0, linkShapes.root, controls.linkSize);
  only(open && (s.linkCount > 0 || s.connectorRings > 0), controls.linkBar, controls.linkThick);
  only(pip, controls.pipLinkCount, controls.pipLinkAspect, controls.pipLinkSize, controls.pipLinkBar, controls.pipLinkThick, joins, controls.pipConnectorRings);
  only(pip && s.pipAttached, controls.pipRoot);
  only((open && s.connectorRings > 0) || (pip && (s.pipConnectorRings > 0 || !s.pipAttached)), controls.connectorExtra);

  const solid = s.charm && s.charmFill === 'solid';
  only(s.charm, charmShapes.root, controls.charmSize, controls.charmFill);
  only(s.charm && swivel, controls.charmMount);
  // On the swivel the charm is as thick as the hook.
  only(s.charm && !onSwivel, controls.charmThick);
  only(s.charm && !solid, controls.charmBar);
  only(solid, charmSymbol.root, controls.charmIconStyle, controls.charmIconSize);

  const own = !s.oneColor;
  only(own && (!!s.icon || (solid && s.charmIconStyle === 'raise')), colors.iconColor);
  only(own, colors.linkColor);
  only(own && s.charm, colors.charmColor);
  const hookLabel = document.getElementById(HOOK_COLOR_LABEL);
  if (hookLabel) hookLabel.textContent = own ? 'Hook' : 'Everything';

  rail.refresh();
}

/**
 * Put `settings` into every control, and keep only what the controls can show: a file saying 400 mm
 * builds the 70 mm on the slider. The one way settings reach the screen without the customer
 * touching a control: `useSettings()` below.
 */
function showSettings() {
  syncControls(settings, controls);
  joins.setValue(settings.pipAttached ? 'grown' : 'ring');
  if (settings.icon) lastIcon = settings.icon;
  symbolOn.setValue(!!settings.icon);
  hookSymbol.setValue(settings.icon);
  charmSymbol.setValue(settings.charmIcon);
  for (const picker of shapePickers) picker.setValue();
  for (const key of Object.keys(colors) as ColorKey[]) colors[key].setValue(rgbToHex(settings[key]));
  applyVisibility();
}

/** The one path for settings that come from anywhere but a control. */
function useSettings(next: SetSettings, refit = false) {
  settings = next;
  showSettings();
  // The colors show at once, on the model that is there until the new one lands.
  applyColors();
  triggerRebuild(refit);
}

/** A project file or a share link: checked, shown, and a history of its own. */
function openSettings(raw: unknown) {
  useSettings(coerceSettings(raw), true);
  history.reset();
}

const historyRow = historyControls({ onUndo: () => history.undo(), onRedo: () => history.redo() });
const history = undoHistory({
  snapshot: () => JSON.stringify(settings),
  apply: (step) => useSettings(JSON.parse(step) as SetSettings),
  onState: (s) => {
    historyRow.setState(s);
    sets.setSelected(setKeys.get(JSON.stringify(settings)) ?? null);
  },
  keys: true,
});

const reset = button({
  label: 'Reset',
  icon: ICONS.rotateLeft,
  emphasis: 'secondary',
  onClick: () => {
    useSettings({ ...DEFAULT_SETTINGS }, true);
    toast('Settings reset', { kind: 'ok' });
  },
});

// ---------------------------------------------------------------------------
// 4. RIGHT PANEL: what is in the file, and Download, Save, Load.
// ---------------------------------------------------------------------------
const partsList = el('ul', { className: 'kc-parts' });
function listParts(parts: readonly PartMesh[]) {
  const count = (start: string) => parts.filter((p) => p.name.startsWith(start)).length;
  const many = (n: number, one: string) => (n ? [`${n} ${one}${n === 1 ? '' : 's'}`] : []);
  const lines = [
    '1 hook', ...many(count('Link'), 'link'), ...many(count('Connector'), 'connector ring'), ...(settings.charm ? ['1 charm'] : []),
  ];
  partsList.replaceChildren(...lines.map((text) => el('li', { text })));
}

const quality = qualityCallout({
  html: 'Print everything flat, as it lands on the plate. PETG makes a springier gate than PLA.',
  storageKey: 'keychain-carabiner-quality-callout',
});

/** What the file is, in the slicer's model list: "Oval hook · 3 circle links · flower charm". */
function exportTitle(): string {
  const s = settings;
  const bits = [`${shapeById(s.hookShape).name} hook`];
  const hasChain = !(s.charm && s.attach === 'swivel' && s.charmMount === 'swivel');
  const links = (n: number, kind: string) => `${n} ${kind} link${n === 1 ? '' : 's'}`;
  if (hasChain && s.mode === 'pip') bits.push(s.pipLinkCount > 0 ? links(s.pipLinkCount, `print-in-place ${s.pipLinkAspect}`) : 'print-in-place loop');
  else if (hasChain && s.linkCount > 0) bits.push(links(s.linkCount, shapeById(s.linkShape).name.toLowerCase()));
  if (s.charm) bits.push(`${shapeById(s.charmShape).name.toLowerCase()} charm`);
  return bits.join(' · ');
}

/** The file name, from the same facts: "oval-hook-3-circle-links-flower-charm-keychain". */
const exportSlug = () => `${exportTitle().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-keychain`;

/** The preview as it stands, for the file's thumbnail. Missing is not worth failing an export over. */
async function stagePicture(): Promise<Uint8Array | undefined> {
  try {
    const blob = await viewer.renderToPng();
    return blob ? new Uint8Array(await blob.arrayBuffer()) : undefined;
  } catch {
    return undefined;
  }
}

const footer = sidebarFooter({
  formats: [{ id: '3mf', label: '3MF' }],
  onExport: async () => {
    // Always the print layout, whichever view is on the stage.
    const { parts } = await loop.settled();
    const cover = await stagePicture();
    downloadThreeMF(painted(parts), {
      title: exportTitle(),
      generator: 'keychain-carabiner',
      application: 'Vostok Labs Keychain Carabiner Set',
      buildId: import.meta.env.VITE_BUILD_ID,
      plateSize: plateSize(loadPlateChoice()),
      cover,
    }, `${exportSlug()}.3mf`);
    licenseAfterExport();
  },
  onSave: () => {
    downloadFile(JSON.stringify(markProject(PROJECT_FILE, settings), null, 2), `${exportSlug()}.json`, 'application/json');
    toast('Project saved', { kind: 'ok' });
  },
  onLoad: (file?: File) =>
    file && readProjectFile(file, (data) => {
      openSettings(data);
      toast('Project loaded', { kind: 'ok' });
    }, PROJECT_FILE),
  onHelp: () =>
    dialog({
      title: 'Keychain Carabiner help',
      content: el('div', {}, [
        el('p', { text: 'Start from a ready-made set, then change any part of it on the left. Drag the symbol on the model to place it.' }),
        el('p', { text: 'Assembled shows the set as you wear it. Print layout shows what you download: every part flat, with no supports.' }),
        el('p', { text: 'The gate is the wavy cut in the hook. Push the two halves apart to clip it on.' }),
        el('p', { text: 'Open links and connector rings have one slit each. Flex one open, thread the next through, and let it spring shut.' }),
        el('p', { text: 'Print in place links come off the plate already joined. Flex them free. If they stick, lower the flow of the first layer a little.' }),
        el('p', { text: 'Save keeps your design as a file; Load opens it again.' }),
      ]),
      actions: [{ label: 'Got it', primary: true }],
    }),
  themeStorageKey: 'keychain-carabiner-theme',
});

// ---------------------------------------------------------------------------
// 5. ASSEMBLE
// ---------------------------------------------------------------------------
// `every`: each problem on a line of its own with what to do about it, never only the first.
const status = stageStatus('Building…', { every: true });
// Waits a moment before it shows, so a quick build never flashes it.
const busy = busyChip({ defaultText: 'Building…', delay: 250 });
const stageCanvas = el('div', { className: 'kc-stage-canvas' });

/** Whether the chain swings. How the preview looks is the browser's to remember, not the project's. */
const SWING_KEY = 'keychain-carabiner-dangle';
let swing = true;
try { swing = localStorage.getItem(SWING_KEY) !== 'off'; } catch { /* no storage */ }

const viewBar = previewBar<View>({
  label: 'Preview',
  modes: {
    label: 'View',
    options: [{ value: 'assembled', label: 'Assembled' }, { value: 'print', label: 'Print layout' }],
    value: view,
    onChange: setView,
  },
  toggles: [{
    id: 'swing', label: 'Swing', pressed: swing, title: 'Let the chain swing in the preview.',
    onToggle: (on) => {
      swing = on;
      try { localStorage.setItem(SWING_KEY, on ? 'on' : 'off'); } catch { /* no storage */ }
      show();
    },
  }],
});

const shell = appShell({
  topbar: topbarLinks({ themeToggle: false }),
  phone: true,
  left: {
    compact: true,
    header: [generatorHeader({ title: 'Keychain Carabiner', hideCredit: true })],
    scroll: [rail],
    footer: [buttonRow(historyRow, reset)],
    credit: panelCredit({ title: 'Keychain Carabiner', updates: { entries: CHANGELOG, title: 'Updates' } }),
  },
  stage: [
    stageCanvas,
    // The whole width: the switch goes when the plate picker comes, so they never meet.
    stageTools([stageRow([viewBar.root], { wide: true })]),
    busy,
    status.root,
    stageHint,
  ],
  right: { scroll: [section({ title: 'In this download', body: [partsList] }), ...(quality ? [quality] : [])], footer: [footer] },
});
document.getElementById('app')!.append(shell.root);

// `frame` keeps the model at the same share of the stage whatever its size; on a phone it
// also has to clear the view buttons. The hanging set stands on
// no plate, so there is none until the print layout is shown. `alpha`: the sets' pictures are clear
// around the model, for either theme.
const viewer = createViewer(stageCanvas, { frame: { fill: window.matchMedia('(max-width: 900px)').matches ? 0.64 : 0.75 }, alpha: true, plateHidden: true });
const swinging = dangle(viewer);
const platePicker = mountPlatePicker(shell.stage, viewer, () => triggerRebuild());
platePicker.root.hidden = true;
// Someone turning the model keeps their angle, even when a new model lands a moment later.
viewer.controls.addEventListener('start', () => { refitNext = false; });
// Anything that moves the camera shakes the chain; it comes to rest by itself.
stageCanvas.addEventListener('pointermove', () => swinging.wake());
stageCanvas.addEventListener('wheel', () => swinging.wake(), { passive: true });

viewer.onPartPick((index) => {
  // A problem stays on the status line whatever is pressed.
  if (index === null || onStage?.diagnostics.length) say();
  else status.set(`Selected: ${shownParts()[index]?.name ?? 'part'}`);
});

// ---------------------------------------------------------------------------
// 6. DRAGGING THE SYMBOL: pointer down on it takes the orbit away from the viewer. While the pointer
//    is down the mesh slides to where the symbol will be built, so the drag is instant; the rebuild
//    happens once, on release. The listeners run in the capture phase on the stage, so they see the
//    event before the viewer's own handlers do.
// ---------------------------------------------------------------------------
let dragIndex: number | null = null;
let dragMoved = false;

const iconIndex = () => shownParts().findIndex((p) => p.name === 'Symbol');

/** Pointer to a point on the hook's top face, in the hook's own frame, in either view. */
function hookLocalAt(clientX: number, clientY: number): [number, number] | null {
  if (!onStage) return null;
  const { thick, printOffset, assembledOffset } = onStage.hookFrame;
  if (view === 'print') {
    const hit = viewer.pickOnPlane(clientX, clientY, thick, 'z');
    return hit && [hit[0] - printOffset[0], hit[1] - printOffset[1]];
  }
  const hit = viewer.pickOnPlane(clientX, clientY, -thick, 'y');
  return hit && [hit[0] - assembledOffset[0], hit[2] - assembledOffset[1]];
}

function moveIconTo(clientX: number, clientY: number) {
  const local = hookLocalAt(clientX, clientY);
  if (!local || !onStage || dragIndex === null) return;
  const { ring, iconCentre } = onStage.hookFrame;
  const c = centroid(ring);
  const [dx, dy] = [local[0] - c[0], local[1] - c[1]];
  const angle = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
  const t = tAtAngle(ring, angle);
  const edge = frameAt(ring, t).p;
  const offset = Math.max(-6, Math.min(6, Math.hypot(dx, dy) - Math.hypot(edge[0] - c[0], edge[1] - c[1])));
  const nextAngle = Math.round(angle);
  const nextOffset = Math.round(offset * 2) / 2;
  if (nextAngle !== settings.iconAngle || nextOffset !== settings.iconOffset) dragMoved = true;
  settings.iconAngle = nextAngle;
  settings.iconOffset = nextOffset;
  controls.iconAngle.setValue(nextAngle);
  controls.iconOffset.setValue(nextOffset);
  if (!iconCentre) return;
  const rad = radialAt(ring, t);
  const x = edge[0] + rad[0] * nextOffset - iconCentre[0];
  const y = edge[1] + rad[1] * nextOffset - iconCentre[1];
  viewer.setPartOffset(dragIndex, view === 'print' ? [x, y, 0] : [x, 0, y]);
}

stageCanvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || !settings.icon) return;
  const index = viewer.pickPart(e.clientX, e.clientY);
  if (index === null || index !== iconIndex()) return;
  dragIndex = index;
  dragMoved = false;
  viewer.setOrbitEnabled(false);
  (e.target as Element).setPointerCapture?.(e.pointerId);
  e.stopPropagation();
  e.preventDefault();
}, true);

stageCanvas.addEventListener('pointermove', (e) => {
  if (dragIndex === null) return;
  e.stopPropagation();
  moveIconTo(e.clientX, e.clientY);
}, true);

const endDrag = (e: PointerEvent) => {
  if (dragIndex === null) return;
  dragIndex = null;
  viewer.setOrbitEnabled(true);
  e.stopPropagation();
  // A click on the symbol that never moved it is not a change.
  if (dragMoved) triggerRebuild();
};
stageCanvas.addEventListener('pointerup', endDrag, true);
stageCanvas.addEventListener('pointercancel', endDrag, true);

// ---------------------------------------------------------------------------
// 7. THE SETS' PICTURES: each one built like any design and photographed, so a picture cannot promise
//    a set the generator no longer makes. Once, after the first model is on the stage.
// ---------------------------------------------------------------------------
let setsPainted = false;
async function paintSets() {
  if (setsPainted) return;
  setsPainted = true;
  for (const preset of PRESETS) {
    try {
      const s = presetSettings(preset);
      const { assembled } = await buildOf(s);
      const picture = viewer.renderThumbnail(240, aslant(painted(assembled, s)), { direction: [0, -1, 0.15], tight: true });
      if (picture) sets.setPicture(preset.name, picture);
    } catch (err) {
      // The set keeps its name on the tile.
      console.warn(`[sets] ${preset.name}:`, err);
    }
  }
}

/** The hanging set tilted across its picture, corner to corner: a chain fills a square that way. */
function aslant(parts: ExportPart[]): ExportPart[] {
  const c = Math.cos(Math.PI / 4), s = Math.sin(Math.PI / 4);
  return parts.map((p) => {
    const positions = p.positions.slice();
    for (let i = 0; i < positions.length; i += 3) {
      const x = positions[i]!, z = positions[i + 2]!;
      positions[i] = x * c - z * s;
      positions[i + 2] = x * s + z * c;
    }
    return { ...p, positions };
  });
}

// The first model: the design a share link carries, or the one the generator starts with. Starting the
// worker and loading its WASM are part of this build, so a failure there is reported like any other.
openSettings(readParamsFromHash() ?? {});

// Dev only: what a headless harness drives. Not in the production bundle.
if (import.meta.env.DEV) {
  (window as unknown as { __kc: unknown }).__kc = {
    get settings() { return settings; },
    get parts() { return shownParts(); },
    get chain() { return onStage?.chain ?? null; },
    pickPart: (x: number, y: number) => viewer.pickPart(x, y),
    iconIndex,
    canvas: stageCanvas,
    viewer,
  };
}

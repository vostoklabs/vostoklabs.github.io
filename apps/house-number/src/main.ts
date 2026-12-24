import '@vostok/ui-kit/styles.css';
import '@vostok/plates/plates.css';
import '@vostok/fonts/fonts.css';
import './style.css';

import {
  appShell, topbarLinks, generatorHeader, panelCredit, settingsRail, section, sampleGrid,
  sliderRow, toggleSwitch, segmentedControl, textField, selectField, filamentRow, fontChooser,
  sidebarFooter, button, buttonRow, historyControls, undoHistory,
  previewBar, stageTools, stageRow, stageStatus, busyChip,
  buildLoop, workerClient, syncControls,
  toast, dialog, licenseAfterExport, el, readProjectFile, markProject, ICONS,
  type Diagnostic, type ProjectShape, type ValueRow,
} from '@vostok/ui-kit';
import { createViewer } from '@vostok/viewer';
import { mountPlatePicker, plateSize, loadPlateChoice } from '@vostok/plates';
import { downloadFile, downloadThreeMF, type ExportPart } from '@vostok/export';
import {
  FONTS, curatedFonts, getFont, importFontFiles, toPickerFont, fontSupportsText,
  getHorizontalContours, getVerticalContours,
} from '@vostok/fonts';
import {
  BED_EDGE_MM, DEFAULTS, atScale, colorOf, hexToRgb, isSideBySide, type SignParams, type PlateShape, type MountKind,
  type Align, type VAlign, type Orientation, type LinePlacement, type GeometryRequest,
} from './types';
import type { BuildResult } from './geometry/buildSign';
import { applyPreset, coerceSettings, PRESETS } from './state';
import { diagnose, lettersOf } from './diagnose';
import { platePreviewSvg, type PreviewTheme } from './previews';
import { CHANGELOG } from './changelog';

/* ── State ──────────────────────────────────────────────────────────────────── */

const DEFAULT_SETTINGS: SignParams = { ...DEFAULTS, fontId: curatedFonts()[0]?.id ?? FONTS[0]!.id };
let params: SignParams = { ...DEFAULT_SETTINGS };

/** A project file is these params: every one saved carries the first line and its size, so a
 *  file without them, or one another app saved, is refused on Load. `satisfies` stops the build
 *  when they are no longer params. */
const PROJECT_FILE: ProjectShape = {
  app: 'house-number',
  keys: ['text', 'textSize'] satisfies (keyof SignParams)[],
};

/* ── Build: the text is laid out here, where the fonts are; the solids are made in the worker ── */

/** A build with the settings it was made from: the settings may have moved on since. */
interface Built extends BuildResult {
  s: SignParams;
}

const worker = workerClient<GeometryRequest, BuildResult>(
  () => new Worker(new URL('./workers/geometry.worker.ts', import.meta.url), { type: 'module' }),
);

/** The next build shows a new model (first build, a design, Load, Reset), so the camera frames it. */
let refitNext = false;
/** The build on screen. For the picture and the status line; Download awaits the loop instead. */
let shown: Built | null = null;

// One build at a time, from the settings as they are when it starts. Download awaits
// `loop.settled()`: the build of what the controls show now, never just the last to finish.
const loop = buildLoop<Built>({
  run: runBuild,
  debounceMs: 60,
  // An error in here stops Download, in its own words.
  diagnose: (built) => diagnose(built, built.s, fontSupportsText),
  onStart: () => busy.show(),
  onIdle: () => busy.hide(),
  onResult: (built) => {
    shown = built;
    viewer.setParts(partsOf(built), refitNext);
    if (refitNext) viewBar.setValue('3d');
    refitNext = false;
    showStatus();
    // The cards show the customer's own number in their own font, so they follow the build.
    void paintDesigns();
  },
  onError: (err) => {
    // A failed build must not leave the next slider move to jump the camera.
    refitNext = false;
    console.error(err);
    status.set(`Could not build the sign: ${err.message}`, 'error');
  },
});

async function runBuild(): Promise<Built> {
  const s = { ...params };
  const text = s.text.trim();
  if (text === '') return { parts: [], warnings: [], size: { width: 0, height: 0 }, s };

  const font = await getFont(s.fontId);
  // The overall size is folded in here and nowhere else: the layout and the worker both take
  // real millimeters, so nothing downstream has to know the control exists.
  const p = atScale(s);
  // `stackSpacing`, not `lineSpacing`: across, the spacing is a share of the two sizes summed;
  // down, it is a multiple of one character's step. Letter spacing means nothing down.
  const layout = p.orientation === 'vertical'
    ? getVerticalContours(font, font, text, p.textSize, p.stackSpacing, 0)
    : getHorizontalContours(
        font, font, text, p.text2.trim(), p.textSize, p.line2Size, 0, p.align,
        p.lineSpacing, p.letterSpacing,
        // `block`, so alignment moves whichever line is shorter.
        { alignMode: 'block', placement: p.linePlacement, vAlign: p.vAlign },
      );
  const [bedX, bedY] = plateSize(loadPlateChoice());
  const built = await worker.call({
    textContours: layout.contours, textLines: layout.lines, params: p, bed: [bedX - BED_EDGE_MM, bedY - BED_EDGE_MM],
  });
  return { ...built, s };
}

/** The parts of a build in the colors chosen now: a color is not geometry, so changing one
 *  repaints the sign on screen, and the file always carries the swatches as they stand. */
const partsOf = (built: Built): ExportPart[] =>
  built.parts.map((p) => ({
    name: p.name, positions: p.vertProperties, indices: p.triVerts, color: hexToRgb(colorOf(params, p.name)),
  }));

/** Every change ends here: it rebuilds, and becomes one undo step once changes stop. */
function triggerRebuild(refit = false) {
  if (refit) refitNext = true;
  loop.request();
  history.note();
}

/** Height of the finished sign, off the build plate: measured, so a panel or a cut-in letter
 *  counts for what it really adds. */
function depthOf(built: Built): number {
  let top = 0;
  for (const { vertProperties: v } of built.parts) for (let i = 2; i < v.length; i += 3) top = Math.max(top, v[i]!);
  return top;
}

function describe(built: Built): string {
  const n = built.parts.length;
  const depth = depthOf(built).toFixed(1);
  // With no plate there is no plate footprint to quote.
  return built.s.shape === 'none'
    ? `${n} loose piece${n === 1 ? '' : 's'} · ${depth} mm thick`
    : `${Math.round(built.size.width)} × ${Math.round(built.size.height)} × ${depth} mm · ${n} part${n === 1 ? '' : 's'}`;
}

/** The one status line: everything wrong with the sign on screen, or its size. */
function showStatus() {
  if (!shown) return;
  // The colors as they are now, the rest as it was built.
  const { plateColor, textColor, panelColor } = params;
  const s = { ...shown.s, plateColor, textColor, panelColor };
  status.setDiagnostics(diagnose(shown, s, fontSupportsText), describe(shown));
  // The back is the plate's own footprint: screw holes are not cut in this mode.
  tapeArea.textContent = `Flat back, about ${((shown.size.width * shown.size.height) / 100).toFixed(0)} cm² for tape.`;
}

/* ── Controls ───────────────────────────────────────────────────────────────── */

/**
 * The faces shown as cards: ones that suit a sign read at a distance, heavy or condensed
 * grotesques, a couple of geometrics, and two serifs for a formal plaque. The rest are behind
 * "Browse all".
 */
const FONT_SHORTLIST = [
  'bebas-neue', 'anton', 'oswald', 'archivo-black', 'russo-one', 'montserrat',
  'barlow-condensed', 'rajdhani', 'aldrich', 'poppins', 'playfair-display', 'cinzel',
];

/** What every font card shows. A house number is two or three digits, which says nothing about a
 *  face's letters; the warning mark on a card is still about the customer's own text. */
const FONT_SPECIMEN = '123 abc';

const fonts = fontChooser({
  fonts: FONTS.map(toPickerFont),
  curated: FONT_SHORTLIST,
  value: params.fontId,
  sample: FONT_SPECIMEN,
  checkText: lettersOf(params),
  supports: (f, text) => fontSupportsText(f.id, text),
  onChange: (id) => { params.fontId = id; triggerRebuild(); },
  // The id comes from the file's bytes, so a saved project that names an imported font finds
  // it again once the same file is imported.
  onImport: async (file) => {
    const { fonts: imported, failed } = await importFontFiles(file);
    return { fonts: imported.map(toPickerFont), failed };
  },
  fill: true,
});

type NumberKey = { [K in keyof SignParams]: SignParams[K] extends number ? K : never }[keyof SignParams];
type SwitchKey = { [K in keyof SignParams]: SignParams[K] extends boolean ? K : never }[keyof SignParams];
type ColorKey = 'plateColor' | 'textColor' | 'frameColor' | 'bandColor' | 'panelColor';

const mm = (label: string, key: NumberKey, min: number, max: number, step: number, help?: string) =>
  sliderRow({
    label, min, max, step, value: params[key], unit: 'mm', help,
    onInput: (v) => { params[key] = v; triggerRebuild(); },
  });
const percent = (label: string, key: NumberKey, min: number, max: number, step: number, help?: string) =>
  sliderRow({
    label, min, max, step, value: params[key], help,
    format: (v) => `${Math.round(v * 100)}%`, parse: (typed) => typed / 100,
    onInput: (v) => { params[key] = v; triggerRebuild(); },
  });
/** A length where 0 means "worked out from the text". */
const autoMm = (label: string, key: NumberKey, max: number) =>
  sliderRow({
    label, min: 0, max, step: 1, value: params[key],
    format: (v) => (v === 0 ? 'Auto' : `${v} mm`),
    // Taking a size off Auto gives the text room to be aligned in, which shows other controls.
    onInput: (v) => { params[key] = v; syncVisibility(); triggerRebuild(); },
  });
const onOff = (label: string, key: SwitchKey, help?: string) =>
  toggleSwitch({
    label, checked: params[key], help,
    onChange: (v) => { params[key] = v; syncVisibility(); triggerRebuild(); },
  });
const color = (label: string, key: ColorKey) =>
  filamentRow({
    label, value: params[key],
    onChange: (hex) => {
      params[key] = hex;
      if (shown) viewer.setParts(partsOf(shown), false);
      showStatus();
      history.note();
    },
  });
/** A dropdown over a setting that is one of a few words. */
function choice<T extends string>(opts: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }): ValueRow<T> {
  return selectField({ ...opts, onChange: (v) => opts.onChange(v as T) }) as unknown as ValueRow<T>;
}

const controls = {
  text: textField({
    label: 'First line', value: params.text, placeholder: '12', maxLength: 24,
    onInput: (v) => { params.text = v; showSample(); triggerRebuild(); },
  }),
  text2: textField({
    label: 'Second line', value: params.text2, placeholder: 'Street or name', maxLength: 24,
    onInput: (v) => { params.text2 = v; showSample(); syncVisibility(); triggerRebuild(); },
  }),

  // Size
  scale: percent('Whole sign', 'scale', 0.25, 4, 0.05, 'Scales the text, the plate and the borders together. Thickness and screw size stay as they are.'),
  textSize: mm('First line height', 'textSize', 10, 200, 1),
  line2Size: mm('Second line height', 'line2Size', 6, 80, 1),
  padding: mm('Space round the text', 'padding', 0, 60, 1),
  plateWidth: autoMm('Plate width', 'plateWidth', 250),
  plateHeight: autoMm('Plate height', 'plateHeight', 250),
  plateThickness: mm('Plate thickness', 'plateThickness', 2, 12, 0.2),

  // Lettering
  relief: segmentedControl<SignParams['relief']>({
    label: 'Letters', value: params.relief,
    help: 'Flush letters are sunk in and filled with their own color. Cut-in letters are left open.',
    options: [{ value: 'raised', label: 'Raised' }, { value: 'inlay', label: 'Flush' }, { value: 'recessed', label: 'Cut in' }],
    onChange: (v) => { params.relief = v; syncVisibility(); triggerRebuild(); },
  }),
  textThickness: mm('Letter depth', 'textThickness', 0.6, 10, 0.2),
  letterSpacing: percent('Letter spacing', 'letterSpacing', -0.1, 0.5, 0.01),
  bridgesOn: onOff('Stencil ties', 'bridgesOn', 'Thin bridges that hold the middle of a 0 or an 8 in place. Letters cut into a panel do not need them.'),
  bridgeWidth: mm('Tie width', 'bridgeWidth', 0.4, 6, 0.1),

  // Layout
  orientation: segmentedControl<Orientation>({
    label: 'Direction', value: params.orientation,
    options: [{ value: 'horizontal', label: 'Across' }, { value: 'vertical', label: 'Down' }],
    onChange: (v) => { params.orientation = v; syncVisibility(); triggerRebuild(); },
  }),
  linePlacement: segmentedControl<LinePlacement>({
    label: 'Second line goes', value: params.linePlacement, columns: 2,
    options: [
      { value: 'above', label: 'Above' }, { value: 'below', label: 'Below' },
      { value: 'left', label: 'Left' }, { value: 'right', label: 'Right' },
    ],
    onChange: (v) => { params.linePlacement = v; syncVisibility(); triggerRebuild(); },
  }),
  // Two controls and never both: stacked lines only have a sideways position to choose, and
  // lines on one row only an up-and-down one.
  align: segmentedControl<Align>({
    label: 'Line up', value: params.align,
    options: [{ value: 'left', label: 'Left' }, { value: 'center', label: 'Center' }, { value: 'right', label: 'Right' }],
    onChange: (v) => { params.align = v; triggerRebuild(); },
  }),
  vAlign: segmentedControl<VAlign>({
    label: 'Line up', value: params.vAlign,
    options: [{ value: 'top', label: 'Top' }, { value: 'middle', label: 'Middle' }, { value: 'bottom', label: 'Bottom' }],
    onChange: (v) => { params.vAlign = v; triggerRebuild(); },
  }),
  lineSpacing: percent('Line spacing', 'lineSpacing', 0.3, 1.2, 0.01),
  stackSpacing: percent('Letter spacing', 'stackSpacing', 0.8, 2, 0.01),

  // Plate
  shape: choice<PlateShape>({
    label: 'Shape', value: params.shape,
    options: [
      { value: 'rounded', label: 'Rounded' }, { value: 'rect', label: 'Rectangle' },
      { value: 'pill', label: 'Pill' }, { value: 'plaque', label: 'Cut corners' },
      { value: 'none', label: 'No plate, loose numbers' },
    ],
    onChange: (v) => { params.shape = v; syncVisibility(); triggerRebuild(); },
  }),
  cornerRadius: mm('Corner size', 'cornerRadius', 0, 40, 0.5),
  chamfer: mm('Bevel', 'chamfer', 0, 2, 0.1, 'Softens the top edge of the plate and the letters.'),

  // Borders
  frameOn: onOff('Frame', 'frameOn'),
  frameWidth: mm('Frame width', 'frameWidth', 0.5, 8, 0.5),
  frameFollowsText: onOff('As high as the letters', 'frameFollowsText'),
  frameHeight: mm('Frame height', 'frameHeight', 0.4, 10, 0.2),
  panelOn: onOff('Inset panel', 'panelOn', 'A smaller board on the plate, in its own color, for the letters to sit on.'),
  panelInset: mm('Panel inset', 'panelInset', 2, 60, 0.5),
  panelHeight: mm('Panel height', 'panelHeight', 0.4, 10, 0.2),
  band: choice<SignParams['band']>({
    label: 'Edge band', value: params.band,
    options: [
      { value: 'none', label: 'None' }, { value: 'bottom', label: 'Bottom' }, { value: 'top', label: 'Top' },
      { value: 'left', label: 'Left' }, { value: 'right', label: 'Right' },
    ],
    onChange: (v) => { params.band = v; syncVisibility(); triggerRebuild(); },
  }),
  bandWidth: mm('Band width', 'bandWidth', 2, 80, 1),
  divider: segmentedControl<SignParams['divider']>({
    label: 'Divider', value: params.divider,
    help: 'A line between the two lines of text, or a filled band with the second line cut out of it.',
    options: [{ value: 'none', label: 'None' }, { value: 'line', label: 'Line' }, { value: 'band', label: 'Band' }],
    onChange: (v) => { params.divider = v; syncVisibility(); triggerRebuild(); },
  }),
  lineThickness: mm('Divider thickness', 'lineThickness', 0.5, 20, 0.5),
  lineLength: autoMm('Divider length', 'lineLength', 250),
  lineOverhang: mm('Past the text', 'lineOverhang', 0, 80, 1, 'How far the divider runs past the text at each end.'),
  lineOffset: mm('Divider up or down', 'lineOffset', -60, 60, 0.5),

  // Mounting
  mount: choice<MountKind>({
    label: 'Hangs by', value: params.mount,
    options: [
      { value: 'tape', label: 'Tape, flat back' }, { value: 'screws', label: 'Screw holes' },
      { value: 'keyhole', label: 'Hidden keyholes' },
    ],
    onChange: (v) => { params.mount = v; syncVisibility(); triggerRebuild(); },
  }),
  mountFourHoles: onOff('Four holes', 'mountFourHoles'),
  mountHoleDia: mm('Screw size', 'mountHoleDia', 2, 8, 0.5, 'The width of the screw itself, not its head.'),
  mountInset: mm('Holes from the edge', 'mountInset', 3, 60, 0.5),
  mountOffsetY: mm('Holes up or down', 'mountOffsetY', -120, 120, 0.5),

  // Colors
  plateColor: color('Plate', 'plateColor'),
  textColor: color('Letters', 'textColor'),
  frameColor: color('Frame', 'frameColor'),
  bandColor: color('Edge band', 'bandColor'),
  panelColor: color('Panel', 'panelColor'),
};

/** How much tape the back has room for. */
const tapeArea = el('p', { className: 'vl-hint' });

/** The font cards mark a face that cannot write the sign, so they hear of every edit to it. */
function showSample() {
  fonts.setSample(FONT_SPECIMEN, lettersOf(params));
}

/** Hides every control that cannot change the sign as it stands. */
function syncVisibility() {
  const c = controls;
  const down = params.orientation === 'vertical';
  const plate = params.shape !== 'none';
  // Down is one column of characters: there is no second line in it.
  const two = params.text2.trim() !== '' && !down;
  const beside = isSideBySide(params.linePlacement);
  const cutIn = plate && params.relief === 'recessed';
  const holes = plate && params.mount !== 'tape';
  const anyDivider = params.divider !== 'none' && !down;
  // A band is sized by the text it holds.
  const band = params.divider === 'band' && two;

  const shows: [HTMLElement, boolean][] = [
    [c.text2, !down],
    [c.line2Size, two], [c.padding, plate], [c.plateWidth, plate], [c.plateHeight, plate], [c.plateThickness, plate],
    [c.relief, plate], [c.letterSpacing, !down], [c.bridgesOn, cutIn], [c.bridgeWidth, cutIn && params.bridgesOn],
    // Cut-in letters go right through the layer they are cut in, whatever the depth.
    [c.textThickness, !cutIn || (params.frameOn && params.frameFollowsText) || params.band !== 'none'],
    [c.linePlacement, two],
    // Lines the two lines up, and places the text on a plate wider than it needs.
    [c.align, !down && ((two && !beside) || (plate && params.plateWidth > 0))],
    [c.vAlign, two && beside], [c.lineSpacing, two], [c.stackSpacing, down],
    // A pill makes its own radius, and a rectangle has none.
    [c.cornerRadius, params.shape === 'rounded' || params.shape === 'plaque'],
    [c.frameOn, plate], [c.frameWidth, plate && params.frameOn], [c.frameFollowsText, plate && params.frameOn],
    [c.frameHeight, plate && params.frameOn && !params.frameFollowsText],
    [c.panelOn, plate], [c.panelInset, plate && params.panelOn], [c.panelHeight, plate && params.panelOn],
    [c.band, plate], [c.bandWidth, plate && params.band !== 'none'],
    [c.divider, two || anyDivider], [c.lineThickness, anyDivider], [c.lineLength, anyDivider && !band],
    [c.lineOverhang, anyDivider && params.lineLength === 0], [c.lineOffset, anyDivider && !band],
    [c.mount, plate], [tapeArea, plate && params.mount === 'tape'],
    [c.mountHoleDia, holes], [c.mountInset, holes], [c.mountFourHoles, holes && params.mount === 'screws'],
    // Four holes go to the corners; there is no row to raise.
    [c.mountOffsetY, holes && (params.mount === 'keyhole' || !params.mountFourHoles)],
    [c.plateColor, plate], [c.textColor, !cutIn], [c.frameColor, plate && params.frameOn],
    [c.bandColor, plate && params.band !== 'none'], [c.panelColor, plate && params.panelOn],
  ];
  for (const [row, on] of shows) row.hidden = !on;
  // A category with nothing left in it, as Mounting with no plate, leaves the rail.
  rail.refresh();
}

/**
 * Put `params` into every control, and keep only what the controls can show. The one way settings
 * reach the screen without the customer touching a control: `useSettings()` below.
 */
function showSettings() {
  syncControls(params, controls);
  fonts.setValue(params.fontId);
  showSample();
  syncVisibility();
}

/** The one path for settings that come from anywhere but a control. */
function useSettings(next: SignParams, refit = false) {
  params = next;
  showSettings();
  triggerRebuild(refit);
}

/** A project file: checked, brought up to date, shown, and a history of its own. */
function openSettings(raw: unknown) {
  const settings = coerceSettings(raw);
  const lostFont = !FONTS.some((f) => f.id === settings.fontId);
  useSettings(lostFont ? { ...settings, fontId: DEFAULT_SETTINGS.fontId } : settings, true);
  history.reset();
  if (lostFont) toast('This sign uses a font of your own. Import the font again to get the same letters.', { kind: 'warn' });
}

/* ── Designs ────────────────────────────────────────────────────────────────── */

// Pictures drawn by the code that builds the sign, in the customer's own number and font, so a
// card cannot promise a shape the generator does not make.
const designs = sampleGrid({
  items: PRESETS.map(({ id, label }) => ({ id, label, src: '' })),
  minPx: 100,
  bare: true,
  onPick: ({ id }) => {
    const preset = PRESETS.find((p) => p.id === id);
    if (preset) useSettings(applyPreset(params, preset.patch), true);
  },
});

const same = (a: SignParams, b: SignParams) =>
  (Object.keys(a) as (keyof SignParams)[]).every((k) => k === 'text2' || k === 'panelColor' || a[k] === b[k]);

async function paintDesigns() {
  // A font that will not load is the build's to report.
  const font = await getFont(params.fontId).catch(() => null);
  if (!font) return;
  // A picture cannot read a CSS variable, so the theme is painted in.
  const theme: PreviewTheme = document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
  for (const p of PRESETS) designs.setPicture(p.id, platePreviewSvg(applyPreset(params, p.patch), font, theme));
  // Marked for as long as the sign still is that design: an edit takes the mark off, undo puts it back.
  designs.setSelected(PRESETS.find((p) => same(applyPreset(params, p.patch), params))?.id ?? null);
}
new MutationObserver(() => void paintDesigns())
  .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

/* ── Settings (left) ────────────────────────────────────────────────────────── */

const c = controls;
const rail = settingsRail({
  label: 'Sign settings',
  flush: true,
  items: [
    { id: 'designs', label: 'Designs', icon: ICONS.grid, body: [designs] },
    {
      id: 'size', label: 'Size', icon: ICONS.dimensions,
      body: [c.scale, c.textSize, c.line2Size, c.padding, c.plateWidth, c.plateHeight, c.plateThickness],
    },
    { id: 'font', label: 'Font', icon: ICONS.text, fill: true, body: [fonts] },
    {
      id: 'lettering', label: 'Lettering', icon: ICONS.lettering,
      body: [c.relief, c.textThickness, c.letterSpacing, c.bridgesOn, c.bridgeWidth],
    },
    {
      id: 'layout', label: 'Layout', icon: ICONS.layout,
      body: [c.orientation, c.linePlacement, c.align, c.vAlign, c.lineSpacing, c.stackSpacing],
    },
    { id: 'plate', label: 'Plate', icon: ICONS.box, body: [c.shape, c.cornerRadius, c.chamfer] },
    {
      id: 'borders', label: 'Borders', icon: ICONS.frame,
      body: [
        c.frameOn, c.frameWidth, c.frameFollowsText, c.frameHeight, c.panelOn, c.panelInset, c.panelHeight,
        c.band, c.bandWidth, c.divider, c.lineThickness, c.lineLength, c.lineOverhang, c.lineOffset,
      ],
    },
    {
      id: 'mounting', label: 'Mounting', icon: ICONS.hang,
      body: [c.mount, tapeArea, c.mountFourHoles, c.mountHoleDia, c.mountInset, c.mountOffsetY],
    },
    {
      id: 'colors', label: 'Colors', icon: ICONS.droplet,
      body: [c.plateColor, c.textColor, c.frameColor, c.bandColor, c.panelColor],
    },
  ],
});

const historyRow = historyControls({ onUndo: () => history.undo(), onRedo: () => history.redo() });
const history = undoHistory({
  snapshot: () => JSON.stringify(params),
  // Our own step, not a file, so it needs no checking.
  apply: (step) => useSettings(JSON.parse(step) as SignParams),
  onState: (s) => historyRow.setState(s),
  keys: true,
});

// Resets the settings and keeps what was typed: the text is the customer's, not a setting.
const reset = button({
  label: 'Reset',
  icon: ICONS.rotateLeft,
  emphasis: 'secondary',
  onClick: () => {
    useSettings({ ...DEFAULT_SETTINGS, text: params.text, text2: params.text2 }, true);
    toast('Settings reset', { kind: 'ok' });
  },
});

/* ── Download, Save, Load ───────────────────────────────────────────────────── */

const footer = sidebarFooter({
  formats: [{ id: '3mf', label: '3MF' }],
  onExport: async (format) => {
    if (format !== '3mf') throw new Error('Unknown format: ' + format);
    // Waits for the sign the controls show, and refuses, with the reason, when it will not print.
    const built = await loop.settled();
    const text = built.s.text;
    downloadThreeMF(partsOf(built), {
      title: `House number ${text}`,
      generator: 'house-number',
      application: 'Vostok Labs House Number Generator',
      buildId: import.meta.env.VITE_BUILD_ID,
      plateSize: plateSize(loadPlateChoice()),
    }, `${(text.trim() || 'sign').replace(/[^\w-]+/g, '_')}.3mf`);
    licenseAfterExport();
  },
  onSave: () => {
    downloadFile(JSON.stringify(markProject(PROJECT_FILE, params), null, 2), 'house-number.json', 'application/json');
    toast('Project saved', { kind: 'ok' });
  },
  onLoad: (file?: File) =>
    file && readProjectFile(file, (data) => {
      openSettings(data);
      toast('Project loaded', { kind: 'ok' });
    }, PROJECT_FILE),
  onHelp: () => dialog({
    title: 'House Numbers help',
    content: el('div', {}, [
      el('p', { text: 'Pick a design on the left and type your number on the right. The plate sizes itself round the text.' }),
      el('p', { text: 'Keyholes are pockets in the back: the sign drops onto screws already in the wall, and nothing shows. Screw holes go straight through. Tape leaves the back flat.' }),
      el('p', { text: 'For outdoors, print in ASA. PETG turns brittle in the sun, and dark colors fade and soften first.' }),
      el('p', { text: 'A wide plate can lift at a corner while it prints. Clean the build plate first, and keep a little bevel on.' }),
      el('p', { text: 'Save keeps your design as a file; Load opens it again.' }),
    ]),
    actions: [{ label: 'Got it', primary: true }],
  }),
  themeStorageKey: 'house-number-theme',
});

/* ── The page ───────────────────────────────────────────────────────────────── */

// `every`: each problem on a line of its own with what to do about it, never only the first.
const status = stageStatus('Building…', { every: true });
// Waits a moment before it shows, so a quick build never flashes it.
const busy = busyChip({ defaultText: 'Building…', delay: 250 });
const stageCanvas = el('div', { className: 'hn-stage-canvas' });
const viewBar = previewBar<'3d' | 'top'>({
  label: 'View',
  modes: {
    label: 'View',
    options: [{ value: '3d', label: '3D' }, { value: 'top', label: 'Top' }],
    value: '3d',
    onChange: (v) => viewer.setView(v === 'top' ? 'top' : 'iso'),
  },
});

const shell = appShell({
  topbar: topbarLinks({ themeToggle: false }),
  phone: true,
  left: {
    compact: true,
    header: [generatorHeader({ title: 'House Numbers', hideCredit: true })],
    scroll: [rail],
    footer: [buttonRow(historyRow, reset)],
    credit: panelCredit({ title: 'House Numbers', updates: { entries: CHANGELOG, title: 'Updates' } }),
  },
  stage: [
    stageCanvas,
    stageTools([stageRow([viewBar.root])]),
    busy,
    status.root,
    el('p', { className: 'vl-stage__hint', text: 'Hold left click to rotate, right click to pan, scroll to zoom.' }),
  ],
  right: { scroll: [section({ title: 'Text', body: [c.text, c.text2] })], footer: [footer] },
});
document.getElementById('app')!.append(shell.root);

// `frame` keeps the sign at the same share of the stage whatever its size.
const viewer = createViewer(stageCanvas, { frame: { fill: 0.6 } });
// A sign too long for the plate is turned to fit it, so another plate is another build.
mountPlatePicker(shell.stage, viewer, () => loop.request());
// Someone turning the sign keeps their angle, even when a new one lands a moment later.
viewer.controls.addEventListener('start', () => { refitNext = false; });

useSettings(params, true);
history.reset();

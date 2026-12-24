import '@vostok/ui-kit/styles.css';
import '@vostok/plates/plates.css';
import '@vostok/fonts/fonts.css';
import './style.css';

import {
  appShell,
  bindExternalLinks,
  buildLoop,
  busyChip,
  button,
  buttonRow,
  closeAllDialogs,
  closeAllDrawers,
  dialog,
  drawer,
  el,
  filamentRow,
  fontChooser,
  generatorHeader,
  historyControls,
  ICONS,
  licenseAfterExport,
  markProject,
  panelCredit,
  presetShareButton,
  previewBar,
  readParamsFromHash,
  readProjectFile,
  section,
  segmentedControl,
  selectField,
  settingsRail,
  sidebarFooter,
  sliderRow,
  stageRow,
  stageStatus,
  stageTools,
  syncControls,
  textareaField,
  textField,
  toast,
  toggleSwitch,
  topbarLinks,
  undoHistory,
  workerClient,
  type DesktopHost,
  type Diagnostic,
  type HostAsset,
  type ProjectShape,
} from '@vostok/ui-kit';
import { insertSymbolButton } from '@vostok/ui-kit/symbols';
import { zipSync } from 'fflate';
import { createViewer } from '@vostok/viewer';
import { loadPlateChoice, mountPlatePicker, plateSize } from '@vostok/plates';
import { downloadFile } from '@vostok/export';
import {
  curatedFonts,
  FALLBACK_FONT_ID,
  FONTS,
  fontSupportsText,
  getFont,
  getHorizontalContours,
  getVerticalContours,
  importFontBuffer,
  importFontFiles,
  toPickerFont,
} from '@vostok/fonts';
import { layOut, MAX_NAMES, parseNames, platesOf, setFileName, setParts } from './batch';
import { CHANGELOG } from './changelog';
import { diagnose, diagnoseSet, lettersOf } from './diagnose';
import { topperFile } from './export';
import { pauseText } from './geometry/noAms';
import {
  boreFor,
  DEFAULT_SETTINGS,
  gripFor,
  HEX_CORNER_FACTOR,
  matchMount,
  minPlateThickness,
  MOUNT_PRESETS,
  mountPreset,
  PEN_PRESETS,
  penPreset,
  readSettings,
  ribHeightForFit,
  TYPED_MAX,
  type FitClass,
  type TopperSettings,
} from './state';
import type { GeometryRequest, GeometryResult, SetTopper } from './types';

/** A project file is these settings: every one saved carries the pen and its barrel diameter, so
 *  a file without them, or one another app saved, is refused on Load. `satisfies` stops the build
 *  when they are no longer settings. */
const PROJECT_FILE: ProjectShape = {
  app: 'pen-topper',
  keys: ['pen', 'barrelDia'] satisfies (keyof TopperSettings)[],
};

/** A build with the settings it was made from: the settings may have moved on since. */
interface Built {
  s: TopperSettings;
  /** The one topper, with the middle of its letters; null for a set. */
  one: (GeometryResult & { middle: [number, number, number] }) | null;
  /** The toppers of a set, each in its place; null for one topper. */
  set: SetTopper[] | null;
  diagnostics: Diagnostic[];
}

/** Thrown out of a set's run when something changed while it was being built. The loop builds
 *  again straight after, so there is nothing to tell anyone. */
const SUPERSEDED = new Error('Something changed while the set was being made.');

/** The thickest plate the slider sets, mm. */
const PLATE_MAX = 10;

const FITS: FitClass[] = ['snug', 'normal', 'loose'];

/** Each font's natural line gap differs; this is the default the Line spacing
 *  slider multiplies. Pixel and condensed faces want a tighter one. */
function baseLineFactor(fontId: string): number {
  if (fontId === 'vt323' || fontId === 'press-start-2p') return 0.44;
  if (fontId === 'creepster') return 0.55;
  return 0.62;
}

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/**
 * Builds the generator into `container` and returns its teardown.
 *
 * `host` is absent on the web, and every capability it carries has a browser fallback this
 * generator already implements — Save becomes a JSON download, Load a file picker, Export a
 * download. That is what keeps one source building for both.
 *
 * What is specific here:
 *   - the text is laid out on THIS thread, because opentype and any font the user
 *     imported live here, and the worker only ever sees arrays of numbers;
 *   - the socket is described by a pen, not by a diameter. "BIC Cristal" is a
 *     question a person can answer; "9.6 mm" is a question about a pen they are
 *     holding but have never measured.
 */
export function mount(container: HTMLElement, host?: DesktopHost): () => void {
  // Outbound links go to the user's real browser rather than to this window, which has no
  // address bar and so no way back. One delegated listener, and a no-op on the web.
  bindExternalLinks(host);

  let settings: TopperSettings = { ...DEFAULT_SETTINGS };
  /** The names of the set on the stage, or null while it shows the one topper. A set is the same
   *  design once for each name, so everything on the left goes on working on it. */
  let names: string[] | null = null;
  /** Which plate of a set is on the stage. */
  let shownPlate = 0;

  // ---------------------------------------------------------------------------
  // Build: the text is laid out here, where the fonts are, and the solids are made in the worker.
  // ---------------------------------------------------------------------------
  const worker = workerClient<GeometryRequest, GeometryResult>(
    () => new Worker(new URL('./workers/geometry.worker.ts', import.meta.url), { type: 'module' }),
  );

  /** The next build shows a new model (first build, Load, Reset, a set), so the camera frames it. */
  let refitNext = false;
  /** Goes up with every change, so a set still being built knows it is out of date. */
  let revision = 0;

  // One build at a time, from the settings as they are when it starts. Export awaits
  // `loop.settled()`: the build of what the controls show now, never just the last to finish.
  const loop = buildLoop<Built>({
    run: runBuild,
    debounceMs: 90,
    // An error in here stops Download, in its own words.
    diagnose: (built) => built.diagnostics,
    onStart: () => (names ? busy.show(`Making ${count(names.length, 'topper')}…`, leaveSet) : busy.show()),
    onIdle: () => busy.hide(),
    onResult: (built) => {
      show(built, refitNext);
      // Framing the new model puts the camera back to 3D, so the view bar says so.
      if (refitNext) viewBar.setValue('3d');
      refitNext = false;
      status.setDiagnostics(built.diagnostics, describe(built));
    },
    onError: (err) => {
      if (err === SUPERSEDED) return;
      // A failed build must not leave the next slider move to jump the camera.
      refitNext = false;
      console.error(err);
      status.set(`Could not build the model: ${err.message}`, 'error');
    },
  });

  /** Every change ends here: it rebuilds, and becomes one undo step once changes stop. */
  function triggerRebuild(refit = false) {
    revision += 1;
    if (refit) refitNext = true;
    loop.request();
    history.note();
  }

  async function runBuild(): Promise<Built> {
    const s = { ...settings };
    const [font, fallback] = await Promise.all([
      getFont(s.font),
      getFont(FALLBACK_FONT_ID).catch(() => null),
    ]);
    const build = async (name: string) => {
      const laid =
        s.layout === 'vertical'
          ? getVerticalContours(font, fallback, name, s.size, s.lineSpacing, s.letterSpacing, { symbolShift: s.symbolShift })
          : getHorizontalContours(
              font, fallback, name, s.secondLine, s.size, s.size * s.line2Scale, 0, s.line2Align,
              baseLineFactor(s.font) * s.lineSpacing, s.letterSpacing, { alignMode: 'block', symbolShift: s.symbolShift },
            );
      const params = { ...s, name };
      const result = await worker.call({ textContours: laid.contours, params: { ...params, lines: laid.lines } });
      return { result, box: laid.box, diagnostics: diagnose(result, params) };
    };

    if (!names) {
      const { result, box, diagnostics } = await build(s.name);
      const k = result.letterScale;
      const middle: [number, number, number] = [((box.minX + box.maxX) / 2) * k, ((box.minY + box.maxY) / 2) * k, 0];
      return { s, one: { ...result, middle }, set: null, diagnostics };
    }

    // One name at a time, so a change or Cancel is heard after the topper it lands on rather than
    // after the last of a hundred.
    const labels = names;
    const started = revision;
    const plate = plateSize(loadPlateChoice());
    const built: { label: string; result: GeometryResult; diagnostics: Diagnostic[] }[] = [];
    for (const label of labels) {
      if (revision !== started) throw SUPERSEDED;
      busy.setText(`${built.length + 1} of ${labels.length}…`);
      built.push({ label, ...(await build(label)) });
    }
    return { s, one: null, set: layOut(built, plate), diagnostics: diagnoseSet(built) };
  }

  /** Put a build on the stage, and say under the settings what only a build can know. */
  function show({ s, one, set }: Built, refit: boolean) {
    if (one) {
      // Held by the middle of the letters: turning or moving the pen swings the pen's end round
      // the name instead of sliding the name about.
      viewer.setParts(one.parts, refit, one.middle);
      lastSize = one.size;
    } else if (set) {
      shownPlate = Math.min(shownPlate, platesOf(set).length - 1);
      viewer.setParts(setParts(set, shownPlate), refit);
    }
    showPlates(set);
    const grown = one && s.plateShape === 'none' && one.letterScale > 1.01;
    say(grownNote, grown ? `The letters come out ${(s.size * one.letterScale).toFixed(0)} mm tall, so the pen hole fits inside them.` : '');
    const short = one && s.penPath !== 'through' && one.depth < s.socketDepth - 0.5;
    say(depthNote, short ? `This text has room for ${one.depth.toFixed(1)} mm.` : '');
  }

  /** The status line when nothing is wrong: the size of what will print, and its colors. */
  function describe({ s, one, set }: Built): string {
    const colors = count(s.colorScheme === 'single' ? 1 : s.colorScheme === 'plate-text' ? 2 : 3, 'color');
    if (one) return `${one.size.map((v) => v.toFixed(1)).join(' × ')} mm · ${colors}`;
    return `${count(set!.length, 'topper')} on ${count(platesOf(set!).length, 'plate')} · ${colors}`;
  }

  /** Footprint of the last single build, mm: what the set's plate estimate is drawn from. */
  let lastSize: readonly number[] | null = null;

  // ---------------------------------------------------------------------------
  // Settings (left panel). Every control is held by the name of its setting, so a loaded project
  // reaches all of them through `showSettings()`.
  // ---------------------------------------------------------------------------
  const percent = {
    format: (v: number) => `${Math.round(v * 100)}%`,
    parse: (typed: number) => typed / 100,
  };
  /** A line under a control that is only there when it has something to say. */
  const note = () => el('p', { className: 'vl-hint', attrs: { hidden: '' } });
  const say = (line: HTMLElement, text: string) => {
    line.textContent = text;
    line.hidden = !text;
  };
  /** Set one setting, and rebuild. */
  const take = <K extends keyof TopperSettings>(key: K) => (value: TopperSettings[K]) => {
    settings[key] = value;
    applyVisibility();
    triggerRebuild();
  };

  const penNote = note();
  const holeNote = note();
  const depthNote = note();
  const plateNote = note();
  const grownNote = note();
  const pauses = note();

  const controls = {
    // Text (right panel)
    name: textField({
      label: 'Name', value: settings.name, placeholder: 'Name or initial',
      onInput: (v) => { settings.name = v; applyVisibility(); showSample(); triggerRebuild(); },
    }),
    secondLine: textField({
      label: 'Second line', value: settings.secondLine, placeholder: 'Optional',
      onInput: (v) => { settings.secondLine = v; applyVisibility(); showSample(); triggerRebuild(); },
    }),

    // Pen
    pen: selectField({
      label: 'Fits', value: settings.pen,
      options: PEN_PRESETS.map((p) => ({ value: p.id, label: p.label })),
      onChange: (id) => {
        settings.pen = id;
        const preset = penPreset(id);
        if (preset && id !== 'custom') {
          settings.barrelDia = preset.barrel;
          // A hex pen brings its hole shape with it. Still a preference, not a lock: a round
          // hole goes on a hex pen perfectly well.
          settings.holeShape = preset.hex ? 'hex' : 'round';
          // A straw and a cord have no end to sit on, so the hole has to go right through.
          if (preset.path) settings.penPath = preset.path;
        }
        useSettings(settings);
      },
    }),
    barrelDia: sliderRow({
      // Down to 4 for the things that are not pens: a hoodie cord is 4 to 5 mm.
      label: 'Pen width', min: 4, max: 16, step: 0.1, value: settings.barrelDia, unit: 'mm',
      help: 'Measure where the topper will sit. On a hex pen, measure corner to corner.',
      onInput: take('barrelDia'),
    }),
    holeShape: segmentedControl<TopperSettings['holeShape']>({
      label: 'Hole shape', value: settings.holeShape,
      help: 'A hex hole holds a six-sided pen the same way round however you turn it.',
      options: [{ value: 'round', label: 'Round' }, { value: 'hex', label: 'Hex' }],
      onChange: take('holeShape'),
    }),
    ribCount: sliderRow({
      label: 'Grip ribs', min: 0, max: 6, step: 1, value: settings.ribCount,
      format: (v) => (v === 0 ? 'none' : String(v)),
      help: 'Thin ribs inside the hole that hold the pen. With none, the topper slides on and off freely.',
      onInput: take('ribCount'),
    }),
    ribHeight: sliderRow({
      label: 'Rib height', min: 0.1, max: 0.6, step: 0.01, value: settings.ribHeight, unit: 'mm',
      onInput: (v) => { settings.ribHeight = v; showFit(); applyVisibility(); triggerRebuild(); },
    }),
    socketDepth: sliderRow({
      label: 'Hole depth', min: 5, max: 35, step: 0.5, value: settings.socketDepth, unit: 'mm',
      onInput: take('socketDepth'),
    }),
    wallThickness: sliderRow({
      label: 'Hole wall', min: 1, max: 4, step: 0.1, value: settings.wallThickness, unit: 'mm',
      help: 'How much plastic there is round the hole.',
      onInput: take('wallThickness'),
    }),

    // Position
    penPath: segmentedControl<TopperSettings['penPath']>({
      label: 'Pen hole', value: settings.penPath,
      // One per row: three across the panel leave eight letters each.
      columns: 1,
      help: 'Straight through lets the topper slide along a pencil, a straw or a cord.',
      options: [
        { value: 'inset', label: 'Inside the name' },
        { value: 'through', label: 'Straight through' },
        { value: 'collar', label: 'Separate collar' },
      ],
      onChange: take('penPath'),
    }),
    socketAngle: sliderRow({
      label: 'Pen angle', min: -90, max: 90, step: 5, value: settings.socketAngle, unit: '°',
      onInput: (v) => { settings.socketAngle = v; showMount(); triggerRebuild(); },
    }),
    socketOffset: sliderRow({
      label: 'Pen position', min: -1, max: 1, step: 0.05, value: settings.socketOffset,
      format: (v) => (Math.abs(v) < 0.03 ? 'center' : `${v > 0 ? '+' : ''}${Math.round(v * 100)}%`),
      parse: (typed) => typed / 100,
      onInput: (v) => { settings.socketOffset = v; showMount(); triggerRebuild(); },
    }),

    // Lettering
    style: segmentedControl<TopperSettings['style']>({
      label: 'Letters', value: settings.style,
      help: 'Raised letters stand up from the plate. Engraved letters are cut into it.',
      options: [{ value: 'raised', label: 'Raised' }, { value: 'engraved', label: 'Engraved' }],
      onChange: take('style'),
    }),
    layout: segmentedControl<TopperSettings['layout']>({
      label: 'Direction', value: settings.layout,
      options: [{ value: 'horizontal', label: 'Across' }, { value: 'vertical', label: 'Stacked' }],
      onChange: (v) => { settings.layout = v; showMount(); applyVisibility(); showSample(); triggerRebuild(); },
    }),
    size: sliderRow({
      label: 'Letter height', min: 6, max: 26, step: 0.5, value: settings.size, unit: 'mm',
      onInput: take('size'),
    }),
    textThickness: sliderRow({
      label: 'Letter thickness', min: 0.4, max: 3, step: 0.1, value: settings.textThickness, unit: 'mm',
      onInput: take('textThickness'),
    }),
    boldness: sliderRow({
      label: 'Boldness', min: -0.3, max: 0.7, step: 0.05, value: settings.boldness, unit: 'mm',
      onInput: take('boldness'),
    }),
    letterSpacing: sliderRow({
      label: 'Letter spacing', min: -0.08, max: 0.4, step: 0.02, value: settings.letterSpacing, ...percent,
      onInput: take('letterSpacing'),
    }),
    symbolShift: sliderRow({
      label: 'Symbol position', min: -0.5, max: 0.5, step: 0.02, value: settings.symbolShift, ...percent,
      help: 'Moves your symbols up or down. At 0% they are level with the middle of the letters.',
      onInput: take('symbolShift'),
    }),
    lineSpacing: sliderRow({
      label: 'Line spacing', min: 0.5, max: 1.8, step: 0.05, value: settings.lineSpacing, ...percent,
      onInput: take('lineSpacing'),
    }),
    line2Scale: sliderRow({
      label: 'Second line size', min: 0.3, max: 1.5, step: 0.05, value: settings.line2Scale, ...percent,
      onInput: take('line2Scale'),
    }),

    // Plate
    plateShape: segmentedControl<TopperSettings['plateShape']>({
      label: 'Shape', value: settings.plateShape,
      help: 'With no plate, the letters themselves hold the pen.',
      options: [
        { value: 'outline', label: 'Outline' },
        { value: 'rectangle', label: 'Block' },
        { value: 'none', label: 'None' },
      ],
      onChange: take('plateShape'),
    }),
    plateThickness: sliderRow({
      label: 'Plate thickness', min: 1.5, max: PLATE_MAX, step: 0.2, value: settings.plateThickness, unit: 'mm',
      onInput: take('plateThickness'),
    }),
    outlineWidth: sliderRow({
      label: 'Border width', min: 0.5, max: 6, step: 0.1, value: settings.outlineWidth, unit: 'mm',
      onInput: take('outlineWidth'),
    }),
    smoothing: sliderRow({
      label: 'Fill gaps', min: 0, max: 4, step: 0.5, value: settings.smoothing, unit: 'mm',
      help: 'Joins letters that stand apart into one plate.',
      onInput: take('smoothing'),
    }),
    chamferOn: toggleSwitch({
      label: 'Bevel edges', checked: settings.chamferOn,
      onChange: take('chamferOn'),
    }),
    chamfer: sliderRow({
      label: 'Bevel size', min: 0.15, max: 1, step: 0.05, value: settings.chamfer, unit: 'mm',
      onInput: take('chamfer'),
    }),

    // Colors
    colorScheme: segmentedControl<TopperSettings['colorScheme']>({
      label: 'How many', value: settings.colorScheme,
      options: [
        { value: 'single', label: '1' },
        { value: 'plate-text', label: '2' },
        { value: 'plate-halo-text', label: '3' },
      ],
      onChange: take('colorScheme'),
    }),
    plateColor: filamentRow({ label: 'Plate', value: settings.plateColor, onChange: take('plateColor') }),
    haloColor: filamentRow({ label: 'Outline', value: settings.haloColor, onChange: take('haloColor') }),
    textColor: filamentRow({ label: 'Letters', value: settings.textColor, onChange: take('textColor') }),
    haloWidth: sliderRow({
      label: 'Outline width', min: 0.2, max: 4, step: 0.1, value: settings.haloWidth, unit: 'mm',
      onInput: take('haloWidth'),
    }),
    haloThickness: sliderRow({
      label: 'Outline height', min: 0.2, max: 2, step: 0.1, value: settings.haloThickness, unit: 'mm',
      onInput: take('haloThickness'),
    }),

    // Printing
    printMode: segmentedControl<TopperSettings['printMode']>({
      label: 'Change colors', value: settings.printMode,
      options: [{ value: 'ams', label: 'With an AMS' }, { value: 'noams', label: 'By hand' }],
      onChange: take('printMode'),
    }),
    layerHeight: sliderRow({
      label: 'Layer height', min: 0.08, max: 0.32, step: 0.02, value: settings.layerHeight, unit: 'mm',
      onInput: take('layerHeight'),
    }),
  };

  // The fields stop typing at a topper's length, but take a longer line as it is: a symbol goes
  // in past the limit, and a saved name must come back whole.
  for (const row of [controls.name, controls.secondLine]) {
    row.field.maxLength = TYPED_MAX;
    row.classList.add('pt-text');
  }

  // Two rows of quick picks over finer controls, so `showSettings()` lights them by hand.
  const fit = segmentedControl<FitClass>({
    label: 'Fit', value: 'normal', allowNone: true,
    options: [{ value: 'snug', label: 'Snug' }, { value: 'normal', label: 'Normal' }, { value: 'loose', label: 'Loose' }],
    onChange: (v) => {
      settings.fit = v;
      settings.ribHeight = ribHeightForFit(settings.boreClearance, v);
      controls.ribHeight.setValue(settings.ribHeight);
      applyVisibility();
      triggerRebuild();
    },
  });
  /** Light the fit the ribs are at, or none when they were set by hand. */
  function showFit() {
    const at = FITS.find((f) => Math.abs(ribHeightForFit(settings.boreClearance, f) - settings.ribHeight) < 0.005);
    if (at) {
      settings.fit = at;
      fit.setValue(at);
    } else fit.clear();
  }
  const facing = segmentedControl<string>({
    label: 'Which way it faces', value: MOUNT_PRESETS[0]!.id, allowNone: true,
    help: 'Upright stacks the letters above the pen.',
    options: MOUNT_PRESETS.map((m) => ({ value: m.id, label: m.label })),
    onChange: (id) => {
      const preset = mountPreset(id)!;
      settings.socketAngle = preset.angle;
      settings.socketOffset = preset.offset;
      settings.layout = preset.layout;
      useSettings(settings);
    },
  });
  /** Light the way it faces, or none when the angle was set by hand. */
  function showMount() {
    const id = matchMount(settings);
    if (id) facing.setValue(id);
    else facing.clear();
  }

  /** What the font cards write: the text's letters, cut short to fit a card. */
  function fontSample(): string {
    const t = lettersOf(settings.name).trim() || 'Aa';
    return t.length > 6 ? t.slice(0, 5) + '…' : t;
  }
  /** Every letter that is printed, which a font has to have. The second line is not used Stacked. */
  const printedLetters = () =>
    lettersOf((names ? names.join('') : settings.name) + (settings.layout === 'horizontal' ? settings.secondLine : ''));

  // The whole font block: the curated cards in the user's own text, "Browse all" for the
  // library, and "Import a font". An import gets the same id every time the file comes in, so a
  // saved project that names an imported face finds it again when it is opened.
  const fonts = fontChooser({
    fonts: FONTS.map(toPickerFont),
    curated: curatedFonts().map((f) => f.id),
    value: settings.font,
    sample: fontSample(),
    checkText: printedLetters(),
    supports: (f, text) => fontSupportsText(f.id, text),
    onChange: take('font'),
    onImport: async (file) => {
      const { fonts: imported, files, failed } = await importFontFiles(file);
      // Keep the files, not just the parsed fonts, so the host can restore them with the
      // project.
      if (host) {
        for (const [name, bytes] of files) {
          try {
            importedFontAssets.push(await host.importAsset('font', { name, bytes: new Uint8Array(bytes) }));
          } catch {
            toast(`"${name}" is usable now but could not be kept for next time`, { kind: 'warn' });
          }
        }
      }
      return { fonts: imported.map(toPickerFont), failed };
    },
    // The host's own picker opens instead of the browser's, when it has one.
    host,
    fill: true,
  });
  function showSample() {
    fonts.setSample(fontSample(), printedLetters());
  }

  const rail = settingsRail({
    label: 'Topper settings',
    flush: true,
    items: [
      {
        id: 'pen', label: 'Pen', icon: ICONS.pen,
        body: [
          controls.pen, penNote, controls.barrelDia, controls.holeShape, controls.ribCount, fit, holeNote,
          controls.ribHeight, controls.socketDepth, depthNote, controls.wallThickness,
        ],
      },
      {
        id: 'position', label: 'Position', icon: ICONS.rotate3d,
        body: [controls.penPath, facing, controls.socketAngle, controls.socketOffset],
      },
      { id: 'font', label: 'Font', icon: ICONS.text, fill: true, body: [fonts] },
      {
        id: 'lettering', label: 'Lettering', icon: ICONS.lettering,
        body: [
          controls.style, controls.layout, controls.size, controls.textThickness, controls.boldness,
          controls.letterSpacing, controls.symbolShift, controls.lineSpacing, controls.line2Scale,
        ],
      },
      {
        id: 'plate', label: 'Plate', icon: ICONS.frame,
        body: [
          controls.plateShape, grownNote, controls.plateThickness, plateNote, controls.outlineWidth,
          controls.smoothing, controls.chamferOn, controls.chamfer,
        ],
      },
      {
        id: 'colors', label: 'Colors', icon: ICONS.droplet,
        body: [
          controls.colorScheme, controls.plateColor, controls.haloColor, controls.textColor, controls.haloWidth,
          controls.haloThickness,
        ],
      },
      { id: 'printing', label: 'Printing', icon: ICONS.layers, body: [controls.printMode, controls.layerHeight, pauses] },
    ],
  });

  /** Hide what does not apply, never grey it, and keep the lines under the controls true. */
  function applyVisibility() {
    const s = settings;
    const stacked = s.layout === 'vertical';
    const twoLines = !stacked && s.secondLine.trim() !== '';
    const raised = s.style === 'raised';
    const outline = s.colorScheme === 'plate-halo-text';

    controls.name.hidden = !!names;
    controls.secondLine.hidden = stacked;
    insertSymbol.hidden = !!names && stacked;

    // The pen's width belongs to the pen, so it is only asked for when the list has no answer.
    controls.barrelDia.hidden = s.pen !== 'custom';
    fit.hidden = s.ribCount === 0;
    controls.ribHeight.hidden = s.ribCount === 0;
    controls.socketDepth.hidden = s.penPath === 'through';
    // With no plate the hole goes down the middle of what the letters offer: the only place it fits.
    controls.socketOffset.hidden = s.plateShape === 'none' && s.penPath !== 'collar';

    controls.lineSpacing.hidden = !twoLines && !stacked;
    const text = (names ? names.join('') : s.name) + (stacked ? '' : s.secondLine);
    controls.symbolShift.hidden = lettersOf(text) === text;
    controls.line2Scale.hidden = !twoLines;

    // Around a hole that needs more than the slider has, there is nothing left to choose.
    const needs = minPlateThickness(s);
    controls.plateThickness.hidden = needs >= PLATE_MAX;
    controls.chamfer.hidden = !s.chamferOn;

    controls.haloColor.hidden = !outline;
    controls.textColor.hidden = s.colorScheme === 'single';
    controls.haloWidth.hidden = !outline;
    controls.haloThickness.hidden = !outline || !raised;

    // Colors can only be changed by hand where each has layers of its own.
    const swappable = raised && s.colorScheme !== 'single';
    controls.printMode.hidden = !swappable;
    controls.layerHeight.hidden = !swappable || s.printMode !== 'noams';

    say(penNote, penPreset(s.pen)?.note ?? '');
    // Across the flats on a hex hole: what a caliper reads off the print.
    const across = (dia: number) => (dia / (s.holeShape === 'hex' ? HEX_CORNER_FACTOR : 1)).toFixed(1);
    say(holeNote, `The hole is ${across(boreFor(s))} mm wide${s.ribCount ? `, ${across(gripFor(s))} mm between the ribs` : ''}.`);
    say(plateNote, needs > s.plateThickness + 0.01 ? `The plate is ${needs.toFixed(1)} mm thick, to hold the pen hole.` : '');
    say(pauses, pauseText(s));

    setButton.setLabel(names ? 'Change the names' : 'Make a set of names');
    oneButton.hidden = !names;
    rail.refresh();
  }

  /**
   * Put `settings` into every control, and keep only what the controls can show. The one way
   * settings reach the screen without the customer touching a control: `useSettings()` below.
   */
  function showSettings() {
    syncControls(settings, controls);
    showFit();
    showMount();
    fonts.setValue(settings.font);
    showSample();
    applyVisibility();
  }

  /** The one path for settings that come from anywhere but their own control. */
  function useSettings(next: TopperSettings, refit = false) {
    settings = next;
    showSettings();
    triggerRebuild(refit);
  }

  /** A project file, a share link or a host's project: checked, shown, and a history of its own.
   *  It was saved as one topper, so that is what it opens as. */
  function openSettings(raw: unknown) {
    const { settings: next, lostFont } = readSettings(raw, (id) => FONTS.some((f) => f.id === id));
    names = null;
    useSettings(next, true);
    history.reset();
    if (lostFont) {
      toast('This design uses a font of your own. Import the font again to get the same letters.', { kind: 'warn' });
    }
  }

  // ---------------------------------------------------------------------------
  // Text (right panel)
  // ---------------------------------------------------------------------------
  // The symbols are the ones the text's fallback font draws, so a pick goes into the name as its
  // character. The window stays open for the next one: "Alex ★ ❤" is two clicks.
  const insertSymbol = insertSymbolButton({ fields: [controls.name, controls.secondLine], stayOpen: true });

  // ---------------------------------------------------------------------------
  // A set: one design, many names, laid out on the plate.
  //
  // A set is a MODE, not a second application. The same stage shows the plate instead of one
  // topper, every setting goes on working on all of them, and the same Download button sends
  // the plate instead of the one.
  // ---------------------------------------------------------------------------
  const namesCount = el('p', { className: 'vl-hint' });
  const namesOver = note();
  const namesField = textareaField({
    label: 'Names, one per line',
    rows: 10,
    placeholder: 'Alex\nSam\nMaya\nJordan',
    onInput: showNamesCount,
  });
  namesField.classList.add('pt-text');
  const makeSet = button({
    label: 'Make the set',
    emphasis: 'primary',
    block: true,
    onClick: () => {
      names = parseNames(namesField.value).slice(0, MAX_NAMES);
      shownPlate = 0;
      // Out of the way: the set, and how far along it is, are on the stage.
      closeAllDrawers();
      setChanged();
    },
  });

  /** How many names there are, and the one number that decides whether this is one print: drawn
   *  from the topper on screen, since every name is a different width and none is built yet. */
  function showNamesCount() {
    const all = parseNames(namesField.value);
    const used = Math.min(all.length, MAX_NAMES);
    let fits = '';
    if (used && lastSize) {
      const [w, d] = plateSize(loadPlateChoice());
      const perRow = Math.max(1, Math.floor((w - 12) / (lastSize[0]! + 3)));
      fits = Math.ceil(used / perRow) * (lastSize[1]! + 3) <= d - 12 ? ', on about one plate' : ', on more than one plate';
    }
    namesCount.textContent = used ? `${count(used, 'name')}${fits}.` : 'No names yet.';
    say(namesOver, all.length > MAX_NAMES ? `Only the first ${MAX_NAMES} are used.` : '');
    makeSet.setDisabled(used === 0);
  }

  const setButton = button({
    label: 'Make a set of names',
    icon: ICONS.list,
    emphasis: 'secondary',
    block: true,
    onClick: () => {
      if (!namesField.value.trim()) namesField.setValue(settings.name.trim());
      showNamesCount();
      drawer({
        title: 'Make a set',
        content: el('div', { className: 'pt-set' }, [
          el('p', { className: 'vl-hint', text: 'Every topper gets the design on screen. Only the name changes.' }),
          namesField, namesCount, namesOver, makeSet,
        ]),
      });
      namesField.field.focus();
    },
  });
  const oneButton = button({ label: 'Back to one topper', emphasis: 'secondary', block: true, onClick: leaveSet });

  /** Between one topper and a set, or to a set of other names. */
  function setChanged() {
    applyVisibility();
    showSample();
    triggerRebuild(true);
  }
  /** Back to the one topper: the button, and Cancel while a set is being made. */
  function leaveSet() {
    names = null;
    setChanged();
  }

  /** The plates of the set on the stage, when there is more than one to look at. */
  const plateNav = el('div', { attrs: { hidden: '' } });
  function showPlates(set: SetTopper[] | null) {
    const plates = set ? platesOf(set) : [];
    plateNav.hidden = plates.length < 2;
    plateNav.replaceChildren(
      ...(plates.length < 2 ? [] : [segmentedControl<string>({
        label: 'Plate on screen',
        columns: Math.min(plates.length, 6),
        value: String(shownPlate),
        options: plates.map((n) => ({ value: String(n), label: String(n + 1) })),
        onChange: (v) => {
          shownPlate = Number(v);
          viewer.setParts(setParts(set!, shownPlate));
        },
      })]),
    );
  }

  const textSection = section({
    title: 'Text',
    body: [controls.name, controls.secondLine, insertSymbol, plateNav, setButton, oneButton],
  });

  // ---------------------------------------------------------------------------
  // Undo, redo and Reset
  // ---------------------------------------------------------------------------
  const historyRow = historyControls({ onUndo: () => history.undo(), onRedo: () => history.redo() });
  const history = undoHistory({
    snapshot: () => JSON.stringify(settings),
    // Our own step, not a file: not `readSettings`, which is for what comes from outside.
    apply: (step) => useSettings(JSON.parse(step) as TopperSettings),
    onState: (s) => historyRow.setState(s),
    keys: true,
  });

  // Resets the settings and keeps what was typed: the text is the customer's, not a setting.
  const reset = button({
    label: 'Reset',
    icon: ICONS.rotateLeft,
    emphasis: 'secondary',
    onClick: () => {
      useSettings({ ...DEFAULT_SETTINGS, name: settings.name, secondLine: settings.secondLine }, true);
      toast('Settings reset', { kind: 'ok' });
    },
  });

  // ---------------------------------------------------------------------------
  // Download, Save, Load
  // ---------------------------------------------------------------------------
  /**
   * One file out, wherever this generator is running.
   *
   * With a host it goes to the host's own export path rather than the browser's
   * download bar.
   */
  async function deliver(bytes: Uint8Array, fileName: string, mime: string) {
    if (!host) return downloadFile(bytes, fileName, mime);
    const { indexed } = await host.exportToLibrary({ name: fileName, bytes }, { designer: 'Pen Topper Generator' });
    toast(indexed ? 'Exported to your library' : `Exported as ${fileName}`, { kind: 'ok' });
  }

  async function handleExport() {
    // `settled()` waits for a build still running, a whole set included, and refuses, with its
    // reason, when it failed or carries an error. The file is named for the model inside it.
    const asked = names;
    const { s, one, set } = await loop.settled();
    if (asked && !names) throw new Error('The set was canceled, so nothing was downloaded.');
    if (one) {
      const slug = s.name.trim().replace(/[^a-z0-9]+/gi, '-').toLowerCase() || 'pen';
      await deliver(topperFile(one.parts, s, 'Pen Topper'), `${slug}-pen-topper.3mf`, 'model/3mf');
    } else {
      const plates = platesOf(set!);
      const stem = setFileName(set!.map((t) => t.label));
      const file = (n: number) => topperFile(setParts(set!, n), s, 'Pen Topper set');
      if (plates.length === 1) await deliver(file(plates[0]!), `${stem}.3mf`, 'model/3mf');
      else {
        // One file per plate, zipped: a plate is a print, and a print is a file. Stored, not
        // deflated: a 3MF is a deflated zip already.
        const files = Object.fromEntries(plates.map((n) => [`${stem}-plate-${n + 1}.3mf`, file(n)]));
        await deliver(zipSync(files, { level: 0 }), `${stem}.zip`, 'application/zip');
      }
    }
    licenseAfterExport({ badge: '3MF download started' });
  }

  const footer = sidebarFooter({
    formats: [{ id: '3mf', label: '3MF' }],
    onExport: handleExport,
    // The host draws Save and Open itself once it owns projects; two Save buttons that do
    // different things is worse than either one alone. `Boolean(...)` and not `isDesktop()`:
    // a desktop host that does not offer the capability still needs these.
    hostOwnsProjects: Boolean(host?.registerProject),
    onSave: () => {
      downloadFile(
        JSON.stringify(markProject(PROJECT_FILE, settings), null, 2),
        `${settings.name.trim() || 'pen'}-topper.json`,
        'application/json',
      );
      toast('Project saved', { kind: 'ok' });
    },
    onLoad: (file?: File) =>
      file &&
      readProjectFile(file, (data) => {
        openSettings(data);
        toast('Project loaded', { kind: 'ok' });
      }, PROJECT_FILE),
    onHelp: () =>
      dialog({
        title: 'Pen Topper help',
        content: el('div', {}, [
          el('p', { text: 'Type a name on the right, then pick your pen on the left: that sets the size of the hole. Every other setting is there too, one category at a time.' }),
          el('p', { text: 'Under Position, Inside the name puts the hole in the name itself. Straight through carries on out of the far side, for a pencil, a straw or a cord. Separate collar hangs the hole off the edge, so the name can stay thin.' }),
          el('p', { text: 'If the topper will not go on, set Fit to Loose. If it falls off, set it to Snug. Leave the pen width as you measured it.' }),
          el('p', { text: 'It prints flat, face up, with no supports. Download 3MF gives a file for your slicer, with each color as its own part. For the best print, use the print profile on our MakerWorld page.' }),
          el('p', { text: 'Save keeps your design as a file; Load opens it again.' }),
        ]),
        actions: [{ label: 'Got it', primary: true }],
      }),
    themeStorageKey: 'pen-topper-theme',
    extra: [presetShareButton({ getParams: () => ({ ...settings }), label: 'Copy a link to this design' })],
  });

  // ---------------------------------------------------------------------------
  // Stage
  // ---------------------------------------------------------------------------
  // `every`: each problem on a line of its own with what to do about it, never only the first.
  const status = stageStatus('Building…', { every: true });
  // Waits a moment before it shows, so a quick build never flashes it.
  const busy = busyChip({ defaultText: 'Building…', delay: 250 });
  const stageCanvas = el('div', { className: 'pt-stage-canvas' });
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
    // The phone layout watches the window for as long as the page lives, so it is for the web
    // page alone: a host takes the generator down again.
    phone: !host,
    left: {
      compact: true,
      header: [generatorHeader({ title: 'Pen Topper', hideCredit: true })],
      scroll: [rail],
      footer: [buttonRow(historyRow, reset)],
      credit: panelCredit({ title: 'Pen Topper', updates: { entries: CHANGELOG, title: 'Updates' } }),
    },
    stage: [
      stageCanvas,
      stageTools([stageRow([viewBar.root])]),
      busy,
      status.root,
      el('p', { className: 'vl-stage__hint', text: 'Hold left click to rotate, right click to pan, scroll to zoom.' }),
    ],
    right: { scroll: [textSection], footer: [footer] },
  });
  container.append(shell.root);

  // `frame` keeps the model at the same share of the stage whatever its size.
  const viewer = createViewer(stageCanvas, { frame: { fill: 0.6 }, forceContextLoss: true });
  // A set is laid out for the plate it prints on, so another plate means laying it out again.
  mountPlatePicker(shell.stage, viewer, () => { if (names) triggerRebuild(); });
  // Someone turning the model keeps their angle, even when a new model lands a moment later.
  viewer.controls.addEventListener('start', () => { refitNext = false; });

  // ---------------------------------------------------------------------------
  // Host
  // ---------------------------------------------------------------------------
  /** Imported typefaces as the host stored them, so a saved project travels with the faces
   *  it was built in rather than coming back in the fallback one. */
  const importedFontAssets: HostAsset[] = [];

  // The first model: the design a share link carries, or the one the generator starts with.
  // Starting the worker and loading its WASM are part of this build, so a failure there is
  // reported like any failed build.
  openSettings(readParamsFromHash() ?? DEFAULT_SETTINGS);

  /**
   * Hand the host the three things it needs to own projects for this generator.
   *
   * Autosave, the unsaved dot, Save, Open, Rename, Delete and Start fresh then belong to
   * the host, drawn once in its own chrome for every generator it hosts, rather than a
   * sixth copy of that machinery living in here. Absent on the web, where every path in
   * this file keeps working exactly as it did.
   *
   * There is deliberately no `initialProjectId` branch to go with it. A generator that
   * does not own projects has nothing to open one *with*, so a host that wants a project
   * on screen has to be a host that owns projects.
   */
  host?.registerProject?.({
    getState: () => settings,
    applyState: async (loaded, assets) => {
      // Fonts first. Applying the parameters before the typeface they name is registered
      // lays the name out in the fallback face and then never rebuilds it.
      if (assets) await restoreFonts(assets);
      openSettings(loaded);
    },
    assets: () => importedFontAssets,
    capturePreview,
    suggestName: () => settings.name.trim() || 'Pen topper',
  });

  /**
   * Re-registers the typefaces a saved project was built with.
   *
   * Without this, opening a project that used an imported font falls back to a different
   * face: every parameter restores perfectly, the topper is wrong, and nothing on screen
   * says so — which is worse than an error.
   */
  async function restoreFonts(assets: HostAsset[]): Promise<void> {
    if (!host) return;
    for (const asset of assets) {
      if (asset.role !== 'font') continue;
      if (importedFontAssets.some((a) => a.path === asset.path)) continue;
      try {
        const bytes = await host.readAsset(asset.path);
        const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
        // The same call the import made, so the same file comes back under the id the
        // saved settings name.
        await importFontBuffer(asset.originalName, buffer);
        importedFontAssets.push(asset);
      } catch {
        toast(`Could not load the font "${asset.originalName}"`, { kind: 'warn' });
      }
    }
    // The chooser keeps its own copy of the library: show it the faces that just came back.
    fonts.setFonts(FONTS.map(toPickerFont), curatedFonts().map((f) => f.id));
  }

  /** A still of the stage for the host's project list. Undefined rather than a throw: a
   *  missing thumbnail is not worth failing a save over. */
  function capturePreview(): string | undefined {
    try {
      return stageCanvas.querySelector('canvas')?.toDataURL('image/png');
    } catch {
      return undefined;
    }
  }

  return () => {
    // Dialogs and drawers render on <body>, outside the container the host clears.
    closeAllDialogs();
    closeAllDrawers();
    history.dispose();
    loop.dispose();
    worker.dispose();
    viewer.dispose();
    container.replaceChildren();
  };
}

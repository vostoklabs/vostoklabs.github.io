import '@vostok/ui-kit/styles.css';
import '@vostok/plates/plates.css';
import '@vostok/fonts/fonts.css';
import './style.css';

import {
  el,
  appShell,
  toast,
  licenseAfterExport,
  topbarLinks,
  segmentedControl,
  sliderRow,
  toggleSwitch,
  textField,
  nudgePad,
  readParamsFromHash,
  readProjectFile,
  markProject,
  dialog,
  generatorHeader,
  panelCredit,
  sidebarFooter,
  settingsRail,
  closeAllDialogs,
  promptDialog,
  hostAssetUrl,
  bindExternalLinks,
  button,
  buttonRow,
  listRow,
  section,
  filamentRow,
  fontChooser,
  buildLoop,
  workerClient,
  busyChip,
  undoHistory,
  historyControls,
  syncControls,
  previewBar,
  stageTools,
  stageRow,
  stageStatus,
  ICONS,
  type DesktopHost,
  type Diagnostic,
  type ProjectShape,
} from '@vostok/ui-kit';
import { insertSymbolButton } from '@vostok/ui-kit/symbols';
import { createViewer } from '@vostok/viewer';
import { mountPlatePicker } from '@vostok/plates';
import { downloadFile } from '@vostok/export';
import { buildThreeMF, downloadThreeMF } from './export/threemfExport';
import { buildKeychainSvg, downloadKeychainSvg } from './export/svgExport';
// Fonts, the opentype loader and the text-to-contours layout all live in
// @vostok/fonts so every generator that puts type on a model shares one set.
import {
  FONTS,
  getFont,
  importFontFiles,
  importFontBuffer,
  toPickerFont,
  fontSupportsText,
  curatedFonts,
  getHorizontalContours,
  getVerticalContours,
} from '@vostok/fonts';
import type { GeometryRequest, GeometryResult, PartMesh } from './types';
import { DEFAULT_SETTINGS, readSettings, TAB_ANGLE, TAB_MOVE_MAX, TYPED_MAX, type KeychainSettings } from './settings';
import { diagnose } from './diagnose';
import { lettersOf } from './symbols';
import { noAmsPauses } from './geometry/noAms';
import { CHANGELOG } from './changelog';

/** A project file is the settings with the app's id. Files from before the id have none, and open
 *  by carrying these keys, which every version has saved. */
const PROJECT_FILE: ProjectShape = {
  app: 'name-keychain',
  keys: ['name', 'font', 'baseThickness'] satisfies (keyof KeychainSettings)[],
};

/** A build with the settings it was made from: the settings may have moved on since. */
interface Built extends GeometryResult {
  s: KeychainSettings;
  diagnostics: Diagnostic[];
}

/** Each font's natural line gap differs; this is what the Line spacing slider multiplies.
 *  Pixel and condensed faces want a tighter one. */
function baseLineFactor(fontId: string): number {
  if (fontId === 'vt323' || fontId === 'press-start-2p') return 0.44;
  if (fontId === 'creepster') return 0.55;
  return 0.62;
}

/** Two horizontal lines: the only time the second line's own settings mean anything. */
const twoLines = (s: KeychainSettings) => s.secondLine.trim() !== '' && s.layout === 'horizontal';

/** Where the filament is changed by hand, lowest first: none with an AMS. */
const handPauses = (s: KeychainSettings) => (s.printMode === 'noams' ? noAmsPauses(s) : []);

/**
 * The generator, as something that can be started and stopped.
 *
 * This file used to be `main.ts` and ran the moment it was imported: it reached for
 * `#app`, started a geometry worker, and held its state in module-level constants. That is
 * fine for a browser tab, which loads one tool and never unloads it — and impossible for a
 * host that has to start this when you open it and stop it when you leave.
 *
 * So the body moved inside `mount()`, unchanged apart from where it gets its container,
 * and `main.ts` is now three lines that call it. Nothing about the web build changes.
 *
 * The returned function tears down. That is not politeness: the viewer holds a WebGL
 * context and an animation frame, and the worker holds a thread. Mount four generators
 * without unmounting them and the browser starts dropping the oldest context on the floor.
 */
export function mount(container: HTMLElement, host?: DesktopHost): () => void {
  // Outbound links go to the user's real browser rather than to this window, which has no
  // address bar and so no way back. One delegated listener, and a no-op on the web.
  bindExternalLinks(host);

  let state: KeychainSettings = { ...DEFAULT_SETTINGS };

  // ---------------------------------------------------------------------------
  // Build: the text is laid out here, where the fonts are, and the solids are made in the worker.
  // ---------------------------------------------------------------------------
  // Each request carries an id and gets its own reply, so a reply always reaches the build that
  // asked for it, and a worker that dies fails that build instead of leaving it waiting. The
  // next build starts a fresh worker.
  const worker = workerClient<GeometryRequest, GeometryResult>(
    () => new Worker(new URL('./workers/geometry.worker.ts', import.meta.url), { type: 'module' }),
  );

  /** The next build shows a new model (first build, Load, Reset), so the camera frames it. */
  let refitNext = false;

  // One build at a time, from the state as it is when the build starts, so a burst of edits
  // costs one build and an edit made during a build is built straight after it. Export awaits
  // `loop.settled()`: the build of what the controls show now, never just the last to finish.
  const loop = buildLoop<Built>({
    run: runBuild,
    debounceMs: 80,
    // An error in here stops Download, in its own words.
    diagnose: (built) => built.diagnostics,
    onStart: () => busy.show(),
    onIdle: () => busy.hide(),
    onResult: (built) => {
      viewer.setParts(
        built.parts.map((p) => ({ name: p.name, positions: p.vertProperties, indices: p.triVerts, color: p.colorRgb })),
        refitNext,
      );
      // Framing the new model puts the camera back to 3D, so the view bar says so.
      if (refitNext) viewBar.setValue('3d');
      refitNext = false;
      status.setDiagnostics(built.diagnostics, describe(built));
    },
    onError: (err) => {
      // A failed build must not leave the next slider move to jump the camera.
      refitNext = false;
      console.error(err);
      status.set(`Could not build the model: ${err.message}`, 'error');
    },
  });

  /** Every change ends here: it rebuilds, and becomes one undo step once changes stop. */
  function triggerRebuild(refit = false) {
    if (refit) refitNext = true;
    loop.request();
    history.note();
  }

  async function runBuild(): Promise<Built> {
    const s = { ...state };
    const [font, fallbackFont] = await Promise.all([
      getFont(s.font),
      getFont('icon-fallback').catch(() => null),
    ]);
    const gap = 2 * (s.holeDia / 2 + s.ringThickness) + 2;
    const res = s.layout === 'vertical'
      ? getVerticalContours(font, fallbackFont, s.name, s.size, s.lineSpacing, s.letterSpacing, { symbolShift: s.symbolShift })
      : getHorizontalContours(
        font, fallbackFont, s.name, s.secondLine, s.size, s.size * s.line2Scale, gap, s.line2Align,
        baseLineFactor(s.font) * s.lineSpacing, s.letterSpacing, { symbolShift: s.symbolShift },
      );

    const built = await worker.call({
      type: 'build',
      textContours: res.contours,
      params: {
        name: s.name,
        secondLine: s.secondLine,
        font: s.font,
        layout: s.layout,
        style: s.style,
        size: s.size,
        line2Scale: s.line2Scale,
        baseThickness: s.baseThickness,
        textThickness: s.textThickness,
        outlineWidth: s.outlineWidth,
        smoothing: s.smoothing,
        ringStyle: s.ringStyle,
        holeDia: s.holeDia,
        ringThickness: s.ringThickness,
        ringPosX: s.ringPosX,
        ringPosY: s.ringPosY,
        ringAngle: s.ringAngle,
        haloWidth: s.haloWidth,
        haloThickness: s.haloThickness,
        colorScheme: s.colorScheme,
        plateColor: s.plate,
        haloColor: s.halo,
        textColor: s.text,
        plateShape: s.plateShape,
        lineSpacing: s.lineSpacing,
        letterSpacing: s.letterSpacing,
        boldness: s.boldness,
        chamfer: s.chamferOn ? s.chamfer : 0,
        printMode: s.printMode,
        layerHeight: s.layerHeight,
        lines: res.lines,
      },
    });
    return { ...built, s, diagnostics: diagnose(built, fontSupportsText(s.font, printedLetters(s))) };
  }

  /** The status line when nothing is wrong: the size of what will print, and its colours. */
  function describe({ s, parts }: Built): string {
    const [x, y, z] = sizeOf(parts);
    const colors = s.colorScheme === 'single' ? 1 : parts.length;
    return `${x.toFixed(1)} × ${y.toFixed(1)} × ${z.toFixed(1)} mm · ${colors} ${colors === 1 ? 'color' : 'colors'}`;
  }

  // ---------------------------------------------------------------------------
  // Settings (left panel). Every control is held by the name of its setting, so a loaded project
  // reaches all of them through `showSettings()`.
  // ---------------------------------------------------------------------------
  const percent = {
    format: (v: number) => `${Math.round(v * 100)}%`,
    parse: (typed: number) => typed / 100,
  };

  const controls = {
    // Text (right panel)
    name: textField({
      label: 'Name', value: state.name, placeholder: DEFAULT_SETTINGS.name,
      onInput: (v) => { state.name = v || DEFAULT_SETTINGS.name; applyVisibility(); showSample(); triggerRebuild(); },
    }),
    secondLine: textField({
      label: 'Second line', value: state.secondLine, placeholder: 'Optional',
      onInput: (v) => { state.secondLine = v; applyVisibility(); showSample(); triggerRebuild(); },
    }),

    // Size
    size: sliderRow({
      label: 'Letter height', min: 10, max: 28, step: 1, value: state.size, unit: 'mm',
      onInput: (v) => { state.size = v; triggerRebuild(); },
    }),
    textThickness: sliderRow({
      label: 'Letter thickness', min: 0.6, max: 4, step: 0.2, value: state.textThickness, unit: 'mm',
      onInput: (v) => { state.textThickness = v; triggerRebuild(); },
    }),
    baseThickness: sliderRow({
      label: 'Plate thickness', min: 1, max: 4, step: 0.2, value: state.baseThickness, unit: 'mm',
      onInput: (v) => { state.baseThickness = v; showPauses(); triggerRebuild(); },
    }),

    // Lettering
    style: segmentedControl<KeychainSettings['style']>({
      label: 'Letters', value: state.style,
      help: 'Raised letters stand up from the plate. Flush letters are set into it.',
      options: [{ value: 'raised', label: 'Raised' }, { value: 'engraved', label: 'Flush' }],
      onChange: (v) => { state.style = v; applyVisibility(); triggerRebuild(); },
    }),
    layout: segmentedControl<KeychainSettings['layout']>({
      label: 'Direction', value: state.layout,
      options: [{ value: 'horizontal', label: 'Across' }, { value: 'vertical', label: 'Down' }],
      onChange: (v) => {
        // A tab still pointing where the old direction puts it follows the new one: out of the
        // left side across, up from the top down. One the customer has turned stays turned.
        if (state.ringAngle === TAB_ANGLE[state.layout]) {
          state.ringAngle = TAB_ANGLE[v];
          controls.ringAngle.setValue(state.ringAngle);
        }
        state.layout = v;
        applyVisibility();
        triggerRebuild();
      },
    }),
    boldness: sliderRow({
      label: 'Boldness', min: -0.3, max: 0.7, step: 0.05, value: state.boldness, unit: 'mm',
      onInput: (v) => { state.boldness = v; triggerRebuild(); },
    }),
    letterSpacing: sliderRow({
      label: 'Letter spacing', min: -0.08, max: 0.4, step: 0.02, value: state.letterSpacing, ...percent,
      onInput: (v) => { state.letterSpacing = v; triggerRebuild(); },
    }),
    symbolShift: sliderRow({
      label: 'Symbol position', min: -0.5, max: 0.5, step: 0.02, value: state.symbolShift, ...percent,
      help: 'Moves your symbols up or down. At 0% they are level with the middle of the letters.',
      onInput: (v) => { state.symbolShift = v; triggerRebuild(); },
    }),
    lineSpacing: sliderRow({
      label: 'Line spacing', min: 0.5, max: 1.8, step: 0.05, value: state.lineSpacing, ...percent,
      onInput: (v) => { state.lineSpacing = v; triggerRebuild(); },
    }),
    line2Scale: sliderRow({
      label: 'Second line size', min: 0.3, max: 1.5, step: 0.1, value: state.line2Scale, ...percent,
      onInput: (v) => { state.line2Scale = v; triggerRebuild(); },
    }),
    line2Align: segmentedControl<KeychainSettings['line2Align']>({
      label: 'Second line position', value: state.line2Align,
      options: [
        { value: 'left', label: 'Left' },
        { value: 'center', label: 'Center' },
        { value: 'right', label: 'Right' },
      ],
      onChange: (v) => { state.line2Align = v; triggerRebuild(); },
    }),

    // Plate
    plateShape: segmentedControl<KeychainSettings['plateShape']>({
      label: 'Shape', value: state.plateShape,
      options: [{ value: 'outline', label: 'Outline' }, { value: 'rectangle', label: 'Rectangle' }],
      onChange: (v) => { state.plateShape = v; triggerRebuild(); },
    }),
    outlineWidth: sliderRow({
      label: 'Border width', min: 0.5, max: 6, step: 0.1, value: state.outlineWidth, unit: 'mm',
      onInput: (v) => { state.outlineWidth = v; triggerRebuild(); },
    }),
    smoothing: sliderRow({
      label: 'Fill gaps', min: 0, max: 4, step: 0.5, value: state.smoothing, unit: 'mm',
      help: 'Joins letters that stand apart into one plate.',
      onInput: (v) => { state.smoothing = v; triggerRebuild(); },
    }),
    chamferOn: toggleSwitch({
      label: 'Bevel edges', checked: state.chamferOn,
      onChange: (on) => { state.chamferOn = on; applyVisibility(); triggerRebuild(); },
    }),
    chamfer: sliderRow({
      label: 'Bevel size', min: 0.15, max: 1, step: 0.05, value: state.chamfer, unit: 'mm',
      onInput: (v) => { state.chamfer = v; triggerRebuild(); },
    }),

    // Keyring
    ringStyle: segmentedControl<KeychainSettings['ringStyle']>({
      label: 'Hole', value: state.ringStyle,
      options: [{ value: 'loop', label: 'On a tab' }, { value: 'corner', label: 'In the corner' }],
      onChange: (v) => { state.ringStyle = v; triggerRebuild(); },
    }),
    holeDia: sliderRow({
      label: 'Hole size', min: 2, max: 8, step: 0.5, value: state.holeDia, unit: 'mm',
      onInput: (v) => { state.holeDia = v; triggerRebuild(); },
    }),
    ringThickness: sliderRow({
      label: 'Tab width', min: 1, max: 6, step: 0.2, value: state.ringThickness, unit: 'mm',
      help: 'How much plastic there is round the hole.',
      onInput: (v) => { state.ringThickness = v; triggerRebuild(); },
    }),
    ringAngle: sliderRow({
      label: 'Tab angle', min: 0, max: 360, step: 5, value: state.ringAngle, unit: '°',
      onInput: (v) => { state.ringAngle = v; triggerRebuild(); },
    }),

    // Colors
    colorScheme: segmentedControl<KeychainSettings['colorScheme']>({
      label: 'How many', value: state.colorScheme,
      options: [
        { value: 'single', label: '1' },
        { value: 'plate-text', label: '2' },
        { value: 'plate-halo-text', label: '3' },
      ],
      onChange: (v) => {
        state.colorScheme = v;
        state.haloOn = v === 'plate-halo-text';
        applyVisibility();
        triggerRebuild();
      },
    }),
    plate: filamentRow({
      label: 'Plate', value: state.plate,
      onChange: (hex) => { state.plate = hex; triggerRebuild(); },
    }),
    halo: filamentRow({
      label: 'Outline', value: state.halo,
      onChange: (hex) => { state.halo = hex; triggerRebuild(); },
    }),
    text: filamentRow({
      label: 'Letters', value: state.text,
      onChange: (hex) => { state.text = hex; triggerRebuild(); },
    }),
    haloWidth: sliderRow({
      label: 'Outline width', min: 0.2, max: 4, step: 0.1, value: state.haloWidth, unit: 'mm',
      onInput: (v) => { state.haloWidth = v; triggerRebuild(); },
    }),
    haloThickness: sliderRow({
      label: 'Outline height', min: 0.2, max: 2, step: 0.1, value: state.haloThickness, unit: 'mm',
      onInput: (v) => { state.haloThickness = v; showPauses(); triggerRebuild(); },
    }),

    // Printing
    printMode: segmentedControl<KeychainSettings['printMode']>({
      label: 'Change colors', value: state.printMode,
      options: [{ value: 'ams', label: 'With an AMS' }, { value: 'noams', label: 'By hand' }],
      onChange: (v) => { state.printMode = v; showPauses(); triggerRebuild(); },
    }),
  };

  // The fields stop typing at a keychain's length, but take a longer line as it is: a symbol goes
  // in past the limit, and a saved name must come back whole.
  for (const row of [controls.name, controls.secondLine]) {
    row.field.maxLength = TYPED_MAX;
    row.classList.add('nk-text');
  }

  // One control over two settings, so `showSettings()` syncs it by hand.
  const tabMove = nudgePad({
    label: 'Move the tab',
    x: { label: 'X', value: state.ringPosX, max: TAB_MOVE_MAX },
    y: { label: 'Y', value: state.ringPosY, max: TAB_MOVE_MAX },
    onChange: (x, y) => { takeTabMove(x, y); triggerRebuild(); },
  });
  function takeTabMove(x: number, y: number) {
    // The boxes hand over what is typed as it is typed, past the limit included.
    state.ringPosX = Math.min(TAB_MOVE_MAX, Math.max(-TAB_MOVE_MAX, x));
    state.ringPosY = Math.min(TAB_MOVE_MAX, Math.max(-TAB_MOVE_MAX, y));
  }

  /** Where to change the filament, when it is done by hand. */
  const pauses = el('p', { className: 'vl-hint' });
  function showPauses() {
    const at = handPauses(state);
    pauses.hidden = !at.length;
    pauses.textContent = `The printer pauses at ${at.map((p) => `${p.z.toFixed(1)} mm for the ${p.label}`).join(', then at ')}.`;
  }

  /** What the font cards write: the name's letters, cut short to fit a card. */
  function fontSampleText(): string {
    const t = lettersOf(state.name).trim() || 'Aa';
    return t.length > 8 ? t.slice(0, 7) + '…' : t;
  }
  /** Every letter that is printed, which a font has to have. The second line is not used Down. */
  const printedLetters = (s: KeychainSettings) => lettersOf(s.name + (twoLines(s) ? s.secondLine : ''));

  // The whole font block: the curated cards in the user's own name, "Browse all" for the
  // library, and "Import a font".
  const fonts = fontChooser({
    fonts: FONTS.map(toPickerFont),
    curated: curatedFonts().map((f) => f.id),
    value: state.font,
    sample: fontSampleText(),
    checkText: printedLetters(state),
    supports: (f, text) => fontSupportsText(f.id, text),
    onChange: (id) => { state.font = id; triggerRebuild(); },
    onImport: async (file) => {
      const { fonts: imported, files, failed } = await importFontFiles(file);
      // Keep the file, not just the parsed font, so the host can restore it with the project.
      if (host) {
        for (const [name, bytes] of files) {
          try {
            importedFontAssets.push(await host.importAsset('font', { name, bytes: new Uint8Array(bytes) }));
          } catch {
            toast(`"${name}" is usable now but could not be saved for next time`, { kind: 'warn' });
          }
        }
      }
      return { fonts: imported.map(toPickerFont), failed };
    },
    // The host's own file picker opens instead of the browser's, when it has one.
    host,
    fill: true,
  });
  function showSample() {
    fonts.setSample(fontSampleText(), printedLetters(state));
  }

  const rail = settingsRail({
    label: 'Keychain settings',
    flush: true,
    items: [
      {
        id: 'size', label: 'Size', icon: ICONS.dimensions,
        body: [controls.size, controls.textThickness, controls.baseThickness],
      },
      { id: 'font', label: 'Font', icon: ICONS.text, fill: true, body: [fonts] },
      {
        id: 'lettering', label: 'Lettering', icon: ICONS.lettering,
        body: [
          controls.style, controls.layout, controls.boldness, controls.letterSpacing, controls.symbolShift, controls.lineSpacing,
          controls.line2Scale, controls.line2Align,
        ],
      },
      {
        id: 'plate', label: 'Plate', icon: ICONS.frame,
        body: [controls.plateShape, controls.outlineWidth, controls.smoothing, controls.chamferOn, controls.chamfer],
      },
      {
        id: 'keyring', label: 'Keyring', icon: ICONS.link,
        body: [controls.ringStyle, controls.holeDia, controls.ringThickness, controls.ringAngle, tabMove],
      },
      {
        id: 'colors', label: 'Colors', icon: ICONS.droplet,
        body: [
          controls.colorScheme, controls.plate, controls.halo, controls.text, controls.haloWidth, controls.haloThickness,
        ],
      },
      { id: 'printing', label: 'Printing', icon: ICONS.layers, body: [controls.printMode, pauses] },
    ],
  });

  /** Hide what does not apply, never grey it. */
  function applyVisibility() {
    const two = twoLines(state);
    const down = state.layout === 'vertical';
    const outline = state.colorScheme === 'plate-halo-text';
    const raised = state.style === 'raised';
    controls.secondLine.hidden = down;
    controls.line2Scale.hidden = !two;
    controls.line2Align.hidden = !two;
    controls.lineSpacing.hidden = !two && !down;
    const text = down ? state.name : state.name + state.secondLine;
    controls.symbolShift.hidden = lettersOf(text) === text;
    controls.chamfer.hidden = !state.chamferOn;
    controls.halo.hidden = !outline;
    controls.haloWidth.hidden = !outline;
    // Flush letters and their outline are all set to one depth.
    controls.haloThickness.hidden = !outline || !raised;
    controls.text.hidden = state.colorScheme === 'single';
    // Colours can only be changed by hand where each has layers of its own.
    controls.printMode.hidden = !raised || state.colorScheme === 'single';
    showPauses();
    rail.refresh();
  }

  /**
   * Put `state` into every control, and keep only what the controls can show. The one way
   * settings reach the screen without the customer touching a control: `useSettings()` below.
   */
  function showSettings() {
    syncControls(state, controls);
    tabMove.setValue({ x: state.ringPosX, y: state.ringPosY });
    const { x, y } = tabMove.getValue();
    takeTabMove(x, y);
    state.haloOn = state.colorScheme === 'plate-halo-text';
    fonts.setValue(state.font);
    showSample();
    applyVisibility();
  }

  /** The one path for settings that come from anywhere but a control. */
  function useSettings(next: KeychainSettings, refit = false) {
    state = next;
    showSettings();
    triggerRebuild(refit);
  }

  /** A project file, a share link or a host's project: checked, shown, and a history of its own. */
  function openSettings(raw: Record<string, unknown>) {
    const { settings, lostSymbols, lostFont } = readSettings(raw, (id) => FONTS.some((f) => f.id === id));
    useSettings(settings, true);
    history.reset();
    if (lostSymbols) {
      toast(`${lostSymbols === 1 ? '1 symbol is' : `${lostSymbols} symbols are`} no longer available. Add another with Insert symbol.`, { kind: 'warn' });
    }
    if (lostFont) {
      toast('This design uses a font of your own. Import the font again to get the same letters.', { kind: 'warn' });
    }
  }

  // ---------------------------------------------------------------------------
  // Text (right panel)
  // ---------------------------------------------------------------------------
  const insertSymbol = insertSymbolButton({ fields: [controls.name, controls.secondLine] });

  const textSection = section({ title: 'Text', body: [controls.name, controls.secondLine, insertSymbol] });

  // ---------------------------------------------------------------------------
  // Undo, redo and Reset
  // ---------------------------------------------------------------------------
  const historyRow = historyControls({ onUndo: () => history.undo(), onRedo: () => history.redo() });
  const history = undoHistory({
    snapshot: () => JSON.stringify(state),
    // Our own step, not a file: not `readSettings`, which is for what comes from outside.
    apply: (step) => useSettings(JSON.parse(step) as KeychainSettings),
    onState: (s) => historyRow.setState(s),
    keys: true,
  });

  // Resets the settings and keeps what was typed: the text is the customer's, not a setting.
  const reset = button({
    label: 'Reset',
    icon: ICONS.rotateLeft,
    emphasis: 'secondary',
    onClick: () => {
      useSettings({ ...DEFAULT_SETTINGS, name: state.name, secondLine: state.secondLine }, true);
      toast('Settings reset', { kind: 'ok' });
    },
  });

  // ---------------------------------------------------------------------------
  // Host persistence
  //
  // On the web, Save writes a JSON file to Downloads and an imported font lives until you
  // close the tab. Inside a host, the host stores the project's parameters, its preview and
  // its fonts. Every one of these is a no-op without a host.
  // ---------------------------------------------------------------------------

  /** The id of the project currently open, so Save overwrites rather than piling up copies. */
  let currentProjectId: string | undefined;

  /** Fonts the user imported, tracked so they can be re-registered on the next mount. */
  const importedFontAssets: { role: string; path: string; originalName: string }[] = [];

  /** A still of the viewer, for the Open list. */
  function capturePreview(): string | undefined {
    try {
      return stageCanvas.querySelector('canvas')?.toDataURL('image/png');
    } catch {
      // A missing preview is not worth failing a save over.
      return undefined;
    }
  }

  async function saveToHost() {
    if (!host) return;
    const suggested = state.name.trim() || 'Keychain';
    const name = await promptDialog({
      title: currentProjectId ? 'Rename and save' : 'Save project',
      label: 'Project name',
      value: suggested,
    });
    if (name === null) return;
    try {
      const saved = await host.saveProject({
        id: currentProjectId,
        name: name.trim() || suggested,
        params: state,
        assets: importedFontAssets,
        previewDataUrl: capturePreview(),
      });
      currentProjectId = saved.id;
      toast(`Saved "${saved.name}"`, { kind: 'ok' });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not save the project', { kind: 'error' });
    }
  }

  async function openFromHost() {
    if (!host) return;
    const projects = await host.listProjects();
    if (!projects.length) {
      toast('No saved projects yet', { kind: 'warn' });
      return;
    }

    const list = el('div', { className: 'nk-project-list' });
    const handle = dialog({ title: 'Open a project', content: list });

    for (const p of projects) {
      list.append(listRow({
        label: p.name,
        thumb: p.preview ? convertPreviewSrc(p.preview) : undefined,
        onClick: () => {
          handle.close();
          void openProject(p.id);
        },
      }));
    }
  }

  /**
   * Loads one saved project into the live UI.
   *
   * Shared by the Open list and by the host handing us a project on arrival — the user
   * clicked a saved keychain in the host's picker rather than the generator's own tile, and
   * making them find it again in a dialog would be a strange way to honour that click.
   */
  async function openProject(projectId: string) {
    if (!host) return;
    try {
      const project = await host.loadProject(projectId);
      await restoreFonts(project.assets);
      openSettings(project.params as Record<string, unknown>);
      currentProjectId = project.id;
      toast(`Opened "${project.name}"`, { kind: 'ok' });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not open the project', { kind: 'error' });
    }
  }

  /**
   * Re-registers the fonts a saved project was built with.
   *
   * Without this, opening a project that used an imported font silently falls back to a
   * different typeface — the parameters would restore perfectly and the keychain would be
   * wrong, which is worse than an error. `importFontBuffer` takes the font's id from its
   * file name and bytes, so it comes back under the id the project saved.
   */
  async function restoreFonts(assets: { role: string; path: string; originalName: string }[]) {
    if (!host) return;
    for (const asset of assets) {
      if (asset.role !== 'font') continue;
      if (importedFontAssets.some((a) => a.path === asset.path)) continue;
      try {
        const bytes = await host.readAsset(asset.path);
        const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
        await importFontBuffer(asset.originalName, buffer);
        importedFontAssets.push(asset);
      } catch {
        toast(`Could not load the font "${asset.originalName}"`, { kind: 'warn' });
      }
    }
    fonts.setFonts(FONTS.map(toPickerFont), curatedFonts().map((f) => f.id));
  }

  /**
   * A stored preview path, as something an `<img>` can load.
   *
   * The host turns the path into a URL. The form can differ between platforms; the host
   * knows which one it is on, and the generator has no business guessing.
   */
  function convertPreviewSrc(path: string): string {
    return hostAssetUrl(host, path);
  }

  // ---------------------------------------------------------------------------
  // Download, Save, Load
  // ---------------------------------------------------------------------------
  const slug = (fallback: string) => state.name.trim().replace(/[^a-z0-9]+/gi, '-').toLowerCase() || fallback;

  async function handleExport(formatId: string) {
    // Both formats take the build of what the controls show now: `settled()` waits for one still
    // running, and refuses, with its reason, when it failed or carries an error. The name is
    // read after it, so the file is named for the model inside it.
    const { parts, outline, s } = await loop.settled();
    const svg = formatId === 'svg';
    const fn = `${slug('name')}-keychain.${svg ? 'svg' : '3mf'}`;
    if (host) {
      // With a host the file goes to the host's own export path rather than the browser's
      // download bar.
      const bytes = svg ? new TextEncoder().encode(buildKeychainSvg(outline)) : buildThreeMF(parts, handPauses(s));
      const { indexed } = await host.exportToLibrary({ name: fn, bytes }, { designer: 'Name Keychain Generator' });
      toast(indexed ? 'Exported to your library' : `Exported as ${fn}`, { kind: 'ok' });
      return;
    }
    if (svg) downloadKeychainSvg(outline, fn);
    else downloadThreeMF(parts, fn, handPauses(s));
    licenseAfterExport({ badge: svg ? 'SVG download started' : '3MF download started' });
  }

  const footer = sidebarFooter({
    // The host draws Save and Open itself when it owns projects; two Save buttons that
    // do different things is worse than either one alone. `Boolean(...)`, not `isDesktop()`:
    // a desktop host without the capability still needs these.
    hostOwnsProjects: Boolean(host?.registerProject),
    formats: [{ id: '3mf', label: '3MF' }, { id: 'svg', label: 'SVG' }],
    onExport: handleExport,
    onSave: () => {
      if (host) { void saveToHost(); return; }
      downloadFile(JSON.stringify(markProject(PROJECT_FILE, state), null, 2), `${slug('keychain')}-project.json`, 'application/json');
      toast('Project saved', { kind: 'ok' });
    },
    onLoad: (file?: File) => {
      if (host) { void openFromHost(); return; }
      if (!file) return;
      void readProjectFile(file, (data) => {
        openSettings(data as Record<string, unknown>);
        toast('Project loaded', { kind: 'ok' });
      }, PROJECT_FILE);
    },
    onHelp: () => {
      dialog({
        title: 'Name Keychain Generator help',
        content: el('div', {}, [
          el('p', { text: 'Type a name on the right. Every setting is on the left, one category at a time.' }),
          el('p', { text: 'Download 3MF gives a file for your slicer, with each color as its own part. For the best print, use the print profile on our MakerWorld page.' }),
          el('p', { text: 'Download SVG gives the flat keychain for a laser cutter, in millimeters: red lines are cuts (the keyring hole, then the edge), the black fill is the name to engrave, and the blue fill is its outline when there are 3 colors. Engrave before you cut.' }),
          el('p', { text: 'Save keeps your design as a file; Load opens it again.' }),
        ]),
        actions: [{ label: 'Got it', primary: true }],
      });
    },
    themeStorageKey: 'name-keychain-theme',
  });

  // ---------------------------------------------------------------------------
  // Stage
  // ---------------------------------------------------------------------------
  // `every`: each problem on a line of its own with what to do about it, never only the first.
  const status = stageStatus('Building…', { every: true });
  // Waits a moment before it shows, so a quick build never flashes it.
  const busy = busyChip({ defaultText: 'Building…', delay: 250 });
  const stageCanvas = el('div', { className: 'nk-stage-canvas' });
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
      header: [generatorHeader({ title: 'Name Keychain', hideCredit: true })],
      scroll: [rail],
      footer: [buttonRow(historyRow, reset)],
      credit: panelCredit({ title: 'Name Keychain', updates: { entries: CHANGELOG, title: 'Updates' } }),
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
  mountPlatePicker(shell.stage, viewer);
  // Someone turning the model keeps their angle, even when a new model lands a moment later.
  viewer.controls.addEventListener('start', () => { refitNext = false; });

  // The first model: the design a share link carries, or the one the generator starts with.
  // Starting the worker and loading its WASM are part of this build, so a failure there is
  // reported like any failed build.
  openSettings(readParamsFromHash() ?? { ...DEFAULT_SETTINGS });

  /**
   * Hand the host the three things it needs to own projects for this generator.
   *
   * Everything built on them — autosave, the unsaved dot, Save, Open, Rename, Delete,
   * Start fresh — is then the host's, drawn once in its own chrome for every generator it
   * hosts, instead of a fourth copy of that machinery living in here. Optional and absent
   * on the web, where the block below keeps working exactly as it always has.
   */
  host?.registerProject?.({
    getState: () => state,
    applyState: async (loaded, assets) => {
      // Fonts first. Applying the parameters before the typeface they name is registered
      // would lay the name out in the fallback face and then never rebuild it.
      if (assets) await restoreFonts(assets);
      openSettings(loaded as Record<string, unknown>);
    },
    assets: () => importedFontAssets,
    capturePreview,
    suggestName: () => state.name.trim() || 'Keychain',
  });

  // Only when the host is *not* owning projects: with `registerProject` the host opens the
  // arriving project itself, and doing it here as well would open it twice.
  if (!host?.registerProject) {
    const arrivingWith = host?.initialProjectId?.();
    if (arrivingWith) void openProject(arrivingWith);
  }

  return () => {
    // The Open-a-project list is a dialog, and dialogs live on <body>, outside the
    // container the host clears. Unmounting with one open would strand it.
    closeAllDialogs();
    history.dispose();
    loop.dispose();
    worker.dispose();
    viewer.dispose();
    // An imported font stays registered for the session: its id comes from the file, so
    // the next mount finds it rather than adding another.
    container.replaceChildren();
  };
}

/** The size of all the parts together, mm. */
function sizeOf(parts: readonly PartMesh[]): [number, number, number] {
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (const { vertProperties: v } of parts) {
    for (let i = 0; i < v.length; i++) {
      const axis = i % 3;
      if (v[i]! < lo[axis]!) lo[axis] = v[i]!;
      if (v[i]! > hi[axis]!) hi[axis] = v[i]!;
    }
  }
  return parts.length ? [hi[0]! - lo[0]!, hi[1]! - lo[1]!, hi[2]! - lo[2]!] : [0, 0, 0];
}

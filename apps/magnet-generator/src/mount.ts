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
  chooseFile,
  closeAllDialogs,
  closeColorPopover,
  colorPopover,
  dialog,
  dropZone,
  el,
  fontChooser,
  generatorHeader,
  historyControls,
  hostAssetUrl,
  ICONS,
  inlineDisclosure,
  licenseAfterExport,
  listRow,
  markProject,
  numberField,
  paletteRow,
  panelCredit,
  previewBar,
  promptDialog,
  readProjectFile,
  rememberBytes,
  rememberFile,
  sampleGrid,
  segmentedControl,
  selectField,
  setFieldOptions,
  settingsRail,
  sidebarFooter,
  sliderRow,
  sourceCards,
  stageRow,
  stageStatus,
  stageTools,
  stepperRow,
  syncControls,
  textField,
  toast,
  toggleSwitch,
  topbarLinks,
  undoHistory,
  workerClient,
  type DesktopHost,
  type Diagnostic,
  type ProjectShape,
} from '@vostok/ui-kit';
import { downloadFile } from '@vostok/export';
import {
  curatedFonts,
  FONTS,
  fontSupportsText,
  importFontFiles,
  toPickerFont,
} from '@vostok/fonts';
import { mountPlatePicker } from '@vostok/plates';
import { DEFAULT_PREPROCESS, loadFileToImage, type PreprocessParams, type RegionSet, type RgbaImage } from '@vostok/trace';
import { createViewer } from '@vostok/viewer';
import { markers } from '@vostok/viewer/markers';
import { setAssetBase } from './assets';
import { CHANGELOG } from './changelog';
import {
  buildRequest,
  carryRecolored,
  dataUrlToPicture,
  DesignError,
  pictureToDataUrl,
  traceDesign,
  tracedMm,
  traceKey,
  type Source,
  type SourceMode,
} from './design';
import { diagnose } from './diagnose';
import { buildThreeMF, downloadThreeMF } from './export/threemfExport';
import { SAMPLES } from './image/sample';
import { addMagnet, markersFor, placeMagnet, removeMagnet, turnMagnet } from './magnets';
import {
  asSlider,
  clamp,
  DEFAULT_SETTINGS,
  enforceFit,
  fitPalette,
  hexToRgb,
  MAX_LEVEL,
  minSize,
  minThickness,
  presetId,
  RANGE,
  readSettings,
  rgbToHex,
  round1,
  SHEET_MAX,
  TEXT_MAX,
  withoutColor,
  type MagnetSettings,
  type PaletteFrom,
} from './settings';
import {
  effectivePocketFit,
  MAGNET_PRESETS,
  type BaseShapeKind,
  type GeometryRequest,
  type GeometryResult,
  type MagnetMode,
  type MagnetPart,
  type SliderLayout,
} from './types';
import { openAdjustImage } from './ui/import-wizard';
import { openMagnetWizard } from './ui/wizard';

/** Every project file saved carries these, so a file without them, or one another app saved, is
 *  refused on Load. */
const PROJECT_FILE: ProjectShape = { app: 'magnet-generator', keys: ['v', 'settings'] };

const PICTURES = { kind: 'image', extensions: ['png', 'jpg', 'jpeg', 'webp'] };
const VECTORS = { kind: 'svg', extensions: ['svg'] };

/** Smoothing and the like are dragged, and a trace is slow: it waits this much longer for the drag
 *  to stop than a build does, ms. */
const TRACE_QUIET = 160;
/** While a size is dragged the shapes there are stay on the magnet. They are traced for the new size
 *  once the drag has rested this long, ms. */
const SIZE_QUIET = 300;

const outlineIcon = (shape: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true">${shape}</svg>`;

const SHAPES: { value: BaseShapeKind; label: string; icon: string }[] = [
  { value: 'outline', label: 'Outline', icon: ICONS.heart },
  { value: 'circle', label: 'Circle', icon: outlineIcon('<circle cx="12" cy="12" r="9"/>') },
  { value: 'roundedRect', label: 'Rounded', icon: outlineIcon('<rect x="3" y="3" width="18" height="18" rx="6"/>') },
  { value: 'rectangle', label: 'Rectangle', icon: outlineIcon('<rect x="2" y="6" width="20" height="12"/>') },
  { value: 'square', label: 'Square', icon: outlineIcon('<rect x="4" y="4" width="16" height="16"/>') },
  { value: 'hexagon', label: 'Hexagon', icon: outlineIcon('<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/>') },
];

/** What dragging and clicking do in the open category. */
const HINTS: Record<string, string> = {
  colors: 'Click a shape on the model to change its color.',
  raise: 'Click a color on the model to lift it one step.',
};
const TURN_HINT = 'Hold left click to rotate, right click to pan, scroll to zoom.';

/** A build with the settings it was made from: the settings may have moved on since. */
interface Built extends GeometryResult {
  s: MagnetSettings;
  colors: number;
  diagnostics: Diagnostic[];
}

/**
 * The generator, as something that can be started and stopped: a host mounts it into an element it
 * owns, and takes it down again when another one is opened. The returned function does that. Every
 * capability `host` carries has a browser fallback, which is what the web page uses.
 */
export function mount(container: HTMLElement, host?: DesktopHost): () => void {
  setAssetBase(host?.assetBase?.() ?? undefined);
  // Outbound links go to the user's real browser rather than to this window, which has no
  // address bar and so no way back. One delegated listener, and a no-op on the web.
  bindExternalLinks(host);
  const teardown: (() => void)[] = [];
  let started = false;
  let gone = false;

  let state: MagnetSettings = { ...DEFAULT_SETTINGS };
  const source: Source = { mode: 'image', picture: null, svg: null, version: 0 };

  // ---------------------------------------------------------------------------
  // Build: the design is traced here, when something it reads has changed, and the solids are made
  // in the worker. Both are one build, so a download always waits for the two of them.
  // ---------------------------------------------------------------------------
  const worker = workerClient<GeometryRequest, GeometryResult>(
    () => new Worker(new URL('./workers/geometry.worker.ts', import.meta.url), { type: 'module' }),
  );

  /** The shapes on the magnet, and what they were traced from. */
  let design: RegionSet | null = null;
  let designKey = '';
  let designMm = 0;
  /** When the customer last changed a setting. */
  let changedAt = 0;
  /** What the next trace does with the colors there are. */
  let paletteFrom: PaletteFrom = 'fresh';
  /** The newest build, as the 3D view shows it. */
  let shown: Built | null = null;
  /** The next build shows a new model (a new picture, Load, Reset), so the camera frames it. */
  let refitNext = false;

  const loop = buildLoop<Built>({
    run: runBuild,
    debounceMs: 90,
    // An error in here stops Download, in its own words.
    diagnose: (built) => built.diagnostics,
    onStart: () => busy.show(),
    onIdle: () => busy.hide(),
    onResult: (built) => {
      // With another build on its way this is not yet the model the camera is waiting for.
      const refit = refitNext && !loop.busy;
      shown = built;
      viewer.setParts(
        built.parts.map((p) => ({ name: p.name, positions: p.vertProperties, indices: p.triVerts, stride: p.numProp, color: p.colorRgb })),
        refit,
      );
      if (refit) {
        refitNext = false;
        showView('3d');
      }
      keepArrayInside(built);
      status.setDiagnostics(built.diagnostics, describe(built));
      showMarkers();
      showPocket();
    },
    onError: (err) => {
      // A failed build must not leave the next slider move to jump the camera.
      refitNext = false;
      if (err instanceof DesignError) {
        status.set(err.message, 'error');
        return;
      }
      console.error(err);
      status.set(`Could not build the model: ${err.message}`, 'error');
    },
  });

  async function runBuild(): Promise<Built> {
    if (traceKey(source, state) !== designKey) {
      // Asking again keeps Download waiting for the shapes of the size chosen.
      if (onlyResized() && performance.now() - changedAt < SIZE_QUIET) loop.request();
      else await retrace();
    }
    if (!design) throw new DesignError('Bring in a picture, an SVG or text first.');
    const s = state;
    const built = await worker.call(buildRequest(design, s));
    const colors = new Set(built.parts.map((p) => rgbToHex(p.colorRgb))).size;
    const writes = source.mode !== 'text' || fontSupportsText(s.textFont, s.text);
    return { ...built, s, colors, diagnostics: diagnose(built, s, colors, writes) };
  }

  /** The shapes were traced from this very picture, for another size. */
  const onlyResized = () => design !== null && traceKey(source, state, designMm) === designKey;

  async function retrace() {
    if (paletteFrom === 'retrace' && source.mode === 'image') await new Promise((r) => setTimeout(r, TRACE_QUIET));
    const key = traceKey(source, state);
    const mm = tracedMm(state);
    const before = onlyResized() && paletteFrom === 'retrace' ? design : null;
    const found = await traceDesign(source, state);
    design = found;
    designKey = key;
    designMm = mm;
    // The new colors belong to the edit that asked for them, so they join its undo step.
    history.commit();
    takePalette(found, before ? 'resize' : paletteFrom, before);
    paletteFrom = 'retrace';
    showColors();
    history.replace();
  }

  /** Fit the colors in the settings to the ones found. A new trace numbers its shapes anew, so a
   *  shape recolored on its own keeps that color only when its settings came with the design, or
   *  when the same picture was traced `before` for another size. */
  function takePalette(found: RegionSet, from: PaletteFrom, before: RegionSet | null = null) {
    const parts = new Set(found.regions.flatMap((r, i) => r.components.map((_, j) => `inlay-${i}-${j}`)));
    state = {
      ...state,
      palette: fitPalette(found.regions.map((r) => r.quantRgb), state.palette, from),
      componentColors: from === 'restore'
        ? Object.fromEntries(Object.entries(state.componentColors).filter(([part]) => parts.has(part)))
        : before ? carryRecolored(before, found, state.componentColors) : {},
    };
  }

  /** The builder keeps a slider's magnets inside its body, so an array dragged past the edge goes
   *  where they really are: only once the drag is over, and only for the drag that was built. */
  function keepArrayInside({ s, magnet }: Built) {
    const real = magnet.sliderArrayOffset;
    if (!real || dragging || s.sliderArrayOffset !== state.sliderArrayOffset) return;
    const x = round1(real.x);
    const y = round1(real.y);
    if (x === state.sliderArrayOffset.x && y === state.sliderArrayOffset.y) return;
    history.commit();
    state = { ...state, sliderArrayOffset: { x, y } };
    history.replace();
    showMarkers();
  }

  /** The status line when nothing is wrong: the size of one piece, and its colors. */
  function describe({ parts, s, colors }: Built): string {
    const [x, y, z] = sizeOf(parts.filter((p) => p.group === 'magnet'));
    const size = `${x.toFixed(1)} × ${y.toFixed(1)} × ${z.toFixed(1)} mm`;
    return [s.productType === 'slider' ? `Two pieces, ${size} each` : size, `${colors} ${colors === 1 ? 'color' : 'colors'}`].join(' · ');
  }

  /** The one path for every change a control or the model makes. */
  function change(patch: Partial<MagnetSettings>) {
    state = enforceFit({ ...state, ...patch });
    changedAt = performance.now();
    showFit();
    applyVisibility();
    showMarkers();
    loop.request();
    history.note();
  }

  /** The one path for settings that come from anywhere else: a file, undo, Reset. */
  function useSettings(next: MagnetSettings, refit = false) {
    state = enforceFit(next);
    // The colors saved with the settings go back on the design: now, or when it is traced again.
    if (design && traceKey(source, state) === designKey) {
      takePalette(design, 'restore');
      paletteFrom = 'retrace';
    } else paletteFrom = 'restore';
    if (refit) refitNext = true;
    showSettings();
    loop.request();
    history.note();
  }

  /** A new picture, file or text on the magnet: a design of its own, with a history of its own. */
  function useSource(mode: SourceMode, name: string) {
    source.mode = mode;
    source.version += 1;
    state = { ...state, sourceName: name };
    paletteFrom = 'fresh';
    refitNext = true;
    // The model on screen is the design before this one: nothing may download it as this.
    loop.invalidate();
    showSettings();
    history.reset();
    loop.request();
  }

  // ---------------------------------------------------------------------------
  // Settings (left panel). Every control is held by the name of its setting, so a loaded project
  // reaches all of them through `showSettings()`.
  // ---------------------------------------------------------------------------
  const mm = { unit: 'mm' } as const;

  const controls = {
    // Type
    productType: segmentedControl<MagnetSettings['productType']>({
      label: 'What to make', value: state.productType, columns: 1, variant: 'cards',
      options: [
        { value: 'magnet', label: 'Fridge magnet', icon: ICONS.card },
        { value: 'slider', label: 'Magnetic slider', icon: ICONS.layers },
      ],
      onChange: (v) => { if (v === 'slider') makeSlider(); else change({ productType: v }); },
    }),
    sliderMirrorBlank: toggleSwitch({
      label: 'Plain second piece', checked: state.sliderMirrorBlank,
      help: 'Leaves the picture off the second piece.',
      onChange: (on) => change({ sliderMirrorBlank: on }),
    }),

    // Size
    fitSizeMm: sliderRow({
      label: 'Size', ...RANGE.fitSizeMm, value: state.fitSizeMm, ...mm,
      help: 'The longest side.',
      onInput: (v) => change({ fitSizeMm: v }),
    }),
    thickness: sliderRow({
      label: 'Thickness', ...RANGE.thickness, value: state.thickness, ...mm,
      help: 'The least it goes to is what the magnet needs.',
      onInput: (v) => change({ thickness: v }),
    }),
    imageMargin: sliderRow({
      label: 'Margin', ...RANGE.imageMargin, value: state.imageMargin, ...mm,
      help: 'Space between the picture and the edge.',
      onInput: (v) => change({ imageMargin: v }),
    }),

    // Shape
    baseShape: segmentedControl<BaseShapeKind>({
      label: 'Shape', value: state.baseShape, variant: 'cards', stacked: true, columns: 3, options: SHAPES,
      onChange: (v) => change({ baseShape: v }),
    }),
    cornerRadius: sliderRow({
      label: 'Corner radius', ...RANGE.cornerRadius, value: state.cornerRadius, ...mm,
      onInput: (v) => change({ cornerRadius: v }),
    }),
    bevelEdge: toggleSwitch({
      label: 'Bevel the front edge', checked: state.bevelEdge,
      onChange: (on) => change({ bevelEdge: on }),
    }),
    bevelSize: sliderRow({
      label: 'Bevel size', ...RANGE.bevelSize, value: state.bevelSize, ...mm,
      onInput: (v) => change({ bevelSize: v }),
    }),

    // Colors
    colorCount: stepperRow({
      label: 'How many', ...RANGE.colorCount, value: state.colorCount,
      help: 'The most colors the picture is split into.',
      onInput: (v) => change({ colorCount: v }),
    }),
    smoothing: sliderRow({
      label: 'Smoothing', ...RANGE.smoothing, value: state.smoothing,
      format: (v) => `${Math.round(v * 100)}%`,
      parse: (typed) => typed / 100,
      help: 'Higher gives cleaner edges, lower keeps fine detail.',
      onInput: (v) => change({ smoothing: v }),
    }),
    removeBg: toggleSwitch({
      label: 'Remove background', checked: state.removeBg,
      onChange: (on) => change({ removeBg: on }),
    }),

    // Raise
    extrudeChamfer: toggleSwitch({
      label: 'Bevel raised edges', checked: state.extrudeChamfer,
      onChange: (on) => change({ extrudeChamfer: on }),
    }),

    // Magnet
    magnetMode: segmentedControl<MagnetMode>({
      label: 'How it sticks', value: state.magnetMode,
      help: 'Glued into a pocket in the back, sealed inside while it prints, or a flat back for magnetic sheet.',
      options: [
        { value: 'glue-on', label: 'Glued' },
        { value: 'embedded', label: 'Sealed' },
        { value: 'none', label: 'Sheet' },
      ],
      onChange: (v) => {
        change({ magnetMode: v });
        // A block magnet's sizes are the sheet's too, held to another range.
        syncControls(state, controlsNow());
        showTurn();
        if (v !== 'none') turnToBack();
      },
    }),
    magnetShape: segmentedControl<MagnetSettings['magnetShape']>({
      label: 'Magnet', value: state.magnetShape,
      options: [{ value: 'disc', label: 'Disc' }, { value: 'block', label: 'Block' }],
      onChange: (v) => { change({ magnetShape: v }); showPresets(); },
    }),
    magnetDiameter: numberField({
      label: 'Diameter', ...RANGE.magnetDiameter, value: state.magnetDiameter, ...mm,
      onInput: (v) => { change({ magnetDiameter: v }); showPresets(); },
    }),
    magnetX: numberField({
      label: 'Width', ...RANGE.magnetX, value: state.magnetX, ...mm,
      onInput: (v) => { change({ magnetX: v }); showPresets(); },
    }),
    magnetY: numberField({
      label: 'Length', ...RANGE.magnetY, value: state.magnetY, ...mm,
      onInput: (v) => { change({ magnetY: v }); showPresets(); },
    }),
    magnetDepth: numberField({
      label: 'Height', ...RANGE.magnetDepth, value: state.magnetDepth, ...mm,
      onInput: (v) => { change({ magnetDepth: v }); showPresets(); },
    }),
    magnetCount: stepperRow({
      label: 'How many', ...RANGE.magnetCount, value: state.magnetCount,
      onInput: (v) => {
        while (state.magnetCount < v) {
          selected = state.magnetCount;
          change(addMagnet(state, placed()));
        }
        while (state.magnetCount > v) {
          change(removeMagnet(state, selected));
          selected = Math.min(selected, state.magnetCount - 1);
        }
        showTurn();
        showMarkers();
      },
    }),
    pocketProfile: segmentedControl<MagnetSettings['pocketProfile']>({
      label: 'Pocket', value: state.pocketProfile,
      help: 'Six flat walls print truer than a round one, and leave corners for the glue.',
      options: [{ value: 'round', label: 'Round' }, { value: 'hex', label: 'Hexagon' }],
      onChange: (v) => change({ pocketProfile: v }),
    }),
    pocketFit: sliderRow({
      label: 'Fit', ...RANGE.pocketFit, value: state.pocketFit, ...mm,
      help: 'How much wider the pocket is than the magnet. Raise it if the magnet will not go in.',
      onInput: (v) => change({ pocketFit: v }),
    }),
    backWall: sliderRow({
      label: 'Wall behind the magnet', ...RANGE.backWall, value: state.backWall, ...mm,
      help: 'Thinner holds better.',
      onInput: (v) => change({ backWall: v }),
    }),
    sliderGap: sliderRow({
      label: 'Spacing', ...RANGE.sliderGap, value: state.sliderGap, ...mm,
      help: 'More space between the magnets makes each click longer, and the slider bigger.',
      onInput: (v) => change({ sliderGap: v }),
    }),
    sheetHelperEnabled: toggleSwitch({
      label: 'Show the sheet', checked: state.sheetHelperEnabled,
      help: 'Lays your sheet over the back, to see that it fits. It changes nothing in the file.',
      onChange: (on) => { change({ sheetHelperEnabled: on }); if (on) turnToBack(); },
    }),

    // Font
    letterSpacing: sliderRow({
      label: 'Letter spacing', ...RANGE.letterSpacing, value: state.letterSpacing,
      format: (v) => `${Math.round(v * 100)}%`,
      parse: (typed) => typed / 100,
      help: 'Below zero the letters touch, so the outline prints as one piece.',
      onInput: (v) => change({ letterSpacing: v }),
    }),

    // Text (right panel)
    text: textField({
      label: 'Text', value: state.text, maxLength: TEXT_MAX,
      onInput: (v) => { change({ text: v, sourceName: v }); fonts.setSample(v); },
    }),
  };

  /** A sheet's width and length: the settings a block magnet's are in too, with another range. */
  const sheet = {
    magnetX: numberField({
      label: 'Sheet width', ...RANGE.magnetX, max: SHEET_MAX, value: state.magnetX, ...mm,
      onInput: (v) => change({ magnetX: v }),
    }),
    magnetY: numberField({
      label: 'Sheet length', ...RANGE.magnetY, max: SHEET_MAX, value: state.magnetY, ...mm,
      onInput: (v) => change({ magnetY: v }),
    }),
  };

  // Settings that are not a control's own kind of value, which `showSettings()` syncs by hand.
  const layout = segmentedControl<'4' | '6' | '8'>({
    label: 'Magnets in each half', value: '6',
    help: 'Each row more is one more click.',
    options: [{ value: '4', label: '4' }, { value: '6', label: '6' }, { value: '8', label: '8' }],
    onChange: (v) => change({ sliderLayout: Number(v) as SliderLayout }),
  });
  const presets = selectField({
    label: 'Common sizes', options: [{ value: 'custom', label: 'Custom' }],
    onChange: (id) => {
      const p = MAGNET_PRESETS.find((x) => x.id === id);
      if (!p || id === presetId(state)) return;
      change(p.shape === 'disc'
        ? { magnetDiameter: p.diameter!, magnetDepth: p.height }
        : { magnetX: p.x!, magnetY: p.y!, magnetDepth: p.height });
      syncControls(state, controlsNow());
    },
  });
  function showPresets() {
    setFieldOptions(presets, [
      { value: 'custom', label: 'Custom' },
      ...MAGNET_PRESETS.filter((p) => p.shape === state.magnetShape).map((p) => ({ value: p.id, label: p.label })),
    ], presetId(state));
  }

  /** The magnet the turn slider and a click on the model act on. */
  let selected = 0;
  const which = segmentedControl<string>({
    label: 'Turn magnet', value: '0',
    options: ['0', '1', '2', '3'].map((value) => ({ value, label: String(Number(value) + 1) })),
    onChange: (v) => { selected = Number(v); showTurn(); showMarkers(); },
  });
  const turn = sliderRow({
    label: 'Turn', min: 0, max: 355, step: 5, value: 0, unit: '°',
    onInput: (v) => change(turnMagnet(state, selected, v)),
  });
  function showTurn() {
    selected = clamp(selected, 0, state.magnetMode === 'none' ? 0 : state.magnetCount - 1);
    for (let i = 0; i < RANGE.magnetCount.max; i++) which.setOptionVisible(String(i), i < state.magnetCount);
    which.setValue(String(selected));
    turn.setValue(state.magnets[selected]?.rotation ?? 0);
  }

  const placeAgain = button({
    label: 'Place automatically', block: true, emphasis: 'secondary',
    onClick: () => change({ magnetPlacement: 'auto', magnets: [] }),
  });

  /** What the pocket comes to, and when to put the magnet in. */
  const pocket = el('p', { className: 'vl-hint' });
  function showPocket() {
    if (!shown || shown.s.magnetMode === 'none' || !shown.magnet.placed) {
      pocket.textContent = '';
      return;
    }
    const { s, magnet } = shown;
    const lines: string[] = [];
    if (s.productType === 'slider' && magnet.sliderPitch) {
      const clicks = magnet.sliderClicks ?? 0;
      lines.push(`A click every ${magnet.sliderPitch.toFixed(1)} mm, ${clicks} in all.`);
    }
    const wider = effectivePocketFit(s.pocketFit, s.magnetShape === 'disc' ? s.pocketProfile : 'round');
    const across = s.magnetShape === 'block'
      ? `${round2(s.magnetX + wider)} × ${round2(s.magnetY + wider)} mm`
      : `${s.pocketProfile === 'hex' ? '' : '⌀'}${round2(s.magnetDiameter + wider)} mm${s.pocketProfile === 'hex' ? ' between flats' : ''}`;
    lines.push(`Pocket: ${across}, ${magnet.pocketDepth.toFixed(1)} mm deep.`);
    if (s.magnetMode === 'embedded') {
      const z = s.backWall + magnet.pocketDepth;
      lines.push(`Pause the print at ${z.toFixed(2)} mm (layer ${Math.round(z / 0.2)} at 0.2 mm), drop the ${magnet.placed > 1 ? 'magnets' : 'magnet'} in, then resume.`);
    }
    pocket.textContent = lines.join(' ');
  }

  // One row for each color found: its filament under Colors, and its height under Raise.
  const colorRows = el('div', { className: 'mg-stack' });
  const raiseRows = el('div', { className: 'mg-stack' });
  function showColors() {
    const { palette } = state;
    colorRows.replaceChildren(
      paletteRow({ label: 'Body', value: rgbToHex(state.bodyRgb), onChange: (hex) => change({ bodyRgb: hexToRgb(hex) }) }),
      ...palette.map(({ quantRgb, filamentRgb }, i) => paletteRow({
        label: `Color ${i + 1}`,
        value: rgbToHex(filamentRgb),
        detected: rgbToHex(quantRgb),
        onChange: (hex) => {
          change({
            palette: state.palette.map((p, k) => (k === i ? { ...p, filamentRgb: hexToRgb(hex), userSet: true } : p)),
            // The row stands for every shape of its color, the ones recolored on their own too.
            componentColors: withoutColor(state.componentColors, i),
          });
          showRaise();
        },
      })),
      recoloredReset,
    );
    showRaise();
    applyVisibility();
  }
  function showRaise() {
    const { palette } = state;
    raiseRows.replaceChildren(...palette.map(({ filamentRgb, level }, i) => stepperRow({
      label: `Color ${i + 1}`, min: 0, max: MAX_LEVEL, value: level, swatch: rgbToHex(filamentRgb),
      format: (v) => (v ? `${round2(v * state.stepHeight)} mm` : 'Flat'),
      parse: (typed) => typed / state.stepHeight,
      onInput: (v) => raise(i, v),
    })));
  }
  const recoloredReset = button({
    label: 'Undo single shapes', block: true, emphasis: 'secondary',
    title: 'Every shape goes back to the color of its row',
    onClick: () => change({ componentColors: {} }),
  });
  function raise(color: number, level: number) {
    change({ palette: state.palette.map((p, k) => (k === color ? { ...p, level } : p)) });
  }

  // The kit's font block: the curated cards in the customer's own word, "Browse all" for the
  // whole library, and "Import a font".
  const fonts = fontChooser({
    fonts: FONTS.map(toPickerFont),
    curated: curatedFonts().map((f) => f.id),
    value: state.textFont,
    sample: state.text,
    supports: (f, text) => fontSupportsText(f.id, text),
    onChange: (id) => change({ textFont: id }),
    onImport: async (file) => {
      const { fonts: imported, files, failed } = await importFontFiles(file);
      // The font works either way; keeping its files is what makes it work the next time too.
      for (const [name, bytes] of files) void rememberBytes(host, 'font', name, bytes);
      return { fonts: imported.map(toPickerFont), failed };
    },
    host,
    fill: true,
  });

  const discFields = el('div', { className: 'mg-fields' }, [controls.magnetDiameter]);
  const blockFields = el('div', { className: 'mg-fields' }, [controls.magnetX, controls.magnetY]);
  const sheetFields = el('div', { className: 'mg-fields' }, [sheet.magnetX, sheet.magnetY]);

  const assembly = inlineDisclosure({
    openLabel: 'How to put it together',
    closeLabel: 'Hide',
    body: [
      el('p', { className: 'vl-hint', text: 'Put the magnets in with every second one flipped, so the poles alternate along each column. Do both pieces the same way: that is what makes it click.' }),
      el('p', { className: 'vl-hint', text: 'Glue them level with the face, let it dry, turn one piece over and lay it on the other.' }),
      el('p', { className: 'vl-hint', text: 'With Outline as its shape, the second piece is a mirror of the first so their edges line up. Text on it reads backwards.' }),
    ],
  });
  const helpChoose = button({ label: 'Help me choose', block: true, emphasis: 'secondary', onClick: () => void walkThrough() });

  const rail = settingsRail({
    label: 'Magnet settings',
    flush: true,
    items: [
      {
        id: 'type', label: 'Type', icon: ICONS.card,
        body: [controls.productType, controls.sliderMirrorBlank, assembly, helpChoose],
      },
      { id: 'size', label: 'Size', icon: ICONS.dimensions, body: [controls.fitSizeMm, controls.thickness, controls.imageMargin] },
      {
        id: 'shape', label: 'Shape', icon: ICONS.frame,
        body: [controls.baseShape, controls.cornerRadius, controls.bevelEdge, controls.bevelSize],
      },
      {
        id: 'colors', label: 'Colors', icon: ICONS.droplet,
        body: [controls.colorCount, controls.smoothing, controls.removeBg, colorRows],
      },
      { id: 'raise', label: 'Raise', icon: ICONS.layers, body: [raiseRows, controls.extrudeChamfer] },
      {
        id: 'magnet', label: 'Magnet', icon: ICONS.magnet,
        body: [
          controls.magnetMode, controls.magnetShape, presets, discFields, blockFields, controls.magnetDepth,
          layout, controls.sliderGap, controls.magnetCount, which,
          controls.sheetHelperEnabled, sheetFields, turn, placeAgain,
          controls.pocketProfile, controls.pocketFit, controls.backWall, pocket,
        ],
      },
      { id: 'font', label: 'Font', icon: ICONS.text, fill: true, body: [controls.letterSpacing, fonts] },
    ],
    // The open category is also what a click on the model does.
    // It opens its first one as it is made, before there is a stage.
    onChange: (id) => { if (started) openCategory(id); },
  });

  /** Hide what does not apply, never grey it. */
  function applyVisibility() {
    const s = state;
    const slider = s.productType === 'slider';
    const pockets = s.magnetMode !== 'none';
    const disc = s.magnetShape === 'disc';
    const image = source.mode === 'image';
    const text = source.mode === 'text';
    const turned = pockets ? !disc && !slider : s.sheetHelperEnabled;

    controls.sliderMirrorBlank.hidden = !slider;
    assembly.hidden = !slider;
    controls.cornerRadius.hidden = s.baseShape !== 'roundedRect' && s.baseShape !== 'rectangle';
    controls.bevelSize.hidden = !s.bevelEdge;
    controls.colorCount.hidden = !image;
    controls.smoothing.hidden = !image;
    controls.removeBg.hidden = text;
    recoloredReset.hidden = !Object.keys(s.componentColors).length;
    controls.extrudeChamfer.hidden = !s.palette.some((p) => p.level > 0);

    controls.magnetMode.setOptionVisible('none', !slider);
    controls.magnetShape.hidden = !pockets;
    presets.hidden = !pockets;
    discFields.hidden = !pockets || !disc;
    blockFields.hidden = !pockets || disc;
    controls.magnetDepth.hidden = !pockets;
    layout.hidden = !slider;
    controls.sliderGap.hidden = !slider;
    controls.magnetCount.hidden = !pockets || slider;
    which.hidden = !pockets || !turned || s.magnetCount < 2;
    controls.sheetHelperEnabled.hidden = pockets;
    sheetFields.hidden = pockets || !s.sheetHelperEnabled;
    turn.hidden = !turned;
    placeAgain.hidden = !pockets || slider || s.magnetPlacement !== 'manual';
    controls.pocketProfile.hidden = !pockets || !disc;
    controls.pocketFit.hidden = !pockets;
    controls.backWall.hidden = s.magnetMode !== 'embedded';
    pocket.hidden = !pockets;

    rail.setVisible('font', text);
    rail.refresh();
  }

  /** The least the size and the thickness go to follows the magnet. */
  function showFit() {
    const least = minSize(state);
    controls.fitSizeMm.setBounds(least, Math.max(RANGE.fitSizeMm.max, least));
    controls.thickness.setBounds(minThickness(state), RANGE.thickness.max);
    controls.fitSizeMm.setValue(state.fitSizeMm);
    controls.thickness.setValue(state.thickness);
  }

  const controlsNow = () => (state.magnetMode === 'none' ? { ...controls, ...sheet } : controls);

  /** Put `state` into every control, and keep only what the controls can show. */
  function showSettings() {
    showFit();
    syncControls(state, controlsNow());
    layout.setValue(String(state.sliderLayout) as '4' | '6' | '8');
    showPresets();
    showTurn();
    showColors();
    fonts.setValue(state.textFont);
    fonts.setSample(state.text);
    showSource();
    applyVisibility();
    showMarkers();
  }

  /**
   * A slider's magnets stand in a grid, which most pictures' outlines have no room for, and a
   * fridge magnet's size is not a slider's. So the one moment the app knows it will not fit, it
   * offers the ways out.
   */
  function makeSlider(patch: Partial<MagnetSettings> = {}) {
    const { settings, size } = asSlider({ ...state, ...patch });
    const use = (more: Partial<MagnetSettings> = {}) => {
      if (gone) return;
      change({ ...settings, ...more });
      showSettings();
    };
    if (settings.baseShape !== 'outline' && settings.fitSizeMm >= minSize(settings)) {
      use();
      return;
    }
    const kept = Math.max(size, settings.fitSizeMm);
    const rounded = Math.max(size, minSize({ ...settings, baseShape: 'roundedRect' }));
    let answer: Partial<MagnetSettings> = {};
    dialog({
      title: 'A slider needs room for its magnets',
      content: el('p', { text: `Its ${2 * settings.sliderLayout} magnets stand in rows, and an outline often has no room for them.` }),
      onClose: () => use(answer),
      actions: [
        { label: `Keep the shape, ${kept} mm`, onClick: () => { answer = { fitSizeMm: kept }; } },
        { label: `Rounded, ${rounded} mm`, primary: true, onClick: () => { answer = { baseShape: 'roundedRect', fitSizeMm: rounded }; } },
      ],
    });
  }

  async function walkThrough() {
    const answer = await openMagnetWizard({ shape: state.magnetShape });
    if (!answer || gone) return;
    const { preset: p } = answer;
    const patch: Partial<MagnetSettings> = {
      productType: answer.productType,
      magnetMode: answer.mode,
      ...(answer.sliderLayout ? { sliderLayout: answer.sliderLayout } : {}),
      ...(answer.shape ? { magnetShape: answer.shape } : {}),
      ...(p ? { magnetDepth: p.height } : {}),
      ...(p?.diameter ? { magnetDiameter: p.diameter } : {}),
      ...(p?.x && p.y ? { magnetX: p.x, magnetY: p.y } : {}),
    };
    if (answer.productType === 'slider') {
      makeSlider(patch);
      return;
    }
    change(patch);
    showSettings();
  }

  // ---------------------------------------------------------------------------
  // What the customer brings in (right panel)
  // ---------------------------------------------------------------------------
  const picturePanel = el('div', { className: 'mg-stack' });
  const vectorPanel = el('div', { className: 'mg-stack' });
  const textPanel = el('div', { className: 'mg-stack' }, [controls.text]);
  const samples = sampleGrid({
    heading: 'Or start from one of these',
    items: SAMPLES.map(({ src, name }) => ({ src, label: name, id: name })),
    onPick: (_item, i) => void bringIn(SAMPLES[i]!.name, SAMPLES[i]!.load, false),
  });
  const adjustImage = button({
    label: 'Adjust image', icon: ICONS.sliders, block: true, emphasis: 'secondary',
    onClick: () => {
      const { picture } = source;
      if (picture) adjust(picture.base, picture.adjust, state.sourceName);
    },
  });
  picturePanel.append(
    dropZone({
      title: 'Drop an image', text: 'or click to browse', note: 'PNG, JPG or WebP',
      accept: 'image/png,image/jpeg,image/webp',
      bubble: true,
      pick: (browse) => chooseFile(host, PICTURES, browse),
      onFiles: ([file]) => { if (file) takeFile(file); },
    }),
    adjustImage,
    samples,
  );
  vectorPanel.append(dropZone({
    title: 'Drop an SVG', text: 'or click to browse', note: 'Each color becomes a part',
    accept: '.svg,image/svg+xml',
    bubble: true,
    pick: (browse) => chooseFile(host, VECTORS, browse),
    onFiles: ([file]) => { if (file) takeFile(file); },
  }));

  const sources = sourceCards<SourceMode>({
    options: [
      { value: 'image', label: 'Image', icon: ICONS.image },
      { value: 'svg', label: 'SVG', icon: ICONS.svg },
      { value: 'text', label: 'Text', icon: ICONS.text },
    ],
    value: source.mode,
    onChange: (mode) => {
      showPanel(mode);
      if (mode === source.mode) return;
      // Back to what this source still holds. With nothing yet, its panel is there to bring it in.
      if (mode === 'text') useSource('text', state.text);
      else if (mode === 'image' ? source.picture : source.svg) useSource(mode, state.sourceName);
    },
  });
  function showPanel(mode: SourceMode) {
    sources.setValue(mode);
    picturePanel.hidden = mode !== 'image';
    vectorPanel.hidden = mode !== 'svg';
    textPanel.hidden = mode !== 'text';
  }
  function showSource() {
    showPanel(source.mode);
    adjustImage.hidden = !source.picture;
    samples.setSelected(source.mode === 'image' ? state.sourceName : null);
  }

  function takeFile(file: File) {
    const vector = /\.svg$/i.test(file.name) || file.type === 'image/svg+xml';
    if (!vector && !file.type.startsWith('image/')) {
      toast('Use a PNG, JPG, WebP or SVG file.', { kind: 'warn' });
      return;
    }
    // Kept the moment it arrives, for a host that offers it to the next design too.
    void rememberFile(host, vector ? 'svg' : 'image', file);
    if (!vector) {
      void bringIn(file.name, () => loadFileToImage(file), true);
      return;
    }
    file.text().then((svg) => {
      if (gone) return;
      source.svg = svg;
      useSource('svg', file.name);
    }).catch(() => toast('Could not read that SVG.', { kind: 'error' }));
  }

  /** A picture on its way in. The customer's own goes through "Adjust image" first; the samples
   *  need no adjusting. */
  async function bringIn(name: string, read: () => Promise<RgbaImage>, own: boolean) {
    busy.show('Reading the image…');
    try {
      const picture = await read();
      if (gone) return;
      if (own) adjust(picture, DEFAULT_PREPROCESS, name);
      else usePicture(picture, picture, DEFAULT_PREPROCESS, name);
    } catch (err) {
      console.error(err);
      toast(`Could not read that image: ${err instanceof Error ? err.message : String(err)}`, { kind: 'error' });
    } finally {
      if (!loop.busy) busy.hide();
    }
  }

  function adjust(base: RgbaImage, from: PreprocessParams, name: string) {
    openAdjustImage({
      base,
      // A new picture starts with its background off; one adjusted again keeps what was chosen.
      adjust: { ...from, keepBackground: base === source.picture?.base && !state.removeBg },
      onDone: (image, adjusted) => usePicture(base, image, adjusted, name),
    });
  }

  function usePicture(base: RgbaImage, image: RgbaImage, adjusted: PreprocessParams, name: string) {
    if (base !== source.picture?.base) state = { ...state, removeBg: true };
    source.picture = { base, image, adjust: adjusted };
    useSource('image', name);
  }

  // On the window: a file dropped beside the zone would otherwise open in place of the app.
  const onDragOver = (e: DragEvent) => e.preventDefault();
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer?.files?.[0];
    if (file) takeFile(file);
  };
  window.addEventListener('dragover', onDragOver);
  window.addEventListener('drop', onDrop);
  teardown.push(() => {
    window.removeEventListener('dragover', onDragOver);
    window.removeEventListener('drop', onDrop);
  });

  // ---------------------------------------------------------------------------
  // Undo, redo and Reset
  // ---------------------------------------------------------------------------
  const historyRow = historyControls({ onUndo: () => history.undo(), onRedo: () => history.redo() });
  const history = undoHistory({
    snapshot: () => JSON.stringify(state),
    // Our own step, not a file: not `readSettings`, which is for what comes from outside.
    apply: (step) => useSettings(JSON.parse(step) as MagnetSettings),
    onState: (s) => historyRow.setState(s),
    keys: true,
  });

  // Resets the settings and keeps the picture and the text: they are the customer's.
  const reset = button({
    label: 'Reset',
    icon: ICONS.rotateLeft,
    emphasis: 'secondary',
    onClick: () => {
      useSettings({ ...DEFAULT_SETTINGS, sourceName: state.sourceName, text: state.text }, true);
      toast('Settings reset', { kind: 'ok' });
    },
  });

  // ---------------------------------------------------------------------------
  // Projects
  // ---------------------------------------------------------------------------
  const suggestName = () => (state.productType === 'slider' ? 'Slider' : 'Magnet');

  /** The project file. It carries its own picture or SVG; text is in the settings. */
  function buildProject() {
    const { mode, picture, svg } = source;
    return {
      v: 2,
      settings: state,
      source: mode === 'text' ? null : mode === 'svg' ? svg : picture && pictureToDataUrl(picture.image),
      sourceMode: mode,
    };
  }

  /** Put a project on screen: a file, or one a host kept. */
  async function openProject(raw: unknown) {
    const project = raw as { settings?: Record<string, unknown>; source?: unknown; sourceMode?: string };
    if (!project?.settings || typeof project.settings !== 'object') throw new Error('This project has no settings.');
    const held = typeof project.source === 'string' ? project.source : null;
    // Read all of it before anything on screen changes.
    const picture = held && project.sourceMode !== 'svg' && project.sourceMode !== 'text' ? await dataUrlToPicture(held) : null;
    if (gone) return;
    const { settings, lostFont } = readSettings(project.settings, (id) => FONTS.some((f) => f.id === id));

    if (project.sourceMode === 'text') source.mode = 'text';
    else if (picture) {
      source.picture = { base: picture, image: picture, adjust: DEFAULT_PREPROCESS };
      source.mode = 'image';
    } else if (held) {
      source.svg = held;
      source.mode = 'svg';
    }
    source.version += 1;
    loop.invalidate();
    useSettings(settings, true);
    history.reset();
    if (lostFont && source.mode === 'text') {
      toast('This design uses a font of your own. Import the font again to get the same letters.', { kind: 'warn' });
    }
  }

  /** The project a host has open, so Save overwrites it rather than piling up copies. */
  let currentProjectId: string | undefined;

  /** A still of the 3D view, for the Open list. A save is worth doing without one. */
  function capturePreview(): string | undefined {
    try {
      return stageCanvas.querySelector('canvas')?.toDataURL('image/png');
    } catch {
      return undefined;
    }
  }

  async function saveToHost() {
    if (!host) return;
    const suggested = suggestName();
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
        params: buildProject(),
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
    let projects: Awaited<ReturnType<DesktopHost['listProjects']>>;
    try {
      projects = await host.listProjects();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not read your projects', { kind: 'error' });
      return;
    }
    if (!projects.length) {
      toast('No saved projects yet', { kind: 'warn' });
      return;
    }
    const list = el('div', { className: 'mg-project-list' });
    const handle = dialog({ title: 'Open a project', content: list });
    for (const p of projects) {
      list.append(listRow({
        label: p.name,
        thumb: p.preview ? hostAssetUrl(host, p.preview) : undefined,
        onClick: () => {
          handle.close();
          void openHostProject(p.id);
        },
      }));
    }
  }

  async function openHostProject(projectId: string) {
    if (!host) return;
    try {
      const project = await host.loadProject(projectId);
      await openProject(project.params);
      currentProjectId = project.id;
      toast(`Opened "${project.name}"`, { kind: 'ok' });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not open the project', { kind: 'error' });
    }
  }

  // ---------------------------------------------------------------------------
  // Download, Save, Load
  // ---------------------------------------------------------------------------
  async function handleExport() {
    // The build of what the controls show now: `settled()` waits for one still running, the trace
    // in it too, and refuses, with its reason, when it failed or carries an error.
    const { parts, s } = await loop.settled();
    const name = `${s.productType === 'slider' ? 'slider' : 'magnet'}-${Math.round(s.fitSizeMm)}mm.3mf`;
    if (host) {
      // With a host the file goes to the host's own export path rather than the browser's
      // download bar.
      const { indexed } = await host.exportToLibrary({ name, bytes: buildThreeMF(parts) }, { designer: 'Fridge Magnet Generator' });
      toast(indexed ? 'Exported to your library' : `Exported as ${name}`, { kind: 'ok' });
      return;
    }
    downloadThreeMF(parts, name);
    licenseAfterExport();
  }

  const footer = sidebarFooter({
    // The host draws Save and Open itself when it owns projects; two Save buttons that
    // do different things is worse than either one alone. `Boolean(...)`, not `isDesktop()`:
    // a desktop host without the capability still needs these.
    hostOwnsProjects: Boolean(host?.registerProject),
    formats: [{ id: '3mf', label: '3MF' }],
    onExport: handleExport,
    onSave: () => {
      if (host) { void saveToHost(); return; }
      downloadFile(JSON.stringify(markProject(PROJECT_FILE, buildProject())), 'magnet-project.json', 'application/json');
      toast('Project saved', { kind: 'ok' });
    },
    onLoad: (file?: File) => {
      if (host) { void openFromHost(); return; }
      if (!file) return;
      void readProjectFile(file, async (data) => {
        await openProject(data);
        toast('Project loaded', { kind: 'ok' });
      }, PROJECT_FILE);
    },
    onHelp: () => {
      dialog({
        title: 'Image to Magnet help',
        content: el('div', {}, [
          el('p', { text: 'Bring in a picture or an SVG on the right, or type a word. Every setting is on the left, one category at a time.' }),
          el('p', { text: 'With Colors open, click a shape on the model to change its color. With Raise open, a click lifts that color. With Magnet open, drag a magnet to where you want it.' }),
          el('p', { text: 'Glued: the pocket is open at the back, and you glue the magnet in after printing. Sealed: pause the print at the height shown under Magnet, drop the magnet in, and resume. Sheet: the back stays flat for magnetic sheet.' }),
          el('p', { text: 'Download 3MF gives a file for your slicer, with each color as its own part. Print it as it lies, back down: it needs no supports.' }),
          el('p', { text: 'Save keeps your design as a file; Load opens it again.' }),
        ]),
        actions: [{ label: 'Got it', primary: true }],
      });
    },
    themeStorageKey: 'magnet-generator-theme',
  });

  // ---------------------------------------------------------------------------
  // Stage
  // ---------------------------------------------------------------------------
  type View = '3d' | 'front' | 'back';
  const ANGLES = { '3d': 'iso', front: 'top', back: 'bottom' } as const;
  // `every`: each problem on a line of its own with what to do about it, never only the first.
  const status = stageStatus('Building…', { every: true });
  // Waits a moment before it shows, so a quick build never flashes it.
  const busy = busyChip({ defaultText: 'Building…', delay: 250 });
  const stageCanvas = el('div', { className: 'mg-stage-canvas' });
  const hint = el('p', { className: 'vl-stage__hint', text: TURN_HINT });
  const viewBar = previewBar<View>({
    label: 'View',
    modes: {
      label: 'View',
      options: [{ value: '3d', label: '3D' }, { value: 'front', label: 'Front' }, { value: 'back', label: 'Back' }],
      value: '3d',
      onChange: (v) => { turnedToBack = false; showView(v); },
    },
  });

  const shell = appShell({
    topbar: topbarLinks({ themeToggle: false }),
    // The phone layout watches the window for as long as the page lives, so it is for the web
    // page alone: a host takes the generator down again.
    phone: !host,
    left: {
      compact: true,
      header: [generatorHeader({ title: 'Image to Magnet', hideCredit: true })],
      scroll: [rail],
      footer: [buttonRow(historyRow, reset)],
      credit: panelCredit({ title: 'Image to Magnet', updates: { entries: CHANGELOG, title: 'Updates' } }),
    },
    stage: [stageCanvas, stageTools([stageRow([viewBar.root])]), busy, status.root, hint],
    right: { scroll: [sources.root, picturePanel, vectorPanel, textPanel], footer: [footer] },
  });
  container.append(shell.root);

  const viewer = createViewer(stageCanvas, { frame: { fill: 0.6 }, forceContextLoss: true });
  mountPlatePicker(shell.stage, viewer);

  /** The app turned the model over to show the magnets, so it may turn it back. */
  let turnedToBack = false;
  let view: View = '3d';
  function showView(next: View) {
    view = next;
    viewBar.setValue(view);
    viewer.setView(ANGLES[view]);
  }
  // Turned by hand, it is their angle: no build frames the model again, and no category turns it back.
  let before = viewer.camera.position.clone();
  viewer.controls.addEventListener('start', () => {
    refitNext = false;
    before = viewer.camera.position.clone();
  });
  viewer.controls.addEventListener('end', () => {
    if (!viewer.camera.position.equals(before)) turnedToBack = false;
  });
  /** The magnets are on the back: put the camera where the work is. */
  function turnToBack() {
    if (view === 'back') return;
    showView('back');
    turnedToBack = true;
  }

  function showHint() {
    const { productType, magnetMode, sheetHelperEnabled } = state;
    const magnet = productType === 'slider'
      ? 'Drag a magnet to move them all.'
      : magnetMode !== 'none'
        ? 'Drag a magnet to move it, or click the model to put it there.'
        : sheetHelperEnabled ? 'Drag the sheet to move it.' : TURN_HINT;
    const open = rail.getValue() ?? '';
    hint.textContent = open === 'magnet' ? magnet : HINTS[open] ?? TURN_HINT;
  }

  function openCategory(id: string) {
    viewer.clearHighlight();
    if (id === 'magnet') {
      if (state.magnetMode !== 'none' || state.sheetHelperEnabled) turnToBack();
    } else if (turnedToBack && (id === 'colors' || id === 'raise')) {
      // Colors are on the front.
      showView('3d');
      turnedToBack = false;
    }
    showMarkers();
  }

  // ---- Clicking the model: what it does is the open category's business.
  viewer.onPartPick((index, { clientX: x, clientY: y }) => {
    const category = rail.getValue();
    const part = index === null ? null : shown?.parts[index];
    if (category === 'magnet') {
      viewer.clearHighlight();
      const at = part && state.productType === 'magnet' && viewer.pickPoint(x, y);
      if (at) moveMagnet(selected, [at[0], at[1]]);
      return;
    }
    // A slider's second half has the same shapes, under names that start with its own.
    const inlay = part && /inlay-(\d+)-\d+$/.exec(part.name);
    if (category === 'colors' && part) {
      const name = inlay?.[0];
      colorPopover({
        x, y, value: rgbToHex(part.colorRgb),
        onSelect: (hex) => {
          const rgb = hexToRgb(hex);
          if (name) change({ componentColors: { ...state.componentColors, [name]: rgb } });
          else change({ bodyRgb: rgb });
          showColors();
        },
        onClose: () => viewer.clearHighlight(),
      });
      return;
    }
    if (category === 'raise' && inlay) {
      const color = Number(inlay[1]);
      raise(color, ((state.palette[color]?.level ?? 0) + 1) % (MAX_LEVEL + 1));
      showColors();
    }
    viewer.clearHighlight();
  });

  // ---- Magnets, dragged on the model.
  const placed = () => shown?.magnet.positions ?? [];

  function moveMagnet(index: number, at: readonly [number, number]) {
    if (state.magnetMode === 'none') {
      const rotation = state.magnets[0]?.rotation ?? 0;
      change({ magnets: [{ x: round1(at[0]), y: round1(at[1]), rotation }, ...state.magnets.slice(1)] });
    } else change(placeMagnet(state, placed(), index, at));
  }

  /** A drag under way, and for a slider, where its magnets stood. */
  let dragging: { offset: { x: number; y: number } } | null = null;
  const magnetMarkers = markers(viewer, {
    onDrag: (index, { from, to }, phase) => {
      if (phase === 'start') {
        selected = state.productType === 'slider' ? 0 : index;
        dragging = { offset: state.sliderArrayOffset };
        showTurn();
        showMarkers();
      } else if (phase === 'end') {
        dragging = null;
        // The build of where it was let go may be on screen already.
        if (shown) keepArrayInside(shown);
      } else if (state.productType === 'slider' && dragging) {
        const { offset } = dragging;
        change({ sliderArrayOffset: { x: round1(offset.x + to[0] - from[0]), y: round1(offset.y + to[1] - from[1]) } });
      } else moveMagnet(selected, to);
    },
  });

  function showMarkers() {
    showHint();
    const now = shown && markersFor(state, shown.magnet, shown.s);
    magnetMarkers.set(now && {
      at: now.positions.map(([x, y], i) => ({ x, y, turnDeg: now.rotations[i] })),
      outline: now.outline,
      radius: now.radius,
      size: now.size,
      // A slider's magnets move as one, so none of them is the selected one.
      active: state.productType === 'slider' ? undefined : selected,
      interactive: rail.getValue() === 'magnet',
    });
  }

  // ---------------------------------------------------------------------------
  // Start
  // ---------------------------------------------------------------------------
  // The first model: the first sample. A project a host hands over meanwhile comes before it.
  started = true;
  showSettings();
  const first = SAMPLES[0]!;
  first.load().then((picture) => {
    if (!gone && !source.version) usePicture(picture, picture, DEFAULT_PREPROCESS, first.name);
  }).catch((err) => {
    console.error(err);
    if (!gone && !source.version) status.set('Bring in a picture, an SVG or text to start.');
  });

  // Hand the host what it needs to own projects for this generator: autosave, Save, Open, Rename
  // and the rest are then the host's, drawn once for every generator. Absent on the web.
  host?.registerProject?.({
    getState: buildProject,
    applyState: openProject,
    capturePreview,
    suggestName,
  });
  // Only when the host is *not* owning projects: with `registerProject` it opens the arriving
  // project itself, and doing it here too would open it twice.
  if (!host?.registerProject) {
    const arrivingWith = host?.initialProjectId?.();
    if (arrivingWith) void openHostProject(arrivingWith);
  }

  return () => {
    gone = true;
    // Dialogs and the color picker live on <body>, outside the container cleared below.
    closeAllDialogs();
    closeColorPopover();
    for (const undo of teardown) undo();
    history.dispose();
    loop.dispose();
    worker.dispose();
    magnetMarkers.dispose();
    viewer.dispose();
    container.replaceChildren();
  };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** The size of these parts together, mm. */
function sizeOf(parts: readonly MagnetPart[]): [number, number, number] {
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (const { vertProperties: v, numProp } of parts) {
    for (let i = 0; i < v.length; i += numProp) {
      for (let axis = 0; axis < 3; axis++) {
        lo[axis] = Math.min(lo[axis]!, v[i + axis]!);
        hi[axis] = Math.max(hi[axis]!, v[i + axis]!);
      }
    }
  }
  return parts.length ? [hi[0]! - lo[0]!, hi[1]! - lo[1]!, hi[2]! - lo[2]!] : [0, 0, 0];
}

import '@vostok/ui-kit/styles.css';
import './style.css';

import {
  appShell,
  topbarLinks,
  generatorHeader,
  panelCredit,
  sidebarFooter,
  setExportLabel,
  setExportNote,
  settingsRail,
  section,
  sourceCards,
  previewBar,
  stageTools,
  stageRow,
  stagePanel,
  stageStatus,
  diagnosticsList,
  buildLoop,
  undoHistory,
  historyControls,
  lengthUnits,
  button,
  buttonRow,
  slider,
  sliderRow,
  stepperRow,
  toggleSwitch,
  segmentedControl,
  selectField,
  setFieldOptions,
  syncControls,
  textField,
  fontChooser,
  dropZone,
  toast,
  dialog,
  readProjectFile,
  markProject,
  closeAllDialogs,
  closeAllDrawers,
  licenseAfterExport,
  bindExternalLinks,
  el,
  ICONS,
  type DesktopHost,
  type ProjectShape,
} from '@vostok/ui-kit';
import { BRAND } from '@vostok/brand';
import { openSymbolChooser } from '@vostok/ui-kit/symbols';
import { createViewer } from '@vostok/viewer';
import { FONTS, fontFamilyFor, installFontFaces } from '@vostok/fonts';
import { LOGO_FEATURED, LOGO_FONTS, LOGO_TEXT_FONTS } from './logoFonts';
import {
  CUSTOM_PLATE_ID,
  CUSTOM_SHEET_ID,
  CUSTOM_SIZE_LIMITS,
  DEFAULT_PARAMS,
  MACHINES,
  SHEETS,
  STOCKS,
  type Artwork,
  type BoxParams,
  type FoldMode,
  type LogoKind,
  type Op,
  type Panel,
  type SolveResult,
  type StyleId,
} from './types';
import { OP_COLOR } from './export/paths';
import { solve, fitSubject, fitToSheet, machineById, sheetFor, stockById, type SizeLimits } from './geometry/solve';
import { logoFaces, logoHost } from './geometry/marks';
import { readText, textArtwork } from './ui/artwork';
import { svgArtwork } from './ui/svgLogo';
import { openSvgWizard } from './ui/svgWizard';
import { STYLES, hangMode, hangModes, styleEcma, styleMeta, windowHost } from './geometry/styles';
import { buildRig, type FoldRig } from './fold/rig';
import { createFlatView, styleIcon } from './ui/flatView';
import { CHANGELOG } from './changelog';
import { CUT_LIMITS, LAYER_HEIGHTS, defaultSheet, readSettings } from './settings';
import { buildCutFiles, downloadCutFiles } from 'virtual:cut-pack';
import {
  MAKERLAB,
  initMakerlab,
  isEmbedded as mlEmbedded,
  isReady as mlReady,
  can as mlCan,
  sdkExport,
  sdkToast,
  isExportCancelled,
  needsUpdate,
  type MakerlabExportOptions,
} from 'virtual:makerlab';
import {
  BLANK_COVER,
  MAKERLAB_LAYER_HEIGHT_MM,
  cutExport,
  exportNote,
  printExport,
} from './export/makerlabArtifacts';
import { buildObjMtlPlates, bytesToArrayBuffer, downloadFile, textToArrayBuffer } from '@vostok/export';
import { exportToHost, type HostLink, type HostReport } from '@vostok/export/makerlab';
import {
  buildPrintable,
  buildPrintableFile,
  minHingeWidthMm,
  sandwichThicknessMm,
  sheetThicknessMm,
  tucksInside,
} from './export/printable';

/** What the Length, Width and Height sliders offer, mm; "Resize to fit" keeps to it too. */
const SIZE_LIMITS: SizeLimits = { min: [20, 20, 8], max: [260, 260, 200] };

/** A project file is the box's `params`: every one saved carries its style and its three sizes,
 *  so a file without them, or one another app saved, is refused on Load. */
const PROJECT_FILE: ProjectShape = { app: 'foldbox', keys: ['style', 'lengthMm', 'widthMm', 'heightMm'] };

/**
 * Builds the generator into `container` and returns its teardown.
 *
 * `host` is absent on the web, and every capability it carries has a browser fallback this
 * generator already implements — Save becomes a JSON download, Load a file picker, Export a
 * download. That is what keeps one source building for both.
 */
export function mount(container: HTMLElement, host?: DesktopHost): () => void {
  // Outbound links go to the user's real browser rather than to this window, which has no
  // address bar and so no way back. One delegated listener, and a no-op on the web.
  bindExternalLinks(host);

  /** Everything the teardown has to undo, in the order it was set up. */
  const cleanups: (() => void)[] = [];

  /* The faces the logo offers, declared to the document from the SAME files `getFont` reads
     the outlines from, so the font tiles preview in them. Not `@vostok/fonts/fonts.css`: it
     declares every face, and the offline build would then carry each one twice, once for the
     sheet and once for the outlines. Declared through the FontFace API, which a host whose
     policy is `style-src 'self'` lets through where it refuses an inline <style>.
     `document.fonts` outlives the container a host clears, so the teardown takes them away. */
  cleanups.push(installFontFaces(LOGO_FONTS));

  /** Named, and not an inline closure, because the export path hands the same hook to a second
   *  `initMakerlab` when it finds the connection down. */
  function makerlabDisconnected(): void {
    const msg = 'Disconnected from MakerLab. Reload the MakerWorld page to export again.';
    status.set(msg, 'warn');
    toast(msg, { kind: 'warn' });
  }

  /* MakerLab handshake, as early as it can go (MakerWorld build only; the stub's `MAKERLAB` is
     the literal `false` everywhere else, so this is dead code there).

     First, not last, for the reason the clicker learned: the host gives the app a short window
     to say hello, and a mount that builds the whole UI before it starts can miss it. Nothing
     here needs the UI. Every export re-checks `mlReady()` at the moment it acts, and the
     disconnect callback only runs long after `status` below exists. */
  if (MAKERLAB) {
    void initMakerlab({ onDisconnect: makerlabDisconnected }).then((ctx) => {
      if (ctx) console.log('[MakerLab] connected, capabilities:', (ctx as { capabilities?: string[] }).capabilities);
    });
  }

  /*
    Fold-up box generator.

    A style builder emits panels; `buildNet` derives the cut outline AND the fold tree
    from the same panels, so the dieline and the animation can never disagree. Nothing
    runs in a worker — the whole solve is straight-line 2D polygon work on a few dozen
    panels, and keeping it synchronous means a slider drag has no async flicker in it.

    Layout is the house three-column shell (apps/generator-template/README.md):
      LEFT    cutting or printing, pinned under the name; then every setting, on the settings
              rail: one category open at a time, each one a thing the customer would name
              (Box, Size, Lid, Window, Logo... then Card and Cutting, or Printing)
      STAGE   the box folding itself, or its flat blank
      RIGHT   what the build found, and Download at its foot
  */

  /** Is the cut half of the app in this build? See `cutPackPlugin` in vite.config.ts:
   *  `pnpm dev` and `pnpm build` (the site) run `--mode full`; `dev:print` is the
   *  print-only app, and every `if (CUT)` below is compiled out of it. */
  const CUT = __FOLDBOX_CUT__;

  // ---------------------------------------------------------------------------
  // 1. STATE
  // ---------------------------------------------------------------------------
  // `DEFAULT_PARAMS` is written for the full app, which opens on cutting. The
  // print-only build has no cut mode to open on, and starting it on `makeMode: 'cut'`
  // with an A4 sheet selected would put a paper size under a build plate. `printOnly`
  // is the one place that correction lives — everything downstream reads `params`.
  /** Which structures the print-only build offers.
   *
   *  Three exclusions, for three different reasons. A GLUED LAP is a joint a printed
   *  sheet cannot make well — glue does not take to PLA the way it takes to board —
   *  which rules out the tuck carton, the snap-lock, the gable and the sleeve. The
   *  DIVIDER is ruled out from the other end: it is not a box at all but a set of
   *  slotted strips that hold each other up by friction, and at 0.4 mm of plastic they
   *  have neither the stiffness nor the grip that card gives them. WEBBED CORNERS are
   *  ruled out by how the sheet slices — see `StyleMeta.webbedCorners`; their hinges
   *  run at 45 degrees, which is the one direction the solid layer's own extrusions
   *  also run, so the fold comes out as bead-to-bead adhesion and splits.
   *
   *  Read off the style rather than listed by id, so a structure added later cannot
   *  quietly arrive in the print build carrying a fold the sheet cannot make. */
  function isPrintStyle(id: StyleId): boolean {
    const meta = styleMeta(id);
    return meta.glueFree && !meta.webbedCorners && id !== 'divider';
  }

  // The layer height the MakerLab build prints at, the merge flag, the placeholder cover and
  // the export note all live in `export/makerlabArtifacts.ts`, with the reasoning: they are
  // pure values, and there they are checked by `tests/makerlab.mts` rather than by eye.

  function printOnly(p: BoxParams): BoxParams {
    // Every way params arrive — defaults, a loaded project, the host's project list — comes
    // through here, so this is the one place the MakerLab lock has to live.
    if (MAKERLAB) p = { ...p, layerHeightMm: MAKERLAB_LAYER_HEIGHT_MM };
    if (CUT) return p;
    return {
      ...p,
      // A project saved with a structure this build does not offer lands on the default.
      style: isPrintStyle(p.style) ? p.style : DEFAULT_PARAMS.style,
      makeMode: 'print',
      sheetId: p.makeMode === 'print' ? p.sheetId : defaultSheet('print'),
      filmInsert: false,
    };
  }

  let params: BoxParams = printOnly({ ...DEFAULT_PARAMS });
  let result: SolveResult | null = null;
  /** The logo as polygons, resolved once per edit rather than per solve.
   *
   *  Everything else here is synchronous — that is the whole design of this app — and a
   *  font is a fetch. So the artwork is built when the TEXT or the FACE changes, and the
   *  solve takes it as plain rings. A size slider then costs no await and no flicker. */
  let artwork: Artwork | null = null;
  /** Which artwork request is the current one. A slow font arriving after the user has
   *  typed on must not overwrite what they can see. */
  let artworkJob = 0;
  let rig: FoldRig | null = null;
  /** Master fold scrub, 0 = flat blank, 1 = closed box. */
  let progress = 1;
  let playing = false;
  /** The mode the USER last asked for. A style with nothing to fold — a divider, whose
   *  parts are just slotted strips — is forced to the dieline, and without remembering
   *  the choice separately that force was permanent: picking a real box afterwards left
   *  the stage on the dieline while the pill claimed to be on Fold. */
  let wantedMode: 'flat' | 'fold' = 'fold';

  const CARD_COLORS: Record<string, { color: string; edge: string }> = {
    kraft300: { color: '#c8a273', edge: '#6d4f2c' },
    default: { color: '#eae6df', edge: '#8d867c' },
  };

  // ---------------------------------------------------------------------------
  // 2. REBUILD
  // ---------------------------------------------------------------------------
  /** The next build may move the camera: another box, a loaded project, Reset. It waits here
   *  because a logo still loading can put a build of its own in between. */
  let refitNext = false;

  /* The kit's build loop, though the solve itself is synchronous: an export awaits
     `settled()`, so a Download pressed inside the 90 ms after an edit builds that edit first,
     and one pressed after a solve that failed is refused instead of saving the box before it. */
  const loop = buildLoop<SolveResult>({
    debounceMs: 90,
    run: () => {
      try {
        return solve(params, artwork);
      } catch (err) {
        throw new Error(`Could not build that box: ${(err as Error).message}`);
      }
    },
    onResult: showResult,
    onError: (err) => {
      refitNext = false;
      status.set(err.message, 'error');
    },
    // A box with an error would not fold: an export is refused in that error's own words.
    diagnose: (r) => r.diagnostics,
  });
  cleanups.push(() => loop.dispose());

  function triggerRebuild(refit = false): void {
    if (refit) refitNext = true;
    loop.request();
    history.note();
  }

  /** The box as the settings stand now, for an export: the logo being typed or loaded lands
   *  first, then the build it asks for. Rejects when that box cannot be built or would not fold. */
  async function settled(): Promise<SolveResult> {
    if (artworkQueued !== undefined) void refreshArtwork();
    let waited: Promise<void>;
    do {
      waited = artworkDone;
      await waited;
    } while (waited !== artworkDone);
    return loop.settled();
  }

  function showResult(built: SolveResult): void {
    result = built;
    const refit = refitNext;
    refitNext = false;

    renderLegend(flat.render(result, { showLabels, showSheet }));

    rig?.dispose();
    const skin = CARD_COLORS[result.params.stockId] ?? (CARD_COLORS.default as { color: string; edge: string });
    // Drawn at the thickness the net was dimensioned for. Card is one caliper
    // throughout; a printed sheet is thinner wherever a part tucks between two plies,
    // and the exporter's rule for which parts those are is the one used here, so what
    // the preview shows is what the 3MF builds.
    const p = result.params;
    const thickness =
      p.makeMode === 'print'
        ? (panel: Panel) => (tucksInside(panel) ? sandwichThicknessMm(p) : sheetThicknessMm(p))
        : () => p.caliperMm;
    rig = buildRig(result.net, { ...skin, thickness });
    rig.setProgress(progress);
    viewer.setFoldRig(rig.object, refit);

    renderResults(result);
    updateStatus(result);
    syncVisibility();
    syncPlate();

    // A style with no folding panels — the divider is just slotted strips — has nothing
    // to show in the 3D view, so it would open on an empty stage. Send it to the
    // dieline, which is the only view that means anything for it.
    const foldable = result.net.panels.length > 0;
    viewBar.root.classList.toggle('hidden', !foldable);
    // Forced to the dieline while there is nothing to fold, and put back the moment
    // there is — otherwise one look at the dividers leaves every later style flat.
    showMode(foldable ? wantedMode : 'flat');
  }

  function setParam<K extends keyof BoxParams>(key: K, value: BoxParams[K], refit = false): void {
    params = { ...params, [key]: value };
    triggerRebuild(refit);
  }

  // ---------------------------------------------------------------------------
  // 3. SETTINGS (left panel)
  // ---------------------------------------------------------------------------
  const STYLE_OPTIONS = CUT ? STYLES : STYLES.filter((s) => isPrintStyle(s.id));

  /** Every length on the screen, in the unit the project carries. Inches are fractions, which is
   *  how a ruler and a cutting mat are marked. */
  const units = lengthUnits({ fractions: 16 });

  const styleCards = sourceCards<StyleId>({
    options: STYLE_OPTIONS.map((s) => ({ value: s.id, label: s.short, icon: styleIcon(s.id) })),
    // Up to twelve styles: small tiles, the icon over a name that may take two lines.
    layout: 'tiles',
    value: params.style,
    onChange: (id) => {
      params = { ...params, style: id };
      describeStyle(params);
      // A different box is a different shape, so this is the one edit that is allowed
      // to move the camera.
      triggerRebuild(true);
    },
  });
  const styleBadge = el('span', { className: 'fb-badge' });
  // The ECMA designation, shown next to the glue badge. It earns the space: it is the
  // difference between "a box shape we drew" and "the industry's own reference number
  // for this structure", and anyone selling what they cut can quote it.
  const styleCode = el('span', { className: 'fb-badge fb-badge--muted' });

  /** "Does it need glue" is the only question most people arrive with, so it is a
   *  badge on the style rather than a sentence three lines into the blurb. */
  function describeStyle(p: BoxParams, ecmaDims?: readonly [number, number, number]): void {
    const meta = styleMeta(p.style);
    styleBadge.textContent = meta.glueFree ? 'No glue' : 'One glued lap';
    styleBadge.className = `fb-badge fb-badge--${meta.glueFree ? 'ok' : 'warn'}`;
    // Variant-aware: an option that changes the structure changes the code, and the
    // badge has to follow it or it is quietly lying.
    const ecma = styleEcma(p);
    styleCode.textContent = `ECMA ${ecma.code}`;
    // The basis matters as much as the code — "drawn in the catalogue at this code" and
    // "the nearest code to what we built" are different claims, and only the tooltip has
    // room to say which this is. It also carries the box's size the way the trade measures
    // it, centre to centre of the creases: the number a die is cut to and a printer quotes
    // against, for the few who need it, without a readout row on screen for everyone else.
    styleCode.title =
      (ecmaDims ? `ECMA size ${ecmaDims.map((v) => v.toFixed(1)).join(' × ')} mm, crease to crease.\n\n` : '') +
      `${ecma.reads}\n\n` +
      (ecma.basis === 'catalogue'
        ? `Drawn in the ECMA Code of Folding Carton Design Styles at exactly this code${ecma.page ? ` (p.${ecma.page})` : ''}.`
        : ecma.basis === 'constructed'
          ? "Composed from the group's matrix table, which marks this combination possible."
          : 'The closest listed code; our structure is a derivative of it.') +
      (ecma.note ? `\n\n${ecma.note}` : '');
  }
  describeStyle(params);

  /** The words for each mode, per family. Which panel a tab hangs off is the whole
   *  difference between them and it is invisible on the dieline, so it goes in the label
   *  rather than buried in the help. Which modes a style actually offers comes from
   *  `hangModes` — this only supplies the wording. */
  const HANG_LABEL: Record<string, Record<string, string>> = {
    mailer: {
      none: 'None',
      single: 'The lid runs on past one end',
    },
    // The trade codes (X61, X62) are on the style's ECMA badge, which follows this choice.
    tube: {
      none: 'None',
      hole: 'Slot in the back wall',
      single: 'Header, one layer',
      double: 'Header, two layers',
    },
  };
  function hangOptions(style: StyleId): { value: string; label: string }[] {
    const words = style.startsWith('mailer') ? HANG_LABEL.mailer! : HANG_LABEL.tube!;
    return hangModes(style).map((m) => ({ value: m, label: words[m] ?? m }));
  }

  /** Set while a list is being given the choices this box has, so showing the one in use is not
   *  taken for a pick. What was picked stays in the settings, for the box that offers it. */
  let relisting = false;
  function relist(field: HTMLElement, options: { value: string; label: string }[], value: string): void {
    relisting = true;
    setFieldOptions(field, options, value);
    relisting = false;
  }

  // Every "?" is one sentence: what the control does, in the customer's words. Why a number is
  // what it is lives in the comments here and in the export's README, not on the screen.
  const controls = {
    units: units.unitSwitch({ label: 'Units' }),
    // Inside is what has to fit the product: the blank is grown by the card thickness on every
    // wall it wraps. A size can mean either, which is why the choice is on screen at all.
    basis: segmentedControl<'inside' | 'outside'>({
      label: 'Measured',
      options: [
        { value: 'inside', label: 'Inside' },
        { value: 'outside', label: 'Outside' },
      ],
      value: params.dimBasis,
      help: 'Inside is what fits your product; outside is the finished box.',
      onChange: (b) => setParam('dimBasis', b),
    }),
    length: sliderRow({
      label: 'Length',
      min: SIZE_LIMITS.min[0],
      max: SIZE_LIMITS.max[0],
      step: 1,
      value: params.lengthMm,
      format: units.format,
      parse: units.parse,
      onInput: (v) => setParam('lengthMm', v),
    }),
    width: sliderRow({
      label: 'Width',
      min: SIZE_LIMITS.min[1],
      max: SIZE_LIMITS.max[1],
      step: 1,
      value: params.widthMm,
      format: units.format,
      parse: units.parse,
      onInput: (v) => setParam('widthMm', v),
    }),
    height: sliderRow({
      label: 'Height',
      min: SIZE_LIMITS.min[2],
      max: SIZE_LIMITS.max[2],
      step: 1,
      value: params.heightMm,
      format: units.format,
      parse: units.parse,
      onInput: (v) => setParam('heightMm', v),
    }),

    // A third of the box height looks right; the whole height gives you a shoe box.
    lidHeight: sliderRow({
      label: 'Lid depth',
      min: 6,
      max: 120,
      step: 1,
      value: params.lidHeightMm,
      format: units.format,
      parse: units.parse,
      help: 'How far the lid comes down over the tray.',
      onInput: (v) => setParam('lidHeightMm', v),
    }),
    // Millimetres, not a percentage, which would be wrong at both ends: 7% of 30 mm is sloppy
    // and 7% of 300 mm falls off.
    lidPlay: sliderRow({
      label: 'Lid fit',
      min: 0.1,
      max: 1.5,
      step: 0.05,
      value: params.lidPlayMm,
      format: (v) => `${v.toFixed(2)} mm${v < 0.3 ? ' (snug)' : v > 0.8 ? ' (loose)' : ''}`,
      help: 'Room per side, on top of the thickness the lid already clears.',
      onInput: (v) => setParam('lidPlayMm', v),
    }),
    // Auto sizes it against both the width and the height: a fixed depth, which is what the
    // carton standards use, hangs off the end of a short box.
    tuckDepth: sliderRow({
      label: 'Tuck depth',
      min: 0,
      max: 40,
      step: 1,
      value: params.tuckDepthMm,
      format: (v) => (v === 0 ? 'auto' : units.format(v)),
      parse: units.parse,
      help: 'Auto fits the tuck to the box.',
      onInput: (v) => setParam('tuckDepthMm', v),
    }),
    // Without a lock a card box springs open on the shelf.
    tuckLock: selectField({
      label: 'Tuck lock',
      options: [
        { value: 'slit', label: 'Slit lock: nicks that catch' },
        { value: 'friction', label: 'Friction: plain squeeze' },
        { value: 'none', label: 'None' },
      ],
      value: params.tuckLock,
      help: 'Two small nicks at the tuck catch under the dust flaps and keep it shut.',
      onChange: (v) => setParam('tuckLock', v),
    }),
    // Cut-only, like the four structures that need it.
    ...(CUT
      ? {
          glueTab: sliderRow({
            label: 'Glue lap',
            ...CUT_LIMITS.glueTabMm,
            value: params.glueTabMm,
            unit: 'mm',
            help: 'The one glued joint, tapered so it slides behind the far wall.',
            onInput: (v) => setParam('glueTabMm', v),
          }),
        }
      : {}),
    thumbNotch: toggleSwitch({
      label: 'Thumb notch',
      checked: params.thumbNotch,
      help: 'A half-circle in the tuck so a fingernail can get under it.',
      onChange: (v) => setParam('thumbNotch', v),
    }),
    // On a tray it raises the two long walls into grips; on the gable box it is the pair of
    // blades that meet above the ridge, which the end ears lock over.
    handle: toggleSwitch({
      label: 'Carry handle',
      checked: params.handle,
      help: 'Grips in the long walls of a tray, or blades over the roof of a gable box.',
      onChange: (v) => setParam('handle', v),
    }),
    // The hand hole is placed well clear of the top edge: any nearer and it tears out the first
    // time the box is carried.
    handleHeight: sliderRow({
      label: 'Handle height',
      min: 20,
      max: 120,
      step: 1,
      value: params.handleHeightMm,
      format: units.format,
      parse: units.parse,
      help: 'How far the handle rises above the rim.',
      onInput: (v) => setParam('handleHeightMm', v),
    }),

    // Closer than 15 mm to a fold or a cut and the panel loses its stiffness and creases where
    // it should not.
    window: toggleSwitch({
      label: 'Window',
      checked: params.window,
      help: 'An opening, kept 15 mm clear of every fold and cut.',
      onChange: (v) => setParam('window', v),
    }),
    windowScale: sliderRow({
      label: 'Window size',
      min: 0.2,
      max: 0.95,
      step: 0.01,
      value: params.windowScale,
      format: (v) => `${Math.round(v * 100)}% of the panel`,
      parse: (typed) => typed / 100,
      onInput: (v) => setParam('windowScale', v),
    }),
    windowRadius: sliderRow({
      label: 'Corner radius',
      min: 0,
      max: 24,
      step: 1,
      value: params.windowRadiusMm,
      unit: 'mm',
      onInput: (v) => setParam('windowRadiusMm', v),
    }),
    // Cut-only: `buildPrintable` skips the film part, and `printOnly` turns it off. A
    // conditional spread rather than a hidden row, so the print-only build does not
    // carry two controls it never shows and the help text that goes with them.
    // PVC is named in the help because a laser cutting it releases hydrogen chloride.
    ...(CUT
      ? {
          filmInsert: toggleSwitch({
            label: 'Film insert',
            checked: params.filmInsert,
            help: 'A matching outline on its own layer, to cut from acetate or PET, never PVC.',
            onChange: (v) => setParam('filmInsert', v),
          }),
          filmMargin: sliderRow({
            label: 'Film glue margin',
            ...CUT_LIMITS.filmMarginMm,
            value: params.filmMarginMm,
            unit: 'mm',
            help: 'How far the film overlaps the window; under 3 mm the glue gaps.',
            onInput: (v) => setParam('filmMarginMm', v),
          }),
        }
      : {}),

    dividerCols: sliderRow({
      label: 'Columns',
      min: 1,
      max: 8,
      step: 1,
      value: params.dividerCols || 2,
      onInput: (v) => setParam('dividerCols', v),
    }),
    dividerRows: sliderRow({
      label: 'Rows',
      min: 1,
      max: 8,
      step: 1,
      value: params.dividerRows || 2,
      onInput: (v) => setParam('dividerRows', v),
    }),
    // The keyhole is ISO 15348's, kept 4 mm clear of every edge so the card does not tear off
    // it. A header is an extra panel above the box; doubled, the slot goes through two plies,
    // which is what stops it tearing under any real weight. A header takes over the back
    // wall's top edge, so the lid moves to the front.
    hangTab: selectField({
      label: 'Hang tab',
      options: hangOptions(params.style),
      value: params.hangTab,
      help: 'A tab or a header with a hole, to hang the box on a shop peg.',
      onChange: (v) => { if (!relisting) setParam('hangTab', v as BoxParams['hangTab']); },
    }),
    // On a mailer this is how you follow the hang tab: the tab is the lid carrying on past an
    // end, so the lid goes against the shop's board and the base faces out.
    windowFace: selectField({
      label: 'Window on',
      options: [{ value: '', label: 'Default' }],
      value: params.windowFace,
      help: 'Which panel the window is cut in.',
      onChange: (v) => { if (!relisting) setParam('windowFace', v); },
    }),
    // With wings the lid NESTS inside the rim instead of capping over it, which is ECMA cover
    // 53 rather than 50. An end carrying a hang tab goes without a wing: they want the same edge.
    lidWings: toggleSwitch({
      label: 'Wings on the lid',
      checked: params.lidWings,
      help: 'A flap on each short edge folds down inside the ends, so the lid cannot lift.',
      onChange: (v) => setParam('lidWings', v),
    }),
    // The two a shop actually has: the euro slot most European retail packaging uses, and the
    // round hole a bare peg or a J-hook wants, which also fits panels too narrow for a slot.
    hangHole: selectField({
      label: 'Hole shape',
      options: [
        { value: 'euro', label: 'Euro slot' },
        { value: 'round', label: 'Round hole' },
      ],
      value: params.hangHole,
      help: 'A euro slot for shop hooks, a round hole for a plain peg.',
      onChange: (v) => setParam('hangHole', v),
    }),
    // Either way the box hangs long side down rather than jutting out at the customer; both
    // ends keeps the blank symmetric.
    hangEnd: selectField({
      label: 'Hangs from',
      options: [
        { value: 'left', label: 'The left end' },
        { value: 'right', label: 'The right end' },
        { value: 'both', label: 'Both ends' },
      ],
      value: params.hangEnd,
      help: 'Which short end the tab reaches past.',
      onChange: (v) => setParam('hangEnd', v),
    }),
    hangTabHeight: sliderRow({
      label: 'Tab length',
      min: 0,
      max: 90,
      step: 1,
      value: params.hangTabHeightMm,
      unit: 'mm',
      help: 'At 0 the tab is the shortest the hole fits in.',
      onInput: (v) => setParam('hangTabHeightMm', v),
    }),
    // Everything about the roof follows from it: the rise, the roof panel's length in the
    // flat, and how far the ears lean in to catch the handle blades.
    roofPitch: sliderRow({
      label: 'Roof pitch',
      min: 15,
      max: 60,
      step: 1,
      value: params.roofPitchDeg,
      unit: '°',
      help: 'The roof’s slope from horizontal.',
      onInput: (v) => setParam('roofPitchDeg', v),
    }),
  };

  // ---------------------------------------------------------------------------
  // 3b. LOGO — text, a symbol, or an SVG, on one face
  // ---------------------------------------------------------------------------
  // One pipeline, three ways in. Text and symbols are both glyph outlines (the symbol
  // font is the FALLBACK face, so a heart in the text field needs no separate path), and
  // an SVG is parsed to the same rings. From there nothing downstream knows which it was:
  // `solve` places it on a face, the dieline draws it, the `.lac` engraves it and the 3MF
  // inlays it into the first layer as a second color.

  /** The artwork load in hand, for `settled()` to wait on. */
  let artworkDone: Promise<void> = Promise.resolve();
  function refreshArtwork(): Promise<void> {
    clearTimeout(artworkQueued);
    artworkQueued = undefined;
    return (artworkDone = loadArtwork());
  }

  /** Rebuild the artwork from the current settings, then the box.
   *
   *  Every failure is the user's to see — an empty field, a face with no glyphs, an SVG
   *  with nothing drawable — so it clears the logo and says why, rather than leaving the
   *  last one on screen under new settings. */
  async function loadArtwork(): Promise<void> {
    const job = ++artworkJob;
    // Nothing to build yet is not a failure. Both of these are the state the panel OPENS
    // in when a source is picked — an empty field, an empty drop zone — and the control
    // itself is the prompt. Complaining here put "No drawable shapes in that SVG" on
    // screen the instant someone clicked SVG, before they had a chance to drop one.
    const nothingYet =
      params.logo === 'none' ||
      (params.logo === 'text' && !params.logoText.trim()) ||
      (params.logo === 'svg' && !params.logoSvg);
    if (nothingYet) {
      artwork = null;
      triggerRebuild();
      return;
    }
    try {
      const built =
        params.logo === 'text'
          ? await textArtwork(params.logoText, params.logoFont)
          : svgArtwork(params.logoSvg, params.logoSvgModes);
      if (job !== artworkJob) return;
      artwork = built;
    } catch (err) {
      if (job !== artworkJob) return;
      artwork = null;
      // Anything that gets here is a real failure with something in hand: a face with no
      // glyph for what was typed, an SVG with no drawable path in it. "Nothing yet" was
      // dealt with above and never reaches this.
      toast((err as Error).message, { kind: 'error' });
    }
    triggerRebuild();
  }

  /** What the font cards show: the customer's own word, cut short to fit a card. */
  const fontSample = (text: string) => text.trim().slice(0, 12) || 'Your word';

  const logoText = textField({
    label: 'Words',
    value: params.logoText,
    placeholder: 'A word or a name',
    title: 'One line. Anything the face has a glyph for, plus any symbol from the picker.',
    onInput: (v) => {
      params = { ...params, logoText: v };
      fontChoice.setSample(fontSample(v));
      queueArtwork();
    },
  });

  /** Debounced, because every keystroke otherwise re-lays the glyphs and re-solves the
   *  box. 180 ms is under the threshold where typing feels laggy and over the gap between
   *  two keys of the same word. */
  let artworkQueued: ReturnType<typeof setTimeout> | undefined;
  function queueArtwork(): void {
    // Noted now, so Undo pressed before the build takes back what was just typed.
    history.note();
    clearTimeout(artworkQueued);
    artworkQueued = setTimeout(() => void refreshArtwork(), 180);
  }
  cleanups.push(() => {
    clearTimeout(artworkQueued);
    // A font still on its way in finds its request is no longer the current one.
    artworkJob++;
  });

  /* The one symbol chooser, on the Material set: those are the symbols the text's fallback face
     draws, so a pick goes into the words as its character and comes out of the same glyph
     outlines as the letters around it. A dialog underneath, which teardown closes. */
  const logoSymbols = button({
    label: 'Symbol',
    title: 'Add a symbol to the words',
    emphasis: 'secondary',
    className: 'fb-logo-sym',
    onClick: () =>
      openSymbolChooser({
        sets: ['material'],
        title: 'Add a symbol to the words',
        anchor: logoSymbols,
        onPick: (choice) => {
          if (!choice.char) return;
          // Appended rather than inserted at a caret: the field is one line and the symbol
          // almost always goes at one end, and tracking a caret through a modal is what the
          // keychain needed a pointerdown capture for.
          const next = params.logoText + choice.char;
          params = { ...params, logoText: next };
          logoText.setValue(next);
          fontChoice.setSample(fontSample(next));
          void refreshArtwork();
        },
      }),
  });

  /** The faces, each showing the customer's own word: the kit's font block, the one every
   *  generator's Font category holds. The dozen faces that read at 20 mm on card are cards,
   *  and "Browse all" opens the rest of the library, with its search and its styles. */
  const fontLibrary = LOGO_TEXT_FONTS.map((id) => {
    const f = FONTS.find((x) => x.id === id);
    return { id, label: f?.label ?? id, family: fontFamilyFor(id), category: f?.category };
  });
  const fontChoice = fontChooser({
    fonts: fontLibrary,
    curated: LOGO_FEATURED,
    value: params.logoFont,
    sample: fontSample(params.logoText),
    // The cards fill the open category and scroll on their own.
    fill: true,
    onChange: (id) => {
      params = { ...params, logoFont: id };
      void refreshArtwork();
    },
  });

  // No standing note under it: what a printer or a cutter does with strokes is the import
  // window's to explain, and a print logo with nothing filled says so in the diagnostics.
  const logoDrop = dropZone({
    title: 'Drop an SVG',
    text: 'or click to browse',
    accept: '.svg,image/svg+xml',
    onFiles: (files) => {
      const file = files[0];
      if (!file) return;
      // The import window, the same one the clicker and the keycap generator open. It is
      // not optional politeness: an SVG with a white backdrop traces as a solid block over
      // the whole face, and before the window the only symptom was a logo that came out
      // wrong with nothing on screen to explain it.
      void readText(file)
        .then(async (text) => {
          const modes = await openSvgWizard(text, file.name);
          if (!modes) return;
          svgNames.set(text, file.name);
          params = { ...params, logoSvg: text, logoSvgModes: modes };
          showLogoName();
          await refreshArtwork();
        })
        .catch((err) => toast((err as Error).message, { kind: 'error' }));
    },
  });
  /** Which SVG is on the box: its file name, or that it came with a loaded project. */
  const logoName = el('p', { className: 'fb-note' });
  /** The file each SVG came from, by its source. */
  const svgNames = new Map<string, string>();
  function showLogoName(): void {
    logoName.textContent = params.logoSvg ? (svgNames.get(params.logoSvg) ?? 'Logo from the saved project') : '';
  }

  /* Where the logo goes is not written under it any more: the box on the stage shows it, on
     the face it is on, and "Logo on" names that face wherever there is more than one to pick
     from. How it is made (engraved, or printed in a second color) is the "?" on Logo. */
  const logoControls = {
    kind: segmentedControl<LogoKind>({
      label: 'Logo',
      options: [
        // "Nothing" over-ran its own tab by 6 px in a 1100 px window — three options in a
        // 300 px column give each about 90 px, and the kit ellipsises what will not fit.
        { value: 'none', label: 'None' },
        { value: 'text', label: 'Text' },
        { value: 'svg', label: 'SVG' },
      ],
      value: params.logo,
      // It keeps clear of every fold, and is dropped rather than squeezed when it cannot fit:
      // the diagnostics say so when that happens. In the print-only build there is no cutting
      // to describe, and describing it anyway would advertise a half of the app that is not
      // launched (see `cutPackPlugin` in vite.config.ts).
      help: CUT
        ? 'Words or an SVG, marked on its own layer when cut and in a second color when printed.'
        : 'Words or an SVG, printed in a second color on the outside of the box.',
      onChange: (k) => {
        params = { ...params, logo: k };
        syncVisibility();
        void refreshArtwork();
      },
    }),
    // Only the faces this box has at this size are listed.
    face: selectField({
      label: 'Logo on',
      options: [{ value: '', label: 'Default' }],
      value: params.logoFace,
      help: 'Which panel the logo goes on.',
      onChange: (v) => { if (!relisting) setParam('logoFace', v); },
    }),
    scale: sliderRow({
      label: 'Logo size',
      min: 0.1,
      max: 1,
      step: 0.01,
      value: params.logoScale,
      format: (v) => `${Math.round(v * 100)}% of the face`,
      parse: (typed) => typed / 100,
      help: 'Of the face’s clear area, inside the margin the folds need.',
      onInput: (v) => setParam('logoScale', v),
    }),
    // A panel's "up" is not always up in the flat blank: a mailer's lid lies across it.
    rotation: segmentedControl<'0' | '90' | '180' | '270'>({
      label: 'Rotation',
      options: [
        { value: '0', label: '0°' },
        { value: '90', label: '90°' },
        { value: '180', label: '180°' },
        { value: '270', label: '270°' },
      ],
      value: String(params.logoRotation) as '0' | '90' | '180' | '270',
      help: 'Turns the logo so it reads the right way on the finished box.',
      onChange: (v) => setParam('logoRotation', Number(v) as BoxParams['logoRotation']),
    }),
  };

  /** The words and the symbol button on one line, shown and hidden as one. They sit in the
   *  rail's Logo category with the rest of the logo: what it is, then where and how big. */
  const logoRow = el('div', { className: 'fb-logo-row' }, [logoText, logoSymbols]);

  // ---------------------------------------------------------------------------
  // 4. HOW IT IS MADE — the end of the rail: Card and Cutting, or Printing
  // ---------------------------------------------------------------------------
  // Two selectors, not one with everything in it. A sheet of A4 and a 256 mm build
  // plate answer the same question — "what am I laying this out on" — but only one of
  // them is ever the right answer, and a dropdown that offers both is a dropdown that
  // makes you work out which half applies to you.
  const sheetOf = (kind: 'sheet' | 'plate', label: string) =>
    selectField({
      label,
      options: SHEETS.filter((s) => s.kind === kind).map((s) => ({ value: s.id, label: s.name })),
      value: SHEETS.find((s) => s.kind === kind && s.id === params.sheetId)?.id
        ?? (SHEETS.find((s) => s.kind === kind) as { id: string }).id,
      onChange: (id) => {
        if (id === CUSTOM_SHEET_ID || id === CUSTOM_PLATE_ID) seedCustomSize(kind);
        setParam('sheetId', id);
      },
    });

  /* "Custom size": its width and height, under its list while it is picked. Each list keeps
     its own pair, so a custom plate and a custom sheet of card survive switching between
     printing and cutting. */
  const CUSTOM_KEYS = {
    sheet: ['customSheetWMm', 'customSheetHMm'],
    plate: ['customPlateWMm', 'customPlateHMm'],
  } as const;
  function customSizeRows(kind: 'sheet' | 'plate') {
    const [lo, hi] = CUSTOM_SIZE_LIMITS[kind];
    const row = (label: string, key: (typeof CUSTOM_KEYS)[typeof kind][number]) =>
      sliderRow({
        label,
        min: lo,
        max: hi,
        step: 1,
        value: params[key],
        format: units.format,
        parse: units.parse,
        onInput: (v) => setParam(key, v),
      });
    const [w, h] = CUSTOM_KEYS[kind];
    return kind === 'sheet'
      ? { w: row('Sheet width', w), h: row('Sheet height', h) }
      : { w: row('Plate width', w), h: row('Plate depth', h) };
  }
  const customRows: Partial<Record<'sheet' | 'plate', ReturnType<typeof customSizeRows>>> = {};

  /** Picking Custom size starts from the size of the sheet or plate it replaces, so the
   *  pick itself moves nothing on screen and the user edits from a size they know. */
  function seedCustomSize(kind: 'sheet' | 'plate'): void {
    const was = sheetFor(params);
    const [lo, hi] = CUSTOM_SIZE_LIMITS[kind];
    const size = (v: number) => Math.min(hi, Math.max(lo, Math.round(v)));
    const [w, h] = CUSTOM_KEYS[kind];
    params = { ...params, [w]: size(was.widthMm), [h]: size(was.heightMm) };
    customRows[kind]?.w.setValue(params[w]);
    customRows[kind]?.h.setValue(params[h]);
  }

  const plateField = sheetOf('plate', 'Build plate');
  customRows.plate = customSizeRows('plate');

  /** What the fold control offers on a given machine, and what it CALLS each option.
   *
   *  Two reasons this is not one fixed list of four:
   *
   *   · The words. Bambu Suite names a laser's two choices "Laser Cut" and "Laser Line",
   *     and those are the words the user will see in their own software when they open the
   *     file — so those are the words the control uses. "Perforate" and "Laser score" are
   *     our names for the same two things and they cost a round trip every time.
   *   · What is even possible. A mode a machine cannot do is worse than a missing one: it
   *     looks like a setting, it silently does something else, and it survives into every
   *     saved preset made while it was there. A drag knife cannot score, a laser has no
   *     pen, and of the machines offered here only a laser can score at all.
   *
   *  `Machine.foldModes` owns the list; this owns the wording. */
  function foldModeOptions(machineId: string): { value: string; label: string }[] {
    const m = machineById(machineId);
    const words: Record<FoldMode, string> = m.laser
      ? {
          perf: 'Laser Cut, dashed (a perforation)',
          score: 'Laser Line (one light pass)',
          draw: 'Draw the line',
          none: 'Do not mark them',
        }
      : {
          perf: 'Perforate (a dashed cut)',
          score: 'Score it (a scoring tool)',
          draw: 'Draw a pen line',
          none: 'Do not mark them',
        };
    return m.foldModes.map((v) => ({ value: v, label: words[v] }));
  }

  /** Everything the cut half of the app puts on screen, in one place and built only
   *  when that half is in the build. A function rather than a run of top-level consts
   *  for one reason: a `selectField({ label: 'Machine' })` at module scope RUNS, so its
   *  labels and help text are in the bundle however the mount site treats them.
   *  Unreferenced, the whole declaration goes, and every string in it with it. */
  function buildCutUI() {
    // Picking one only fills in a starting thickness: two packs both marked 300 gsm can differ
    // by half again, so the sheet actually being cut is what to measure.
    const stockField = selectField({
      label: 'Card stock',
      options: STOCKS.map((s) => ({ value: s.id, label: s.name })),
      value: params.stockId,
      help: 'Fills in a starting thickness; measure your own card to be sure.',
      onChange: (id) => {
        const s = stockById(id);
        params = { ...params, stockId: id, caliperMm: s.caliperMm };
        controls2.caliper.setValue(s.caliperMm);
        triggerRebuild();
      },
    });

    const machineField = selectField({
      label: 'Machine',
      options: MACHINES.map((m) => ({ value: m.id, label: m.name })),
      value: params.machineId,
      onChange: (id) => {
        const m = machineById(id);
        // A machine preset is the whole recipe, not a label: it sets how a fold line is
        // made, what the beam width is, and which sheet of card is even possible.
        //
        // The sheet the user already chose WINS when it still fits. Picking the first
        // sheet that fits regardless meant switching machine could silently shrink an A3
        // choice to A4 — and on the machine-agnostic profiles, whose work area is
        // deliberately not a constraint, it would have reset the sheet for no reason at all.
        const fits = (s: { widthMm: number; heightMm: number }) =>
          s.widthMm <= m.areaMm[0] && s.heightMm <= m.areaMm[1];
        // Through `sheetFor`, so a custom sheet is measured at the size the user gave it.
        const current = sheetFor(params);
        const sheet =
          current.kind === 'sheet' && fits(current)
            ? current
            : SHEETS.find((s) => s.kind === 'sheet' && fits(s));
        params = {
          ...params,
          machineId: id,
          foldMode: m.foldMode,
          kerfMm: m.kerfMm,
          sheetId: sheet?.id ?? params.sheetId,
        };
        // Relabelled rather than rebuilt, so the field keeps its place and its listener.
        relist(controls2.foldMode, foldModeOptions(id), m.foldMode);
        controls2.kerf.setValue(m.kerfMm);
        const sel = sheetField.querySelector('select');
        if (sel) sel.value = params.sheetId;
        triggerRebuild();
      },
    });

    const sheetField = sheetOf('sheet', 'Sheet size');
    customRows.sheet = customSizeRows('sheet');

    /** The sheet the app should be on for a given mode, so switching modes never leaves
     *  a paper size selected for a printer or the other way round. */
    function defaultSheetFor(kind: 'sheet' | 'plate'): string {
      const current = SHEETS.find((s) => s.id === params.sheetId);
      if (current?.kind === kind) return current.id;
      const picked = (kind === 'sheet' ? sheetField : plateField).querySelector('select');
      return picked?.value ?? (SHEETS.find((s) => s.kind === kind) as { id: string }).id;
    }

    const controls2 = {
      // Pinned over the rail, under the name: cutting and printing want different materials,
      // sheets and files, and the rail's last categories follow it.
      makeMode: segmentedControl<'cut' | 'print'>({
        options: [
          { value: 'cut', label: 'Cut from card' },
          { value: 'print', label: '3D print it' },
        ],
        value: params.makeMode,
        ariaLabel: 'How you make it',
        onChange: (m) => {
          params = { ...params, makeMode: m, sheetId: defaultSheetFor(m === 'print' ? 'plate' : 'sheet') };
          triggerRebuild();
        },
      }),
      // The one number everything is built from. The figure on the packet is not it: 300 gsm
      // card is anywhere from 0.30 to 0.46 mm.
      caliper: sliderRow({
        label: 'Card thickness',
        ...CUT_LIMITS.caliperMm,
        value: params.caliperMm,
        format: (v) => `${v.toFixed(2)} mm`,
        help: 'Every tab, slot and lid gap is built from it: stack ten sheets, measure, divide by ten.',
        onInput: (v) => setParam('caliperMm', v),
      }),
      // A four-way segmented control in a 280 px column gives each option 70 px, and
      // the kit ellipsises what will not fit — so "Perforate" rendered as "Perfor…".
      // Four options with real names want a select, not tabs.
      //
      // No machine here can crease, so a fold is marked one of two ways and both work. A
      // dashed cut is the default: one process for the whole sheet, the same on any material,
      // and what has been cut on cardstock here. A single light pass leaves the panel whole and
      // looks tidier, but its margin depends on the stock, and on paper it is controlled
      // charring.
      foldMode: selectField({
        label: 'Fold lines',
        options: foldModeOptions(params.machineId),
        value: params.foldMode,
        help: 'How each fold is marked: a dashed cut folds on any card; a laser line can scorch.',
        onChange: (m) => { if (!relisting) setParam('foldMode', m as FoldMode); },
      }),
      // Every cut is grown by half of it, so the finished part measures what it was drawn as.
      kerf: sliderRow({
        label: 'Beam width',
        ...CUT_LIMITS.kerfMm,
        value: params.kerfMm,
        format: (v) => (v === 0 ? 'none (blade)' : `${v.toFixed(2)} mm`),
        help: 'What the laser burns away, so parts come out at the size drawn; zero for a blade.',
        onInput: (v) => setParam('kerfMm', v),
      }),
      // A short tuck tab needs finer dashes than a long body fold; one setting for both leaves
      // the short folds hinging on two big slots.
      perfAuto: toggleSwitch({
        label: 'Automatic dashes',
        checked: params.perfAuto,
        help: 'Each fold gets dashes sized to its own length and to the card.',
        onChange: (v) => setParam('perfAuto', v),
      }),
      perfCut: sliderRow({
        label: 'Cut length',
        ...CUT_LIMITS.perfCutMm,
        value: params.perfCutMm,
        unit: 'mm',
        onInput: (v) => setParam('perfCutMm', v),
      }),
      // Equal dash and bridge is the only published figure that works on card.
      perfGap: sliderRow({
        label: 'Gap between cuts',
        ...CUT_LIMITS.perfGapMm,
        value: params.perfGapMm,
        unit: 'mm',
        help: 'Longer gaps hold better and fold worse.',
        onInput: (v) => setParam('perfGapMm', v),
      }),
    };

    return {
      ...controls2,
      stockField,
      machineField,
      sheetField,
      /** Card: what the box is cut from, and the sheet it is laid out on. */
      cardSet: el('div', { className: 'fb-set' }, [stockField, controls2.caliper, sheetField, customRows.sheet.w, customRows.sheet.h]),
      /** Cutting: the machine, and how it marks the folds. */
      cuttingSet: el('div', { className: 'fb-set' }, [machineField, controls2.foldMode, controls2.perfAuto, controls2.perfCut, controls2.perfGap, controls2.kerf]),
    };
  }

  const cutUI = CUT ? buildCutUI() : null;
  /** The cut-or-print switch in a row of its own, which spans whatever it sits in: the left
   *  panel's header, or on a narrow screen the top of the right panel, which lines its rows up
   *  on the left at their own width. */
  const makeRow = cutUI ? el('div', { className: 'fb-make' }, [cutUI.makeMode]) : null;

  // ---------------------------------------------------------------------------
  // 4b. PRINT IT FLAT — the same net as a thin printed sheet you fold once
  // ---------------------------------------------------------------------------
  const printControls = {
    layerHeight: selectField({
      label: 'Layer height',
      options: LAYER_HEIGHTS.map((v) => ({
        value: String(v),
        label: `${v.toFixed(2)} mm`,
      })),
      value: String(params.layerHeightMm),
      onChange: (v) => {
        setParam('layerHeightMm', Number(v));
        refreshSheetRows();
      },
    }),
    // Two layers of 0.2 is 0.40 mm, and 300 gsm card measures 0.38, which is the whole idea.
    sheetLayers: stepperRow({
      label: 'Sheet layers',
      min: 1,
      max: 8,
      step: 1,
      value: params.sheetLayers,
      format: (v) => `${v} layer${v === 1 ? '' : 's'} · ${(v * params.layerHeightMm).toFixed(2)} mm`,
      help: 'How thick the printed sheet is; thicker is stiffer but folds worse.',
      onInput: (v) => {
        setParam('sheetLayers', v);
        refreshSheetRows();
      },
    }),
    // One layer folds beautifully and is the reason a printed net folds at all; set it equal
    // to the sheet and you get a plain slab with no fold marks on it.
    hingeLayers: stepperRow({
      label: 'Hinge layers',
      min: 1,
      max: 8,
      step: 1,
      value: params.hingeLayers,
      format: (v) =>
        v >= params.sheetLayers
          ? 'no groove'
          : `${v} layer${v === 1 ? '' : 's'} · ${(v * params.layerHeightMm).toFixed(2)} mm`,
      help: 'What is left under each fold; one layer folds best.',
      onInput: (v) => {
        setParam('hingeLayers', v);
        refreshSheetRows();
      },
    }),
    /* Flaps. Everything that ends up SANDWICHED between two plies of the finished box —
       a dust flap, a corner ear, a tuck lug — is built thinner than the wall, because the
       gap it drops into is one sheet wide and PLA does not crush the way card does.

       Derived, that lands on a single layer at the default 2-layer sheet, which is the
       first thing people printing this box wrote in about: a one-layer flap on a two-layer
       wall is floppy, and at three layers it is floppier still. So the derivation is now a
       default rather than the only answer: auto leaves a flap one clearance under its gap,
       and up to the full sheet it grips, though that one has to be pushed home. */
    flapLayers: stepperRow({
      label: 'Flap layers',
      min: 0,
      max: 8,
      step: 1,
      value: params.flapLayers,
      format: (v) => {
        if (v === 0) {
          return `auto · ${sandwichThicknessMm({ ...params, flapLayers: 0 }).toFixed(2)} mm`;
        }
        // What the exporter will actually build, not what the slider says: a flap can be
        // neither thinner than the crease it folds on nor thicker than the sheet.
        const mm = sandwichThicknessMm({ ...params, flapLayers: v });
        const layers = Math.round(mm / params.layerHeightMm);
        return `${layers} layer${layers === 1 ? '' : 's'} · ${mm.toFixed(2)} mm`;
      },
      help: 'The flaps that tuck inside the box: auto slides in easily, more layers grip harder.',
      onInput: (v) => setParam('flapLayers', v),
    }),
    // A 90 degree fold needs roughly pi × thickness ÷ 2 of band before the outer face has to
    // stretch, and folding flat needs pi × thickness, about 1.3 mm on a 0.4 mm sheet. That is
    // a floor, not a suggestion: below it the two halves meet before the fold does, so it is
    // enforced, and it rises with the sheet.
    hingeWidth: sliderRow({
      label: 'Groove width',
      min: 0.4,
      max: 4,
      step: 0.1,
      value: params.hingeWidthMm,
      format: (v: number) => {
        const floor = minHingeWidthMm(params);
        return v < floor - 1e-6 ? `${floor.toFixed(1)} mm (floor)` : `${v.toFixed(1)} mm`;
      },
      help: 'Wider folds more easily but stands less straight; the floor is the narrowest that folds.',
      onInput: (v) => setParam('hingeWidthMm', v),
    }),
  };

  /** Restate the four sheet rows from the current params.
   *
   *  They are not four independent numbers: every one of them prints a millimetre figure
   *  derived from the other three, so moving any one leaves the rest lying. Raising the
   *  sheet to three layers left "Flap thickness · auto · 0.20 mm" on screen while the
   *  flaps were being built at 0.40, and the groove kept claiming a floor computed for the
   *  old sheet. `setValue` re-runs each row's own `format`, and it will not touch a box
   *  someone is typing in. */
  function refreshSheetRows(): void {
    printControls.sheetLayers.setValue(params.sheetLayers);
    printControls.hingeLayers.setValue(params.hingeLayers);
    printControls.flapLayers.setValue(params.flapLayers);
    printControls.hingeWidth.setValue(params.hingeWidthMm);
  }

  // ---------------------------------------------------------------------------
  // 5. RESULTS — what the build found
  // ---------------------------------------------------------------------------
  // The blank's size, and whether it fits the sheet or the plates, is the stage's status line.
  // Every warning and note is listed on the right, over Download: the status line has room for
  // the worst one and how many there are.
  //
  // There used to be a six-row readout between the two. Its first two rows restated the status
  // line; the inside size restated the sliders; the panel, fold and cut-length counts were
  // numbers nobody acts on; and the sheet and flap thicknesses are on their own steppers. The
  // trade's crease-to-crease size is in the tooltip on the style's ECMA badge, and in the cut
  // files' README.
  const diagnostics = diagnosticsList();

  // Boxes eat far more paper than anyone predicts — a mailer's blank is L + 4H wide
  // before it is anything else — so "does not fit" is the normal state, not the edge
  // case. Telling someone to go smaller and leaving them to find the number by
  // dragging three sliders is the unfriendly half of this tool.
  //
  // One button, in Size, because `fitToSheet` is ONE operation: it grows a box that fits and
  // shrinks one that does not, and both land on the same answer.
  const fitBtn = button({
    label: 'Resize to fit',
    className: 'fb-fit',
    onClick: () => {
      // Searched inside the sliders' own range, so the size that fits is one they can show.
      const dims = fitToSheet(params, SIZE_LIMITS);
      params = { ...params, ...dims };
      showParams();
      triggerRebuild(true);
      const size = [params.lengthMm, params.widthMm, params.heightMm].map(units.format).join(' × ');
      toast(`Resized to ${size}`, { kind: 'ok' });
    },
  });

  function renderResults(r: SolveResult): void {
    // Re-read the style line every rebuild, not just on a style change: the lid-flaps
    // toggle moves the ECMA code without touching the style.
    describeStyle(r.params, r.ecmaDimsMm);
    fitBtn.setLabel(!r.overflow ? 'Make it as big as it will go' : 'Resize to fit');
    diagnostics.set(r.diagnostics);
  }

  /** "tray and lid": a blank's pieces, for the lines that say they print on plates of their own. */
  function pieceList(r: SolveResult): string {
    return r.pieces.map((q) => q.name).join(' and ');
  }

  function updateStatus(r: SolveResult): void {
    // The worst problem and how many there are; the blank and the sheet when there is none.
    const surface = sheetFor(r.params).name.replace(/\s*\(.*\)$/, '');
    status.setDiagnostics(
      r.diagnostics,
      `${units.formatSize(Math.round(r.netSizeMm[0]), Math.round(r.netSizeMm[1]))} blank · ` +
        (r.plates.length > 1
          ? `${pieceList(r)} on ${r.plates.length} ${surface} plates`
          : `${r.rotated ? 'fits turned 90°' : 'fits'} ${surface}`),
    );
  }

  // ---------------------------------------------------------------------------
  // 6. STAGE — the box folding itself, or its flat blank
  // ---------------------------------------------------------------------------
  // Top-left: the bottom centre holds the fold panel for good, and on a narrow stage the
  // status line down there overlapped it every time.
  const status = stageStatus('Building…', { position: 'top' });
  const stageCanvas = el('div', { className: 'fb-stage-canvas' });
  const flat = createFlatView();

  let showLabels = true;
  let showSheet = true;

  const scrub = slider({
    min: 0,
    max: 1000,
    value: 1000,
    ariaLabel: 'Fold progress',
    className: 'fb-scrub',
    onInput: (v) => {
      stop();
      const t = v / 1000;
      // A drag is a fresh intention rather than a paused run, so re-aim at the end they
      // are furthest from. Set before `setProgress`, which reads it to label the button.
      heading = t > 0.5 ? -1 : 1;
      setProgress(t, true);
    },
  });

  const playBtn = button({
    label: 'Fold it',
    className: 'fb-play',
    onClick: () => (playing ? stop() : play()),
  });

  const scrubReadout = el('span', { className: 'fb-scrub__value', text: 'closed' });

  /** Which way the next press runs. Opens at -1 because the app opens on a finished
   *  box, so the first thing on offer is taking it apart. */
  let heading: 1 | -1 = -1;

  /** Which end the button runs to. At either end there is only one way to go — and on
   *  a closed box that means offering the way back, rather than silently snapping to
   *  flat and folding it again, which is what it used to do.
   *
   *  In between, keep going the way we were already headed. Deciding purely on which
   *  half you are in reads fine until you pause at 60% on the way UP, whereupon the
   *  button flips to "Unfold it" and there is no way to resume folding without
   *  dragging back below the middle. */
  function playTarget(): 0 | 1 {
    if (progress >= 0.999) return 0;
    if (progress <= 0.001) return 1;
    return heading > 0 ? 1 : 0;
  }

  /** The button says what pressing it will DO. Anything else is a button that lies —
   *  and it has to be re-read after a scrub, not only after a play, because dragging
   *  past half way is what changes the answer. */
  function syncPlayLabel(): void {
    if (playing) return;
    playBtn.setLabel(playTarget() === 1 ? 'Fold it' : 'Unfold it');
  }

  function setProgress(t: number, fromScrub = false): void {
    progress = Math.max(0, Math.min(1, t));
    rig?.setProgress(progress);
    // The fold just moved every panel, so where the model sits on the floor is no
    // longer what it was measured as. Without this the box sinks into the build plate
    // partway through — 16 mm on the hinged lid.
    viewer.settleFoldRig();
    if (!fromScrub) scrub.setValue(Math.round(progress * 1000));
    scrubReadout.textContent =
      progress <= 0.001 ? 'flat' : progress >= 0.999 ? 'closed' : `${Math.round(progress * 100)}%`;
    syncPlayLabel();
  }

  let playRaf = 0;
  /** Time for the FULL travel. A part-way run is scaled off this, so the box folds at
   *  one speed whether it starts flat, closed or half way through. */
  const PLAY_MS = 2600;
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)') ?? {
    matches: false,
  };

  function play(): void {
    const to = playTarget();
    const from = progress;
    const span = Math.abs(to - from);

    // Someone who asked their system for less motion gets the destination, not a
    // performance. The scrubber is still there if they want to watch it.
    //
    // requestAnimationFrame also does not fire in a hidden tab, so a play started
    // there would leave the button reading "Pause" for the rest of the session.
    if (reducedMotion.matches || document.hidden) {
      setProgress(to);
      return;
    }

    heading = to === 1 ? 1 : -1;
    playing = true;
    playBtn.setLabel('Pause');
    const ms = Math.max(1, PLAY_MS * span);
    const started = performance.now();
    const step = () => {
      if (!playing) return;
      const u = Math.min(1, (performance.now() - started) / ms);
      setProgress(from + (to - from) * u);
      if (u >= 1) {
        stop();
        return;
      }
      playRaf = requestAnimationFrame(step);
    };
    playRaf = requestAnimationFrame(step);
  }

  function stop(): void {
    playing = false;
    cancelAnimationFrame(playRaf);
    syncPlayLabel();
  }

  // Switching away mid-fold freezes rAF. Without this the loop never resumes and the
  // button sits on "Pause" for the rest of the session.
  //
  // It goes on `document`, which outlives the container a host clears — so it is the one
  // listener here that has to be taken off by hand. Left on, every visit to this generator
  // would strand another copy calling `stop()` on a rig that no longer exists.
  const onVisibilityChange = () => {
    if (document.hidden) stop();
  };
  document.addEventListener('visibilitychange', onVisibilityChange);
  cleanups.push(() => document.removeEventListener('visibilitychange', onVisibilityChange));

  // The fold control belongs ON THE STAGE, in the kit's bottom-centre slot, next to
  // the thing it moves.
  //
  // It used to live at the bottom of the left sidebar, under five other sections, on
  // the reasoning that a 380 px scrubber parked over the stage covers the box. That
  // reasoning was wrong twice: it costs a scroll to the end of the panel to press the
  // one button the whole app is built around, and nobody looks in a settings column
  // for a playback control. The kit's own slot map has said so all along — bottom
  // centre is "whatever the current mode is editing" — so this is a compact row in
  // that slot, and the viewer already frames the model with padding above it.
  const foldRow = el('div', { className: 'fb-scrub-row' }, [playBtn, scrub, scrubReadout]);

  // Filled in by every rebuild — see `renderLegend`.
  const dielineLegend = el('div', { className: 'fb-legend' });
  const dielineSwitches = el('div', { className: 'fb-dieline-switches' }, [
    toggleSwitch({
      label: 'Panel names',
      compact: true,
      checked: showLabels,
      onChange: (v) => {
        showLabels = v;
        if (result) flat.render(result, { showLabels, showSheet });
      },
    }),
    toggleSwitch({
      label: 'Sheet outline',
      compact: true,
      checked: showSheet,
      onChange: (v) => {
        showSheet = v;
        if (result) flat.render(result, { showLabels, showSheet });
      },
    }),
  ]);
  const dielineToggles = el('div', { className: 'fb-dieline-body' }, [dielineLegend, dielineSwitches]);

  // One panel, two faces: the fold scrubber while you are watching it fold, the
  // dieline's own switches while you are looking at the flat file. Never both — the
  // kit's slot map allows exactly one thing down there.
  const foldPanel = stagePanel({
    title: 'Fold',
    body: [foldRow],
    open: true,
    titleHidden: true,
  });
  // A title reading "Fold" over a button reading "Fold it", plus a line explaining
  // that a slider is draggable, made the panel 147 px — a fifth of the stage, sitting
  // on the box. The heading stays in the DOM for screen readers and comes off the
  // screen; the control labels itself.
  foldPanel.root.classList.add('fb-panel--bare');
  // The same for the dieline's panel: the colour key and its two switches name themselves, and
  // the view bar over the stage already says "Flat". A heading made the panel taller, on top
  // of the blank it describes.
  const dielinePanel = stagePanel({
    title: 'Flat',
    body: [dielineToggles],
    open: false,
    titleHidden: true,
  });
  dielinePanel.root.classList.add('fb-panel--bare');

  function legendChip(label: string, colour: string): HTMLElement {
    return el('span', { className: 'fb-legend__chip' }, [
      el('span', { className: 'fb-legend__swatch', attrs: { style: `background:${colour}` } }),
      el('span', { text: label }),
    ]);
  }

  /** What each operation is CALLED in the legend. The colours come from `OP_COLOR`, which
   *  is the same table the dieline and the exported SVG paint from — they used to be three
   *  hex literals written out here, which is a copy that can only ever drift. */
  function opLabel(op: Op): string {
    switch (op) {
      case 'cut':
        return CUT ? 'Cut' : 'Outline';
      // One word for both, because only one of them is ever in a drawing and they are
      // different COLOURS — the legend's job is to name the colour on screen, and how the
      // fold is made is already named by the control that decides it. "Fold (perforated)"
      // also made the key too wide to sit beside the switches, which is the shape this
      // panel wants: what the colours mean on one side, the two switches on the other.
      case 'crease':
      case 'perf':
        return 'Fold';
      case 'film':
        return 'Film';
      case 'engrave':
        return 'Logo';
    }
  }

  /** One chip per operation the drawing actually contains, in cut order. The logo's chip is in
   *  the theme's ink, the colour the dieline draws it in (`.fb-flat__mark`): the file's ENGRAVE
   *  black was a swatch nobody could see on the dark panel. */
  function renderLegend(ops: Set<Op>): void {
    const order: Op[] = ['cut', 'crease', 'perf', 'engrave', 'film'];
    dielineLegend.replaceChildren(
      ...order
        .filter((op) => ops.has(op))
        .map((op) => legendChip(opLabel(op), op === 'engrave' ? 'var(--text)' : OP_COLOR[op])),
    );
  }

  const viewBar = previewBar<'flat' | 'fold'>({
    label: 'View',
    modes: {
      label: 'View',
      options: [{ value: 'fold', label: '3D' }, { value: 'flat', label: 'Flat' }],
      value: 'fold',
      onChange: (m) => {
        wantedMode = m;
        showMode(m);
      },
    },
  });

  /** What the model is standing on. Printing it flat is a print like any other, so the
   *  stage shows the bed chosen under Printing — at t = 0 that is literally the
   *  print, blank on the plate, which is the one view that answers "will it fit". Cutting
   *  from card gets the plain grid instead: a Bambu plate under a paper box would be a
   *  lie about the process. */
  function syncPlate(): void {
    const sheet = sheetFor(params);
    viewer.setPlate(params.makeMode === 'print' ? (sheet?.plate ?? 'grid') : 'grid');
  }

  function showMode(m: 'flat' | 'fold'): void {
    // The bar is not the source of truth — this is — and a rebuild can move the mode
    // without anyone having clicked. Reflect it, or the pill lies about what is on
    // screen. `setValue` does not re-enter `onChange`.
    viewBar.setValue(m);
    const isFlat = m === 'flat';
    flat.root.classList.toggle('hidden', !isFlat);
    stageCanvas.classList.toggle('hidden', isFlat);
    foldPanel.setOpen(!isFlat);
    dielinePanel.setOpen(isFlat);
    // Nothing to draw behind the flat view.
    viewer.setPaused(isFlat);
    if (isFlat) stop();
  }

  /** Hide the controls a style does not use, rather than leaving dead sliders on
   *  screen. A sleeve has no tuck and a divider has no window. */
  function syncVisibility(): void {
    const uses = styleMeta(params.style).uses;
    const show = (node: HTMLElement, on: boolean) => node.classList.toggle('hidden', !on);
    const anyHandle = !!uses.handle;

    show(controls.handle, anyHandle);
    // The handle slider only means anything once there IS a handle. A tray's grip and
    // a carry box's strap are both driven by it.
    show(controls.handleHeight, anyHandle && params.handle);
    show(controls.lidHeight, !!uses.lid);
    show(controls.lidPlay, !!uses.lid);
    show(controls.tuckDepth, !!uses.tuck);
    show(controls.tuckLock as HTMLElement, !!uses.tuck);
    show(controls.thumbNotch, !!uses.tuck);
    if (CUT) show(controls.glueTab!, !!uses.glue);
    show(controls.window, !!uses.window);
    show(controls.windowScale, !!uses.window && params.window);
    show(controls.windowRadius, !!uses.window && params.window);
    // The film insert is a second outline on its own layer, to be cut from acetate.
    // `buildPrintable` skips it — there is nothing to print — so it is a control with
    // no effect whenever the box is being printed.
    if (CUT) {
      const shown = !!uses.window && params.window && params.makeMode === 'cut';
      show(controls.filmInsert!, shown);
      show(controls.filmMargin!, shown && params.filmInsert);
    }
    show(controls.dividerCols, !!uses.divider);
    show(controls.dividerRows, !!uses.divider);
    for (const [kind, id] of [['sheet', CUSTOM_SHEET_ID], ['plate', CUSTOM_PLATE_ID]] as const) {
      const rows = customRows[kind];
      if (!rows) continue;
      show(rows.w, params.sheetId === id);
      show(rows.h, params.sheetId === id);
    }
    show(controls.hangTab as HTMLElement, !!uses.hangTab);
    // Relabelled rather than rebuilt, so each field keeps its place and its listener. They show
    // what the solver uses, which is the pick only when this box offers it.
    const hang = hangMode(params);
    const hangs = !!uses.hangTab && hang !== 'none';
    relist(controls.hangTab as HTMLElement, hangOptions(params.style), hang);
    const faces = styleMeta(params.style).windowFaces ?? [];
    relist(
      controls.windowFace as HTMLElement,
      faces.map((f) => ({ value: f.id, label: f.label })),
      windowHost(params),
    );
    // Only worth asking when there is more than one answer.
    show(controls.windowFace as HTMLElement, !!uses.window && params.window && faces.length > 1);
    show(controls.lidWings, !!uses.lidWings);
    show(controls.hangHole as HTMLElement, hangs);
    show(controls.hangEnd as HTMLElement, !!uses.hangEnd && hangs);
    show(controls.hangTabHeight, hangs && hang !== 'hole');
    show(controls.roofPitch, !!uses.roof);

    // The logo. Which rows are live follows the one choice at the top of its category —
    // and the whole category goes when the style has no face to put one on. A divider is a
    // set of slotted strips with no panels at all: the control would have looked live,
    // done nothing, and raised a warning about a box the user had not asked to change.
    // Its two rail categories (Logo, Font) follow `logoPossible` and `typing`, and a
    // category with nothing showing leaves the rail on its own.
    const logoFaceList = result ? logoFaces(result.net, params.style) : [];
    const logoPossible = logoFaceList.length > 0;
    show(logoControls.kind as HTMLElement, logoPossible);
    const logoOn = logoPossible && params.logo !== 'none';
    const typing = logoPossible && params.logo === 'text';
    show(logoRow, typing);
    show(fontChoice, typing);
    show(logoDrop, logoPossible && params.logo === 'svg');
    show(logoName, logoPossible && params.logo === 'svg' && params.logoSvg !== '');
    show(logoControls.scale, logoOn);
    show(logoControls.rotation, logoOn);
    // Faces come off the BUILT net, so a panel a size has squeezed away is never offered
    // — and a face carried in from another style falls back to the first rather than
    // putting the logo on a panel that is not there. `logoHost` applies the same rule.
    // `logoFaceList`, and NOT the `faces` a few lines up, which is the WINDOW's list. They
    // are the same array on a mailer and nothing alike on a tray — whose window list is
    // empty, because a webbed tray has no face a window may weaken — so "Logo on" was
    // being offered the wrong set, and on every style without a window list it was offered
    // none at all and hid itself. Two lists in one function with one of them named `faces`:
    // the same trap as reaching into a migrated control's container by its old name.
    if (logoFaceList.length) {
      relist(
        logoControls.face as HTMLElement,
        logoFaceList.map((f) => ({ value: f.id, label: f.label })),
        logoHost(result!.net, params),
      );
    }
    show(logoControls.face as HTMLElement, logoOn && logoFaceList.length > 1);
    // The sentence under the export buttons says what THIS mode's file is, not what this
    // build can do. The 100 mm check rectangle only exists in the cut files, and the embed
    // carries both halves — so a MakerWorld user on "3D print it" was being told to find a
    // rectangle in a file that has never contained one.
    setExportNote(footer, exportNote(params.makeMode));

    // Card and Cutting while cutting, Printing while printing, and the Download that makes that
    // file. A category with nothing showing leaves the rail, so its rows are what is hidden.
    // In the print-only build the cut half was never built, and the bundler drops all of this.
    if (CUT) {
      const ui = cutUI!;
      const perf = params.foldMode === 'perf';
      show(ui.perfAuto, perf);
      // Dead sliders while the dash size is being worked out per fold.
      show(ui.perfCut, perf && !params.perfAuto);
      show(ui.perfGap, perf && !params.perfAuto);
      const printing = params.makeMode === 'print';
      show(ui.cardSet, !printing);
      show(ui.cuttingSet, !printing);
      show(printingSet, printing);
      setExportLabel(footer, 'box', exportLabel(params.makeMode));
    }
    // A category whose rows were all just hidden leaves the rail, and one that has something
    // again comes back; the open one falls back to the first that is shown.
    rail.refresh();
  }

  // ---------------------------------------------------------------------------
  // 6b. Undo, redo and Reset
  // ---------------------------------------------------------------------------
  // The project carries the unit, so it is a setting like any other.
  units.onChange((unit) => {
    if (unit === params.units) return;
    params = { ...params, units: unit };
    showParams();
    if (result) updateStatus(result);
    history.note();
  });

  /** Every SVG used so far. A step names its logo by number: sixty steps are not sixty copies of
   *  a big drawing. */
  const svgs: string[] = [];
  function svgNumber(source: string): number {
    const known = svgs.indexOf(source);
    return known < 0 ? svgs.push(source) - 1 : known;
  }
  const historyRow = historyControls({ onUndo: () => history.undo(), onRedo: () => history.redo() });
  const history = undoHistory({
    snapshot: () => JSON.stringify({ ...params, logoSvg: svgNumber(params.logoSvg) }),
    // Our own step, not a file: not `readSettings`, which is for what comes from outside.
    apply: (step) => {
      const saved = JSON.parse(step) as Omit<BoxParams, 'logoSvg'> & { logoSvg: number };
      const next: BoxParams = { ...saved, logoSvg: svgs[saved.logoSvg]! };
      useSettings(next, next.style !== params.style);
    },
    onState: (s) => historyRow.setState(s),
    keys: true,
  });

  // Resets the settings and keeps what was brought in, the words and the SVG, how the box is made
  // and the unit: none of those is a setting that went wrong.
  const reset = button({
    label: 'Reset',
    icon: ICONS.rotateLeft,
    emphasis: 'secondary',
    onClick: () => {
      const { makeMode, units: unit, logoText: words, logoSvg, logoSvgModes } = params;
      const kept = { makeMode, units: unit, logoText: words, logoSvg, logoSvgModes };
      useSettings(printOnly({ ...DEFAULT_PARAMS, ...kept, sheetId: defaultSheet(makeMode) }), true);
      toast('Settings reset', { kind: 'ok' });
    },
  });

  // ---------------------------------------------------------------------------
  // 7. CHROME
  // ---------------------------------------------------------------------------
  // No standing callout. It said "measure your card", which is now the help tip on the
  // one field it applies to — and it was flatly wrong in print mode, where there is no
  // card. A banner every visitor dismisses is 139 px of the panel that the style picker
  // needed more.

  // One Download, for the file the make mode makes: the cut files, or the 3MF. No STL: the
  // hinge is the sheet's first layer, and only the 3MF carries the slicer settings that keep
  // it one layer, the logo's second color and the plates. Inside MakerLab the label starts
  // with "Export", which the kit passes through untouched: nothing is downloaded in the host.
  function exportLabel(make: BoxParams['makeMode']): string {
    if (CUT && make === 'cut') return MAKERLAB ? 'Export cut files' : 'cut files';
    return MAKERLAB ? 'Export 3MF' : '3MF';
  }

  /* The licence line for the MakerLab artifacts.

     Not the kit's modal or its reminder toast, which is what every other build shows. Both
     pitch `BRAND.pricing.subscription` through a `target="_blank"` link, and the host's sandbox
     has `allowPopups: false`, so inside MakerLab they are a price with a dead button under it:
     the clicker suppresses them for exactly that. The licence still travels on every export,
     in the one place that survives the host's OBJ -> 3MF conversion and reaches the model page:
     the artifact's description (the keycap generator's approach). The in-app toast after an
     export says it too, in words, with no link to go dead. */
  const LICENSE_NOTE = `Free for personal use; selling what you make from it requires a commercial license: ${BRAND.urls.mwCommercial}`;

  /** The cover the host shows for the artifact. 512 px a side, the same as the clicker's:
   *  big enough to read on a model page, small enough that the data URL stays tens of
   *  kilobytes rather than megabytes. */
  const COVER_EDGE_PX = 512;

  /** A real render of the box for the host's cover image, as a PNG data URL.
   *
   *  `renderCoverPng` frames the whole model square at a fixed angle and draws a fresh frame
   *  before it reads the canvas back, so this is never a blank, stale or half-framed buffer —
   *  and it is 512 px a side rather than the pane's size, which on a wide screen was a 1704 px
   *  PNG and about 3 MB of base64 on an artifact the host caps at 10 MB. On the dieline view
   *  the 3D canvas is `display: none` and measures 0 × 0, which would render nothing, so it is
   *  shown for the one synchronous render and hidden again before anything can paint.
   *
   *  Never throws. A cover that will not render is cosmetic; the zip or the OBJ underneath it
   *  is the thing the user asked for, and it is already built by the time this runs. So a
   *  failure falls back to a valid 1 × 1 PNG and the export still goes. */
  async function renderCoverDataUrl(): Promise<string> {
    try {
      const hidden = stageCanvas.classList.contains('hidden');
      stageCanvas.classList.remove('hidden');
      const pending = viewer.renderCoverPng(COVER_EDGE_PX);
      if (hidden) stageCanvas.classList.add('hidden');
      const blob = await pending;
      if (!blob) {
        console.warn('[foldbox] the cover render produced no image; exporting with a blank cover.');
        return BLANK_COVER;
      }
      return await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = () => reject(reader.error ?? new Error('Could not read the cover image.'));
        reader.readAsDataURL(blob);
      });
    } catch (err) {
      console.warn('[foldbox] the cover render failed; exporting with a blank cover.', err);
      return BLANK_COVER;
    }
  }

  /** The glue, as the shelf's `exportToHost` takes it ("MakerLab export"). This app sends both
   *  kinds, cut files and the printed sheet, so the link is typed by the glue's own options,
   *  whose layer height is the host's list rather than any string. */
  const makerlabLink: HostLink<MakerlabExportOptions> = {
    isEmbedded: mlEmbedded,
    isReady: mlReady,
    can: mlCan,
    connect: () => initMakerlab({ onDisconnect: makerlabDisconnected }),
    send: (options) => sdkExport(options),
    isCancelled: isExportCancelled,
    hostToast: sdkToast,
    needsUpdate,
  };
  /** Where `exportToHost` says what happened: this screen's status line and toasts. */
  const makerlabReport: HostReport = {
    status: (text, kind) => status.set(text, kind),
    toast: (text, kind) => toast(text, { kind }),
  };

  const footer = sidebarFooter({
    // The label and the note follow the make mode from here on: `syncVisibility` sets both on
    // every rebuild. These are only their opening values.
    formats: [{ id: 'box', label: exportLabel(params.makeMode) }],
    exportNote: exportNote(params.makeMode),
    onExport: async () => {
      // The box as the settings stand, never the last one drawn. A refusal (it would not fold,
      // or could not be built) is thrown in its own words, which the export panel shows.
      const result = await settled();
      // The settings that box was built from: the ones on screen can move on while a host answers.
      const params = result.params;
      const cutting = CUT && params.makeMode === 'cut';
      // Too big for the sheet or plate is said, never refused: the user knows what they
      // will lay it out on (solve.ts, the `sheet` warning).
      if (result.overflow) {
        const what = fitSubject(result);
        const [w, h] = what.sizeMm.map((v) => v.toFixed(0));
        const on = cutting ? 'sheet' : 'plate';
        toast(`The ${what.name} is ${w} × ${h} mm, bigger than the ${on}. Exported anyway.`, { kind: 'warn' });
      }
      // Said in every print toast when the pieces print apart.
      const onPlates = result.plates.length > 1 ? ` The ${pieceList(result)} are on ${result.plates.length} plates.` : '';
      const name = `${styleMeta(params.style).name} ${params.lengthMm}x${params.widthMm}x${params.heightMm}`;

      if (MAKERLAB) {
        /* Sent to the host by the shelf's `exportToHost`: connected first, or nothing is made
           (it waits for a handshake still in flight, or runs one fresh one), then sent, and
           every answer said: sent, cancelled (quietly), failed, or no answer in a minute.

           No download attempt: the sandbox has `allowDownloads: false`, so it would vanish with
           no error. No licence modal either, which is the other half of what the clicker found
           this path doing: a subscription pitch through a dead link, on top of an export that
           silently never happened. Each `make` below notes its own success toast, which goes
           up only once the host has the file. */
        const built = result;
        let doneToast = '';

        if (!cutting) {
          // The OBJ route: the host builds the 3MF from an OBJ and an MTL of colours. Never a
          // .3mf of our own inside a zip, which the SDK guide forbids and MakerWorld's review
          // made the clicker and the keycap generator stop doing.
          const baseName = `${params.style}-${params.lengthMm}x${params.widthMm}x${params.heightMm}-printable`;
          const sent = await exportToHost(makerlabLink, makerlabReport, async () => {
            const { parts, stats } = buildPrintable(built.net, params, built);
            if (!parts.length) throw new Error('There is no geometry to print at this size.');
            // One OBJ per plate: the host makes a plate of each.
            const { objs, mtl } = buildObjMtlPlates(parts, {
              mtlFileName: `${baseName}.mtl`,
              provenance: {
                title: name,
                generator: 'foldbox',
                application: `${BRAND.name} Fold-Up Box Generator`,
                buildId: import.meta.env.VITE_BUILD_ID,
              },
            });
            const logo = stats.logoRings ? ' The logo is a second color in the first layer.' : '';
            doneToast =
              `Exported to MakerLab: ${stats.sheetMm.toFixed(2)} mm sheet, ${stats.hingeMm.toFixed(2)} mm hinges.${onPlates}${logo} ` +
              'Free for personal use; selling prints needs a commercial license.';
            return printExport({
              fileName: `${baseName}.obj`,
              buffer: objs.length === 1 ? textToArrayBuffer(objs[0]!) : objs.map(textToArrayBuffer),
              mtl,
              coverImage: await renderCoverDataUrl(),
              description:
                `${name}, printed flat as a ${stats.sheetMm.toFixed(2)} mm sheet with ` +
                `${stats.hingeMm.toFixed(2)} mm fold grooves.${onPlates} Print at 0.2 mm layers, no supports. ` +
                LICENSE_NOTE,
            });
          }, { what: 'the 3MF' });
          if (sent) toast(doneToast, { kind: 'ok' });
          return;
        }

        // A 2D export: the host goes straight to its download dialog instead of asking
        // which FDM printer a laser cut is for (see `cutExport`).
        const sent = await exportToHost(makerlabLink, makerlabReport, async () => {
          const files = buildCutFiles(built, {
            title: name,
            params,
            buildId: import.meta.env.VITE_BUILD_ID,
          });
          doneToast =
            `Exported ${files.baseName}.zip to MakerLab: SVG, DXF and an assembly sheet. ` +
            'Free for personal use; selling boxes needs a commercial license.';
          return cutExport({
            fileName: `${files.baseName}.zip`,
            buffer: bytesToArrayBuffer(files.zip),
            coverImage: await renderCoverDataUrl(),
            description: `${name}: cut files (SVG, DXF and a README with the settings). ${LICENSE_NOTE}`,
          });
        }, { what: 'the cut files' });
        if (sent) toast(doneToast, { kind: 'ok' });
        return;
      }

      if (!cutting) {
        const baseName = `${params.style}-${params.lengthMm}x${params.widthMm}x${params.heightMm}-printable`;
        // Centred on the plate picked, and a second plate where Studio puts that bed's second.
        const plate = sheetFor(params);
        const meta = {
          title: name,
          baseName,
          buildId: import.meta.env.VITE_BUILD_ID,
          ...(plate.kind === 'plate' ? { plateSize: [plate.widthMm, plate.heightMm] as [number, number] } : {}),
        };
        const built = buildPrintableFile(result.net, params, meta, result);
        const stats = built.stats;

        // With a host the file goes to the host's own export path rather than the browser's
        // download bar. `downloadPrintable` would build the same bytes a
        // second time, so both paths share the one `buildPrintableFile` above.
        let headline = built.fileName;
        if (host) {
          const { indexed } = await host.exportToLibrary(
            { name: built.fileName, bytes: built.data },
            { designer: 'Fold-Up Box Generator' },
          );
          headline = indexed ? 'Exported to your library' : `Exported as ${built.fileName}`;
        } else {
          downloadFile(built.data, built.fileName, built.mime);
        }

        const logo = stats.logoRings
          ? ' The logo is inlaid into the first layer: print it in two colors, or pause and swap.'
          : '';
        const mountains = stats.mountains
          ? ` ${stats.mountains} fold${stats.mountains === 1 ? '' : 's'} go the other way; press those from the underside.`
          : '';
        toast(
          `${headline}: ${stats.sheetMm.toFixed(2)} mm sheet, ${stats.hingeMm.toFixed(2)} mm hinges.${onPlates}${logo}${mountains}`,
          { kind: 'ok' },
        );
        licenseAfterExport();
        return;
      }

      const files = downloadCutFiles(result, {
        title: name,
        params,
        buildId: import.meta.env.VITE_BUILD_ID,
      });
      toast(`${files.baseName}.zip: SVG, DXF and an assembly sheet.`, { kind: 'ok' });
      licenseAfterExport();
    },
    // The host draws Save and Open itself once it owns projects; two Save buttons that do
    // different things is worse than either one alone. `Boolean(...)` and not `isDesktop()`:
    // a desktop host that does not offer the capability still needs these.
    //
    // Also true in the MakerLab embed, where nobody owns them: the sandbox has downloads off,
    // so Save would produce nothing. The kit then draws Help and the theme toggle only.
    hostOwnsProjects: MAKERLAB || Boolean(host?.registerProject),
    onSave: () =>
      downloadFile(JSON.stringify(markProject(PROJECT_FILE, params), null, 2), `${params.style}-box.json`, 'application/json'),
    onLoad: (file?: File) =>
      file &&
      readProjectFile(file, (data) => {
        openSettings(data as Record<string, unknown>);
        toast('Project loaded', { kind: 'ok' });
      }, PROJECT_FILE),
    onHelp: () => {
      // The dialog is built when it opens, so the paragraphs that describe ONE mode follow
      // the mode the user is on rather than the build. `CUT &&` keeps them foldable: in the
      // print-only build the flag is the literal false, so the strings go with the branch.
      const cutting = CUT && params.makeMode === 'cut';
      return dialog({
        title: 'Fold-up boxes',
        // Everything both builds share stays one entry. The paragraphs about cutting are
        // spread in only when the cut half is in the build: an app that talks about
        // lasers it cannot export for promises something it does not do.
        content: [
          CUT
            ? 'Pick a box and how you are making it, cut from card or printed flat on a 3D printer, ' +
              'then set its size. Every setting is on the left, one category at a time; anything to ' +
              'watch out for is on the right, over the download. The button under the model ' +
              'runs the fold both ways: it folds a flat blank up, and unfolds a finished box back to ' +
              'the sheet.'
            : 'Pick a box, set its size, and print it flat as a thin sheet you fold once. Every ' +
              'setting is on the left, one category at a time; anything to watch out for is on the ' +
              'right, over the download. The ' +
              'button under the model runs the fold both ways: it folds a flat blank up, and unfolds ' +
              'a finished box back to the sheet.',
          'Six styles need no glue at all, and each carries the ECMA code of the trade structure ' +
          'it is built from. The mailer (ECMA B20.01.00.50) locks itself by rolling each end down ' +
          'over the corner ears and pushing two tabs through the floor; the webbed tray ' +
          '(B20.04.00.00) locks by folding each corner double on a 45° crease instead.',
          'The gable box (A55.75.01.03) is the handled one: two roof panels lean in to a ridge, ' +
          'the two handle blades meet face to face above it, and an ear at each end drops its slot ' +
          'over BOTH blades at once, and that notch in the blades\u2019 shoulders is the lock. It needs ' +
          'the one glued lap every tube box needs, and nothing else.',
          'To hang a box on a shop peg, the hang tab adds a euro slot (ISO 15348). A header above ' +
          'the back wall doubled over on itself puts the slot through two plies, which is what stops ' +
          'it tearing off the peg, and it moves the lid to the front, because the header now owns ' +
          'the back wall\u2019s top edge.',
          ...(cutting
            ? [
                'CUTTING IT. The one number that matters is how thick your card actually is: every ' +
                  'tab, slot and lid clearance is built from it. The number on the packet is not it: ' +
                  '300 gsm runs anywhere from 0.30 to 0.46 mm. Stack ten sheets, measure, divide ' +
                  'by ten.',
              ]
            : []),
          'PRINTING IT. The thickness is worked out for you: layers times layer height. Two layers ' +
            'of 0.2 mm is 0.40 mm, which is exactly what 300 gsm card measures, so it folds like ' +
            'card. Fold lines come out as grooves down to one layer.',
          cutting
            ? 'Boxes eat a lot of paper, far more than anyone expects. If the blank does not fit, ' +
              'press "Resize to fit" under Size rather than hunting for the number by hand. On A4 or ' +
              'a 12 in mat this is a small-box tool.'
            : 'A blank is much wider than the box it makes: a mailer\u2019s is L + 4H across before ' +
              'it is anything else. If it does not fit the plate, press "Resize to fit" under Size ' +
              'rather than hunting for the number by hand.',
          ...(cutting
            ? [
                'No cutter can crease, so fold lines come out as a laser score, a perforation, or a ' +
                  'pen line you fold by hand. The machine preset picks the right one.',
                'Every export carries a 100 mm rectangle. Measure it in your cutting software ' +
                  'before you cut a real sheet: if it reads 133 mm your importer guessed the wrong ' +
                  'DPI, and the DXF will fix it.',
              ]
            : []),
          // Inside MakerLab nothing is downloaded, and the one setting that is not a choice
          // there deserves its reason on the page that explains the rest.
          ...(MAKERLAB
            ? [
                'EXPORTING. The export button sends the file to MakerLab rather than downloading ' +
                  'it: cutting gives a zip of cut files, printing gives a 3MF that MakerLab builds ' +
                  'for your printer. The layer height is fixed at 0.20 mm here. MakerLab does not ' +
                  'let an app set the first layer height, and Bambu’s stock profiles leave it at ' +
                  '0.20 mm, so the sheet is built at 0.20 mm to match.',
              ]
            : []),
        ].join('\n\n'),
        actions: [{ label: 'Got it', primary: true }],
      });
    },
    themeStorageKey: 'foldbox-theme',
  });

  // ---------------------------------------------------------------------------
  // 8. ASSEMBLE
  // ---------------------------------------------------------------------------
  /** Everything under Printing, in one box: hidden as one, the category leaves the rail. */
  const printingSet = el('div', { className: 'fb-set' }, [
    plateField,
    customRows.plate.w,
    customRows.plate.h,
    // Inside MakerLab the layer height is fixed (see `MAKERLAB_LAYER_HEIGHT_MM`), so it is
    // not offered: a dropdown with one live answer is a control that lies. Help says why,
    // and the layer steppers say what it comes to.
    ...(MAKERLAB ? [] : [printControls.layerHeight]),
    printControls.sheetLayers,
    printControls.flapLayers,
    printControls.hingeLayers,
    printControls.hingeWidth,
  ]);

  /*
    The rail: every setting, one category open at a time, each a thing the customer would name,
    in the order they think about a box. Which box and how big; how it closes and what it
    carries; what goes on it; then how it is made. A category this box does not have leaves the
    rail on its own (`syncVisibility` ends in `rail.refresh()`): a tray has no lid.
  */
  const rail = settingsRail({
    label: 'Box settings',
    // The rail is the whole left panel: it runs edge to edge and the open category scrolls.
    flush: true,
    items: [
      {
        id: 'box',
        label: 'Box',
        icon: ICONS.box,
        body: [
          styleCards.root,
          el('div', { className: 'fb-style-meta' }, [styleBadge, styleCode]),
          // Under the badge that says the box has one.
          ...(CUT ? [controls.glueTab!] : []),
        ],
      },
      {
        id: 'size',
        label: 'Size',
        icon: ICONS.dimensions,
        body: [
          controls.length,
          controls.width,
          controls.height,
          controls.dividerCols,
          controls.dividerRows,
          fitBtn,
          controls.basis,
          controls.units,
        ],
      },
      {
        id: 'lid',
        label: 'Lid',
        icon: ICONS.lid,
        body: [
          controls.lidHeight,
          controls.lidPlay,
          controls.lidWings,
          controls.tuckDepth,
          controls.tuckLock,
          controls.thumbNotch,
          // A gable box's lid is its roof.
          controls.roofPitch,
        ],
      },
      { id: 'handle', label: 'Handle', icon: ICONS.handle, body: [controls.handle, controls.handleHeight] },
      {
        id: 'window',
        label: 'Window',
        icon: ICONS.frame,
        body: [
          controls.window,
          controls.windowFace,
          controls.windowScale,
          controls.windowRadius,
          ...(CUT ? [controls.filmInsert!, controls.filmMargin!] : []),
        ],
      },
      {
        id: 'hang',
        label: 'Hanger',
        title: 'Hang tab',
        icon: ICONS.tag,
        body: [controls.hangTab, controls.hangHole, controls.hangEnd, controls.hangTabHeight],
      },
      // The logo in one place: what it is (none, words or an SVG), then where it sits and how
      // big it is. The typeface is its own category, there while the logo is words.
      {
        id: 'logo',
        label: 'Logo',
        icon: ICONS.image,
        body: [
          logoControls.kind,
          logoRow,
          logoDrop,
          logoName,
          logoControls.face,
          logoControls.scale,
          logoControls.rotation,
        ],
      },
      { id: 'font', label: 'Font', icon: ICONS.text, fill: true, body: [fontChoice] },
      // How it is made: the one of the two that is not picked over the rail is not shown.
      ...(cutUI
        ? [
            { id: 'card', label: 'Card', icon: ICONS.card, divider: true, body: [cutUI.cardSet] },
            { id: 'cutting', label: 'Cutting', icon: ICONS.sliders, body: [cutUI.cuttingSet] },
          ]
        : []),
      { id: 'printing', label: 'Printing', icon: ICONS.layers, divider: true, body: [printingSet] },
    ],
  });

  const shell = appShell({
    // No topbar and no intro header inside MakerLab, as in the clicker and the keycap
    // generator: the host draws its own chrome and shows the app's name, MakerWorld's review
    // (2026-07-27) asked for the intro block to go, and both carry `target="_blank"` links that
    // the sandbox (`allowPopups: false`) would kill.
    topbar: MAKERLAB ? undefined : topbarLinks({ githubUrl: BRAND.urls.github, themeToggle: false }),
    // On a narrow screen: the preview, then what the build found, with Download pinned at the foot
    // beside a Settings button that opens the rail in a drawer. Not under a desktop host, which
    // mounts and tears this down as often as it likes: the narrow layout watches the window for
    // the life of the page, so it is for a shell built once per page, as the web and MakerLab do.
    phone: !host,
    // On a narrow screen the header is not shown, and the one choice in it has to stay in reach:
    // it moves to the top of the right panel.
    phoneKeep: makeRow ? [makeRow] : [],
    left: {
      // Slim chrome round a panel that is the rail and nothing else.
      compact: true,
      header: [
        // The name alone: the rail under it says what the tool does, and every line up here
        // pushes the rail's last categories off a laptop screen.
        ...(MAKERLAB ? [] : [generatorHeader({ title: 'Fold-Up Box Generator', hideCredit: true })]),
        // Cutting or printing, pinned over the rail rather than inside a category: it decides
        // which categories the rail ends in (Card and Cutting, or Printing) and which file
        // Download makes, so it stays in sight whichever category is open. Inside the Box
        // category it was the first row of the tallest one, and the scrollbar a laptop screen
        // gave that category squeezed "Cut from card" down to "Cut from c…". The print-only
        // build has no choice.
        ...(makeRow ? [makeRow] : []),
      ],
      scroll: [rail],
      footer: [buttonRow(historyRow, reset)],
      // "Made by Vostok Labs" and the Updates drawer, pinned at the foot: most of what is in
      // Updates arrived as an email about a box someone had already folded, so it is the
      // answer to "has my bug been fixed". Text, not a link, inside MakerLab's sandbox.
      credit: panelCredit({
        title: 'Fold-Up Box Generator',
        hostOwnsLinks: MAKERLAB,
        updates: { entries: CHANGELOG, title: 'Updates' },
      }),
    },
    stage: [
      stageCanvas,
      flat.root,
      stageTools([stageRow([viewBar.root])]),
      el('div', { className: 'fb-status' }, [status.root]),
      foldPanel.root,
      dielinePanel.root,
    ],
    // What the build found, at the foot, over the Download it is about.
    right: { scroll: [el('div', { className: 'fb-notes' }, [diagnostics.root])], footer: [footer] },
  });

  container.append(shell.root);

  // `onDemand`: a still box is drawn once, not sixty times a second.
  const viewer = createViewer(stageCanvas, { frameMul: 1.9, framePad: 20, onDemand: true });
  // Someone turning the box keeps their angle, even when a new one lands a moment later.
  viewer.controls.addEventListener('start', () => { refitNext = false; });

  showMode('fold');
  // Open on the finished box: that is what the user came to make. The scrubber and
  // the play button are right there to take it apart.
  setProgress(1);

  triggerRebuild(true);
  loop.flush();
  history.reset();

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
    getState: () => params,
    applyState: (loaded) => openSettings(loaded as Record<string, unknown>),
    capturePreview,
    suggestName: () => styleMeta(params.style).name,
  });

  if (import.meta.env.DEV) {
    (window as unknown as Record<string, unknown>).__foldbox = {
      get result() {
        return result;
      },
      get params() {
        return params;
      },
      setProgress,
      viewer,
      /** The printable solid, without writing a file — so the mesh can be inspected
       *  from the console and from a browser check without triggering a download. */
      printable: () => (result ? buildPrintable(result.net, params, result) : null),
    };
    cleanups.push(() => {
      delete (window as unknown as Record<string, unknown>).__foldbox;
    });
  }

  /**
   * Put `params` on every control and keep only what the controls can show. Load, the host's
   * project list, undo, Reset, the units switch and "Resize to fit" all end here.
   *
   * The kit's `syncControls` does the one-to-one fields and writes each control's clamped,
   * stepped value back into `params` (each caller has just made a new one), so a file saying
   * `lengthMm: 400` builds the 260 mm the slider shows rather than 400 behind it. The rest is
   * by hand below, and clamps the same way where its control can.
   */
  function showParams(): void {
    styleCards.setValue(params.style);
    describeStyle(params);
    // First, so every length below is written in it.
    units.set(params.units);
    syncControls(params, {
      units: controls.units,
      dimBasis: controls.basis,
      lengthMm: controls.length,
      widthMm: controls.width,
      heightMm: controls.height,
      lidHeightMm: controls.lidHeight,
      lidPlayMm: controls.lidPlay,
      tuckDepthMm: controls.tuckDepth,
      tuckLock: controls.tuckLock,
      thumbNotch: controls.thumbNotch,
      handle: controls.handle,
      handleHeightMm: controls.handleHeight,
      window: controls.window,
      windowScale: controls.windowScale,
      windowRadiusMm: controls.windowRadius,
      hangEnd: controls.hangEnd,
      hangHole: controls.hangHole,
      lidWings: controls.lidWings,
      logo: logoControls.kind,
      logoScale: logoControls.scale,
      logoText,
      hangTabHeightMm: controls.hangTabHeight,
      roofPitchDeg: controls.roofPitch,
      sheetLayers: printControls.sheetLayers,
      hingeLayers: printControls.hingeLayers,
      flapLayers: printControls.flapLayers,
      hingeWidthMm: printControls.hingeWidth,
      customPlateWMm: customRows.plate!.w,
      customPlateHMm: customRows.plate!.h,
    });
    if (CUT) {
      const ui = cutUI!;
      syncControls(params, {
        customSheetWMm: customRows.sheet!.w,
        customSheetHMm: customRows.sheet!.h,
        glueTabMm: controls.glueTab!,
        filmInsert: controls.filmInsert!,
        filmMarginMm: controls.filmMargin!,
        // Without their side effects: a project carries its own thickness, beam width, fold
        // marks and sheet, which picking a card or a machine by hand would overwrite.
        stockId: ui.stockField,
        caliperMm: ui.caliper,
        machineId: ui.machineField,
        kerfMm: ui.kerf,
        perfAuto: ui.perfAuto,
        perfCutMm: ui.perfCut,
        perfGapMm: ui.perfGap,
        makeMode: ui.makeMode,
      });
    }
    // 0 means the default of two, which the slider shows; only a real count is the slider's to clamp.
    controls.dividerCols.setValue(params.dividerCols || 2);
    if (params.dividerCols) params.dividerCols = controls.dividerCols.getValue();
    controls.dividerRows.setValue(params.dividerRows || 2);
    if (params.dividerRows) params.dividerRows = controls.dividerRows.getValue();
    // Both pickers hold strings.
    logoControls.rotation.setValue(String(params.logoRotation) as '0' | '90' | '180' | '270');
    params.logoRotation = Number(logoControls.rotation.getValue()) as BoxParams['logoRotation'];
    printControls.layerHeight.setValue(String(params.layerHeightMm));
    params.layerHeightMm = Number(printControls.layerHeight.getValue());
    // The hang tab's, the window's and the logo's lists follow the box, so the build that comes
    // next lists them again (`syncVisibility`), each showing what this box uses.
    // One setting, two lists: sheets of card and build plates. `setValue` ignores an id its
    // list does not have.
    for (const f of [...(cutUI ? [cutUI.sheetField] : []), plateField]) f.setValue(params.sheetId);
    // `false`: this is reflecting state that already changed, not making a choice.
    fontChoice.setValue(params.logoFont, false);
    fontChoice.setSample(fontSample(params.logoText));
    showLogoName();
    if (CUT) relist(cutUI!.foldMode, foldModeOptions(params.machineId), params.foldMode);
    refreshSheetRows();
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------
  /** The one way a whole set of settings reaches the screen: onto the controls, then the logo,
   *  whose load ends in the rebuild. */
  function useSettings(next: BoxParams, refit = false): void {
    params = next;
    if (refit) refitNext = true;
    showParams();
    void refreshArtwork();
  }

  /** A project file or a host's project: checked, shown, and a history of its own. */
  function openSettings(raw: Record<string, unknown>): void {
    const { params: next, lostFont } = readSettings(raw);
    useSettings(printOnly(next), true);
    history.reset();
    if (lostFont && params.logo === 'text') {
      toast('This version does not have the font the logo was saved with. Pick another under Font.', { kind: 'warn' });
    }
  }

  /** A still of the stage for the host's project list. Undefined rather than a throw: a
   *  missing thumbnail is not worth failing a save over. */
  function capturePreview(): string | undefined {
    const canvas = stageCanvas.querySelector('canvas');
    if (!(canvas instanceof HTMLCanvasElement)) return undefined;
    try {
      return canvas.toDataURL('image/png');
    } catch {
      return undefined;
    }
  }

  return () => {
    // Dialogs, drawers and toasts render on <body>, outside the container the host clears,
    // so a stranded one would outlive the generator that opened it. The Updates panel is a
    // drawer, which is why the second line arrived with it.
    closeAllDialogs();
    closeAllDrawers();
    stop();
    history.dispose();
    rig?.dispose();
    // The viewer holds the WebGL context. Mounting four generators and leaving without
    // this is four contexts the browser keeps until it starts dropping the oldest.
    viewer.dispose();
    for (const fn of cleanups.reverse()) {
      try { fn(); } catch { /* one failed cleanup must not strand the rest */ }
    }
    cleanups.length = 0;
    container.replaceChildren();
  };
}

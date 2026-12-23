import '@vostok/ui-kit/styles.css';
import '@vostok/plates/plates.css';
import '@vostok/fonts/fonts.css';
import './style.css';

import {
  ICONS,
  appShell,
  applyTheme,
  buildLoop,
  button,
  buttonRow,
  closeAllDialogs,
  dialog,
  diagnosticsList,
  el,
  generatorHeader,
  historyControls,
  licenseAfterExport,
  markProject,
  panelCredit,
  previewBar,
  readProjectFile,
  resolveTheme,
  sidebarFooter,
  stagePanel,
  stageRow,
  stageStatus,
  stageTools,
  toast,
  topbarLinks,
  undoHistory,
  workerClient,
  type Diagnostic,
} from '@vostok/ui-kit';
import { downloadFile, downloadThreeMF } from '@vostok/export';
import { loadPlateChoice, mountPlatePicker, plateSize } from '@vostok/plates';
import { markSeed } from '@vostok/watermark';
import { symbolById, symbolShapes, type Ring } from '@vostok/symbols';
import { createViewer, type ViewerPart } from '@vostok/viewer';
import { builds } from './builds';
import { keepSymbols, loadGift, openGift, stepOf, takeStep, type Open } from './carry';
import { CHANGELOG } from './changelog';
import type { Answer, Built, Marked, Request } from './engine';
import { facesFor, type FacesUsed } from './faces';
import { fieldsFor, type Fields } from './fields';
import { fileParts } from './file';
import { giftGallery, type Gallery } from './gallery';
import type { Gift, Values } from './gift';
import { giftById, GIFTS } from './gifts/index';
import { openingValues } from './kit/build';
import { layOnPlates, type Laid } from './plate';
import { PROJECT, coerceValues, fileBase } from './project';
import { WITH_RING } from './kit/props';
import { ON_PLATE, plateSpots, sceneOf, viewsOf, type View } from './scene';
import { settingsFor, type Settings } from './settings';
import { describe, problemsOf, wordsStop } from './status';
import { TEXT_SYMBOLS, readSymbols, symbolTexts, writeSymbols } from './text-symbols';
import { isPrinted, lines, manyWord, plainText } from './words';

/*
  Two screens and a hash: `#/` is the gallery (gallery.ts), `#/<gift>` the editor on one gift. The
  editor is ONE shell for the whole visit; opening a gift puts its own settings (settings.ts) and
  fields (fields.ts) in it.

    LEFT    All gifts, the gift's name, the few settings it has, Undo, Redo and Reset.
    STAGE   the gift, in one of its views, or as it lies on the plate.
    RIGHT   only what is typed, and Download.

  What a gift is: gift.ts. The gifts: gifts/. What builds them, in a worker: kit/ and engines/.
*/

const THEME = 'love-gifts-theme';
applyTheme(resolveTheme(THEME), THEME);

// ---------------------------------------------------------------------------
// 1. STATE: every gift opened in this visit, as it was left.
// ---------------------------------------------------------------------------
const visit = new Map<string, Open>();
let gift: Gift = GIFTS[0]!;
let open: Open = { values: openingValues(gift), own: new Set() };
let view = '';

/** The first day of the week where the customer is: a calendar opens on it. */
const WEEK = (() => {
  try {
    const locale = new Intl.Locale(navigator.language).maximize() as Intl.Locale & { getWeekInfo?(): { firstDay: number }; weekInfo?: { firstDay: number } };
    return (locale.getWeekInfo?.() ?? locale.weekInfo)?.firstDay === 7 ? 'sunday' : 'monday';
  } catch {
    return 'monday';
  }
})();
for (const g of GIFTS) if (g.defaults.weekStart) g.defaults.weekStart = WEEK;

/** What the worker builds: one bag of values, or one for each name of a list. */
function bagsOf(g: Gift, values: Values): Values[] {
  const v: Values = { ...values };
  for (const w of g.words) if (isPrinted(w)) v[w.key] = plainText(String(v[w.key] ?? ''));
  const many = manyWord(g);
  const names = many && v.many ? lines(plainText(String(v.names))) : [];
  const bags = names.length ? names.map((n) => ({ ...v, [many!.key]: n })) : [many && v.many ? { ...v, [many.key]: '' } : v];
  // Each with the symbols of its own words: one put in beside a name builds that name again, not all.
  const symbols = readSymbols(v);
  return symbols.size ? bags.map((bag) => ({ ...bag, [TEXT_SYMBOLS]: writeSymbols(symbols, symbolTexts(g, many ? { ...bag, names: '' } : bag)) })) : bags;
}
/** The outlines of the symbols from the library, the design's and those among its words. The house
 *  symbols are drawn where the gift is. */
async function symbolsFor(v: Values): Promise<Record<string, Ring[]>> {
  const ids = new Set([String(v.symbol ?? ''), ...[...readSymbols(v).values()].map((s) => s.id)]);
  return Object.fromEntries(await Promise.all([...ids].filter((id) => symbolById(id)).map(async (id) => [id, (await symbolShapes(id)).flat()] as const)));
}
const colourOf = (v: Values) => (slot: string) => String(v[slot] ?? '#cccccc');

// ---------------------------------------------------------------------------
// 2. REBUILD: one build at a time in the worker; Download waits on it.
// ---------------------------------------------------------------------------
const worker = workerClient<Request, Answer>(() => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }));
const build = builds((r) => worker.call(r));

interface Shown {
  gift: Gift;
  values: Values;
  bags: Values[];
  /** Null when the words stopped the build before it began. */
  built: Built | null;
  laid: Laid | null;
  /** The build plate it is laid on, mm. */
  plate: [number, number];
  faces: FacesUsed;
  diagnostics: Diagnostic[];
}

let shown: Shown | null = null;
let refitNext = false;

const loop = buildLoop<Shown>({
  run: async () => {
    const g = gift;
    const values = { ...open.values };
    const picked = plateSize(loadPlateChoice());
    const stops = wordsStop(g, values);
    if (stops.length) return { gift: g, values, bags: [], built: null, laid: null, plate: picked, faces: { fonts: {} }, diagnostics: stops.map((message) => ({ level: 'error', message })) };
    const bags = bagsOf(g, values);
    const faces = facesFor(g, bags);
    const built = await build({ gift: g.id, fonts: faces.fonts, symbols: await symbolsFor(values) }, bags);
    const { laid, plate } = layOnPlates(built.sets, picked, colourOf(values));
    const diagnostics = problemsOf(g, bags, built, laid, faces, g.slots.map((s) => String(values[s.key])));
    return { gift: g, values, bags, built, laid, plate, faces, diagnostics };
  },
  debounceMs: 60,
  diagnose: (r) => r.diagnostics,
  onStart: () => status.set('Building…'),
  onResult: (r) => {
    // The stage keeps the last gift that worked while the words do not.
    if (r.built?.sets.some((s) => s.pieces.length)) {
      const fresh = shown?.gift !== r.gift;
      shown = r;
      showModel(refitNext || fresh);
      refitNext = false;
      settings.tidy(new Set(r.built.sets.flatMap((s) => s.pieces.flatMap((p) => p.bodies.map((b) => b.slot)))));
    }
    status.setDiagnostics(r.diagnostics, r.built && r.laid ? describe(r.gift, r.bags, r.built, r.laid, r.faces, colourOf(r.values)) : '');
    // One problem is the status line's to say; more than one are listed.
    const errors = r.diagnostics.filter((d) => d.level === 'error');
    problems.set(errors);
    problemPanel.setOpen(errors.length > 1);
    status.root.hidden = errors.length > 1;
  },
  onError: (err) => {
    refitNext = false;
    problemPanel.setOpen(false);
    status.root.hidden = false;
    status.set(`Could not build this gift: ${err.message}`, 'error');
  },
});

/** The bar over the stage, built again when the views it offers change: a key ring taken off, a list. */
let bar: ReturnType<typeof previewBar> | null = null;
let offered = '';
function viewBar(options: View[]) {
  const key = `${gift.id} ${options.map((o) => o.label).join()}`;
  // One view is no choice.
  viewSlot.hidden = options.length < 2;
  if (key === offered) return;
  offered = key;
  bar = previewBar({
    label: 'View',
    modes: {
      label: 'View',
      options: options.map((x) => ({ value: x.id, label: x.label })),
      value: view,
      onChange: (id) => {
        view = id;
        showModel();
      },
    },
  });
  viewSlot.replaceChildren(bar.root);
}

/** How many plates are on the stage: 0 while there is none under the gift. */
let platesNow = -1;
function showModel(refit = false) {
  if (!shown?.built || !shown.laid) return;
  const options = viewsOf(shown.gift, shown.built, shown.laid);
  if (!options.some((o) => o.id === view)) view = options[0]!.id;
  viewBar(options);
  // Several plates are seen from further off than one, and the camera only comes back with the one.
  const plates = view === ON_PLATE ? shown.laid.plates : 1;
  if (platesNow > 0 && plates !== platesNow) refit = true;
  platesNow = plates;
  const spots = plateSpots(plates, shown.plate);
  viewer.setPlateSpots(spots);
  // Hanging from its key ring a gift lies on nothing; a view of its own shows it lying down.
  viewer.setPlateVisible(view !== WITH_RING || !!shown.gift.views?.some((x) => x.id === view));
  const parts = sceneOf(shown.built, shown.laid, colourOf(open.values), view, spots);
  viewer.setParts(parts, refit, view === ON_PLATE ? [0, 0, 0] : anchorOf(shown, parts));
  if (refit) lookAt(shown.gift);
}

/** What stays put when a gift folds, opens or comes apart: the bodies no view moves. */
function anchorOf(r: Shown, parts: ViewerPart[]): [number, number, number] {
  const still = r.built!.sets.flatMap((s) => s.pieces.flatMap((p) => p.bodies.map((b) => !p.show && !b.show)));
  const lim = [Infinity, Infinity, Infinity, -Infinity, -Infinity];
  parts.slice(0, still.length).forEach((p, i) => {
    for (let k = 0; k < p.positions.length; k += 3) {
      const [x, y, z] = [p.positions[k]!, p.positions[k + 1]!, p.positions[k + 2]!];
      if (z < lim[2]!) lim[2] = z;
      if (!still[i]) continue;
      lim[0] = Math.min(lim[0]!, x);
      lim[1] = Math.min(lim[1]!, y);
      lim[3] = Math.max(lim[3]!, x);
      lim[4] = Math.max(lim[4]!, y);
    }
  });
  return still.some(Boolean) ? [(lim[0]! + lim[3]!) / 2, (lim[1]! + lim[4]!) / 2, lim[2]!] : [0, 0, lim[2]!];
}

/** A gift just opened is seen from where its card's picture was taken. */
function lookAt(g: Gift) {
  const [x, y, z] = g.look ?? [-0.25, -1.1, 1.75];
  const { camera, controls } = viewer;
  const away = camera.position.distanceTo(controls.target) / Math.hypot(x, y, z);
  camera.position.set(controls.target.x + x * away, controls.target.y + y * away, controls.target.z + z * away);
  controls.update();
}

/** Something changed: its colours at once, its shape as soon as it is built. */
function changed() {
  settings.tidy();
  fields.tidy();
  if (shown?.gift === gift) showModel();
  loop.request();
}

// ---------------------------------------------------------------------------
// 3. ONE STATE PATH: open, Load, Undo and Reset all end here.
// ---------------------------------------------------------------------------
let settings!: Settings;
let fields!: Fields;

/** Puts a gift in the editor, with controls and fields of its own. */
function showGift(g: Gift, state: Open) {
  const same = gift === g && !!settings;
  gift = g;
  open = state;
  visit.set(g.id, state);
  if (!same) view = '';
  header.replaceChildren(generatorHeader({ title: g.name, description: g.line, hideCredit: true, compact: true }));
  document.title = `${g.name} · Love Gift Studio · Vostok Labs`;

  const was = settings?.root.getValue();
  const rail = settingsFor(g, open, () => {
    changed();
    history.note();
  });
  (settings?.root ?? railSlot).replaceWith(rail.root);
  settings = rail;
  if (same && was) settings.root.open(was);
  fields = fieldsFor(g, open, {
    change: () => {
      keepSymbols(g, open.values);
      changed();
    },
    commit: () => history.commit(),
  });
  words.replaceChildren(fields.root);
  settings.sync();
  settings.tidy();
  fields.sync();
}

/** A step back or forward, a file loaded, a reset: new values in the same gift. */
function setValues(state: Open) {
  showGift(gift, state);
  loop.request();
}

// ---------------------------------------------------------------------------
// 4. THE FRAME
// ---------------------------------------------------------------------------
const back = button({ label: 'All gifts', icon: ICONS.arrowLeft, emphasis: 'secondary', onClick: () => { location.hash = '#/'; } });
const header = el('div', { className: 'lg-title' });
const words = el('div');
const viewSlot = el('div');

const historyRow = historyControls({ onUndo: () => history.undo(), onRedo: () => history.redo() });
const history = undoHistory({
  snapshot: () => stepOf(open),
  apply: (step) => setValues(takeStep(step)),
  onState: (s) => historyRow.setState(s),
  keys: { enabled: () => editorRoot.isConnected },
});

const reset = button({
  label: 'Reset settings',
  icon: ICONS.rotateLeft,
  emphasis: 'secondary',
  onClick: () => {
    // The left side goes back to how the gift opens; the words are the customer's and stay.
    const values = openingValues(gift);
    for (const key of [...gift.words.map((w) => w.key), 'many', 'names', TEXT_SYMBOLS]) if (key in open.values) values[key] = open.values[key]!;
    setValues({ ...open, values });
    history.commit();
  },
});

const APPLICATION = 'Vostok Labs Love Gift Studio';
const MARK_SEED = ['vostok-labs/love-gifts/2026', markSeed()].filter(Boolean).join('|');
const footer = sidebarFooter({
  formats: [{ id: '3mf', label: '3MF' }],
  onExport: async () => {
    // The build that matches the screen; refused, in the problem's own words, while there is one.
    const r = await loop.settled();
    if (!r.built || !r.laid) throw new Error('Nothing to download yet.');
    const waits = r.built.sets.find((s) => s.waits)?.waits;
    if (waits) throw new Error(waits);
    const parts = fileParts(r.built, r.laid, colourOf(r.values));
    const marked = (await worker.call({
      kind: 'mark',
      seed: MARK_SEED,
      meshes: parts.map((p) => ({ vertProperties: Float32Array.from(p.positions), triVerts: Uint32Array.from(p.indices) })),
    })) as Marked;
    downloadThreeMF(
      parts.map((p, i) => ({ ...p, positions: marked.meshes[i]!.vertProperties, indices: marked.meshes[i]!.triVerts })),
      // Several plates are spaced for the printer the file names, not for the plate picked.
      { title: r.gift.name, generator: 'love-gifts', application: APPLICATION, buildId: import.meta.env.VITE_BUILD_ID, ...(r.laid.plates > 1 ? {} : { plateSize: r.plate }) },
      `${fileBase(r.gift, r.values)}.3mf`,
    );
    licenseAfterExport();
  },
  onSave: () => downloadFile(JSON.stringify(markProject(PROJECT, { gift: gift.id, values: open.values }), null, 2), `${fileBase(gift, open.values)}.json`, 'application/json'),
  onLoad: (file?: File) => file && readProjectFile(file, takeProject, PROJECT),
  onHelp: () => {
    dialog({
      title: 'Help',
      content: el(
        'div',
        { className: 'lg-help' },
        [
          ...(gift.slots.some((s) => s.key === 'button' || s.label === 'Button') ? ['You also need an MX switch, a small keyboard part. Search a shop for "MX switch": any with a cross-shaped (+) stem fits.'] : []),
          'Pick a gift, type your words, press Download 3MF.',
          'Open the file in Bambu Studio and print it.',
          'Change the look in the settings. Undo takes back a step.',
          ...(gift.contrast || gift.slots.length < 2 ? [] : ['No AMS? Pick One color.']),
          '0.4 mm nozzle, 0.2 mm layers, PLA, no supports.',
          'Small parts: not for children under 3.',
        ].map((text) => el('p', { text })),
      ),
      actions: [{ label: 'Got it', primary: true }],
    });
  },
  themeStorageKey: THEME,
});

function takeProject(data: unknown) {
  const { gift: id, values: raw } = (data ?? {}) as { gift?: string; values?: unknown };
  const g = giftById(String(id));
  if (!g) return void toast('This project is for a gift this app does not have.', { kind: 'warn' });
  const loaded = loadGift(g, coerceValues(g, raw));
  if (location.hash !== `#/${g.id}`) window.history.replaceState(null, '', `#/${g.id}`);
  show(editorRoot);
  clearStage(g);
  showGift(g, loaded);
  history.reset();
  refitNext = true;
  loop.request();
  toast('Project loaded', { kind: 'ok' });
}

const status = stageStatus('Building…');
const problems = diagnosticsList();
const problemPanel = stagePanel({ title: 'What to fix', body: [problems.root] });
const stageCanvas = el('div', { className: 'lg-stage-canvas' });

// The first gift opened puts its settings here, and the next one takes their place.
const railSlot = el('div');
const shell = appShell({
  topbar: topbarLinks({ themeToggle: false }),
  phone: true,
  // On a phone the left panel is behind Settings: the way back, the name and what to buy stay out.
  phoneKeep: [back, header],
  left: {
    compact: true,
    header: [back, header],
    scroll: [railSlot],
    footer: [buttonRow(historyRow, reset)],
    credit: panelCredit({ title: 'Love Gift Studio', updates: { entries: CHANGELOG, title: 'Updates' } }),
  },
  stage: [stageCanvas, stageTools([stageRow([viewSlot])]), status.root, el('p', { className: 'vl-stage__hint', text: 'Hold left click to rotate, right click to pan, scroll to zoom.' }), problemPanel.root],
  right: { scroll: [words], footer: [footer] },
});
const editorRoot = shell.root;
editorRoot.classList.add('lg-editor');
const viewer = createViewer(stageCanvas, { frame: { fill: 0.62 }, look: 'relief', environment: 'room', onDemand: true, keepPrograms: true });
mountPlatePicker(shell.stage, viewer, () => loop.request());

// ---------------------------------------------------------------------------
// 5. TWO SCREENS
// ---------------------------------------------------------------------------
const app = document.getElementById('app')!;
if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual';
let gallery: Gallery | null = null;
let galleryScroll = 0;

function show(node: HTMLElement, scrollY = 0) {
  if (app.firstElementChild === node) return;
  if (gallery && app.firstElementChild === gallery.root) galleryScroll = window.scrollY;
  app.replaceChildren(node);
  window.scrollTo(0, scrollY);
}

/** Another gift: the one before leaves the stage at once, and its build does not land here. */
function clearStage(next: Gift) {
  loop.invalidate();
  if (shown?.gift === next) return;
  shown = null;
  viewer.setParts([]);
}

function route() {
  const g = giftById(location.hash.replace(/^#\/?/, ''));
  if (!g) {
    if (location.hash && location.hash !== '#/') window.history.replaceState(null, '', '#/');
    document.title = 'Love Gift Studio · Vostok Labs';
    gallery ??= giftGallery((x) => { location.hash = `#/${x.id}`; });
    gallery.refresh();
    show(gallery.root, galleryScroll);
    return;
  }
  show(editorRoot);
  clearStage(g);
  showGift(g, openGift(g, visit.get(g.id)));
  history.reset();
  refitNext = true;
  loop.request();
  // Ready to type, except where the keyboard would cover the gift.
  if (window.matchMedia('(pointer: fine)').matches) fields.focus();
}

window.addEventListener('hashchange', () => {
  // A window belongs to the gift it was opened on.
  closeAllDialogs();
  route();
});
route();
if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).lg = { viewer };

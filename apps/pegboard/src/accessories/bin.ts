// The Bin: a box with sections, and the only accessory with an Inside view.
import {
  sliderRow, stepperRow, segmentedControl, sampleGrid, iconButton, button, buttonRow, buttonGrid, section, stageValueBox, syncControls, ICONS, el, type Diagnostic, type ValueRow,
} from '@vostok/ui-kit';
import { buildHeight, loadPlateChoice } from '@vostok/plates';
import { asGrid, canSplit, countOf, decode, fitWeights, leaves, makeGrid, minBox, removeSection, setCount, setSectionSize, sizeRange, solve, splitSection, type Axis, type Layout, type SectionId } from '@vostok/layout';
import { insideEditor } from '@vostok/layout/ui';
import { heightFloorOf } from '@vostok/pegboard/solids';
import { DEFAULT_LAYOUT, DEFAULT_SETTINGS, READY_BINS, WALL_RANGE, WALL_SINGLE_LINE, coerceSettings, dividerOf, toFile, type BinSettings, type Lean, type Measure, type Walls } from '../state';
import { INSIDE_RADIUS, MIN_SECTION, boxFrameOf, hangOptionsOf, insideOf, outsideOf, rulesOf, wallAllowance, wallsOf, type BinSpec } from '../geometry/build';
import { frontPicture, layoutPicture, leanPicture } from '../pictures';
import { MARK_SEED, REACH_BEHIND, defineAccessory, hangingSpec, mm, rgb, saysLimit, sizeWords, type Controls, type Host, type InsideView, type Room, type Shared } from './common';

/** The bin's outside, mm, from the numbers on the sliders: everything is built and limited by it. */
const boxOf = (s: BinSettings) => outsideOf(s, s.measure, dividerOf(s));

const specOf = (s: BinSettings, shared: Shared, board = true): BinSpec => ({
  ...boxOf(s), lean: Number(s.lean), front: s.front, radius: s.radius, chamfer: s.chamfer,
  walls: dividerOf(s), layout: s.layout, ...hangingSpec(s), fit: shared.fit, boardThickness: shared.boardThickness, color: rgb(shared.bodyColor), seed: MARK_SEED, board,
});

/** What the Hooks steppers offer for these settings: a turned box's back is taller, and hooks stand
 *  a little higher up it than clips. */
const hangRange = (s: BinSettings) => hangOptionsOf({ ...boxOf(s), lean: Number(s.lean), hang: s.hang });

const LEAN_LABEL: Record<Lean, string> = { '0': 'Upright', '15': '15°', '30': '30°', '40': '40°' };

/** One section, two columns, three rows, two by two, a wide one over two, three by three. */
const LAYOUTS: { id: string; label: string; layout: Layout }[] = [
  { id: 'one', label: 'One', layout: makeGrid(1, 1) },
  { id: 'two-columns', label: '2 columns', layout: makeGrid(2, 1) },
  { id: 'three-rows', label: '3 rows', layout: makeGrid(1, 3) },
  { id: 'two-by-two', label: '2 × 2', layout: makeGrid(2, 2) },
  { id: 'wide-two', label: 'Wide + 2', layout: decode({ v: 1, next: 4, root: ['y', [1, 1], [1, ['x', [1, 2], [1, 3]]]] }) },
  { id: 'three-by-three', label: '3 × 3', layout: makeGrid(3, 3) },
];
/** Two layouts are the same when they solve to the same rectangles. */
const shapeOf = (l: Layout) => JSON.stringify(solve(l, { x: 0, y: 0, w: 1000, d: 1000 }, { divider: 0, minSection: 0 }).map((p) => p.rect));

// The Bin's own screen state and rows: made once by `controls` and `inside`, which the app calls once.
/** The section picked in the Inside view: the Sections controls act on it. Never saved. */
let picked: SectionId | null = null;
/** The Inside view's hint shows until the first edit there. Set by `inside`. */
let hintSeen = false;
let host: Host<BinSettings>;
let editor: ReturnType<typeof insideEditor>;
/** Repaint the Sections controls after a pick: set once the row below exists. */
let repaintSections = () => {};

const settings = () => host.state();
/** The inside the sections share, and the walls between them, as the box now is. */
const insideNow = () => {
  const box = boxOf(settings());
  return insideOf(box.width, box.depth, dividerOf(settings()));
};
const rulesNow = () => rulesOf(dividerOf(settings()));
/** A layout whose every section can still be its minimum in this box. */
const fitsBox = (l: Layout) => {
  const m = minBox(l, rulesNow());
  const inside = insideNow();
  return m.w <= inside.w + 1e-6 && m.d <= inside.d + 1e-6;
};
/** The nearest even grid to a custom layout: as many columns as it has across, as many rows as
 *  its most crowded column, held to what fits. */
function nearestGrid(l: Layout): Layout {
  const parts = solve(l, { x: 0, y: 0, w: 1000, d: 1000 }, { divider: 0, minSection: 0 }).map((p) => p.rect);
  const cols = new Set(parts.map((r) => r.x)).size;
  const rows = Math.max(...[...new Set(parts.map((r) => r.x))].map((x) => parts.filter((r) => r.x === x).length));
  for (let c = Math.min(8, cols), r = Math.min(8, rows); c >= 1 && r >= 1; c > r ? c-- : r--) if (fitsBox(makeGrid(c, r))) return makeGrid(c, r);
  return makeGrid(1, 1);
}

/** A new layout from the rail or the Inside view. `step`: a press or a drag let go, one undo step now
 *  rather than once changes stop. */
function setLayout(l: Layout, step = false) {
  settings().layout = l;
  host.resync();
  host.changed();
  if (step) host.commit();
}

/** Pick a section, or none, on the rail and in the Inside view together. */
function pick(id: SectionId | null) {
  picked = id;
  editor.pick(id);
  repaintSections();
}

/** The pick to start from: the first section while Inside is showing, so its controls are on the
 *  rail, and none in the other views, where Columns and Rows are the whole box's. */
function pickDefault() {
  pick(host.view() === 'inside' ? (leaves(settings().layout)[0]?.id ?? null) : null);
}

function layoutRow(): ValueRow<Layout> {
  let current: Layout = settings().layout;
  const pictures = sampleGrid({
    heading: 'Layout',
    items: LAYOUTS.map((p) => ({ id: p.id, label: p.label, src: layoutPicture(p.layout) })),
    onPick: (item) => {
      pick(null);
      setLayout(LAYOUTS.find((p) => p.id === item.id)!.layout, true);
      pickDefault();
    },
  });

  // A picked section: its size, typed or dragged, to the tenth of a millimetre.
  const sectionSize = (axis: Axis, label: string) =>
    sliderRow({
      label, min: MIN_SECTION, max: 240, step: 0.1, value: MIN_SECTION, unit: 'mm', onLimit: saysLimit(label),
      onInput: (v) => {
        if (picked !== null) setLayout(setSectionSize(current, picked, axis, v, insideNow(), rulesNow()));
      },
    });
  const width = sectionSize('x', 'Width');
  const depth = sectionSize('y', 'Depth');
  const splitAcross = iconButton({ icon: ICONS.columns, label: 'Split into two, side by side', onClick: () => picked !== null && setLayout(splitSection(current, picked, 'x'), true) });
  const splitDown = iconButton({ icon: ICONS.rows, label: 'Split into two, one behind the other', onClick: () => picked !== null && setLayout(splitSection(current, picked, 'y'), true) });
  const remove = iconButton({
    icon: ICONS.trash, label: 'Remove this section',
    onClick: () => {
      if (picked === null) return;
      const next = removeSection(current, picked);
      pick(null);
      setLayout(next, true);
      pickDefault();
    },
  });
  const tools = buttonRow(splitAcross, splitDown, remove);

  /** Columns and Rows act on the picked section, or on the whole box while it is an even grid. */
  const count = (axis: Axis, v: number) => {
    if (picked !== null) return setLayout(setCount(current, picked, axis, v), true);
    const g = asGrid(current) ?? { cols: 1, rows: 1 };
    setLayout(makeGrid(axis === 'x' ? v : g.cols, axis === 'y' ? v : g.rows), true);
  };
  const cols = stepperRow({ label: 'Columns', min: 1, max: 8, step: 1, value: 1, onInput: (v) => count('x', v) });
  const rows = stepperRow({ label: 'Rows', min: 1, max: 8, step: 1, value: 1, onInput: (v) => count('y', v) });
  /** The most there can be that way while every section keeps its minimum. */
  const most = (now: number, at: (n: number) => Layout) => {
    let n = now;
    while (n < 8 && fitsBox(at(n + 1))) n++;
    return n;
  };

  const scope = section({ title: 'Section', body: [width, depth, cols, rows, tools] });
  const scopeTitle = scope.querySelector('.vl-label') as HTMLElement;
  const line = el('p', { className: 'vl-hint' });
  const makeGridButton = button({ label: 'Make it a grid', icon: ICONS.grid, emphasis: 'secondary', onClick: () => setLayout(nearestGrid(current), true) });
  const edit = button({ label: 'Edit layout', icon: ICONS.layout, emphasis: 'secondary', onClick: () => host.showView('inside') });
  const resetLayout = button({
    label: 'Reset layout', icon: ICONS.rotateLeft, emphasis: 'secondary',
    onClick: () => {
      pick(null);
      setLayout(DEFAULT_LAYOUT, true);
      pickDefault();
    },
  });

  // One control in `controls`, its pieces laid out by the rail like any other row. The buttons one
  // under the other, full width: side by side their words wrap and are cut off.
  const row = el('div', { className: 'pe-sections' }, [pictures, scope, line, buttonGrid({ buttons: [makeGridButton, edit, resetLayout], columns: 1 })]) as unknown as ValueRow<Layout>;
  /** The section whose controls were last brought into sight. */
  let shownPick: SectionId | null = null;
  const paint = () => {
    const inside = insideNow();
    const rules = rulesNow();
    const solved = solve(current, inside, rules);
    if (picked !== null && !solved.some((p) => p.id === picked)) picked = null;
    const sel = picked === null ? null : solved.find((p) => p.id === picked)!;
    const grid = asGrid(current);

    scopeTitle.hidden = !sel;
    width.hidden = depth.hidden = tools.hidden = !sel;
    if (sel && picked !== null) {
      const number = leaves(current).findIndex((s) => s.id === picked) + 1;
      scopeTitle.textContent = `Section ${number}: ${sel.rect.w.toFixed(1)} × ${sel.rect.d.toFixed(1)} mm`;
      for (const [field, axis] of [[width, 'x'], [depth, 'y']] as const) {
        const range = sizeRange(current, picked, axis, inside, rules);
        field.hidden = !range;
        if (!range) continue;
        field.setBounds(range.lo, range.hi);
        field.setValue(range.size);
      }
      splitAcross.hidden = !canSplit(current, picked, 'x', inside, rules);
      splitDown.hidden = !canSplit(current, picked, 'y', inside, rules);
      remove.hidden = solved.length < 2;
      const id = picked;
      const nx = countOf(current, id, 'x');
      const ny = countOf(current, id, 'y');
      cols.setBounds(1, most(nx, (n) => setCount(current, id, 'x', n)));
      rows.setBounds(1, most(ny, (n) => setCount(current, id, 'y', n)));
      cols.setValue(nx);
      rows.setValue(ny);
      cols.hidden = rows.hidden = false;
    } else {
      cols.hidden = rows.hidden = !grid;
      if (grid) {
        cols.setBounds(1, most(grid.cols, (n) => makeGrid(n, grid.rows)));
        rows.setBounds(1, most(grid.rows, (n) => makeGrid(grid.cols, n)));
        cols.setValue(grid.cols);
        rows.setValue(grid.rows);
      }
    }

    line.hidden = !!sel;
    const first = solved[0]!.rect;
    if (grid) line.textContent = grid.cols * grid.rows === 1 ? `Inside ${first.w.toFixed(1)} × ${first.d.toFixed(1)} mm` : `Each section ${first.w.toFixed(1)} × ${first.d.toFixed(1)} mm`;
    else line.textContent = `Custom layout, ${solved.length} sections`;
    makeGridButton.hidden = !!grid || !!sel;
    edit.hidden = host.view() === 'inside';
    resetLayout.hidden = shapeOf(current) === shapeOf(DEFAULT_LAYOUT);
    const shape = shapeOf(current);
    pictures.setSelected(LAYOUTS.find((p) => shapeOf(p.layout) === shape)?.id ?? '');
    // One order in every view, the pictures first. A section newly picked in the Inside view
    // brings its own controls into sight, below them.
    if (picked !== null && picked !== shownPick && host.view() === 'inside') scope.scrollIntoView({ block: 'nearest' });
    shownPick = picked;
  };
  repaintSections = paint;
  row.setValue = (l: Layout) => {
    current = l;
    paint();
  };
  // The layout fitted to the box as it now is: the clamp for a loaded project, a box shrunk under
  // its sections, or thicker walls.
  row.getValue = () => {
    current = fitWeights(current, insideNow(), rulesNow());
    paint();
    return current;
  };
  row.setDisabled = () => {};
  return row;
}

function makeControls(h: Host<BinSettings>): Controls {
  host = h;
  let controls: Controls;
  /** A width or depth moved by hand: the limits that follow it, without touching the slider in use. */
  const followSize = () => {
    bin.bounds!(controls, settings(), roomNow);
    syncControls(settings(), { height: controls.height, radius: controls.radius, layout: controls.layout });
    h.syncHang();
    inside?.paint();
  };
  const s = settings();
  controls = {
    // Shape
    lean: segmentedControl<Lean>({
      label: 'Lean', variant: 'tiles', columns: 2,
      options: (['0', '15', '30', '40'] as Lean[]).map((v) => ({ value: v, label: LEAN_LABEL[v], image: leanPicture(Number(v)) })),
      value: s.lean,
      // A turned box's back is taller, so it can carry more rows.
      onChange: (v) => { settings().lean = v; h.syncHang(); h.changed(); },
    }),
    front: segmentedControl<'full' | 'low'>({
      label: 'Front', variant: 'tiles', columns: 2,
      options: [{ value: 'full', label: 'Full', image: frontPicture(false) }, { value: 'low', label: 'Low', image: frontPicture(true) }],
      value: s.front,
      onChange: (v) => { settings().front = v; h.changed(); },
    }),
    radius: sliderRow({
      label: 'Corner radius', min: 0, max: 30, step: 0.5, value: s.radius, unit: 'mm', onLimit: saysLimit('Corner radius'),
      onInput: (v) => { settings().radius = v; h.changed(); },
    }),
    chamfer: sliderRow({
      label: 'Chamfer', min: 0, max: 3, step: 0.1, value: s.chamfer, unit: 'mm', onLimit: saysLimit('Chamfer'),
      help: 'The bottom edge, bevelled. It also hides the first layer squashing out.',
      onInput: (v) => { settings().chamfer = v; h.changed(); },
    }),
    // Size
    measure: segmentedControl<Measure>({
      label: 'Measured',
      help: 'Whether Width, Depth and Height are the outside of the bin or the room inside it.',
      options: [{ value: 'outside', label: 'Outside' }, { value: 'inside', label: 'Inside' }],
      value: s.measure,
      onChange: (v) => { settings().measure = v; h.resync(); h.changed(); },
    }),
    width: sliderRow({
      label: 'Width', min: 30, max: 350, step: 1, value: s.width, unit: 'mm', onLimit: saysLimit('Width'),
      onInput: (v) => { settings().width = v; followSize(); h.changed(); },
    }),
    depth: sliderRow({
      label: 'Depth', min: 20, max: 350, step: 1, value: s.depth, unit: 'mm', onLimit: saysLimit('Depth'),
      onInput: (v) => { settings().depth = v; followSize(); h.changed(); },
    }),
    height: sliderRow({
      label: 'Height', min: 15, max: 350, step: 1, value: s.height, unit: 'mm', onLimit: saysLimit('Height'),
      // The hook counts the back can carry follow the height.
      onInput: (v) => { settings().height = v; h.syncHang(); h.changed(); },
    }),
    walls: segmentedControl<Walls>({
      // Two to a row: four across a side panel cut their words short.
      label: 'Walls', columns: 2,
      options: [{ value: 'thin', label: 'Thin' }, { value: 'standard', label: 'Standard' }, { value: 'strong', label: 'Strong' }, { value: 'custom', label: 'Custom' }],
      value: s.walls,
      onChange: (v) => {
        // Custom starts from the walls as they are, so pressing it changes nothing yet.
        if (v === 'custom') settings().wallCustom = dividerOf(settings());
        settings().walls = v;
        h.resync();
        h.changed();
      },
    }),
    wallCustom: sliderRow({
      label: 'Wall thickness', min: WALL_RANGE.min, max: WALL_RANGE.max, step: 0.01, value: s.wallCustom,
      format: (v) => `${v.toFixed(2)} mm`, onLimit: saysLimit('Wall thickness', (v) => `${v.toFixed(2)} mm`),
      help: 'The walls between sections. The outer walls are one nozzle line thicker.',
      onInput: (v) => { settings().wallCustom = v; h.resync(); h.changed(); },
    }),
    // Sections
    layout: layoutRow(),
  };
  return controls;
}

/** The printer the limits were last set for: `bounds` keeps it for a size moved by hand. */
let roomNow: Room = { w: 244, d: 244, h: 256, name: 'A1' };
let inside: InsideView | null = null;

/** A section's own size pressed in the Inside view. */
function typeSectionSize(id: SectionId, axis: Axis, at: readonly [number, number]) {
  const range = sizeRange(settings().layout, id, axis, insideNow(), rulesNow());
  if (!range) return;
  stageValueBox({
    host: editor.root, at, label: axis === 'x' ? 'Section width' : 'Section depth', value: +range.size.toFixed(1), unit: 'mm',
    onCommit: (v) => setLayout(setSectionSize(settings().layout, id, axis, Math.min(range.hi, Math.max(range.lo, v)), insideNow(), rulesNow()), true),
  });
}

function makeInside(h: Host<BinSettings>): InsideView {
  hintSeen = localHintSeen();
  editor = insideEditor({
    backLabel: 'Against the board',
    // Clear of the view bar at the top (two rows of it on a phone) and of the status line and zoom
    // tools along the bottom.
    // The left is the widest: the depth's name and size stand beside its line.
    frame: { top: matchMedia('(max-width: 760px)').matches ? 124 : 84, right: 72, bottom: 120, left: 112 },
    onEdit: (l) => {
      if (!hintSeen) {
        hintSeen = true;
        rememberHint();
        h.hintChanged();
      }
      setLayout(l, true);
    },
    onPick: (id) => {
      picked = id;
      repaintSections();
      // The picked section's own controls are in Sections: that category comes forward.
      if (id !== null) h.openStop('sections');
    },
    // A size pressed: the box's two sizes are the Size category's, a section's its own.
    onSizePress: (what, at) => (what.kind === 'section' ? typeSectionSize(what.id, what.axis, at) : h.typeSize(what.kind === 'width' ? 'x' : 'y', editor.root, at)),
  });
  editor.root.hidden = true;
  inside = {
    root: editor.root,
    picked: () => picked,
    clearPick: () => { if (picked !== null) pick(null); },
    pickDefault,
    repaint: () => repaintSections(),
    hintSeen: () => hintSeen,
    /** The sections, the box and the walls as they are now, drawn in the Inside view. Its two box
     *  sizes say the same as the Size category: when the sizes measure the inside, they measure the
     *  inside. */
    paint: () => {
      if (h.view() !== 'inside') return;
      const s = settings();
      const w = wallsOf(dividerOf(s));
      const box = boxOf(s);
      const inner = s.measure === 'inside';
      const say = (name: string) => (inner ? `Inside ${name.toLowerCase()}` : name);
      editor.set({
        layout: s.layout,
        box: { width: box.width, depth: box.depth, inside: insideNow(), side: w.outer, back: w.back, radius: s.radius, pocketRadius: INSIDE_RADIUS },
        rules: rulesNow(),
        sizes: h.sizesOn(),
        boxLines: {
          x: inner ? [-box.width / 2 + w.outer, box.width / 2 - w.outer] : [-box.width / 2, box.width / 2],
          y: inner ? [w.back, box.depth - w.outer] : [0, box.depth],
          width: `${say('Width')} ${sizeWords(s.width)}`,
          depth: `${say('Depth')} ${sizeWords(s.depth)}`,
        },
      });
      editor.pick(picked);
    },
  };
  return inside;
}

const HINT_KEY = 'pegboard-inside-hint';
function localHintSeen(): boolean {
  try {
    return localStorage.getItem(HINT_KEY) === 'seen';
  } catch {
    return false;
  }
}
function rememberHint() {
  try {
    localStorage.setItem(HINT_KEY, 'seen');
  } catch {
    /* Not remembered; the page works the same. */
  }
}

export const bin = defineAccessory<BinSettings>({
  id: 'bin', name: 'Bin', word: 'bin', group: 'Basics', file: 'pegboard-bin.3mf',
  defaults: DEFAULT_SETTINGS,
  coerce: coerceSettings,
  toFile,
  spec: specOf,
  controls: makeControls,
  inside: makeInside,
  rail: { shape: ['lean', 'front', 'radius', 'chamfer', 'walls', 'wallCustom'], size: ['measure', 'width', 'depth', 'height'], sections: ['layout'] },
  ready: READY_BINS,
  readyHeading: 'Ready-made bins',
  hangOptions: hangRange,
  // The box's own limits follow the layout, the walls, how it hangs and the printer picked: never too
  // small for its sections, never too short for two clips, never bigger than the printer can make,
  // and the corner never rounder than the box. Set before any sync, so the sync clamps to them.
  bounds(controls, s, room) {
    roomNow = room;
    const divider = dividerOf(s);
    const w = wallsOf(divider);
    const m = minBox(s.layout, rulesOf(divider));
    const box = boxOf(s);
    // The limits are the outside's. When the sizes measure the inside, the sliders' own numbers are
    // that much less.
    const a = wallAllowance(s.measure, divider);
    const limits = (min: number, max: number, off: number): [number, number] => {
      const lo = Math.ceil(min - off);
      return [lo, Math.max(lo, Math.floor(max - off))];
    };
    const slide = (key: string) => controls[key] as unknown as { setBounds(lo: number, hi: number): void };
    slide('width').setBounds(...limits(Math.max(30, Math.ceil(m.w + 2 * w.outer)), room.w, a.w));
    slide('depth').setBounds(...limits(Math.max(20, Math.ceil(m.d + w.outer + w.back)), room.d - REACH_BEHIND, a.d));
    slide('height').setBounds(...limits(Math.max(15, heightFloorOf(box.width, s.hang)), buildHeight(loadPlateChoice()), a.h));
    slide('radius').setBounds(0, Math.max(0, Math.floor(Math.min(30, box.width / 2, box.depth / 2))));
  },
  // The thickness is a choice only under Custom: hidden otherwise, never greyed.
  refine(controls, s) {
    controls.wallCustom!.hidden = s.walls !== 'custom';
  },
  diagnose(s, _shared, result, room) {
    const out: Diagnostic[] = [];
    // At the printer's limit: a size typed bigger was held there, and the line says so.
    const box = boxOf(s);
    const held = [
      box.width >= room.w - 0.5 ? 'Width' : '',
      box.depth >= room.d - REACH_BEHIND - 0.5 ? 'Depth' : '',
      box.height >= room.h - 0.5 ? 'Height' : '',
    ].filter(Boolean);
    if (held.length) {
      const names = held.length === 1 ? held[0] : `${held.slice(0, -1).join(', ')} and ${held[held.length - 1]}`;
      out.push({ level: 'info', code: 'at-limit', message: `${names} ${held.length === 1 ? 'is' : 'are'} as big as the ${room.name} printer makes.` });
    }
    if (boxOf(s).height > 40 && result.report.sections.some((q) => Math.min(q.w, q.d) < 15)) {
      out.push({ level: 'warning', code: 'fingertip', message: 'A fingertip will not reach the bottom of a section under 15 mm across.', fix: 'Use fewer sections, or a lower bin.' });
    }
    if (dividerOf(s) < WALL_SINGLE_LINE) {
      out.push({ level: 'warning', code: 'thin-walls', message: `Walls under ${WALL_SINGLE_LINE} mm print as a single line and can snap.`, fix: 'Make them thicker.' });
    }
    return out;
  },
  headline: (b) => `${mm(b.result.report.size[0])} × ${mm(b.result.report.size[1])} × ${mm(b.result.report.size[2])} mm`,
  /** The Size category's own three numbers: along the box itself, so a turned bin's Depth runs along
   *  its floor and its Height up its walls, and round the room inside when that is what they measure. */
  arrows(b) {
    const s = b.s as BinSettings;
    const box = boxOf(s);
    const w = wallsOf(dividerOf(s));
    const inner = s.measure === 'inside';
    const say = (name: string, v: number) => `${inner ? `Inside ${name.toLowerCase()}` : name} ${sizeWords(v)}`;
    return {
      min: inner ? [-box.width / 2 + w.outer, -box.depth + w.outer, w.floor] : [-box.width / 2, -box.depth, 0],
      max: inner ? [box.width / 2 - w.outer, -w.back, box.height] : [box.width / 2, 0, box.height],
      labels: { x: say('Width', s.width), y: say('Depth', s.depth), z: say('Height', s.height) },
      ...(Number(s.lean) > 0 ? { matrix: boxFrameOf(box.depth, Number(s.lean)) } : {}),
    };
  },
  sizes: { x: { key: 'width', name: 'Width' }, y: { key: 'depth', name: 'Depth' }, z: { key: 'height', name: 'Height' } },
});


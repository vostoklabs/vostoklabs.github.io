import {
  button,
  buttonRow,
  el,
  iconButton,
  ICONS,
  section,
  sliderRow,
  type LengthUnits,
} from '@vostok/ui-kit';
import {
  asGrid,
  canSplit,
  equalise,
  fitWeights,
  leaves,
  makeGrid,
  removeSection,
  setSectionSize,
  sizeRange,
  solve,
  splitSection,
  type Axis,
  type Layout,
  type Rules,
  type SectionId,
} from '@vostok/layout';
import { insideEditor, type InsideEditor } from '@vostok/layout/ui';
import type { BoxSettings } from './state';

export const DIVIDER_WALL_MM = 1.4;
export const MIN_SECTION_MM = 6;

export interface BoxInsideDims {
  outerL: number;
  outerW: number;
  innerL: number;
  innerW: number;
  wall: number;
  cornerRadius: number;
}

export interface DividersPanelOptions {
  getSettings(): BoxSettings;
  getDims(): BoxInsideDims;
  getUnits(): LengthUnits;
  getShowSizes(): boolean;
  isSectionsView(): boolean;
  setSectionsView(on: boolean): void;
  onChange(commitStep: boolean): void;
}

export interface DividersPanel {
  /** Mounted over the stage (hidden unless Sections view is active). */
  stageRoot: HTMLElement;
  /** Controls placed in the Dividers tab of the left rail. */
  railNodes: HTMLElement[];
  /** True when the box has any compartments (either simple grid > 1 or custom layout with > 1 leaf). */
  hasDividers(): boolean;
  /** Repaint the 2D sections canvas and sync the left-rail section controls. */
  paint(): void;
  /** Pick the first section when entering Sections view. */
  pickDefault(): void;
  /** Clear selection when leaving Sections view. */
  clearPick(): void;
}

const RULES: Rules = { divider: DIVIDER_WALL_MM, minSection: MIN_SECTION_MM };

function nearestGrid(l: Layout): { cols: number; rows: number } {
  const g = asGrid(l);
  if (g) return { cols: Math.max(1, Math.min(6, g.cols)), rows: Math.max(1, Math.min(6, g.rows)) };
  const parts = solve(l, { x: 0, y: 0, w: 1000, d: 1000 }, { divider: 0, minSection: 0 }).map((p) => p.rect);
  const cols = new Set(parts.map((r) => Math.round(r.x))).size;
  const rows = Math.max(
    1,
    ...[...new Set(parts.map((r) => Math.round(r.x)))].map(
      (x) => parts.filter((r) => Math.round(r.x) === x).length,
    ),
  );
  return {
    cols: Math.max(1, Math.min(6, cols)),
    rows: Math.max(1, Math.min(6, rows)),
  };
}

export function createDividersPanel(opts: DividersPanelOptions): DividersPanel {
  let picked: SectionId | null = null;
  let syncingSliders = false;

  const insideRect = () => {
    const d = opts.getDims();
    return { x: 0, y: 0, w: d.innerL, d: d.innerW };
  };

  const currentLayout = (): Layout => {
    const s = opts.getSettings();
    return s.dividerLayout ?? makeGrid(s.cols, s.rows);
  };

  const updateLayout = (next: Layout, commitStep: boolean) => {
    const s = opts.getSettings();
    s.dividerLayout = fitWeights(next, insideRect(), RULES);
    if (picked !== null && !leaves(s.dividerLayout).some((leaf) => leaf.id === picked)) {
      picked = leaves(s.dividerLayout)[0]?.id ?? null;
    }
    opts.onChange(commitStep);
    paint();
  };

  const editor: InsideEditor = insideEditor({
    onEdit: (next) => updateLayout(next, true),
    onPick: (id) => {
      picked = id;
      paintRail();
    },
    format: (mm) => opts.getUnits().format(mm),
    frame: { top: 108, right: 80, bottom: 84, left: 96 },
    onSizePress: (what) => {
      if (what.kind === 'section') {
        picked = what.id;
        editor.pick(what.id);
        paintRail();
        const target = what.axis === 'x' ? sectionLen : sectionWid;
        const input = target.querySelector('input[type="text"], input[type="number"]') as HTMLInputElement | null;
        input?.focus();
        input?.select();
      }
    },
  });

  const stageRoot = el('div', { className: 'bg-sections-view' }, [editor.root]);
  stageRoot.hidden = true;

  // --- Rail controls ---

  const enterCustomBtn = button({
    label: 'Custom sections',
    icon: ICONS.layout,
    emphasis: 'secondary',
    onClick: () => {
      const s = opts.getSettings();
      if (!s.dividerLayout) {
        s.dividerLayout = makeGrid(s.cols, s.rows);
        opts.onChange(true);
      }
      opts.setSectionsView(true);
      pickDefault();
      paint();
    },
  });
  const enterCustomRow = buttonRow(enterCustomBtn);

  const editSectionsBtn = button({
    label: 'Edit plan',
    icon: ICONS.layout,
    emphasis: 'secondary',
    onClick: () => {
      opts.setSectionsView(true);
      pickDefault();
      paint();
    },
  });

  const backToSimpleBtn = button({
    label: 'Simple grid',
    icon: ICONS.grid,
    emphasis: 'secondary',
    onClick: () => {
      const s = opts.getSettings();
      if (s.dividerLayout) {
        const g = nearestGrid(s.dividerLayout);
        s.cols = g.cols;
        s.rows = g.rows;
        s.dividerLayout = null;
      }
      picked = null;
      if (opts.isSectionsView()) opts.setSectionsView(false);
      opts.onChange(true);
      paint();
    },
  });
  const customActionsRow = buttonRow(editSectionsBtn, backToSimpleBtn);

  const makeAxisSlider = (axis: Axis, label: string) =>
    sliderRow({
      label,
      min: MIN_SECTION_MM,
      max: 240,
      step: 0.5,
      value: 30,
      unit: 'mm',
      format: (v) => opts.getUnits().format(v),
      onInput: (v) => {
        if (syncingSliders || picked === null) return;
        const next = setSectionSize(currentLayout(), picked, axis, v, insideRect(), RULES);
        updateLayout(next, false);
      },
    });

  const sectionLen = makeAxisSlider('x', 'Section length');
  const sectionWid = makeAxisSlider('y', 'Section width');

  const splitXBtn = iconButton({
    icon: ICONS.columns,
    label: 'Split side by side',
    emphasis: 'secondary',
    onClick: () => {
      if (picked === null) return;
      updateLayout(splitSection(currentLayout(), picked, 'x'), true);
    },
  });
  const splitYBtn = iconButton({
    icon: ICONS.rows,
    label: 'Split front to back',
    emphasis: 'secondary',
    onClick: () => {
      if (picked === null) return;
      updateLayout(splitSection(currentLayout(), picked, 'y'), true);
    },
  });
  const equalBtn = iconButton({
    icon: ICONS.grid,
    label: 'Make all sections equal',
    emphasis: 'secondary',
    onClick: () => {
      updateLayout(equalise(currentLayout()), true);
    },
  });
  const removeBtn = iconButton({
    icon: ICONS.trash,
    label: 'Remove section',
    emphasis: 'secondary',
    onClick: () => {
      if (picked === null) return;
      const cur = currentLayout();
      if (leaves(cur).length <= 1) return;
      const next = removeSection(cur, picked);
      picked = leaves(next)[0]?.id ?? null;
      editor.pick(picked);
      updateLayout(next, true);
    },
  });

  const toolsRow = buttonRow(splitXBtn, splitYBtn, equalBtn, removeBtn);
  const customHint = el('p', {
    className: 'bg-art-note',
    text: 'Drag any divider on the 2D plan, click + to add a section, or type exact sizes below.',
  });
  const sectionGroup = section({
    title: 'Selected section',
    body: [sectionLen, sectionWid, toolsRow],
  });

  function paintRail() {
    const s = opts.getSettings();
    const isCustom = s.dividerLayout !== null;
    const inView = opts.isSectionsView();

    enterCustomRow.hidden = isCustom;
    customActionsRow.hidden = !isCustom;
    editSectionsBtn.hidden = inView;
    customHint.hidden = !isCustom;

    if (!isCustom) {
      sectionGroup.hidden = true;
      return;
    }

    const layout = s.dividerLayout!;
    const allLeaves = leaves(layout);
    if (picked !== null && !allLeaves.some((l) => l.id === picked)) {
      picked = allLeaves[0]?.id ?? null;
    }
    if (picked === null && allLeaves.length > 0) {
      picked = allLeaves[0]!.id;
    }

    sectionGroup.hidden = picked === null;
    if (picked === null) return;

    const inside = insideRect();
    const solved = solve(layout, inside, RULES);
    const active = solved.find((p) => p.id === picked);
    const rangeX = sizeRange(layout, picked, 'x', inside, RULES);
    const rangeY = sizeRange(layout, picked, 'y', inside, RULES);

    syncingSliders = true;
    try {
      if (active) {
        sectionLen.hidden = !rangeX || rangeX.hi - rangeX.lo < 0.2;
        if (!sectionLen.hidden && rangeX) {
          sectionLen.setBounds(rangeX.lo, rangeX.hi);
          sectionLen.setValue(active.rect.w);
        }
        sectionWid.hidden = !rangeY || rangeY.hi - rangeY.lo < 0.2;
        if (!sectionWid.hidden && rangeY) {
          sectionWid.setBounds(rangeY.lo, rangeY.hi);
          sectionWid.setValue(active.rect.d);
        }
      }
    } finally {
      syncingSliders = false;
    }

    splitXBtn.setDisabled(!canSplit(layout, picked, 'x', inside, RULES));
    splitYBtn.setDisabled(!canSplit(layout, picked, 'y', inside, RULES));
    removeBtn.setDisabled(allLeaves.length <= 1);
  }

  function paint() {
    const s = opts.getSettings();
    const inView = opts.isSectionsView();
    stageRoot.hidden = !inView;

    if (inView) {
      const d = opts.getDims();
      const layout = fitWeights(currentLayout(), { x: 0, y: 0, w: d.innerL, d: d.innerW }, RULES);
      const u = opts.getUnits();
      editor.set({
        layout,
        box: {
          width: d.outerL,
          depth: d.outerW,
          inside: { x: 0, y: 0, w: d.innerL, d: d.innerW },
          side: d.wall,
          back: d.wall,
          radius: d.cornerRadius,
        },
        rules: RULES,
        sizes: opts.getShowSizes(),
        boxLines: {
          x: [-d.innerL / 2, d.innerL / 2],
          y: [d.wall, d.wall + d.innerW],
          width: `Inside ${u.format(d.innerL)}`,
          depth: `Inside ${u.format(d.innerW)}`,
        },
      });
      editor.pick(picked);
    }

    paintRail();
  }

  function pickDefault() {
    const layout = currentLayout();
    picked = leaves(layout)[0]?.id ?? null;
    editor.pick(picked);
    paintRail();
  }

  function clearPick() {
    picked = null;
    editor.pick(null);
    paintRail();
  }

  return {
    stageRoot,
    railNodes: [enterCustomRow, customActionsRow, customHint, sectionGroup],
    hasDividers: () => {
      const s = opts.getSettings();
      if (s.dividerLayout) return leaves(s.dividerLayout).length > 1;
      return s.cols > 1 || s.rows > 1;
    },
    paint,
    pickDefault,
    clearPick,
  };
}

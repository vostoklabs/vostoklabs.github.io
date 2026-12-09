// The Inside view: a box's sections seen from above, true scale, on the kit's Design canvas. Drag
// a divider (the model follows only when it is let go), press "+" on the right or front edge for
// a strip along that edge, press a section to pick it and "+" on its own edges to divide it, Delete
// to remove it. Every finished edit
// is one call to `onEdit` with the new layout, so the app makes it one undo step; the editor
// itself holds no state but what is on screen.
//
// The wall the box hangs from is at the top, the front at the bottom. Sizes, when asked for, are
// drawn in pixels over the picture: each section's inside width and depth, once, and the box's
// outside size beyond its edges.
import { designCanvas, dimensionLine, iconButton, zoomControl, ICONS, el, type DesignBox, type DesignObject, type DimPoint, type DimensionLine, type FitPadding } from '@vostok/ui-kit';
import { addAtEdge, canSplit, handles, leaves, minBox, moveDivider, removeSection, sizeRange, solve, splitSection, type Axis, type Handle, type Layout, type Placed, type Rect, type Rules, type SectionId } from '../index';

export interface InsideBox {
  /** The outside width and depth, mm. */
  width: number;
  depth: number;
  /** The inside the sections share, mm, in the frame the layout is solved in. */
  inside: Rect;
  /** The side and front walls, and the back wall, mm. */
  side: number;
  back: number;
  /** The front corners' radius, mm. Default 0. */
  radius?: number;
  /** A section's own corner radius, mm. Default 0. */
  pocketRadius?: number;
}

export interface InsideView {
  layout: Layout;
  box: InsideBox;
  rules: Rules;
  /** Print each section's size, and the box's. */
  sizes: boolean;
  /** What the two size lines beyond the box measure and say. Default: the outside, in numbers. */
  boxLines?: InsideBoxLines;
}

export interface InsideBoxLines {
  /** The stretch the width line measures, mm from the box's middle, and the stretch the depth line
   *  measures, mm from its back face toward the front. */
  x: readonly [number, number];
  y: readonly [number, number];
  /** What each says: "Width 80 mm". */
  width: string;
  depth: string;
}

/** A size that was pressed: one of the box's two, or a section's own. */
export type InsideSize = { kind: 'width' } | { kind: 'depth' } | { kind: 'section'; id: SectionId; axis: Axis };

export interface InsideEditorOptions {
  /** A finished edit: a divider let go or moved by a key, a "+", a section removed. */
  onEdit(layout: Layout): void;
  /** A section picked on the canvas, or none. */
  onPick(id: SectionId | null): void;
  /** Words at the back wall: what the box stands against. Default none. */
  backLabel?: string;
  /** A size in words. Default "48.9 mm". */
  format?(mm: number): string;
  /** How far the box stays from the stage's edges when it is fitted, px: more on a side that
   *  holds the stage's own overlays. Default 72 all round (the sizes and the "+" fit in it). */
  frame?: FitPadding;
  /** The sizes can be pressed, to type a new one: the box's two, and each section's where the
   *  section has room to change. Called with which and the middle of its line, px from the
   *  editor's top left. Default: sizes are only words. */
  onSizePress?(what: InsideSize, at: DimPoint): void;
}

export interface InsideEditor {
  /** Fills the positioned box it is put in. */
  root: HTMLElement;
  /** Show this layout in this box. Fires nothing. */
  set(view: InsideView): void;
  /** Pick a section, or none. Fires nothing. */
  pick(id: SectionId | null): void;
  destroy(): void;
}

/** Clear of the box for the sizes beyond its edges and the "+", px. */
const FRAME_PAD = 72;
/** How far past a divider a press still takes it, and how near the even split a drag snaps, px. */
const GRAB_PX = 7;
const SNAP_PX = 8;
/** The box's own sizes, this far beyond its edges, px. */
const OUTER_GAP = 44;
/** A section's sizes, this far in from its top and left edges, px. */
const INNER_GAP = 12;
/** About how wide one character of a size is, px (the kit's small size). */
const TEXT_PX = 7;

/** A "+" keeps this far from another, px, centre to centre: a fingertip each. */
const PLUS_APART = 48;
/** How far along its edge a section's "+" sits, from the back or the right: clear of the sizes. */
const PLUS_ALONG = 0.28;

type Pt = readonly [number, number];
const atEnd = (a: number, b: number) => Math.abs(a - b) < 0.01;

const SVG_NS = 'http://www.w3.org/2000/svg';
const sid = (id: SectionId) => `s${id}`;
const did = (h: Handle) => `d${h.path.join('.')}:${h.index}`;
const sameHandle = (a: Handle, b: Handle) => a.index === b.index && a.path.length === b.path.length && a.path.every((v, i) => v === b.path[i]);

export function insideEditor(opts: InsideEditorOptions): InsideEditor {
  const format = opts.format ?? ((v: number) => `${v.toFixed(1)} mm`);
  let view: InsideView | null = null;
  /** While a divider is dragged: the layout as it would be let go now, and where the divider is. */
  let preview: Layout | null = null;
  let live: { id: string; at: number; even: boolean } | null = null;
  let picked: SectionId | null = null;
  /** Someone panned or zoomed since the box was fitted: a new box size leaves the view alone. */
  let moved = false;
  let fitting = false;
  let fitted = '';
  let canvasSize = '';

  const canvas = designCanvas({
    label: 'The sections, from above',
    onSelect: (id) => {
      picked = id && id.startsWith('s') ? Number(id.slice(1)) : null;
      paint();
      opts.onPick(picked);
    },
    onBackground: () => {
      if (picked === null) return;
      picked = null;
      paint();
      opts.onPick(null);
    },
    constrain: (id, box, kind) => (id.startsWith('d') ? dragTo(id, box, kind === 'nudge') : box),
    onChange: (id, _box, phase) => {
      if (!id.startsWith('d') || !view) return;
      if (phase === 'live') {
        paint();
        return;
      }
      const next = preview;
      preview = null;
      live = null;
      if (next && next !== view.layout) opts.onEdit(next);
      else paint();
    },
    onDelete: (id) => {
      if (!view || !id.startsWith('s')) return;
      const next = removeSection(view.layout, Number(id.slice(1)));
      if (next === view.layout) return;
      picked = null;
      opts.onPick(null);
      opts.onEdit(next);
    },
    pill: (id) => (live && live.id === id ? pillText() : null),
    guides: { x: [], y: [] },
    onZoom: (z) => zoom.set(z),
    onView: () => {
      const size = `${canvas.root.clientWidth}x${canvas.root.clientHeight}`;
      if (!fitting && size === canvasSize && fitted) moved = true;
      canvasSize = size;
      // The grab band is in pixels, so it changes with the zoom.
      setObjects();
      paintOverlay();
    },
  });
  const zoom = zoomControl({ onZoom: (f) => canvas.zoomBy(f), onFit: () => fit(true) });
  const root = el('div', { className: 'vl-inside' }, [canvas.root, zoom.root]);

  // ------------------------------------------------------------------ the picture, in mm
  const svg = <K extends 'path' | 'rect' | 'g' | 'text'>(tag: K, cls: string, into: Element): SVGElementTagNameMap[K] => {
    const n = document.createElementNS(SVG_NS, tag);
    n.setAttribute('class', cls);
    into.appendChild(n);
    return n;
  };
  const wall = svg('path', 'vl-inside__wall', canvas.content);
  const pockets = svg('g', 'vl-inside__pockets', canvas.content);
  const overlay = canvas.overlay;
  const caption = svg('text', 'vl-inside__caption', overlay);
  const outerW = dimensionLine(overlay);
  const outerD = dimensionLine(overlay);
  const inner: DimensionLine[] = [];
  /** A section's two sizes as words alone, where its lines would not fit. */
  const pairs: SVGTextElement[] = [];

  const addRight = iconButton({ icon: ICONS.plus, label: 'Add a column on the right', emphasis: 'primary', onClick: () => add('right') });
  const addFront = iconButton({ icon: ICONS.plus, label: 'Add a row at the front', emphasis: 'primary', onClick: () => add('bottom') });
  // The picked section's own: a second section beside it or in front of it, inside its share of
  // the box.
  const addBeside = iconButton({ icon: ICONS.plus, label: 'Add a section beside this one', emphasis: 'plain', onClick: () => split('x') });
  const addInFront = iconButton({ icon: ICONS.plus, label: 'Add a section in front of this one', emphasis: 'plain', onClick: () => split('y') });

  // ------------------------------------------------------------------ frames
  // The layout's inside (x across, y from the back) to the canvas's model (mm, +y up), with the
  // box's back face on y = 0 and its middle on x = 0.
  const mx = (b: InsideBox, x: number) => -b.width / 2 + b.side + x - b.inside.x;
  const my = (b: InsideBox, y: number) => -b.back - (y - b.inside.y);
  const boxOf = (b: InsideBox, r: Rect): DesignBox => ({ cx: mx(b, r.x + r.w / 2), cy: my(b, r.y + r.d / 2), w: r.w, h: r.d, rotation: 0 });
  /** Canvas pixels per millimetre now. */
  const scale = () => canvas.toScreen(1, 0)[0] - canvas.toScreen(0, 0)[0] || 1;

  const shown = () => preview ?? view?.layout ?? null;
  const placed = (): Placed[] => (view && shown() ? solve(shown()!, view.box.inside, view.rules) : []);
  const handleList = (): Handle[] => (view && shown() ? handles(shown()!, view.box.inside, view.rules) : []);

  // ------------------------------------------------------------------ dragging a divider
  /** The divider dragged to a box the canvas proposes: on its own line, snapped to the even split
   *  of its two neighbours, held where both stay at least the minimum (the core's `moveDivider`). */
  function dragTo(id: string, box: DesignBox, nudge: boolean): DesignBox {
    if (!view) return box;
    const base = view.layout;
    const h = handles(base, view.box.inside, view.rules).find((x) => did(x) === id);
    if (!h) return box;
    const b = view.box;
    let at = h.axis === 'x' ? box.cx - mx(b, 0) : my(b, 0) - box.cy;
    const even = (h.from + h.to) / 2;
    // A key moves it off the even split as surely as onto it: only a drag snaps.
    const snap = !nudge && Math.abs(at - even) <= SNAP_PX / scale();
    if (snap) at = even;
    preview = moveDivider(base, h, at, b.inside, view.rules, { exact: snap });
    const now = handles(preview, b.inside, view.rules).find((x) => sameHandle(x, h)) ?? h;
    live = { id, at: now.at, even: snap };
    const spans = boxOf(b, now.spans);
    return { ...box, cx: spans.cx, cy: spans.cy };
  }

  /** The two neighbours' sizes while a divider is dragged: "30.7 | 30.7 mm", "=" when even. */
  function pillText(): string | null {
    if (!view || !live) return null;
    const h = handleList().find((x) => did(x) === live!.id);
    if (!h) return null;
    const half = view.rules.divider / 2;
    const a = live.at - half - h.from;
    const b = h.to - live.at - half;
    return `${a.toFixed(1)} ${live.even ? '=' : '|'} ${b.toFixed(1)} mm`;
  }

  function add(edge: 'right' | 'bottom') {
    if (!view) return;
    const next = addAtEdge(view.layout, edge);
    if (next !== view.layout) opts.onEdit(next);
  }
  function split(axis: Axis) {
    if (!view || picked === null) return;
    const next = splitSection(view.layout, picked, axis);
    if (next !== view.layout) opts.onEdit(next);
  }
  /** A strip at that edge fits only when every section can still be its minimum. */
  function canAdd(edge: 'right' | 'bottom'): boolean {
    if (!view) return false;
    const next = addAtEdge(view.layout, edge);
    if (next === view.layout) return false;
    const m = minBox(next, view.rules);
    return m.w <= view.box.inside.w + 1e-6 && m.d <= view.box.inside.d + 1e-6;
  }

  // ------------------------------------------------------------------ objects and drawing
  function setObjects() {
    if (!view) return;
    const b = view.box;
    const order = new Map(leaves(shown()!).map((s, i) => [s.id, i + 1]));
    const pad = GRAB_PX / scale();
    const sections = placed();
    const objects: DesignObject[] = sections.map((p) => ({
      id: sid(p.id),
      label: `Section ${order.get(p.id)}: ${p.rect.w.toFixed(1)} × ${p.rect.d.toFixed(1)} mm`,
      box: boxOf(b, p.rect),
      move: false,
      deletable: sections.length > 1,
    }));
    for (const h of handleList()) {
      const box = boxOf(b, h.spans);
      objects.push({
        id: did(h),
        label: h.axis === 'x' ? 'Divider between two columns' : 'Divider between two rows',
        box,
        cursor: h.axis === 'x' ? 'col-resize' : 'row-resize',
        z: 1,
        // A line can be thinner than a fingertip at any zoom: it takes a press a few pixels off it.
        hit: (x, y) => Math.abs(x - box.cx) <= box.w / 2 + pad && Math.abs(y - box.cy) <= box.h / 2 + pad,
      });
    }
    canvas.setObjects(objects);
  }

  function paint() {
    if (!view) return;
    const b = view.box;
    const W = b.width;
    const D = b.depth;
    const r = Math.max(0, Math.min(b.radius ?? 0, W / 2, D / 2));
    wall.setAttribute('d', `M${-W / 2} 0H${W / 2}V${-D + r}A${r} ${r} 0 0 0 ${W / 2 - r} ${-D}H${-W / 2 + r}A${r} ${r} 0 0 0 ${-W / 2} ${-D + r}Z`);
    const sections = placed();
    while (pockets.childNodes.length > sections.length) pockets.lastChild!.remove();
    while (pockets.childNodes.length < sections.length) svg('rect', 'vl-inside__pocket', pockets);
    sections.forEach((p, i) => {
      const node = pockets.childNodes[i] as SVGRectElement;
      const pr = Math.max(0, Math.min(b.pocketRadius ?? 0, p.rect.w / 2, p.rect.d / 2));
      node.setAttribute('x', String(mx(b, p.rect.x)));
      node.setAttribute('y', String(my(b, p.rect.y + p.rect.d)));
      node.setAttribute('width', String(p.rect.w));
      node.setAttribute('height', String(p.rect.d));
      node.setAttribute('rx', String(pr));
      node.setAttribute('class', p.id === picked ? 'vl-inside__pocket vl-inside__pocket--picked' : 'vl-inside__pocket');
    });
    if (live) setObjects();
    paintOverlay();
  }

  /** Words and sizes in pixels, placed from the model: they keep their size at any zoom. */
  function paintOverlay() {
    if (!view) return;
    const b = view.box;
    const W = b.width;
    const D = b.depth;
    const [lx, top] = canvas.toScreen(-W / 2, 0);
    const [rx, front] = canvas.toScreen(W / 2, -D);
    caption.textContent = opts.backLabel ?? '';
    caption.setAttribute('x', ((lx + rx) / 2).toFixed(1));
    caption.setAttribute('y', (top - 12).toFixed(1));

    const on = view.sizes;
    const press = (what: InsideSize) => (opts.onSizePress ? { onPress: (at: DimPoint) => opts.onSizePress!(what, at) } : {});
    // What the two lines beyond the box measure: its outside, unless told otherwise.
    const lines = view.boxLines;
    const [wa] = canvas.toScreen(lines ? lines.x[0] : -W / 2, 0);
    const [wb] = canvas.toScreen(lines ? lines.x[1] : W / 2, 0);
    const [, da] = canvas.toScreen(0, lines ? -lines.y[0] : 0);
    const [, db] = canvas.toScreen(0, lines ? -lines.y[1] : -D);
    outerW.set(on ? { a: [wa, front + OUTER_GAP], b: [wb, front + OUTER_GAP], ext: [[[wa, front + 6], [wa, front + OUTER_GAP + 6]], [[wb, front + 6], [wb, front + OUTER_GAP + 6]]], label: lines?.width ?? format(W), ...press({ kind: 'width' }) } : null);
    outerD.set(on ? { a: [lx - OUTER_GAP, da], b: [lx - OUTER_GAP, db], ext: [[[lx - 6, da], [lx - OUTER_GAP - 6, da]], [[lx - 6, db], [lx - OUTER_GAP - 6, db]]], label: lines?.depth ?? format(D), ...press({ kind: 'depth' }) } : null);

    const sections = on ? placed() : [];
    /** A section's size can be pressed where it has room to change: a line it shares with no one
     *  (the whole box either way) is the box's, set from the box's own sizes. */
    const sectionPress = (id: SectionId, axis: Axis) => (sizeRange(view!.layout, id, axis, b.inside, view!.rules) ? press({ kind: 'section', id, axis }) : {});
    let used = 0;
    const next = () => {
      if (!inner[used]) inner[used] = dimensionLine(overlay);
      return inner[used++]!;
    };
    let said = 0;
    const words = (x: number, y: number, text: string) => {
      const node = (pairs[said] ??= svg('text', 'vl-size-arrows__label', overlay));
      said++;
      node.removeAttribute('display');
      node.setAttribute('x', x.toFixed(1));
      node.setAttribute('y', y.toFixed(1));
      if (node.textContent !== text) node.textContent = text;
    };
    for (const p of sections) {
      const [x0, y0] = canvas.toScreen(mx(b, p.rect.x), my(b, p.rect.y));
      const [x1, y1] = canvas.toScreen(mx(b, p.rect.x + p.rect.w), my(b, p.rect.y + p.rect.d));
      const w = x1 - x0;
      const d = y1 - y0;
      const wText = format(p.rect.w);
      const dText = format(p.rect.d);
      const wHalf = (wText.length * TEXT_PX) / 2;
      // The depth line stands far enough in that its words, centred on it, stay in the section.
      const dIn = Math.max(INNER_GAP, (dText.length * TEXT_PX) / 2 + 6);
      const widthFits = w >= 2 * wHalf + 16 && d >= 2 * INNER_GAP;
      // Both lines when the depth line passes clear of the width's words; otherwise one pair of
      // numbers in the middle when that fits, or the width alone. Anything left out is still in
      // the section's name and on the rail.
      if (widthFits && d >= 52 && x0 + dIn + 4 <= (x0 + x1) / 2 - wHalf) {
        next().set({ a: [x0 + 1, y0 + INNER_GAP], b: [x1 - 1, y0 + INNER_GAP], label: wText, ...sectionPress(p.id, 'x') });
        next().set({ a: [x0 + dIn, y0 + 1], b: [x0 + dIn, y1 - 1], label: dText, ...sectionPress(p.id, 'y') });
        continue;
      }
      const pair = `${p.rect.w.toFixed(1)} × ${p.rect.d.toFixed(1)}`;
      if (w >= pair.length * TEXT_PX + 8 && d >= 2 * INNER_GAP) words((x0 + x1) / 2, (y0 + y1) / 2, pair);
      else if (widthFits) next().set({ a: [x0 + 1, y0 + INNER_GAP], b: [x1 - 1, y0 + INNER_GAP], label: wText, ...sectionPress(p.id, 'x') });
    }
    for (let i = used; i < inner.length; i++) inner[i]!.set(null);
    for (let i = said; i < pairs.length; i++) pairs[i]!.setAttribute('display', 'none');

    // The "+" on the right edge and the front edge, hidden when a strip there would not fit.
    const boxRight: Pt | null = canAdd('right') && !live ? [W / 2, -D / 2] : null;
    const boxFront: Pt | null = canAdd('bottom') && !live ? [0, -D] : null;
    canvas.place(addRight, boxRight);
    canvas.place(addFront, boxFront);

    // The picked section's own "+", on its right and front edges, where it has room for a second
    // section that way. Left out where the edge is the box's whole edge: the box's "+" says it.
    const sel = picked === null || live ? null : (placed().find((p) => p.id === picked) ?? null);
    const all = b.inside;
    const canRight = !!sel && canSplit(view.layout, sel.id, 'x', all, view.rules) && !(atEnd(sel.rect.x + sel.rect.w, all.x + all.w) && atEnd(sel.rect.d, all.d));
    const canFront = !!sel && canSplit(view.layout, sel.id, 'y', all, view.rules) && !(atEnd(sel.rect.y + sel.rect.d, all.y + all.d) && atEnd(sel.rect.w, all.w));
    // Off the middle of the edge, where the sizes of the section beside it are written.
    canvas.place(addBeside, canRight ? clearOf([mx(b, sel!.rect.x + sel!.rect.w), my(b, sel!.rect.y + sel!.rect.d * PLUS_ALONG)], boxRight, 1, sel!.rect.d * PLUS_ALONG) : null);
    canvas.place(addInFront, canFront ? clearOf([mx(b, sel!.rect.x + sel!.rect.w * (1 - PLUS_ALONG)), my(b, sel!.rect.y + sel!.rect.d)], boxFront, 0, sel!.rect.w * PLUS_ALONG) : null);
  }

  /** A section's "+" clear of the box's "+": slid along its edge when the two would touch, or left
   *  out when the edge has no room for that. */
  function clearOf(at: Pt, other: Pt | null, along: 0 | 1, room: number): Pt | null {
    const apart = PLUS_APART / scale();
    if (!other || Math.hypot(at[0] - other[0], at[1] - other[1]) >= apart) return at;
    if (room < apart) return null;
    const moved: [number, number] = [at[0], at[1]];
    moved[along] = other[along] + (at[along] > other[along] ? apart : -apart);
    return moved;
  }

  function fit(force = false) {
    if (!view) return;
    const key = `${view.box.width}x${view.box.depth}`;
    if (!force && (key === fitted || (moved && fitted))) return;
    fitted = key;
    if (force) moved = false;
    fitting = true;
    try {
      canvas.fit({ minX: -view.box.width / 2, minY: -view.box.depth, maxX: view.box.width / 2, maxY: 0 }, opts.frame ?? FRAME_PAD);
    } finally {
      fitting = false;
    }
  }

  return {
    root,
    set(next) {
      view = next;
      preview = null;
      live = null;
      if (picked !== null && !leaves(next.layout).some((s) => s.id === picked)) picked = null;
      setObjects();
      canvas.select(picked === null ? null : sid(picked));
      fit();
      paint();
    },
    pick(id) {
      picked = id;
      canvas.select(id === null ? null : sid(id));
      paint();
    },
    destroy() {
      canvas.destroy();
      root.remove();
    },
  };
}

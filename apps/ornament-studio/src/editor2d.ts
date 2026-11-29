/**
 * The 2D view of a flat ornament: the piece from above at true scale, where the words block, each
 * text the customer added and each symbol are objects you drag, resize by a corner and turn by the
 * round grip. Enter or a double-click on the words or a text puts the caret in its field on the
 * right, all of it selected, so typing replaces it (the clicker's Design view opens its line the
 * same way); Delete removes the words, an added text or a symbol.
 *
 * The hanger (a loop, a tab or a hole) is grabbed and moved as Laser Studio's ring is: a loop or a
 * tab anywhere, across the edge or off it, a hole wherever its border stays on the shape. While it
 * moves it snaps to the centre lines and onto the line where it hangs from the edge (the shelf's
 * `snapRing`), and is held where it would print (`holderCentre`, the build's own maths), so where
 * it is let go is where it prints. The family tree and Laser Studio's designs show here too, their
 * own raised parts drawn as printed: their hanger moves, and the Family ring's symbols.
 *
 * The stage's 2D mode, beside the 3D one (main.ts mounts the 3D / 2D switch). The rail, the right
 * panel and Download stay where they are, and undo is the app's undo: each drag's release, and
 * each arrow-key nudge, is one edit the app turns into one undo step. It is drawn from what the
 * worker built (`FlatDesign`: the outline with its holder, the details as printed, the words and
 * each symbol in their own frames), so what you arrange is what prints. A drag redraws here at
 * once; the build runs once, on release.
 *
 * The block underneath is the kit's Design canvas (pan, zoom, selection, handles, snapping,
 * nudging, Delete, Tab between objects). This file owns what is drawn on it, what each object may
 * do, the ranges the build would hold it to anyway, and turning a finished drag into an edit.
 * Nothing here writes a style attribute: SVG presentation attributes only.
 */
import { designCanvas, zoomControl, type DesignBox, type DesignChange, type DesignObject } from '@vostok/ui-kit';
import { holeTrack, nearestOutlinePoint, snapRing } from '@vostok/laser/keyring';
import { bboxOf, insideShapes, type Pt, type Shapes } from '@vostok/shapes';
import type { DesignBoxMm, FlatDesign } from './geometry/flatTypes';
import { HOLDER, holderCentre } from './geometry/holder';
import type { FlatPlacement, FlatSymbol, FlatText } from './state';
import { SYMBOL_SIZE } from './prepare';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** What the view draws: the last build's design, in the colours it prints in. */
export interface Editor2DInput {
  design: FlatDesign;
  /** `symbols`: the symbols' own colour, else the words'. */
  colours: { base: string; details: string; words: string; symbols?: string };
  /** The tallest the capitals may be, mm (the Text size slider's top). */
  maxCap: number;
  /** A symbol's name for a screen reader ("Star"), from its id. */
  symbolName?: (id: string) => string;
  /** What an added text says, for a screen reader, by its index in the settings. */
  textOf?: (index: number) => string;
}

/** A finished drag or nudge, as the settings it should become. */
export type Edit2D =
  | { kind: 'words'; at: FlatPlacement }
  /** The words taken off: the field emptied. */
  | { kind: 'words-delete' }
  | { kind: 'symbol'; index: number; place: Pick<FlatSymbol, 'x' | 'y' | 'size' | 'rotate'> }
  | { kind: 'symbol-delete'; index: number }
  | { kind: 'text'; index: number; place: Pick<FlatText, 'x' | 'y' | 'size' | 'rotate'> }
  | { kind: 'text-delete'; index: number }
  /** The hanger moved: its eye, mm from where it rests. */
  | { kind: 'holder'; moved: [number, number] };

/** What can be picked: the words, a symbol by its index, an added text by its index, the hanger. */
export type Target2D = 'words' | number | { text: number } | 'holder';

export interface Editor2DOptions {
  /** The stage the view covers while it is shown. */
  stage: HTMLElement;
  onEdit(edit: Edit2D): void;
  /** An object picked (or none). */
  onSelect?(target: Target2D | null): void;
  /** Enter or a double-click on the words or an added text: type into it. */
  onOpen?(target: 'words' | { text: number }): void;
}

export interface Editor2D {
  show(on: boolean): void;
  isShown(): boolean;
  render(input: Editor2DInput | null): void;
  /** Pick 'words', 'symbol:<i>', 'text:<i>' or nothing; fires nothing. One not drawn yet (a text
   *  just added) is picked when the build that draws it lands. */
  select(id: string | null): void;
  /** Frame the whole ornament again. */
  refit(): void;
  destroy(): void;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const round1 = (v: number) => Math.round(v * 10) / 10;
/** A turn in (-180, 180]. */
const wrapDeg = (d: number) => {
  const r = ((d % 360) + 360) % 360;
  return r > 180 ? r - 360 : r;
};
const turned = (r: number) => (Math.abs(r) >= 0.5 ? ` · ${Math.round(wrapDeg(r))}°` : '');

/** Shapes as one SVG path, mm to two places. */
export function shapesPath(shapes: Shapes): string {
  let d = '';
  for (const island of shapes)
    for (const ring of island) {
      if (ring.length < 3) continue;
      d += `M${ring.map(([x, y]) => `${+x.toFixed(2)} ${+y.toFixed(2)}`).join('L')}Z`;
    }
  return d;
}

const boxOf = (b: DesignBoxMm): DesignBox => ({ cx: b.cx, cy: b.cy, w: b.w, h: b.h, rotation: b.rotation });

export function createEditor2D(opts: Editor2DOptions): Editor2D {
  const svg = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string> = {}): SVGElementTagNameMap[K] => {
    const n = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    return n;
  };

  let input: Editor2DInput | null = null;
  let shown = false;
  let fitted = false;
  /** Where a drag or nudge left an object, until the build it asked for lands: it stays there
   *  rather than jumping back for a moment. */
  const dropped = new Map<string, DesignBox>();
  /** An object asked for before a build has drawn it (a text just added): picked when it lands. */
  let pending: string | null = null;

  const canvas = designCanvas({
    label: 'The ornament from above',
    onSelect: (id) => {
      pending = null;
      opts.onSelect?.(targetOf(id));
    },
    // While a drag goes on, the thing dragged follows the pointer; on release it is one edit.
    onChange: (id, box, phase) => {
      if (phase === 'end') commit(id, box);
      else preview(id, box);
    },
    onDelete: (id) => {
      // Gone at once, before the build that drops it lands.
      if (id === 'words') {
        wordsG.setAttribute('display', 'none');
        canvas.select(null);
        opts.onEdit({ kind: 'words-delete' });
      } else if (id.startsWith('symbol:')) {
        symbolsG.children[Number(id.slice(7))]?.setAttribute('display', 'none');
        opts.onEdit({ kind: 'symbol-delete', index: Number(id.slice(7)) });
      } else if (id.startsWith('text:')) {
        const index = Number(id.slice(5));
        textGroup(index)?.setAttribute('display', 'none');
        // Let go of it: the texts after it take its number, and the next one would read as picked.
        canvas.select(null);
        opts.onEdit({ kind: 'text-delete', index });
      }
    },
    constrain: (id, box, kind) => constrain(id, box, kind),
    pill: (id, box) => pillOf(id, box),
    guides: { x: [0], y: [0] },
    onZoom: (z) => zoom.set(z),
    onBackground: () => opts.onSelect?.(null),
  });
  const zoom = zoomControl({ onZoom: (f) => canvas.zoomBy(f), onFit: () => refit() });
  // Shown and hidden with the view. The wrapper is not positioned, so the canvas fills the stage
  // and the zoom sits in its corner, as if they were the stage's own.
  const root = document.createElement('div');
  root.hidden = true;
  root.append(canvas.root, zoom.root);
  opts.stage.append(root);

  /* Typing into what is picked: Enter, or a double-click on it (the first click picked it), puts
     the caret in its field on the right. */
  const open = () => {
    const t = targetOf(canvas.selected());
    if (t === 'words' || (t !== null && typeof t === 'object')) {
      opts.onOpen?.(t);
      return true;
    }
    return false;
  };
  canvas.root.addEventListener('dblclick', () => open());
  canvas.root.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.altKey && !e.ctrlKey && !e.metaKey && open()) e.preventDefault();
  });

  /* The drawing, in the content layer's millimetres: a faint grid, the ornament with its holder,
     its details, then the words, the added texts and the symbols, each in a group its drag can
     carry. Outlines are one hairline at any zoom. */
  const hair = { 'vector-effect': 'non-scaling-stroke', 'stroke-width': '1' };
  const grid = svg('path', { fill: 'none', stroke: 'currentColor', 'stroke-opacity': '0.08', ...hair });
  const gridMajor = svg('path', { fill: 'none', stroke: 'currentColor', 'stroke-opacity': '0.16', ...hair });
  const body = svg('path', { 'fill-rule': 'evenodd', stroke: 'currentColor', 'stroke-opacity': '0.3', ...hair });
  const details = svg('path', { 'fill-rule': 'evenodd' });
  // A design's own raised parts (the tree's names, the ring's frame), one path a colour.
  const raisedG = svg('g', { 'data-part': 'raised' });
  /* The hanger while it is dragged, before the build has welded it where it goes: the outline
     without it and the ring (or a hole's boss) where it is now, the eye masked out of both, drawn
     in place of the built body. */
  const eyeMaskId = `ornament-eye-${Math.random().toString(36).slice(2)}`;
  const eyeMask = svg('mask', { id: eyeMaskId, maskUnits: 'userSpaceOnUse', x: '-10000', y: '-10000', width: '20000', height: '20000' });
  const eyeCut = svg('circle', { r: '0', fill: 'black' });
  eyeMask.append(svg('rect', { x: '-10000', y: '-10000', width: '20000', height: '20000', fill: 'white' }), eyeCut);
  const ghost = svg('g', { mask: `url(#${eyeMaskId})`, display: 'none' });
  const ghostBody = svg('path', { 'fill-rule': 'evenodd', stroke: 'currentColor', 'stroke-opacity': '0.3', ...hair });
  const ghostLug = svg('circle', { r: '0', stroke: 'currentColor', 'stroke-opacity': '0.3', ...hair });
  ghost.append(ghostLug, ghostBody);
  // The handle, as Laser Studio draws its ring's: a dashed circle round the eye, there to be grabbed.
  const holderRing = svg('circle', { 'data-part': 'holder', r: '0', fill: 'none', stroke: 'currentColor', 'stroke-opacity': '0.55', 'stroke-dasharray': '3 2', display: 'none', ...hair });
  // Named, so a browser drive can find them.
  const wordsG = svg('g', { 'data-part': 'words' });
  const words = svg('path', { 'fill-rule': 'nonzero' });
  wordsG.append(words);
  const symbolsG = svg('g', { 'data-part': 'symbols' });
  // One group a text, named by its index in the settings.
  const textsG = svg('g', { 'data-part': 'texts' });
  canvas.content.append(grid, gridMajor, eyeMask, body, ghost, details, raisedG, wordsG, textsG, symbolsG, holderRing);
  const textGroup = (index: number) => textsG.querySelector<SVGGElement>(`[data-text="${index}"]`);
  const textOf = (d: FlatDesign, index: number) => d.texts?.find((t) => t.index === index);

  /** The design the outlines were last drawn from: they change only when a new build lands. */
  let drawnFor: FlatDesign | null = null;

  function drawGrid(d: FlatDesign) {
    // 5 mm squares, every 10 mm a little stronger, over twice the ornament's own span.
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const island of d.footprint) for (const [x, y] of island[0] ?? []) {
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    if (!Number.isFinite(x0)) return;
    const span = Math.max(x1 - x0, y1 - y0, 40);
    const lo = (v: number) => Math.floor((v - span) / 10) * 10;
    const hi = (v: number) => Math.ceil((v + span) / 10) * 10;
    const gx0 = lo(x0), gx1 = hi(x1), gy0 = lo(y0), gy1 = hi(y1);
    let minor = '', major = '';
    for (let x = gx0; x <= gx1; x += 5) (x % 10 === 0 ? (major += `M${x} ${gy0}V${gy1}`) : (minor += `M${x} ${gy0}V${gy1}`));
    for (let y = gy0; y <= gy1; y += 5) (y % 10 === 0 ? (major += `M${gx0} ${y}H${gx1}`) : (minor += `M${gx0} ${y}H${gx1}`));
    grid.setAttribute('d', minor);
    gridMajor.setAttribute('d', major);
  }

  const place = (g: SVGGElement, b: DesignBoxMm | DesignBox, k = 1) => g.setAttribute('transform', `translate(${b.cx} ${b.cy}) rotate(${b.rotation}) scale(${k})`);

  function draw(i: Editor2DInput) {
    const d = i.design;
    if (d !== drawnFor) {
      if (!drawnFor) drawGrid(d);
      drawnFor = d;
      body.setAttribute('d', shapesPath(d.footprint));
      details.setAttribute('d', shapesPath(d.details));
      words.setAttribute('d', d.words ? shapesPath(d.words.shapes) : '');
      symbolsG.replaceChildren(...d.symbols.map((s) => {
        const g = svg('g');
        g.append(svg('path', { d: shapesPath(s.shapes), 'fill-rule': 'nonzero' }));
        return g;
      }));
      textsG.replaceChildren(...(d.texts ?? []).map((t) => {
        const g = svg('g', { 'data-text': String(t.index) });
        g.append(svg('path', { d: shapesPath(t.shapes), 'fill-rule': 'nonzero' }));
        return g;
      }));
      raisedG.replaceChildren(...(d.raised ?? []).map((r) => svg('path', { d: shapesPath(r.shapes), 'fill-rule': 'evenodd', fill: r.colour })));
      ghostBody.setAttribute('d', d.holder ? shapesPath(d.holder.outline) : '');
    }
    body.setAttribute('fill', i.colours.base);
    ghostBody.setAttribute('fill', i.colours.base);
    ghostLug.setAttribute('fill', i.colours.base);
    // The hanger where the build put it, or where it was just let go of (drawn as it will be).
    const h = d.holder;
    holderRing.setAttribute('display', h ? 'inline' : 'none');
    if (h) {
      const b = dropped.get('holder');
      showHolder(b ? [b.cx, b.cy] : h.at, !!b);
    }
    details.setAttribute('fill', i.colours.details);
    words.setAttribute('fill', i.colours.words);
    for (const p of textsG.querySelectorAll('path')) p.setAttribute('fill', i.colours.words);
    for (const p of symbolsG.querySelectorAll('path')) p.setAttribute('fill', i.colours.symbols ?? i.colours.words);
    // Every object where the build put it, or where it was just dropped.
    if (d.words) {
      const b = dropped.get('words');
      place(wordsG, b ?? d.words.box, b ? b.h / d.words.box.h : 1);
    }
    wordsG.setAttribute('display', d.words ? 'inline' : 'none');
    d.symbols.forEach((s, k) => {
      const b = dropped.get(`symbol:${k}`);
      place(symbolsG.children[k] as SVGGElement, b ?? s.box, b ? b.h / s.box.h : 1);
    });
    for (const t of d.texts ?? []) {
      const g = textGroup(t.index);
      const b = dropped.get(`text:${t.index}`);
      if (g) place(g, b ?? t.box, b ? b.h / t.box.h : 1);
    }
  }

  function objectsOf(i: Editor2DInput): DesignObject[] {
    const d = i.design;
    const out: DesignObject[] = [];
    if (d.words) out.push({ id: 'words', label: 'Words', box: dropped.get('words') ?? boxOf(d.words.box), resize: 'uniform', rotate: true, deletable: true, z: 1 });
    d.symbols.forEach((s, k) => {
      const name = i.symbolName?.(s.id) ?? 'Symbol';
      out.push({ id: `symbol:${k}`, label: `Symbol: ${name}`, box: dropped.get(`symbol:${k}`) ?? boxOf(s.box), resize: 'uniform', rotate: true, deletable: true, z: 2 });
    });
    for (const t of d.texts ?? []) {
      const id = `text:${t.index}`;
      const says = i.textOf?.(t.index);
      out.push({ id, label: `Text ${t.index + 1}${says ? `: ${says}` : ''}`, box: dropped.get(id) ?? boxOf(t.box), resize: 'uniform', rotate: true, deletable: true, z: 2 });
    }
    // The hanger, over everything else, so a press on its ring always takes it.
    const h = d.holder;
    if (h) {
      const r = holderR(h);
      out.push({ id: 'holder', label: 'Hanger', box: dropped.get('holder') ?? { cx: h.at[0], cy: h.at[1], w: 2 * r, h: 2 * r, rotation: 0 }, shape: 'circle', z: 3 });
    }
    return out;
  }

  /** The hanger's handle: its ring (a loop's or a tab's), or a hole with its border. */
  const holderR = (h: NonNullable<FlatDesign['holder']>) => h.eye / 2 + (h.kind === 'hole' ? HOLDER.border : HOLDER.bar);

  /** Whether a hole of the hanger's eye at `p` keeps its border on the shape (else it gets a boss). */
  const holeFitsAt = (h: NonNullable<FlatDesign['holder']>, p: Pt) => {
    if (!insideShapes(h.outline, p)) return false;
    const q = nearestOutlinePoint(h.outline, p, { holes: true });
    return Math.hypot(q[0] - p[0], q[1] - p[1]) >= h.eye / 2 + HOLDER.border - 0.05;
  };

  /** The handle at `at`; `moving`: the ghost drawn in place of the built body, as it will print. */
  function showHolder(at: Pt, moving: boolean) {
    const h = input?.design.holder;
    if (!h) return;
    const r = holderR(h);
    for (const [k, v] of [['cx', at[0]], ['cy', at[1]], ['r', r]] as const) holderRing.setAttribute(k, String(v));
    body.setAttribute('display', moving ? 'none' : 'inline');
    ghost.setAttribute('display', moving ? 'inline' : 'none');
    if (!moving) return;
    eyeCut.setAttribute('cx', String(at[0]));
    eyeCut.setAttribute('cy', String(at[1]));
    eyeCut.setAttribute('r', String(h.eye / 2));
    // A loop's or a tab's ring, or a hole's boss where its border would leave the shape.
    const lug = h.kind !== 'hole' || !holeFitsAt(h, at);
    ghostLug.setAttribute('cx', String(at[0]));
    ghostLug.setAttribute('cy', String(at[1]));
    ghostLug.setAttribute('r', String(lug ? r : 0));
  }

  /** How near the centre lines and the edge line a dragged hanger snaps, mm: the canvas's own. */
  const SNAP_MM = 1.5;

  /**
   * The hanger's place for a drag or a nudge. A drag snaps first (the shelf's `snapRing`): onto
   * the design's centre lines, and onto the line it hangs from, the track where a loop rests
   * welded on the edge (its eye clear by half a bar) or where a hole's border just reaches it.
   * Then it is held where it prints (`holderCentre`): what the build will do with it, live.
   */
  function holderAt(h: NonNullable<FlatDesign['holder']>, want: Pt, kind: DesignChange): Pt {
    let p = want;
    if (kind === 'move' && h.outline.length) {
      const hole = h.kind === 'hole';
      const track = holeTrack(h.outline, { mode: hole ? 'inside' : 'outside', dia: h.eye, ring: hole ? HOLDER.border : HOLDER.bar });
      p = snapRing(want, track.length ? [[track]] : h.outline, bboxOf(h.outline), SNAP_MM).at;
    }
    return holderCentre(h.outline, h.kind, h.eye, h.rest, [p[0] - h.rest[0], p[1] - h.rest[1]]);
  }

  /** The ornament's box, mm: a dragged object's middle stays over it. */
  function reach(d: FlatDesign) {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const island of d.footprint) for (const [x, y] of island[0] ?? []) {
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    return { x0, x1, y0, y1 };
  }

  function constrain(id: string, box: DesignBox, kind: DesignChange): DesignBox {
    const i = input;
    if (!i) return box;
    const d = i.design;
    if (id === 'holder' && d.holder) {
      const [cx, cy] = holderAt(d.holder, [box.cx, box.cy], kind);
      return { ...box, cx, cy };
    }
    const r = reach(d);
    const at = { cx: clamp(box.cx, r.x0, r.x1), cy: clamp(box.cy, r.y0, r.y1) };
    if (id === 'words' && d.words) {
      // Held between the least printable capitals and the Text size slider's top.
      const f = d.words.fitted;
      const k = clamp(box.h / f.h, d.words.minCap / d.words.cap, i.maxCap / d.words.cap);
      return { ...box, ...at, w: f.w * k, h: f.h * k };
    }
    const t = id.startsWith('text:') ? textOf(d, Number(id.slice(5))) : undefined;
    if (t) {
      // Held between the least the face prints and the Text size slider's top, as the words.
      const k = clamp(box.h / t.box.h, t.minCap / t.cap, i.maxCap / t.cap);
      return { ...box, ...at, w: t.box.w * k, h: t.box.h * k };
    }
    const s = id.startsWith('symbol:') ? d.symbols[Number(id.slice(7))] : undefined;
    if (s) {
      // The Symbols section's Size range.
      const h = clamp(box.h, SYMBOL_SIZE.min, SYMBOL_SIZE.max);
      return { ...box, ...at, w: (s.box.w / s.box.h) * h, h };
    }
    return box;
  }

  /** A drag going on, drawn before the build has run. */
  function preview(id: string, box: DesignBox) {
    const d = input?.design;
    if (!d) return;
    if (id === 'holder') showHolder([box.cx, box.cy], true);
    else if (id === 'words' && d.words) place(wordsG, box, box.h / d.words.box.h);
    else if (id.startsWith('symbol:')) {
      const k = Number(id.slice(7));
      const s = d.symbols[k];
      if (s) place(symbolsG.children[k] as SVGGElement, box, box.h / s.box.h);
    } else if (id.startsWith('text:')) {
      const index = Number(id.slice(5));
      const t = textOf(d, index);
      const g = textGroup(index);
      if (t && g) place(g, box, box.h / t.box.h);
    }
  }

  function commit(id: string, box: DesignBox) {
    const d = input?.design;
    if (!d) return;
    dropped.set(id, box);
    if (id === 'words' && d.words) {
      const scale = Math.round((box.h / d.words.fitted.h) * 1000) / 1000;
      opts.onEdit({ kind: 'words', at: { x: round1(box.cx), y: round1(box.cy), scale, rotate: Math.round(wrapDeg(box.rotation)) } });
    } else if (id.startsWith('symbol:')) {
      const index = Number(id.slice(7));
      opts.onEdit({ kind: 'symbol', index, place: { x: round1(box.cx), y: round1(box.cy), size: round1(box.h), rotate: Math.round(wrapDeg(box.rotation)) } });
    } else if (id.startsWith('text:')) {
      const index = Number(id.slice(5));
      const t = textOf(d, index);
      // Its size is its capitals, which grow with its box.
      if (t) opts.onEdit({ kind: 'text', index, place: { x: round1(box.cx), y: round1(box.cy), size: round1((t.cap * box.h) / t.box.h), rotate: Math.round(wrapDeg(box.rotation)) } });
    } else if (id === 'holder' && d.holder) {
      // From where it rests, as the settings keep it. A hundredth of a millimetre, so the build
      // lands it exactly where the view held it.
      const r2 = (v: number) => Math.round(v * 100) / 100;
      opts.onEdit({ kind: 'holder', moved: [r2(box.cx - d.holder.rest[0]), r2(box.cy - d.holder.rest[1])] });
    }
    // Drawn from the state the edit made; one that changed nothing would stay where it was let go.
    if (input) draw(input);
  }

  function pillOf(id: string, box: DesignBox): string | null {
    const d = input?.design;
    if (!d) return null;
    if (id === 'words' && d.words) return `${((d.words.cap * box.h) / d.words.fitted.h).toFixed(1)} mm letters${turned(box.rotation)}`;
    if (id.startsWith('symbol:')) return `${box.h.toFixed(1)} mm${turned(box.rotation)}`;
    const t = id.startsWith('text:') ? textOf(d, Number(id.slice(5))) : undefined;
    if (t) return `${((t.cap * box.h) / t.box.h).toFixed(1)} mm letters${turned(box.rotation)}`;
    if (id === 'holder' && d.holder) return holderSays(d.holder, [box.cx, box.cy]);
    return null;
  }

  /** Where the hanger is, in a few words, as Laser Studio's status line says it while its ring is
   *  dragged: on the edge, how far out, inside, or a hole's border. */
  function holderSays(h: NonNullable<FlatDesign['holder']>, at: Pt): string {
    const q = nearestOutlinePoint(h.outline, at, { holes: true });
    const gap = Math.hypot(at[0] - q[0], at[1] - q[1]);
    if (h.kind === 'hole') return holeFitsAt(h, at) ? `Hole · ${Math.max(0, gap - h.eye / 2).toFixed(1)} mm border` : 'Hole on its own boss';
    if (insideShapes(h.outline, at)) return 'Inside the edge';
    // Within a tenth of where a loop rests on the edge: welded on.
    const resting = h.eye / 2 + HOLDER.bar / 2;
    return Math.abs(gap - resting) < 0.1 ? 'On the edge' : gap < resting ? 'Across the edge' : `${(gap - resting).toFixed(1)} mm off the edge`;
  }

  function refit() {
    if (!input || !shown) return;
    const r = reach(input.design);
    if (!Number.isFinite(r.x0)) return;
    const rect = canvas.root.getBoundingClientRect();
    // A fifth of the canvas clear each side, never under 72 px: the stage's own tools stay clear.
    canvas.fit({ minX: r.x0, minY: r.y0, maxX: r.x1, maxY: r.y1 }, Math.max(72, Math.round(Math.min(rect.width, rect.height) * 0.2)));
    fitted = true;
  }

  return {
    show(on) {
      shown = on;
      root.hidden = !on;
      // Framed the first time it is seen with something to show, and left where it is after.
      if (on && !fitted) refit();
    },
    isShown: () => shown,
    render(next) {
      const newShape = !!next && !!input && next.design.footprint !== input.design.footprint && shapeKey(next.design) !== shapeKey(input.design);
      input = next;
      dropped.clear();
      if (!next) {
        canvas.setObjects([]);
        return;
      }
      if (newShape) drawnFor = null;
      draw(next);
      const objects = objectsOf(next);
      canvas.setObjects(objects);
      if (pending && objects.some((o) => o.id === pending)) {
        canvas.select(pending);
        pending = null;
      }
      // A new outline or size is a new subject: framed afresh. A moved word is not.
      if (shown && (!fitted || newShape)) refit();
      else if (newShape) fitted = false;
    },
    select(id) {
      if (id === null || !input || objectsOf(input).some((o) => o.id === id)) {
        pending = null;
        canvas.select(id);
      } else pending = id;
    },
    refit: () => {
      fitted = false;
      refit();
    },
    destroy() {
      canvas.destroy();
      root.remove();
    },
  };
}

/** An object's id as what it is. */
function targetOf(id: string | null): Target2D | null {
  if (id === 'words' || id === 'holder') return id;
  if (id?.startsWith('symbol:')) return Number(id.slice(7));
  if (id?.startsWith('text:')) return { text: Number(id.slice(5)) };
  return null;
}

/** What makes a new subject: the outline's box, to the tenth of a millimetre. The outline without
 *  its hanger, where there is one: a hanger moved is not a new subject, and the view stays put. */
function shapeKey(d: FlatDesign): string {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const island of d.holder?.outline ?? d.footprint) for (const [x, y] of island[0] ?? []) {
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  return [x0, x1, y0, y1].map((v) => v.toFixed(1)).join(',');
}

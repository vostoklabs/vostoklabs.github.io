import { designCanvas, el, type DesignBox, type DesignObject } from '@vostok/ui-kit';
import { bboxOf } from '@vostok/shapes';
import { buildLidItem } from './artwork';
import { boxOf, constrainBox, pillOf, placementFrom, type FaceView, type Placement } from './lid-box';
import { lidItemLabel, type LidItem } from './lid-items';

/*
  Lid design: the kit's design canvas as a see-through layer over the 3D box seen from the top.
  It draws no lid of its own, only the picked element's outline, corners, turn grip, the guides
  and the pill, and an invisible area over each element that takes a press. Everything else (the
  wheel, a drag on empty stage) reaches the 3D view under it. The app tells it where the lid's
  face is on the screen (`setView`), from the camera, every time that changes.

  Its millimetres are the face's, +y up, turns anticlockwise: the frame the element settings are
  in, so a box's centre is the element's offset and its turn is the element's rotate. The view
  owns no value: a drag reports where it is ('live') and once more when it is let go ('end').
*/

export interface LidScene {
  items: readonly LidItem[];
  selected: string | null;
  /** The lid's decorated face, mm: what an element is sized against and may not leave. */
  face: { width: number; height: number };
}

export interface LidViewOptions {
  /** The stage the layer lies over. */
  stage: HTMLElement;
  /** What is on the lid now; null for a box with no lid face. */
  scene(): LidScene | null;
  onSelect(id: string): void;
  /** A drag under way: the values it would set. */
  onLive(id: string, p: Placement): void;
  /** A drag let go, or a nudge: the edit. */
  onEdit(id: string, p: Placement): void;
  onDelete(id: string): void;
}

export interface LidView {
  root: HTMLElement;
  show(on: boolean): void;
  isShown(): boolean;
  /** True while an element is held by a drag. */
  dragging(): boolean;
  /** Take in what is on the lid again (async: a font may load). The newest call wins. */
  render(): Promise<void>;
  /** Pick an element on the layer; fires nothing. */
  select(id: string | null): void;
  /** Where the face is on the screen; null while it is not known (the handles go). */
  setView(view: FaceView | null): void;
  /** Hide the live drag ghost once the freshly built 3D mesh has landed. */
  clearGhost(): void;
}

interface GhostLayer {
  d: string;
  colour: string;
}

interface ItemMeasure {
  w: number;
  h: number;
  cx: number;
  cy: number;
  layers: GhostLayer[];
}

interface Entry {
  item: LidItem;
  box: DesignBox;
  measure: ItemMeasure;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

export function createLidView(opts: LidViewOptions): LidView {
  const root = el('div', { className: 'bg-lid-view' });
  root.hidden = true;
  let shown = false;
  let scene: LidScene | null = null;
  let currentView: FaceView | null = null;
  const entries = new Map<string, Entry>();
  /** The element a drag holds, as the drag found it: every box the drag proposes is read
   *  against this, whatever the state has become since. */
  let held: (Entry & { id: string }) | null = null;

  // Live 60 fps SVG ghost of the dragged element: moves/scales/rotates smoothly under the pointer
  // without waiting for 3D CSG, then hides once the drop's 3D mesh lands.
  const ghostSvg = document.createElementNS(SVG_NS, 'svg');
  ghostSvg.setAttribute('class', 'bg-lid-ghost');
  ghostSvg.setAttribute('aria-hidden', 'true');
  const ghostGroup = document.createElementNS(SVG_NS, 'g');
  ghostSvg.append(ghostGroup);
  let ghostItemId: string | null = null;

  const hideGhost = () => {
    ghostSvg.style.display = 'none';
    ghostItemId = null;
  };
  hideGhost();

  const updateGhost = (entry: Entry & { id: string }, box: DesignBox) => {
    if (!currentView || !entry.measure.layers.length) return;
    if (ghostItemId !== entry.id) {
      ghostItemId = entry.id;
      ghostGroup.replaceChildren();
      const { cx, cy, layers } = entry.measure;
      for (const layer of [...layers].reverse()) {
        const p = document.createElementNS(SVG_NS, 'path');
        p.setAttribute('d', layer.d);
        p.setAttribute('fill', layer.colour);
        p.setAttribute('fill-rule', 'evenodd');
        p.setAttribute('transform', `translate(${(-cx).toFixed(3)},${cy.toFixed(3)})`);
        ghostGroup.append(p);
      }
      ghostSvg.style.display = '';
    }
    const sx = (box.w / Math.max(1e-4, entry.measure.w)) * currentView.s;
    const sy = (box.h / Math.max(1e-4, entry.measure.h)) * currentView.s;
    const x = currentView.ox + box.cx * currentView.s;
    const y = currentView.oy - box.cy * currentView.s;
    ghostGroup.setAttribute(
      'transform',
      `translate(${x.toFixed(2)},${y.toFixed(2)}) rotate(${(-box.rotation).toFixed(2)}) scale(${sx.toFixed(4)},${sy.toFixed(4)})`,
    );
  };

  const startOf = (id: string): (Entry & { id: string }) | undefined => {
    if (held?.id !== id) {
      const e = entries.get(id);
      held = e ? { id, item: { ...e.item }, box: { ...e.box }, measure: e.measure } : null;
    }
    return held ?? undefined;
  };

  const canvas = designCanvas({
    label: 'Lid design',
    overlay: true,
    onSelect: (id) => {
      if (id) opts.onSelect(id);
    },
    onChange: (id, box, phase) => {
      const start = startOf(id);
      if (!start || !scene) return;
      const p = placementFrom(start.item, start.box, box, scene.face);
      updateGhost(start, box);
      if (phase === 'live') return opts.onLive(id, p);
      held = null;
      const e = entries.get(id);
      if (e) {
        e.item = { ...e.item, ...p };
        e.box = { ...box };
      }
      opts.onEdit(id, p);
    },
    constrain: (id, box) => {
      const start = startOf(id);
      return start && scene ? constrainBox(start.item, start.box, box, scene.face) : box;
    },
    pill: (id, box) => {
      const start = held?.id === id ? held : entries.get(id);
      return start && scene ? pillOf(start.item.kind, placementFrom(start.item, start.box, box, scene.face)) : null;
    },
    onDelete: (id) => opts.onDelete(id),
  });
  root.append(ghostSvg, canvas.root);
  opts.stage.append(root);

  // Each element's size unturned, from the shapes the build places, cached by what decides it.
  const identities = new WeakMap<object, number>();
  let nextIdentity = 0;
  const identity = (o: object) => {
    let n = identities.get(o);
    if (n === undefined) identities.set(o, (n = ++nextIdentity));
    return n;
  };
  const sizes = new Map<string, { key: string; size: Promise<ItemMeasure | null> }>();
  function sizeOfItem(item: LidItem, safeW: number, safeH: number) {
    const plain: LidItem = { ...item, rotate: 0, offsetX: 0, offsetY: 0 };
    const key = JSON.stringify([{ ...plain, id: '', layers: item.layers.map((l) => [l.colour, identity(l.shapes)]) }, safeW, safeH]);
    const known = sizes.get(item.id);
    if (known && known.key === key) return known.size;
    const size = buildLidItem(plain, safeW, safeH)
      .then((built): ItemMeasure | null => {
        const all = built?.layers.flatMap((l) => l.shapes) ?? [];
        if (!all.length || !built) return null;
        const b = bboxOf(all);
        const layers: GhostLayer[] = built.layers.map((l) => ({
          colour: l.colour,
          d: l.shapes
            .flat()
            .map((r) => `M${r.map(([x, y]) => `${x.toFixed(2)},${(-y).toFixed(2)}`).join('L')}Z`)
            .join(''),
        }));
        return { w: b.maxX - b.minX, h: b.maxY - b.minY, cx: (b.minX + b.maxX) / 2, cy: (b.minY + b.maxY) / 2, layers };
      })
      .catch(() => null);
    sizes.set(item.id, { key, size });
    return size;
  }

  let renders = 0;
  async function render() {
    const ticket = ++renders;
    const next = opts.scene();
    if (!next) {
      scene = null;
      entries.clear();
      hideGhost();
      canvas.setObjects([]);
      return;
    }
    const safeW = Math.max(4, next.face.width);
    const safeH = Math.max(4, next.face.height);
    const found = await Promise.all(next.items.map((it) => sizeOfItem(it, safeW, safeH)));
    // A drag under way keeps the boxes it started with; the edit it ends in renders again.
    if (ticket !== renders || held) return;
    for (const id of sizes.keys()) if (!next.items.some((i) => i.id === id)) sizes.delete(id);
    scene = next;
    entries.clear();
    const objects: DesignObject[] = [];
    next.items.forEach((item, i) => {
      const measure = found[i];
      if (!measure) return;
      const box = boxOf(item, measure);
      entries.set(item.id, { item: { ...item }, box, measure });
      objects.push({ id: item.id, label: lidItemLabel(item), box, resize: 'uniform', rotate: true, deletable: true });
    });
    canvas.setObjects(objects);
    canvas.select(next.selected !== null && entries.has(next.selected) ? next.selected : null);
  }

  let viewKnown = false;
  return {
    root,
    show(on) {
      if (on === shown) return;
      shown = on;
      root.hidden = !on || !viewKnown;
      held = null;
      hideGhost();
      if (on) void render();
    },
    isShown: () => shown,
    dragging: () => held !== null,
    render,
    select(id) {
      canvas.select(id !== null && entries.has(id) ? id : null);
    },
    setView(view) {
      currentView = view;
      viewKnown = !!view;
      root.hidden = !shown || !view;
      if (view) canvas.setView(view);
      else hideGhost();
    },
    clearGhost: hideGhost,
  };
}

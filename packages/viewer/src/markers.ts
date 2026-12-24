// Markers on the model: flat outlines (a circle, a hexagon, a rectangle) drawn over the parts at
// points of their plane, for things the model holds but does not show, such as a magnet sealed in
// it. They can be taken hold of and dragged across that plane.
//
// Neutral: it draws where it is told and reports where a drag has gone. What a marker stands for,
// and where it may go, is the app's, which moves it by calling `set` again.
//
// A press on a marker is claimed in the capture phase and stopped there, so neither the camera nor
// the part under it sees it. Every other press passes straight through and turns the model.
import * as THREE from 'three';
import { themeColorHex } from '@vostok/ui-kit';
import type { Viewer } from './index';

export interface MarkerSet {
  /** Where each marker stands, in the parts' own coordinates, and how it is turned, degrees. */
  at: readonly { x: number; y: number; turnDeg?: number }[];
  outline: 'circle' | 'hex' | 'rect';
  /** A circle's radius, or a hexagon's from its middle to a flat, mm. Also how near a press has
   *  to be, whatever the outline. */
  radius: number;
  /** A rectangle's width and height, mm. */
  size?: readonly [number, number];
  /** The plane they lie in: its height in the parts' coordinates. Default 0, the bottom. */
  z?: number;
  /** The marker drawn filled in, the one the app's own controls act on, if any. Only while they
   *  can be dragged. */
  active?: number;
  /** Drawn in the accent color, and dragged. Default false: a faint grey guide that every press
   *  goes through. */
  interactive?: boolean;
}

export type MarkerPhase = 'start' | 'move' | 'end';

/** A drag: where the marker stood when it was taken hold of, and where the pointer has it now. */
export interface MarkerDrag {
  from: [number, number];
  to: [number, number];
}

export interface MarkerOptions {
  /** A marker was pressed, dragged and let go of. A press with no drag is a start and an end. */
  onDrag?(index: number, drag: MarkerDrag, phase: MarkerPhase): void;
}

export interface Markers {
  /** Draw these markers in place of the ones there, or none (null). */
  set(markers: MarkerSet | null): void;
  /** Which marker is held, or null. */
  held(): number | null;
  dispose(): void;
}

/** The smallest a marker is to the pointer, mm: a 5 mm magnet can still be picked up. */
const REACH = 3.5;
const DEG = Math.PI / 180;

function outlineOf(m: MarkerSet, turnDeg: number): THREE.Vector2[] {
  let points: THREE.Vector2[];
  if (m.outline === 'rect') {
    const [w, h] = m.size ?? [2 * m.radius, 2 * m.radius];
    points = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => new THREE.Vector2((x! * w) / 2, (y! * h) / 2));
  } else {
    const n = m.outline === 'hex' ? 6 : 48;
    const r = m.outline === 'hex' ? m.radius / Math.cos(Math.PI / 6) : m.radius;
    points = Array.from({ length: n }, (_, i) => {
      const a = (2 * Math.PI * i) / n;
      return new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r);
    });
  }
  const middle = new THREE.Vector2();
  return points.map((p) => p.rotateAround(middle, turnDeg * DEG));
}

/** Markers on `viewer`'s stage. They follow the model as it is seated again on every rebuild. */
export function markers(viewer: Viewer, opts: MarkerOptions = {}): Markers {
  const dom = viewer.renderer.domElement;
  // Beside the model, not in it: the model's size is measured from what is in it.
  const group = new THREE.Group();
  viewer.scene.add(group);

  let shown: MarkerSet | null = null;
  let drag: { index: number; grab: [number, number]; from: [number, number]; to: [number, number] } | null = null;

  const follow = () => {
    group.position.copy(viewer.root.position);
    group.position.z += shown?.z ?? 0;
  };
  const stopFollowing = viewer.onPartsSet(follow);

  function clear() {
    for (const child of [...group.children]) {
      group.remove(child);
      const mesh = child as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }

  function draw() {
    clear();
    follow();
    viewer.requestFrame();
    if (!shown) return;
    const m = shown;
    m.at.forEach(({ x, y, turnDeg = 0 }, i) => {
      const active = !!m.interactive && i === m.active;
      const color = m.interactive ? themeColorHex('--accent', 0x3b82f6) : 0x9aa3b2;
      const line = outlineOf(m, turnDeg);
      // The line is drawn inside the outline, so the marker is as big as what it stands for.
      const inner = line.map((p) => p.clone().multiplyScalar(1 - Math.min(0.4, 0.35 / Math.max(p.length(), 0.01))));
      const band = new THREE.Shape(line);
      band.holes.push(new THREE.Path(inner));
      const add = (shape: THREE.Shape, opacity: number, order: number) => {
        const mesh = new THREE.Mesh(
          new THREE.ShapeGeometry(shape),
          // Over the model from either side: what it marks is on the back, or sealed inside.
          new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthTest: false, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
        );
        mesh.position.set(x, y, 0);
        mesh.renderOrder = order;
        group.add(mesh);
      };
      add(new THREE.Shape(line), active ? 0.4 : 0.12, 997);
      add(band, m.interactive ? 1 : 0.5, 998);
    });
  }

  /** The pointer on the markers' plane, in the parts' coordinates. */
  const planeAt = (e: PointerEvent): [number, number] | null => {
    const p = viewer.pickOnPlane(e.clientX, e.clientY, shown?.z ?? 0);
    return p && [p[0], p[1]];
  };
  /** The nearest marker the pointer is on. */
  function markerAt(e: PointerEvent): number | null {
    const p = shown?.interactive ? planeAt(e) : null;
    if (!p) return null;
    let best: number | null = null;
    let least = Math.max(shown!.radius, REACH);
    shown!.at.forEach(({ x, y }, i) => {
      const away = Math.hypot(p[0] - x, p[1] - y);
      if (away > least) return;
      best = i;
      least = away;
    });
    return best;
  }

  const report = (phase: MarkerPhase) => opts.onDrag?.(drag!.index, { from: [...drag!.from], to: [...drag!.to] }, phase);

  const onDown = (e: PointerEvent) => {
    if (e.button !== 0 || drag) return;
    const index = markerAt(e);
    const grab = index === null ? null : planeAt(e);
    if (index === null || !grab) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    dom.setPointerCapture?.(e.pointerId);
    dom.style.cursor = 'grabbing';
    const { x, y } = shown!.at[index]!;
    drag = { index, grab, from: [x, y], to: [x, y] };
    report('start');
  };
  let over = false;
  const onMove = (e: PointerEvent) => {
    if (drag) {
      e.stopImmediatePropagation();
      const p = planeAt(e);
      // Off the edge of the plane, level with the eye, there is nowhere to put it.
      if (!p) return;
      drag.to = [drag.from[0] + p[0] - drag.grab[0], drag.from[1] + p[1] - drag.grab[1]];
      report('move');
      return;
    }
    const on = e.buttons === 0 && markerAt(e) !== null;
    if (on) {
      // The marker is what a press would take, so the part under it does not light up.
      e.stopImmediatePropagation();
      if (!over) viewer.clearHighlight();
      dom.style.cursor = 'grab';
    } else if (over) dom.style.cursor = '';
    over = on;
  };
  const onUp = (e: PointerEvent) => {
    if (!drag) return;
    e.stopImmediatePropagation();
    dom.releasePointerCapture?.(e.pointerId);
    dom.style.cursor = '';
    over = false;
    // Let go before it is reported, so the app may draw what the drag came to.
    const { index, from, to } = drag;
    drag = null;
    opts.onDrag?.(index, { from, to }, 'end');
  };
  const capture = { capture: true } as const;
  dom.addEventListener('pointerdown', onDown, capture);
  dom.addEventListener('pointermove', onMove, capture);
  dom.addEventListener('pointerup', onUp, capture);
  dom.addEventListener('pointercancel', onUp, capture);

  return {
    set(next) {
      shown = next;
      draw();
    },
    held: () => drag?.index ?? null,
    dispose() {
      stopFollowing();
      dom.removeEventListener('pointerdown', onDown, capture);
      dom.removeEventListener('pointermove', onMove, capture);
      dom.removeEventListener('pointerup', onUp, capture);
      dom.removeEventListener('pointercancel', onUp, capture);
      drag = null;
      clear();
      group.removeFromParent();
    },
  };
}

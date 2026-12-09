// Size arrows: a box's width, depth and height drawn over the 3D view as dimension lines, the way a
// drawing shows them. Each runs along an edge on the camera's side, so they read from any angle,
// and one seen end on is left out. They are drawn in an SVG over the canvas, never into it, so no
// picture taken of the stage carries them. Each line is the kit's `dimensionLine`, styled by the kit
// (`.vl-size-arrows`, patterns.css).
import * as THREE from 'three';
import { dimensionLine } from '@vostok/ui-kit';
import type { Viewer } from './index';

type V3 = [number, number, number];

export interface SizeBox {
  /** The box's corners in the parts' own coordinates, mm. */
  min: V3;
  max: V3;
  /** What each arrow says, in the customer's unit: the width (x), the depth (y), the height (z).
   *  An axis with no words has no arrow. */
  labels: { x?: string; y?: string; z?: string };
  /** A column-major 4 x 4 from the frame `min` and `max` are in to the parts' coordinates: for a box
   *  turned as a whole, its sizes drawn along its own edges. Default: they are the parts' own. */
  matrix?: readonly number[];
  /** Each arrow's words can be pressed, or reached by Tab and Enter: called with which and the
   *  point its words sit on, px from the stage's top left. Default: a picture and nothing else, out
   *  of the way of every press. */
  onPress?(axis: 'x' | 'y' | 'z', at: readonly [number, number]): void;
  /** Arrows that say a size and take no press, while the others do. Default: none. */
  readOnly?: readonly ('x' | 'y' | 'z')[];
  /** The shortest arrow to draw, px: shorter is taken as seen end on, and left out. Default 36. */
  shortest?: number;
}

export interface SizeArrows {
  /** Draw the arrows round `box`, or fade them out (null). */
  set(box: SizeBox | null): void;
  /** Stop following the camera and take the drawing off the stage. */
  dispose(): void;
}

const NS = 'http://www.w3.org/2000/svg';
const AXES = ['x', 'y', 'z'] as const;
/** An arrow drawn shorter than this, px, is seen end on: it is left out. */
const SHORTEST = 36;
/** About how wide one character of a label is, and how tall a label is, px (the kit's small size). */
const CHAR_PX = 7;
const LABEL_H = 16;
/** Where along its line a label may sit, best first: words beside each other slide apart. */
const SLOTS = [0.5, 0.65, 0.35, 0.8, 0.2] as const;

type Pt = readonly [number, number];
interface Placed { a: Pt; b: Pt; words: string; labelAt?: number }
const pointAt = (p: Placed, t: number): Pt => [p.a[0] + t * (p.b[0] - p.a[0]), p.a[1] + t * (p.b[1] - p.a[1])];
const meet = (a: Pt, wa: number, b: Pt, wb: number) => Math.abs(a[0] - b[0]) < (wa + wb) / 2 + CHAR_PX && Math.abs(a[1] - b[1]) < LABEL_H;

/** Slide each label along its own line, clear of the ones before it. Left in the middle when no
 *  place along the line is clear. */
export function placeLabels(lines: Placed[]) {
  lines.forEach((p, i) => {
    const before = lines.slice(0, i);
    const free = SLOTS.find((t) => !before.some((q) => meet(pointAt(p, t), p.words.length * CHAR_PX, pointAt(q, q.labelAt ?? 0.5), q.words.length * CHAR_PX)));
    if (free !== undefined && free !== 0.5) p.labelAt = free;
  });
}

/** Size arrows on `viewer`'s stage, drawn in the element its canvas sits in unless told another. */
export function sizeArrows(viewer: Viewer, host: HTMLElement | null = viewer.renderer.domElement.parentElement): SizeArrows {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'vl-size-arrows vl-size-arrows--hidden');
  // The status line says the size in words; this is the picture of it.
  svg.setAttribute('aria-hidden', 'true');
  const dims = AXES.map((axis) => ({ axis, line: dimensionLine(svg) }));
  host?.appendChild(svg);

  let box: SizeBox | null = null;
  /** What the drawing on the stage was made from: the same camera, stage and box draw nothing new. */
  let drawn = '';
  const v = new THREE.Vector3();
  /** The box's own frame to the parts', and back: identity unless it was given one. */
  const toParts = new THREE.Matrix4();
  const toBox = new THREE.Matrix4();

  /** A point in the box's frame on the stage, px from its top left; null behind the camera. */
  function onStage(p: V3, w: number, h: number): [number, number] | null {
    v.set(p[0], p[1], p[2]).applyMatrix4(toParts);
    viewer.root.localToWorld(v);
    v.project(viewer.camera);
    if (!(v.z > -1 && v.z < 1)) return null;
    return [((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h];
  }

  function draw() {
    if (!box || !host) return;
    const w = host.clientWidth;
    const h = host.clientHeight;
    viewer.camera.updateMatrixWorld();
    viewer.root.updateMatrixWorld();
    const key = `${w}×${h} ${viewer.camera.matrixWorld.elements.join(',')} ${viewer.root.matrixWorld.elements.join(',')}`;
    if (key === drawn) return;
    drawn = key;

    const [x0, y0, z0] = box.min;
    const [x1, y1, z1] = box.max;
    const eye = viewer.root.worldToLocal(viewer.camera.position.clone()).applyMatrix4(toBox);
    // The sides facing the camera: the width runs along the near long side, the depth along the
    // near short side, and the height stands at the far end of the near long side, beside it.
    const sx = eye.x < (x0 + x1) / 2 ? -1 : 1;
    const sy = eye.y < (y0 + y1) / 2 ? -1 : 1;
    const yN = sy < 0 ? y0 : y1;
    const xN = sx < 0 ? x0 : x1;
    const xF = sx < 0 ? x1 : x0;
    // Clear of the box by a share of its size, so the drawing looks the same at every size.
    const off = Math.max(3, 0.08 * Math.max(x1 - x0, y1 - y0, z1 - z0));
    const from = 0.25 * off;
    const past = 1.3 * off;
    const plans: Record<(typeof AXES)[number], { a: V3; b: V3; ext: [V3, V3][] }> = {
      x: {
        a: [x0, yN + sy * off, z0],
        b: [x1, yN + sy * off, z0],
        ext: [x0, x1].map((x) => [[x, yN + sy * from, z0], [x, yN + sy * past, z0]] as [V3, V3]),
      },
      y: {
        a: [xN + sx * off, y0, z0],
        b: [xN + sx * off, y1, z0],
        ext: [y0, y1].map((y) => [[xN + sx * from, y, z0], [xN + sx * past, y, z0]] as [V3, V3]),
      },
      z: {
        a: [xF - sx * off, yN, z0],
        b: [xF - sx * off, yN, z1],
        ext: [z0, z1].map((z) => [[xF - sx * from, yN, z], [xF - sx * past, yN, z]] as [V3, V3]),
      },
    };

    const shortest = box.shortest ?? SHORTEST;
    const drawnNow = dims.map((d) => {
      const plan = plans[d.axis];
      const a = onStage(plan.a, w, h);
      const b = onStage(plan.b, w, h);
      const ext = plan.ext.map(([p, q]) => [onStage(p, w, h), onStage(q, w, h)] as const);
      const len = a && b ? Math.hypot(b[0] - a[0], b[1] - a[1]) : 0;
      const words = box!.labels[d.axis];
      const shown = words !== undefined && !!a && !!b && len >= shortest && ext.every(([p, q]) => p && q);
      return { d, spec: shown && a && b ? { a, b, ext: ext as [[number, number], [number, number]][], words } as Placed & { ext: [[number, number], [number, number]][] } : null };
    });
    placeLabels(drawnNow.flatMap((x) => (x.spec ? [x.spec] : [])));
    const press = box.onPress;
    for (const { d, spec } of drawnNow) {
      d.line.set(
        spec
          ? {
              a: spec.a,
              b: spec.b,
              ext: spec.ext,
              label: spec.words,
              ...(spec.labelAt !== undefined ? { labelAt: spec.labelAt } : {}),
              ...(press && !box!.readOnly?.includes(d.axis) ? { onPress: (at: readonly [number, number]) => press(d.axis, at) } : {}),
            }
          : null,
      );
    }
  }

  const stop = viewer.onFrame(draw);
  return {
    set(next) {
      box = next;
      drawn = '';
      if (next?.matrix) {
        toParts.fromArray(next.matrix as number[]);
        toBox.copy(toParts).invert();
      } else {
        toParts.identity();
        toBox.identity();
      }
      // Pressable sizes are controls; a picture of them is for the eye only.
      svg.setAttribute('aria-hidden', next?.onPress ? 'false' : 'true');
      draw();
      svg.setAttribute('class', next ? 'vl-size-arrows' : 'vl-size-arrows vl-size-arrows--hidden');
    },
    dispose() {
      stop();
      svg.remove();
    },
  };
}

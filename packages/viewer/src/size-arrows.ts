// Size arrows: a box's width, depth and height drawn over the 3D view as dimension lines, the way a
// drawing shows them. Each runs along an edge on the camera's side, so they read from any angle,
// and one seen end on is left out. They are drawn in an SVG over the canvas, never into it, so no
// picture taken of the stage carries them. The kit styles them (`.vl-size-arrows`, patterns.css).
import * as THREE from 'three';
import type { Viewer } from './index';

type V3 = [number, number, number];

export interface SizeBox {
  /** The box's corners in the parts' own coordinates, mm. */
  min: V3;
  max: V3;
  /** What each arrow says, in the customer's unit: the width (x), the depth (y), the height (z). */
  labels: { x: string; y: string; z: string };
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
/** An arrowhead's length and half its width, px. */
const HEAD = 7;
const HEAD_HALF = 3;

/** Size arrows on `viewer`'s stage, drawn in the element its canvas sits in unless told another. */
export function sizeArrows(viewer: Viewer, host: HTMLElement | null = viewer.renderer.domElement.parentElement): SizeArrows {
  const svg = document.createElementNS(NS, 'svg');
  const make = (tag: string, cls: string, parent: Element) => {
    const e = document.createElementNS(NS, tag);
    e.setAttribute('class', cls);
    parent.appendChild(e);
    return e;
  };
  svg.setAttribute('class', 'vl-size-arrows vl-size-arrows--hidden');
  // The status line says the size in words; this is the picture of it.
  svg.setAttribute('aria-hidden', 'true');
  const dims = AXES.map((axis) => {
    const g = make('g', 'vl-size-arrows__dim', svg);
    return {
      axis,
      g,
      ext: [make('line', 'vl-size-arrows__ext', g), make('line', 'vl-size-arrows__ext', g)] as const,
      line: make('line', 'vl-size-arrows__line', g),
      head: make('path', 'vl-size-arrows__head', g),
      label: make('text', 'vl-size-arrows__label', g),
    };
  });
  host?.appendChild(svg);

  let box: SizeBox | null = null;
  /** What the drawing on the stage was made from: the same camera, stage and box draw nothing new. */
  let drawn = '';
  const v = new THREE.Vector3();
  const f = (n: number) => n.toFixed(1);

  /** A point in the parts' coordinates on the stage, px from its top left; null behind the camera. */
  function onStage(p: V3, w: number, h: number): [number, number] | null {
    v.set(p[0], p[1], p[2]);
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
    const eye = viewer.root.worldToLocal(viewer.camera.position.clone());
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

    for (const d of dims) {
      const plan = plans[d.axis];
      const a = onStage(plan.a, w, h);
      const b = onStage(plan.b, w, h);
      const ext = plan.ext.map(([p, q]) => [onStage(p, w, h), onStage(q, w, h)] as const);
      const len = a && b ? Math.hypot(b[0] - a[0], b[1] - a[1]) : 0;
      const shown = !!a && !!b && len >= SHORTEST && ext.every(([p, q]) => p && q);
      d.g.setAttribute('class', shown ? 'vl-size-arrows__dim' : 'vl-size-arrows__dim vl-size-arrows__dim--off');
      if (!shown || !a || !b) continue;
      ext.forEach(([p, q], i) => {
        const line = d.ext[i]!;
        line.setAttribute('x1', f(p![0]));
        line.setAttribute('y1', f(p![1]));
        line.setAttribute('x2', f(q![0]));
        line.setAttribute('y2', f(q![1]));
      });
      d.line.setAttribute('x1', f(a[0]));
      d.line.setAttribute('y1', f(a[1]));
      d.line.setAttribute('x2', f(b[0]));
      d.line.setAttribute('y2', f(b[1]));
      // Both heads point out, to the extension lines.
      const ux = (b[0] - a[0]) / len;
      const uy = (b[1] - a[1]) / len;
      const head = (p: [number, number], s: number) => {
        const bx = p[0] + s * ux * HEAD;
        const by = p[1] + s * uy * HEAD;
        return `M${f(p[0])} ${f(p[1])}L${f(bx - uy * HEAD_HALF)} ${f(by + ux * HEAD_HALF)}L${f(bx + uy * HEAD_HALF)} ${f(by - ux * HEAD_HALF)}Z`;
      };
      d.head.setAttribute('d', head(a, 1) + head(b, -1));
      d.label.setAttribute('x', f((a[0] + b[0]) / 2));
      d.label.setAttribute('y', f((a[1] + b[1]) / 2));
    }
  }

  const stop = viewer.onFrame(draw);
  return {
    set(next) {
      box = next;
      drawn = '';
      if (next) for (const d of dims) d.label.textContent = next.labels[d.axis];
      draw();
      svg.setAttribute('class', next ? 'vl-size-arrows' : 'vl-size-arrows vl-size-arrows--hidden');
    },
    dispose() {
      stop();
      svg.remove();
    },
  };
}

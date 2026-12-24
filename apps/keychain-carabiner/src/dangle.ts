import type { ChainInfo } from './types';

/*
  The dangle: the chain swings in the hanging preview.

  A row of point masses hung from the hook's pivot, one per chain element, stepped with Verlet
  integration and stiff distance constraints. Each element is then posed to point from its node to
  the next. Turning the camera shakes it. When it comes to rest the loop stops, so an idle tab
  costs nothing. Preview only: nothing here touches the geometry or the export.
*/

/** What the dangle needs of the viewer. */
interface DangleViewer {
  camera: { position: { x: number; y: number } };
  setPartPose(index: number, position: [number, number, number], rotationY: number): void;
}

interface Node { x: number; z: number; px: number; pz: number }

/** Gravity in mm per frame², well below real, so a 15 mm link swings like a keychain and not a blur. */
const GRAVITY = 0.35;
const DAMPING = 0.975;

export interface Dangle {
  /** Hang this chain, or nothing (null): after every rebuild and every change of view. */
  reset(chain: ChainInfo | null): void;
  /** The camera may have moved: start stepping again. */
  wake(): void;
}

export function dangle(viewer: DangleViewer): Dangle {
  let chain: ChainInfo | null = null;
  let nodes: Node[] = [];
  /** Where each node hangs at rest, for carrying motion across a rebuild. */
  let rest: [number, number][] = [];
  let lengths: number[] = [];
  let raf = 0;
  /** The camera's angle round the vertical axis last frame: turning it is what shakes the chain. */
  let lastAzimuth: number | null = null;

  function reset(next: ChainInfo | null) {
    cancelAnimationFrame(raf);
    raf = 0;
    const oldNodes = nodes;
    const oldRest = rest;
    chain = next;
    nodes = [];
    rest = [];
    lengths = [];
    lastAzimuth = null;
    if (!chain) return;
    // Node 0 is where the first element actually hangs, the contact point under the hook's ring,
    // not the ring's centre, or every pose carries the difference as a resting offset.
    const pts = [chain.elements[0]!.top, ...chain.elements.map((e) => e.bottom)];
    rest = pts.map((p) => [p[0], p[2]]);
    for (let i = 1; i < pts.length; i++) lengths.push(Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![2] - pts[i - 1]![2]));
    if (oldNodes.length === pts.length) {
      // The same chain, rebuilt for a slider: each node's swing carries over to its new rest point,
      // rather than the whole chain dropping in again on every tick.
      nodes = pts.map((p, i) => {
        const o = oldNodes[i]!, r = oldRest[i]!;
        return { x: p[0] + (o.x - r[0]), z: p[2] + (o.z - r[1]), px: p[0] + (o.px - r[0]), pz: p[2] + (o.pz - r[1]) };
      });
    } else {
      // A new chain drops in with a little swing.
      nodes = pts.map((p, i) => ({ x: p[0], z: p[2], px: p[0] - 0.4 * i, pz: p[2] }));
    }
    wake();
  }

  function wake() {
    if (!raf && chain) raf = requestAnimationFrame(step);
  }

  function step() {
    raf = 0;
    if (!chain) return;

    // A sideways kick from how far the camera swung round the vertical axis since last frame. Angle,
    // not position, so zooming in does not kick it.
    const azimuth = Math.atan2(viewer.camera.position.y, viewer.camera.position.x);
    let kick = 0;
    if (lastAzimuth !== null) {
      const d = azimuth - lastAzimuth;
      kick = Math.max(-1.2, Math.min(1.2, -Math.atan2(Math.sin(d), Math.cos(d)) * 12));
    }
    lastAzimuth = azimuth;

    let energy = 0;
    for (const n of nodes.slice(1)) {
      const vx = (n.x - n.px) * DAMPING + kick;
      const vz = (n.z - n.pz) * DAMPING;
      n.px = n.x;
      n.pz = n.z;
      n.x += vx;
      n.z += vz - GRAVITY;
      energy += vx * vx + vz * vz;
    }
    const root = nodes[0]!;
    [root.x, , root.z] = chain.elements[0]!.top;
    for (let iter = 0; iter < 6; iter++) {
      for (let i = 1; i < nodes.length; i++) {
        const a = nodes[i - 1]!, b = nodes[i]!;
        const dx = b.x - a.x, dz = b.z - a.z;
        const d = Math.hypot(dx, dz) || 1e-6;
        const diff = (d - lengths[i - 1]!) / d;
        // The root does not move, so the first link's whole correction goes to its far end.
        const share = i === 1 ? 0 : 0.5;
        a.x += dx * diff * share;
        a.z += dz * diff * share;
        b.x -= dx * diff * (1 - share);
        b.z -= dz * diff * (1 - share);
      }
    }

    // Each element points from its node to the next: a rotation about Y through its top, so its rest
    // top lands on the node above it.
    chain.elements.forEach((e, i) => {
      const a = nodes[i]!, b = nodes[i + 1]!;
      const angle = Math.atan2(-(b.x - a.x), -(b.z - a.z));
      const c = Math.cos(angle), s = Math.sin(angle);
      const [tx, , tz] = e.top;
      for (const part of e.parts) viewer.setPartPose(part, [a.x - (tx * c + tz * s), 0, a.z - (tz * c - tx * s)], angle);
    });

    // At rest means still AND hanging straight: the speed alone is also zero at the top of a swing.
    const lean = Math.max(...nodes.map((n) => Math.abs(n.x - root.x)));
    if (energy < 2e-5 && Math.abs(kick) < 1e-4 && lean < 0.05) return;
    raf = requestAnimationFrame(step);
  }

  return { reset, wake };
}

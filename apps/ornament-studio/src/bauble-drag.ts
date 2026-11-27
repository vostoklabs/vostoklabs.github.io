// Moving the words, an added text or a symbol with the mouse (or one finger) on the 3D bauble.
//
// A press on one of them picks it up instead of turning the camera; a press anywhere else still
// orbits. While it is held the item follows the pointer round the body and up and down it: its
// Around and Up / down change by how far the point under the pointer has moved, measured on the
// body's own outline (the angle round the axis, the length along the surface), from where it was
// picked up. Past the body's edge the item stops at the edge, where it can be seen. One drag is
// one undo step; the app's build loop builds coarse while it moves and in full once it rests.
//
// The maths is plain numbers (the node test runs it); `baubleDrag` wires it to the stage. It reads
// the pointer's ray from the viewer (`pickRay`) and holds the orbit with `setOrbitEnabled`.
import type { BodyOutline } from '@vostok/turned';
import type { Prepared } from './prepare';

type V3 = [number, number, number];

/** What can be picked up on a bauble: the block of words, an added text, a symbol (by its index
 *  in the settings). */
export type DragItem = { kind: 'words' } | { kind: 'text'; index: number } | { kind: 'symbol'; index: number };

/** Where an item is, as its settings say it: degrees round, mm up the surface. */
export interface DragPlace {
  around: number;
  upDown: number;
}

/** A point on the body: radians round the axis (from +x, anticlockwise from above) and mm along the
 *  outline from the foot edge, as the wrap core measures them; `hit` false when the pointer was
 *  past the body's edge and this is the nearest point of it. */
export interface SurfacePoint {
  theta: number;
  s: number;
  hit: boolean;
}

/** The outline as the drag reads it: every half millimetre of it, with its length so far. */
interface Profile {
  r: Float64Array;
  z: Float64Array;
  s: Float64Array;
  zMin: number;
  zMax: number;
  rMax: number;
}

const profiles = new WeakMap<BodyOutline, Profile>();

/** The outline, every `STEP` mm along it (its own fine sampling would cost a pointer move dear),
 *  each point with its length along the whole outline, as the wrap core counts it. */
const STEP = 0.5;
function profileOf(o: BodyOutline): Profile {
  const hit = profiles.get(o);
  if (hit) return hit;
  const r: number[] = [];
  const z: number[] = [];
  const s: number[] = [];
  let at = 0;
  let kept = -Infinity;
  o.outer.forEach((p, i) => {
    if (i) at += Math.hypot(p.r - o.outer[i - 1]!.r, p.z - o.outer[i - 1]!.z);
    if (at - kept >= STEP || i === o.outer.length - 1) {
      r.push(p.r);
      z.push(p.z);
      s.push(at);
      kept = at;
    }
  });
  const p: Profile = { r: Float64Array.from(r), z: Float64Array.from(z), s: Float64Array.from(s), zMin: Math.min(...z), zMax: Math.max(...z), rMax: Math.max(...r) };
  profiles.set(o, p);
  return p;
}

/** The body's widest radius at height z (null above or below it). */
function radiusAt(p: Profile, z: number): number | null {
  let best: number | null = null;
  for (let i = 1; i < p.r.length; i++) {
    const z0 = p.z[i - 1]!;
    const z1 = p.z[i]!;
    if ((z < z0 && z < z1) || (z > z0 && z > z1)) continue;
    const t = z1 === z0 ? 1 : (z - z0) / (z1 - z0);
    const r = p.r[i - 1]! + (p.r[i]! - p.r[i - 1]!) * t;
    if (best === null || r > best) best = r;
  }
  return best;
}

/** The point of the outline nearest (rho, z): its length along the outline, and how far off. */
function nearestOnOutline(p: Profile, rho: number, z: number): { s: number; d: number } {
  let best = { s: 0, d: Infinity };
  for (let i = 1; i < p.r.length; i++) {
    const ar = p.r[i - 1]!, az = p.z[i - 1]!;
    const br = p.r[i]!, bz = p.z[i]!;
    const ur = br - ar, uz = bz - az;
    const l2 = ur * ur + uz * uz;
    const t = l2 > 0 ? Math.min(1, Math.max(0, ((rho - ar) * ur + (z - az) * uz) / l2)) : 0;
    const d = Math.hypot(ar + ur * t - rho, az + uz * t - z);
    if (d < best.d) best = { s: p.s[i - 1]! + (p.s[i]! - p.s[i - 1]!) * t, d };
  }
  return best;
}

/**
 * Where a ray (from `origin`, along `direction` of length 1, in the body's frame: its axis on z, its
 * foot edge at z = 0) first meets the smooth body, as the outline turned about the axis: the relief
 * and the letters stand within a few millimetres of it. A ray that passes the body by gives the
 * point of the body it passes nearest, so a drag carried past the edge holds the item there.
 */
export function surfaceAt(o: BodyOutline, origin: V3, direction: V3): SurfacePoint {
  const p = profileOf(o);
  const [ox, oy, oz] = origin;
  const [dx, dy, dz] = direction;
  // Along the ray across the body's bounding sphere.
  const cz = (p.zMin + p.zMax) / 2;
  const reach = Math.hypot(p.rMax, (p.zMax - p.zMin) / 2) + 2;
  const tc = -ox * dx - oy * dy + (cz - oz) * dz;
  const t0 = tc - reach;
  const t1 = tc + reach;
  const at = (t: number) => {
    const x = ox + t * dx;
    const y = oy + t * dy;
    const z = oz + t * dz;
    return { x, y, z, rho: Math.hypot(x, y) };
  };
  const inside = (t: number) => {
    const q = at(t);
    const r = radiusAt(p, q.z);
    return r !== null && q.rho <= r;
  };
  const N = 160;
  const dt = (t1 - t0) / N;
  for (let i = 0; i <= N; i++) {
    const t = t0 + i * dt;
    if (!inside(t)) continue;
    // Where the ray goes in: between the last step outside and this one.
    let lo = Math.max(t0, t - dt);
    let hi = t;
    if (i > 0)
      for (let k = 0; k < 24; k++) {
        const mid = (lo + hi) / 2;
        if (inside(mid)) hi = mid;
        else lo = mid;
      }
    const q = at(hi);
    return { theta: Math.atan2(q.y, q.x), s: nearestOnOutline(p, q.rho, q.z).s, hit: true };
  }
  // Past the edge: the step nearest the outline, then closer in between its neighbours.
  const off = (t: number) => {
    const q = at(t);
    return nearestOnOutline(p, q.rho, q.z).d;
  };
  let best = t0;
  let bestD = Infinity;
  for (let i = 0; i <= N; i++) {
    const t = t0 + i * dt;
    const d = off(t);
    if (d < bestD) {
      bestD = d;
      best = t;
    }
  }
  let lo = best - dt;
  let hi = best + dt;
  for (let k = 0; k < 30; k++) {
    const a = lo + (hi - lo) / 3;
    const b = hi - (hi - lo) / 3;
    if (off(a) < off(b)) hi = b;
    else lo = a;
  }
  const q = at((lo + hi) / 2);
  return { theta: Math.atan2(q.y, q.x), s: nearestOnOutline(p, q.rho, q.z).s, hit: false };
}

/** An angle in (-π, π]. */
const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** How far past an item's ink a press still picks it up, mm. */
const GRAB = 2;

interface Box {
  theta: number;
  half: number;
  s0: number;
  s1: number;
  rho: number;
}

/** Whether (theta, s) is on a box, `GRAB` mm round it, and how far from its middle (0 to 1). */
function on(b: Box, theta: number, s: number): number | null {
  const da = Math.abs(wrapAngle(theta - b.theta));
  const half = b.half + GRAB / b.rho;
  if (da > half || s < b.s0 - GRAB || s > b.s1 + GRAB) return null;
  return Math.max(da / half, Math.abs(s - (b.s0 + b.s1) / 2) / ((b.s1 - b.s0) / 2 + GRAB));
}

/** The boxes each item covers on the body, as laid out on screen: the words as one block, between
 *  their lines too; a text; each copy of a symbol. */
function boxesOf(prep: Prepared): { item: DragItem; box: Box; band: [number, number] }[] {
  const out: { item: DragItem; box: Box; band: [number, number] }[] = [];
  for (const t of prep.texts) {
    const l = t.layout.lines[0];
    if (l) out.push({ item: { kind: 'text', index: t.index }, box: { theta: l.theta, half: l.halfAngle, s0: l.s0, s1: l.s1, rho: l.rho }, band: t.layout.band });
  }
  for (const sym of prep.symbols) {
    const l = sym.layout.lines[0];
    if (l) for (const turn of sym.turns) out.push({ item: { kind: 'symbol', index: sym.index }, box: { theta: l.theta + (turn * Math.PI) / 180, half: l.halfAngle, s0: l.s0, s1: l.s1, rho: l.rho }, band: sym.layout.band });
  }
  const w = prep.layout;
  if (w?.lines.length) {
    const l = w.lines;
    out.push({
      item: { kind: 'words' },
      box: { theta: l[0]!.theta, half: Math.max(...l.map((x) => x.halfAngle)), s0: Math.min(...l.map((x) => x.s0)), s1: Math.max(...l.map((x) => x.s1)), rho: Math.min(...l.map((x) => x.rho)) },
      band: w.band,
    });
  }
  return out;
}

/** The item under a point of the body, the nearest its middle when two reach it (a text or a symbol
 *  before the words they sit beside), or null. */
export function itemAt(prep: Prepared, theta: number, s: number): DragItem | null {
  let best: { item: DragItem; k: number } | null = null;
  for (const { item, box } of boxesOf(prep)) {
    const k = on(box, theta, s);
    if (k === null) continue;
    const near = item.kind === 'words' ? k + 0.5 : k;
    if (!best || near < best.k) best = { item, k: near };
  }
  return best?.item ?? null;
}

/** How far up and down an item can go and stay on its printable band, mm from where it is. */
export function upDownRoom(prep: Prepared, item: DragItem): [number, number] {
  const mine = boxesOf(prep).filter((b) => b.item.kind === item.kind && (item.kind === 'words' || ('index' in b.item && 'index' in item && b.item.index === item.index)));
  if (!mine.length) return [-Infinity, Infinity];
  const { box, band } = mine[0]!;
  return [Math.min(0, band[0] - box.s0), Math.max(0, band[1] - box.s1)];
}

/** An item's Up / down as it is built: its setting, held to its band (a setting past the band's end
 *  puts it at the end). A drag starts from here, so it never has a stretch that moves nothing. */
export function builtUpDown(prep: Prepared, item: DragItem): number | null {
  if (item.kind === 'words') return prep.layout?.lines.length ? prep.layout.upDown : null;
  const laid = item.kind === 'text' ? prep.texts.find((t) => t.index === item.index) : prep.symbols.find((x) => x.index === item.index);
  return laid ? laid.layout.upDown : null;
}

/** Where an item goes when the point that picked it up has moved by `dTheta` radians round and
 *  `dS` mm up: its Around turned back into −180…180, its Up / down kept on its band (`room`) and
 *  to the rows' range, both on the rows' steps. */
export function dragged(from: DragPlace, dTheta: number, dS: number, room: [number, number]): DragPlace {
  const deg = from.around + (dTheta * 180) / Math.PI;
  const around = Math.round(((((deg + 180) % 360) + 360) % 360) - 180);
  const up = from.upDown + Math.min(room[1], Math.max(room[0], dS));
  const upDown = Math.round(Math.min(30, Math.max(-30, up)) * 2) / 2;
  return { around: around === -180 ? 180 : around, upDown: upDown + 0 };
}

export interface BaubleDragOptions {
  /** What the viewer draws in: presses are caught here on their way down to the canvas. */
  surface: HTMLElement;
  viewer: {
    pickRay(clientX: number, clientY: number): { origin: V3; direction: V3 };
    setOrbitEnabled(on: boolean): void;
  };
  /** The bauble on screen, laid out as the model shows it, in the frame it hangs in; or null while
   *  nothing on it can be dragged (another kind, the 2D view, the Plates view). */
  prepared(): Prepared | null;
  /** Where an item is now, by its settings; null when it is gone. */
  placeOf(item: DragItem): DragPlace | null;
  /** A drag starts: the undo step so far is closed. */
  start(item: DragItem): void;
  /** The item is now here. */
  move(item: DragItem, at: DragPlace): void;
  /** Let go: `moved` false for a press that moved nothing. */
  end(item: DragItem, moved: boolean): void;
}

/**
 * The stage's drag. Hovering an item shows the grab cursor (`is-over-item` on the surface); while
 * one is held the surface carries `is-dragging`, the camera stays where it is, and the pointer is
 * the drag's alone. Returns a function that takes it off the stage.
 */
export function baubleDrag(o: BaubleDragOptions): () => void {
  let drag: {
    item: DragItem;
    pointer: number;
    prep: Prepared;
    from: DragPlace;
    at: DragPlace;
    theta: number;
    turned: number;
    s0: number;
    room: [number, number];
    moved: boolean;
  } | null = null;

  const pointAt = (prep: Prepared, e: PointerEvent) => {
    const ray = o.viewer.pickRay(e.clientX, e.clientY);
    return surfaceAt(prep.outline, ray.origin, ray.direction);
  };
  const itemUnder = (e: PointerEvent): { item: DragItem; prep: Prepared; point: SurfacePoint } | null => {
    const prep = o.prepared();
    if (!prep) return null;
    const point = pointAt(prep, e);
    if (!point.hit) return null;
    const item = itemAt(prep, point.theta, point.s);
    return item ? { item, prep, point } : null;
  };

  const down = (e: PointerEvent) => {
    if (drag || !e.isPrimary || e.button !== 0) return;
    const under = itemUnder(e);
    if (!under) return;
    const own = o.placeOf(under.item);
    if (!own) return;
    const from = { around: own.around, upDown: builtUpDown(under.prep, under.item) ?? own.upDown };
    // The press is the drag's: the orbit never sees it.
    e.stopPropagation();
    e.preventDefault();
    try {
      o.surface.setPointerCapture(e.pointerId);
    } catch {
      /* a pointer already gone */
    }
    o.viewer.setOrbitEnabled(false);
    o.surface.classList.add('is-dragging');
    drag = { item: under.item, pointer: e.pointerId, prep: under.prep, from, at: from, theta: under.point.theta, turned: 0, s0: under.point.s, room: upDownRoom(under.prep, under.item), moved: false };
    o.start(under.item);
  };

  const move = (e: PointerEvent) => {
    if (!drag) {
      // The grab cursor over an item, for a mouse at rest.
      if (e.pointerType === 'mouse' && e.buttons === 0) o.surface.classList.toggle('is-over-item', !!itemUnder(e));
      return;
    }
    if (e.pointerId !== drag.pointer) return;
    e.stopPropagation();
    const p = pointAt(drag.prep, e);
    // Round the body by the steps the point has turned, so crossing the back never jumps.
    drag.turned += wrapAngle(p.theta - drag.theta);
    drag.theta = p.theta;
    const next = dragged(drag.from, drag.turned, p.s - drag.s0, drag.room);
    if (next.around === drag.at.around && next.upDown === drag.at.upDown) return;
    drag.at = next;
    drag.moved = true;
    o.move(drag.item, next);
  };

  const up = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.pointer) return;
    e.stopPropagation();
    const done = drag;
    drag = null;
    try {
      o.surface.releasePointerCapture(e.pointerId);
    } catch {
      /* released already */
    }
    o.viewer.setOrbitEnabled(true);
    o.surface.classList.remove('is-dragging');
    o.end(done.item, done.moved);
  };
  const leave = () => {
    if (!drag) o.surface.classList.remove('is-over-item');
  };

  o.surface.addEventListener('pointerdown', down, { capture: true });
  o.surface.addEventListener('pointermove', move, { capture: true });
  o.surface.addEventListener('pointerup', up, { capture: true });
  o.surface.addEventListener('pointercancel', up, { capture: true });
  o.surface.addEventListener('lostpointercapture', up as EventListener, { capture: true });
  o.surface.addEventListener('pointerleave', leave);
  return () => {
    o.surface.removeEventListener('pointerdown', down, { capture: true });
    o.surface.removeEventListener('pointermove', move, { capture: true });
    o.surface.removeEventListener('pointerup', up, { capture: true });
    o.surface.removeEventListener('pointercancel', up, { capture: true });
    o.surface.removeEventListener('lostpointercapture', up as EventListener, { capture: true });
    o.surface.removeEventListener('pointerleave', leave);
  };
}

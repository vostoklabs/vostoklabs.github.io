// The 3D gizmo: three arrows that move a thing along the scene's axes, a ring round it that spins
// it about the vertical, and an arc that stands it up from lying flat, each dragged in the
// viewport.
//
// Neutral: it knows nothing of what it moves. It holds a pose in the frame of the object it is
// added to, draws its handles there in one accent colour at a constant size on screen, and reports
// every drag as a new pose. The app says what the pose means, and may hold a drag back as it goes
// (`constrain`: snapped, kept above the bed). `frame` sits at the pose and turns with it, for the
// app's own picture of the thing being placed.
//
// A press on a handle is claimed in the capture phase and stopped there, so the camera's orbit and
// the app's own tap never see it. Everything else passes straight through.
import * as THREE from 'three';
import { themeColorHex } from '@vostok/ui-kit';

/** Where the thing is, in the parent's frame: position, mm (or the scene's unit), a turn round
 *  the vertical (0 = facing +X, counter-clockwise) and a rise from lying flat, degrees. */
export interface GizmoPose {
  x: number;
  y: number;
  z: number;
  spinDeg: number;
  tiltDeg: number;
}

export type GizmoPhase = 'start' | 'move' | 'end';

export interface GizmoOptions {
  camera: THREE.PerspectiveCamera | THREE.OrthographicCamera;
  /** The element pointer events land on: the renderer's canvas. */
  dom: HTMLElement;
  /** What the pose is in. The gizmo adds itself to it. */
  parent: THREE.Object3D;
  /** Turned off while a handle is held, and back to what it was after: the camera's controls. */
  orbit?: { enabled: boolean };
  /** Default: the theme's `--accent`. */
  color?: THREE.ColorRepresentation;
  /** How long an arrow is on screen, px. Default 64. */
  sizePx?: number;
  /** The arc's range, degrees from lying flat. Default [0, 90]. */
  tiltRange?: readonly [number, number];
  /** What a drag may make of the pose, asked on every move: its answer is what shows and is sent. */
  constrain?: (p: GizmoPose) => GizmoPose;
  onChange(pose: GizmoPose, phase: GizmoPhase): void;
}

export interface Gizmo {
  /** Show the handles at `p`, or hide them with null. Ignored while a handle is held: the drag
   *  owns the pose until it is let go. */
  setPose(p: GizmoPose | null): void;
  pose(): GizmoPose | null;
  /** At the pose and turned with it: +X the way the thing faces, +Z its normal. */
  readonly frame: THREE.Group;
  /** The pointer is over a handle, so an app's own hover can leave the cursor alone. */
  hovering(): boolean;
  held(): boolean;
  dispose(): void;
}

type Handle = { kind: 'move'; axis: 0 | 1 | 2 } | { kind: 'spin' } | { kind: 'tilt' };

const AXES: readonly [THREE.Vector3, THREE.Vector3, THREE.Vector3] = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];
/** Handle sizes, as shares of an arrow's length. */
const SHAFT = [0.22, 0.78] as const;
const TIP = 0.2;
const RING_R = 1.18;
/** Outside the ring, so lying flat its knob sits clear of the arrows and of the ring's own. */
const ARC_R = 1.45;
const THIN = 0.022;
const PICK = 0.09;
const DEG = Math.PI / 180;

const wrap360 = (a: number) => ((a % 360) + 360) % 360;

/** Where along the line `o + a·t` (a unit) comes closest to the ray, or null when they run
 *  side by side and the answer is anywhere. */
export function closestOnAxis(ray: THREE.Ray, o: THREE.Vector3, a: THREE.Vector3): number | null {
  const w0 = ray.origin.clone().sub(o);
  const b = ray.direction.dot(a);
  const denom = 1 - b * b;
  if (denom < 1e-4) return null;
  return (a.dot(w0) - b * ray.direction.dot(w0)) / denom;
}

export function createGizmo(opts: GizmoOptions): Gizmo {
  const { camera, dom, parent } = opts;
  const sizePx = opts.sizePx ?? 64;
  const [tiltLo, tiltHi] = opts.tiltRange ?? [0, 90];
  const accent = new THREE.Color(opts.color ?? themeColorHex('--accent', 0x3b82f6));
  const bright = accent.clone().lerp(new THREE.Color(0xffffff), 0.4);

  /* Handles: unscaled at the pose, scaled each frame to hold their size on screen. The spin group
     turns with the pose, so the ring's knob and the arc point the way the thing faces. */
  const rig = new THREE.Group();
  const spinGroup = new THREE.Group();
  rig.add(spinGroup);
  const frame = new THREE.Group();
  parent.add(rig, frame);
  rig.visible = frame.visible = false;

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const pickers: THREE.Mesh[] = [];
  const visuals = new Map<string, THREE.MeshBasicMaterial>();
  const keyOf = (h: Handle) => (h.kind === 'move' ? `move${h.axis}` : h.kind);
  const skinOf = (key: string) => {
    let m = visuals.get(key);
    if (!m) {
      m = new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.92, depthTest: false, depthWrite: false, toneMapped: false });
      visuals.set(key, m);
      materials.push(m);
    }
    return m;
  };
  const hidden = new THREE.MeshBasicMaterial({ visible: false });
  materials.push(hidden);
  const add = (into: THREE.Object3D, geo: THREE.BufferGeometry, handle: Handle, pick: boolean) => {
    geometries.push(geo);
    const mesh = new THREE.Mesh(geo, pick ? hidden : skinOf(keyOf(handle)));
    mesh.userData.handle = handle;
    mesh.renderOrder = 1000;
    mesh.frustumCulled = false;
    into.add(mesh);
    if (pick) pickers.push(mesh);
    return mesh;
  };

  // The arrows: a shaft and a tip each way, along each axis. Three.js builds cylinders and cones
  // standing on +Y; each is laid along its axis.
  const toAxis: readonly [THREE.Quaternion, THREE.Quaternion, THREE.Quaternion] = [
    new THREE.Quaternion().setFromUnitVectors(AXES[1], AXES[0]),
    new THREE.Quaternion(),
    new THREE.Quaternion().setFromUnitVectors(AXES[1], AXES[2]),
  ];
  for (const axis of [0, 1, 2] as const) {
    const handle: Handle = { kind: 'move', axis };
    for (const side of [1, -1]) {
      const lay = (geo: THREE.BufferGeometry, from: number, to: number) => {
        geo.translate(0, (from + to) / 2, 0);
        if (side < 0) geo.rotateZ(Math.PI);
        geo.applyQuaternion(toAxis[axis]);
        return geo;
      };
      add(rig, lay(new THREE.CylinderGeometry(THIN, THIN, SHAFT[1] - SHAFT[0], 8), SHAFT[0], SHAFT[1]), handle, false);
      add(rig, lay(new THREE.ConeGeometry(0.075, TIP, 16), SHAFT[1], SHAFT[1] + TIP), handle, false);
      add(rig, lay(new THREE.CylinderGeometry(PICK, PICK, SHAFT[1] + TIP - SHAFT[0], 8), SHAFT[0], SHAFT[1] + TIP), handle, true);
    }
  }
  // The middle: where the pose is. Not a handle.
  const dot = new THREE.SphereGeometry(0.06, 16, 12);
  geometries.push(dot);
  const centre = new THREE.Mesh(dot, skinOf('centre'));
  centre.renderOrder = 1000;
  centre.frustumCulled = false;
  rig.add(centre);

  // The spin ring, flat round the pose, and a knob on it the way the thing faces.
  const spin: Handle = { kind: 'spin' };
  add(rig, new THREE.TorusGeometry(RING_R, THIN, 8, 96), spin, false);
  add(rig, new THREE.TorusGeometry(RING_R, PICK, 6, 64), spin, true);
  add(spinGroup, new THREE.SphereGeometry(0.07, 16, 12).translate(RING_R, 0, 0), spin, false);

  // The tilt arc, upright on the way the thing faces, from lying flat to standing up, with a knob
  // at the tilt it has.
  const tilt: Handle = { kind: 'tilt' };
  const arc = (tube: number) => new THREE.TorusGeometry(ARC_R, tube, 6, 32, (tiltHi - tiltLo) * DEG).rotateZ(tiltLo * DEG).rotateX(Math.PI / 2);
  add(spinGroup, arc(THIN), tilt, false);
  add(spinGroup, arc(PICK), tilt, true);
  const knob = add(spinGroup, new THREE.SphereGeometry(0.08, 16, 12), tilt, false);
  const knobPick = add(spinGroup, new THREE.SphereGeometry(0.15, 12, 8), tilt, true);

  // Hold the handles' size on screen: worked out whenever the scene works out where things are.
  const at = new THREE.Vector3();
  const parentScale = new THREE.Vector3();
  function fit() {
    if (!current) return;
    parent.updateWorldMatrix(true, false);
    at.copy(rig.position).applyMatrix4(parent.matrixWorld);
    const h = dom.clientHeight || dom.getBoundingClientRect().height || 1;
    const perPx = (camera as THREE.PerspectiveCamera).isPerspectiveCamera
      ? (2 * camera.position.distanceTo(at) * Math.tan(((camera as THREE.PerspectiveCamera).fov * DEG) / 2)) / h
      : ((camera as THREE.OrthographicCamera).top - (camera as THREE.OrthographicCamera).bottom) / (camera as THREE.OrthographicCamera).zoom / h;
    parent.getWorldScale(parentScale);
    rig.scale.setScalar((sizePx * perPx) / (parentScale.x || 1));
  }
  const baseUpdate = rig.updateMatrixWorld.bind(rig);
  rig.updateMatrixWorld = (force?: boolean) => {
    fit();
    baseUpdate(force);
  };

  let current: GizmoPose | null = null;
  function place(p: GizmoPose) {
    rig.position.set(p.x, p.y, p.z);
    frame.position.set(p.x, p.y, p.z);
    spinGroup.rotation.set(0, 0, p.spinDeg * DEG);
    frame.rotation.set(0, -p.tiltDeg * DEG, p.spinDeg * DEG, 'ZYX');
    const k = [Math.cos(p.tiltDeg * DEG) * ARC_R, 0, Math.sin(p.tiltDeg * DEG) * ARC_R] as const;
    knob.position.set(...k);
    knobPick.position.set(...k);
  }

  function shown(): boolean {
    if (!current) return false;
    for (let o: THREE.Object3D | null = rig; o; o = o.parent) if (!o.visible) return false;
    return true;
  }

  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function aim(e: { clientX: number; clientY: number }) {
    const r = dom.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
  }
  function handleAt(e: { clientX: number; clientY: number }): Handle | null {
    if (!shown()) return null;
    rig.updateMatrixWorld(true);
    aim(e);
    const hit = raycaster.intersectObjects(pickers, false)[0];
    return (hit?.object.userData.handle as Handle | undefined) ?? null;
  }

  // ---- Dragging ----
  type Drag = { handle: Handle; start: GizmoPose; origin: THREE.Vector3; dir: THREE.Vector3; grab: number; turned: number; last: number };
  let drag: Drag | null = null;
  let orbitWas = true;
  const plane = new THREE.Plane();
  const up = new THREE.Vector3();
  const out = new THREE.Vector3();

  /** The pointer's angle round the pose, on the ring's plane (spin) or the arc's (tilt), radians. */
  function angleAt(handle: Handle, origin: THREE.Vector3, facing: number): number | null {
    up.copy(AXES[2]).transformDirection(parent.matrixWorld);
    out.set(Math.cos(facing * DEG), Math.sin(facing * DEG), 0).transformDirection(parent.matrixWorld);
    const u = handle.kind === 'spin' ? new THREE.Vector3(1, 0, 0).transformDirection(parent.matrixWorld) : out.clone();
    const w = handle.kind === 'spin' ? new THREE.Vector3(0, 1, 0).transformDirection(parent.matrixWorld) : up.clone();
    const n = u.clone().cross(w).normalize();
    // Edge on, the plane gives nothing to read.
    if (Math.abs(n.dot(raycaster.ray.direction)) < 0.08) return null;
    plane.setFromNormalAndCoplanarPoint(n, origin);
    const hit = raycaster.ray.intersectPlane(plane, new THREE.Vector3());
    if (!hit) return null;
    hit.sub(origin);
    return Math.atan2(hit.dot(w), hit.dot(u));
  }

  function readAt(d: Drag): number | null {
    return d.handle.kind === 'move' ? closestOnAxis(raycaster.ray, d.origin, d.dir) : angleAt(d.handle, d.origin, d.start.spinDeg);
  }

  function begin(handle: Handle, e: PointerEvent): boolean {
    const start = { ...current! };
    parent.updateWorldMatrix(true, false);
    const origin = new THREE.Vector3(start.x, start.y, start.z).applyMatrix4(parent.matrixWorld);
    const dir = handle.kind === 'move' ? AXES[handle.axis].clone().transformDirection(parent.matrixWorld) : new THREE.Vector3();
    drag = { handle, start, origin, dir, grab: 0, turned: 0, last: 0 };
    aim(e);
    const g = readAt(drag);
    if (g === null) {
      drag = null;
      return false;
    }
    drag.grab = g;
    drag.last = g;
    return true;
  }

  function moveTo(e: PointerEvent) {
    const d = drag!;
    aim(e);
    const v = readAt(d);
    if (v === null) return;
    let next: GizmoPose;
    if (d.handle.kind === 'move') {
      parent.getWorldScale(parentScale);
      const step = (v - d.grab) / (parentScale.x || 1);
      const a = AXES[d.handle.axis];
      next = { ...d.start, x: d.start.x + a.x * step, y: d.start.y + a.y * step, z: d.start.z + a.z * step };
    } else {
      // Unwrapped, so a turn past ±180° keeps going rather than jumping back.
      let delta = v - d.last;
      if (delta > Math.PI) delta -= 2 * Math.PI;
      if (delta < -Math.PI) delta += 2 * Math.PI;
      d.turned += delta;
      d.last = v;
      next = d.handle.kind === 'spin'
        ? { ...d.start, spinDeg: wrap360(d.start.spinDeg + d.turned / DEG) }
        : { ...d.start, tiltDeg: Math.max(tiltLo, Math.min(tiltHi, d.start.tiltDeg + d.turned / DEG)) };
    }
    current = opts.constrain ? opts.constrain(next) : next;
    place(current);
    opts.onChange(current, 'move');
  }

  // ---- Pointer ----
  let hovered: string | null = null;
  let cursorSet = false;
  /** The cursor, set by the gizmo or handed back: only one it set itself is ever cleared. */
  function setCursor(c: string | null) {
    if (c) {
      dom.style.cursor = c;
      cursorSet = true;
    } else if (cursorSet) {
      dom.style.cursor = '';
      cursorSet = false;
    }
  }
  function setHover(h: Handle | null) {
    const key = h ? keyOf(h) : null;
    if (key !== hovered) {
      if (hovered) visuals.get(hovered)?.color.copy(accent);
      hovered = key;
      if (key) visuals.get(key)?.color.copy(bright);
    }
    setCursor(h ? (h.kind === 'move' ? 'move' : 'grab') : null);
  }

  const onDown = (e: PointerEvent) => {
    if (e.button !== 0 || drag) return;
    const h = handleAt(e);
    if (!h || !begin(h, e)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    dom.setPointerCapture?.(e.pointerId);
    if (opts.orbit) {
      orbitWas = opts.orbit.enabled;
      opts.orbit.enabled = false;
    }
    setHover(h);
    if (h.kind !== 'move') setCursor('grabbing');
    opts.onChange(current!, 'start');
  };
  const onMove = (e: PointerEvent) => {
    if (drag) {
      e.stopImmediatePropagation();
      moveTo(e);
      return;
    }
    setHover(e.buttons === 0 ? handleAt(e) : null);
  };
  const onUp = (e: PointerEvent) => {
    if (!drag) return;
    e.stopImmediatePropagation();
    drag = null;
    dom.releasePointerCapture?.(e.pointerId);
    if (opts.orbit) opts.orbit.enabled = orbitWas;
    setHover(handleAt(e));
    opts.onChange(current!, 'end');
  };
  const capture = { capture: true } as const;
  dom.addEventListener('pointerdown', onDown, capture);
  dom.addEventListener('pointermove', onMove, capture);
  dom.addEventListener('pointerup', onUp, capture);
  dom.addEventListener('pointercancel', onUp, capture);

  return {
    setPose(p) {
      if (drag) return;
      current = p ? { ...p } : null;
      rig.visible = frame.visible = !!p;
      if (p) place(p);
      else setHover(null);
    },
    pose: () => (current ? { ...current } : null),
    frame,
    hovering: () => hovered !== null,
    held: () => drag !== null,
    dispose() {
      dom.removeEventListener('pointerdown', onDown, capture);
      dom.removeEventListener('pointermove', onMove, capture);
      dom.removeEventListener('pointerup', onUp, capture);
      dom.removeEventListener('pointercancel', onUp, capture);
      setCursor(null);
      rig.removeFromParent();
      frame.removeFromParent();
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
    },
  };
}

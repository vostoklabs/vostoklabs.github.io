/*
  The 3D gizmo (src/gizmo.ts), driven the way a hand drives it: pointer events on a stand-in
  canvas, aimed at where its handles land on screen.

    pnpm --filter @vostok/viewer test gizmo

  Each handle does its one thing and nothing else; a press on a handle never reaches the camera's
  orbit, a press beside one always does; the app's `constrain` holds a drag back as it goes.
*/
import * as THREE from 'three';
import { createGizmo, closestOnAxis, type GizmoPose, type GizmoPhase } from '../src/gizmo';

let pass = 0;
const fails: string[] = [];
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) pass++;
  else fails.push(name);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? `  —  ${detail}` : ''}`);
};

const W = 800;
const H = 600;
class Canvas extends EventTarget {
  clientHeight = H;
  style = { cursor: '' };
  getBoundingClientRect() {
    return { left: 0, top: 0, width: W, height: H };
  }
  setPointerCapture() {}
  releasePointerCapture() {}
}
const dom = new Canvas();
const camera = new THREE.PerspectiveCamera(45, W / H, 0.1, 2000);
camera.position.set(70, -90, 60);
camera.up.set(0, 0, 1);
camera.lookAt(0, 0, 0);
camera.updateMatrixWorld();
camera.updateProjectionMatrix();
const scene = new THREE.Scene();

const orbit = { enabled: true };
let orbitPresses = 0;
const seen: { pose: GizmoPose; phase: GizmoPhase }[] = [];
let floor = -Infinity;
const gizmo = createGizmo({
  camera, dom: dom as unknown as HTMLElement, parent: scene, orbit, color: 0x3b82f6,
  constrain: (p) => ({ ...p, z: Math.max(floor, p.z) }),
  onChange: (pose, phase) => seen.push({ pose, phase }),
});
// The camera's controls listen after the gizmo, as OrbitControls does.
dom.addEventListener('pointerdown', () => orbitPresses++);

const rig = () => scene.children[0]!;
const spinGroup = () => rig().children[0]!;
/** Where a point in the handles' own frame (or the spin group's) lands on screen, px. */
function screenOf(local: THREE.Vector3, inSpin = false): { x: number; y: number } {
  scene.updateMatrixWorld(true);
  const w = (inSpin ? spinGroup() : rig()).localToWorld(local.clone()).project(camera);
  return { x: ((w.x + 1) / 2) * W, y: ((1 - w.y) / 2) * H };
}
const ev = (type: string, at: { x: number; y: number }, buttons = 0) =>
  Object.assign(new Event(type, { cancelable: true }), { clientX: at.x, clientY: at.y, button: 0, buttons, pointerId: 1 });
function drag(from: { x: number; y: number }, to: { x: number; y: number }) {
  seen.length = 0;
  dom.dispatchEvent(ev('pointerdown', from, 1));
  const mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
  dom.dispatchEvent(ev('pointermove', mid, 1));
  dom.dispatchEvent(ev('pointermove', to, 1));
  dom.dispatchEvent(ev('pointerup', to, 0));
  return seen.at(-1)?.pose;
}
const start: GizmoPose = { x: 0, y: 0, z: 0, spinDeg: 0, tiltDeg: 0 };
const ring = (deg: number) => new THREE.Vector3(1.18 * Math.cos((deg * Math.PI) / 180), 1.18 * Math.sin((deg * Math.PI) / 180), 0);
const arc = (deg: number) => new THREE.Vector3(1.45 * Math.cos((deg * Math.PI) / 180), 0, 1.45 * Math.sin((deg * Math.PI) / 180));

// ---- The line maths ----
{
  const ray = new THREE.Ray(new THREE.Vector3(5, -10, 3), new THREE.Vector3(0, 1, 0));
  const t = closestOnAxis(ray, new THREE.Vector3(0, 0, 0), new THREE.Vector3(1, 0, 0));
  check('closest point on an axis to a ray crossing it', t !== null && Math.abs(t - 5) < 1e-9, `${t}`);
  check('a ray along the axis gives no answer', closestOnAxis(ray, new THREE.Vector3(), new THREE.Vector3(0, 1, 0)) === null);
}

// ---- Hidden until it has a pose ----
{
  orbitPresses = 0;
  dom.dispatchEvent(ev('pointerdown', { x: W / 2, y: H / 2 }, 1));
  dom.dispatchEvent(ev('pointerup', { x: W / 2, y: H / 2 }));
  check('no pose: nothing shows and every press is the camera\'s', !rig().visible && orbitPresses === 1 && seen.length === 0);
}

// ---- Move along X ----
{
  gizmo.setPose(start);
  orbitPresses = 0;
  const p = drag(screenOf(new THREE.Vector3(0.6, 0, 0)), screenOf(new THREE.Vector3(1.4, 0, 0)));
  check('the X arrow moves it along X only', !!p && p.x > 1 && Math.abs(p.y) < 1e-9 && Math.abs(p.z) < 1e-9 && p.spinDeg === 0 && p.tiltDeg === 0, JSON.stringify(p));
  check('the press never reached the orbit, and the orbit is back on after', orbitPresses === 0 && orbit.enabled);
  check('a drag reports start, its moves, then end', seen[0]?.phase === 'start' && seen.at(-1)?.phase === 'end' && seen.some((s) => s.phase === 'move'), seen.map((s) => s.phase).join(','));
  check('let go, it is not held', !gizmo.held());
}

// ---- Move along Z, held above a floor ----
{
  gizmo.setPose(start);
  const up = drag(screenOf(new THREE.Vector3(0, 0, 0.6)), screenOf(new THREE.Vector3(0, 0, 1.2)));
  check('the Z arrow moves it up only', !!up && up.z > 0.3 && Math.abs(up.x) < 1e-9 && Math.abs(up.y) < 1e-9, JSON.stringify(up));
  floor = 0;
  gizmo.setPose(start);
  const down = drag(screenOf(new THREE.Vector3(0, 0, 0.6)), screenOf(new THREE.Vector3(0, 0, -1.5)));
  check('constrain holds the drag: never below the floor', !!down && down.z === 0, JSON.stringify(down));
  floor = -Infinity;
}

// ---- Spin ----
{
  // On the ring's near side: from this camera its far side is behind the arc, which is nearer and
  // is what a press there takes hold of.
  gizmo.setPose(start);
  const p = drag(screenOf(ring(-80)), screenOf(ring(-50)));
  check('the ring spins it, by the angle dragged round', !!p && Math.abs(p.spinDeg - 30) < 1 && p.x === 0 && p.z === 0 && p.tiltDeg === 0, JSON.stringify(p));
  gizmo.setPose(start);
  const back = drag(screenOf(ring(-20)), screenOf(ring(-80)));
  check('spun back past zero, it wraps to 0–360', !!back && Math.abs(back.spinDeg - 300) < 1, JSON.stringify(back));
}

// ---- Tilt ----
{
  gizmo.setPose(start);
  const p = drag(screenOf(arc(20), true), screenOf(arc(50), true));
  check('the arc stands it up, by the angle dragged', !!p && Math.abs(p.tiltDeg - 30) < 1 && p.spinDeg === 0 && p.x === 0, JSON.stringify(p));
  gizmo.setPose(start);
  const far = drag(screenOf(arc(10), true), screenOf(arc(140), true));
  check('the arc stops at standing up', !!far && far.tiltDeg === 90, JSON.stringify(far));
  // Turned to face +Y, the arc turns with it.
  gizmo.setPose({ ...start, spinDeg: 90 });
  const turned = drag(screenOf(arc(20), true), screenOf(arc(50), true));
  check('the arc follows the spin', !!turned && Math.abs(turned.tiltDeg - 30) < 1 && turned.spinDeg === 90, JSON.stringify(turned));
}

// ---- Beside the handles ----
{
  gizmo.setPose(start);
  orbitPresses = 0;
  seen.length = 0;
  dom.dispatchEvent(ev('pointerdown', { x: 20, y: 20 }, 1));
  dom.dispatchEvent(ev('pointerup', { x: 20, y: 20 }));
  check('a press beside the handles is the camera\'s', orbitPresses === 1 && seen.length === 0);
  // Hovering a handle says so, and the pose does not move while a drag holds it.
  dom.dispatchEvent(ev('pointermove', screenOf(new THREE.Vector3(0.6, 0, 0))));
  check('over a handle: hovering, with the move cursor', gizmo.hovering() && dom.style.cursor === 'move', dom.style.cursor);
  dom.dispatchEvent(ev('pointermove', { x: 20, y: 20 }));
  check('off it again: the cursor is handed back', !gizmo.hovering() && dom.style.cursor === '', dom.style.cursor);
}

// ---- Gone ----
{
  gizmo.setPose(null);
  check('null hides it', !rig().visible && gizmo.pose() === null);
  gizmo.dispose();
  check('dispose takes it out of the scene', scene.children.length === 0);
}

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) {
  console.log(fails.map((f) => `  - ${f}`).join('\n'));
  process.exit(1);
}

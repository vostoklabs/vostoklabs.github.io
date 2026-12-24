/*
  Markers on the model (`markers`), on the stand-in page (tests/support/page.ts): drawn over the
  model where they are told, following it through rebuilds; dragged by a press on one, while every
  other press still turns the model; gone, listeners and all, on dispose.

    pnpm --filter @vostok/viewer test markers
*/
import * as THREE from 'three';
import { installPage } from './support/page';
import { PARTS, RED, RED_AT, tetra } from './support/parts';

const page = installPage();
const { createViewer } = await import('../src/index');
const { markers } = await import('../src/markers');

let pass = 0;
const fails: string[] = [];
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) pass++;
  else fails.push(name);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? `  (${detail})` : ''}`);
};

const v = createViewer(page.stage as unknown as HTMLElement);
v.setParts(PARTS);
const canvas = page.canvas();
const before = canvas.listenerCount();
const inScene = v.scene.children.length;
const eye = v.camera.position.clone();

type Seen = { index: number; from: number[]; to: number[]; phase: string };
const seen: Seen[] = [];
const m = markers(v, { onDrag: (index, { from, to }, phase) => seen.push({ index, from, to, phase }) });
const group = v.scene.children.at(-1) as THREE.Group;
/** Where a point of the parts' plane lands on the 800 x 600 stage. */
const onStage = (x: number, y: number) => {
  v.scene.updateMatrixWorld(true);
  const q = v.root.localToWorld(new THREE.Vector3(x, y, 0)).project(v.camera);
  return [((q.x + 1) / 2) * 800, ((1 - q.y) / 2) * 600] as const;
};
const near = (a: readonly number[], b: readonly number[], by = 0.05) => a.every((n, i) => Math.abs(n - b[i]!) < by);
/** A press as the canvas gets it. Answers whether anything after the markers saw it. */
function pointer(type: string, [x, y]: readonly [number, number], buttons = 0): boolean {
  let stopped = false;
  page.pointer(type, x, y, { buttons, stopImmediatePropagation: () => { stopped = true; } });
  return !stopped;
}

check('nothing is drawn until it is told what', group.children.length === 0);
const at = [{ x: -4, y: 6 }, { x: 5, y: -3 }];
m.set({ at, outline: 'circle', radius: 4 });
check('a line and a fill for each marker', group.children.length === 4);
const world = (i: number) => group.children[2 * i]!.getWorldPosition(new THREE.Vector3());
const model = (x: number, y: number) => v.root.localToWorld(new THREE.Vector3(x, y, 0));
v.scene.updateMatrixWorld(true);
check('each where it was put on the model', world(0).distanceTo(model(-4, 6)) < 1e-6 && world(1).distanceTo(model(5, -3)) < 1e-6);
check('over the model, not behind it', group.children.every((c) => !((c as THREE.Mesh).material as THREE.Material).depthTest));
const width = (i: number) => {
  const g = (group.children[i] as THREE.Mesh).geometry;
  g.computeBoundingBox();
  const s = g.boundingBox!.getSize(new THREE.Vector3());
  return [s.x, s.y];
};
check('a circle as wide as its radius says', near(width(1), [8, 8]), String(width(1)));

check('a faint guide lets every press through', pointer('pointerdown', onStage(-4, 6), 1) && seen.length === 0);
pointer('pointerup', onStage(-4, 6));

// ---- dragging
m.set({ at, outline: 'circle', radius: 4, interactive: true, active: 0 });
const colors = () => group.children.map((c) => ((c as THREE.Mesh).material as THREE.MeshBasicMaterial).color.getHex());
check('ones to drag stand out from a grey model, all of them', new Set(colors()).size === 1 && colors()[0] !== 0x9aa3b2);
const start = onStage(-3, 5);
const end = onStage(-8, 9);
check('a press on a marker is the marker\'s alone', !pointer('pointerdown', start, 1) && m.held() === 0);
pointer('pointermove', end, 1);
pointer('pointerup', end);
check('a drag reports its start, its moves and its end', seen.map((s) => s.phase).join() === 'start,move,end' && seen.every((s) => s.index === 0));
check('…from where the marker stood, by as much as the pointer moved', near(seen[1]!.from, [-4, 6]) && near(seen[1]!.to, [-9, 10]), String(seen[1]!.to));
check('…and lets go', m.held() === null);
check('the camera stayed where it was', v.camera.position.distanceTo(eye) < 1e-9);
check('the nearer of two is the one taken', (() => {
  m.set({ at: [{ x: 0, y: 0 }, { x: 3, y: 0 }], outline: 'circle', radius: 4, interactive: true });
  pointer('pointerdown', onStage(2.4, 0), 1);
  const held = m.held();
  pointer('pointerup', onStage(2.4, 0));
  return held === 1;
})());
seen.length = 0;
check('a press beside them turns the model as always', pointer('pointerdown', onStage(-9, -9), 1) && seen.length === 0);
pointer('pointerup', onStage(-9, -9));
check('a small marker is still easy to take hold of', (() => {
  m.set({ at: [{ x: 0, y: 0 }], outline: 'circle', radius: 1, interactive: true });
  const taken = !pointer('pointerdown', onStage(3, 0), 1);
  pointer('pointerup', onStage(3, 0));
  return taken;
})());

let picked: number | null | undefined;
v.onPartPick((i) => { picked = i; });
m.set({ at: [{ x: 60, y: 60 }], outline: 'circle', radius: 4, interactive: true });
pointer('pointerdown', RED_AT, 1);
pointer('pointerup', RED_AT);
check('a click on a part beside the markers still picks it', picked === 0, String(picked));

// ---- shapes
m.set({ at: [{ x: 0, y: 0, turnDeg: 90 }], outline: 'rect', radius: 11, size: [20, 10] });
check('a rectangle turns', near(width(1), [10, 20]), String(width(1)));
m.set({ at: [{ x: 0, y: 0 }], outline: 'hex', radius: 5 });
check('a hexagon holds its circle between its flats', near([width(1)[1]!], [10]), String(width(1)));

// ---- rebuilds
m.set({ at: [{ x: 1, y: 2 }], outline: 'circle', radius: 4 });
v.setParts([tetra(30, 40, 7, 20, RED)]);
v.scene.updateMatrixWorld(true);
check('a rebuilt model takes its markers along', world(0).distanceTo(model(1, 2)) < 1e-6);
m.set(null);
check('null takes them away', group.children.length === 0);

m.set({ at, outline: 'circle', radius: 4, interactive: true });
let freed = 0;
for (const c of group.children as THREE.Mesh[]) {
  c.geometry.addEventListener('dispose', () => freed++);
  (c.material as THREE.Material).addEventListener('dispose', () => freed++);
}
m.dispose();
check('dispose lets go of the drawing and the listeners', freed === 8 && v.scene.children.length === inScene && canvas.listenerCount() === before, `${freed}`);
v.dispose();

console.log(`\n${pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);

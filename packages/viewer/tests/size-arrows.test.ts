/*
  Size arrows (`sizeArrows`), run against the stand-in page (tests/support/page.ts): drawn over
  the stage and not into it, along the sides facing the camera, an arrow seen end on left out,
  faded out on null and gone on dispose.

    pnpm --filter @vostok/viewer test size-arrows
*/
import * as THREE from 'three';
import { installPage } from './support/page';
import { PARTS } from './support/parts';

const page = installPage();
const { createViewer, sizeArrows } = await import('../src/index');

let pass = 0;
const fails: string[] = [];
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) pass++;
  else fails.push(name);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? `  —  ${detail}` : ''}`);
};

type El = { tagName: string; children: El[]; getAttribute(n: string): string | null; textContent?: string };
const stageKids = () => page.stage.children as unknown as El[];
const svgOf = () => stageKids().find((c) => c.tagName === 'svg');
const dim = (svg: El, i: number) => svg.children[i]!;
const lineOf = (g: El) => g.children.find((c) => c.getAttribute('class') === 'vl-size-arrows__line')!;
const at = (line: El, end: 1 | 2) => [Number(line.getAttribute(`x${end}`)), Number(line.getAttribute(`y${end}`))] as const;

const v = createViewer(page.stage as unknown as HTMLElement);
v.setParts(PARTS);
const arrows = sizeArrows(v);
const svg = svgOf();
check('an SVG over the canvas, in the stage beside it', !!svg && stageKids().includes(v.renderer.domElement as unknown as El));
check('drawn on nothing until it is given a box', svg?.getAttribute('class') === 'vl-size-arrows vl-size-arrows--hidden');
check('never in the canvas, so no picture of the stage carries it', !(v.renderer.domElement as unknown as El).children?.length);

const box = { min: [-10, -5, 0] as [number, number, number], max: [10, 15, 20] as [number, number, number], labels: { x: '20 mm', y: '20 mm', z: '20 mm' } };
arrows.set(box);
page.frame();
check('shown once it has a box', svg!.getAttribute('class') === 'vl-size-arrows');
check('each arrow says its size', [0, 1, 2].every((i) => dim(svg!, i).children.find((c) => c.getAttribute('class') === 'vl-size-arrows__label')?.textContent === '20 mm'));
check('from the three-quarter view, all three are drawn', [0, 1, 2].every((i) => dim(svg!, i).getAttribute('class') === 'vl-size-arrows__dim'));

/** Where a point in the parts' coordinates lands on the 800 x 600 stage. */
const onStage = (p: [number, number, number]) => {
  const q = v.root.localToWorld(new THREE.Vector3(...p)).project(v.camera);
  return [((q.x + 1) / 2) * 800, ((1 - q.y) / 2) * 600] as const;
};
const near = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!) < 0.2;
// Clear of the box by 8% of its biggest side, or 3 mm.
const off = Math.max(3, 0.08 * 20);
{
  const eye = v.root.worldToLocal(v.camera.position.clone());
  const front = eye.y < 5 ? -5 - off : 15 + off;
  const side = eye.x < 0 ? -10 - off : 10 + off;
  const w = lineOf(dim(svg!, 0));
  const d = lineOf(dim(svg!, 1));
  check('the width runs along the side facing the camera', near(at(w, 1), onStage([-10, front, 0])) && near(at(w, 2), onStage([10, front, 0])), `${at(w, 1)} against ${onStage([-10, front, 0])}`);
  check('the depth runs along the end facing the camera', near(at(d, 1), onStage([side, -5, 0])) && near(at(d, 2), onStage([side, 15, 0])));
}

// Walk round to the back: the width goes with the camera.
{
  const before = at(lineOf(dim(svg!, 0)), 1);
  v.camera.position.set(-40, 80, 40);
  v.controls.update();
  page.frame();
  const eye = v.root.worldToLocal(v.camera.position.clone());
  check('from behind, the width moves to the far side', eye.y > 5 && near(at(lineOf(dim(svg!, 0)), 1), onStage([-10, 15 + off, 0])) && !near(before, at(lineOf(dim(svg!, 0)), 1)));
}

// From straight above, the height is seen end on and left out; the width and depth stay.
{
  v.camera.position.set(0.01, 0.01, 120);
  v.controls.update();
  page.frame();
  check('seen end on, the height is left out', dim(svg!, 2).getAttribute('class') === 'vl-size-arrows__dim vl-size-arrows__dim--off');
  check('and the width and depth are still drawn', dim(svg!, 0).getAttribute('class') === 'vl-size-arrows__dim' && dim(svg!, 1).getAttribute('class') === 'vl-size-arrows__dim');
}

arrows.set(null);
check('null fades it out', svg!.getAttribute('class') === 'vl-size-arrows vl-size-arrows--hidden');
arrows.dispose();
page.frame();
check('dispose takes it off the stage', !svgOf());
v.dispose();

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) {
  console.log(fails.map((f) => `  - ${f}`).join('\n'));
  process.exit(1);
}

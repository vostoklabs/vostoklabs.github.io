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
const { createViewer } = await import('../src/index');
const { sizeArrows } = await import('../src/size-arrows');
const { placeLabels } = await import('../src/size-arrows');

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

// Left as it was: no press target and still only a picture to a screen reader.
{
  v.camera.position.set(40, -60, 40);
  v.controls.update();
  arrows.set(box);
  page.frame();
  check('by default the words are a picture: no press target', dim(svg!, 0).children.every((c) => c.getAttribute('class') !== 'vl-size-arrows__hit'));
  check('by default it is hidden from a screen reader', svg!.getAttribute('aria-hidden') === 'true');
}

// A box turned as a whole: its arrows run along its own edges, on the sides facing the camera.
{
  const a = (40 * Math.PI) / 180, s = Math.sin(a), c = Math.cos(a), D = 20;
  // Turned about the back bottom edge and lifted, as a module frame does.
  const matrix = [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, D * s, 1];
  const turned = { min: [-10, -D, 0] as [number, number, number], max: [10, 0, 20] as [number, number, number], labels: box.labels, matrix };
  arrows.set(turned);
  page.frame();
  const place = (p: [number, number, number]): [number, number, number] => [p[0], p[1] * c - p[2] * s, p[1] * s + p[2] * c + D * s];
  const offT = Math.max(3, 0.08 * 20);
  const h = lineOf(dim(svg!, 2));
  // Camera on the +x, -y side: the height stands at the far (-x) end of the near (front) side.
  const low = place([-10 + offT * -1, -D, 0]);
  const top = place([-10 + offT * -1, -D, 20]);
  check('turned: the height runs up the box\'s own wall, from its floor', near(at(h, 1), onStage(low)) && near(at(h, 2), onStage(top)), `${at(h, 1)} against ${onStage(low)}`);
}

// Pressable: each size takes a press, with its axis and the middle of its line.
{
  const pressed: { axis: string; at: readonly [number, number] }[] = [];
  arrows.set({ ...box, onPress: (axis, at) => pressed.push({ axis, at }) });
  page.frame();
  type Hit = El & { dispatchEvent?: (e: { type: string; stopPropagation(): void; preventDefault(): void; key?: string }) => void; click?: () => void };
  const hitOf = (i: number) => dim(svg!, i).children.find((c) => c.getAttribute('class') === 'vl-size-arrows__hit') as Hit | undefined;
  check('pressable: a target over each size', !!hitOf(0) && !!hitOf(1) && !!hitOf(2));
  check('pressable: reachable by keyboard', hitOf(0)?.getAttribute('tabindex') === '0' && hitOf(0)?.getAttribute('role') === 'button');
  check('pressable: a screen reader is told what it changes', hitOf(2)?.getAttribute('aria-label') === 'Change 20 mm');
  check('pressable: no longer hidden from a screen reader', svg!.getAttribute('aria-hidden') === 'false');
  const line = lineOf(dim(svg!, 2));
  hitOf(2)!.dispatchEvent!({ type: 'click', stopPropagation() {}, preventDefault() {} });
  const [a, b] = [at(line, 1), at(line, 2)];
  check('a press names its axis and the middle of its line', pressed.length === 1 && pressed[0]!.axis === 'z' && near(pressed[0]!.at, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]), JSON.stringify(pressed));
  hitOf(0)!.dispatchEvent!({ type: 'keydown', key: 'Enter', stopPropagation() {}, preventDefault() {} });
  check('Enter is a press', pressed.length === 2 && pressed[1]!.axis === 'x');
  // A size that can be read and not pressed: only its own target stands down.
  arrows.set({ ...box, readOnly: ['z'], onPress: (axis, at) => pressed.push({ axis, at }) });
  page.frame();
  check('read only: that size takes no press', hitOf(2)?.getAttribute('display') === 'none' && hitOf(0)?.getAttribute('display') !== 'none');
  // Back to a plain picture: the target stands down.
  arrows.set(box);
  page.frame();
  check('pressable off again: the target stands down', hitOf(0)?.getAttribute('display') === 'none' && svg!.getAttribute('aria-hidden') === 'true');
}

// Words that would overlap slide apart along their own lines; a short arrow can be kept.
{
  const line = (a: readonly [number, number], b: readonly [number, number], words: string, labelAt?: number) => ({ a, b, words, ...(labelAt === undefined ? {} : { labelAt }) });
  // Two lines whose middles coincide: the second moves off along its own length.
  const crossing = [line([100, 200], [300, 200], 'Width 80 mm'), line([200, 100], [200, 300], 'Depth 60 mm')];
  placeLabels(crossing);
  check('words on crossing lines: the first stays in the middle', crossing[0]!.labelAt === undefined);
  check('words on crossing lines: the next slides along its own line', crossing[1]!.labelAt !== undefined && crossing[1]!.labelAt !== 0.5, String(crossing[1]!.labelAt));
  // Well apart: nothing moves.
  const apart = [line([100, 100], [300, 100], 'Width 80 mm'), line([100, 400], [300, 400], 'Depth 60 mm')];
  placeLabels(apart);
  check('words well apart stay in the middle', apart.every((l) => l.labelAt === undefined));
  // Nowhere clear along the line: left in the middle, not thrown off.
  const noRoom = [line([100, 200], [300, 200], 'A very long name for a size'), line([190, 195], [210, 205], 'A very long name for a size too')];
  placeLabels(noRoom);
  check('no clear place on the line: left in the middle', noRoom[1]!.labelAt === undefined);

  // Near enough end on to be 20 px long: left out by default, kept when asked.
  v.camera.position.set(0.01, -2, 120);
  v.controls.update();
  arrows.set(box);
  page.frame();
  check('a very short arrow is left out by default', dim(svg!, 2).getAttribute('class') === 'vl-size-arrows__dim vl-size-arrows__dim--off');
  arrows.set({ ...box, shortest: 1 });
  page.frame();
  check('asked to, it is kept', dim(svg!, 2).getAttribute('class') === 'vl-size-arrows__dim');
  // An axis with no words has no arrow.
  v.camera.position.set(40, -60, 40);
  v.controls.update();
  arrows.set({ min: box.min, max: box.max, labels: { y: 'Reach 40 mm' } });
  page.frame();
  check('only the axis with words is drawn', dim(svg!, 0).getAttribute('class') === 'vl-size-arrows__dim vl-size-arrows__dim--off' && dim(svg!, 1).getAttribute('class') === 'vl-size-arrows__dim' && dim(svg!, 2).getAttribute('class') === 'vl-size-arrows__dim vl-size-arrows__dim--off');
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

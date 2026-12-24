/*
  What the viewer must never do to the page round it, against a stand-in page and WebGL context
  (tests/support/page.ts): write a size in pixels on its canvas. The canvas fills its box by
  style and only the drawing buffer follows the box, so a stage being resized is never held open
  by the canvas inside it.

    pnpm --filter @vostok/viewer test
*/
import { installPage } from './support/page';
import { PARTS } from './support/parts';

const page = installPage();
const { createViewer } = await import('../src/index');

let pass = 0;
const fails: string[] = [];
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) pass++;
  else fails.push(name);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? `  —  ${detail}` : ''}`);
};
const stage = page.stage as unknown as HTMLElement;

{
  const v = createViewer(stage);
  const canvas = page.canvas();
  const style = () => `${canvas.style.display} ${canvas.style.width} ${canvas.style.height}`;
  const fills = () => style() === 'block 100% 100%';
  check('made: the canvas fills its box by style', fills(), style());
  check('made: its drawing buffer is the box, in pixels', canvas.width === 800 && canvas.height === 600, `${canvas.width}x${canvas.height}`);

  v.setParts(PARTS);
  page.stage.width = 640;
  page.stage.height = 480;
  page.window.dispatchEvent({ type: 'resize' });
  check('resized: the drawing buffer follows the box', canvas.width === 640 && canvas.height === 480, `${canvas.width}x${canvas.height}`);
  check('resized: the camera takes the new shape', Math.abs(v.camera.aspect - 640 / 480) < 1e-9);
  check('resized: no size in pixels on the canvas', fills(), style());

  await v.renderToPng();
  check('a picture taken: the drawing buffer is the box again', canvas.width === 640 && canvas.height === 480, `${canvas.width}x${canvas.height}`);
  check('a picture taken: no size in pixels on the canvas', fills(), style());

  await v.renderCoverPng();
  page.frame(2);
  check('a cover taken: the drawing buffer is the box again', canvas.width === 640 && canvas.height === 480, `${canvas.width}x${canvas.height}`);
  check('a cover taken: no size in pixels on the canvas', fills(), style());
  v.dispose();
}

console.log(`\nstability: ${pass} passed, ${fails.length} failed`);
if (fails.length) process.exit(1);

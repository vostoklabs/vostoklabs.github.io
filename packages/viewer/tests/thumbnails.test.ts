/*
  The thumbnail painter (`thumbnailPainter`), run against the stand-in page and WebGL context
  (tests/support/page.ts): a picture drawn once per key, the one asked for longest ago going
  first, `forget` and `dispose`, the viewer that draws them gone once the painter has been idle
  and back when the next picture is asked for, and null with no WebGL.

    pnpm --filter @vostok/viewer test
*/
import { installPage } from './support/page';
import { PARTS } from './support/parts';

const page = installPage();
const { thumbnailPainter } = await import('../src/index');
type ViewerPart = import('../src/index').ViewerPart;

let pass = 0;
const fails: string[] = [];
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) pass++;
  else fails.push(name);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? `  —  ${detail}` : ''}`);
};

/** Pictures read off a canvas so far, and their sizes. */
const reads = () => page.log.filter((l) => l.startsWith('toDataURL('));
const drawn = () => reads().length;
/** WebGL contexts handed back to the browser. */
const lost = () => page.log.filter((l) => l === 'WEBGL_lose_context.loseContext()').length;
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/* ------------------------------------------------------------------ one picture per key */

{
  const p = thumbnailPainter({ idleMs: 20 });
  let built = 0;
  const parts = (): ViewerPart[] => (built++, PARTS);
  const before = drawn();
  const a = p.paint('a', parts);
  check('a picture: a PNG data URL, drawn at the default 160 px square', !!a?.startsWith('data:image/png') && drawn() === before + 1 && reads().at(-1) === 'toDataURL(image/png) 160x160', reads().at(-1));
  check('the same key again: the same picture, nothing built or drawn', p.paint('a', parts) === a && built === 1 && drawn() === before + 1);
  check('the viewer drawing it runs no frame loop', page.pendingFrames() === 0, `${page.pendingFrames()} frames waiting`);
  p.paint('tall', PARTS, { height: 120 });
  check('a shot of its own: 160 wide, 120 tall', reads().at(-1) === 'toDataURL(image/png) 160x120', reads().at(-1));
  p.dispose();
}

{
  const p = thumbnailPainter({ edge: 64, how: { height: 32 }, idleMs: 20 });
  p.paint('x', PARTS);
  const own = reads().at(-1);
  p.paint('y', PARTS, { height: 48 });
  check('the painter\'s edge and shot, and a paint that says otherwise', own === 'toDataURL(image/png) 64x32' && reads().at(-1) === 'toDataURL(image/png) 64x48', `${own}, ${reads().at(-1)}`);
  p.dispose();
}

/* ------------------------------------------------------------------ what is kept */

{
  const p = thumbnailPainter({ keep: 2, idleMs: 20 });
  p.paint('a', PARTS);
  p.paint('b', PARTS);
  p.paint('a', PARTS); // asked for again: now the newest
  const before = drawn();
  p.paint('c', PARTS); // one too many: b goes, the one asked for longest ago
  p.paint('a', PARTS);
  p.paint('c', PARTS);
  check('keep: the one asked for longest ago goes, not the one made first', drawn() === before + 1);
  p.paint('b', PARTS);
  check('keep: a picture that went is drawn again when asked for', drawn() === before + 2);
  p.dispose();
}

{
  const p = thumbnailPainter({ idleMs: 20 });
  for (const key of ['colour:red', 'colour:blue', 'shape:star']) p.paint(key, PARTS);
  p.forget('colour:');
  let before = drawn();
  p.paint('shape:star', PARTS);
  check('forget(prefix): a picture whose key does not start with it is kept', drawn() === before);
  p.paint('colour:red', PARTS);
  p.paint('colour:blue', PARTS);
  check('forget(prefix): the ones whose key does are drawn again', drawn() === before + 2);
  p.forget();
  before = drawn();
  p.paint('shape:star', PARTS);
  p.paint('colour:red', PARTS);
  check('forget(): every picture is drawn again', drawn() === before + 2);
  p.dispose();
}

{
  const p = thumbnailPainter({ idleMs: 20 });
  p.paint('x', PARTS);
  const canvas = page.canvas();
  const read = canvas.toDataURL;
  canvas.toDataURL = () => {
    throw new Error('the canvas cannot be read');
  };
  const failed = p.paint('y', PARTS);
  canvas.toDataURL = read;
  const before = drawn();
  check('a picture that cannot be read: null, and not kept', failed === null && p.paint('y', PARTS) !== null && drawn() === before + 1);
  p.dispose();
}

/* ------------------------------------------------------------------ the viewer, idle and disposed */

{
  const p = thumbnailPainter({ idleMs: 80 });
  const lostBefore = lost();
  p.paint('a', PARTS);
  const first = page.canvas();
  await wait(50);
  p.paint('b', PARTS); // a picture drawn: the wait starts again
  await wait(50);
  check('idle: the viewer stays while pictures keep coming', lost() === lostBefore);
  await wait(80);
  check('idle: once none has been drawn for idleMs, the viewer goes and its context is handed back', lost() === lostBefore + 1);
  p.paint('a', PARTS);
  check('idle: a picture kept is handed back without a new viewer', page.canvas() === first);
  p.paint('c', PARTS);
  check('idle: the next picture drawn makes a new viewer', page.canvas() !== first);
  p.dispose();
  check('dispose: the viewer goes at once', lost() === lostBefore + 2);
  await wait(120);
  check('dispose: and the idle wait with it, so nothing is let go twice', lost() === lostBefore + 2);
  const before = drawn();
  p.paint('a', PARTS);
  check('dispose: the pictures go too; a later paint starts again', drawn() === before + 1);
  p.dispose();
}

{
  const p = thumbnailPainter({ idleMs: 30 });
  const lostBefore = lost();
  let threw = false;
  try {
    p.paint('broken', () => {
      throw new Error('no parts');
    });
  } catch {
    threw = true;
  }
  await wait(60);
  check('parts that throw: the error reaches the caller, and the viewer still goes when idle', threw && lost() === lostBefore + 1);
}

/* ------------------------------------------------------------------ no WebGL */

{
  // A page whose canvases give no WebGL context: three.js refuses to start.
  const make = document.createElement.bind(document);
  let canvases = 0;
  (document as { createElement: unknown }).createElement = (tag: string) => {
    const el = make(tag);
    if (tag === 'canvas') {
      canvases++;
      (el as unknown as { getContext: () => null }).getContext = () => null;
    }
    return el;
  };
  const quiet = console.error;
  console.error = () => {};
  const p = thumbnailPainter({ idleMs: 20 });
  let built = 0;
  const first = p.paint('a', () => (built++, PARTS));
  const tried = canvases;
  const second = p.paint('b', () => (built++, PARTS));
  console.error = quiet;
  (document as { createElement: unknown }).createElement = make;
  check('no WebGL: null, and the parts are never built', first === null && second === null && built === 0);
  check('no WebGL: it is tried once, not on every picture', tried > 0 && canvases === tried, `${tried} then ${canvases} canvases`);
  p.dispose();
}

console.log(`\nthumbnails: ${pass} passed, ${fails.length} failed`);
if (fails.length) process.exit(1);

/*
  The snow (`ViewerOptions.snow`, `setSnow`), run against the stand-in page and WebGL context
  (tests/support/page.ts): off by default with nothing added and nothing listening; on, one draw
  of a few flakes a frame, all of them behind the model from wherever the camera looks; none
  while the page asks for reduced motion, by its own setting or the system's, and back when it
  stops asking; never in a picture; the theme's colours; and the build plate, hidden, staying
  hidden through a new plate and a new theme.

    pnpm --filter @vostok/viewer test
*/
import * as THREE from 'three';
import { installPage } from './support/page';
import { PARTS } from './support/parts';

const page = installPage();

/* The page's styles, as the kit's stylesheet gives them: the ambient tier and the theme's colours. */
const THEMES: Record<string, Record<string, string>> = {
  dark: { '--bg': '#101620', '--panel': '#171e2a', '--text': '#e6ebf2' },
  light: { '--bg': '#eef1f6', '--panel': '#ffffff', '--text': '#16202f' },
};
let ambient = '12000ms';
(globalThis as { getComputedStyle: unknown }).getComputedStyle = () => ({
  getPropertyValue: (name: string) => {
    if (name === '--dur-ambient') return ambient;
    const theme = document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
    return THEMES[theme]![name] ?? '';
  },
});

/* The system's reduced-motion setting, which a test flips. */
let systemReduces = false;
const systemListeners = new Set<() => void>();
(window as unknown as { matchMedia: unknown }).matchMedia = (query: string) => ({
  media: query,
  get matches() {
    return query.includes('reduce') && systemReduces;
  },
  addEventListener: (_type: string, fn: () => void) => void systemListeners.add(fn),
  removeEventListener: (_type: string, fn: () => void) => void systemListeners.delete(fn),
});
const setSystemReduces = (on: boolean) => {
  systemReduces = on;
  for (const fn of [...systemListeners]) fn();
};

/* Observers watching `<html data-motion>`, counted. */
let motionObservers = 0;
const Observer = (globalThis as unknown as { MutationObserver: new (cb: () => void) => { observe(t: unknown, o?: { attributeFilter?: string[] }): void; disconnect(): void } }).MutationObserver;
(globalThis as { MutationObserver: unknown }).MutationObserver = class extends Observer {
  private motion = false;
  observe(target: unknown, o?: { attributeFilter?: string[] }) {
    super.observe(target, o);
    if (o?.attributeFilter?.includes('data-motion') && !this.motion) {
      this.motion = true;
      motionObservers++;
    }
  }
  disconnect() {
    super.disconnect();
    if (this.motion) motionObservers--;
    this.motion = false;
  }
};

const { createViewer, thumbnailPainter } = await import('../src/index');
type Viewer = import('../src/index').Viewer;

let pass = 0;
const fails: string[] = [];
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) pass++;
  else fails.push(name);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? `  —  ${detail}` : ''}`);
};
const stage = page.stage as unknown as HTMLElement;

/** The snow on the stage, or null. */
const snowOf = (v: Viewer) => (v.scene.children.find((o) => (o as THREE.Points).isPoints) as THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> | undefined) ?? null;
/** Draw calls the last frame made, and those of them that drew points. */
function lastFrame(): { draws: number; points: string[] } {
  const before = page.log.length;
  page.frame();
  const lines = page.log.slice(before).filter((l) => l.startsWith('draw'));
  return { draws: lines.length, points: lines.filter((l) => l.includes('POINTS')) };
}

/* ------------------------------------------------------------------ off, by default */

{
  const v = createViewer(stage);
  v.setParts(PARTS);
  const { draws, points } = lastFrame();
  const geometries = v.renderer.info.memory.geometries;
  check('default: no snow in the scene', snowOf(v) === null);
  check('default: nothing drawn as points', points.length === 0, `${draws} draws`);
  check('default: nothing listens for the motion setting', motionObservers === 0 && systemListeners.size === 0);

  v.setSnow(true);
  const flakes = snowOf(v);
  const on = lastFrame();
  check('setSnow(true): the flakes are in the scene', !!flakes && flakes.geometry.getAttribute('position').count > 0);
  check('setSnow(true): one more draw a frame, of every flake as a point', on.draws === draws + 1 && on.points.length === 1 && on.points[0]!.endsWith(`, 0, ${flakes?.geometry.getAttribute('position').count})`), on.points.join(' '));
  check('setSnow(true): the motion setting is listened for, once', motionObservers === 1 && systemListeners.size === 1);
  v.setSnow(true);
  check('setSnow(true) again: still one snow and one listener', v.scene.children.filter((o) => (o as THREE.Points).isPoints).length === 1 && motionObservers === 1 && systemListeners.size === 1);

  let freed = false;
  flakes?.geometry.addEventListener('dispose', () => (freed = true));
  v.setSnow(false);
  const off = lastFrame();
  check('setSnow(false): the flakes are gone from the scene, and freed', snowOf(v) === null && freed);
  check('setSnow(false): the frame is what it was before the snow', off.draws === draws && off.points.length === 0, `${off.draws} draws`);
  check('setSnow(false): nothing listens for the motion setting', motionObservers === 0 && systemListeners.size === 0);
  check('setSnow(false): nothing left on the GPU for it', v.renderer.info.memory.geometries === geometries, `${v.renderer.info.memory.geometries} geometries, ${geometries} before`);
  v.dispose();
}

/* ------------------------------------------------------------------ behind the model */

{
  const v = createViewer(stage, { snow: true });
  v.setParts(PARTS, true);
  const flakes = snowOf(v)!;
  check('{ snow: true }: snow from the start', !!flakes);
  const mat = flakes.material;
  check('the flakes are depth-tested and write no depth: the model hides them', mat.depthTest && !mat.depthWrite && mat.transparent);

  /** Whether every point of every part is nearer the camera than the front of the snow. */
  function allBehind(): { ok: boolean; detail: string } {
    page.frame();
    const front = (mat.uniforms.slab!.value as THREE.Vector2).x;
    const back = (mat.uniforms.slab!.value as THREE.Vector2).y;
    let deepest = -Infinity;
    const p = new THREE.Vector3();
    for (const mesh of v.partMeshes()) {
      const pos = mesh.geometry.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        p.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld).applyMatrix4(v.camera.matrixWorldInverse);
        deepest = Math.max(deepest, -p.z);
      }
    }
    return { ok: deepest < front && front <= back, detail: `model reaches ${deepest.toFixed(2)} deep, the snow starts at ${front.toFixed(2)} and ends at ${back.toFixed(2)}` };
  }
  let r = allBehind();
  check('every flake is further than every point of the model', r.ok, r.detail);
  for (const view of ['front', 'top', 'right', 'iso'] as const) {
    v.setView(view);
    r = allBehind();
    check(`from the ${view}: still all behind it`, r.ok, r.detail);
  }
  v.camera.position.set(0, 0, -80); // from below, orbited by hand
  v.controls.update();
  r = allBehind();
  check('from below: still all behind it', r.ok, r.detail);
  v.setParts([...PARTS, { ...PARTS[0]!, positions: PARTS[0]!.positions.map((x) => x * 3) }]);
  r = allBehind();
  check('the model grows: the snow moves back with it', r.ok, r.detail);
  v.setParts([]);
  r = allBehind();
  check('no model: the snow still falls', r.ok && snowOf(v) === flakes, r.detail);
  v.dispose();
  check('dispose: the snow is gone and nothing listens', snowOf(v) === null && motionObservers === 0 && systemListeners.size === 0);
}

/* ------------------------------------------------------------------ reduced motion */

{
  page.setMotion('reduced');
  const v = createViewer(stage, { snow: true });
  v.setParts(PARTS);
  check('data-motion="reduced": no snow', snowOf(v) === null && lastFrame().points.length === 0);
  page.setMotion('full');
  check('data-motion turns "full" while the page is open: the snow starts', snowOf(v) !== null && lastFrame().points.length === 1);
  page.setMotion('reduced');
  check('and "reduced" again: it stops', snowOf(v) === null && lastFrame().points.length === 0);

  page.setMotion(null);
  check('no data-motion, the system allows motion: snow', snowOf(v) !== null);
  setSystemReduces(true);
  check('the system asks for reduced motion while the page is open: it stops', snowOf(v) === null);
  page.setMotion('full');
  check('data-motion="full" outranks the system: snow', snowOf(v) !== null);
  page.setMotion(null);
  check('back to the system, which still reduces: none', snowOf(v) === null);
  setSystemReduces(false);
  check('the system stops asking: it falls again', snowOf(v) !== null);

  v.setSnow(false);
  page.setMotion('full');
  setSystemReduces(false);
  check('snow turned off: a motion change does not start it', snowOf(v) === null);
  page.setMotion(null);
  v.dispose();
}

/* ------------------------------------------------------------------ no kit stylesheet */

{
  ambient = '';
  const v = createViewer(stage, { snow: true });
  check('a page without the ambient tier: no snow', snowOf(v) === null);
  ambient = '12s';
  v.setSnow(true);
  check('the tier in seconds reads as well', snowOf(v) !== null);
  ambient = '12000ms';
  v.dispose();
}

/* ------------------------------------------------------------------ the theme */

{
  const v = createViewer(stage, { snow: true });
  const u = () => snowOf(v)!.material.uniforms;
  /** The flakes' colour as sRGB bytes. */
  const rgb = () => {
    const c = (u().colour!.value as THREE.Color).clone().convertLinearToSRGB();
    return [c.r, c.g, c.b].map((x) => Math.round(x * 255));
  };
  const near = (a: number[], b: number[], by: number) => a.every((x, i) => Math.abs(x - b[i]!) <= by);
  check('dark: a flake is the theme\'s text colour, near enough unshaded', near(rgb(), [0xe6, 0xeb, 0xf2], 3), rgb().join(' '));
  page.setTheme('light');
  check('light: a flake is the white of the panels shaded to a soft grey, darker than the background and far lighter than the text',
    rgb().every((x) => x > 0xa0 && x < 0xe0), rgb().join(' '));
  page.setTheme('dark');
  check('dark again', near(rgb(), [0xe6, 0xeb, 0xf2], 3), rgb().join(' '));
  v.dispose();
}

/* ------------------------------------------------------------------ never in a picture */

{
  const v = createViewer(stage, { snow: true });
  v.setParts(PARTS, true);
  page.frame();
  const flakes = snowOf(v)!;
  // Each render, marked in the log with whether the snow was in it.
  const render = v.renderer.render.bind(v.renderer);
  v.renderer.render = (scene, camera) => {
    page.log.push(`render, snow ${flakes.visible ? 'in' : 'out'}`);
    render(scene, camera);
  };
  const from = page.log.length;
  v.renderThumbnail(96);
  v.renderThumbnail(96, PARTS, { direction: [0, -1, 0], height: 64 });
  await v.renderCoverPng();
  await v.renderCoverPng({ angle: 'view', edge: 256 });
  await v.renderToPng();
  const lines = page.log.slice(from);
  const shots = lines.flatMap((l, i) => (l.startsWith('toDataURL') || l.startsWith('toBlob') ? [i] : []));
  const drawnWith = shots.map((i) => {
    const at = lines.slice(0, i).map((l) => l.startsWith('render,')).lastIndexOf(true);
    return { render: lines[at]!, points: lines.slice(at, i).filter((l) => l.startsWith('draw') && l.includes('POINTS')).length };
  });
  check('five pictures taken', shots.length === 5, `${shots.length}`);
  check('every picture is drawn without the snow', drawnWith.every((d) => d.render === 'render, snow out' && d.points === 0), JSON.stringify(drawnWith));
  check('the stage has its snow back after them', flakes.visible && snowOf(v) === flakes && lastFrame().points.length === 1);

  const painter = thumbnailPainter({ idleMs: 20 });
  const before = page.log.length;
  painter.paint('a', PARTS);
  check('the thumbnail painter draws no snow', !page.log.slice(before).some((l) => l.startsWith('draw') && l.includes('POINTS')));
  painter.dispose();
  v.dispose();
}

/* ------------------------------------------------------------------ the plate stays hidden */

{
  const v = createViewer(stage, { snow: true });
  v.setParts(PARTS, true);
  page.frame();
  const plate = v.scene.children.find((o) => o.renderOrder === -1)!;
  const camera = v.camera.position.clone();
  v.setPlateVisible(false);
  page.frame();
  check('setPlateVisible(false): the plate is hidden, and the camera has not moved', !plate.visible && v.camera.position.distanceTo(camera) < 1e-9);
  v.setPlate('a1mini');
  page.frame();
  check('a new plate: still hidden', !plate.visible && plate.children.length > 0);
  v.setPlate('grid');
  page.setTheme('light');
  page.frame();
  check('the grid, and a new theme: still hidden', !plate.visible);
  page.setTheme('dark');
  v.renderThumbnail(64);
  await v.renderCoverPng();
  page.frame();
  check('after pictures: still hidden', !plate.visible);
  v.setPlateVisible(true);
  check('setPlateVisible(true): shown', plate.visible);
  v.dispose();
}

console.log(`\nsnow: ${pass} passed, ${fails.length} failed`);
if (fails.length) process.exit(1);

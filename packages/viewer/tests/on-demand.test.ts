/*
  A stage that works only when there is something new (`onDemand`, `keepPrograms`, `plateHidden`),
  and one that draws a surface worked out ahead (`ViewerPart.normals`).

    pnpm --filter @vostok/viewer test

  Against the stand-in page and WebGL context (tests/support/page.ts):
    onDemand      a frame is drawn for each change (parts, colour, offset, a view, an orbit as it
                  eases out, the theme, the plate, a hover, `requestFrame`) and none while nothing
                  changes; every frame while an onFrame hook is set; without it, every frame is
                  drawn as always. In the relief look the shadow map is drawn again only when the
                  parts, the camera or the light have moved, for a picture and back.
    keepPrograms  a rebuild compiles no shader program again; without it, it does.
    plateHidden   nothing is built for the plate until it is first shown.
    normals       a part handed its normals and shade is drawn with them.
*/
import * as THREE from 'three';
import { installPage } from './support/page';
import { PARTS, RED, tetra } from './support/parts';

const page = installPage();
const { createViewer } = await import('../src/index');
const { creasedSurface } = await import('../src/surface');
type Viewer = import('../src/index').Viewer;

let pass = 0;
const fails: string[] = [];
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) pass++;
  else fails.push(name);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? `  —  ${detail}` : ''}`);
};
const stage = page.stage as unknown as HTMLElement;

/** Count the frames a viewer draws, and how many of them drew its shadow map. */
function counted(v: Viewer) {
  const n = { frames: 0, shadows: 0 };
  const render = v.renderer.render.bind(v.renderer);
  v.renderer.render = (scene, camera) => {
    n.frames++;
    render(scene, camera);
  };
  const map = v.renderer.shadowMap;
  const drawShadows = map.render.bind(map);
  map.render = (...args: Parameters<typeof map.render>) => {
    if (map.enabled && (map.autoUpdate || map.needsUpdate)) n.shadows++;
    drawShadows(...args);
  };
  return n;
}
/** The frames drawn by running `count` animation frames after `act`. */
function framesAfter(n: { frames: number }, act: () => void, count = 4): number {
  const before = n.frames;
  act();
  page.frame(count);
  return n.frames - before;
}

{
  const v = createViewer(stage, { onDemand: true });
  const n = counted(v);
  page.frame(3);
  check('onDemand: the first frame is drawn, then none while nothing changes', framesAfter(n, () => {}, 5) === 0, `${n.frames} drawn`);
  check('onDemand: new parts draw one frame', framesAfter(n, () => v.setParts(PARTS, true)) === 1);
  check('onDemand: a colour', framesAfter(n, () => v.setPartColor(0, [10, 10, 200])) === 1);
  check('onDemand: an offset', framesAfter(n, () => v.setPartOffset(1, [1, 0, 0])) === 1);
  check('onDemand: a part hidden', framesAfter(n, () => v.setPartVisible(2, false)) === 1);
  check('onDemand: a view', framesAfter(n, () => v.setView('front')) >= 1);
  check('onDemand: the theme', framesAfter(n, () => page.setTheme('light')) === 1);
  check('onDemand: the plate shown', framesAfter(n, () => v.setPlateVisible(false)) === 1);
  check('onDemand: a highlight', framesAfter(n, () => v.highlightPart(0)) === 1);
  check('onDemand: requestFrame', framesAfter(n, () => v.requestFrame()) === 1);
  // An orbit: the camera moved as a drag moves it, then eased out by the controls' damping.
  const eased = framesAfter(n, () => {
    v.camera.position.applyAxisAngle(new THREE.Vector3(0, 0, 1), 0.3);
  }, 30);
  check('onDemand: an orbit draws its frames, then stops', eased >= 1 && framesAfter(n, () => {}, 5) === 0, `${eased} frames`);
  const stop = v.onFrame(() => {});
  check('onDemand: every frame while an onFrame hook is set', framesAfter(n, () => {}, 5) === 5);
  stop();
  page.frame(1);
  check('onDemand: and none once it is gone', framesAfter(n, () => {}, 5) === 0);
  v.dispose();
  page.setTheme('dark');
}
{
  const v = createViewer(stage);
  const n = counted(v);
  v.setParts(PARTS, true);
  check('without onDemand: every frame is drawn, as always', framesAfter(n, () => {}, 5) === 5);
  check('and the shadow map stays off outside the relief look', !v.renderer.shadowMap.enabled);
  v.dispose();
}
{
  const v = createViewer(stage, { look: 'relief', onDemand: true });
  const n = counted(v);
  v.setParts(PARTS, true);
  page.frame(1);
  const shadowsAfter = (act: () => void, count = 3) => {
    const before = n.shadows;
    act();
    page.frame(count);
    return n.shadows - before;
  };
  check('relief on demand: the shadow map is not drawn every frame', v.renderer.shadowMap.autoUpdate === false);
  check('relief on demand: new parts draw it once', shadowsAfter(() => v.setParts([...PARTS, tetra(20, 0, 0, 5, RED)])) === 1);
  check('relief on demand: a colour draws a frame and no shadow', shadowsAfter(() => v.setPartColor(0, [0, 0, 0])) === 0 && framesAfter(n, () => v.setPartColor(0, [9, 9, 9])) === 1);
  check('relief on demand: a part moved draws it', shadowsAfter(() => v.setPartOffset(0, [2, 0, 0])) === 1);
  check('relief on demand: a part hidden draws it', shadowsAfter(() => v.setPartVisible(3, false)) === 1);
  check('relief on demand: the camera turned draws it, the light turning with it', shadowsAfter(() => v.setView('left'), 1) === 1);
  check('relief on demand: a requested frame with nothing moved draws none', shadowsAfter(() => v.requestFrame()) === 0);
  const before = n.shadows;
  v.renderThumbnail(64, [tetra(0, 0, 0, 9, RED)]);
  const forPicture = n.shadows - before;
  check('relief on demand: a picture of other parts draws it for the picture, then for the stage again', forPicture === 2, `${forPicture}`);
  v.dispose();
}
{
  /** Shader programs made and deleted while `act` runs and a frame is drawn. */
  const programs = (act: () => void) => {
    const from = page.log.length;
    act();
    page.frame(1);
    const made = page.log.slice(from).filter((l) => l.startsWith('createProgram(')).length;
    const deleted = page.log.slice(from).filter((l) => l.startsWith('deleteProgram(')).length;
    return { made, deleted };
  };
  const parts = (shift: number) => PARTS.map((p, i) => tetra(i * 5 + shift, 0, 0, 4, p.color));
  for (const keep of [false, true]) {
    const v = createViewer(stage, { look: 'relief', keepPrograms: keep, onDemand: true });
    programs(() => v.setParts(parts(0), true));
    const again = programs(() => v.setParts(parts(1)));
    if (keep) check('keepPrograms: a rebuild compiles no program again, and lets none go', again.made === 0 && again.deleted === 0, JSON.stringify(again));
    else check('without it: a rebuild lets the programs go and compiles them again', again.made > 0 && again.deleted > 0, JSON.stringify(again));
    if (keep) {
      const held = v.renderer.info.memory.geometries;
      v.dispose();
      check('keepPrograms: dispose lets go of everything still waiting', v.renderer.info.memory.geometries === 0 && held > 0);
    } else v.dispose();
  }
}
{
  const plateOf = (v: Viewer) => v.scene.children.find((o) => o.renderOrder === -1)!;
  const lazy = createViewer(stage, { plateHidden: true });
  const plate = plateOf(lazy);
  check('plateHidden: the plate starts hidden, with nothing built in it', !plate.visible && plate.children.length === 0);
  lazy.setPlate('grid');
  check('plateHidden: a choice before it shows builds nothing yet', plate.children.length === 0);
  lazy.setPlateVisible(true);
  check('plateHidden: shown, it is built', plate.visible && plate.children.length > 0, `${plate.children.length} children`);
  lazy.dispose();
  const plain = createViewer(stage);
  check('without plateHidden: built and shown at once', plateOf(plain).visible && plateOf(plain).children.length > 0);
  plain.dispose();
}
{
  // A part handed its surface: drawn with it.
  const t = tetra(0, 0, 0, 10, RED);
  const s = creasedSurface(t.positions, t.indices, { cavity: true });
  const v = createViewer(stage, { look: 'relief' });
  v.setParts([{ ...t, positions: s.positions, indices: s.indices, normals: s.normals, shade: s.shade }, { ...t, name: 'bare', positions: s.positions, indices: s.indices, normals: s.normals, cavity: true }], true);
  const [shaded, bare] = v.partMeshes();
  const mat = (m: THREE.Mesh) => m.material as THREE.MeshStandardMaterial;
  check('normals: the part is drawn with its own normals and its shade',
    shaded!.geometry.getAttribute('normal').array === s.normals && shaded!.geometry.getAttribute('color')?.array === s.shade && mat(shaded!).vertexColors);
  check('normals: with no shade there is no colour, whatever cavity says', bare!.geometry.getAttribute('color') === undefined && !mat(bare!).vertexColors);
  v.dispose();
}

console.log(`\non-demand: ${pass} passed, ${fails.length} failed`);
if (fails.length) process.exit(1);

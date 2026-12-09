/*
  A part's finish (`ViewerPart.finish`) and what it reflects (`ViewerOptions.environment`), run
  against the stand-in page and WebGL context (tests/support/page.ts).

    pnpm --filter @vostok/viewer test

  First that a part with no finish, in a viewer with no environment asked for, gets the material
  every part has always had, parameter for parameter, on the stage and in a thumbnail; then each
  finish and the room environment doing what they say, in the stage, a thumbnail and a thumbnail
  painter; then that dispose lets go of the environment and every material with the rest.
*/
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { installPage } from './support/page';
import { PARTS, RED, tetra } from './support/parts';

const page = installPage();
const { createViewer, thumbnailPainter } = await import('../src/index');
type Viewer = import('../src/index').Viewer;
type ViewerPart = import('../src/index').ViewerPart;

let pass = 0;
const fails: string[] = [];
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) pass++;
  else fails.push(name);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? `  —  ${detail}` : ''}`);
};
const stage = page.stage as unknown as HTMLElement;
const GOLD: [number, number, number] = [201, 162, 39];

const srgb = (c: [number, number, number]) => new THREE.Color().setRGB(c[0] / 255, c[1] / 255, c[2] / 255, THREE.SRGBColorSpace);
/** Everything a material is made with, as three writes it down, less what names this one copy. */
function paramsOf(m: THREE.Material): string {
  // A picture on the stand-in page cannot be written out, and three says so: its map is still
  // named, which is what is compared.
  const warn = console.warn;
  console.warn = () => {};
  let json: Record<string, unknown>;
  try {
    json = m.toJSON() as unknown as Record<string, unknown>;
  } finally {
    console.warn = warn;
  }
  delete json.uuid;
  delete json.metadata;
  return JSON.stringify(json);
}
/** The material every part was drawn with before finishes, written out as it was. */
const matte = (color: [number, number, number], extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color: srgb(color), metalness: 0, roughness: 0.5, side: THREE.DoubleSide, ...extra });
const materialsOf = (v: Viewer) => v.partMeshes().map((m) => m.material as THREE.MeshStandardMaterial);

/** The rooms drawn into an environment, counted wherever a viewer is made. */
let roomsDrawn = 0;
const fromScene = THREE.PMREMGenerator.prototype.fromScene;
THREE.PMREMGenerator.prototype.fromScene = function (...args: Parameters<typeof fromScene>) {
  roomsDrawn++;
  return fromScene.apply(this, args);
};

/** What the frames drawn in one call of `fn` are drawn with: for each, whether the scene had an
 *  environment; and for a picture's frame, the one drawn with the plate (drawn first, at render
 *  order -1) hidden, the material of every mesh in a visible group. A viewer's own frames, the
 *  one it draws as it is made and the stage put back after a picture, show the plate. */
function drawnWith(fn: () => unknown): { environment: boolean[]; materials: THREE.MeshStandardMaterial[] } {
  const seen = { environment: [] as boolean[], materials: [] as THREE.MeshStandardMaterial[] };
  // The renderer calls a scene's onBeforeRender as it starts to draw it: three's own is a no-op
  // on Object3D, so one on Scene stands in front of it until it is deleted.
  const proto = THREE.Scene.prototype as THREE.Scene & { onBeforeRender: THREE.Object3D['onBeforeRender'] };
  proto.onBeforeRender = function (this: THREE.Scene) {
    // Not the room itself, drawn into the environment as a viewer is made.
    if (this instanceof RoomEnvironment) return;
    seen.environment.push(this.environment !== null);
    if (this.children.some((o) => o.renderOrder === -1 && o.visible)) return;
    for (const o of this.children) {
      if (!(o instanceof THREE.Group) || !o.visible) continue;
      o.traverse((c) => {
        if (c instanceof THREE.Mesh && c.material instanceof THREE.MeshStandardMaterial && !seen.materials.includes(c.material)) seen.materials.push(c.material);
      });
    }
  };
  try {
    fn();
  } finally {
    delete (proto as Partial<typeof proto>).onBeforeRender;
  }
  return seen;
}

const UV = new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]);
function picture(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 16;
  return c;
}

/* ------------------------------------------------------------------ no finish, no environment */

{
  const before = roomsDrawn;
  const v = createViewer(stage);
  check('default: one room is drawn into the environment, as always', roomsDrawn === before + 1 && !!v.scene.environment);
  const sky = picture();
  v.setParts([...PARTS, tetra(9, 9, 0, 4, RED, { opacity: 0.4 }), tetra(-9, 9, 0, 4, RED, { uv: UV, texture: sky })]);
  page.frame();
  const got = materialsOf(v);
  const want = [
    ...PARTS.map((p) => matte(p.color)),
    matte(RED, { transparent: true, opacity: 0.4, depthWrite: false }),
    matte(RED, { color: 0xffffff, map: got[4]!.map }),
  ];
  check('default: every part is a MeshStandardMaterial', got.every((m) => m.type === 'MeshStandardMaterial'), got.map((m) => m.type).join());
  check('default: with every parameter it has always had, a see-through part and a picture too',
    got.length === want.length && got.every((m, i) => paramsOf(m) === paramsOf(want[i]!)),
    got.map((m, i) => (paramsOf(m) === paramsOf(want[i]!) ? 'same' : `${paramsOf(m)} vs ${paramsOf(want[i]!)}`)).join(' | '));
  const shot = drawnWith(() => v.renderThumbnail(64, PARTS));
  check('default: a thumbnail of other parts draws them with the same material',
    shot.materials.length === PARTS.length && shot.materials.every((m, i) => paramsOf(m) === paramsOf(matte(PARTS[i]!.color))), `${shot.materials.length} materials`);
  for (const m of want) m.dispose();
  v.dispose();
}

{
  const before = roomsDrawn;
  const v = createViewer(stage, { look: 'soft' });
  check('default: the soft look still has no environment', v.scene.environment === null && roomsDrawn === before);
  v.setParts(PARTS);
  check('default: and its parts the same material',
    materialsOf(v).every((m, i) => m.type === 'MeshStandardMaterial' && paramsOf(m) === paramsOf(matte(PARTS[i]!.color))));
  v.dispose();
}

/* ------------------------------------------------------------------ the room environment */

{
  const before = roomsDrawn;
  const v = createViewer(stage, { look: 'soft', environment: 'room' });
  const env = v.scene.environment;
  check('environment: the soft look gets a room to reflect, drawn once', roomsDrawn === before + 1 && env instanceof THREE.Texture && env.mapping === THREE.CubeUVReflectionMapping, String(env?.mapping));
  check('environment: and keeps its own light', v.renderer.toneMapping === THREE.NoToneMapping && v.scene.children.filter((o) => (o as THREE.Light).isLight).length === 3);
  page.setTheme('light');
  check('environment: a theme change leaves it as it is', v.scene.environment === env);
  page.setTheme('dark');
  v.dispose();
}

{
  const before = roomsDrawn;
  const v = createViewer(stage, { environment: 'room' });
  check('environment: the studio look, which has one already, is not given a second', roomsDrawn === before + 1 && !!v.scene.environment);
  v.dispose();
}

/* ------------------------------------------------------------------ finishes */

const glossy = (extra: Partial<ViewerPart> = {}) => tetra(0, 0, 0, 10, RED, { finish: 'gloss', ...extra });
const golden = (extra: Partial<ViewerPart> = {}) => tetra(12, 0, 0, 10, GOLD, { finish: 'metal', ...extra });

{
  const v = createViewer(stage, { look: 'soft', environment: 'room' });
  v.setParts([glossy(), golden(), tetra(-12, 0, 0, 10, RED)]);
  page.frame();
  const [g, m, plain] = materialsOf(v) as [THREE.MeshPhysicalMaterial, THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];
  check('gloss: a MeshPhysicalMaterial in the part\'s colour, under a full, smooth clear coat that alone reflects',
    g.type === 'MeshPhysicalMaterial' && g.color.equals(srgb(RED)) && g.metalness === 0 && g.roughness === 0.5 && g.specularIntensity === 0
      && g.clearcoat === 1 && g.clearcoatRoughness === 0.06 && g.side === THREE.DoubleSide,
    `${g.type} metalness ${g.metalness} roughness ${g.roughness} specular ${g.specularIntensity} clearcoat ${g.clearcoat}/${g.clearcoatRoughness}`);
  check('metal: mostly metal and satin, in the part\'s colour',
    m.type === 'MeshStandardMaterial' && m.color.equals(srgb(GOLD)) && m.metalness === 0.9 && m.roughness === 0.32 && m.side === THREE.DoubleSide,
    `${m.type} metalness ${m.metalness} roughness ${m.roughness}`);
  check('a part with no finish beside them is matte, as always', paramsOf(plain) === paramsOf(matte(RED)));
  v.setPartColor(0, GOLD);
  check('gloss: setPartColor recolours it and leaves the coat', g.color.equals(srgb(GOLD)) && g.clearcoat === 1);
  v.highlightPart(1);
  check('metal: a selected part glows as any part does', m.emissiveIntensity > 0 && g.emissiveIntensity === 0);
  v.clearHighlight();

  const sky = picture();
  v.setParts([glossy({ uv: UV, texture: sky }), glossy({ opacity: 0.5 })]);
  const [onPicture, seeThrough] = materialsOf(v) as THREE.MeshPhysicalMaterial[];
  check('gloss: a part showing a picture keeps it, white under it, with the coat over it',
    onPicture!.map?.image === sky && onPicture!.color.getHex() === 0xffffff && onPicture!.clearcoat === 1);
  check('gloss: a see-through part stays see-through', seeThrough!.transparent && seeThrough!.opacity === 0.5 && !seeThrough!.depthWrite && seeThrough!.clearcoat === 1);

  v.setParts(PARTS);
  const shot = drawnWith(() => v.renderThumbnail(64, [glossy(), golden()]));
  const [tg, tm] = shot.materials as [THREE.MeshPhysicalMaterial, THREE.MeshStandardMaterial];
  check('thumbnail: other parts are drawn with their finishes, in the environment',
    shot.materials.length === 2 && tg.type === 'MeshPhysicalMaterial' && tg.clearcoat === 1 && tm.metalness === 0.9 && shot.environment.every(Boolean) && shot.environment.length > 0,
    `${shot.materials.map((x) => x.type).join()}; environment ${shot.environment.join()}`);
  v.dispose();
}

{
  // No environment to reflect: the soft look on its own.
  const v = createViewer(stage, { look: 'soft' });
  v.setParts([glossy(), golden()]);
  const [g, m] = materialsOf(v) as [THREE.MeshPhysicalMaterial, THREE.MeshStandardMaterial];
  check('no environment: gloss is still its clear coat, which the lights shine in', g.type === 'MeshPhysicalMaterial' && g.clearcoat === 1 && g.metalness === 0);
  check('no environment: metal is less of a metal, so the lights show its colour', m.metalness === 0.45 && m.roughness === 0.38, `metalness ${m.metalness} roughness ${m.roughness}`);
  v.dispose();
}

/* ------------------------------------------------------------------ the thumbnail painter */

{
  const before = roomsDrawn;
  const plain = thumbnailPainter({ look: 'soft', idleMs: 10 });
  const seen = drawnWith(() => plain.paint('a', [glossy()]));
  check('painter: the soft look with no environment, as a soft stage', roomsDrawn === before && seen.environment.length > 0 && seen.environment.every((e) => !e));
  plain.dispose();

  const room = thumbnailPainter({ look: 'soft', environment: 'room', idleMs: 10 });
  const lit = drawnWith(() => room.paint('a', [glossy(), golden()]));
  const [g, m] = lit.materials as [THREE.MeshPhysicalMaterial, THREE.MeshStandardMaterial];
  check('painter: environment, and the shooter reflects the room', roomsDrawn === before + 1 && lit.environment.length > 0 && lit.environment.every(Boolean));
  check('painter: its parts are drawn with their finishes', g?.type === 'MeshPhysicalMaterial' && g.clearcoat === 1 && m?.metalness === 0.9,
    lit.materials.map((x) => `${x.type} ${x.metalness}`).join(', '));
  const again = drawnWith(() => room.paint('a', [tetra(0, 0, 0, 10, RED)]));
  check('painter: the key alone decides what is kept, whatever the finish', again.environment.length === 0);
  room.dispose();
}

/* ------------------------------------------------------------------ dispose */

{
  const lines = (start: string) => page.log.filter((l) => l.startsWith(start)).length;
  const alive = (kind: string) => lines(`create${kind}(`) - lines(`delete${kind}(`);
  const buffers = alive('Buffer');
  const arrays = alive('VertexArray');
  const v = createViewer(stage, { look: 'soft', environment: 'room' });
  v.setParts([glossy(), golden(), glossy({ uv: UV, texture: picture() })]);
  page.frame();
  v.renderThumbnail(64, [golden(), glossy()]);
  const materials = materialsOf(v);
  let freed = 0;
  for (const m of materials) m.addEventListener('dispose', () => void freed++);
  const held = v.renderer.info.memory;
  check('dispose: the environment is on the GPU before', held.textures > 0, `${held.textures} textures`);
  v.dispose();
  const { memory } = v.renderer.info;
  check('dispose: every finish\'s material is let go', freed === materials.length, `${freed} of ${materials.length}`);
  check('dispose: nothing is left on the GPU: no geometry, texture or program, the environment included',
    memory.geometries === 0 && memory.textures === 0 && (v.renderer.info.programs ?? []).length === 0,
    `${memory.geometries} geometries, ${memory.textures} textures, ${(v.renderer.info.programs ?? []).length} programs`);
  check('dispose: every buffer and vertex array made is deleted', alive('Buffer') === buffers && alive('VertexArray') === arrays,
    `${alive('Buffer') - buffers} buffers, ${alive('VertexArray') - arrays} vertex arrays`);
}

console.log(`\nfinish: ${pass} passed, ${fails.length} failed`);
if (fails.length) process.exit(1);

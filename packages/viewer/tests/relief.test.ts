/*
  The relief look (`ViewerOptions.look: 'relief'`) and a part shaded by its own relief
  (`ViewerPart.cavity`).

    pnpm --filter @vostok/viewer test

  First the shading itself (src/mesh.ts) on tubes made here: a plain tube reads as smooth, a
  groove's floor darker than its lips, the bounds held, a mesh whose triangles share no vertex
  left alone, and the time a 300,000-triangle mesh takes. Then, against the stand-in page and
  WebGL context (tests/support/page.ts): the default and soft looks as they were (no shadows, no
  lights that move, no colours on a part), the relief look's renderer, lights and materials, its
  three lights turning with the camera and the rake's shadow fitted round the model on the stage, in
  a thumbnail, a cover and a thumbnail painter's pictures, and dispose letting go of the shadow.
*/
import * as THREE from 'three';
import { installPage } from './support/page';
import { PARTS, RED, tetra } from './support/parts';

const page = installPage();
const { createViewer, thumbnailPainter } = await import('../src/index');
const { cavityShade, partGeometry } = await import('../src/mesh');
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
const near = (a: number, b: number, eps = 1e-4) => Math.abs(a - b) <= eps;
const range = (xs: number[]) => (xs.length ? `${Math.min(...xs).toFixed(3)} .. ${Math.max(...xs).toFixed(3)}` : 'none');
const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;

/* ------------------------------------------------------------------ the shading */

/** A welded tube round the z axis, open at its ends, its faces outwards: `segments` round, a
 *  row every `step` mm up to `height`, its radius at each height from `radius`. */
function tube(radius: (z: number) => number, segments = 256, height = 30, step = 0.25) {
  const rows = Math.round(height / step) + 1;
  const positions = new Float32Array(rows * segments * 3);
  const z = (v: number) => Math.floor(v / segments) * step;
  for (let i = 0; i < rows; i++) {
    const r = radius(i * step);
    for (let j = 0; j < segments; j++) {
      const a = (j / segments) * Math.PI * 2;
      positions.set([r * Math.cos(a), r * Math.sin(a), i * step], (i * segments + j) * 3);
    }
  }
  const indices = new Uint32Array((rows - 1) * segments * 6);
  let k = 0;
  for (let i = 0; i + 1 < rows; i++) {
    for (let j = 0; j < segments; j++) {
      const a = i * segments + j, b = i * segments + ((j + 1) % segments), c = a + segments, d = b + segments;
      indices.set([a, b, d, a, d, c], k);
      k += 6;
    }
  }
  return { positions, indices, z };
}

/** The factors of the vertices whose height passes `where`. */
function at(factor: Float32Array, z: (v: number) => number, where: (z: number) => boolean): number[] {
  const out: number[] = [];
  for (let v = 0; v < factor.length; v++) if (where(z(v))) out.push(factor[v]!);
  return out;
}

{
  const plain = tube(() => 20);
  const f = Array.from(cavityShade(plain.positions, plain.indices));
  check('a plain tube reads as smooth: every factor about 1', f.every((x) => Math.abs(x - 1) < 0.03), range(f));

  // A groove 1.5 mm wide and 0.8 mm deep round the middle.
  const GROOVE = (z: number) => Math.abs(z - 15) <= 0.75 + 1e-6;
  const LIP = (z: number) => near(Math.abs(z - 15), 1, 1e-6);
  const grooved = tube((z) => (GROOVE(z) ? 19.2 : 20));
  const g = cavityShade(grooved.positions, grooved.indices);
  const floor = at(g, grooved.z, GROOVE);
  const lips = at(g, grooved.z, LIP);
  const away = at(g, grooved.z, (z) => Math.abs(z - 15) >= 5);
  check('a groove\'s floor is darker', mean(floor) < 0.95 && Math.max(...floor) < 1, `floor ${range(floor)}`);
  check('its lips, the crest beside it, lighter', mean(lips) > 1.02, `lips ${range(lips)}`);
  check('every floor vertex darker than every lip vertex', Math.max(...floor) < Math.min(...lips));
  check('the tube 5 mm away is still about 1', away.every((x) => Math.abs(x - 1) < 0.03), range(away));

  // A trench 6 mm wide and 4 mm deep, and a ridge 6 mm wide and 4 mm high: past the full effect.
  const deep = tube((z) => (Math.abs(z - 10) <= 3 ? 16 : Math.abs(z - 20) <= 3 ? 24 : 20));
  const d = Array.from(cavityShade(deep.positions, deep.indices));
  check('the factors are held to 0.45 .. 1.18', Math.min(...d) >= 0.45 - 1e-6 && Math.max(...d) <= 1.18 + 1e-6, range(d));
  check('and a deep trench reaches the darkest, a high ridge the lightest', near(Math.min(...d), 0.45, 1e-3) && near(Math.max(...d), 1.18, 1e-3), range(d));

  // A tetrahedron whose triangles share no vertex: a triangle soup.
  const t = tetra(0, 0, 0, 10, RED);
  const soup = new Float32Array(t.indices.length * 3);
  for (let k = 0; k < t.indices.length; k++) soup.set(t.positions.subarray(t.indices[k]! * 3, t.indices[k]! * 3 + 3), k * 3);
  const s = Array.from(cavityShade(soup, new Uint32Array(t.indices.map((_, k) => k))));
  check('triangles that share no vertex are not shaded: every factor 1', s.every((x) => near(x, 1, 1e-5)), range(s));
}

{
  // In the geometry: a grey `color` per corner, the factor of the vertex at that corner.
  const grooved = tube((z) => (Math.abs(z - 15) <= 0.75 ? 19.2 : 20), 64, 20, 0.5);
  const factor = cavityShade(grooved.positions, grooved.indices);
  const geo = partGeometry({ ...grooved, cavity: true });
  const color = geo.getAttribute('color');
  let same = !!color && color.count === grooved.indices.length && geo.getAttribute('position').count === color.count;
  for (let k = 0; same && k < color.count; k++) {
    const f = factor[grooved.indices[k]!]!;
    same = color.getX(k) === f && color.getY(k) === f && color.getZ(k) === f;
  }
  check('cavity: every corner carries its vertex\'s factor as a grey', same, `${color?.count} colours, ${grooved.indices.length} corners`);
  check('without cavity: no colour attribute', partGeometry(grooved).getAttribute('color') === undefined);
  const wide = new Float32Array((grooved.positions.length / 3) * 4);
  for (let v = 0; v < grooved.positions.length / 3; v++) wide.set([...grooved.positions.subarray(v * 3, v * 3 + 3), 9], v * 4);
  const geo4 = partGeometry({ positions: wide, indices: grooved.indices, stride: 4, cavity: true });
  check('vertices with a fourth float shade the same', geo4.getAttribute('color').array.join() === color.array.join());
}

{
  // About 300,000 triangles: a welded sphere 70 mm across with grooves down it.
  const rows = 388, cols = 388;
  const positions = new Float32Array((rows + 1) * cols * 3);
  for (let i = 0; i <= rows; i++) {
    const t = (i / rows) * Math.PI;
    for (let j = 0; j < cols; j++) {
      const p = (j / cols) * Math.PI * 2;
      const r = Math.sin(p * 24) > 0.6 ? 34.2 : 35;
      positions.set([r * Math.sin(t) * Math.cos(p), r * Math.sin(t) * Math.sin(p), r * Math.cos(t)], (i * cols + j) * 3);
    }
  }
  const indices = new Uint32Array(rows * cols * 6);
  for (let i = 0, k = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++, k += 6) {
      const a = i * cols + j, b = i * cols + ((j + 1) % cols), c = a + cols, d = b + cols;
      indices.set([a, c, b, b, c, d], k);
    }
  }
  const t0 = performance.now();
  cavityShade(positions, indices);
  const ms = performance.now() - t0;
  // Generous: the bound catches work that grows faster than the mesh, not a slow machine.
  check('300,000 triangles are shaded in well under a second and a half', ms < 1500, `${indices.length / 3} triangles in ${ms.toFixed(0)} ms`);
}

/* ------------------------------------------------------------------ the default looks, as they were */

const directional = (v: Viewer) => v.scene.children.filter((o): o is THREE.DirectionalLight => o instanceof THREE.DirectionalLight);
const plateOf = (v: Viewer) => v.scene.children.find((o) => o.renderOrder === -1)!;
const meshesIn = (o: THREE.Object3D) => {
  const out: THREE.Mesh[] = [];
  o.traverse((c) => void (c instanceof THREE.Mesh && out.push(c)));
  return out;
};
const materialOf = (m: THREE.Mesh) => m.material as THREE.MeshStandardMaterial;

for (const look of [undefined, 'studio', 'soft'] as const) {
  const name = look ?? 'no look';
  const v = createViewer(stage, look ? { look } : {});
  v.setParts([...PARTS, tetra(9, 9, 0, 4, RED, { cavity: true })]);
  page.frame();
  const parts = v.partMeshes();
  check(`${name}: no shadow map`, !v.renderer.shadowMap.enabled);
  check(`${name}: the tone mapping it always had`, v.renderer.toneMapping === (look === 'soft' ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping));
  check(`${name}: no light turns with the camera`, !Object.prototype.hasOwnProperty.call(v.scene, 'onBeforeRender') && directional(v).every((l) => !l.castShadow));
  check(`${name}: no part casts or receives a shadow`, parts.every((m) => !m.castShadow && !m.receiveShadow));
  check(`${name}: and its materials are as they were`, parts.every((m) => materialOf(m).shadowSide === null && materialOf(m).envMap === null));
  check(`${name}: a part without cavity has no colour attribute and draws none`,
    parts.slice(0, 3).every((m) => m.geometry.getAttribute('color') === undefined && !materialOf(m).vertexColors));
  check(`${name}: a part with cavity carries its grey and draws it`, !!parts[3]!.geometry.getAttribute('color') && materialOf(parts[3]!).vertexColors);
  v.dispose();
}

{
  // The part's shading follows a new shape, and stays off a part that has none.
  const v = createViewer(stage);
  v.setParts([tetra(0, 0, 0, 10, RED, { cavity: true }), tetra(12, 0, 0, 10, RED)]);
  const shaped = tube(() => 5, 32, 10, 1);
  v.setPartGeometry(0, shaped);
  v.setPartGeometry(1, shaped);
  const [a, b] = v.partMeshes() as [THREE.Mesh, THREE.Mesh];
  check('setPartGeometry: a part with cavity is shaded in its new shape', a.geometry.getAttribute('color')?.count === shaped.indices.length);
  check('setPartGeometry: a part without stays without', b.geometry.getAttribute('color') === undefined);

  // A thumbnail of other parts shades the ones with cavity.
  const shot: THREE.Mesh[] = [];
  const render = v.renderer.render.bind(v.renderer);
  v.renderer.render = (scene, camera) => {
    render(scene, camera);
    if (!shot.length) scene.traverseVisible((o) => void (o instanceof THREE.Mesh && o.parent?.parent === scene && o.parent !== v.root && shot.push(o)));
  };
  v.renderThumbnail(64, [tetra(0, 0, 0, 10, RED, { cavity: true }), tetra(12, 0, 0, 10, RED)]);
  check('a thumbnail draws a part with cavity shaded, the other plain',
    shot.length === 2 && !!shot[0]!.geometry.getAttribute('color') && materialOf(shot[0]!).vertexColors && !shot[1]!.geometry.getAttribute('color') && !materialOf(shot[1]!).vertexColors,
    `${shot.length} meshes`);
  v.dispose();
}

/* ------------------------------------------------------------------ the relief look */

const KEY = new THREE.Vector3(-0.35, 0.5, 0.8).normalize();
const RAKE = new THREE.Vector3(-0.85, 0.3, 0.2).normalize();
const RIM = new THREE.Vector3(0.6, 0.45, -0.65).normalize();
/** Where a light shines from as seen from the model, in `camera`'s own frame. */
const seenFrom = (light: THREE.DirectionalLight, camera: THREE.Camera) =>
  light.position.clone().sub(light.target.position).normalize().applyQuaternion(camera.getWorldQuaternion(new THREE.Quaternion()).invert());
const sameWay = (a: THREE.Vector3, b: THREE.Vector3) => a.distanceTo(b) < 1e-4;
const show = (a: THREE.Vector3) => `${a.x.toFixed(3)} ${a.y.toFixed(3)} ${a.z.toFixed(3)}`;
/** The sphere the rake's shadow is fitted round, for parts drawn as `meshes`: their bounding box's,
 *  with 2 % to spare. */
function sphereOf(meshes: THREE.Object3D[]) {
  const box = new THREE.Box3();
  for (const m of meshes) box.expandByObject(m);
  const s = box.getBoundingSphere(new THREE.Sphere());
  return { centre: s.center, r: Math.max(s.radius, 1) * 1.02 };
}
/** How a light's shadow camera is fitted now. */
function fitOf(key: THREE.DirectionalLight) {
  const c = key.shadow.camera;
  return { left: c.left, right: c.right, top: c.top, bottom: c.bottom, near: c.near, far: c.far, normalBias: key.shadow.normalBias };
}
const fitted = (key: THREE.DirectionalLight, s: { centre: THREE.Vector3; r: number }) => {
  const f = fitOf(key);
  return near(f.right, s.r) && near(f.left, -s.r) && near(f.top, s.r) && near(f.bottom, -s.r) && near(f.near, s.r) && near(f.far, 3 * s.r)
    && key.target.position.distanceTo(s.centre) < 1e-4 && near(f.normalBias, (2.5 * 2 * s.r) / 2048, 1e-6);
};
const CUBE_INDICES = new Uint32Array([0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]);
const cube = (s: number, extra: Partial<ViewerPart> = {}): ViewerPart => ({
  name: `cube${s}`, color: RED, indices: CUBE_INDICES,
  positions: new Float32Array([0, 0, 0, s, 0, 0, s, s, 0, 0, s, 0, 0, 0, s, s, 0, s, s, s, s, 0, s, s]), ...extra,
});

{
  const v = createViewer(stage, { look: 'relief' });
  const r = v.renderer;
  check('relief: soft shadows', r.shadowMap.enabled && r.shadowMap.type === THREE.PCFSoftShadowMap);
  check('relief: neutral tone mapping, exposure 1', r.toneMapping === THREE.NeutralToneMapping && r.toneMappingExposure === 1);
  check('relief: the room to reflect', v.scene.environment instanceof THREE.Texture);
  const sky = v.scene.children.filter((o): o is THREE.HemisphereLight => o instanceof THREE.HemisphereLight);
  check('relief: a dim sky from above',
    sky.length === 1 && sky[0]!.color.getHex() === 0xdfe8ff && sky[0]!.groundColor.getHex() === 0x2a2018 && sky[0]!.intensity === 0.3 && sky[0]!.position.z > 0);
  const lights = directional(v);
  const key = lights[0]!;
  const rake = lights[1]!;
  const rim = lights[2]!;
  const more = lights.slice(3);
  check('relief: a key that casts no shadow, a weaker warm rake that casts a 2048 px shadow, and a cool rim that casts none',
    !!key && !!rake && !!rim && !more.length && key.color.getHex() === 0xfff8f0 && key.intensity === 2.4 && !key.castShadow
      && rake.color.getHex() === 0xfff4e8 && rake.intensity === 1.3 && rake.intensity < key.intensity && rake.castShadow && rake.shadow.mapSize.x === 2048 && rake.shadow.mapSize.y === 2048
      && rake.shadow.bias < 0 && rake.shadow.bias > -0.001 && rim.color.getHex() === 0xcfe0ff && rim.intensity === 1.3 && !rim.castShadow);
  check('relief: no other light', v.scene.children.filter((o) => (o as THREE.Light).isLight).length === 4);

  const glossy = tetra(14, 0, 0, 6, RED, { finish: 'gloss' });
  const ghost = tetra(-14, 0, 0, 6, RED, { opacity: 0.4 });
  v.setParts([...PARTS, glossy, ghost], true);
  page.frame();
  const parts = v.partMeshes();
  const solid = parts.slice(0, 4);
  check('relief: every solid part casts and receives', solid.every((m) => m.castShadow && m.receiveShadow));
  check('relief: a see-through part receives and casts none', !parts[4]!.castShadow && parts[4]!.receiveShadow);
  check('relief: the build plate neither receives nor casts', meshesIn(plateOf(v)).every((m) => !m.receiveShadow && !m.castShadow), `${meshesIn(plateOf(v)).length} plate meshes`);
  check('relief: back faces go into the shadow map', parts.every((m) => materialOf(m).shadowSide === THREE.BackSide && materialOf(m).side === THREE.DoubleSide));
  check('relief: a matte part reflects the room faintly',
    parts.slice(0, 3).every((m) => materialOf(m).envMap === v.scene.environment && materialOf(m).envMapIntensity === 0.22));
  const g = materialOf(parts[3]!) as THREE.MeshPhysicalMaterial;
  check('relief: a finish reflects it fully', g.type === 'MeshPhysicalMaterial' && g.envMap === null && g.clearcoat === 1 && v.scene.environmentIntensity === 1);
  check('relief: the rake\'s shadow map is drawn', rake.shadow.map?.width === 2048 && rake.shadow.map.height === 2048);

  // The three lights turn with the camera: the same from every side.
  const ways: string[] = [];
  let following = true;
  for (const view of ['front', 'top', 'left', 'iso', 'orbit'] as const) {
    if (view === 'orbit') v.camera.position.set(-70, 40, -20);
    else v.setView(view);
    page.frame();
    const k = seenFrom(key, v.camera);
    const a = seenFrom(rake, v.camera);
    const m = seenFrom(rim, v.camera);
    ways.push(`${view}: key ${show(k)}, rake ${show(a)}, rim ${show(m)}`);
    following &&= sameWay(k, KEY) && sameWay(a, RAKE) && sameWay(m, RIM);
  }
  check('relief: the key comes from the camera\'s side, in front and above, the rake low from the left and the rim from behind on the right, from every side', following, ways.join('; '));
  check('relief: the key lights a face turned to the camera head on; the rake only grazes it', KEY.z > 0.75 && KEY.y > 0.4 && RAKE.z < 0.25);
  check('relief: the rake\'s shadow is fitted round the parts', fitted(rake, sphereOf(parts)), JSON.stringify(fitOf(rake)));

  v.setParts([cube(70)]);
  page.frame();
  const big = sphereOf(v.partMeshes());
  check('relief: and fitted again round a new model', fitted(rake, big) && near(big.r, 61.84, 0.01), JSON.stringify(fitOf(rake)));
  check('relief: which looks up its shadow about 0.15 mm off a model in a 70 mm cube', near(rake.shadow.normalBias, 0.15, 0.005), rake.shadow.normalBias.toFixed(4));

  // Pictures: each frame aimed from the picture's own camera, its shadow fitted round what it shows.
  interface Seen { key: THREE.Vector3; rake: THREE.Vector3; rim: THREE.Vector3; casting: number; fit: boolean; at: string }
  const seen: Seen[] = [];
  const render = r.render.bind(r);
  r.render = (scene, camera) => {
    render(scene, camera);
    const drawn: THREE.Mesh[] = [];
    scene.traverseVisible((o) => void (o instanceof THREE.Mesh && o.castShadow && drawn.push(o)));
    seen.push({ key: seenFrom(key, camera), rake: seenFrom(rake, camera), rim: seenFrom(rim, camera), casting: drawn.length, fit: fitted(rake, sphereOf(drawn)), at: show(camera.position) });
  };
  const aimed = (s: Seen) => sameWay(s.key, KEY) && sameWay(s.rake, RAKE) && sameWay(s.rim, RIM);

  v.setParts(PARTS, true);
  v.camera.position.set(-70, 40, -20);
  page.frame();
  seen.length = 0;
  const others = [cube(30, { cavity: true }), tetra(40, 0, 0, 10, RED)];
  v.renderThumbnail(96, others);
  const [picture, back] = seen;
  check('relief: a thumbnail of other parts is lit from its own angle, as the stage is',
    !!picture && aimed(picture) && picture.at !== back?.at, seen.map((s) => `${s.at}: key ${show(s.key)}`).join(' | '));
  check('relief: its parts cast, and its shadow is fitted round them', picture?.casting === 2 && picture.fit, `${picture?.casting} casting`);
  check('relief: then the stage is lit from the user\'s angle again', !!back && aimed(back) && back.casting === PARTS.length && back.fit);

  seen.length = 0;
  v.renderThumbnail(96);
  check('relief: a thumbnail of the stage\'s parts too', seen.length >= 1 && aimed(seen[0]!) && seen[0]!.casting === PARTS.length && seen[0]!.fit);

  seen.length = 0;
  await v.renderCoverPng(128);
  check('relief: and a cover', seen.length >= 1 && aimed(seen[0]!) && seen[0]!.fit && seen.every(aimed));

  // Dispose lets go of the shadow map with everything else.
  r.render = render;
  let freed = false;
  rake.shadow.map?.addEventListener('dispose', () => void (freed = true));
  v.dispose();
  const { memory } = r.info;
  check('relief: dispose lets go of the rake\'s shadow map', freed);
  check('relief: and nothing is left on the GPU: no geometry or texture', memory.geometries === 0 && memory.textures === 0, `${memory.geometries} geometries, ${memory.textures} textures`);
}

{
  // A thumbnail painter in the relief look draws with its light and shadows.
  // The painter's viewer is out of reach, so its frames are read as they start: a relief stage aims
  // its lights in its scene's own onBeforeRender, and this wraps that as the stage sets it.
  const seen: { shadows: boolean; neutral: boolean; casting: number; aimed: boolean }[] = [];
  const inherited = THREE.Scene.prototype.onBeforeRender;
  Object.defineProperty(THREE.Scene.prototype, 'onBeforeRender', {
    configurable: true,
    get: () => inherited,
    set(this: THREE.Scene, aim: THREE.Scene['onBeforeRender']) {
      Object.defineProperty(this, 'onBeforeRender', {
        configurable: true,
        writable: true,
        value: (...args: Parameters<THREE.Scene['onBeforeRender']>) => {
          aim.apply(this, args);
          const [renderer, , camera] = args;
          const caster = this.children.find((o): o is THREE.DirectionalLight => o instanceof THREE.DirectionalLight && o.castShadow);
          let casting = 0;
          this.traverseVisible((o) => void (o instanceof THREE.Mesh && o.castShadow && casting++));
          seen.push({ shadows: renderer.shadowMap.enabled, neutral: renderer.toneMapping === THREE.NeutralToneMapping, casting, aimed: !!caster && sameWay(seenFrom(caster, camera), RAKE) });
        },
      });
    },
  });
  const painter = thumbnailPainter({ look: 'relief', idleMs: 10 });
  try {
    painter.paint('a', [cube(20, { cavity: true })]);
  } finally {
    delete (THREE.Scene.prototype as Partial<THREE.Scene>).onBeforeRender;
  }
  const shot = seen.find((s) => s.casting > 0);
  check('painter: the relief look\'s pictures have its shadows, tone mapping and lights, aimed from the picture\'s angle',
    !!shot && shot.shadows && shot.neutral && shot.aimed && shot.casting === 1, JSON.stringify(seen));
  painter.dispose();
}

console.log(`\nrelief: ${pass} passed, ${fails.length} failed`);
if (fails.length) process.exit(1);

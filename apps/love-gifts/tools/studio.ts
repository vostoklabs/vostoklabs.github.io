// Dev only: a photo studio. Lights the model from a sky and one soft window, a hundred times over,
// and averages the frames: real soft shadows and dark corners, as in a product photo.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { smoothSurface } from '../src/kit/surface';

interface P { p: string; i: string; c: string; f?: 'metal' | 'gloss'; m?: number[] | null; crease?: number }
interface Shot { id: string; parts: P[]; dir: [number, number, number]; up?: [number, number, number]; w: number; h: number; bg: string; fill?: number; floor?: boolean; n?: number; cut?: [number, number, number, number]; light?: 'studio' | 'flat' }

const bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer;
const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const pm = new THREE.PMREMGenerator(renderer);
const env = pm.fromScene(new RoomEnvironment(), 0.03).texture;

function geometry(p: P): THREE.BufferGeometry {
  const q = smoothSurface(new Float32Array(bytes(p.p)), new Uint32Array(bytes(p.i)), p.crease);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(q.positions, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(q.normals, 3));
  g.setIndex(new THREE.BufferAttribute(q.indices, 1));
  if (p.m) { const m = p.m; g.applyMatrix4(new THREE.Matrix4().set(m[0]!, m[1]!, m[2]!, m[3]!, m[4]!, m[5]!, m[6]!, m[7]!, m[8]!, m[9]!, m[10]!, m[11]!, 0, 0, 0, 1)); }
  return g;
}

const halton = (i: number, b: number) => { let f = 1; let r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };

const quadScene = new THREE.Scene();
const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
quadScene.add(quad);
const VERT = 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const addMat = new THREE.ShaderMaterial({ uniforms: { t: { value: null }, k: { value: 1 } }, vertexShader: VERT, fragmentShader: 'uniform sampler2D t; uniform float k; varying vec2 v; void main(){ gl_FragColor = texture2D(t, v) * k; }', blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation, depthTest: false, depthWrite: false, transparent: true });
const outMat = new THREE.ShaderMaterial({ uniforms: { t: { value: null } }, vertexShader: VERT, fragmentShader: `uniform sampler2D t; varying vec2 v;
vec3 tone(vec3 c){ float s = 0.8 - 0.04, d = 0.15; float x = min(c.r, min(c.g, c.b)); float o = x < 0.08 ? x - 6.25*x*x : 0.04; c -= o; float p = max(c.r, max(c.g, c.b)); if (p < s) return c; float q = 1. - s; float n = 1. - q*q/(p + q - s); c *= n/p; float g = 1. - 1./(d*(p - n) + 1.); return mix(c, vec3(n), g); }
void main(){ vec4 a = texture2D(t, v); vec3 c = tone(a.rgb); c = mix(c*12.92, 1.055*pow(max(c, vec3(0.)), vec3(1./2.4)) - .055, step(.0031308, c)); gl_FragColor = vec4(c, 1.); }`, depthTest: false, depthWrite: false });

function shoot(s: Shot): string {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(s.bg);
  scene.environment = env;
  scene.environmentIntensity = 0.2;
  const group = new THREE.Group();
  const clip = s.cut ? [new THREE.Plane(new THREE.Vector3(s.cut[0], s.cut[1], s.cut[2]), s.cut[3])] : [];
  renderer.localClippingEnabled = !!s.cut;
  for (const p of s.parts) {
    const mat = new THREE.MeshPhysicalMaterial({ color: p.c, roughness: p.f === 'metal' ? 0.28 : 0.52, metalness: p.f === 'metal' ? 1 : 0, clearcoat: p.f === 'gloss' ? 1 : 0, envMap: p.f ? env : null, envMapIntensity: p.f === 'metal' ? 1 : 0.35, side: THREE.DoubleSide, clippingPlanes: clip, shadowSide: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geometry(p), mat);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  scene.add(group);
  const box = new THREE.Box3().setFromObject(group);
  const c = box.getCenter(new THREE.Vector3());
  const R = box.getSize(new THREE.Vector3()).length() / 2;
  if (s.floor !== false) {
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(R * 60, R * 60), new THREE.MeshStandardMaterial({ color: s.bg, roughness: 1, metalness: 0, envMapIntensity: 0.16 }));
    floor.position.set(c.x, c.y, box.min.z - 0.02);
    floor.receiveShadow = true;
    scene.add(floor);
  }
  const dir = new THREE.Vector3(...s.dir).normalize();
  const cam = new THREE.PerspectiveCamera(22, s.w / s.h, 1, R * 60);
  cam.up.set(...(s.up ?? (Math.abs(dir.z) > 0.98 ? [0, 1, 0] : [0, 0, 1])) as [number, number, number]);
  cam.position.copy(c).addScaledVector(dir, R * 8);
  cam.lookAt(c);
  cam.updateMatrixWorld();
  // Fit: the model's own points, not its box, so a tilted flat gift fills the picture.
  const pts: THREE.Vector3[] = [];
  for (const m of group.children as THREE.Mesh[]) { const a = m.geometry.getAttribute('position'); const st = Math.max(1, Math.floor(a.count / 1500)); for (let i = 0; i < a.count; i += st) pts.push(new THREE.Vector3().fromBufferAttribute(a, i)); }
  const fill = s.fill ?? 0.8;
  const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0);
  const upv = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
  const target = c.clone();
  let dist = R * 8;
  for (let it = 0; it < 6; it++) {
    cam.position.copy(target).addScaledVector(dir, dist);
    cam.updateMatrixWorld();
    let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
    const q = new THREE.Vector3();
    for (const p of pts) { q.copy(p).project(cam); x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }
    const half = Math.tan((11 * Math.PI) / 180) * dist;
    target.addScaledVector(right, ((x0 + x1) / 2) * half * cam.aspect).addScaledVector(upv, ((y0 + y1) / 2) * half);
    dist *= Math.max((x1 - x0) / 2, (y1 - y0) / 2) / fill;
  }
  cam.position.copy(target).addScaledVector(dir, dist);
  cam.far = dist + R * 60;
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld();

  renderer.setSize(s.w, s.h, false);
  const opt = { type: THREE.HalfFloatType, format: THREE.RGBAFormat };
  const frame = new THREE.WebGLRenderTarget(s.w, s.h, opt);
  const sum = new THREE.WebGLRenderTarget(s.w, s.h, { type: THREE.FloatType, format: THREE.RGBAFormat });
  const light = new THREE.DirectionalLight(0xffffff, 1);
  light.castShadow = true;
  light.shadow.mapSize.set(1024, 1024);
  light.shadow.bias = -0.0004;
  light.shadow.normalBias = 0.06;
  const sc = light.shadow.camera;
  sc.left = sc.bottom = -R * 1.25;
  sc.right = sc.top = R * 1.25;
  sc.near = 1;
  sc.far = R * 12;
  scene.add(light, light.target);
  light.target.position.copy(c);
  const N = s.n ?? 72;
  // The window: up and to the left behind the camera's shoulder. For a picture from straight
  // above, from the top left of the picture; for one from low down more from the front, or the face
  // of a gift that stands is in its own shade.
  const flat = new THREE.Vector3(dir.x, dir.y, 0);
  if (flat.length() < 0.15) flat.set(0, -1, 0);
  flat.normalize();
  const side = new THREE.Vector3(-flat.y, flat.x, 0);
  const key = flat.clone().multiplyScalar(0.35 + 1.6 * Math.max(0, 0.7 - dir.z)).addScaledVector(side, -0.95).add(new THREE.Vector3(0, 0, 1.35)).normalize();
  renderer.setRenderTarget(sum);
  renderer.setClearColor(0x000000, 0);
  renderer.clear();
  for (let i = 0; i < N; i++) {
    const a = halton(i + 1, 2), b = halton(i + 1, 3), e = halton(i + 1, 5), f = halton(i + 1, 7);
    const isKey = i % 5 < 2;
    if (isKey) {
      const t = new THREE.Vector3(1, 0, 0).cross(key).normalize();
      const u = key.clone().cross(t);
      const r = Math.sqrt(a) * 0.28;
      light.position.copy(key).addScaledVector(t, r * Math.cos(6.283 * b)).addScaledVector(u, r * Math.sin(6.283 * b)).normalize();
      light.color.set(0xfff6ec);
      light.intensity = 5.0;
    } else {
      const z = Math.sqrt(0.02 + 0.98 * a);
      const r = Math.sqrt(1 - z * z);
      light.position.set(r * Math.cos(6.283 * b), r * Math.sin(6.283 * b), z);
      light.color.set(0xeaf0ff);
      light.intensity = 2.2;
    }
    light.position.multiplyScalar(R * 5).add(c);
    cam.setViewOffset(s.w, s.h, e - 0.5, f - 0.5, s.w, s.h);
    renderer.setRenderTarget(frame);
    renderer.render(scene, cam);
    addMat.uniforms.t!.value = frame.texture;
    addMat.uniforms.k!.value = 1 / N;
    quad.material = addMat;
    renderer.autoClear = false;
    renderer.setRenderTarget(sum);
    renderer.render(quadScene, quadCam);
    renderer.autoClear = true;
  }
  renderer.setRenderTarget(null);
  outMat.uniforms.t!.value = sum.texture;
  quad.material = outMat;
  renderer.render(quadScene, quadCam);
  const url = renderer.domElement.toDataURL('image/png');
  frame.dispose();
  sum.dispose();
  light.shadow.map?.dispose();
  for (const m of group.children as THREE.Mesh[]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
  return url;
}

(async () => {
  const names: string[] = await (await fetch('/shots')).json();
  for (const n of names) {
    try {
      const s: Shot = await (await fetch(`/shot/${n}`)).json();
      await fetch(`/pic/${n}`, { method: 'POST', body: shoot(s) });
    } catch (e) {
      await fetch(`/fail/${n}`, { method: 'POST', body: String((e as Error).stack ?? e) });
    }
  }
  await fetch('/done', { method: 'POST' });
})();

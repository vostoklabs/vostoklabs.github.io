// Snow for the 3D stage (`ViewerOptions.snow`): a few soft flakes falling slowly behind the model
// and round it, never in front of it.
//
// The flakes live in a slab of the view that starts just behind the model's bounding sphere, as
// the camera sees it, and goes back from there. Every frame the slab is measured again from where
// the camera stands, so orbiting or zooming never brings a flake in front of the model; the depth
// test then hides the flakes the model stands in front of. Each flake is a point whose place on
// the screen and depth in the slab come from its own seed and the time: the vertex shader works
// out where it is, so a frame costs the CPU a few uniforms and the GPU one draw of a few points.
import * as THREE from 'three';

/** How many flakes fall: sparse, so the model stays the one thing on the stage. */
const FLAKES = 60;
/** A front flake's size in CSS pixels, before its own variation (0.6 to 1.4 times). */
const FLAKE_PX = 7;
/** How far a flake is shaded from the theme's lightest colour towards its darkest on a white
 *  background, and in proportion on a darker one: none on a dark stage. */
const SHADE = 0.5;
/** How deep the slab is, in model radii behind the model: the depth that makes the far flakes
 *  smaller, slower and fainter than the near ones. */
const SLAB_DEPTH = 2;
/** The time is kept to this many fall periods, so it stays precise in a 32-bit float; it wraps
 *  once every few hours. */
const TIME_WRAP = 4096;

const VERTEX = /* glsl */ `
// position: where the flake starts across the view, down it, and how far back in the slab, each 0 to 1.
attribute float own; // the flake's own number, 0 to 1: its speed, size and sway
uniform float time;  // fall periods since the snow began
uniform vec2 slab;   // the view depth of the slab's front and back
uniform float size;  // a front flake's size, drawing-buffer pixels
varying float vFade;
void main() {
  float depth = mix(slab.x, slab.y, position.z);
  float near = slab.x / depth; // 1 at the front of the slab, less behind it
  float speed = (0.7 + 0.6 * fract(own * 13.7)) * near;
  float y = 1.08 - 2.16 * fract(position.y + time * speed);
  float x = (position.x * 2.0 - 1.0) * 1.04 + 0.018 * sin(6.2831853 * (time * (1.5 + own) + own));
  // That point of the screen at that depth, back through the projection into the camera's frame.
  gl_Position = projectionMatrix * vec4(x * depth / projectionMatrix[0][0], y * depth / projectionMatrix[1][1], -depth, 1.0);
  gl_PointSize = size * (0.6 + 0.8 * fract(own * 7.3)) * near;
  vFade = near * near;
}
`;

const FRAGMENT = /* glsl */ `
uniform vec3 colour;
varying float vFade;
void main() {
  // A soft round flake: solid in the middle, fading out to its edge.
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float alpha = 1.0 - smoothstep(0.25, 1.0, r);
  if (alpha <= 0.0) discard;
  gl_FragColor = vec4(colour, alpha * 0.9 * vFade);
  #include <colorspace_fragment>
}
`;

export interface Snowfall {
  /** The flakes, to add to the scene. They are placed by their shader, wherever the object is. */
  readonly object: THREE.Points;
  /** Colour the flakes: `light` and `dark` are the theme's lightest and darkest colours (either
   *  order), `ground` the stage's background. A flake is the light one, shaded towards the dark
   *  one as far as the background is light: white on a dark stage, a soft grey on a light one,
   *  where white would not show. */
  paint(light: number, dark: number, ground: number): void;
  dispose(): void;
}

export interface SnowfallOptions {
  /** How long a flake takes to fall across the view, milliseconds. */
  period: number;
  /** What the snow falls behind, as a sphere in world space, written into `out`: read as every
   *  frame is drawn, from the camera that draws it. */
  around(out: THREE.Sphere): THREE.Sphere;
}

/** Relative luminance, 0 to 1, of a 24-bit sRGB colour. */
function luminance(hex: number): number {
  const c = new THREE.Color(hex); // linear, from sRGB
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
}

/** A small seeded generator, so the flakes are laid out the same way every time. */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function snowfall(opts: SnowfallOptions): Snowfall {
  const random = seeded(0x5e0f1a4e);
  const start = new Float32Array(FLAKES * 3);
  const own = new Float32Array(FLAKES);
  for (let i = 0; i < FLAKES; i++) {
    start[i * 3] = random();
    start[i * 3 + 1] = random();
    start[i * 3 + 2] = random();
    own[i] = random();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(start, 3));
  geometry.setAttribute('own', new THREE.BufferAttribute(own, 1));

  const uniforms = {
    time: { value: 0 },
    slab: { value: new THREE.Vector2(1, 2) },
    size: { value: FLAKE_PX },
    colour: { value: new THREE.Color() },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    // Tested, so the model hides the flakes behind it; not written, so a flake never hides another.
    depthTest: true,
    depthWrite: false,
    toneMapped: false,
  });

  const object = new THREE.Points(geometry, material);
  object.name = 'snow';
  // Its points are placed by the shader, not by the geometry: there is nothing to cull by.
  object.frustumCulled = false;

  const began = performance.now();
  const sphere = new THREE.Sphere();
  const centre = new THREE.Vector3();
  object.onBeforeRender = (renderer, _scene, camera) => {
    opts.around(sphere);
    // The model's centre, as deep into the view as the camera sees it, and the slab behind it.
    const depth = -centre.copy(sphere.center).applyMatrix4(camera.matrixWorldInverse).z;
    const radius = Math.max(sphere.radius, 1);
    const far = (camera as THREE.PerspectiveCamera).far ?? Infinity;
    const front = Math.max(depth + radius * 1.02, 1e-3);
    uniforms.slab.value.set(front, Math.max(front, Math.min(front + SLAB_DEPTH * radius, far * 0.98)));
    uniforms.time.value = ((performance.now() - began) / opts.period) % TIME_WRAP;
    uniforms.size.value = FLAKE_PX * renderer.getPixelRatio();
  };

  return {
    object,
    paint(light, dark, ground) {
      const [lit, shade] = luminance(light) >= luminance(dark) ? [light, dark] : [dark, light];
      uniforms.colour.value.setHex(lit).lerp(new THREE.Color(shade), SHADE * luminance(ground));
    },
    dispose() {
      object.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}

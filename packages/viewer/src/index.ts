// The standard Vostok Labs 3D preview, extracted from the magnet generator's
// viewer so a new generator gets a working stage on day one: Z-up CAD frame,
// ACES + room-environment PBR, a build plate under the model, view presets,
// part picking and highlighting, and a PNG grab for cover images.
//
// Existing generators still ship their own viewer (each has app-specific extras
// — section/explode, magnet handles, socket markers). This is the baseline the
// template starts from and the place to grow shared behaviour: the options and
// hooks below are what lets an app keep its extras beside this stage instead of
// in a copy of it, and every one of them is off until an app asks for it.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { effectiveMotion, themeColorHex } from '@vostok/ui-kit';
import { createBuildPlate, type BuildPlate } from '@vostok/plates/three';
import { loadPlateChoice, type PlateChoice } from '@vostok/plates';
import {
  COVER_DIR, FLOOR_GAP, FAR, NEAR, boxFitDistance, coverDistance, fillDistance, floorGapFor, followOutDistance, frameDistance,
  presetDirection, presetPosition, seatOf, type ViewPreset,
} from './framing';
import { partGeometry } from './mesh';
import { snowfall, type Snowfall } from './snow';

// `setPlate` takes this, so an app that calls it needs to be able to name it without
// taking its own dependency on @vostok/plates just for a type.
export type { PlateChoice, ViewPreset };

export type RGB = [number, number, number];

/** One coloured body of the model — the shape a manifold/three mesh reduces to. */
export interface ViewerPart {
  name: string;
  /** Flat xyz triples, millimetres — or `stride` floats per vertex, xyz first. */
  positions: Float32Array;
  /** Triangle indices into `positions`. */
  indices: Uint32Array;
  /** Filament colour, 0-255. */
  color: RGB;
  /** Floats per vertex in `positions`, xyz first: a manifold mesh's `numProp`. Default 3. */
  stride?: number;
  /**
   * The named group the part is drawn in (`Viewer.layer`), so an app can move all of a layer's
   * parts together: the top of an exploded view. Default: none, the part sits in the model
   * group itself.
   */
  layer?: string;
  /**
   * Under 1, the part is drawn see-through at this opacity: something shown on the model that is
   * not part of it (where a tag sits inside a card). It is left out of covers and thumbnails.
   * Default 1, opaque.
   */
  opacity?: number;
  /**
   * Where the part's picture (`texture`) lies on it: u and v for each vertex, in vertex order,
   * from 0 to 1 across the picture, with v = 0 along its bottom edge. Default: none.
   */
  uv?: Float32Array;
  /**
   * A picture the part shows instead of its colour, laid on by `uv`: for a preview of something
   * the model will carry that is not in the model itself. Ready to draw: an image decoded, a
   * canvas drawn. It is uploaded once and kept while a part shows it, so hand over the same
   * element on every rebuild, and a new one for a new picture. An ImageBitmap is drawn as it was
   * made: make it with `imageOrientation: 'flipY'`. Default: none, the part is its colour.
   */
  texture?: HTMLCanvasElement | HTMLImageElement | ImageBitmap;
  /**
   * What the part's surface is like. 'gloss': glossy filament, a clear coat that the light and the
   * environment shine in. 'metal': metallic filament, gold or silver. Both reflect the viewer's
   * environment (`ViewerOptions.environment`), and are lit by the lights alone where it has none.
   * Default: none, the matte material every part has always had.
   */
  finish?: 'gloss' | 'metal';
  /**
   * Shade the part by its own relief, in any look, so fine grooves and ridges read at any light
   * and from any side: where the surface dips below the surface around it (a groove) it is darker,
   * by up to 55 % at 0.9 mm below, and where it stands above it (a crest) lighter, by up to 18 %
   * at 0.9 mm above. The surface around a vertex reaches a few triangles out from it. Worked out
   * from the part's triangles once, as its geometry is built (about 50 to 120 ms for 300,000
   * triangles), and across the vertices they share: a mesh whose triangles share none is not
   * shaded. Default false.
   */
  cavity?: boolean;
  /**
   * The part's normals, 3 floats a vertex, worked out ahead: given, the triangles are drawn as
   * they are with these normals, and nothing is creased or shaded on the page (`cavity` is not
   * read). `creasedSurface` (`@vostok/viewer/surface`, which a worker can run) makes them, with
   * the `positions`, `indices`, `uv` and `shade` that go with them. Default: none, the viewer
   * creases the part's own triangles.
   */
  normals?: Float32Array;
  /** With `normals`: the relief's shading as `cavity` makes it, a grey of 3 floats a vertex
   *  multiplied into the part's colour (`creasedSurface` with `cavity`). Default: none. */
  shade?: Float32Array;
}

export interface ViewerOptions {
  /** Camera distance = model radius * this + `framePad`. */
  frameMul?: number;
  framePad?: number;
  /** Follow `<html data-theme>` automatically. Default true — turn it off only
   *  if the app wants to drive `setTheme` itself. */
  observeTheme?: boolean;
  /**
   * Frame the model so its bounding sphere fills `fill` of the narrower field of view, so it
   * covers the same share of the stage whatever the stage's shape; every view then puts the
   * camera at that distance. Default: the `frameMul` and `framePad` rule.
   */
  frame?: { fill: number };
  /**
   * The light. 'studio' (the default): a room environment, a key light and ACES tone mapping.
   * 'soft': a sky light from above, a white key over the front right and a cool fill from behind
   * on the left, with no environment and no tone mapping: even light, and no reflections.
   * 'relief': for matte parts whose surface relief has to read. A key light rakes across them from
   * the viewer's upper left, a little in front, and a rim light comes from behind on the right,
   * both turning with the camera, so the relief is lit the same from every side and in every
   * picture. The key casts soft shadows the parts throw on themselves and on each other (not on
   * the build plate), so a groove's walls shade its floor. A dim sky; the room environment, which
   * matte parts reflect faintly and a `finish` fully; and neutral tone mapping, which keeps
   * filament colours true.
   */
  look?: 'studio' | 'soft' | 'relief';
  /**
   * What the parts reflect. 'room': three.js's own room, drawn once into the scene's environment
   * when the viewer is made, from no file and no network: the one 'studio' always has, and an
   * addition to 'soft'. A part with a `finish` shines in it. It is the same in either theme.
   * Default: none beyond the look's own, so 'soft' reflects nothing.
   */
  environment?: 'room';
  /** Ask the context for a stencil buffer, which a section view's caps are drawn through.
   *  Default false. `hasStencil` says whether the context gave one. */
  stencil?: boolean;
  /** A canvas that can show through where nothing is drawn, which `renderThumbnail` needs for
   *  a picture on a transparent background. The stage itself still paints its background over
   *  every pixel. Default false. */
  alpha?: boolean;
  /** Let a material carry its own clipping planes (a section view). Default false. */
  localClipping?: boolean;
  /** Keep a drawn frame readable after it is shown, for pictures taken of it. Default true. */
  preserveDrawingBuffer?: boolean;
  /** Hand the WebGL context back to the browser on dispose instead of waiting for it to be
   *  collected. Default false. */
  forceContextLoss?: boolean;
  /** Draw into this canvas rather than one of the viewer's own. The viewer does not move it
   *  and leaves it where it is on dispose; like its own, it is styled to fill its parent.
   *  Default: a new canvas, added to the container. */
  canvas?: HTMLCanvasElement;
  /** Shift-click adds a part to the selection or takes it out of it, and a shift-click on
   *  nothing leaves it as it is; a plain click still selects one, or clears the selection on
   *  nothing. Default false: every click selects one part, or none. */
  multiSelect?: boolean;
  /** Draw the selected parts' edges (or the hovered part's, when none is selected) over
   *  everything else, on the part itself, so they move, turn and hide with it. Default false:
   *  the glow alone. */
  outline?: boolean;
  /**
   * Snow: a few soft flakes falling slowly down the view, behind the model and round it, never in
   * front of it, for a model that hangs in the air. They fall at the pace of the kit's
   * `--dur-ambient` tier, in the theme's lightest colour, and follow the theme. None while the page
   * asks for reduced motion (`<html data-motion>`, else the system's setting), which is read again
   * whenever either changes; none on a page without the kit's stylesheet to read the tier from; and
   * never in a picture (`renderToPng`, `renderCoverPng`, `renderThumbnail`). Nothing is drawn or
   * done for it while it is off. `setSnow` turns it on and off. Default false.
   */
  snow?: boolean;
  /**
   * Draw a frame only when there is something new to show: the camera moved (an orbit, its
   * easing out, a view), the parts or anything about them changed, the plate, the theme, the
   * stage's size, a hover or a selection; every frame while the snow falls or an `onFrame` hook is
   * set. The relief look's shadows are drawn again only when the parts, the camera or the light
   * have moved. An app that changes the scene itself asks for a frame with `requestFrame`. Default
   * false: every animation frame is drawn, shadows and all.
   */
  onDemand?: boolean;
  /** Let go of a rebuild's old materials only once the new ones have been drawn, so the shader
   *  programs they share are kept rather than compiled again for every model that lands.
   *  Default false: the old materials go as the new parts are made. */
  keepPrograms?: boolean;
  /** Start with the build plate hidden, and make nothing for it (its mesh, its speckle) until
   *  `setPlateVisible(true)` first shows it: for a stage whose model hangs in the air. Default
   *  false: the plate is made and shown. */
  plateHidden?: boolean;
}

/** How a cover is shot (`renderCoverPng`). */
export interface CoverOptions {
  /** Pixels a side. Default 512. */
  edge?: number;
  /** 'iso' (the default): from a fixed three-quarter angle, so two covers of one model match.
   *  'view': from the way the user is looking at it now. */
  angle?: 'iso' | 'view';
}

/** How a thumbnail is shot (`renderThumbnail`). */
export interface ThumbnailOptions {
  /** Where the camera looks from: a direction from the model towards the camera, Z up.
   *  Default: the cover's three-quarter angle. */
  direction?: [number, number, number];
  /** Pixels tall. Default: `edge`, a square picture. */
  height?: number;
  /** Frame the model's box as seen from `direction`, edge to edge, rather than its bounding
   *  sphere, so a flat model seen face on fills the picture. Default false. */
  tight?: boolean;
}

export interface Viewer {
  /** Rebuild the meshes. The camera is kept unless `refit` is asked for, or the
   *  model changed size enough that it would leave the frame. */
  /**
   * Replace the model. `refit` re-frames the camera; otherwise the view is left alone.
   *
   * `anchor` is a model point to hold at the origin instead of centring the bounding box.
   * Centring is right for a single object; for an assembly whose extent changes as parts
   * come and go, it moves the part the user is looking at on every rebuild. A generator
   * that knows which part is the stable one passes its centre here.
   *
   * The model is measured with every layer in its place, so a layer an app has moved (an
   * exploded top) does not move where the model sits.
   */
  setParts(parts: ViewerPart[], refit?: boolean, anchor?: [number, number, number]): void;
  /** Frame the model from a named angle. */
  setView(preset: ViewPreset): void;
  /** Recolour one part in place, without rebuilding its geometry. */
  setPartColor(index: number, color: RGB): void;
  /** Replace one part's shape (and its `uv`, for one showing a picture), without rebuilding the
   *  others or moving the camera: its colour, its place in the list, any offset or pose it has,
   *  and its `cavity` shading, worked out again for the new shape, stay. */
  setPartGeometry(index: number, part: Pick<ViewerPart, 'positions' | 'indices' | 'stride' | 'uv' | 'normals' | 'shade'>): void;
  /** Show or hide one part. A hidden part is not picked, and a cover or a thumbnail is framed
   *  without it; so is a part in a layer the app has hidden. */
  setPartVisible(index: number, on: boolean): void;
  /** Called with the clicked part's index, or null when the click missed. */
  onPartPick(cb: (index: number | null, event: PointerEvent) => void): void;
  highlightPart(index: number | null): void;
  /** Select several parts at once, as shift-clicking each does with `multiSelect`. */
  highlightParts(indices: number[]): void;
  /** The selected parts' indices, in the order they were selected: a copy. */
  selection(): number[];
  clearHighlight(): void;
  /** Screen point -> model coordinates (mm, relative to the model's centre), or
   *  null if the ray misses. */
  pickPoint(clientX: number, clientY: number): [number, number, number] | null;
  /** Which part is under the pointer, or null. For a drag that starts on a specific part. */
  pickPart(clientX: number, clientY: number): number | null;
  /** Where the pointer's ray meets an axis-aligned plane (`axis` = `value`), in model
   *  coordinates — what a drag reads once the pointer has left the part it picked up. */
  pickOnPlane(clientX: number, clientY: number, value: number, axis?: 'z' | 'y'): [number, number, number] | null;
  /** The pointer's ray in model coordinates (as `pickPoint` gives them): where it starts, at the
   *  camera, and its direction, of length 1. For a drag across a curved surface the app can
   *  describe better than the meshes (a surface of revolution), which goes on past the model's edge
   *  where no mesh is under the pointer. */
  pickRay(clientX: number, clientY: number): { origin: [number, number, number]; direction: [number, number, number] };
  /** Slide one part without rebuilding it — how a drag stays smooth. Cleared by `setParts`. */
  setPartOffset(index: number, offset: [number, number, number]): void;
  /** Place one part: a translation and a rotation about the Y axis, in model coordinates —
   *  how an animation moves a part without touching its geometry. Cleared by `setParts`. */
  setPartPose(index: number, position: [number, number, number], rotationY: number): void;
  /** The group a layer's parts are drawn in (`ViewerPart.layer`), made the first time it is
   *  asked for and kept across `setParts`: move it, and its parts move. Every `setParts` empties
   *  it as it empties the model group, so it holds the viewer's parts and nothing of the app's. */
  layer(name: string): THREE.Group;
  /** The parts' meshes, in part order. */
  partMeshes(): THREE.Mesh[];
  /** Called after every `setParts`, once the parts are built and the model is seated, with
   *  their meshes. Returns a function that stops it. */
  onPartsSet(cb: (meshes: THREE.Mesh[], parts: ViewerPart[]) => void): () => void;
  /** Called once a frame, before the frame is drawn. Returns a function that stops it. A hook
   *  that throws is logged, once, and the frame is drawn without its work. */
  onFrame(cb: () => void): () => void;
  /** Stop drawing while something covers the stage, and start again. A disposed viewer stays
   *  stopped. */
  setPaused(paused: boolean): void;
  /** Show or hide the build plate. A hidden plate stays hidden through `setPlate` and theme
   *  changes, until it is shown again. */
  setPlateVisible(on: boolean): void;
  /** Several build plates, by their centres in the model's coordinates, for a job that takes more
   *  than one: give `setParts` the anchor `[0, 0, z]` with it, so the model stays on them. Default
   *  one, at the origin. */
  setPlateSpots(spots: readonly (readonly [number, number])[]): void;
  /** Start or stop the snow (`ViewerOptions.snow`). */
  setSnow(on: boolean): void;
  /** Draw a frame at the next chance, with `onDemand`: after changing the scene, the camera or
   *  the parts' meshes directly. Without it every frame is drawn anyway. */
  requestFrame(): void;
  /** Hand the viewer a hierarchy it did not build — a fold rig, a linkage, anything
   *  whose parts are parented to each other rather than sitting flat on the root.
   *
   *  It lives in its own group beside the parts, because `setParts` clears the root
   *  and does NOT traverse Group children: a hierarchy parented there would lose
   *  every descendant's geometry and material on the next rebuild without ever
   *  disposing them. Pass null to clear. The viewer takes ownership and disposes
   *  the whole subtree.
   *
   *  Framing uses the rig's extent at the moment it is set, and is never touched
   *  again — so a rig that animates does not drag the camera around with it. */
  setFoldRig(rig: THREE.Object3D | null, refit?: boolean): void;
  /** Put the fold rig back down on the floor after its progress has changed.
   *
   *  `setFoldRig` seats the model by measuring it ONCE, and that measurement stops
   *  being true the moment the fold moves — six of foldbox's nine styles swing a panel
   *  below where it put the floor, by up to 16 mm, which over a build plate reads as
   *  the box sinking into the bed. Call this whenever the fold is scrubbed or played;
   *  it only touches Z, so the framing and the centring stay where they were. */
  settleFoldRig(): void;
  /** Swap the floor: a build plate, or the plain grid. */
  setPlate(choice: PlateChoice): void;
  setTheme(theme: string): void;
  /** Suspend orbit — while dragging a handle, for instance. */
  setOrbitEnabled(on: boolean): void;
  /** A 2x-supersampled PNG of the current view, at the viewport's own size. */
  renderToPng(): Promise<Blob | null>;
  /**
   * A square, framed PNG of the whole model for a cover image: from a fixed three-quarter angle
   * (or the user's own, with `angle: 'view'`), on the stage's background, an explicit edge in
   * pixels a side (default 512).
   *
   * What a picture shows, this and `renderThumbnail` alike: the model as it is built, every layer
   * back in its place (an exploded view is shot put together) and the fold rig as it stands,
   * framed whole. Not the build plate, not a part that is hidden, and none of the pointer's
   * business: no hover, no selection, no outline. The stage gets all of it back once the picture
   * is taken.
   */
  renderCoverPng(opts?: number | CoverOptions): Promise<Blob | null>;
  /**
   * A square picture, as a PNG data URL: of `parts` if given (a result the stage is not
   * showing, built for the picture and freed after it), otherwise of the model on the stage,
   * shown as `renderCoverPng` shows it. From the default three-quarter angle whatever the user
   * has orbited to, so pictures side by side compare the models and not the camera. On a
   * transparent background with `alpha`, on the stage's background without. Null if the canvas
   * cannot be read.
   */
  renderThumbnail(edge: number, parts?: ViewerPart[], how?: ThumbnailOptions): string | null;
  /** Escape hatches for generator-specific overlays. */
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  /** Where the model group sits, so overlays can follow it. */
  readonly root: THREE.Group;
  readonly controls: OrbitControls;
  readonly renderer: THREE.WebGLRenderer;
  /** Whether the context has a stencil buffer: asked for with `stencil`, and given. Without
   *  one every stencil test passes, so stencilled caps would paint across the whole scene. */
  readonly hasStencil: boolean;
  dispose(): void;
}

function readTheme(): string {
  return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
}

/** Scene background = the `--bg` token, read live so the viewport can never seam against
 *  the chrome behind it. Fallbacks are the values these files used to hardcode. */
const sceneBg = () => themeColorHex('--bg', readTheme() === 'light' ? 0xf3f4f6 : 0x15171c);

/** The kit's ambient motion tier (`--dur-ambient`), in milliseconds: how long a flake of snow
 *  takes to fall across the stage. 0 on a page without the kit's stylesheet, which has no snow. */
function ambientPeriod(): number {
  const raw = getComputedStyle(document.documentElement).getPropertyValue('--dur-ambient').trim();
  const m = /^(\d+(?:\.\d+)?)(ms|s)$/.exec(raw);
  return m ? Number(m[1]) * (m[2] === 's' ? 1000 : 1) : 0;
}

/** Call `changed` whenever the page's motion setting may have changed: `<html data-motion>`, or
 *  the system's reduced-motion setting, which `effectiveMotion` falls back to. Returns a function
 *  that stops listening. */
function watchMotion(changed: () => void): () => void {
  const attribute = new MutationObserver(changed);
  attribute.observe(document.documentElement, { attributes: true, attributeFilter: ['data-motion'] });
  const system = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  system?.addEventListener('change', changed);
  return () => {
    attribute.disconnect();
    system?.removeEventListener('change', changed);
  };
}

function toColor(rgb: RGB): THREE.Color {
  return new THREE.Color().setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, THREE.SRGBColorSpace);
}

/** A glossy part (`ViewerPart.finish`): the matte part under a smooth clear coat, which gives the
 *  sharp highlights a glossy print has. The coat is the only surface that reflects: a second,
 *  rougher reflection from the colour beneath washed a red out to pink. */
const GLOSS = { metalness: 0, roughness: 0.5, specularIntensity: 0, clearcoat: 1, clearcoatRoughness: 0.06 } as const;
/** A metallic part, gold or silver: mostly metal, rough enough that it is satin rather than a
 *  mirror. With no environment to reflect, a metal shows almost nothing but its highlights, so it
 *  is less of one there, and the lights show its colour. */
const METAL = { metalness: 0.9, roughness: 0.32 } as const;
const METAL_UNREFLECTED = { metalness: 0.45, roughness: 0.38 } as const;

/** The relief look's lights that turn with the camera: where each shines from, seen from the
 *  model, in the camera's own frame (x to the right of the view, y up it, z back towards the
 *  viewer). The key comes from the camera's side, in front, a little to the left and above, so
 *  whatever faces the camera is well lit. The rake is weaker and low from the left, across the
 *  surface, and casts the shadows that show the relief. The rim comes from behind, on the right
 *  and above. */
const RELIEF_KEY = new THREE.Vector3(-0.35, 0.5, 0.8).normalize();
const RELIEF_RAKE = new THREE.Vector3(-0.85, 0.3, 0.2).normalize();
const RELIEF_RIM = new THREE.Vector3(0.6, 0.45, -0.65).normalize();
/** How much of the room a matte part reflects in the relief look: a hint, so the light's
 *  direction is what shapes the relief. A part with a `finish` reflects it fully. */
const RELIEF_MATTE_REFLECTION = 0.22;
/** The shadow map (the rake's in the relief look), pixels a side, and how far (in those pixels) a surface looks up its own
 *  shadow off itself along its normal: enough to keep a dense curved mesh from shadowing itself
 *  in stripes, little enough that a groove still shadows its own floor. About 0.15 mm for a model
 *  in a 70 mm cube. */
const RELIEF_SHADOW_MAP = 2048;
const RELIEF_NORMAL_BIAS = 2.5;

/** The material a part is drawn with, on the stage and in a thumbnail alike: both sides of every
 *  face, so a mesh with a face wound the wrong way still reads as solid. A part showing a picture
 *  (`map`) is white under it, so the picture keeps its own colours. With no `finish`, the matte
 *  material every part has always had; `reflected` says whether the scene has an environment for
 *  a finish to shine in. */
function partMaterial(color: RGB, map: THREE.Texture | null = null, opacity = 1, finish?: ViewerPart['finish'], reflected = true): THREE.MeshStandardMaterial {
  const seeThrough = opacity < 1;
  if (finish === 'gloss' || finish === 'metal') {
    const surface = {
      ...(map ? { color: 0xffffff, map } : { color: toColor(color) }),
      side: THREE.DoubleSide,
      ...(seeThrough ? { transparent: true, opacity, depthWrite: false } : {}),
    };
    return finish === 'gloss'
      ? new THREE.MeshPhysicalMaterial({ ...surface, ...GLOSS })
      : new THREE.MeshStandardMaterial({ ...surface, ...(reflected ? METAL : METAL_UNREFLECTED) });
  }
  return new THREE.MeshStandardMaterial({
    ...(map ? { color: 0xffffff, map } : { color: toColor(color) }),
    metalness: 0, roughness: 0.5, side: THREE.DoubleSide,
    ...(seeThrough ? { transparent: true, opacity, depthWrite: false } : {}),
  });
}

export function createViewer(container: HTMLElement, opts: ViewerOptions = {}): Viewer {
  const FRAME_MUL = opts.frameMul ?? 2.2;
  const FRAME_PAD = opts.framePad ?? 15;
  const soft = opts.look === 'soft';
  const relief = opts.look === 'relief';

  // Only what an app asked for is passed: the parameters the renderer has always been made
  // with are the parameters it is made with.
  const params: THREE.WebGLRendererParameters = { antialias: true, preserveDrawingBuffer: opts.preserveDrawingBuffer ?? true };
  if (opts.canvas) params.canvas = opts.canvas;
  if (opts.stencil) params.stencil = true;
  if (opts.alpha) params.alpha = true;
  const renderer = new THREE.WebGLRenderer(params);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  // The canvas fills its box by style, and only its drawing buffer is ever sized (`false` in every
  // `setSize`). A size in pixels written on the element would hold the stage open at its last
  // size while the page is being resized, which moves the layout round it.
  Object.assign(renderer.domElement.style, { display: 'block', width: '100%', height: '100%' });
  renderer.setSize(container.clientWidth, container.clientHeight, false);
  if (relief) {
    // Neutral keeps a filament's colour as it is; ACES turns a red towards pink.
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // On demand, the shadows are drawn again only when what casts them has moved (`aimFollowing`).
    if (opts.onDemand) renderer.shadowMap.autoUpdate = false;
  } else if (!soft) {
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
  }
  if (opts.localClipping) renderer.localClippingEnabled = true;
  if (!opts.canvas) container.appendChild(renderer.domElement);
  const hasStencil = !!opts.stencil && renderer.getContext().getContextAttributes()?.stencil === true;

  let theme = readTheme();
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(sceneBg());

  const camera = new THREE.PerspectiveCamera(45, aspect(), NEAR, FAR);
  camera.up.set(0, 0, 1); // Z up (CAD)
  camera.position.set(60, -60, 45);

  let pmrem: THREE.PMREMGenerator | null = null;
  /** The room the environment is drawn from, and the environment itself: both are held until
   *  dispose, which lets go of them and of their copies on the GPU. */
  let room: RoomEnvironment | null = null;
  let roomTarget: THREE.WebGLRenderTarget | null = null;
  function roomEnvironment() {
    pmrem = new THREE.PMREMGenerator(renderer);
    room = new RoomEnvironment();
    roomTarget = pmrem.fromScene(room, 0.04);
    scene.environment = roomTarget.texture;
  }
  /** The relief look's lights that turn with the camera, each with where it shines from in the
   *  camera's frame, the one that casts the shadows first; aimed as every frame starts
   *  (`aimFollowing`). */
  const following: [THREE.DirectionalLight, THREE.Vector3][] = [];
  if (relief) {
    roomEnvironment();

    const sky = new THREE.HemisphereLight(0xdfe8ff, 0x2a2018, 0.3);
    sky.position.set(0, 0, 1);
    scene.add(sky);
    const rake = new THREE.DirectionalLight(0xfff4e8, 1.3);
    rake.castShadow = true;
    rake.shadow.mapSize.set(RELIEF_SHADOW_MAP, RELIEF_SHADOW_MAP);
    rake.shadow.bias = -0.0002;
    const key = new THREE.DirectionalLight(0xfff8f0, 2.4);
    const rim = new THREE.DirectionalLight(0xcfe0ff, 1.3);
    scene.add(key, rake, rim);
    following.push([rake, RELIEF_RAKE], [key, RELIEF_KEY], [rim, RELIEF_RIM]);
    // Every frame drawn, the stage's and each picture's, from whichever angle it is drawn.
    scene.onBeforeRender = (_renderer, _scene, cam) => aimFollowing(cam);
  } else if (soft) {
    // Sky from above, a white key over the front right shoulder, a cool fill from behind on
    // the left.
    const sky = new THREE.HemisphereLight(0xffffff, 0x404654, 1.05);
    sky.position.set(0, 0, 1);
    scene.add(sky);
    const key = new THREE.DirectionalLight(0xffffff, 1.4);
    key.position.set(12, -18, 30);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0x9fb6ff, 0.5);
    fill.position.set(-18, 14, 10);
    scene.add(fill);
    if (opts.environment === 'room') roomEnvironment();
  } else {
    roomEnvironment();

    const key = new THREE.DirectionalLight(0xffffff, 1.8);
    key.position.set(40, -30, 70);
    scene.add(key);
    scene.add(new THREE.AmbientLight(0xffffff, 0.2));
  }

  let floorZ = -FLOOR_GAP;
  // Only what an app asked for is passed, as for the renderer.
  const buildPlate: BuildPlate = createBuildPlate(THREE, opts.plateHidden ? { theme, topZ: floorZ, lazy: true } : { theme, topZ: floorZ });
  buildPlate.setChoice(loadPlateChoice());
  scene.add(buildPlate.object);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;

  const root = new THREE.Group();
  scene.add(root);

  // A sibling of `root`, deliberately: `clearParts` empties the root on every
  // rebuild, so anything long-lived and hierarchical has to live outside it.
  const rig = new THREE.Group();
  scene.add(rig);

  const materials: THREE.MeshStandardMaterial[] = [];
  const partMeshes: THREE.Mesh[] = [];
  /** One texture per picture the parts show (`ViewerPart.texture`), kept while a part on the stage
   *  shows it, so a rebuild with the same picture does not upload it again. */
  const pictures = new Map<NonNullable<ViewerPart['texture']>, THREE.Texture>();
  /** The layers asked for, by name: groups inside `root` that `clearParts` empties but keeps. */
  const layers = new Map<string, THREE.Group>();
  const partsSetHooks = new Set<(meshes: THREE.Mesh[], parts: ViewerPart[]) => void>();
  const frameHooks = new Set<() => void>();
  /** Frame hooks that have thrown, logged the first time only: a hook runs every frame. */
  const brokenHooks = new WeakSet<() => void>();
  /** Scratch for `pictureBox`, made before the first frame is drawn: the relief look's lights
   *  measure the model by it as every frame starts (`aimFollowing`). */
  const partBox = new THREE.Box3();
  /** While a thumbnail is drawn of parts the stage is not showing, those parts. */
  let pictured: THREE.Group | null = null;
  const litBox = new THREE.Box3();
  const litSphere = new THREE.Sphere();
  const turn = new THREE.Quaternion();
  /** On demand: what the shadow map was last drawn for, the light's turn and reach and every part
   *  that casts a shadow as it stood (`shadowIfMoved`). */
  let shadowDrawnFor: number[] = [];

  // Radius the camera was last framed for. A rebuild only re-frames when the
  // model grew or shrank enough to leave the view — otherwise dragging a slider
  // would yank the camera back to default on every tick.
  let framedRadius = 0;
  /** The extent the camera was last framed for, which `frame` measures by. */
  const framedSize = new THREE.Vector3();
  let lastSize = new THREE.Vector3(40, 40, 10);
  /** Where the model's centre ended up in world space after `setParts` positioned it. The
   *  presets aim here. With no anchor it is (0, 0, height/2) — the model sits on the plate —
   *  but an anchored assembly can hang below the origin, and aiming at height/2 then framed
   *  empty air above it. */
  let lastCentre = new THREE.Vector3(0, 0, 5);

  function aspect() {
    const h = container.clientHeight;
    return h > 0 ? container.clientWidth / h : 1;
  }

  /** How far from the model the camera is framed: `radius` is the model's largest extent,
   *  `size` its extent on each axis. */
  function distanceFor(radius: number, size: THREE.Vector3): number {
    if (opts.frame) return fillDistance(size.length() / 2, camera.fov, camera.aspect, opts.frame.fill);
    return frameDistance(radius, FRAME_MUL, FRAME_PAD);
  }

  function disposeMesh(mesh: THREE.Mesh) {
    mesh.geometry.dispose();
    retire(mesh.material as THREE.Material);
  }

  /** A part's material: its picture, when it has one and the `uv` to lay it on, else its colour. */
  function materialOf(p: ViewerPart): THREE.MeshStandardMaterial {
    if (!p.uv || !p.texture) return partMaterial(p.color, null, p.opacity, p.finish, !!roomTarget);
    let map = pictures.get(p.texture);
    if (!map) {
      map = new THREE.Texture(p.texture);
      map.colorSpace = THREE.SRGBColorSpace;
      map.needsUpdate = true;
      pictures.set(p.texture, map);
    }
    return partMaterial(p.color, map, p.opacity, p.finish, !!roomTarget);
  }

  /** A part as it is drawn, on the stage (with the material `materialOf` made it) and in a
   *  thumbnail alike: its geometry and material, and what `cavity` and the relief look add. */
  function partMesh(p: ViewerPart, material?: THREE.MeshStandardMaterial): THREE.Mesh {
    const geometry = partGeometry(p);
    const mat = material ?? materialOf(p);
    if (p.normals ? !!p.shade : p.cavity) mat.vertexColors = true;
    if (!relief) return new THREE.Mesh(geometry, mat);
    // Back faces into the shadow map, so no face shadows itself: on a dense curved mesh drawn both
    // sides, that is stripes. The parts are closed, so whatever a front face shades, a back one does.
    mat.shadowSide = THREE.BackSide;
    if (!p.finish && roomTarget) {
      // The room on the material itself: only then is the material's own intensity used. The
      // scene's environment goes in at the scene's intensity.
      mat.envMap = roomTarget.texture;
      mat.envMapIntensity = RELIEF_MATTE_REFLECTION;
    }
    const mesh = new THREE.Mesh(geometry, mat);
    // A see-through part is not part of the model: it throws no shadow.
    mesh.castShadow = (p.opacity ?? 1) >= 1;
    mesh.receiveShadow = true;
    return mesh;
  }

  /** Let go of every picture no part on the stage shows, and of its copy on the GPU. A material's
   *  dispose leaves its picture alone, which is what keeps one across rebuilds. */
  function releasePictures() {
    if (!pictures.size) return;
    const shown = new Set(materials.map((m) => m.map));
    for (const [source, map] of pictures) {
      if (shown.has(map)) continue;
      map.dispose();
      pictures.delete(source);
    }
  }

  function clearParts() {
    clearOutline();
    for (const child of [...root.children]) {
      // A layer's group stays where the app put it, emptied as the model group is: every child
      // goes, and every mesh among them is disposed.
      if (child instanceof THREE.Group && [...layers.values()].includes(child)) {
        for (const part of [...child.children]) {
          child.remove(part);
          if (part instanceof THREE.Mesh) disposeMesh(part);
        }
        continue;
      }
      root.remove(child);
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
        retire(child.material as THREE.Material);
      }
    }
    materials.length = 0;
    partMeshes.length = 0;
  }

  /** With `keepPrograms`, the materials a rebuild replaced, let go of once a frame has drawn the
   *  new ones (`draw`): by then the new ones hold the programs the old ones shared. */
  const retired: THREE.Material[] = [];
  function retire(m: THREE.Material) {
    if (opts.keepPrograms) retired.push(m);
    else m.dispose();
  }
  function releaseRetired() {
    for (const m of retired.splice(0)) m.dispose();
  }
  /** Every frame the viewer draws, the stage's and each picture's, goes through here. */
  function draw() {
    renderer.render(scene, camera);
    if (retired.length) releaseRetired();
  }

  function layer(name: string): THREE.Group {
    let group = layers.get(name);
    if (!group) {
      group = new THREE.Group();
      group.name = `layer:${name}`;
      layers.set(name, group);
      root.add(group);
    }
    return group;
  }

  /** Every layer moved back into its place while `fn` measures or draws, then put back. */
  function withLayersInPlace<T>(fn: () => T): T {
    if (!layers.size) return fn();
    const moved = [...layers.values()].map((g) => [g, g.position.clone(), g.quaternion.clone()] as const);
    for (const [g] of moved) {
      g.position.set(0, 0, 0);
      g.quaternion.identity();
    }
    try {
      return fn();
    } finally {
      for (const [g, p, q] of moved) {
        g.position.copy(p);
        g.quaternion.copy(q);
      }
    }
  }

  /** Dispose a whole subtree. `clearParts` only reaches direct Mesh children, which
   *  is enough for the flat part list and not enough for anything nested. */
  function disposeSubtree(obj: THREE.Object3D) {
    obj.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
        const m = child.material;
        if (Array.isArray(m)) for (const one of m) one.dispose();
        else (m as THREE.Material).dispose();
      }
    });
  }

  /** Lowest point of the fold rig right now, measured from a zeroed offset so the
   *  last frame's lift cannot compound into this one. */
  function settleFoldRig(): void {
    if (!rig.children.length) return;
    wantFrame();
    const prev = rig.position.z;
    rig.position.z = 0;
    rig.updateMatrixWorld(true);
    const min = new THREE.Box3().setFromObject(rig).min.z;
    if (!Number.isFinite(min)) {
      rig.position.z = prev;
      return;
    }
    // Keep whatever is currently lowest resting ON the floor. A box folding on a
    // table never passes through it, and this is the same statement.
    rig.position.z = -min;
  }

  function setFoldRig(next: THREE.Object3D | null, refit = false) {
    wantFrame();
    for (const child of [...rig.children]) {
      rig.remove(child);
      disposeSubtree(child);
    }
    if (!next) return;
    rig.add(next);

    // Same measure-from-zero discipline as setParts: `setFromObject` reuses the
    // parent's cached matrix, so measuring without resetting first folds the last
    // build's offset into this one and the model creeps on every rebuild.
    rig.position.set(0, 0, 0);
    rig.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(rig);
    if (!Number.isFinite(box.min.x)) return;
    const centre = box.getCenter(new THREE.Vector3());
    rig.position.set(-centre.x, -centre.y, -box.min.z);
    const size = box.getSize(new THREE.Vector3());
    const radius = Math.max(size.x, size.y, size.z);

    if (refit || framedRadius === 0) {
      framedRadius = radius;
      framedSize.copy(size);
      const offset = camera.position.clone().sub(controls.target);
      controls.target.set(0, 0, size.z / 2);
      camera.position
        .copy(controls.target)
        .add(offset.setLength(distanceFor(radius, size)));
      controls.update();
    }
  }

  function setParts(parts: ViewerPart[], refit = false, anchor?: [number, number, number]) {
    buildParts(parts, refit, anchor);
    if (partsSetHooks.size) {
      const meshes = partMeshes.slice();
      for (const cb of [...partsSetHooks]) cb(meshes, parts);
    }
  }

  function buildParts(parts: ViewerPart[], refit: boolean, anchor?: [number, number, number]) {
    clearParts();
    wantFrame();

    for (let i = 0; i < parts.length; i++) {
      const p = parts[i]!;
      const mat = materialOf(p);
      materials.push(mat);
      const mesh = partMesh(p, mat);
      mesh.userData.partIndex = i;
      mesh.userData.partName = p.name;
      partMeshes.push(mesh);
      (p.layer === undefined ? root : layer(p.layer)).add(mesh);
    }
    releasePictures();

    // An empty build is a real state, not an error: a generator whose text field is
    // momentarily blank calls this with no parts. Measuring it is what breaks the view.
    // A fresh Box3 starts at min +Infinity / max -Infinity; `getCenter` guards for that
    // and returns the origin, but `box.min.z` below is read raw, so the model group lands
    // at z = -Infinity — and the *next* build measures against that and goes to NaN. The
    // model then never comes back until reload. `framedRadius` is deliberately left alone:
    // zeroing it makes the following build satisfy `framedRadius === 0` and hard-reset to
    // iso, which is the camera jump this whole block exists to avoid.
    if (parts.length === 0) {
      lastSize.set(0, 0, 0);
      return;
    }

    // Centre X/Y and drop the bottom face to z = 0, so the model sits on the plate.
    //
    // Measure from a zeroed, freshly-updated matrix. `expandByObject` calls
    // `updateWorldMatrix(false, false)` on the group and then derives each child's world
    // matrix from it, so the group's *previous* offset is still baked in — the box comes
    // back in the last build's frame and the new offset stacks on the old one. With an
    // off-centre model that makes `root.position` flip-flop between two values on every
    // rebuild, so the model hops sideways on every keystroke. The four apps that carry
    // their own viewer fixed this in 34224d7; this shared one was missed.
    root.position.set(0, 0, 0);
    const box = withLayersInPlace(() => {
      root.updateMatrixWorld(true);
      return new THREE.Box3().setFromObject(root);
    });
    const seat = seatOf(box, anchor);
    root.position.copy(seat.offset);
    lastSize = box.getSize(new THREE.Vector3());
    lastCentre = seat.centre;

    const radius = Math.max(lastSize.x, lastSize.y, lastSize.z);
    if (refit || framedRadius === 0) {
      setView('iso');
      return;
    }

    // Editing a parameter must never move the camera in a way the user can feel.
    //
    // This used to re-frame to the 'iso' preset once the model's radius crossed a
    // 1.6x / 0.62x threshold. Two problems: it teleported the camera to a fixed
    // angle, discarding whatever orbit the user had set, and because it was a
    // THRESHOLD it fired as a single discontinuous jolt part-way through a drag.
    // Corner radius and thickness barely change the radius so they never tripped
    // it and felt perfectly smooth — width and height did, and jumped.
    //
    // Now the angle is never touched, and the distance only eases outward, and
    // only while the model is actually outgrowing the frame. Every intermediate
    // value of a slider drag gets a proportional correction instead of one lurch,
    // and a user who deliberately zoomed in keeps their close-up until the model
    // genuinely needs more room (`followOutDistance`).
    const offset = camera.position.clone().sub(controls.target);
    const to = followOutDistance(
      offset.length(),
      framedRadius === 0 ? null : distanceFor(framedRadius, framedSize),
      distanceFor(radius, lastSize),
      radius > framedRadius,
    );
    if (to !== null) {
      camera.position.copy(controls.target).add(offset.setLength(to));
      controls.update();
    }
    framedRadius = radius;
    framedSize.copy(lastSize);
  }

  /** Point the camera at the model from a preset angle, at a fitting distance. */
  function setView(preset: ViewPreset) {
    wantFrame();
    const radius = Math.max(lastSize.x, lastSize.y, lastSize.z);
    if (opts.frame) camera.position.copy(lastCentre).addScaledVector(presetDirection(preset), distanceFor(radius, lastSize));
    else presetPosition(preset, lastCentre, lastSize, frameDistance(radius, FRAME_MUL, FRAME_PAD), camera.position);
    controls.target.copy(lastCentre);
    controls.update();
    framedRadius = radius;
    framedSize.copy(lastSize);
  }

  // ---- picking, hover and selection ----
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const HILITE = new THREE.Color(0x3b82f6);
  let hoveredIndex: number | null = null;
  /** The selected parts: one, or with `multiSelect` and shift-clicks, several. */
  let selected: number[] = [];
  let pickCb: ((index: number | null, event: PointerEvent) => void) | null = null;
  let downX = 0;
  let downY = 0;
  let downT = 0;

  /** The edges drawn over the selection (`outline`), and their one material. */
  const outlines: THREE.LineSegments[] = [];
  const outlineMaterial = opts.outline ? new THREE.LineBasicMaterial({ color: 0x3b82f6, depthTest: false }) : null;

  function clearOutline() {
    for (const line of outlines) {
      line.removeFromParent();
      line.geometry.dispose();
    }
    outlines.length = 0;
  }

  function applyHighlight() {
    wantFrame();
    for (let i = 0; i < materials.length; i++) {
      const m = materials[i]!;
      const on = selected.includes(i) || hoveredIndex === i;
      if (on) {
        m.emissive.copy(HILITE);
        m.emissiveIntensity = hoveredIndex === i ? 0.4 : 0.2;
      } else {
        m.emissiveIntensity = 0;
      }
    }
    if (!outlineMaterial) return;
    clearOutline();
    const traced = selected.length ? selected : hoveredIndex !== null ? [hoveredIndex] : [];
    for (const i of traced) {
      const mesh = partMeshes[i];
      if (!mesh) continue;
      // On the part itself, so an offset, a pose or hiding it takes its outline along.
      const line = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, 15), outlineMaterial);
      line.renderOrder = 999;
      mesh.add(line);
      outlines.push(line);
    }
  }

  /** Whether an object is drawn: it and every group it hangs in are visible. three's raycaster
   *  and Box3 look at neither, so a hidden part is left out of picks and pictures here. */
  function drawn(obj: THREE.Object3D): boolean {
    for (let o: THREE.Object3D | null = obj; o; o = o.parent) if (!o.visible) return false;
    return true;
  }

  /** Aim the raycaster from the camera through a point on the stage. The camera's world matrix
   *  is brought up to date first: a rebuild or a view moves the camera, and only the next frame
   *  would update it, so a pick in between looked from where the camera had been. */
  function aimAt(clientX: number, clientY: number) {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    camera.updateMatrixWorld();
    raycaster.setFromCamera(pointer, camera);
  }

  function castAt(clientX: number, clientY: number) {
    if (partMeshes.length === 0) return null;
    aimAt(clientX, clientY);
    // The parts too: seating, an offset or a pose moves them, and the next frame would place them.
    root.updateMatrixWorld();
    return raycaster.intersectObjects(partMeshes.filter(drawn), false)[0] ?? null;
  }

  function pickIndexAt(clientX: number, clientY: number): number | null {
    const hit = castAt(clientX, clientY);
    const idx = hit ? (hit.object.userData as { partIndex?: number }).partIndex : undefined;
    return typeof idx === 'number' ? idx : null;
  }

  const dragPlane = new THREE.Plane();
  const dragHit = new THREE.Vector3();
  function pickOnPlane(clientX: number, clientY: number, value: number, axis: 'z' | 'y' = 'z'): [number, number, number] | null {
    aimAt(clientX, clientY);
    if (axis === 'z') dragPlane.set(new THREE.Vector3(0, 0, 1), -(value + root.position.z));
    else dragPlane.set(new THREE.Vector3(0, 1, 0), -(value + root.position.y));
    if (!raycaster.ray.intersectPlane(dragPlane, dragHit)) return null;
    return [dragHit.x - root.position.x, dragHit.y - root.position.y, dragHit.z - root.position.z];
  }

  function pickPoint(clientX: number, clientY: number): [number, number, number] | null {
    const hit = castAt(clientX, clientY);
    if (!hit) return null;
    const p = hit.point;
    return [p.x - root.position.x, p.y - root.position.y, p.z - root.position.z];
  }

  function pickRay(clientX: number, clientY: number): { origin: [number, number, number]; direction: [number, number, number] } {
    aimAt(clientX, clientY);
    const { origin: o, direction: d } = raycaster.ray;
    return { origin: [o.x - root.position.x, o.y - root.position.y, o.z - root.position.z], direction: [d.x, d.y, d.z] };
  }

  const onPointerMove = (e: PointerEvent) => {
    if (e.buttons !== 0) return;
    const idx = pickIndexAt(e.clientX, e.clientY);
    renderer.domElement.style.cursor = idx === null ? '' : 'pointer';
    if (idx !== hoveredIndex) {
      hoveredIndex = idx;
      applyHighlight();
    }
  };
  const onPointerLeave = () => {
    if (hoveredIndex !== null) {
      hoveredIndex = null;
      applyHighlight();
    }
  };
  const onPointerDown = (e: PointerEvent) => {
    downX = e.clientX;
    downY = e.clientY;
    downT = performance.now();
  };
  /** A tap on part `idx`, or on empty space: select it (with `multiSelect` and shift, add it to
   *  the selection or take it out), and tell the app. */
  function tapPart(idx: number | null, e: PointerEvent) {
    if (opts.multiSelect && e.shiftKey) {
      // Shift on nothing is a slip while adding to a selection, not a request to drop it.
      if (idx !== null) selected = selected.includes(idx) ? selected.filter((i) => i !== idx) : [...selected, idx];
    } else {
      selected = idx === null ? [] : [idx];
    }
    applyHighlight();
    pickCb?.(idx, e);
  }
  const onPointerUp = (e: PointerEvent) => {
    // Ignore the pointerup that ends an orbit drag or a long press.
    if (Math.hypot(e.clientX - downX, e.clientY - downY) > 5) return;
    if (performance.now() - downT > 500) return;
    tapPart(pickIndexAt(e.clientX, e.clientY), e);
  };
  renderer.domElement.addEventListener('pointermove', onPointerMove);
  renderer.domElement.addEventListener('pointerleave', onPointerLeave);
  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  renderer.domElement.addEventListener('pointerup', onPointerUp);

  // ---- sizing ----
  function onResize() {
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (w === 0 || h === 0) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    wantFrame();
  }
  window.addEventListener('resize', onResize);
  const resizeObserver = new ResizeObserver(() => onResize());
  resizeObserver.observe(container);

  let raf = 0;
  /** With `onDemand`: whether the next animation frame has something new to draw. Set by
   *  everything that changes what the stage shows (`wantFrame`), cleared when a frame is drawn. */
  let frameWanted = true;
  /** Whether snow is falling: every frame is drawn then. */
  let snowFalling = false;
  /** Something the stage shows has changed: draw the next frame. */
  function wantFrame() {
    frameWanted = true;
  }
  // The camera moved: an orbit, a zoom, its easing out, a view.
  if (opts.onDemand) controls.addEventListener('change', wantFrame);
  /** Set by `dispose`: nothing starts the loop again after it. */
  let disposed = false;
  /** True while `renderCoverPng` owns the canvas. The self-heal below would otherwise
   *  resize the drawing buffer back to the viewport between the cover render and the
   *  `toBlob` that reads it — which clears it, and the cover comes back blank. */
  let capturing = false;
  function animate() {
    raf = requestAnimationFrame(animate);
    if (capturing) return;
    // Self-heal the canvas size: the stage is a CSS-grid cell whose height
    // settles a frame or two after the viewer is built, and neither the window
    // 'resize' event nor the first ResizeObserver callback reliably catches
    // that — so the canvas can get stuck at its tiny initial size. Comparing
    // each frame is cheap and fixes it whenever it drifts.
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (
      w > 0 && h > 0 &&
      (renderer.domElement.width !== Math.floor(w * renderer.getPixelRatio()) ||
        renderer.domElement.height !== Math.floor(h * renderer.getPixelRatio()))
    ) {
      onResize();
    }
    controls.update();
    // Depth precision follows where the camera actually IS, not how the model was
    // framed, so this tracks the zoom rather than being set once per build. Cheap:
    // `setTopZ` is a position write, and the guard means it only fires on real moves.
    //
    // Measured to the FAR side of the model, not to the point the camera is aimed at.
    // A big flat blank seen at a grazing angle has its far edge hundreds of mm beyond
    // the centre, and precision falls off as the square of distance — so sizing the
    // gap on the centre leaves the far half of the sheet still fighting the plate,
    // which is exactly how it looks: clean near the camera, hatched further away.
    // A hidden plate has no reach: framing against it left a hanging model tiny in the view.
    const reach = Math.max(framedRadius, buildPlate.object.visible ? buildPlate.radius() : 0);
    const wantFloor = -floorGapFor(camera.position.distanceTo(controls.target) + reach);
    if (Math.abs(wantFloor - floorZ) > 1e-3) {
      floorZ = wantFloor;
      buildPlate.setTopZ(floorZ);
      wantFrame();
    }
    // From below, a solid plate would sit between the camera and the model —
    // ghost it rather than hiding it, so it never pops as you orbit past level.
    buildPlate.setGhosted(camera.position.z <= floorZ);
    if (frameHooks.size || snowFalling) frameWanted = true;
    // Each hook on its own: one that throws costs its own work, never the frame or the others.
    for (const cb of [...frameHooks]) {
      try {
        cb();
      } catch (err) {
        if (!brokenHooks.has(cb)) {
          brokenHooks.add(cb);
          console.error('An onFrame hook threw; the stage is drawn without its work.', err);
        }
      }
    }
    if (opts.onDemand && !frameWanted) return;
    frameWanted = false;
    draw();
  }
  animate();

  /** Stop drawing, or start again. Two render loops running at once is double the GPU's work
   *  for a scene nobody can see, and the extra pressure is what makes a browser drop a context. */
  function setPaused(paused: boolean) {
    if (disposed) return;
    if (paused) {
      cancelAnimationFrame(raf);
      raf = 0;
    } else if (!raf) {
      wantFrame();
      animate();
    }
  }

  // ---- snow ----
  /** Whether the app asked for snow (`ViewerOptions.snow`, `setSnow`). It falls only while the
   *  page allows motion too. */
  let snowWanted = false;
  /** The flakes, while they fall: made when they start and let go of when they stop, so snow
   *  that is off costs nothing at all. */
  let snow: Snowfall | null = null;
  /** Stops listening for the page's motion setting: set while snow is wanted. */
  let unwatchMotion: (() => void) | null = null;

  /** What the snow falls behind: the model, as a picture frames it. */
  function snowAround(out: THREE.Sphere): THREE.Sphere {
    const box = pictureBox();
    return box.isEmpty() ? out.set(lastCentre, 1) : box.getBoundingSphere(out);
  }

  /** Start the snow, stop it or recolour it, from what the app asked for, the page's motion
   *  setting and the theme's colours. */
  function refreshSnow() {
    const period = snowWanted && !disposed && effectiveMotion() === 'full' ? ambientPeriod() : 0;
    // Flakes in the theme's own colours: its text (light on a dark theme) and its panels (light
    // on a light one), over its background. -1 is a token the page does not have.
    const colours = [themeColorHex('--text', -1), themeColorHex('--panel', -1), themeColorHex('--bg', -1)] as const;
    if (period > 0 && !colours.includes(-1)) {
      if (!snow) {
        snow = snowfall({ period, around: snowAround });
        scene.add(snow.object);
      }
      snow.paint(...colours);
    } else if (snow) {
      snow.dispose();
      snow = null;
    }
    snowFalling = !!snow;
    wantFrame();
  }

  function setSnow(on: boolean) {
    if (disposed) return;
    snowWanted = on;
    if (on && !unwatchMotion) unwatchMotion = watchMotion(refreshSnow);
    if (!on && unwatchMotion) {
      unwatchMotion();
      unwatchMotion = null;
    }
    refreshSnow();
  }

  /** `draw` with the snow out of the frame: a picture is of the model, never of the stage's
   *  weather. */
  function withoutSnow<T>(draw: () => T): T {
    const flakes = snow?.object;
    if (!flakes?.visible) return draw();
    flakes.visible = false;
    try {
      return draw();
    } finally {
      flakes.visible = true;
    }
  }

  // ---- theme ----
  function setTheme(next: string) {
    wantFrame();
    theme = next === 'light' ? 'light' : 'dark';
    scene.background = new THREE.Color(sceneBg());
    buildPlate.setTheme(theme);
    if (snowWanted) refreshSnow();
  }
  const themeObserver =
    opts.observeTheme === false
      ? null
      : new MutationObserver(() => setTheme(readTheme()));
  themeObserver?.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  if (opts.snow) setSnow(true);

  /** Draw a picture's frame: `draw` runs with the pointer's business cleared (no hover, no
   *  selection, no outline) and every layer in its place, and the stage gets both back the moment
   *  it returns, before anything else can draw or click. The one rule both pictures follow (see
   *  `Viewer.renderCoverPng`). */
  function asPictured<T>(draw: () => T): T {
    const hovered = hoveredIndex;
    const chosen = selected;
    hoveredIndex = null;
    selected = [];
    applyHighlight();
    try {
      return withoutSnow(() => withLayersInPlace(draw));
    } finally {
      hoveredIndex = hovered;
      selected = chosen;
      applyHighlight();
    }
  }

  /** What a picture frames: every part that is drawn (`drawn`: one hidden with setPartVisible,
   *  or in a hidden layer, is not) and the fold rig. Read once `root` and `rig` have their world
   *  matrices; each part is measured as Box3.expandByObject measures it, without its outline. */
  function pictureBox(): THREE.Box3 {
    const box = new THREE.Box3();
    for (const mesh of partMeshes) {
      if (!drawn(mesh)) continue;
      mesh.updateWorldMatrix(false, false);
      if (mesh.geometry.boundingBox === null) mesh.geometry.computeBoundingBox();
      box.union(partBox.copy(mesh.geometry.boundingBox!).applyMatrix4(mesh.matrixWorld));
    }
    if (rig.children.length) box.expandByObject(rig);
    return box;
  }

  /** Aim the lights that turn with the camera (the relief look) for a frame drawn from `cam`, as it
   *  starts: each shines on the middle of what the frame shows from its own side of the view, and
   *  the key's shadow covers what the frame shows and no more, so every pixel of its shadow map is
   *  spent on the model. The scene's matrices are up to date by then; the lights' are brought up
   *  to date here. */
  function aimFollowing(cam: THREE.Camera) {
    const box = pictured ? litBox.makeEmpty().expandByObject(pictured) : pictureBox();
    const sphere = box.isEmpty() ? litSphere.set(lastCentre, 1) : box.getBoundingSphere(litSphere);
    // A little room round the model, so the shadow's edge never lies on it.
    const r = Math.max(sphere.radius, 1) * 1.02;
    cam.getWorldQuaternion(turn);
    for (const [light, from] of following) {
      light.position.copy(from).applyQuaternion(turn).multiplyScalar(2 * r).add(sphere.center);
      light.target.position.copy(sphere.center);
      light.updateMatrixWorld();
      light.target.updateMatrixWorld();
    }
    const shadow = following[0]![0].shadow;
    const view = shadow.camera;
    view.left = view.bottom = -r;
    view.right = view.top = r;
    // The light stands 2r from the middle: the model lies between r and 3r from it.
    view.near = r;
    view.far = 3 * r;
    view.updateProjectionMatrix();
    shadow.normalBias = (RELIEF_NORMAL_BIAS * 2 * r) / RELIEF_SHADOW_MAP;
    if (opts.onDemand) shadowIfMoved(sphere.center, r, pictured ? [pictured] : [root, rig]);
  }

  /** Draw the shadow map with this frame if anything it was drawn for has changed. */
  function shadowIfMoved(centre: THREE.Vector3, r: number, casters: THREE.Object3D[]) {
    const now = [turn.x, turn.y, turn.z, turn.w, centre.x, centre.y, centre.z, r];
    for (const group of casters) {
      if (!drawn(group)) continue;
      group.traverseVisible((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh && mesh.castShadow) now.push(mesh.id, mesh.geometry.id, ...mesh.matrixWorld.elements);
      });
    }
    // Within a hair: the controls aim the camera afresh every frame, and its turn's last bits wander.
    if (now.length === shadowDrawnFor.length && now.every((x, i) => Math.abs(x - shadowDrawnFor[i]!) <= 1e-7 * (1 + Math.abs(x)))) return;
    shadowDrawnFor = now;
    renderer.shadowMap.needsUpdate = true;
  }

  /**
   * A cover image, deliberately NOT a screenshot of the viewport.
   *
   * A screenshot ships whatever the user last dragged: the model half out of frame, the
   * build plate and its grid filling most of the picture, and a PNG sized by the pane —
   * foldbox's was 1704 x 1698 and about 3 MB as a data URL, six times the clicker's.
   * This frames the model itself, square, from one fixed three-quarter angle, on the flat
   * scene background, at `edge` pixels a side.
   *
   * The angle is fixed rather than the user's, so two exports of the same box produce the
   * same cover: a cover is the product shot, not a record of the last orbit. `angle: 'view'`
   * shoots from where the user is looking instead.
   */
  async function renderCoverPng(cover: number | CoverOptions = {}): Promise<Blob | null> {
    const { edge = 512, angle = 'iso' } = typeof cover === 'number' ? { edge: cover } : cover;
    /* Restore from the RENDERER's own size, not from `container.clientWidth`. The container
       measures 0 x 0 whenever its pane is hidden or mid-layout, and restoring to that leaves
       the canvas permanently 0 x 0 — the viewport goes black until a window resize. */
    const prevSize = renderer.getSize(new THREE.Vector2());
    const prevRatio = renderer.getPixelRatio();
    const prevAspect = camera.aspect;
    const prevPos = camera.position.clone();
    const prevTarget = controls.target.clone();
    const plateWasVisible = buildPlate.object.visible;
    const dir = angle === 'view' ? prevPos.clone().sub(prevTarget).normalize() : COVER_DIR;
    if (dir.lengthSq() === 0) dir.copy(COVER_DIR);

    capturing = true;
    // `finally`, because a throw in here would otherwise leave the viewport frozen at 512 px
    // with the plate gone and the render loop parked: the capture owns the canvas, so it has
    // to hand it back whatever happens.
    try {
      buildPlate.object.visible = false;
      asPictured(() => {
        root.updateMatrixWorld(true);
        rig.updateMatrixWorld(true);

        // Both the flat parts and anything hierarchical (a fold rig), so a model that lives
        // only in the rig — which is every foldbox box — is framed rather than missed.
        const box = pictureBox();
        if (!box.isEmpty()) {
          const centre = box.getCenter(new THREE.Vector3());
          // Sphere radius, so the fit holds at any angle, and the frame is square, so the
          // vertical FOV governs both directions.
          const radius = Math.max(box.getSize(new THREE.Vector3()).length() / 2, 1);
          camera.position.copy(centre).addScaledVector(dir, coverDistance(radius, camera.fov));
          camera.lookAt(centre);
        }
        camera.aspect = 1;
        camera.updateProjectionMatrix();

        // `updateStyle: false` — the drawing buffer changes shape, the canvas element on
        // screen does not, so nothing flickers while the shot is taken.
        renderer.setPixelRatio(1);
        renderer.setSize(edge, edge, false);
        draw();
      });
      return await new Promise<Blob | null>((res) => renderer.domElement.toBlob((b) => res(b), 'image/png'));
    } finally {
      renderer.setPixelRatio(prevRatio);
      renderer.setSize(prevSize.x, prevSize.y, false);
      camera.aspect = prevAspect;
      camera.updateProjectionMatrix();
      camera.position.copy(prevPos);
      controls.target.copy(prevTarget);
      controls.update(); // re-aims the camera at the user's own orbit target
      buildPlate.object.visible = plateWasVisible;
      draw(); // put the user's frame back before they can see this one
      capturing = false;
    }
  }

  /** A card's picture: see `Viewer.renderThumbnail`. Synchronous, so the frame on the stage is
   *  put back before anything can paint in between. */
  function renderThumbnail(edge: number, parts?: ViewerPart[], how: ThumbnailOptions = {}): string | null {
    const high = Math.max(1, Math.round(how.height ?? edge));
    const wide = edge / high;
    const dir = how.direction ? new THREE.Vector3(...how.direction).normalize() : COVER_DIR;
    const prevSize = renderer.getSize(new THREE.Vector2());
    const prevRatio = renderer.getPixelRatio();
    const prevAspect = camera.aspect;
    const prevPos = camera.position.clone();
    const prevBackground = scene.background;
    const prevClear = renderer.getClearColor(new THREE.Color());
    const prevClearAlpha = renderer.getClearAlpha();
    const plateWasVisible = buildPlate.object.visible;
    const rigWasVisible = rig.visible;
    const rootWasVisible = root.visible;
    let shot: THREE.Group | null = null;
    let url: string | null = null;

    buildPlate.object.visible = false;
    try {
      asPictured(() => {
        const box = new THREE.Box3();
        if (parts) {
          shot = new THREE.Group();
          for (const p of parts) if ((p.opacity ?? 1) >= 1) shot.add(partMesh(p));
          scene.add(shot);
          pictured = shot;
          root.visible = false;
          rig.visible = false;
          shot.updateMatrixWorld(true);
          box.expandByObject(shot);
        } else {
          // The flat parts and anything hierarchical (a fold rig), as the cover frames them.
          root.updateMatrixWorld(true);
          rig.updateMatrixWorld(true);
          box.copy(pictureBox());
        }
        const centre = box.isEmpty() ? new THREE.Vector3() : box.getCenter(new THREE.Vector3());
        const radius = box.isEmpty() ? 1 : Math.max(box.getSize(new THREE.Vector3()).length() / 2, 1);
        // The sphere fits the narrower side; a tight shot fits the box's corners instead.
        const narrowFov = wide >= 1 ? camera.fov : (2 * Math.atan(Math.tan((camera.fov * Math.PI) / 360) * wide) * 180) / Math.PI;
        const distance = how.tight && !box.isEmpty() ? boxFitDistance(box, dir, camera.fov, wide, 1.04) : coverDistance(radius, narrowFov, 1);
        camera.position.copy(centre).addScaledVector(dir, distance);
        camera.lookAt(centre);
        camera.aspect = wide;
        camera.updateProjectionMatrix();

        if (opts.alpha) {
          scene.background = null;
          renderer.setClearColor(0x000000, 0);
        }
        renderer.setPixelRatio(1);
        renderer.setSize(edge, high, false);
        draw();
        try {
          url = renderer.domElement.toDataURL('image/png');
        } catch {
          url = null;
        }
      });
    } finally {
      pictured = null;
      if (shot) {
        scene.remove(shot);
        disposeSubtree(shot);
        releasePictures(); // the ones only the thumbnail showed
      }
      root.visible = rootWasVisible;
      rig.visible = rigWasVisible;
      scene.background = prevBackground;
      renderer.setClearColor(prevClear, prevClearAlpha);
      renderer.setPixelRatio(prevRatio);
      renderer.setSize(prevSize.x, prevSize.y, false);
      camera.aspect = prevAspect;
      camera.updateProjectionMatrix();
      camera.position.copy(prevPos);
      controls.update(); // re-aims the camera at the untouched orbit target
      buildPlate.object.visible = plateWasVisible;
      draw();
    }
    return url;
  }

  async function renderToPng(): Promise<Blob | null> {
    const w = container.clientWidth;
    const h = container.clientHeight;
    const prevRatio = renderer.getPixelRatio();
    renderer.setPixelRatio(Math.min(prevRatio * 2, 4));
    // The canvas is copied as toBlob is called, so the snow is back before the next frame.
    const blob = await new Promise<Blob | null>((res) => withoutSnow(() => {
      draw();
      renderer.domElement.toBlob((b) => res(b), 'image/png');
    }));
    renderer.setPixelRatio(prevRatio);
    renderer.setSize(w, h, false);
    // Resizing the canvas cleared it.
    wantFrame();
    return blob;
  }

  function dispose() {
    disposed = true;
    cancelAnimationFrame(raf);
    raf = 0;
    themeObserver?.disconnect();
    unwatchMotion?.();
    unwatchMotion = null;
    snow?.dispose();
    snow = null;
    window.removeEventListener('resize', onResize);
    resizeObserver.disconnect();
    renderer.domElement.removeEventListener('pointermove', onPointerMove);
    renderer.domElement.removeEventListener('pointerleave', onPointerLeave);
    renderer.domElement.removeEventListener('pointerdown', onPointerDown);
    renderer.domElement.removeEventListener('pointerup', onPointerUp);
    clearParts();
    releasePictures();
    outlineMaterial?.dispose();
    setFoldRig(null);
    buildPlate.dispose();
    controls.dispose();
    pmrem?.dispose();
    roomTarget?.dispose();
    room?.dispose();
    for (const [light] of following) light.dispose(); // the key's shadow map
    partsSetHooks.clear();
    frameHooks.clear();
    renderer.dispose();
    // dispose() frees three's own objects and leaves the context alive; this hands it back.
    if (opts.forceContextLoss) renderer.forceContextLoss();
    if (!opts.canvas) renderer.domElement.remove();
  }

  return {
    setParts,
    setView,
    setPartColor(index, color) {
      const m = materials[index];
      if (m) m.color = toColor(color);
      wantFrame();
    },
    setPartGeometry(index, part) {
      const mesh = partMeshes[index];
      if (!mesh) return;
      wantFrame();
      mesh.geometry.dispose();
      // A part shaded by its relief (`cavity`) stays shaded: its material draws the new shape's.
      mesh.geometry = partGeometry({ ...part, cavity: (mesh.material as THREE.Material).vertexColors });
      if (outlineMaterial) applyHighlight();
    },
    setPartVisible(index, on) {
      const mesh = partMeshes[index];
      if (mesh) mesh.visible = on;
      wantFrame();
    },
    onPartPick(cb) {
      pickCb = cb;
    },
    highlightPart(index) {
      selected = index === null ? [] : [index];
      applyHighlight();
    },
    highlightParts(indices) {
      selected = [...indices];
      applyHighlight();
    },
    selection: () => selected.slice(),
    clearHighlight() {
      selected = [];
      hoveredIndex = null;
      applyHighlight();
    },
    pickPoint,
    pickPart: pickIndexAt,
    pickOnPlane,
    pickRay,
    setPartOffset(index, offset) {
      const m = partMeshes[index];
      if (m) m.position.set(offset[0], offset[1], offset[2]);
      wantFrame();
    },
    setPlateSpots(spots) {
      buildPlate.setSpots(spots);
      wantFrame();
    },
    setPlateVisible(on) {
      buildPlate.setVisible(on);
      wantFrame();
    },
    setSnow,
    requestFrame: wantFrame,
    setPartPose(index, position, rotationY) {
      const m = partMeshes[index];
      if (!m) return;
      m.position.set(position[0], position[1], position[2]);
      m.rotation.set(0, rotationY, 0);
      wantFrame();
    },
    layer,
    partMeshes: () => partMeshes.slice(),
    onPartsSet(cb) {
      partsSetHooks.add(cb);
      return () => void partsSetHooks.delete(cb);
    },
    onFrame(cb) {
      frameHooks.add(cb);
      return () => void frameHooks.delete(cb);
    },
    setPaused,
    setFoldRig,
    settleFoldRig,
    setPlate: (choice) => {
      buildPlate.setChoice(choice);
      wantFrame();
    },
    setTheme,
    setOrbitEnabled: (on) => {
      controls.enabled = on;
    },
    renderToPng,
    renderCoverPng,
    renderThumbnail,
    scene,
    camera,
    root,
    controls,
    renderer,
    hasStencil,
    dispose,
  };
}

/* ------------------------------------------------------------------ thumbnail painter */

/** How a thumbnail painter takes its pictures (`thumbnailPainter`). */
export interface ThumbnailPainterOptions {
  /** Pixels wide, and tall unless `how.height` says otherwise. Default 160. */
  edge?: number;
  /** Pictures kept; past that, the one asked for longest ago goes. Default 160. */
  keep?: number;
  /** Milliseconds after the last picture drawn that the viewer drawing them is disposed, and its
   *  WebGL context handed back. The next picture makes a new one. Default 4000. */
  idleMs?: number;
  /** The light, as the stage's (`ViewerOptions.look`). Default 'studio'. */
  look?: ViewerOptions['look'];
  /** What the parts reflect, as the stage's (`ViewerOptions.environment`), so a part's `finish`
   *  looks in its picture as it does on the stage. Default: none beyond the look's own. */
  environment?: ViewerOptions['environment'];
  /** How every picture is shot, unless `paint` says otherwise. Default: square, from the cover's
   *  three-quarter angle. */
  how?: ThumbnailOptions;
}

export interface ThumbnailPainter {
  /**
   * A picture of `parts` on a transparent background, as a PNG data URL, kept under `key`. A key
   * asked for again is handed back without building or drawing anything, so the key names
   * everything the picture shows. `parts` may be a function, called only when the picture has to
   * be drawn. Null when it cannot be drawn (no WebGL, a canvas that cannot be read); nothing is
   * kept then.
   */
  paint(key: string, parts: ViewerPart[] | (() => ViewerPart[]), how?: ThumbnailOptions): string | null;
  /** Drop pictures kept: every one, or those whose key starts with `prefix`. */
  forget(prefix?: string): void;
  /** Let go of everything now: the viewer, its WebGL context and every picture kept. A later
   *  `paint` starts again. */
  dispose(): void;
}

/**
 * Pictures of models for tiles and cards, drawn from the real geometry, so a picture can never
 * drift from what the model is. One viewer that is never on the page draws them, made when the
 * first picture is asked for and disposed `idleMs` after the last, so a painter left alone holds
 * no WebGL context. Its frame loop is stopped: it draws only when asked.
 */
export function thumbnailPainter(o: ThumbnailPainterOptions = {}): ThumbnailPainter {
  const edge = o.edge ?? 160;
  const keep = o.keep ?? 160;
  const idleMs = o.idleMs ?? 4000;
  /** Key -> picture, the one asked for longest ago first. */
  const kept = new Map<string, string>();
  let shooter: Viewer | null = null;
  /** Set when a viewer could not be made: no WebGL here, so none is tried again. */
  let noWebGL = false;
  let idle: ReturnType<typeof setTimeout> | undefined;

  function release() {
    clearTimeout(idle);
    idle = undefined;
    shooter?.dispose();
    shooter = null;
  }

  function viewer(): Viewer | null {
    if (shooter || noWebGL) return shooter;
    try {
      // A container of its own that is never on the page: the canvas draws without one.
      shooter = createViewer(document.createElement('div'), { alpha: true, observeTheme: false, forceContextLoss: true, look: o.look, environment: o.environment });
      shooter.setPaused(true);
    } catch {
      noWebGL = true;
    }
    return shooter;
  }

  return {
    paint(key, parts, how) {
      const hit = kept.get(key);
      if (hit !== undefined) {
        kept.delete(key);
        kept.set(key, hit);
        return hit;
      }
      const v = viewer();
      if (!v) return null;
      clearTimeout(idle);
      let url: string | null;
      try {
        url = v.renderThumbnail(edge, typeof parts === 'function' ? parts() : parts, { ...o.how, ...how });
      } finally {
        idle = setTimeout(release, idleMs);
      }
      if (url === null) return null;
      kept.set(key, url);
      while (kept.size > keep) kept.delete(kept.keys().next().value!);
      return url;
    },
    forget(prefix) {
      if (prefix === undefined) {
        kept.clear();
        return;
      }
      for (const key of [...kept.keys()]) if (key.startsWith(prefix)) kept.delete(key);
    },
    dispose() {
      release();
      kept.clear();
    },
  };
}

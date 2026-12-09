import type { DesignBox } from '@vostok/ui-kit';
import type { LidItem } from './lid-items';

/*
  A lid element as a box in Lid design, and a box back as the element's settings; and where the
  lid's face is on the screen. The canvas's model frame is the lid face seen from above, in mm, +y up, turns anticlockwise: the frame the
  element's own offsetX / offsetY / rotate are in (see `place` in lid-place.ts), so the centre is
  the offset and the turn is the rotate. Only the size needs a sum: text is sized by its letter
  height, everything else by a share of the face, and a corner drag scales either by the same
  factor. Every value lands on its slider's own steps and range, so the rail can show it as is.
*/

export interface SliderRange {
  min: number;
  max: number;
  step: number;
}

/** The rail's Text size, Size and Rotate sliders. */
export const TEXT_SIZE_RANGE: SliderRange = { min: 4, max: 36, step: 0.5 };
/** An icon, SVG or picture may be up to three times the face: the build cuts what hangs over. */
export const ITEM_SCALE_RANGE: SliderRange = { min: 0.2, max: 3, step: 0.02 };
export const ROTATE_RANGE: SliderRange = { min: -180, max: 180, step: 5 };
/** How far an element's centre may go from the middle of the lid either way, mm: the rail's
 *  position pad holds the same. */
export const OFFSET_MAX = 50;

export type Placement = Pick<LidItem, 'offsetX' | 'offsetY' | 'rotate' | 'textSize' | 'scale'>;
type Sized = Placement & Pick<LidItem, 'kind'>;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** A value on a slider's steps, counted from its lowest value, as the slider itself rests. */
export function onSteps(v: number, r: SliderRange): number {
  const snapped = Math.round((clamp(v, r.min, r.max) - r.min) / r.step) * r.step + r.min;
  return Number(clamp(snapped, r.min, r.max).toFixed(6));
}

/** The number a corner drag scales: the letter height of text, the share of anything else. */
export const sizeOf = (item: Sized): number => (item.kind === 'text' ? item.textSize : item.scale);

/** The element's box on the view, from the size it is built at with no turn (`w` x `h`, mm). */
export function boxOf(item: Sized, size: { w: number; h: number }): DesignBox {
  return { cx: item.offsetX, cy: item.offsetY, w: size.w, h: size.h, rotation: item.rotate };
}

/**
 * The settings a box proposed by the view stands for. `item` and `start` are the element and its
 * box as the drag found them; the face holds the centre (and the position pad's limit), and each
 * value lands on its slider.
 */
export function placementFrom(item: Sized, start: DesignBox, box: DesignBox, face: { width: number; height: number }): Placement {
  const limX = Math.min(OFFSET_MAX, face.width / 2);
  const limY = Math.min(OFFSET_MAX, face.height / 2);
  const tenth = (v: number) => Math.round(v * 10) / 10;
  // One factor: the view keeps the proportions, so the width says it (the height for a box with none).
  const k = start.w > 1e-9 ? box.w / start.w : start.h > 1e-9 ? box.h / start.h : 1;
  const text = item.kind === 'text';
  return {
    offsetX: clamp(tenth(box.cx), -limX, limX),
    offsetY: clamp(tenth(box.cy), -limY, limY),
    rotate: onSteps(box.rotation, ROTATE_RANGE),
    textSize: text ? onSteps(item.textSize * k, TEXT_SIZE_RANGE) : item.textSize,
    scale: text ? item.scale : onSteps(item.scale * k, ITEM_SCALE_RANGE),
  };
}

/** The box the view shows for `p`: the drag's start box scaled by how far the size moved. */
export function boxFrom(item: Sized, start: DesignBox, p: Placement): DesignBox {
  const was = sizeOf(item);
  const k = was > 0 ? sizeOf({ ...p, kind: item.kind }) / was : 1;
  return { cx: p.offsetX, cy: p.offsetY, w: start.w * k, h: start.h * k, rotation: p.rotate };
}

/** A proposed box held to what the rail can show: the view's `constrain`. */
export function constrainBox(item: Sized, start: DesignBox, box: DesignBox, face: { width: number; height: number }): DesignBox {
  return boxFrom(item, start, placementFrom(item, start, box, face));
}

/** The pill by the picked element: its size and its turn. */
export function pillOf(kind: LidItem['kind'], p: Placement): string {
  const size = kind === 'text' ? `${p.textSize} mm` : `${Math.round(p.scale * 100)}%`;
  return `${size} · ${p.rotate}°`;
}

/** A point of an element unturned round its own centre, where its box puts it: turned by the
 *  box's rotation, anticlockwise, and moved to its centre. */
export function toView(box: DesignBox, [x, y]: readonly [number, number]): [number, number] {
  const r = (box.rotation * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return [box.cx + x * c - y * s, box.cy + x * s + y * c];
}

/** Where the lid's face is on the screen, as the design canvas takes it: `s` px a millimetre, the
 *  face's middle at (`ox`, `oy`) px, +y up the screen. */
export interface FaceView {
  s: number;
  ox: number;
  oy: number;
}

/**
 * The face's place on the screen from three of its points as the camera shows them, px from the
 * canvas's top left: the point `at` (face mm), `mm` along +x from it, and `mm` along +y. The
 * camera sees the face in perspective, so the map is exact round `at` and a little off far from
 * it: `at` is where the handles are. Null when the face is not square to the screen with +x to
 * the right and +y up (more than 2° off, or squashed by more than 3 %): the canvas draws a box
 * turned only by its own rotation, so it would not sit on it.
 */
export function faceScreenView(
  at: readonly [number, number],
  here: readonly [number, number],
  alongX: readonly [number, number],
  alongY: readonly [number, number],
  mm: number,
): FaceView | null {
  const ax = [(alongX[0] - here[0]) / mm, (alongX[1] - here[1]) / mm];
  const ay = [(alongY[0] - here[0]) / mm, (alongY[1] - here[1]) / mm];
  const sx = Math.hypot(ax[0]!, ax[1]!);
  const sy = Math.hypot(ay[0]!, ay[1]!);
  if (!(sx > 1e-6 && sy > 1e-6)) return null;
  const off = (Math.PI / 180) * 2;
  // +x runs right (angle 0), +y runs up the screen (canvas y down: angle -90°).
  if (Math.abs(Math.atan2(ax[1]!, ax[0]!)) > off) return null;
  if (Math.abs(Math.atan2(ay[1]!, ay[0]!) + Math.PI / 2) > off) return null;
  if (Math.abs(sx - sy) / Math.max(sx, sy) > 0.03) return null;
  const s = (sx + sy) / 2;
  return { s, ox: here[0] - s * at[0], oy: here[1] + s * at[1] };
}

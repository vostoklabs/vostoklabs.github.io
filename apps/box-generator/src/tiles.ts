import type { ViewerPart } from '@vostok/viewer';
import { creasedSurface } from '@vostok/viewer/surface';
import { applyTransformToPoint, evaluateArticulation } from './geometry/kinematics';
import type { BoxBuildOutput, BoxPartMesh, BoxStyleId } from './geometry/types';

/** The angle (degrees) from which the viewer draws an edge hard on a box part. Under the viewer's
 *  35: the click bumps on the sleeve boxes rise at 33 degrees, and at 35 they would shade the
 *  whole flat wall they stand on. The round corners turn 11 degrees a facet, so they stay smooth. */
export const PART_CREASE = 25;

/** Articulation progress (0 = closed, 1 = open) chosen per style so each tile render
 *  unmistakably shows both the box's silhouette and how it opens. */
const TILE_POSE_T: Record<BoxStyleId, number> = {
  'pip-rugged': 0,
  'pip-rugged-volume': 0,
  'pip-clean': 0.36,
  'slide-body-squared': 0.55,
  'slide-body-round': 0.55,
  'slide-lid-rail': 0.55,
  'slide-lid-edc': 0.55,
  'simple-lid': 0.72,
  'drop-lid': 0.72,
  'open-top': 0,
};

/** Camera direction per style (model -> camera, Z up) tuned for clear 3/4 readability. */
const TILE_DIRECTION: Partial<Record<BoxStyleId, [number, number, number]>> = {
  'open-top': [0.85, -1.0, 1.05],
  'pip-clean': [0.95, -1.0, 0.78],
  'slide-body-squared': [0.95, -1.05, 0.72],
  'slide-body-round': [0.95, -1.05, 0.72],
};

const DEFAULT_DIRECTION: [number, number, number] = [0.92, -1.05, 0.75];

const hexToRgb = (hex: string): [number, number, number] => {
  const clean = hex.replace('#', '');
  const n = parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** Camera direction for a style's 3D tile render. */
export function styleTileDirection(id: BoxStyleId): [number, number, number] {
  return TILE_DIRECTION[id] ?? DEFAULT_DIRECTION;
}

/** Convert a closed-pose build into ViewerParts posed at an explicit articulation progress t (0 = closed, 1 = open). */
export function boxPartsAtT(output: BoxBuildOutput, t: number): ViewerPart[] {
  const transforms = t > 0 && output.articulation ? evaluateArticulation(output.articulation, t) : null;

  return output.parts.map((p: BoxPartMesh) => {
    const tf = transforms?.get(p.groupId);
    let positions = p.vertProperties;
    if (tf) {
      const moved = new Float32Array(positions.length);
      for (let i = 0; i < positions.length; i += 3) {
        const [x, y, z] = applyTransformToPoint([positions[i]!, positions[i + 1]!, positions[i + 2]!], tf);
        moved[i] = x;
        moved[i + 1] = y;
        moved[i + 2] = z;
      }
      positions = moved;
    }
    return {
      name: p.name,
      positions,
      indices: p.triVerts,
      color: hexToRgb(p.color),
      surface: creasedSurface(positions, p.triVerts, { creaseDeg: PART_CREASE }),
    };
  });
}

/** Convert a closed-pose build into ViewerParts posed at the style's signature thumbnail angle. */
export function styleTileParts(id: BoxStyleId, output: BoxBuildOutput): ViewerPart[] {
  return boxPartsAtT(output, TILE_POSE_T[id] ?? 0);
}

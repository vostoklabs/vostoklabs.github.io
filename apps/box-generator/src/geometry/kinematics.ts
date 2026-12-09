import type {
  ArticulationGroupId,
  ArticulationJoint,
  BoxArticulation,
  EasingName,
  Vec3,
} from './types';

export type Quat = [number, number, number, number];

export interface RigidTransform {
  position: [number, number, number];
  quaternion: Quat;
}

const DEG_TO_RAD = Math.PI / 180;

/** Evaluate a named easing curve on normalized progress u in [0, 1]. */
export function ease(name: EasingName, u: number): number {
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  switch (name) {
    case 'linear':
      return u;
    case 'easeIn':
      return u * u * u;
    case 'easeOut':
      return 1 - (1 - u) ** 3;
    case 'easeInOut':
      return u < 0.5 ? 4 * u * u * u : 1 - ((-2 * u + 2) ** 3) / 2;
    case 'snapOut':
      return 1 - (1 - u) ** 4;
  }
}

function quatFromAxisAngle(axis: Vec3, angleRad: number): Quat {
  if (Math.abs(angleRad) < 1e-12) return [0, 0, 0, 1];
  const len = Math.hypot(axis[0], axis[1], axis[2]);
  if (len < 1e-12) return [0, 0, 0, 1];
  const half = angleRad * 0.5;
  const s = Math.sin(half) / len;
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(half)];
}

function quatMultiply(a: Quat, b: Quat): Quat {
  const [ax, ay, az, aw] = a;
  const [bx, by, bz, bw] = b;
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}

function rotateVecByQuat(v: Vec3, q: Quat): [number, number, number] {
  const [vx, vy, vz] = v;
  const [qx, qy, qz, qw] = q;
  const tx = 2 * (qy * vz - qz * vy);
  const ty = 2 * (qz * vx - qx * vz);
  const tz = 2 * (qx * vy - qy * vx);
  return [
    vx + qw * tx + (qy * tz - qz * ty),
    vy + qw * ty + (qz * tx - qx * tz),
    vz + qw * tz + (qx * ty - qy * tx),
  ];
}

function evaluateJointLocal(joint: ArticulationJoint, t: number): RigidTransform {
  let angleDeg = 0;
  let tx = 0;
  let ty = 0;
  let tz = 0;

  for (const track of joint.tracks) {
    const span = track.end - track.start;
    const rawU = span <= 1e-12 ? (t >= track.end ? 1 : 0) : (t - track.start) / span;
    const e = ease(track.easing, rawU);
    if (e === 0) continue;
    if (track.angleDeg !== undefined) {
      angleDeg += track.angleDeg * e;
    }
    if (track.translate !== undefined) {
      tx += track.translate[0] * e;
      ty += track.translate[1] * e;
      tz += track.translate[2] * e;
    }
  }

  const quaternion = quatFromAxisAngle(joint.axis, angleDeg * DEG_TO_RAD);
  const [px, py, pz] = joint.pivot;
  const [rx, ry, rz] = rotateVecByQuat(joint.pivot, quaternion);
  return {
    position: [px - rx + tx, py - ry + ty, pz - rz + tz],
    quaternion,
  };
}

function composeRigid(parent: RigidTransform, local: RigidTransform): RigidTransform {
  const quaternion = quatMultiply(parent.quaternion, local.quaternion);
  const [rx, ry, rz] = rotateVecByQuat(local.position, parent.quaternion);
  return {
    position: [
      rx + parent.position[0],
      ry + parent.position[1],
      rz + parent.position[2],
    ],
    quaternion,
  };
}

/** How far a lid moves to show that it opens: a few degrees on a hinge, a few mm lifted or slid. */
const HINT_DEG = 6;
const HINT_MM = 3;

/**
 * The lid a little way along the first movement it makes on the way open, to show that the box
 * opens: `amount` 0 is closed, 1 the whole of the hint. What rides on the lid goes with it, held
 * as it is in the closed box; nothing else moves. A box with nothing that opens gives no moves.
 */
export function evaluateLidHint(articulation: BoxArticulation, amount: number): Map<ArticulationGroupId, RigidTransform> {
  const moves = new Map<ArticulationGroupId, RigidTransform>();
  const lid = articulation.joints.find((j) => j.groupId === 'lid');
  const first = lid ? [...lid.tracks].sort((a, b) => a.start - b.start)[0] : undefined;
  if (!lid || !first) return moves;
  const a = amount <= 0 ? 0 : amount >= 1 ? 1 : amount;
  let angleDeg = 0;
  let move: [number, number, number] = [0, 0, 0];
  if (first.angleDeg !== undefined) {
    angleDeg = Math.sign(first.angleDeg) * Math.min(Math.abs(first.angleDeg), HINT_DEG) * a;
  } else if (first.translate !== undefined) {
    const len = Math.hypot(first.translate[0], first.translate[1], first.translate[2]);
    const k = len > 1e-9 ? (Math.min(len, HINT_MM) * a) / len : 0;
    move = [first.translate[0] * k, first.translate[1] * k, first.translate[2] * k];
  }
  const quaternion = quatFromAxisAngle(lid.axis, angleDeg * DEG_TO_RAD);
  const [rx, ry, rz] = rotateVecByQuat(lid.pivot, quaternion);
  const tf: RigidTransform = {
    position: [lid.pivot[0] - rx + move[0], lid.pivot[1] - ry + move[1], lid.pivot[2] - rz + move[2]],
    quaternion,
  };
  moves.set('lid', tf);
  for (const j of articulation.joints) if (j.parent === 'lid') moves.set(j.groupId, tf);
  return moves;
}

/**
 * Evaluate world-space rigid transforms for all articulated groups at normalized time t in [0, 1].
 * Transforms map vertices from the closed pose (t = 0) to the posed state at time t.
 */
export function evaluateArticulation(
  articulation: BoxArticulation,
  t: number,
): Map<ArticulationGroupId, RigidTransform> {
  const clampedT = t <= 0 ? 0 : t >= 1 ? 1 : t;
  const jointsByGroup = new Map<ArticulationGroupId, ArticulationJoint>();
  const localByGroup = new Map<ArticulationGroupId, RigidTransform>();

  for (const joint of articulation.joints) {
    jointsByGroup.set(joint.groupId, joint);
    localByGroup.set(joint.groupId, evaluateJointLocal(joint, clampedT));
  }

  const worldByGroup = new Map<ArticulationGroupId, RigidTransform>();
  const visiting = new Set<ArticulationGroupId>();

  const resolveWorld = (groupId: ArticulationGroupId): RigidTransform => {
    const cached = worldByGroup.get(groupId);
    if (cached) return cached;

    const joint = jointsByGroup.get(groupId);
    const local = localByGroup.get(groupId)!;
    if (!joint || !joint.parent || !jointsByGroup.has(joint.parent) || visiting.has(groupId)) {
      worldByGroup.set(groupId, local);
      return local;
    }

    visiting.add(groupId);
    const parentWorld = resolveWorld(joint.parent);
    visiting.delete(groupId);

    const world = composeRigid(parentWorld, local);
    worldByGroup.set(groupId, world);
    return world;
  };

  for (const joint of articulation.joints) {
    resolveWorld(joint.groupId);
  }

  return worldByGroup;
}

/** The closed-pose point a rigid transform carries to `p`: `applyTransformToPoint` undone. */
export function undoTransformOnPoint(p: Vec3, tf: RigidTransform): [number, number, number] {
  const [qx, qy, qz, qw] = tf.quaternion;
  return rotateVecByQuat(
    [p[0] - tf.position[0], p[1] - tf.position[1], p[2] - tf.position[2]],
    [-qx, -qy, -qz, qw],
  );
}

/** Apply a rigid transform (rotation then translation) to a 3D point. */
export function applyTransformToPoint(p: Vec3, tf: RigidTransform): [number, number, number] {
  const [rx, ry, rz] = rotateVecByQuat(p, tf.quaternion);
  return [rx + tf.position[0], ry + tf.position[1], rz + tf.position[2]];
}

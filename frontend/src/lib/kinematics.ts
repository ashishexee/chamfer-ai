/**
 * Forward kinematics for assembly mechanisms (modeled on text-to-cad's MIT
 * xbfKinematics.js). Matrices are 4x4, column-major (glTF / three.js order).
 *
 *   link2(v) = link1 * item_1 * M(v) * item_2^-1
 *
 * Angles in degrees, distances in millimetres. No external imports so this
 * module can be unit-tested directly in Node.
 */
import type {
  Kinematics,
  KinematicsMotion,
  KinematicsMotionKey,
  KinematicsPair,
} from '../types';

export type Mat4 = number[];

export const IDENTITY: Mat4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

const DEG = Math.PI / 180;

export function multiply(a: Mat4, b: Mat4): Mat4 {
  const out = new Array<number>(16).fill(0);
  for (let col = 0; col < 4; col += 1) {
    for (let row = 0; row < 4; row += 1) {
      let sum = 0;
      for (let k = 0; k < 4; k += 1) sum += a[k * 4 + row] * b[col * 4 + k];
      out[col * 4 + row] = sum;
    }
  }
  return out;
}

export function invertRigid(m: Mat4): Mat4 {
  const out: Mat4 = [
    m[0], m[4], m[8], 0,
    m[1], m[5], m[9], 0,
    m[2], m[6], m[10], 0,
    0, 0, 0, 1,
  ];
  for (let row = 0; row < 3; row += 1) {
    out[12 + row] = -(
      out[row] * m[12] +
      out[4 + row] * m[13] +
      out[8 + row] * m[14]
    );
  }
  return out;
}

function rotation(axis: 0 | 1 | 2, degrees: number): Mat4 {
  const c = Math.cos(degrees * DEG);
  const s = Math.sin(degrees * DEG);
  const out = [...IDENTITY];
  const [i, j] = ([[1, 2], [2, 0], [0, 1]] as const)[axis];
  out[i * 4 + i] = c;
  out[j * 4 + i] = -s;
  out[i * 4 + j] = s;
  out[j * 4 + j] = c;
  return out;
}

export function pairMotion(type: KinematicsPair['type'], values: number[]): Mat4 {
  if (type === 'revolute') return rotation(2, values[0]);
  if (type === 'prismatic') {
    const out = [...IDENTITY];
    out[14] = values[0];
    return out;
  }
  if (type === 'cylindrical') {
    const out = rotation(2, values[0]);
    out[14] = values[1];
    return out;
  }
  if (type === 'spherical') {
    return multiply(
      multiply(rotation(0, values[0]), rotation(1, values[1])),
      rotation(2, values[2]),
    );
  }
  throw new Error(`unknown pair type ${type}`);
}

export function asValues(value: number | number[] | undefined | null): number[] {
  if (value == null) return [];
  return Array.isArray(value) ? value.map(Number) : [Number(value)];
}

export function pairDofs(pair: KinematicsPair): number {
  if (pair.type === 'cylindrical') return 2;
  if (pair.type === 'spherical') return 3;
  return 1;
}

export function pairUnits(pair: KinematicsPair): string[] {
  if (pair.units && pair.units.length) return pair.units;
  if (pair.type === 'revolute') return ['deg'];
  if (pair.type === 'prismatic') return ['mm'];
  if (pair.type === 'cylindrical') return ['deg', 'mm'];
  return ['deg', 'deg', 'deg'];
}

export interface PoseControl {
  id: string;
  pair: string;
  index: number;
  label: string;
  unit: string;
  min: number;
  max: number;
}

/** One slider control per value of every posable pair. */
export function poseControls(kin: Kinematics | null | undefined): PoseControl[] {
  if (!kin) return [];
  const controls: PoseControl[] = [];
  for (const pair of kin.pairs || []) {
    if (!pair.frames) continue;
    const units = pairUnits(pair);
    const dofs = pairDofs(pair);
    for (let index = 0; index < dofs; index += 1) {
      const unit = units[index] || 'deg';
      const span = unit === 'deg' ? 360 : 100;
      let [min, max] = pair.limits?.[index] || [null, null];
      if (min == null && max == null) {
        min = unit === 'deg' ? -180 : -50;
        max = unit === 'deg' ? 180 : 50;
      } else if (min == null) {
        min = (max as number) - span;
      } else if (max == null) {
        max = (min as number) + span;
      }
      const suffix = dofs > 1 ? ` ${unit === 'deg' ? 'angle' : 'position'}` : '';
      controls.push({
        id: `${pair.label}.${index}`,
        pair: pair.label,
        index,
        label: `${pair.label}${suffix}`,
        unit,
        min: Number(min),
        max: Number(max),
      });
    }
  }
  return controls;
}

/** As-built joint values for every pair (all joints present). */
export function initialValues(kin: Kinematics | null | undefined): Record<string, number[]> {
  if (!kin) return {};
  const out: Record<string, number[]> = {};
  for (const pair of kin.pairs || []) {
    out[pair.label] = asValues(kin.asBuilt?.[pair.label]);
  }
  return out;
}

function clampToLimits(pair: KinematicsPair, values: number[]): number[] {
  return values.map((v, i) => {
    const [lo, hi] = pair.limits?.[i] || [null, null];
    let out = Number(v);
    if (!Number.isFinite(out)) out = 0;
    if (lo != null) out = Math.max(Number(lo), out);
    if (hi != null) out = Math.min(Number(hi), out);
    return out;
  });
}

/**
 * Resolve a pose (null = as built, a state name, or `{joint: value}`) into
 * complete, limit-clamped joint values.
 */
export function poseValues(
  kin: Kinematics | null | undefined,
  pose: string | Record<string, number | number[]> | null = null,
): Record<string, number[]> {
  if (!kin) return {};
  const pairs = new Map((kin.pairs || []).map((p) => [p.label, p]));
  const values = initialValues(kin);
  let given: Record<string, number | number[]> = {};
  if (typeof pose === 'string') {
    given = kin.configurations?.[pose] || {};
  } else if (pose) {
    given = pose;
  }
  for (const [label, value] of Object.entries(given)) {
    const pair = pairs.get(label);
    if (!pair) continue;
    values[label] = clampToLimits(pair, asValues(value));
  }
  return values;
}

function matrixOf(m: number[]): Mat4 {
  // stored column-major already
  return [...m];
}

/** World placement of every link at `values` (BFS from ground). */
export function linkPlacements(
  kin: Kinematics,
  values: Record<string, number[]>,
): Mat4[] {
  const links = kin.links || [];
  const found: Array<Mat4 | null> = links.map(() => null);
  const ground = kin.ground ?? 0;
  if (links[ground]) found[ground] = matrixOf(links[ground].matrix);
  let pending = (kin.pairs || []).filter((p) => p.frames);
  let progress = true;
  while (pending.length && progress) {
    progress = false;
    const rest: KinematicsPair[] = [];
    for (const pair of pending) {
      const [li, lj] = pair.links;
      if (!found[li] && !found[lj]) {
        rest.push(pair);
        continue;
      }
      const vals = values[pair.label] ?? asValues(kin.asBuilt?.[pair.label]);
      const item1 = matrixOf(pair.frames![0]);
      const item2 = matrixOf(pair.frames![1]);
      const moved = vals.length ? pairMotion(pair.type, vals) : [...IDENTITY];
      if (found[li] && !found[lj]) {
        found[lj] = multiply(multiply(multiply(found[li]!, item1), moved), invertRigid(item2));
      } else if (found[lj] && !found[li]) {
        found[li] = multiply(multiply(multiply(found[lj]!, item2), invertRigid(moved)), invertRigid(item1));
      } else {
        // both already placed; nothing to do
        continue;
      }
      progress = true;
    }
    pending = rest;
  }
  return found.map((m, i) => m || matrixOf(links[i]?.matrix || IDENTITY));
}

/** Per-link delta placement at `values` relative to the as-built placement. */
export function posedDeltas(
  kin: Kinematics | null | undefined,
  values: Record<string, number[]>,
): Mat4[] {
  if (!kin) return [];
  const built = linkPlacements(kin, initialValues(kin));
  const now = linkPlacements(kin, values);
  return now.map((m, i) => multiply(m, invertRigid(built[i])));
}

function keyValues(kin: Kinematics, key: KinematicsMotionKey): Record<string, number[]> {
  const base = initialValues(kin);
  if (key.configuration && kin.configurations?.[key.configuration]) {
    return poseValues(kin, key.configuration);
  }
  if (key.values) {
    for (const [label, value] of Object.entries(key.values)) {
      if (label in base) base[label] = asValues(value);
    }
  }
  return base;
}

/** Joint values of a motion at time `t` (seconds), interpolated per its ease. */
export function motionValuesAt(
  kin: Kinematics | null | undefined,
  motion: KinematicsMotion | null | undefined,
  t: number,
): Record<string, number[]> {
  if (!kin || !motion || !motion.keys?.length) return initialValues(kin);
  const keys = motion.keys;
  const duration = Number(motion.duration) || Number(keys[keys.length - 1].t) || 1;
  const tt = Math.max(0, Math.min(duration, Number(t) || 0));
  let seg = 0;
  for (let i = 0; i < keys.length - 1; i += 1) {
    if (keys[i].t <= tt && tt <= keys[i + 1].t) {
      seg = i;
      break;
    }
    seg = i;
  }
  const a = keys[seg];
  const b = keys[Math.min(seg + 1, keys.length - 1)];
  const span = b.t - a.t;
  let u = span <= 1e-12 ? 0 : (tt - a.t) / span;
  if (motion.ease === 'cubic') u = u * u * (3 - 2 * u);
  const va = keyValues(kin, a);
  const vb = keyValues(kin, b);
  const out: Record<string, number[]> = {};
  for (const label of new Set([...Object.keys(va), ...Object.keys(vb)])) {
    const xa = va[label] || initialValues(kin)[label] || [0];
    const xb = vb[label] || xa;
    out[label] = xa.map((p, i) => p + ((xb[i] ?? p) - p) * u);
  }
  return out;
}

export function motionDuration(motion: KinematicsMotion | null | undefined): number {
  if (!motion) return 0;
  const last = motion.keys?.[motion.keys.length - 1]?.t ?? 0;
  return Math.max(0.001, Number(motion.duration) || Number(last) || 0.001);
}

/** sRGB hex for a part colour in the design manifest (already `#rrggbb`). */
export function normalizeHex(value: string | undefined | null, fallback = '#a8a8a8'): string {
  if (typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value)) return value.toLowerCase();
  return fallback;
}

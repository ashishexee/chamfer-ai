import { describe, expect, it } from 'vitest';
import {
  initialValues,
  linkPlacements,
  motionValuesAt,
  multiply,
  pairMotion,
  poseControls,
  poseValues,
  posedDeltas,
} from '../../../../../frontend/src/lib/kinematics';
import type { Kinematics } from '../../../../../frontend/src/types';

// Mirrors what backend/cad-server/executor/src/assembly.py produces for a flat
// 2-part assembly built in world coordinates (identity part transforms).
const HINGE: Kinematics = {
  schema: 1,
  name: 'hinge',
  ground: 0,
  links: [
    { name: 'base', instances: ['base'], matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] },
    { name: 'arm', instances: ['arm'], matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] },
  ],
  pairs: [
    {
      label: 'elbow',
      type: 'revolute',
      links: [0, 1],
      frames: [
        // axis frame at (40, 0, 10), Z = +Z, X = +X (column-major)
        [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 40, 0, 10, 1],
        // item_2 = F * M(30deg)
        [
          Math.cos(Math.PI / 6), Math.sin(Math.PI / 6), 0, 0,
          -Math.sin(Math.PI / 6), Math.cos(Math.PI / 6), 0, 0,
          0, 0, 1, 0,
          40, 0, 10, 1,
        ],
      ],
      limits: [[-10, 120]],
      units: ['deg'],
    },
  ],
  asBuilt: { elbow: [30] },
  configurations: { closed: { elbow: [0] }, open: { elbow: [90] } },
  motions: {
    open_close: {
      duration: 3,
      ease: 'cubic',
      keys: [
        { t: 0, configuration: 'closed' },
        { t: 1.5, configuration: 'open' },
        { t: 3, configuration: 'closed' },
      ],
    },
  },
  warnings: [],
};

function rotatePoint(delta: number[], p: [number, number, number]) {
  const v = multiply(delta, [p[0], p[1], p[2], 1]);
  return [v[0], v[1], v[2]];
}

describe('kinematics FK', () => {
  it('as-built pose reproduces identity link placement', () => {
    const vals = initialValues(HINGE);
    const placed = linkPlacements(HINGE, vals);
    expect(placed[1]).toEqual([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  });

  it('90° pose rotates the arm 60° further about the hinge point', () => {
    const deltas = posedDeltas(HINGE, { elbow: [90] });
    const [x, y, z] = rotatePoint(deltas[1], [80, 0, 10]);
    expect(x).toBeCloseTo(60, 6);
    expect(y).toBeCloseTo(20 * Math.sqrt(3), 6);
    expect(z).toBeCloseTo(10, 6);
  });

  it('prismatic pair slides along its axis', () => {
    const vals = initialValues(HINGE);
    const prism = pairMotion('prismatic', [5]);
    expect(prism[14]).toBeCloseTo(5, 9);
    expect(vals.elbow).toEqual([30]);
  });

  it('resolves named configurations and clamps to limits', () => {
    expect(poseValues(HINGE, 'open').elbow).toEqual([90]);
    expect(poseValues(HINGE, 'closed').elbow).toEqual([0]);
    expect(poseValues(HINGE, { elbow: 500 }).elbow).toEqual([120]);
  });

  it('interpolates motion keys with cubic ease', () => {
    const motion = HINGE.motions!.open_close;
    expect(motionValuesAt(HINGE, motion, 0).elbow[0]).toBeCloseTo(0, 6);
    expect(motionValuesAt(HINGE, motion, 0.75).elbow[0]).toBeCloseTo(45, 6);
    expect(motionValuesAt(HINGE, motion, 1.5).elbow[0]).toBeCloseTo(90, 6);
    expect(motionValuesAt(HINGE, motion, 3).elbow[0]).toBeCloseTo(0, 6);
  });

  it('exposes one slider per pair value within limits', () => {
    const controls = poseControls(HINGE);
    expect(controls).toHaveLength(1);
    expect(controls[0]).toMatchObject({ pair: 'elbow', index: 0, min: -10, max: 120, unit: 'deg' });
  });
});

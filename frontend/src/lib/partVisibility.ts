import type { PartInfo } from '@/types';

type Vec3 = [number, number, number];

export interface PartVisibility {
  /** Outer enclosure parts (housing, casing, lid, cover, …) that hide internals. */
  shellParts: Set<string>;
  /** Parts that sit mostly inside another part's bounding box. */
  innerParts: Set<string>;
  /** For each internal part, the outer parts that enclose it. */
  containersOf: Map<string, string[]>;
}

const SHELL_NAME = /(housing|shell|casing|enclosure|cover|lid|chassis|frame|case|pan|tray)/i;

function boxOf(part: PartInfo): { min: Vec3; max: Vec3; volume: number } | null {
  const bb = part.bbox;
  if (!bb) return null;
  if (bb.min && bb.max && bb.min.length === 3 && bb.max.length === 3) {
    const min: Vec3 = [bb.min[0], bb.min[1], bb.min[2]];
    const max: Vec3 = [bb.max[0], bb.max[1], bb.max[2]];
    const size: Vec3 = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
    if (size.some((v) => v <= 0)) return null;
    return { min, max, volume: size[0] * size[1] * size[2] };
  }
  if (bb.size && bb.size.length === 3) {
    const [sx, sy, sz] = bb.size;
    if (sx <= 0 || sy <= 0 || sz <= 0) return null;
    // Fall back to a box centred on the centre of mass when only size exists.
    const c = part.center_of_mass && part.center_of_mass.length === 3
      ? part.center_of_mass
      : [0, 0, 0];
    const min: Vec3 = [c[0] - sx / 2, c[1] - sy / 2, c[2] - sz / 2];
    const max: Vec3 = [c[0] + sx / 2, c[1] + sy / 2, c[2] + sz / 2];
    return { min, max, volume: sx * sy * sz };
  }
  return null;
}

function overlapVolume(a: { min: Vec3; max: Vec3 }, b: { min: Vec3; max: Vec3 }): number {
  let v = 1;
  for (let i = 0; i < 3; i++) {
    const lo = Math.max(a.min[i], b.min[i]);
    const hi = Math.min(a.max[i], b.max[i]);
    if (hi <= lo) return 0;
    v *= hi - lo;
  }
  return v;
}

function centerInside(
  inner: { min: Vec3; max: Vec3 },
  outer: { min: Vec3; max: Vec3 },
  eps = 1e-3,
): boolean {
  for (let i = 0; i < 3; i++) {
    const c = (inner.min[i] + inner.max[i]) / 2;
    const span = outer.max[i] - outer.min[i];
    const tol = Math.max(eps, span * 0.02);
    if (c < outer.min[i] - tol || c > outer.max[i] + tol) return false;
  }
  return true;
}

/**
 * Work out which parts are outer shells and which are enclosed by them, using
 * only the part bounding boxes the CAD runner already provides.
 *
 * A part is a shell if its name reads like an enclosure (housing, lid, cover,
 * casing, …) or if it encloses a meaningful share of another part's bounding
 * box. A part is inner when most of its bbox sits inside a larger part's bbox
 * (or its centre does, for shafts/bearings that protrude a little).
 */
export function analyzePartVisibility(parts: PartInfo[]): PartVisibility {
  const shellParts = new Set<string>();
  const innerParts = new Set<string>();
  const containersOf = new Map<string, string[]>();
  if (parts.length < 2) return { shellParts, innerParts, containersOf };

  const boxes = new Map<string, { min: Vec3; max: Vec3; volume: number }>();
  for (const p of parts) {
    const b = boxOf(p);
    if (b) boxes.set(p.name, b);
    if (SHELL_NAME.test(p.name)) shellParts.add(p.name);
  }

  for (const inner of parts) {
    const bi = boxes.get(inner.name);
    if (!bi) continue;
    const containers: string[] = [];
    for (const outer of parts) {
      if (outer.name === inner.name) continue;
      const bo = boxes.get(outer.name);
      if (!bo) continue;
      // The outer box must be meaningfully larger.
      if (bo.volume <= bi.volume * 1.25) continue;
      const ratio = overlapVolume(bi, bo) / bi.volume;
      const namedShell = SHELL_NAME.test(outer.name);
      const centreIn = centerInside(bi, bo);
      const encloses = ratio >= 0.6 || (centreIn && (namedShell || bo.volume > bi.volume * 4));
      if (encloses) {
        containers.push(outer.name);
        shellParts.add(outer.name);
      }
    }
    if (containers.length > 0) {
      innerParts.add(inner.name);
      containersOf.set(inner.name, containers);
    }
  }

  // A part named like a shell is an outer enclosure, not an internal part,
  // even if another named shell's bounding box wraps it.
  for (const name of shellParts) {
    if (SHELL_NAME.test(name)) innerParts.delete(name);
  }

  return { shellParts, innerParts, containersOf };
}

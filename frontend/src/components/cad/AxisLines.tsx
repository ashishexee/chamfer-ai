import { Line } from '@react-three/drei';

/**
 * Long XYZ axes that run off toward the horizon. They start just outside the
 * model's bounding box, so they never pass through the geometry (which drei's
 * Line2 material otherwise draws on top of the mesh). The Canvas camera far
 * plane is raised in PreviewPanel so these aren't clipped.
 */
const AXIS_LENGTH = 50000;
/** Small clearance so the axis start doesn't z-fight the model face. */
const CLEARANCE = 0.5;
const AXIS_COLORS = {
  x: '#E34D4D',
  y: '#7AB838',
  z: '#4D8FE3',
};

type Axis = 'x' | 'y' | 'z';

function axisSegments(halfExtent: number): Array<[number, number]> {
  if (halfExtent <= 0) return [[-AXIS_LENGTH, AXIS_LENGTH]];
  const inner = halfExtent + CLEARANCE;
  return [
    [-AXIS_LENGTH, -inner],
    [inner, AXIS_LENGTH],
  ];
}

function AxisLine({ axis, color, halfExtent }: { axis: Axis; color: string; halfExtent: number }) {
  return (
    <>
      {axisSegments(halfExtent).map(([from, to], i) => {
        const a: [number, number, number] =
          axis === 'x' ? [from, 0, 0] : axis === 'y' ? [0, from, 0] : [0, 0, from];
        const b: [number, number, number] =
          axis === 'x' ? [to, 0, 0] : axis === 'y' ? [0, to, 0] : [0, 0, to];
        return (
          <Line
            key={i}
            points={[a, b]}
            color={color}
            lineWidth={1.5}
            transparent
            opacity={0.6}
          />
        );
      })}
    </>
  );
}

export function AxisLines({ extents }: { extents?: [number, number, number] }) {
  const [hx, hy, hz] = extents ?? [0, 0, 0];
  return (
    <group>
      <AxisLine axis="x" color={AXIS_COLORS.x} halfExtent={hx} />
      <AxisLine axis="y" color={AXIS_COLORS.y} halfExtent={hy} />
      <AxisLine axis="z" color={AXIS_COLORS.z} halfExtent={hz} />
    </group>
  );
}
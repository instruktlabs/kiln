import { box, centred, paint, part, rod } from 'kiln';

// A painted sea chest with a brass pin running along the back.
export function chest({ width = 0.82, height = 0.39 } = {}) {
  const casework = part(),
    blue = paint('#28575b'),
    end = paint('#1c4348');
  const brass = paint('#d59744', { metal: 0.55, rough: 0.38 });
  const x = centred(width),
    side = 0.026,
    front = 0.22;
  casework.add(box({ x, y: [0, side], z: [-front, front] }, end));
  for (const sign of [-1, 1]) {
    const edge = (width - side) * 0.5 * sign;
    casework.add(box({ x: centred(side, edge), y: [side, height], z: [-front, front] }, end));
    casework.add(
      box(
        {
          x: centred(width - 2 * side),
          y: [side, height],
          z: centred(side, sign * (front - side * 0.5)),
        },
        blue,
      ),
    );
  }
  const pin = casework.add(
    rod([-width / 2, height, -front - 0.011], [width / 2, height, -front - 0.011], 0.011, brass),
  );
  const lid = casework.add(part());
  lid.add(box({ x, y: [height, height + 0.035], z: [-front, front + 0.014] }, blue));
  for (const sign of [-1, 1]) {
    const belt = centred(0.043, sign * width * 0.32);
    lid.add(box({ x: belt, y: [height + 0.035, height + 0.041], z: [-front, front + 0.014] }, brass));
    casework.add(box({ x: belt, y: [side, height], z: [front, front + 0.006] }, brass));
  }
  casework.add(
    box({ x: centred(0.084), y: [height - 0.105, height - 0.005], z: [front, front + 0.012] }, brass),
  );
  casework.hinge(lid, { on: pin, toward: '+y', opens: 98 });
  return casework;
}

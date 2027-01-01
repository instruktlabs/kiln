import { box, centred, paint, part, ring, rod } from 'kiln';
// Two floor-hinged organ pedals. The pads sit under the balls of the boots.
export function pedals() {
  const steel = paint('#45525a', { rough: 0.36, metal: 0.79 }),
    grip = paint('#15191b', { rough: 0.89 }),
    edge = paint('#b6bfc3', { metal: 0.8, rough: 0.38 });
  const rack = part();
  const bed = rack.add(
    box({ x: [-0.075, 0.315], y: [0, 0.007], z: [-0.163, 0.245] }, steel).round(0.002),
  );
  for (const { x, w, as } of [
    { x: 0, w: 0.083, as: 'gas' },
    { x: 0.231, w: 0.111, as: 'brake' },
  ]) {
    const pin = rack.add(rod([x - 0.069, 0.023, 0], [x + 0.069, 0.023, 0], 0.006, edge));
    for (const side of [-1, 1]) {
      const j = x + side * 0.059;
      rack.add(
        box({ x: centred(0.01, j), y: [bed.top, 0.034], z: centred(0.026) }, steel).round(0.002),
        { into: pin },
      );
      rack.add(
        rod([j + side * 0.005, 0.023, 0], [j + side * 0.009, 0.023, 0], 0.008, edge, { sides: 6 }),
        { into: pin },
      );
    }
    const plate = rack.add(part(), { as });
    const sleeve = plate.add(
      ring([x - 0.05, 0.023, 0], [x + 0.05, 0.023, 0], { inner: 0.00625, outer: 0.011 }, steel),
    );
    const web = plate.add(
      box({ x: centred(0.035, x), y: centred(0.012, 0.023), z: [0.008, 0.135] }, steel).round(0.002),
      { into: sleeve },
    );
    const pad = plate.add(
      box({ x: centred(w, x), y: [0.022, 0.033], z: [0.087, 0.214] }, edge).round(0.004),
      { into: web },
    );
    const lining = plate.add(
      box({ x: centred(w - 0.007, x), y: [pad.top, 0.039], z: [0.091, 0.21] }, grip).round(0.002),
    );
    for (let i = 0; i < 6; i++)
      plate.add(
        box(
          { x: centred(w - 0.016, x), y: [lining.top, 0.042], z: centred(0.009, 0.102 + 0.019 * i) },
          steel,
        ).round(0.001),
      );
    rack.hinge(plate, { on: pin, toward: '+y', opens: 40 });
  }
  return rack;
}

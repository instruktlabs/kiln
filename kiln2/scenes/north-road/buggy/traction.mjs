// Desired longitudinal force per contact. Suspension load and the combined
// lateral + longitudinal tyre budget are applied by the vehicle integrator.
export function traction(v, speed, pedal, brake, mud) {
  if (brake) return -v * 9 * brake;
  if (!pedal) return -v * 0.38;
  const torque = pedal * speed < 0 ? 3.5 : pedal < 0 ? 1 : 2.42;
  return pedal * torque - v * (mud ? 0.29 : 0.05) - 0.002 * v * Math.abs(v);
}

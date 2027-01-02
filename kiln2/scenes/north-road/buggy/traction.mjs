// Desired longitudinal force per contact. Suspension load and the combined
// lateral + longitudinal tyre budget are applied by the vehicle integrator.
export function traction(v, speed, pedal, brake, mud) {
  if (brake) return -v * 9 * brake;
  if (!pedal) return -v * 0.38;
  const torque = pedal * speed < 0 ? 3.5 : pedal < 0 ? 1 : mud ? 2.84 : 3.18;
  return pedal * torque - v * (mud ? 0.259 : 0.041) - 0.002 * v * Math.abs(v);
}

export function sideForce(slip, speed, front, drift) {
  const amount = front ? 0 : drift * Math.max(0, Math.min(1, (Math.abs(speed) - 3) / 5));
  return -slip * 4.2 * (1 - 0.74 * amount);
}
// GPU results arrive in batches. Keep the same loss per body at any frame rate.
export function impactLoss(count) {
  return 1 - 0.992 ** count;
}

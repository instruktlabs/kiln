// Serialized inside the isolated host. Native atan2 can differ by one last
// bit on the same diagonal, changing a whole line of paint at a colour stop.
export function polarAngle(y: number, x: number) {
  const a = Math.abs(y),
    b = Math.abs(x);
  if (Number.isNaN(a) || Number.isNaN(b)) return NaN;
  const negativeX = x < 0 || Object.is(x, -0);
  const negativeY = y < 0 || Object.is(y, -0);
  if (a === 0) return (negativeY ? -1 : 1) * (negativeX ? Math.PI : 0);
  // Use the closer axis, then subtract pi/4
  // near the diagonal. The series sees at most tan(pi/8) in magnitude.
  const ratio = a === b ? 1 : Math.min(a, b) / Math.max(a, b);
  const diagonal = ratio > Math.SQRT2 - 1;
  const t = diagonal ? (ratio - 1) / (ratio + 1) : ratio;
  const square = t * t;
  let sum = 0;
  for (let k = 43; k >= 3; k -= 2) sum = 1 / k - square * sum;
  let theta = (diagonal ? Math.PI / 4 : 0) + t * (1 - square * sum);
  if (a > b) theta = Math.PI / 2 - theta;
  if (negativeX) theta = Math.PI - theta;
  return negativeY ? -theta : theta;
}

export const LIMIT = 5000,
  TOWN = 36;
export const CAPACITY = Math.ceil((LIMIT + TOWN) / 64) * 64;
export function spawnRow(n) {
  const side = n % 2 === 0 ? 1 : -1;
  if (n < 1000)
    return [
      side * (15.5 + (Math.floor(n / 2) % 24) * 1.38),
      (side > 0 ? 18 : 21) - Math.floor(n / 48) * 1.78,
    ];
  // Spread extra walkers across the field, behind the original approach.
  const i = n - 1000;
  return [side * (0.8 + (Math.floor(i / 2) % 40) * 1.37), -20 - Math.floor(i / 80) * 1.34];
}

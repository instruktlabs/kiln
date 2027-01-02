/** Narrow a construction invariant at the point where its value is used. */
export function need<T>(value: T | null | undefined, description: string): T {
  if (value == null) throw Error('Missing ' + description + '.');
  return value;
}

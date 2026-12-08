const uint32Range = 2 ** 32;

export function secureGameIndex(upperExclusive: number) {
  if (!Number.isInteger(upperExclusive) || upperExclusive < 1 || upperExclusive > uint32Range) {
    throw new RangeError("Invalid game draw range");
  }
  const sample = new Uint32Array(1);
  const limit = uint32Range - uint32Range % upperExclusive;
  do crypto.getRandomValues(sample); while (sample[0] >= limit);
  return sample[0] % upperExclusive;
}

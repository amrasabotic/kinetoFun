// A numeric query parameter made safe to use in a query: anything that is not
// a whole number gives the fallback, and the result is kept within min and max.

export function intParam(
  raw: string | null | undefined,
  { fallback, min, max }: { fallback: number; min: number; max: number },
): number {
  const text = raw?.trim();
  const value = text ? Number(text) : Number.NaN;
  if (!Number.isInteger(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

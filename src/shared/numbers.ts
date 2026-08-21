export function roundTo(value: number, decimalPlaces: number): number {
  const factor = 10 ** decimalPlaces;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

export function median(values: readonly number[]): number | undefined {
  if (values.length === 0) {
    return undefined;
  }

  const ordered = [...values].sort((left, right) => left - right);
  const middle = Math.floor(ordered.length / 2);
  const middleValue = ordered[middle];
  if (middleValue === undefined) {
    return undefined;
  }

  if (ordered.length % 2 === 1) {
    return middleValue;
  }

  const lowerValue = ordered[middle - 1];
  return lowerValue === undefined ? middleValue : (lowerValue + middleValue) / 2;
}

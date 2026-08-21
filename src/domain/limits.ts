export const MIN_PRICE = 0.01;
export const MAX_MONETARY_VALUE = 1_000_000_000_000;
export const MAX_WHOLE_NUMBER = 1_000_000_000_000;

export function isValidPrice(value: number): boolean {
  return Number.isFinite(value) && value >= MIN_PRICE && value <= MAX_MONETARY_VALUE;
}

export function isValidMoney(value: number): boolean {
  return Number.isFinite(value) && value >= 0 && value <= MAX_MONETARY_VALUE;
}

export function isValidWholeNumber(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0 && value <= MAX_WHOLE_NUMBER;
}

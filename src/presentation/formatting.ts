const NUMBER_FORMATTER = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  useGrouping: true,
});

const QUANTITY_FORMATTER = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 0,
  useGrouping: true,
});

export function formatNumber(value: number | undefined): string {
  return value === undefined || !Number.isFinite(value)
    ? 'N/A'
    : NUMBER_FORMATTER.format(value);
}

export function formatPkr(value: number | undefined): string {
  const formatted = formatNumber(value);
  return formatted === 'N/A' ? formatted : `PKR ${formatted}`;
}

export function formatQuantity(value: number | undefined): string {
  return value === undefined || !Number.isSafeInteger(value) || value < 0
    ? 'N/A'
    : QUANTITY_FORMATTER.format(value);
}

export function formatSignedNumber(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value)) {
    return 'N/A';
  }

  const prefix = value > 0 ? '+' : '';
  return `${prefix}${NUMBER_FORMATTER.format(value)}`;
}

export function formatPercent(value: number | undefined): string {
  const formatted = formatSignedNumber(value);
  return formatted === 'N/A' ? formatted : `${formatted}%`;
}

export function formatProbability(probability: number | undefined): string {
  if (probability === undefined || !Number.isFinite(probability)) {
    return 'N/A';
  }

  const capped = Math.min(0.72, Math.max(0, probability));
  return `${NUMBER_FORMATTER.format(capped * 100)}%`;
}

export function oneLine(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

export function safeEstimateText(value: string): string {
  return oneLine(value)
    .replace(/\bguaranteed\b/gi, 'estimated')
    .replace(/\bdefinitely\b/gi, 'potentially')
    .replace(/\bcertain\b/gi, 'uncertain')
    .replace(/\bsure\s+win\b/gi, 'favorable estimate')
    .replace(/\bwill\b/gi, 'may');
}

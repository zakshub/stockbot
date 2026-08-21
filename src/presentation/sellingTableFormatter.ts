import { formatPkr, formatQuantity } from './formatting.js';
import type { SellingTableViewModel } from './models.js';

const SELLING_FOOTER =
  'Rule labels only; no trade is placed. Fees, taxes, dividends, and personal risk needs are omitted.';

export function formatSellingTable(model: SellingTableViewModel): string {
  const lines: string[] = ['SELLING TABLE', `As of: ${model.asOf}`];

  if (model.rows.length === 0) {
    lines.push('No holdings are available for the selling table.');
  } else {
    for (const row of model.rows) {
      const currentPrice = row.priceAvailable ? row.currentPrice : undefined;
      lines.push(
        `${row.symbol} | Held ${formatQuantity(row.heldQuantity)} | Avg ${formatPkr(row.averagePrice)} | Last ${formatPkr(currentPrice)}`,
        `  Target ${formatPkr(row.targetLower)}-${formatPkr(row.targetUpper)} | Risk review ${formatPkr(row.riskReviewLevel)}`,
        `  ${row.action} | Suggested qty ${formatQuantity(row.suggestedQuantity)}`,
      );
    }
  }

  lines.push(SELLING_FOOTER);
  return lines.join('\n');
}

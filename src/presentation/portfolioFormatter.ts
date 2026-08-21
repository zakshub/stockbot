import { formatPercent, formatPkr, formatQuantity } from './formatting.js';
import type { PortfolioSummaryViewModel } from './models.js';

export function formatPortfolioSummary(model: PortfolioSummaryViewModel): string {
  const lines: string[] = ['PORTFOLIO', `As of: ${model.asOf}`];

  if (model.positions.length === 0) {
    lines.push('No holdings recorded.');
  } else {
    for (const position of model.positions) {
      const currentPrice = position.priceAvailable ? position.currentPrice : undefined;
      const marketValue = position.priceAvailable ? position.marketValue : undefined;
      const profitLoss = position.priceAvailable ? position.profitLoss : undefined;
      const profitLossPercent = position.priceAvailable
        ? position.profitLossPercent
        : undefined;

      lines.push(
        `${position.symbol} | Qty ${formatQuantity(position.quantity)} | Avg ${formatPkr(position.averagePrice)} | Last ${formatPkr(currentPrice)}`,
        `  Cost ${formatPkr(position.cost)} | Value ${formatPkr(marketValue)} | P/L ${formatPkr(profitLoss)} (${formatPercent(profitLossPercent)})`,
      );
    }
  }

  const pricedMarketValue =
    model.pricedCount === 0 ? undefined : model.totalMarketValue;
  const pricedProfitLoss =
    model.pricedCount === 0 ? undefined : model.totalProfitLoss;

  lines.push(
    `Total cost: ${formatPkr(model.totalCost)}`,
    `Priced market value: ${formatPkr(pricedMarketValue)}`,
    `Priced P/L: ${formatPkr(pricedProfitLoss)}`,
    `Priced: ${formatQuantity(model.pricedCount)} | Unpriced: ${formatQuantity(model.unpricedCount)}`,
    `Cash: ${formatPkr(model.cashBalance)}`,
    `Buying power: ${formatPkr(model.buyingPower)}`,
    'N/A prices are excluded from market value and P/L totals.',
  );

  return lines.join('\n');
}

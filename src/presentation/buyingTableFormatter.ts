import {
  formatPkr,
  formatProbability,
  formatQuantity,
} from './formatting.js';
import type { BuyingTableViewModel } from './models.js';

const BUYING_FOOTER =
  'Rule labels and estimates only; market outcomes remain uncertain. No trade is placed.';

export function formatBuyingTable(model: BuyingTableViewModel): string {
  const lines: string[] = [
    'BUYING TABLE',
    `As of: ${model.asOf}`,
    `Buying power: ${formatPkr(model.risk.buyingPower)}`,
    `Tier: ${model.risk.tier}`,
    `Aggregate guidance: ${formatPkr(model.risk.guidanceMinimum)}-${formatPkr(model.risk.guidanceMaximum)}`,
    `Hard aggregate cap: ${formatPkr(model.risk.aggregateMaximum)}`,
  ];

  if (model.rows.length === 0) {
    lines.push(
      'No intraday snapshots are available.',
      'Record one with: price <symbol> <price> low <low> high <high> volume <volume>',
    );
  } else {
    for (const row of model.rows) {
      const zone =
        row.zoneLower === undefined || row.zoneUpper === undefined
          ? 'N/A'
          : `${formatPkr(row.zoneLower)}-${formatPkr(row.zoneUpper)}`;
      lines.push(
        `${row.symbol} | Last ${formatPkr(row.currentPrice)} | Zone ${zone} | ${row.action}`,
        `  Est. ${row.direction} ${formatProbability(row.probability)} | Qty ${formatQuantity(row.suggestedQuantity)} | Cost ${formatPkr(row.suggestedCost)}`,
      );
    }
  }

  lines.push(
    `Total suggested cost: ${formatPkr(model.totalSuggestedCost)} (aggregate across this table)`,
    BUYING_FOOTER,
  );
  return lines.join('\n');
}

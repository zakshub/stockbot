import { describe, expect, it } from 'vitest';

import {
  formatBuyingPowerRecorded,
  formatBuyingTable,
  formatCashRecorded,
  formatCloseSnapshotRecorded,
  formatCommandError,
  formatEndOfDayReview,
  formatHelp,
  formatHoldingRemoved,
  formatHoldingUpdated,
  formatPortfolioSummary,
  formatPredictionBatchResponse,
  formatPredictionResponse,
  formatPriceSnapshotRecorded,
  formatProbability,
  formatSellingTable,
  type PredictionResponseViewModel,
} from '../../src/presentation/index.js';

const completePrediction: PredictionResponseViewModel = {
  symbol: 'EFERT',
  direction: 'UP',
  score: 6.5,
  probability: 0.99,
  modelVersion: 'heuristic-v1',
  referencePrice: 195,
  asOf: '2026-08-21T10:00:00+05:00',
  reasoning: [
    {
      factor: 'MARKET_TREND',
      available: true,
      contribution: 2,
      explanation: 'The market trend definitely supports the estimate.',
    },
    {
      factor: 'INTRADAY_POSITION',
      available: true,
      contribution: 2,
      explanation: 'Price is near the intraday high.',
    },
    {
      factor: 'PRICE_VS_AVERAGE',
      available: true,
      contribution: 1.5,
      explanation: 'Price is above the user average.',
    },
    {
      factor: 'BID_ASK_PRESSURE',
      available: false,
      contribution: 0,
      explanation: 'Order-book input is unavailable.',
    },
    {
      factor: 'VOLUME',
      available: true,
      contribution: 1,
      explanation: 'Volume may confirm the position.',
    },
  ],
};

describe('presentation formatters', () => {
  it('formats a portfolio and keeps unavailable prices visibly out of priced totals', () => {
    const output = formatPortfolioSummary({
      asOf: '2026-08-21T10:00:00+05:00',
      positions: [
        {
          symbol: 'EFERT',
          quantity: 190,
          averagePrice: 189.51,
          cost: 36006.9,
          priceAvailable: true,
          currentPrice: 195,
          marketValue: 37050,
          profitLoss: 1043.1,
          profitLossPercent: 2.897,
        },
        {
          symbol: 'PAEL',
          quantity: 1,
          averagePrice: 45.38,
          cost: 45.38,
          priceAvailable: false,
        },
      ],
      totalCost: 36052.28,
      totalMarketValue: 37050,
      totalProfitLoss: 1043.1,
      pricedCount: 1,
      unpricedCount: 1,
      cashBalance: 5000,
      buyingPower: 8000,
    });

    expect(output).toContain('PORTFOLIO');
    expect(output).toContain('PAEL | Qty 1 | Avg PKR 45.38 | Last N/A');
    expect(output).toContain('Priced market value: PKR 37,050.00');
    expect(output).toContain('Priced: 1 | Unpriced: 1');
    expect(output).toContain('N/A prices are excluded');
  });

  it('formats a buying table with aggregate risk context and a capped probability', () => {
    const output = formatBuyingTable({
      asOf: '2026-08-21T10:00:00+05:00',
      risk: {
        buyingPower: 5000,
        tier: '5,000-9,999.99',
        guidanceMinimum: 2500,
        guidanceMaximum: 5000,
        aggregateMaximum: 5000,
      },
      rows: [
        {
          symbol: 'KEL',
          currentPrice: 8,
          zoneLower: 7.4,
          zoneUpper: 7.8,
          zoneKind: 'NORMAL',
          action: 'WATCH',
          direction: 'UP',
          probability: 5,
          score: 3,
          suggestedQuantity: 0,
          suggestedCost: 0,
        },
      ],
      totalSuggestedCost: 0,
    });

    expect(output).toContain('Hard aggregate cap: PKR 5,000.00');
    expect(output).toContain('Est. UP 72.00%');
    expect(output).toContain('(aggregate across this table)');
    expect(output).toContain('No trade is placed.');
  });

  it('gives the price command when no buying candidates exist', () => {
    const output = formatBuyingTable({
      asOf: '2026-08-21',
      risk: {
        buyingPower: 0,
        tier: 'BELOW_5000',
        guidanceMinimum: 1000,
        guidanceMaximum: 2000,
        aggregateMaximum: 0,
      },
      rows: [],
      totalSuggestedCost: 0,
    });

    expect(output).toContain('No intraday snapshots are available.');
    expect(output).toContain('price <symbol> <price> low <low> high <high> volume <volume>');
  });

  it('renders an unavailable buy zone without fabricating bounds', () => {
    const output = formatBuyingTable({
      asOf: '2026-08-21',
      risk: {
        buyingPower: 5000,
        tier: 'FROM_5000_TO_10000',
        guidanceMinimum: 2500,
        guidanceMaximum: 5000,
        aggregateMaximum: 5000,
      },
      rows: [
        {
          symbol: 'KEL',
          currentPrice: 8,
          zoneKind: 'UNAVAILABLE',
          action: 'WATCH',
          direction: 'SIDEWAYS',
          probability: 0.5,
          score: 0,
          suggestedQuantity: 0,
          suggestedCost: 0,
        },
      ],
      totalSuggestedCost: 0,
    });

    expect(output).toContain('KEL | Last PKR 8.00 | Zone N/A | WATCH');
    expect(output).not.toMatch(/Zone PKR 0\.00/);
  });

  it('formats selling rows without inventing a missing current price', () => {
    const output = formatSellingTable({
      asOf: '2026-08-21',
      rows: [
        {
          symbol: 'PAEL',
          heldQuantity: 1,
          averagePrice: 45.38,
          priceAvailable: false,
          targetLower: 47.649,
          targetUpper: 49.0104,
          riskReviewLevel: 43.111,
          action: 'WATCH',
          suggestedQuantity: 0,
        },
      ],
    });

    expect(output).toContain('Last N/A');
    expect(output).toContain('Suggested qty 0');
    expect(output).toContain('Fees, taxes, dividends');
    expect(output).toContain('no trade is placed');
  });

  it('renders every prediction factor, clamps probability, and removes certainty wording', () => {
    const output = formatPredictionResponse(completePrediction);

    expect(output).toContain('Estimated probability: 72.00%');
    expect(output).toContain('Market trend: +2.00');
    expect(output).toContain('Intraday stock position: +2.00');
    expect(output).toContain('Price vs user average: +1.50');
    expect(output).toContain('Bid/ask pressure: 0.00 (unavailable)');
    expect(output).toContain('Volume: +1.00');
    expect(output).toContain('Estimate only; market outcomes remain uncertain.');
    expect(output).not.toMatch(/\b(?:guaranteed|definitely|certain|sure win|will)\b/i);
  });

  it('fills absent prediction factor details with neutral unavailable reasoning', () => {
    const output = formatPredictionResponse({
      ...completePrediction,
      reasoning: [],
    });

    expect(output.match(/Input was unavailable; contribution is neutral\./g)).toHaveLength(5);
  });

  it('separates predict-all results and names held symbols with missing snapshots', () => {
    const output = formatPredictionBatchResponse({
      asOf: '2026-08-21',
      predictions: [completePrediction, { ...completePrediction, symbol: 'KEL' }],
      unavailableSymbols: ['PAEL', 'ENGROH'],
    });

    expect(output).toContain('PREDICTION: EFERT');
    expect(output).toContain('PREDICTION: KEL');
    expect(output).toContain('Unavailable (no intraday snapshot): ENGROH, PAEL');
    expect(output.match(/Estimate only; market outcomes remain uncertain\./g)).toHaveLength(1);
  });

  it('formats review totals, pending closes, and observation-scoped accuracy', () => {
    const output = formatEndOfDayReview({
      sessionDate: '2026-08-21',
      rows: [
        {
          symbol: 'EFERT',
          predictedDirection: 'UP',
          referencePrice: 195,
          actualDirection: 'UP',
          closePrice: 197,
          changePercent: 1.0256,
          isCorrect: true,
        },
        {
          symbol: 'PAEL',
          predictedDirection: 'SIDEWAYS',
          referencePrice: 45.5,
        },
      ],
    });

    expect(output).toContain('PAEL | Pred SIDEWAYS | Actual PENDING');
    expect(output).toContain('Close N/A | Move N/A | PENDING');
    expect(output).toContain('Reviewed: 1 | Correct: 1 | Incorrect: 0 | Pending: 1');
    expect(output).toContain('Accuracy: 100.00%');
    expect(output).toContain('not a forward-performance claim');
  });

  it('shows N/A review accuracy when no observation is reviewable', () => {
    const output = formatEndOfDayReview({ sessionDate: '2026-08-21', rows: [] });
    expect(output).toContain('Reviewed: 0');
    expect(output).toContain('Accuracy: N/A');
    expect(output).not.toContain('NaN');
  });

  it('formats state changes without claiming deposits or executed trades', () => {
    expect(formatCashRecorded(5000)).toBe(
      'Recorded cash balance: PKR 5,000.00. Buying power was not changed.',
    );
    expect(formatBuyingPowerRecorded(8000)).toContain('Recorded buying power');
    expect(formatHoldingUpdated('KEL', 329, 7.88)).toContain('Portfolio state updated');
    expect(formatHoldingRemoved('PAEL')).toContain('Holding removed');
    expect(formatPriceSnapshotRecorded('KEL', 8, 7, 9, 100)).toContain(
      'Intraday snapshot recorded',
    );
    expect(formatCloseSnapshotRecorded('KEL', 8.2, '2026-08-21')).toContain(
      'Close snapshot recorded',
    );

    const confirmations = [
      formatCashRecorded(5000),
      formatBuyingPowerRecorded(8000),
      formatHoldingUpdated('KEL', 329, 7.88),
      formatHoldingRemoved('PAEL'),
    ].join('\n');
    expect(confirmations).not.toMatch(/\b(?:deposited|funded|bought|sold)\b/i);
  });

  it('provides help/safe parser corrections and clamps probability independently', () => {
    expect(formatHelp()).toContain('This assistant does not place or execute trades.');
    expect(
      formatCommandError({
        reason: 'Quantity must be a whole number.\n',
        expected: 'update <symbol> qty <number> avg <number>',
      }),
    ).toBe(
      'Could not process command: Quantity must be a whole number.\nExpected: update <symbol> qty <number> avg <number>',
    );
    expect(formatProbability(0.72001)).toBe('72.00%');
    expect(formatProbability(Number.NaN)).toBe('N/A');
  });
});

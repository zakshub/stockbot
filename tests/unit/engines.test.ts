import { describe, expect, it } from 'vitest';
import type {
  Direction,
  Holding,
  MarketSnapshot,
  PredictionEvaluation,
  PredictionReason,
  PredictionResult,
  StockSnapshot,
} from '../../src/domain/types';
import { summarizePortfolio } from '../../src/domain/engines/portfolioEngine';
import { assessBuyingPower } from '../../src/domain/engines/riskEngine';
import {
  evaluatePrediction,
  PREDICTION_MODEL_VERSION,
} from '../../src/domain/engines/predictionEngine';
import { generateBuyTable } from '../../src/domain/engines/buyZoneEngine';
import { generateSellTable } from '../../src/domain/engines/sellZoneEngine';
import {
  evaluatePredictionReview,
  selectLatestPredictions,
} from '../../src/domain/engines/reviewEngine';

const NOW = '2026-08-21T10:00:00.000Z';
const SESSION_DATE = '2026-08-21';

function holding(symbol: string, quantity = 10, averagePrice = 100): Holding {
  return { symbol, quantity, averagePrice, createdAt: NOW, updatedAt: NOW };
}

function stock(overrides: Partial<StockSnapshot> = {}): StockSnapshot {
  return {
    id: 1,
    symbol: 'TEST',
    snapshotType: 'INTRADAY',
    sessionDate: SESSION_DATE,
    recordedAt: NOW,
    price: 100,
    low: 90,
    high: 110,
    volume: 1_000,
    ...overrides,
  };
}

function stockWithoutOptionalData(overrides: Partial<StockSnapshot> = {}): StockSnapshot {
  return {
    id: 1,
    symbol: 'TEST',
    snapshotType: 'INTRADAY',
    sessionDate: SESSION_DATE,
    recordedAt: NOW,
    price: 100,
    ...overrides,
  };
}

function market(changePercent: number): MarketSnapshot {
  return { id: 1, sessionDate: SESSION_DATE, recordedAt: NOW, changePercent };
}

const EMPTY_REASONS: readonly PredictionReason[] = [];

function prediction(direction: Direction, score: number): PredictionEvaluation {
  return {
    direction,
    score,
    probability: 0.6,
    modelVersion: PREDICTION_MODEL_VERSION,
    reasoning: EMPTY_REASONS,
  };
}

function storedPrediction(
  overrides: Partial<PredictionResult> & Pick<PredictionResult, 'id' | 'symbol'>,
): PredictionResult {
  return {
    id: overrides.id,
    symbol: overrides.symbol,
    sessionDate: SESSION_DATE,
    stockSnapshotId: 1,
    referencePrice: 100,
    createdAt: NOW,
    direction: 'UP',
    score: 2,
    probability: 0.56,
    modelVersion: PREDICTION_MODEL_VERSION,
    reasoning: EMPTY_REASONS,
    ...overrides,
  };
}

describe('riskEngine', () => {
  it.each([
    [0, 'BELOW_5000', 0],
    [999.99, 'BELOW_5000', 999.99],
    [4_999.99, 'BELOW_5000', 2_000],
    [5_000, 'FROM_5000_TO_9999', 5_000],
    [9_999.99, 'FROM_5000_TO_9999', 5_000],
    [10_000, 'FROM_10000_TO_19999', 8_000],
    [19_999.99, 'FROM_10000_TO_19999', 8_000],
    [20_000, 'FROM_20000_TO_40000', 15_000],
    [40_000, 'FROM_20000_TO_40000', 15_000],
    [40_000.01, 'ABOVE_40000', 22_000],
    [Number.MAX_VALUE, 'ABOVE_40000', 22_000],
  ] as const)(
    'maps buying power %s to %s with aggregate maximum %s',
    (buyingPower, tier, aggregateMaximum) => {
      expect(assessBuyingPower(buyingPower)).toMatchObject({ tier, aggregateMaximum });
    },
  );

  it('rejects negative and non-finite buying power', () => {
    expect(() => assessBuyingPower(-1)).toThrow(RangeError);
    expect(() => assessBuyingPower(Number.NaN)).toThrow(RangeError);
    expect(() => assessBuyingPower(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });
});

describe('portfolioEngine', () => {
  it('keeps missing values unavailable and excludes them from priced totals', () => {
    const result = summarizePortfolio({
      holdings: [holding('AAA', 2, 100), holding('BBB', 3, 50)],
      snapshots: [stock({ symbol: 'AAA', price: 120 })],
    });

    expect(result).toMatchObject({
      totalCost: 350,
      totalMarketValue: 240,
      totalProfitLoss: 40,
      pricedCount: 1,
      unpricedCount: 1,
    });
    expect(result.positions[0]).toMatchObject({
      symbol: 'AAA',
      cost: 200,
      currentPrice: 120,
      marketValue: 240,
      profitLoss: 40,
      profitLossPercent: 20,
      priceAvailable: true,
    });
    expect(result.positions[1]).toEqual({
      symbol: 'BBB',
      quantity: 3,
      averagePrice: 50,
      cost: 150,
      priceAvailable: false,
    });
  });

  it('uses only the latest intraday price and ignores non-positive holdings', () => {
    const result = summarizePortfolio({
      holdings: [holding('AAA'), holding('ZERO', 0)],
      snapshots: [
        stock({ id: 1, symbol: 'AAA', price: 90, recordedAt: '2026-08-21T09:00:00.000Z' }),
        stock({ id: 2, symbol: 'AAA', price: 110, recordedAt: '2026-08-21T11:00:00.000Z' }),
        stock({ id: 3, symbol: 'AAA', snapshotType: 'CLOSE', price: 150 }),
      ],
    });

    expect(result.positions).toHaveLength(1);
    expect(result.positions[0]?.currentPrice).toBe(110);
  });
});

describe('predictionEngine', () => {
  it('produces all five positive factors and caps confidence at 72%', () => {
    const result = evaluatePrediction({
      stockSnapshot: stock({
        price: 110,
        low: 90,
        high: 110,
        volume: 1_500,
        bidVolume: 200,
        askVolume: 100,
      }),
      marketSnapshot: market(1),
      holding: holding('TEST', 10, 100),
      historicalVolumes: [1_000, 1_000, 1_000],
    });

    expect(result).toMatchObject({
      direction: 'UP',
      score: 8,
      probability: 0.72,
      modelVersion: 'heuristic-v1',
    });
    expect(result.reasoning.map((item) => item.factor)).toEqual([
      'MARKET_TREND',
      'INTRADAY_POSITION',
      'PRICE_VS_AVERAGE',
      'BID_ASK_PRESSURE',
      'VOLUME',
    ]);
    expect(result.reasoning).toHaveLength(5);
    expect(result.reasoning.every((item) => item.explanation.length > 0)).toBe(true);
  });

  it('produces all five negative factors and a finite capped confidence', () => {
    const result = evaluatePrediction({
      stockSnapshot: stock({
        price: 90,
        low: 90,
        high: 110,
        volume: 1_500,
        bidVolume: 100,
        askVolume: 200,
      }),
      marketSnapshot: market(-1),
      holding: holding('TEST', 10, 100),
      historicalVolumes: [1_000, 1_000, 1_000],
    });

    expect(result).toMatchObject({ direction: 'DOWN', score: -8, probability: 0.72 });
    expect(Number.isFinite(result.probability)).toBe(true);
  });

  it.each([
    [2, 'UP'],
    [-2, 'DOWN'],
  ] as const)('maps the exact score threshold %s to %s', (changePercent, direction) => {
    const result = evaluatePrediction({
      stockSnapshot: stockWithoutOptionalData(),
      marketSnapshot: market(changePercent),
    });
    expect(result.score).toBe(changePercent > 0 ? 2 : -2);
    expect(result.direction).toBe(direction);
  });

  it.each([
    [103, 1.5],
    [97, -1.5],
  ] as const)('keeps a score of %s versus average inside SIDEWAYS', (price, expectedScore) => {
    const result = evaluatePrediction({
      stockSnapshot: stock({ price, low: 90, high: 110 }),
      marketSnapshot: market(0),
      holding: holding('TEST', 10, 100),
    });
    expect(result.score).toBe(expectedScore);
    expect(result.direction).toBe('SIDEWAYS');
    expect(result.probability).toBeGreaterThanOrEqual(0.5);
    expect(result.probability).toBeLessThanOrEqual(0.72);
  });

  it.each([
    [1, 2],
    [0.25, 1],
    [0.2499, 0],
    [-0.2499, 0],
    [-0.25, -1],
    [-1, -2],
  ])('scores the market boundary %s%% as %s', (changePercent, expectedContribution) => {
    const result = evaluatePrediction({
      stockSnapshot: stockWithoutOptionalData(),
      marketSnapshot: market(changePercent),
    });
    expect(result.reasoning[0]?.contribution).toBe(expectedContribution);
  });

  it.each([
    [43, -2],
    [43.001, 0],
    [76.999, 0],
    [77, 2],
  ])('scores intraday position at price %s as %s', (price, expectedContribution) => {
    const result = evaluatePrediction({
      stockSnapshot: stockWithoutOptionalData({ price, low: 10, high: 110 }),
    });
    expect(result.reasoning[1]?.contribution).toBe(expectedContribution);
  });

  it.each([
    [103, 1.5],
    [100.01, 0.5],
    [100, 0],
    [99.99, -0.5],
    [97, -1.5],
  ])('scores price %s versus a 100 average as %s', (price, expectedContribution) => {
    const result = evaluatePrediction({
      stockSnapshot: stockWithoutOptionalData({ price, low: 50, high: 150 }),
      holding: holding('TEST', 10, 100),
    });
    expect(result.reasoning[2]?.contribution).toBe(expectedContribution);
  });

  it.each([
    [115, 85, 1.5],
    [114, 86, 0],
    [85, 115, -1.5],
  ])('scores bid %s and ask %s pressure as %s', (bidVolume, askVolume, expectedContribution) => {
    const result = evaluatePrediction({
      stockSnapshot: stockWithoutOptionalData({
        low: 90,
        high: 110,
        bidVolume,
        askVolume,
      }),
    });
    expect(result.reasoning[3]?.contribution).toBe(expectedContribution);
  });

  it.each([
    [110, 150, 1],
    [90, 150, -1],
    [100, 150, 0],
    [110, 149.99, 0],
  ])(
    'scores current price %s and volume %s against a median of 100 as %s',
    (price, volume, expectedContribution) => {
      const result = evaluatePrediction({
        stockSnapshot: stockWithoutOptionalData({ price, low: 50, high: 150, volume }),
        historicalVolumes: [90, 100, 110],
      });
      expect(result.reasoning[4]?.contribution).toBe(expectedContribution);
    },
  );

  it('does not use an average belonging to a different symbol', () => {
    const result = evaluatePrediction({
      stockSnapshot: stockWithoutOptionalData({ symbol: 'AAA', price: 110 }),
      holding: holding('BBB', 10, 100),
    });
    expect(result.reasoning[2]).toMatchObject({ available: false, contribution: 0 });
  });

  it('maps a neutral score to the documented 62% sideways estimate', () => {
    const result = evaluatePrediction({ stockSnapshot: stockWithoutOptionalData() });
    expect(result).toMatchObject({ direction: 'SIDEWAYS', score: 0, probability: 0.62 });
  });

  it('reports every unavailable factor neutrally and handles a flat range', () => {
    const missing = evaluatePrediction({ stockSnapshot: stockWithoutOptionalData() });
    expect(missing.reasoning).toHaveLength(5);
    expect(missing.reasoning[0]).toMatchObject({ available: false, contribution: 0 });
    expect(missing.reasoning[1]).toMatchObject({ available: false, contribution: 0 });
    expect(missing.reasoning[2]).toMatchObject({ available: false, contribution: 0 });
    expect(missing.reasoning[3]).toMatchObject({ available: false, contribution: 0 });
    expect(missing.reasoning[4]).toMatchObject({ available: false, contribution: 0 });

    const flat = evaluatePrediction({
      stockSnapshot: stock({ price: 100, low: 100, high: 100, bidVolume: 0, askVolume: 0 }),
      historicalVolumes: [100, 100, 100],
    });
    expect(flat.reasoning[1]).toMatchObject({ available: true, contribution: 0 });
    expect(flat.reasoning[3]).toMatchObject({ available: false, contribution: 0 });
    expect(flat.score).toBe(0);
    expect(Number.isFinite(flat.probability)).toBe(true);
  });

  it('requires three positive history samples and uses their median for volume confirmation', () => {
    const insufficient = evaluatePrediction({
      stockSnapshot: stock({ price: 108, volume: 10_000 }),
      historicalVolumes: [1_000, 1_000],
    });
    expect(insufficient.reasoning[4]).toMatchObject({ available: false, contribution: 0 });

    const confirmed = evaluatePrediction({
      stockSnapshot: stock({ price: 108, volume: 1_500 }),
      historicalVolumes: [900, 1_000, 1_100],
    });
    expect(confirmed.reasoning[4]).toMatchObject({ available: true, contribution: 1 });
  });
});

describe('buyZoneEngine', () => {
  it('ranks BUY rows, allocates whole shares, and stays under one aggregate cap', () => {
    const table = generateBuyTable({
      buyingPower: 5_000,
      candidates: [
        {
          snapshot: stock({ symbol: 'BBB', price: 600, low: 500, high: 1_000 }),
          prediction: prediction('UP', 3),
        },
        {
          snapshot: stock({ symbol: 'AAA', price: 1_000, low: 900, high: 1_400 }),
          prediction: prediction('UP', 4),
        },
        {
          snapshot: stock({ symbol: 'CCC', price: 100, low: 90, high: 110 }),
          prediction: prediction('DOWN', -3),
        },
      ],
    });

    expect(table.rows.map((row) => row.symbol)).toEqual(['AAA', 'BBB', 'CCC']);
    expect(table.risk.aggregateMaximum).toBe(5_000);
    expect(table.totalSuggestedCost).toBeLessThanOrEqual(table.risk.aggregateMaximum);
    expect(
      table.rows.reduce((total, row) => total + row.suggestedCost, 0),
    ).toBe(table.totalSuggestedCost);
    expect(table.rows.every((row) => Number.isInteger(row.suggestedQuantity))).toBe(true);
    expect(table.rows[2]).toMatchObject({ action: 'WATCH', suggestedQuantity: 0, suggestedCost: 0 });
  });

  it('uses the flat-range zone and produces no allocation at zero buying power', () => {
    const table = generateBuyTable({
      buyingPower: 0,
      candidates: [
        {
          snapshot: stock({ symbol: 'FLAT', price: 100, low: 100, high: 100 }),
          prediction: prediction('SIDEWAYS', 0),
        },
      ],
    });
    expect(table.rows[0]).toMatchObject({
      zoneKind: 'FLAT_RANGE',
      zoneLower: 99,
      zoneUpper: 100,
      action: 'WATCH',
      suggestedQuantity: 0,
      suggestedCost: 0,
    });
    expect(table.totalSuggestedCost).toBe(0);
  });

  it.each([
    [110, 'BUY'],
    [140, 'BUY'],
    [140.001, 'WATCH'],
  ] as const)('labels price %s relative to the normal zone as %s', (price, action) => {
    const table = generateBuyTable({
      buyingPower: 5_000,
      candidates: [
        {
          snapshot: stock({ symbol: 'ZONE', price, low: 100, high: 200 }),
          prediction: prediction('SIDEWAYS', 0),
        },
      ],
    });
    expect(table.rows[0]?.action).toBe(action);
  });

  it('does not fabricate a zone when the intraday range is unavailable', () => {
    const table = generateBuyTable({
      buyingPower: 10_000,
      candidates: [
        {
          snapshot: stockWithoutOptionalData({ symbol: 'NO_RANGE' }),
          prediction: prediction('UP', 4),
        },
      ],
    });
    expect(table.rows[0]).toEqual({
      symbol: 'NO_RANGE',
      currentPrice: 100,
      zoneKind: 'UNAVAILABLE',
      action: 'WATCH',
      direction: 'UP',
      probability: 0.6,
      score: 4,
      suggestedQuantity: 0,
      suggestedCost: 0,
    });
  });

  it('does not exceed the lower of buying power and the tier maximum', () => {
    const candidates = [
      {
        snapshot: stock({ symbol: 'CHEAP', price: 0.01, low: 0.01, high: 0.02 }),
        prediction: prediction('UP', 2),
      },
    ];
    const lowPower = generateBuyTable({ buyingPower: 999.99, candidates });
    const highPower = generateBuyTable({ buyingPower: 100_000, candidates });
    expect(lowPower.totalSuggestedCost).toBeLessThanOrEqual(999.99);
    expect(highPower.totalSuggestedCost).toBeLessThanOrEqual(22_000);
  });

  it('turns an out-of-contract tiny price into WATCH without unsafe allocation', () => {
    const table = generateBuyTable({
      buyingPower: 100_000,
      candidates: [
        {
          snapshot: stock({
            symbol: 'TINY',
            price: Number.MIN_VALUE,
            low: Number.MIN_VALUE,
            high: Number.MIN_VALUE,
          }),
          prediction: prediction('UP', 8),
        },
      ],
    });

    expect(table.rows[0]).toMatchObject({
      action: 'WATCH',
      zoneKind: 'UNAVAILABLE',
      suggestedQuantity: 0,
      suggestedCost: 0,
    });
    expect(table.totalSuggestedCost).toBe(0);
  });

  it('respects every risk boundary with decimal share prices after allocation', () => {
    const buyingPowers = [
      0,
      999.99,
      4_999.99,
      5_000,
      9_999.99,
      10_000,
      19_999.99,
      20_000,
      40_000,
      40_000.01,
      1_000_000,
    ];
    const candidates = [7.88, 45.38, 189.51].map((price, index) => ({
      snapshot: stock({
        id: index + 1,
        symbol: `S${index}`,
        price,
        low: price * 0.9,
        high: price * 1.4,
      }),
      prediction: prediction('UP', 4 - index),
    }));

    for (const buyingPower of buyingPowers) {
      const table = generateBuyTable({ buyingPower, candidates });
      const rowTotal = table.rows.reduce((total, row) => total + row.suggestedCost, 0);
      expect(table.totalSuggestedCost).toBe(rowTotal);
      expect(table.totalSuggestedCost).toBeLessThanOrEqual(table.risk.aggregateMaximum);
      expect(table.totalSuggestedCost).toBeLessThanOrEqual(buyingPower);
    }
  });
});

describe('sellZoneEngine', () => {
  it('applies inclusive sell and risk boundaries and never exceeds the holding', () => {
    const table = generateSellTable({
      holdings: [holding('SELL'), holding('RISK'), holding('MID')],
      snapshots: [
        stock({ symbol: 'SELL', price: 105 }),
        stock({ symbol: 'RISK', price: 95 }),
        stock({ symbol: 'MID', price: 100 }),
      ],
    });
    expect(table.rows[0]).toMatchObject({
      action: 'SELL',
      targetLower: 105,
      targetUpper: 108,
      riskReviewLevel: 95,
      suggestedQuantity: 10,
    });
    expect(table.rows[1]).toMatchObject({ action: 'WATCH', suggestedQuantity: 0 });
    expect(table.rows[2]).toMatchObject({ action: 'HOLD', suggestedQuantity: 0 });
    expect(table.rows.every((row) => row.suggestedQuantity <= row.heldQuantity)).toBe(true);
  });

  it('emits an unavailable WATCH row when the latest price is missing', () => {
    const table = generateSellTable({ holdings: [holding('MISSING')], snapshots: [] });
    expect(table.rows[0]).toEqual({
      symbol: 'MISSING',
      heldQuantity: 10,
      averagePrice: 100,
      priceAvailable: false,
      targetLower: 105,
      targetUpper: 108,
      riskReviewLevel: 95,
      action: 'WATCH',
      suggestedQuantity: 0,
    });
  });
});

describe('reviewEngine', () => {
  it.each([
    [100.5, 'SIDEWAYS'],
    [99.5, 'SIDEWAYS'],
    [100.5001, 'UP'],
    [99.4999, 'DOWN'],
  ] as const)('maps a close of %s to %s around the 0.50%% tolerance', (close, direction) => {
    const result = evaluatePredictionReview(
      { direction: direction === 'SIDEWAYS' ? 'SIDEWAYS' : 'UP', referencePrice: 100 },
      close,
    );
    expect(result.actualDirection).toBe(direction);
  });

  it('uses the immutable prediction reference price and marks correctness', () => {
    const result = evaluatePredictionReview({ direction: 'UP', referencePrice: 50 }, 51);
    expect(result).toMatchObject({ actualDirection: 'UP', isCorrect: true });
    expect(result.changePercent).toBeCloseTo(2);
  });

  it('selects only the latest prediction for each symbol and session', () => {
    const selected = selectLatestPredictions(
      [
        storedPrediction({ id: 1, symbol: 'BBB', createdAt: '2026-08-21T09:00:00.000Z' }),
        storedPrediction({ id: 2, symbol: 'AAA', createdAt: '2026-08-21T09:00:00.000Z' }),
        storedPrediction({ id: 3, symbol: 'AAA', createdAt: '2026-08-21T10:00:00.000Z' }),
        storedPrediction({ id: 4, symbol: 'OLD', sessionDate: '2026-08-20' }),
      ],
      SESSION_DATE,
    );
    expect(selected.map(({ id, symbol }) => ({ id, symbol }))).toEqual([
      { id: 3, symbol: 'AAA' },
      { id: 1, symbol: 'BBB' },
    ]);
  });

  it('rejects invalid reference and close values instead of returning NaN', () => {
    expect(() => evaluatePredictionReview({ direction: 'UP', referencePrice: 0 }, 100)).toThrow(
      RangeError,
    );
    expect(() =>
      evaluatePredictionReview({ direction: 'UP', referencePrice: 100 }, Number.NaN),
    ).toThrow(RangeError);
  });
});

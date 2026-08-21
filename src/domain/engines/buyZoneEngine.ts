import type { Action, Direction, PredictionEvaluation, StockSnapshot } from '../types';
import { MAX_WHOLE_NUMBER, isValidPrice } from '../limits';
import { assessBuyingPower, type BuyingPowerAssessment } from './riskEngine';

export type BuyZoneKind = 'NORMAL' | 'FLAT_RANGE' | 'UNAVAILABLE';

export interface BuyCandidateInput {
  readonly snapshot: StockSnapshot;
  readonly prediction: PredictionEvaluation;
}

export interface BuyZoneRow {
  readonly symbol: string;
  readonly currentPrice: number;
  readonly zoneLower?: number;
  readonly zoneUpper?: number;
  readonly zoneKind: BuyZoneKind;
  readonly action: Extract<Action, 'BUY' | 'WATCH'>;
  readonly direction: Direction;
  readonly probability: number;
  readonly score: number;
  readonly suggestedQuantity: number;
  readonly suggestedCost: number;
}

export interface BuyTable {
  readonly rows: readonly BuyZoneRow[];
  readonly risk: BuyingPowerAssessment;
  readonly totalSuggestedCost: number;
}

export interface BuyZoneEngineInput {
  readonly candidates: readonly BuyCandidateInput[];
  readonly buyingPower: number;
}

interface MutableBuyRow {
  symbol: string;
  currentPrice: number;
  zoneLower?: number;
  zoneUpper?: number;
  zoneKind: BuyZoneKind;
  action: Extract<Action, 'BUY' | 'WATCH'>;
  direction: Direction;
  probability: number;
  score: number;
  suggestedQuantity: number;
  suggestedCost: number;
}

function createRow(candidate: BuyCandidateInput, hasBuyingPower: boolean): MutableBuyRow {
  const { snapshot, prediction } = candidate;
  if (!isValidPrice(snapshot.price)) {
    return {
      symbol: snapshot.symbol,
      currentPrice: snapshot.price,
      zoneKind: 'UNAVAILABLE',
      action: 'WATCH',
      direction: prediction.direction,
      probability: prediction.probability,
      score: prediction.score,
      suggestedQuantity: 0,
      suggestedCost: 0,
    };
  }
  const low = snapshot.low;
  const high = snapshot.high;
  const validRange =
    low !== undefined &&
    high !== undefined &&
    Number.isFinite(low) &&
    Number.isFinite(high) &&
    high >= low;

  if (!validRange) {
    return {
      symbol: snapshot.symbol,
      currentPrice: snapshot.price,
      zoneKind: 'UNAVAILABLE',
      action: 'WATCH',
      direction: prediction.direction,
      probability: prediction.probability,
      score: prediction.score,
      suggestedQuantity: 0,
      suggestedCost: 0,
    };
  }

  let zoneLower: number;
  let zoneUpper: number;
  let zoneKind: BuyZoneKind;
  if (high === low) {
    zoneLower = snapshot.price * 0.99;
    zoneUpper = snapshot.price;
    zoneKind = 'FLAT_RANGE';
  } else {
    const range = high - low;
    zoneLower = low + range * 0.2;
    zoneUpper = low + range * 0.4;
    zoneKind = 'NORMAL';
  }

  const action =
    hasBuyingPower && snapshot.price <= zoneUpper && prediction.direction !== 'DOWN'
      ? 'BUY'
      : 'WATCH';

  return {
    symbol: snapshot.symbol,
    currentPrice: snapshot.price,
    zoneLower,
    zoneUpper,
    zoneKind,
    action,
    direction: prediction.direction,
    probability: prediction.probability,
    score: prediction.score,
    suggestedQuantity: 0,
    suggestedCost: 0,
  };
}

function compareRows(left: MutableBuyRow, right: MutableBuyRow): number {
  if (left.action !== right.action) {
    return left.action === 'BUY' ? -1 : 1;
  }
  if (left.action === 'BUY' && left.score !== right.score) {
    return right.score - left.score;
  }
  return left.symbol.localeCompare(right.symbol);
}

function allocate(rows: MutableBuyRow[], aggregateMaximum: number): number {
  const buyRows = rows.filter((row) => row.action === 'BUY');
  if (buyRows.length === 0 || aggregateMaximum <= 0) {
    return 0;
  }

  const equalShare = aggregateMaximum / buyRows.length;
  let spent = 0;
  for (const row of buyRows) {
    if (!Number.isFinite(row.currentPrice) || row.currentPrice <= 0) {
      row.action = 'WATCH';
      continue;
    }
    let quantity = Math.floor(equalShare / row.currentPrice);
    if (!Number.isSafeInteger(quantity) || quantity < 0 || quantity > MAX_WHOLE_NUMBER) {
      row.action = 'WATCH';
      continue;
    }
    let cost = quantity * row.currentPrice;
    if (!Number.isFinite(cost)) {
      row.action = 'WATCH';
      continue;
    }
    // Floating-point multiplication can land a fraction above the equal share.
    // Affordability is hard, so bias downward in that rare case.
    while (quantity > 0 && cost > equalShare) {
      quantity -= 1;
      cost = quantity * row.currentPrice;
    }
    row.suggestedQuantity = quantity;
    row.suggestedCost = cost;
    spent += row.suggestedCost;
  }

  let remaining = aggregateMaximum - spent;
  for (const row of buyRows) {
    if (row.action !== 'BUY' || row.currentPrice > remaining) {
      continue;
    }
    let additionalQuantity = Math.floor(remaining / row.currentPrice);
    if (
      !Number.isSafeInteger(additionalQuantity) ||
      additionalQuantity < 0 ||
      additionalQuantity > MAX_WHOLE_NUMBER - row.suggestedQuantity
    ) {
      continue;
    }
    while (
      additionalQuantity > 0 &&
      spent + additionalQuantity * row.currentPrice > aggregateMaximum
    ) {
      additionalQuantity -= 1;
    }
    row.suggestedQuantity += additionalQuantity;
    row.suggestedCost = row.suggestedQuantity * row.currentPrice;
    spent += additionalQuantity * row.currentPrice;
    remaining = aggregateMaximum - spent;
  }

  spent = buyRows.reduce((total, row) => total + row.suggestedCost, 0);
  if (spent > aggregateMaximum) {
    for (const row of [...buyRows].reverse()) {
      while (row.suggestedQuantity > 0 && spent > aggregateMaximum) {
        row.suggestedQuantity -= 1;
        row.suggestedCost = row.suggestedQuantity * row.currentPrice;
        spent = buyRows.reduce((total, candidate) => total + candidate.suggestedCost, 0);
      }
    }
  }

  return spent;
}

export function generateBuyTable(input: BuyZoneEngineInput): BuyTable {
  const risk = assessBuyingPower(input.buyingPower);
  const rows = input.candidates
    .filter((candidate) => candidate.snapshot.snapshotType === 'INTRADAY')
    .map((candidate) => createRow(candidate, risk.aggregateMaximum > 0))
    .sort(compareRows);
  const totalSuggestedCost = allocate(rows, risk.aggregateMaximum);

  return { rows, risk, totalSuggestedCost };
}

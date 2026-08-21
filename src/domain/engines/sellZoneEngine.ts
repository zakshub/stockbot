import type { Action, Holding, StockSnapshot } from '../types';

export interface SellZoneRow {
  readonly symbol: string;
  readonly heldQuantity: number;
  readonly averagePrice: number;
  readonly priceAvailable: boolean;
  readonly currentPrice?: number;
  readonly targetLower: number;
  readonly targetUpper: number;
  readonly riskReviewLevel: number;
  readonly action: Extract<Action, 'SELL' | 'HOLD' | 'WATCH'>;
  readonly suggestedQuantity: number;
}

export interface SellTable {
  readonly rows: readonly SellZoneRow[];
}

export interface SellZoneEngineInput {
  readonly holdings: readonly Holding[];
  readonly snapshots: readonly StockSnapshot[];
}

function isLaterSnapshot(candidate: StockSnapshot, current: StockSnapshot): boolean {
  if (candidate.recordedAt !== current.recordedAt) {
    return candidate.recordedAt > current.recordedAt;
  }
  return candidate.id > current.id;
}

function latestIntradayBySymbol(
  snapshots: readonly StockSnapshot[],
): ReadonlyMap<string, StockSnapshot> {
  const latest = new Map<string, StockSnapshot>();
  for (const snapshot of snapshots) {
    if (snapshot.snapshotType !== 'INTRADAY') {
      continue;
    }
    const symbol = snapshot.symbol.toUpperCase();
    const existing = latest.get(symbol);
    if (existing === undefined || isLaterSnapshot(snapshot, existing)) {
      latest.set(symbol, snapshot);
    }
  }
  return latest;
}

export function generateSellTable(input: SellZoneEngineInput): SellTable {
  const snapshots = latestIntradayBySymbol(input.snapshots);
  const rows: SellZoneRow[] = [];

  for (const holding of input.holdings) {
    if (holding.quantity <= 0) {
      continue;
    }

    const targetLower = holding.averagePrice * 1.05;
    const targetUpper = holding.averagePrice * 1.08;
    const riskReviewLevel = holding.averagePrice * 0.95;
    const snapshot = snapshots.get(holding.symbol.toUpperCase());
    if (snapshot === undefined) {
      rows.push({
        symbol: holding.symbol,
        heldQuantity: holding.quantity,
        averagePrice: holding.averagePrice,
        priceAvailable: false,
        targetLower,
        targetUpper,
        riskReviewLevel,
        action: 'WATCH',
        suggestedQuantity: 0,
      });
      continue;
    }

    const action =
      snapshot.price >= targetLower
        ? 'SELL'
        : snapshot.price <= riskReviewLevel
          ? 'WATCH'
          : 'HOLD';
    rows.push({
      symbol: holding.symbol,
      heldQuantity: holding.quantity,
      averagePrice: holding.averagePrice,
      priceAvailable: true,
      currentPrice: snapshot.price,
      targetLower,
      targetUpper,
      riskReviewLevel,
      action,
      suggestedQuantity: action === 'SELL' ? holding.quantity : 0,
    });
  }

  return { rows };
}


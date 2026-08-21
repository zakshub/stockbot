import type { Holding, StockSnapshot } from '../types';

export interface PortfolioPosition {
  readonly symbol: string;
  readonly quantity: number;
  readonly averagePrice: number;
  readonly cost: number;
  readonly priceAvailable: boolean;
  readonly currentPrice?: number;
  readonly marketValue?: number;
  readonly profitLoss?: number;
  readonly profitLossPercent?: number;
}

export interface PortfolioSummary {
  readonly positions: readonly PortfolioPosition[];
  readonly totalCost: number;
  readonly totalMarketValue: number;
  readonly totalProfitLoss: number;
  readonly pricedCount: number;
  readonly unpricedCount: number;
}

export interface PortfolioEngineInput {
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
    const current = latest.get(symbol);
    if (current === undefined || isLaterSnapshot(snapshot, current)) {
      latest.set(symbol, snapshot);
    }
  }
  return latest;
}

export function summarizePortfolio(input: PortfolioEngineInput): PortfolioSummary {
  const snapshotsBySymbol = latestIntradayBySymbol(input.snapshots);
  const positions: PortfolioPosition[] = [];

  let totalCost = 0;
  let totalMarketValue = 0;
  let totalProfitLoss = 0;
  let pricedCount = 0;

  for (const holding of input.holdings) {
    if (holding.quantity <= 0) {
      continue;
    }

    const cost = holding.quantity * holding.averagePrice;
    totalCost += cost;
    const snapshot = snapshotsBySymbol.get(holding.symbol.toUpperCase());

    if (snapshot === undefined) {
      positions.push({
        symbol: holding.symbol,
        quantity: holding.quantity,
        averagePrice: holding.averagePrice,
        cost,
        priceAvailable: false,
      });
      continue;
    }

    const marketValue = holding.quantity * snapshot.price;
    const profitLoss = marketValue - cost;
    const profitLossPercent = cost === 0 ? 0 : (profitLoss / cost) * 100;

    totalMarketValue += marketValue;
    totalProfitLoss += profitLoss;
    pricedCount += 1;
    positions.push({
      symbol: holding.symbol,
      quantity: holding.quantity,
      averagePrice: holding.averagePrice,
      cost,
      priceAvailable: true,
      currentPrice: snapshot.price,
      marketValue,
      profitLoss,
      profitLossPercent,
    });
  }

  return {
    positions,
    totalCost,
    totalMarketValue,
    totalProfitLoss,
    pricedCount,
    unpricedCount: positions.length - pricedCount,
  };
}

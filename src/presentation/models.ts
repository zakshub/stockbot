export type PresentationDirection = 'UP' | 'DOWN' | 'SIDEWAYS';
export type PresentationAction = 'BUY' | 'SELL' | 'HOLD' | 'WATCH';

export interface PortfolioPositionViewModel {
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

export interface PortfolioSummaryViewModel {
  readonly asOf: string;
  readonly positions: readonly PortfolioPositionViewModel[];
  readonly totalCost: number;
  readonly totalMarketValue: number;
  readonly totalProfitLoss: number;
  readonly pricedCount: number;
  readonly unpricedCount: number;
  readonly cashBalance: number;
  readonly buyingPower: number;
}

export interface BuyingPowerViewModel {
  readonly buyingPower: number;
  readonly tier: string;
  readonly guidanceMinimum: number;
  readonly guidanceMaximum: number;
  readonly aggregateMaximum: number;
}

export interface BuyingTableRowViewModel {
  readonly symbol: string;
  readonly currentPrice: number;
  readonly zoneLower?: number;
  readonly zoneUpper?: number;
  readonly zoneKind: string;
  readonly action: PresentationAction;
  readonly direction: PresentationDirection;
  readonly probability: number;
  readonly score: number;
  readonly suggestedQuantity: number;
  readonly suggestedCost: number;
}

export interface BuyingTableViewModel {
  readonly asOf: string;
  readonly rows: readonly BuyingTableRowViewModel[];
  readonly risk: BuyingPowerViewModel;
  readonly totalSuggestedCost: number;
}

export interface SellingTableRowViewModel {
  readonly symbol: string;
  readonly heldQuantity: number;
  readonly averagePrice: number;
  readonly priceAvailable: boolean;
  readonly currentPrice?: number;
  readonly targetLower: number;
  readonly targetUpper: number;
  readonly riskReviewLevel: number;
  readonly action: PresentationAction;
  readonly suggestedQuantity: number;
}

export interface SellingTableViewModel {
  readonly asOf: string;
  readonly rows: readonly SellingTableRowViewModel[];
}

export type PredictionFactorName =
  | 'MARKET_TREND'
  | 'INTRADAY_POSITION'
  | 'PRICE_VS_AVERAGE'
  | 'BID_ASK_PRESSURE'
  | 'VOLUME';

export interface PredictionFactorViewModel {
  readonly factor: PredictionFactorName;
  readonly available: boolean;
  readonly contribution: number;
  readonly explanation: string;
}

export interface PredictionResponseViewModel {
  readonly symbol: string;
  readonly direction: PresentationDirection;
  readonly score: number;
  readonly probability: number;
  readonly modelVersion: string;
  readonly referencePrice: number;
  readonly reasoning: readonly PredictionFactorViewModel[];
  readonly asOf?: string;
}

export interface PredictionBatchViewModel {
  readonly asOf: string;
  readonly predictions: readonly PredictionResponseViewModel[];
  readonly unavailableSymbols: readonly string[];
}

export interface EndOfDayReviewRowViewModel {
  readonly symbol: string;
  readonly predictedDirection: PresentationDirection;
  readonly referencePrice: number;
  readonly actualDirection?: PresentationDirection;
  readonly closePrice?: number;
  readonly changePercent?: number;
  readonly isCorrect?: boolean;
}

export interface EndOfDayReviewViewModel {
  readonly sessionDate: string;
  readonly rows: readonly EndOfDayReviewRowViewModel[];
}

export interface CommandErrorViewModel {
  readonly reason: string;
  readonly expected: string;
}

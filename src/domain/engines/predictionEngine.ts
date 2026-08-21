import type {
  Direction,
  Holding,
  MarketSnapshot,
  PredictionEvaluation,
  PredictionReason,
  StockSnapshot,
} from '../types';
import { clamp, median } from '../../shared/numbers';

export const PREDICTION_MODEL_VERSION = 'heuristic-v1';

export interface PredictionEngineInput {
  readonly stockSnapshot: StockSnapshot;
  readonly marketSnapshot?: MarketSnapshot;
  readonly holding?: Holding;
  readonly historicalVolumes?: readonly number[];
}

interface IntradayAssessment {
  readonly reason: PredictionReason;
  readonly position?: number;
}

function reason(
  factor: PredictionReason['factor'],
  available: boolean,
  contribution: number,
  explanation: string,
): PredictionReason {
  return { factor, available, contribution, explanation };
}

function scoreMarketTrend(snapshot: MarketSnapshot | undefined): PredictionReason {
  if (snapshot === undefined) {
    return reason('MARKET_TREND', false, 0, 'Market trend is unavailable; contribution is neutral.');
  }

  if (snapshot.changePercent !== undefined && Number.isFinite(snapshot.changePercent)) {
    const change = snapshot.changePercent;
    let contribution = 0;
    if (change >= 1) {
      contribution = 2;
    } else if (change >= 0.25) {
      contribution = 1;
    } else if (change <= -1) {
      contribution = -2;
    } else if (change <= -0.25) {
      contribution = -1;
    }

    return reason(
      'MARKET_TREND',
      true,
      contribution,
      `Market change is ${change.toFixed(2)}%; scored ${contribution}.`,
    );
  }

  if (snapshot.trend !== undefined) {
    const contribution = snapshot.trend === 'UP' ? 1 : snapshot.trend === 'DOWN' ? -1 : 0;
    return reason(
      'MARKET_TREND',
      true,
      contribution,
      `Market trend is ${snapshot.trend}; scored ${contribution}.`,
    );
  }

  return reason(
    'MARKET_TREND',
    false,
    0,
    'Market change and explicit trend are unavailable; contribution is neutral.',
  );
}

function scoreIntradayPosition(snapshot: StockSnapshot): IntradayAssessment {
  const { low, high, price } = snapshot;
  if (
    low === undefined ||
    high === undefined ||
    !Number.isFinite(low) ||
    !Number.isFinite(high) ||
    high < low
  ) {
    return {
      reason: reason(
        'INTRADAY_POSITION',
        false,
        0,
        'A valid intraday low/high range is unavailable; contribution is neutral.',
      ),
    };
  }

  if (high === low) {
    return {
      reason: reason(
        'INTRADAY_POSITION',
        true,
        0,
        'The intraday range is flat; contribution is neutral.',
      ),
    };
  }

  const position = (price - low) / (high - low);
  const contribution = position >= 0.67 ? 2 : position <= 0.33 ? -2 : 0;
  return {
    position,
    reason: reason(
      'INTRADAY_POSITION',
      true,
      contribution,
      `Price is ${(position * 100).toFixed(1)}% through the intraday range; scored ${contribution}.`,
    ),
  };
}

function scorePriceVsAverage(snapshot: StockSnapshot, holding: Holding | undefined): PredictionReason {
  if (
    holding === undefined ||
    holding.symbol.toUpperCase() !== snapshot.symbol.toUpperCase() ||
    holding.quantity <= 0 ||
    !Number.isFinite(holding.averagePrice) ||
    holding.averagePrice <= 0
  ) {
    return reason(
      'PRICE_VS_AVERAGE',
      false,
      0,
      'No held-position average is available for this symbol; contribution is neutral.',
    );
  }

  const difference = (snapshot.price - holding.averagePrice) / holding.averagePrice;
  let contribution = 0;
  if (difference >= 0.03) {
    contribution = 1.5;
  } else if (difference > 0) {
    contribution = 0.5;
  } else if (difference <= -0.03) {
    contribution = -1.5;
  } else if (difference < 0) {
    contribution = -0.5;
  }

  return reason(
    'PRICE_VS_AVERAGE',
    true,
    contribution,
    `Price is ${(difference * 100).toFixed(2)}% versus the holding average; scored ${contribution}.`,
  );
}

function scoreBidAskPressure(snapshot: StockSnapshot): PredictionReason {
  const { bidVolume, askVolume } = snapshot;
  if (
    bidVolume === undefined ||
    askVolume === undefined ||
    !Number.isFinite(bidVolume) ||
    !Number.isFinite(askVolume) ||
    bidVolume < 0 ||
    askVolume < 0 ||
    bidVolume + askVolume <= 0
  ) {
    return reason(
      'BID_ASK_PRESSURE',
      false,
      0,
      'Bid/ask volume is unavailable or has a zero total; contribution is neutral.',
    );
  }

  const imbalance = (bidVolume - askVolume) / (bidVolume + askVolume);
  const contribution = imbalance >= 0.15 ? 1.5 : imbalance <= -0.15 ? -1.5 : 0;
  return reason(
    'BID_ASK_PRESSURE',
    true,
    contribution,
    `Bid/ask imbalance is ${(imbalance * 100).toFixed(1)}%; scored ${contribution}.`,
  );
}

function scoreVolume(
  snapshot: StockSnapshot,
  intradayPosition: number | undefined,
  historicalVolumes: readonly number[] | undefined,
): PredictionReason {
  if (snapshot.volume === undefined || !Number.isFinite(snapshot.volume) || snapshot.volume < 0) {
    return reason('VOLUME', false, 0, 'Current volume is unavailable; contribution is neutral.');
  }

  const positiveHistory = (historicalVolumes ?? [])
    .filter((volume) => Number.isFinite(volume) && volume > 0)
    .slice(0, 20);
  if (positiveHistory.length < 3) {
    return reason(
      'VOLUME',
      false,
      0,
      'Fewer than three positive prior volume observations are available; contribution is neutral.',
    );
  }

  const baseline = median(positiveHistory);
  if (baseline === undefined || snapshot.volume < baseline * 1.5) {
    return reason(
      'VOLUME',
      true,
      0,
      `Volume is not elevated versus the prior median of ${baseline?.toFixed(0) ?? 'N/A'}; contribution is neutral.`,
    );
  }

  if (intradayPosition === undefined) {
    return reason(
      'VOLUME',
      true,
      0,
      'Volume is elevated, but a valid intraday position is unavailable; contribution is neutral.',
    );
  }

  const contribution = intradayPosition >= 0.6 ? 1 : intradayPosition <= 0.4 ? -1 : 0;
  const explanation =
    contribution === 0
      ? 'Volume is elevated, but price is mid-range; contribution is neutral.'
      : `Volume is elevated and confirms the ${contribution > 0 ? 'upper' : 'lower'} intraday position; scored ${contribution}.`;
  return reason('VOLUME', true, contribution, explanation);
}

function directionFromScore(score: number): Direction {
  if (score >= 2) {
    return 'UP';
  }
  if (score <= -2) {
    return 'DOWN';
  }
  return 'SIDEWAYS';
}

function probabilityFromScore(score: number, direction: Direction): number {
  const raw =
    direction === 'SIDEWAYS'
      ? 0.5 + Math.min((2 - Math.abs(score)) / 2, 1) * 0.12
      : 0.5 + Math.min(Math.abs(score) / 8, 1) * 0.22;
  return clamp(raw, 0.5, 0.72);
}

export function evaluatePrediction(input: PredictionEngineInput): PredictionEvaluation {
  const marketReason = scoreMarketTrend(input.marketSnapshot);
  const intraday = scoreIntradayPosition(input.stockSnapshot);
  const averageReason = scorePriceVsAverage(input.stockSnapshot, input.holding);
  const pressureReason = scoreBidAskPressure(input.stockSnapshot);
  const volumeReason = scoreVolume(
    input.stockSnapshot,
    intraday.position,
    input.historicalVolumes,
  );
  const reasoning = [
    marketReason,
    intraday.reason,
    averageReason,
    pressureReason,
    volumeReason,
  ] as const;
  const score = reasoning.reduce((total, item) => total + item.contribution, 0);
  const direction = directionFromScore(score);

  return {
    direction,
    score,
    probability: probabilityFromScore(score, direction),
    modelVersion: PREDICTION_MODEL_VERSION,
    reasoning,
  };
}

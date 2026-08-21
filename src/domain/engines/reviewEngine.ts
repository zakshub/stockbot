import type { Direction, PredictionResult } from '../types';

export const SIDEWAYS_TOLERANCE_PERCENT = 0.5;

export interface ReviewEvaluation {
  readonly actualDirection: Direction;
  readonly isCorrect: boolean;
  readonly changePercent: number;
}

export type ReviewablePrediction = Pick<PredictionResult, 'direction' | 'referencePrice'>;

export function evaluatePredictionReview(
  prediction: ReviewablePrediction,
  actualClose: number,
): ReviewEvaluation {
  if (!Number.isFinite(prediction.referencePrice) || prediction.referencePrice <= 0) {
    throw new RangeError('Prediction reference price must be a finite, positive number.');
  }
  if (!Number.isFinite(actualClose) || actualClose <= 0) {
    throw new RangeError('Actual close must be a finite, positive number.');
  }

  const changePercent =
    ((actualClose - prediction.referencePrice) / prediction.referencePrice) * 100;
  const actualDirection: Direction =
    Math.abs(changePercent) <= SIDEWAYS_TOLERANCE_PERCENT
      ? 'SIDEWAYS'
      : changePercent > 0
        ? 'UP'
        : 'DOWN';

  return {
    actualDirection,
    isCorrect: prediction.direction === actualDirection,
    changePercent,
  };
}

function isLaterPrediction(candidate: PredictionResult, current: PredictionResult): boolean {
  if (candidate.createdAt !== current.createdAt) {
    return candidate.createdAt > current.createdAt;
  }
  return candidate.id > current.id;
}

export function selectLatestPredictions(
  predictions: readonly PredictionResult[],
  sessionDate: string,
): readonly PredictionResult[] {
  const latest = new Map<string, PredictionResult>();
  for (const prediction of predictions) {
    if (prediction.sessionDate !== sessionDate) {
      continue;
    }

    const symbol = prediction.symbol.toUpperCase();
    const existing = latest.get(symbol);
    if (existing === undefined || isLaterPrediction(prediction, existing)) {
      latest.set(symbol, prediction);
    }
  }

  return [...latest.values()].sort((left, right) => left.symbol.localeCompare(right.symbol));
}


import {
  formatPkr,
  formatProbability,
  formatSignedNumber,
  safeEstimateText,
} from './formatting.js';
import type {
  PredictionBatchViewModel,
  PredictionFactorName,
  PredictionResponseViewModel,
} from './models.js';

const PREDICTION_FOOTER = 'Estimate only; market outcomes remain uncertain.';

const FACTORS: readonly {
  readonly name: PredictionFactorName;
  readonly label: string;
}[] = [
  { name: 'MARKET_TREND', label: 'Market trend' },
  { name: 'INTRADAY_POSITION', label: 'Intraday stock position' },
  { name: 'PRICE_VS_AVERAGE', label: 'Price vs user average' },
  { name: 'BID_ASK_PRESSURE', label: 'Bid/ask pressure' },
  { name: 'VOLUME', label: 'Volume' },
];

function formatPredictionCore(model: PredictionResponseViewModel): string {
  const lines: string[] = [
    `PREDICTION: ${model.symbol}`,
    ...(model.asOf === undefined ? [] : [`As of: ${model.asOf}`]),
    `Direction: ${model.direction}`,
    `Total score: ${formatSignedNumber(model.score)}`,
    `Estimated probability: ${formatProbability(model.probability)}`,
    `Model version: ${safeEstimateText(model.modelVersion)}`,
    `Reference price: ${formatPkr(model.referencePrice)}`,
    'Factors:',
  ];

  for (const factor of FACTORS) {
    const reason = model.reasoning.find((candidate) => candidate.factor === factor.name);
    if (reason === undefined) {
      lines.push(`- ${factor.label}: 0.00 (unavailable) - Input was unavailable; contribution is neutral.`);
      continue;
    }

    const availability = reason.available ? '' : ' (unavailable)';
    lines.push(
      `- ${factor.label}: ${formatSignedNumber(reason.contribution)}${availability} - ${safeEstimateText(reason.explanation)}`,
    );
  }

  return lines.join('\n');
}

export function formatPredictionResponse(model: PredictionResponseViewModel): string {
  return `${formatPredictionCore(model)}\n${PREDICTION_FOOTER}`;
}

export function formatPredictionBatchResponse(model: PredictionBatchViewModel): string {
  const sections: string[] = [`PREDICTIONS\nAs of: ${model.asOf}`];

  for (const prediction of model.predictions) {
    sections.push(formatPredictionCore(prediction));
  }

  if (model.predictions.length === 0) {
    sections.push(
      'No intraday snapshots are available. Record a price snapshot before requesting predictions.',
    );
  }

  if (model.unavailableSymbols.length > 0) {
    sections.push(
      `Unavailable (no intraday snapshot): ${[...model.unavailableSymbols].sort().join(', ')}`,
    );
  }

  sections.push(PREDICTION_FOOTER);
  return sections.join('\n\n');
}

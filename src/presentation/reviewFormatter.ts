import {
  formatNumber,
  formatPercent,
  formatPkr,
  formatQuantity,
} from './formatting.js';
import type { EndOfDayReviewViewModel } from './models.js';

const REVIEW_FOOTER =
  'This statistic covers only the selected stored observations; it is not a forward-performance claim.';

export function formatEndOfDayReview(model: EndOfDayReviewViewModel): string {
  const lines: string[] = ['END-OF-DAY REVIEW', `Session date: ${model.sessionDate}`];
  let correct = 0;
  let incorrect = 0;
  let pending = 0;

  if (model.rows.length === 0) {
    lines.push('No predictions were stored for this session date.');
  }

  for (const row of model.rows) {
    const isPending =
      row.actualDirection === undefined ||
      row.closePrice === undefined ||
      row.isCorrect === undefined;
    if (isPending) {
      pending += 1;
    } else if (row.isCorrect) {
      correct += 1;
    } else {
      incorrect += 1;
    }

    const result = isPending ? 'PENDING' : row.isCorrect ? 'CORRECT' : 'INCORRECT';
    lines.push(
      `${row.symbol} | Pred ${row.predictedDirection} | Actual ${isPending ? 'PENDING' : row.actualDirection}`,
      `  Ref ${formatPkr(row.referencePrice)} | Close ${formatPkr(isPending ? undefined : row.closePrice)} | Move ${formatPercent(isPending ? undefined : row.changePercent)} | ${result}`,
    );
  }

  const reviewed = correct + incorrect;
  const accuracy = reviewed === 0 ? undefined : (correct / reviewed) * 100;
  const formattedAccuracy =
    accuracy === undefined ? 'N/A' : `${formatNumber(accuracy)}%`;
  lines.push(
    `Reviewed: ${formatQuantity(reviewed)} | Correct: ${formatQuantity(correct)} | Incorrect: ${formatQuantity(incorrect)} | Pending: ${formatQuantity(pending)}`,
    `Accuracy: ${formattedAccuracy}`,
    REVIEW_FOOTER,
  );

  return lines.join('\n');
}

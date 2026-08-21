import { formatPkr, formatQuantity, oneLine } from './formatting.js';
import type { CommandErrorViewModel } from './models.js';

export function formatHelp(): string {
  return [
    'PSX SIGNALBOT COMMANDS',
    'help',
    'portfolio',
    'cash <amount>',
    'buying power <amount>',
    'update <symbol> qty <number> avg <number>',
    'price <symbol> <price> low <low> high <high> volume <volume>',
    '  Optional: bid <bidVolume> ask <askVolume>',
    'predict <symbol>',
    'predict all',
    'buy table',
    'sell table',
    'close <symbol> <price>',
    'review today',
    'Estimates are uncertain. This assistant does not place or execute trades.',
  ].join('\n');
}

export function formatCashRecorded(amount: number): string {
  return `Recorded cash balance: ${formatPkr(amount)}. Buying power was not changed.`;
}

export function formatBuyingPowerRecorded(amount: number): string {
  return `Recorded buying power: ${formatPkr(amount)}. Cash was not changed; no purchase was initiated.`;
}

export function formatHoldingUpdated(
  symbol: string,
  quantity: number,
  averagePrice: number,
): string {
  return `Portfolio state updated: ${symbol} | Qty ${formatQuantity(quantity)} | Avg ${formatPkr(averagePrice)}.`;
}

export function formatHoldingRemoved(symbol: string): string {
  return `Holding removed: ${symbol}. Portfolio state updated; no sale was recorded.`;
}

export function formatPriceSnapshotRecorded(
  symbol: string,
  price: number,
  low: number,
  high: number,
  volume: number,
): string {
  return `Intraday snapshot recorded: ${symbol} | Price ${formatPkr(price)} | Low ${formatPkr(low)} | High ${formatPkr(high)} | Volume ${formatQuantity(volume)}.`;
}

export function formatCloseSnapshotRecorded(
  symbol: string,
  price: number,
  sessionDate: string,
): string {
  return `Close snapshot recorded: ${symbol} | ${formatPkr(price)} | Session ${sessionDate}. No sale was recorded.`;
}

export function formatCommandError(error: CommandErrorViewModel): string {
  const reason = oneLine(error.reason) || 'Command could not be parsed.';
  const expected = oneLine(error.expected) || 'help';
  return `Could not process command: ${reason}\nExpected: ${expected}`;
}

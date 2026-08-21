import type {
  Command,
  CommandParseError,
  ParseCommandResult,
  RecordPriceCommand,
} from './types.js';
import {
  MAX_MONETARY_VALUE,
  MAX_WHOLE_NUMBER,
  MIN_PRICE,
  isValidMoney,
  isValidPrice,
  isValidWholeNumber,
} from '../../domain/limits.js';

const SYMBOL_PATTERN = /^[A-Z0-9.-]{1,12}$/i;
const ORDINARY_DECIMAL_PATTERN = /^\d+(?:\.\d+)?$/;
const NON_NEGATIVE_INTEGER_PATTERN = /^\d+$/;

const SYNTAX = {
  help: 'help',
  portfolio: 'portfolio',
  cash: 'cash <amount>',
  buyingPower: 'buying power <amount>',
  update: 'update <symbol> qty <number> avg <number>',
  price:
    'price <symbol> <price> low <low> high <high> volume <volume> [bid <bidVolume> ask <askVolume>]',
  predict: 'predict <symbol> | predict all',
  buyTable: 'buy table',
  sellTable: 'sell table',
  close: 'close <symbol> <price>',
  reviewToday: 'review today',
} as const;

export const SUPPORTED_COMMAND_SYNTAX: readonly string[] = [
  SYNTAX.help,
  SYNTAX.portfolio,
  SYNTAX.cash,
  SYNTAX.buyingPower,
  SYNTAX.update,
  SYNTAX.price,
  SYNTAX.predict,
  SYNTAX.buyTable,
  SYNTAX.sellTable,
  SYNTAX.close,
  SYNTAX.reviewToday,
];

function success(command: Command): ParseCommandResult {
  return { ok: true, command };
}

function failure(reason: string, expected: string): ParseCommandResult {
  const error: CommandParseError = { reason, expected };
  return { ok: false, error };
}

function parseDecimal(token: string): number | undefined {
  if (!ORDINARY_DECIMAL_PATTERN.test(token)) {
    return undefined;
  }

  const value = Number(token);
  return Number.isFinite(value) ? value : undefined;
}

function parseSafeInteger(token: string): number | undefined {
  if (!NON_NEGATIVE_INTEGER_PATTERN.test(token)) {
    return undefined;
  }

  const value = Number(token);
  return isValidWholeNumber(value) ? value : undefined;
}

function normalizeSymbol(token: string): string | undefined {
  return SYMBOL_PATTERN.test(token) ? token.toUpperCase() : undefined;
}

function parseAmountCommand(
  input: string,
  pattern: RegExp,
  type: 'SET_CASH' | 'SET_BUYING_POWER',
  expected: string,
): ParseCommandResult {
  const match = pattern.exec(input);
  if (match === null) {
    return failure('Amount is missing or the command has extra input.', expected);
  }

  const amountToken = match[1];
  const amount = amountToken === undefined ? undefined : parseDecimal(amountToken);
  if (amount === undefined) {
    return failure(
      'Amount must be a non-negative finite value in ordinary decimal notation.',
      expected,
    );
  }

  if (!isValidMoney(amount)) {
    return failure(
      `Amount must be between 0 and ${MAX_MONETARY_VALUE}.`,
      expected,
    );
  }

  return success({ type, amount });
}

function parseUpdate(input: string): ParseCommandResult {
  const match =
    /^update\s+(\S+)\s+qty\s+(\S+)\s+avg\s+(\S+)$/i.exec(input);
  if (match === null) {
    return failure('Holding update is incomplete or has extra input.', SYNTAX.update);
  }

  const symbolToken = match[1];
  const quantityToken = match[2];
  const averageToken = match[3];
  if (
    symbolToken === undefined ||
    quantityToken === undefined ||
    averageToken === undefined
  ) {
    return failure('Holding update is incomplete.', SYNTAX.update);
  }

  const symbol = normalizeSymbol(symbolToken);
  if (symbol === undefined) {
    return failure(
      'Symbol must contain 1-12 letters, numbers, dots, or hyphens.',
      SYNTAX.update,
    );
  }

  const quantity = parseSafeInteger(quantityToken);
  if (quantity === undefined) {
    return failure(
      `Quantity must be a whole number between 0 and ${MAX_WHOLE_NUMBER}.`,
      SYNTAX.update,
    );
  }

  const averagePrice = parseDecimal(averageToken);
  if (averagePrice === undefined) {
    return failure(
      'Average must be a non-negative finite value in ordinary decimal notation.',
      SYNTAX.update,
    );
  }

  if (quantity === 0 && averagePrice !== 0) {
    return failure('A zero quantity is valid only with an average of zero.', SYNTAX.update);
  }

  if (quantity > 0 && !isValidPrice(averagePrice)) {
    return failure(
      `Average must be between ${MIN_PRICE} and ${MAX_MONETARY_VALUE} when quantity is positive.`,
      SYNTAX.update,
    );
  }

  return success({ type: 'UPDATE_HOLDING', symbol, quantity, averagePrice });
}

function parsePrice(input: string): ParseCommandResult {
  const match =
    /^price\s+(\S+)\s+(\S+)\s+low\s+(\S+)\s+high\s+(\S+)\s+volume\s+(\S+)(?:\s+bid\s+(\S+)\s+ask\s+(\S+))?$/i.exec(
      input,
    );
  if (match === null) {
    const hasOrderBookKeyword = /(?:^|\s)(?:bid|ask)(?:\s|$)/i.test(input);
    return failure(
      hasOrderBookKeyword
        ? 'Bid and ask volumes must be supplied together in that order, with no extra input.'
        : 'Price snapshot is incomplete or has extra input.',
      SYNTAX.price,
    );
  }

  const [symbolToken, priceToken, lowToken, highToken, volumeToken] = match.slice(1, 6);
  if (
    symbolToken === undefined ||
    priceToken === undefined ||
    lowToken === undefined ||
    highToken === undefined ||
    volumeToken === undefined
  ) {
    return failure('Price snapshot is incomplete.', SYNTAX.price);
  }

  const symbol = normalizeSymbol(symbolToken);
  if (symbol === undefined) {
    return failure(
      'Symbol must contain 1-12 letters, numbers, dots, or hyphens.',
      SYNTAX.price,
    );
  }

  const price = parseDecimal(priceToken);
  const low = parseDecimal(lowToken);
  const high = parseDecimal(highToken);
  if (price === undefined || low === undefined || high === undefined) {
    return failure(
      'Price, low, and high must be finite values in ordinary decimal notation.',
      SYNTAX.price,
    );
  }

  if (!isValidPrice(low) || !isValidPrice(price) || !isValidPrice(high)) {
    return failure(
      `Price, low, and high must be between ${MIN_PRICE} and ${MAX_MONETARY_VALUE}.`,
      SYNTAX.price,
    );
  }

  if (price < low || price > high) {
    return failure('Values must satisfy low <= price <= high.', SYNTAX.price);
  }

  const volume = parseSafeInteger(volumeToken);
  if (volume === undefined) {
    return failure(
      `Volume must be a whole number between 0 and ${MAX_WHOLE_NUMBER}.`,
      SYNTAX.price,
    );
  }

  const bidToken = match[6];
  const askToken = match[7];
  if (bidToken === undefined && askToken === undefined) {
    return success({ type: 'RECORD_PRICE', symbol, price, low, high, volume });
  }

  if (bidToken === undefined || askToken === undefined) {
    return failure('Bid and ask volumes must be supplied together.', SYNTAX.price);
  }

  const bidVolume = parseSafeInteger(bidToken);
  const askVolume = parseSafeInteger(askToken);
  if (bidVolume === undefined || askVolume === undefined) {
    return failure(
      `Bid and ask volumes must be whole numbers between 0 and ${MAX_WHOLE_NUMBER}.`,
      SYNTAX.price,
    );
  }

  const command: RecordPriceCommand = {
    type: 'RECORD_PRICE',
    symbol,
    price,
    low,
    high,
    volume,
    bidVolume,
    askVolume,
  };
  return success(command);
}

function parsePrediction(input: string): ParseCommandResult {
  const match = /^predict\s+(\S+)$/i.exec(input);
  if (match === null) {
    return failure('Prediction command needs one symbol and no extra input.', SYNTAX.predict);
  }

  const symbolToken = match[1];
  const symbol = symbolToken === undefined ? undefined : normalizeSymbol(symbolToken);
  if (symbol === undefined) {
    return failure(
      'Symbol must contain 1-12 letters, numbers, dots, or hyphens.',
      SYNTAX.predict,
    );
  }

  return success({ type: 'PREDICT_SYMBOL', symbol });
}

function parseClose(input: string): ParseCommandResult {
  const match = /^close\s+(\S+)\s+(\S+)$/i.exec(input);
  if (match === null) {
    return failure('Close command needs one symbol and one price.', SYNTAX.close);
  }

  const symbolToken = match[1];
  const priceToken = match[2];
  if (symbolToken === undefined || priceToken === undefined) {
    return failure('Close command is incomplete.', SYNTAX.close);
  }

  const symbol = normalizeSymbol(symbolToken);
  if (symbol === undefined) {
    return failure(
      'Symbol must contain 1-12 letters, numbers, dots, or hyphens.',
      SYNTAX.close,
    );
  }

  const price = parseDecimal(priceToken);
  if (price === undefined || !isValidPrice(price)) {
    return failure(
      `Close price must be between ${MIN_PRICE} and ${MAX_MONETARY_VALUE} in ordinary decimal notation.`,
      SYNTAX.close,
    );
  }

  return success({ type: 'RECORD_CLOSE', symbol, price });
}

/**
 * Parses a complete WhatsApp-style command without throwing for user input errors.
 */
export function parseCommand(input: string): ParseCommandResult {
  const normalizedInput = input.trim();
  if (normalizedInput.length === 0) {
    return failure('Command is empty.', 'help');
  }

  if (/^help$/i.test(normalizedInput)) {
    return success({ type: 'HELP' });
  }
  if (/^portfolio$/i.test(normalizedInput)) {
    return success({ type: 'PORTFOLIO' });
  }
  if (/^predict\s+all$/i.test(normalizedInput)) {
    return success({ type: 'PREDICT_ALL' });
  }
  if (/^buy\s+table$/i.test(normalizedInput)) {
    return success({ type: 'BUY_TABLE' });
  }
  if (/^sell\s+table$/i.test(normalizedInput)) {
    return success({ type: 'SELL_TABLE' });
  }
  if (/^review\s+today$/i.test(normalizedInput)) {
    return success({ type: 'REVIEW_TODAY' });
  }

  if (/^cash(?:\s|$)/i.test(normalizedInput)) {
    return parseAmountCommand(
      normalizedInput,
      /^cash\s+(\S+)$/i,
      'SET_CASH',
      SYNTAX.cash,
    );
  }
  if (/^buying(?:\s|$)/i.test(normalizedInput)) {
    return parseAmountCommand(
      normalizedInput,
      /^buying\s+power\s+(\S+)$/i,
      'SET_BUYING_POWER',
      SYNTAX.buyingPower,
    );
  }
  if (/^update(?:\s|$)/i.test(normalizedInput)) {
    return parseUpdate(normalizedInput);
  }
  if (/^price(?:\s|$)/i.test(normalizedInput)) {
    return parsePrice(normalizedInput);
  }
  if (/^predict(?:\s|$)/i.test(normalizedInput)) {
    return parsePrediction(normalizedInput);
  }
  if (/^close(?:\s|$)/i.test(normalizedInput)) {
    return parseClose(normalizedInput);
  }
  if (/^buy(?:\s|$)/i.test(normalizedInput)) {
    return failure('Buy table command is incomplete or has extra input.', SYNTAX.buyTable);
  }
  if (/^sell(?:\s|$)/i.test(normalizedInput)) {
    return failure('Sell table command is incomplete or has extra input.', SYNTAX.sellTable);
  }
  if (/^review(?:\s|$)/i.test(normalizedInput)) {
    return failure('Review command is incomplete or has extra input.', SYNTAX.reviewToday);
  }
  if (/^help(?:\s|$)/i.test(normalizedInput)) {
    return failure('Help command does not accept extra input.', SYNTAX.help);
  }
  if (/^portfolio(?:\s|$)/i.test(normalizedInput)) {
    return failure('Portfolio command does not accept extra input.', SYNTAX.portfolio);
  }

  return failure('Command is not recognized.', 'help');
}

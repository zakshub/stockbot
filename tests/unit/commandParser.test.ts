import { describe, expect, it } from 'vitest';

import { parseCommand } from '../../src/app/commands/index.js';

describe('parseCommand', () => {
  it.each([
    ['help', { type: 'HELP' }],
    ['portfolio', { type: 'PORTFOLIO' }],
    ['cash 1250.50', { type: 'SET_CASH', amount: 1250.5 }],
    ['buying power 9999.99', { type: 'SET_BUYING_POWER', amount: 9999.99 }],
    [
      'update EFERT qty 190 avg 189.51',
      { type: 'UPDATE_HOLDING', symbol: 'EFERT', quantity: 190, averagePrice: 189.51 },
    ],
    [
      'price KEL 8 low 7 high 9 volume 200',
      { type: 'RECORD_PRICE', symbol: 'KEL', price: 8, low: 7, high: 9, volume: 200 },
    ],
    ['predict OGDC', { type: 'PREDICT_SYMBOL', symbol: 'OGDC' }],
    ['predict all', { type: 'PREDICT_ALL' }],
    ['buy table', { type: 'BUY_TABLE' }],
    ['sell table', { type: 'SELL_TABLE' }],
    ['close MARI 700.25', { type: 'RECORD_CLOSE', symbol: 'MARI', price: 700.25 }],
    ['review today', { type: 'REVIEW_TODAY' }],
  ])('parses %s', (input, command) => {
    expect(parseCommand(input)).toEqual({ ok: true, command });
  });

  it('is case-insensitive, tolerates repeated whitespace, and normalizes symbols', () => {
    expect(parseCommand('  UpDaTe\tengroh   QTY  70  AVG\t270.95  ')).toEqual({
      ok: true,
      command: {
        type: 'UPDATE_HOLDING',
        symbol: 'ENGROH',
        quantity: 70,
        averagePrice: 270.95,
      },
    });
  });

  it('parses bid and ask volumes only when both are present', () => {
    expect(
      parseCommand('price luck 470 low 460 high 480 volume 900 bid 500 ask 400'),
    ).toEqual({
      ok: true,
      command: {
        type: 'RECORD_PRICE',
        symbol: 'LUCK',
        price: 470,
        low: 460,
        high: 480,
        volume: 900,
        bidVolume: 500,
        askVolume: 400,
      },
    });

    const result = parseCommand('price KEL 8 low 7 high 9 volume 20 bid 4');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.reason).toMatch(/bid and ask/i);
    }
  });

  it('accepts an equal positive low, price, and high', () => {
    expect(parseCommand('price KEL 8 low 8 high 8 volume 0')).toEqual({
      ok: true,
      command: {
        type: 'RECORD_PRICE',
        symbol: 'KEL',
        price: 8,
        low: 8,
        high: 8,
        volume: 0,
      },
    });
  });

  it('treats predict all as the multi-word command rather than a symbol prediction', () => {
    expect(parseCommand('PrEdIcT   ALL')).toEqual({
      ok: true,
      command: { type: 'PREDICT_ALL' },
    });
  });

  it('accepts only the unambiguous zero-quantity removal form', () => {
    expect(parseCommand('update PAEL qty 0 avg 0')).toEqual({
      ok: true,
      command: {
        type: 'UPDATE_HOLDING',
        symbol: 'PAEL',
        quantity: 0,
        averagePrice: 0,
      },
    });

    expect(parseCommand('update PAEL qty 0 avg 45.38').ok).toBe(false);
    expect(parseCommand('update PAEL qty 1 avg 0').ok).toBe(false);
  });

  it.each([
    '',
    'predict',
    'predict KEL now',
    'predict SYMBOL-TOO-LONG',
    'portfolio now',
    'cash -1',
    'cash 1e3',
    'cash NaN',
    'cash Infinity',
    'cash 1,000',
    'cash 1000000000000.01',
    'buying power 5 extra',
    'update KEL qty 1.5 avg 7.8',
    'update KEL qty 9007199254740992 avg 7.8',
    'update KEL qty 1000000000001 avg 7.8',
    'update KEL qty 1 avg 0.009',
    'price KEL 8 low 9 high 10 volume 20',
    'price KEL 11 low 9 high 10 volume 20',
    'price KEL 8 low 7 high 9 volume -1',
    'price KEL 8 low 7 high 9 volume 1.5',
    'price KEL 0.001 low 0.001 high 0.001 volume 1',
    'price KEL 8 low 7 high 9 volume 1000000000001',
    'price KEL 8 low 7 high 9 volume 20 ask 4',
    'price KEL 8 low 7 high 9 volume 20 bid 4 ask 5 trailing',
    'close KEL 0',
    'close KEL -1',
    'close KEL 1000000000000.01',
    'review today extra',
    'not a command',
  ])('rejects malformed or trailing input: %s', (input) => {
    const result = parseCommand(input);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.reason.length).toBeGreaterThan(0);
      expect(result.error.expected.length).toBeGreaterThan(0);
      expect(result.error.reason).not.toMatch(/stack|sql|\\|:\//i);
    }
  });
});

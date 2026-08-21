import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SignalBotCommandHandler } from '../../src/app/signalBotCommandHandler';
import { createDatabaseContext, type DatabaseContext } from '../../src/database';
import { FixedClock } from '../../src/shared/clock';

describe('SignalBotCommandHandler', () => {
  let database: DatabaseContext;
  let handler: SignalBotCommandHandler;

  beforeEach(() => {
    database = createDatabaseContext(':memory:', {
      seedTimestamp: '2026-08-21T06:00:00.000Z',
    });
    handler = new SignalBotCommandHandler({
      repositories: database,
      clock: new FixedClock(new Date('2026-08-21T07:00:00.000Z')),
      timeZone: 'Asia/Karachi',
    });
  });

  afterEach(() => database.close());

  async function send(text: string): Promise<string> {
    return handler.handle({ senderId: 'owner', text });
  }

  it('shows the exact seeded portfolio without inventing prices', async () => {
    const response = await send('portfolio');
    expect(response).toContain('EFERT | Qty 190');
    expect(response).toContain('ENGROH | Qty 70');
    expect(response).toContain('PAEL | Qty 1');
    expect(response).toContain('Priced: 0 | Unpriced: 7');
    expect(response).not.toContain('NaN');
  });

  it('records independent cash and buying power values', async () => {
    expect(await send('cash 30000')).toContain('Buying power was not changed');
    expect(await send('buying power 12000')).toContain('Cash was not changed');
    expect(database.cashState.get()).toMatchObject({ cashBalance: 30_000, buyingPower: 12_000 });
  });

  it('updates and removes a holding with atomic adjustment journal entries', async () => {
    expect(await send('update EFERT qty 200 avg 191.25')).toContain('Portfolio state updated');
    expect(database.holdings.find('EFERT')).toMatchObject({ quantity: 200, averagePrice: 191.25 });

    expect(await send('update PAEL qty 0 avg 0')).toContain('Holding removed');
    expect(database.holdings.find('PAEL')).toBeUndefined();
    expect(database.tradeJournal.list()).toHaveLength(2);
    expect(database.tradeJournal.list().every((entry) => entry.action === 'ADJUSTMENT')).toBe(true);
  });

  it('records a price, persists a five-reason estimate, and respects the probability cap', async () => {
    await send('price EFERT 193 low 185 high 195 volume 250000 bid 600 ask 400');
    const response = await send('predict EFERT');

    expect(response).toContain('PREDICTION: EFERT');
    expect(response).toContain('Market trend');
    expect(response).toContain('Intraday stock position');
    expect(response).toContain('Price vs user average');
    expect(response).toContain('Bid/ask pressure');
    expect(response).toContain('Volume');

    const stored = database.predictions.listForSession('2026-08-21');
    expect(stored).toHaveLength(1);
    expect(stored[0]?.reasoning).toHaveLength(5);
    expect(stored[0]?.probability).toBeLessThanOrEqual(0.72);
  });

  it('keeps the buy table aggregate allocation within the required risk tier cap', async () => {
    await send('buying power 12000');
    await send('price EFERT 187 low 185 high 195 volume 100');
    await send('price KEL 7.90 low 7.80 high 8.20 volume 100');
    const response = await send('buy table');

    expect(response).toContain('Hard aggregate cap: PKR 8,000.00');
    expect(response).toContain('(aggregate across this table)');
    const costs = response.match(/Cost PKR ([\d,]+\.\d{2})/g) ?? [];
    const total = costs.reduce((sum, item) => {
      const numeric = item.replace('Cost PKR ', '').replaceAll(',', '');
      return sum + Number(numeric);
    }, 0);
    expect(total).toBeLessThanOrEqual(8_000);
  });

  it('records close as observation and reviews latest prediction idempotently', async () => {
    const before = database.holdings.find('EFERT');
    await send('price EFERT 190 low 185 high 195 volume 100');
    await send('predict EFERT');
    await send('price EFERT 194 low 185 high 195 volume 200');
    await send('predict EFERT');
    expect(await send('close EFERT 195')).toContain('No sale was recorded');
    expect(database.holdings.find('EFERT')).toEqual(before);

    const first = await send('review today');
    const second = await send('review today');
    expect(first).toContain('Reviewed: 1');
    expect(second).toContain('Reviewed: 1');
    expect(database.predictionReviews.listForSession('2026-08-21')).toHaveLength(1);
  });

  it('recalculates the one linked review when a newer corrected close is recorded', async () => {
    await send('price EFERT 190 low 185 high 195 volume 100');
    await send('predict EFERT');
    await send('close EFERT 195');
    await send('review today');

    await send('close EFERT 180');
    const corrected = await send('review today');
    expect(corrected).toContain('Close PKR 180.00');
    const reviews = database.predictionReviews.listForSession('2026-08-21');
    expect(reviews).toHaveLength(1);
    expect(reviews[0]?.actualClose).toBe(180);
  });

  it('reports missing closes as pending and rejects malformed commands safely', async () => {
    await send('price KEL 8 low 7 high 9 volume 100');
    await send('predict KEL');
    expect(await send('review today')).toContain('Pending: 1');
    expect(await send('price KEL 8 low 9 high 10 volume 1')).toContain('Could not process command');
  });

  it('does not score a prediction against a close observation recorded earlier', async () => {
    database.stockSnapshots.add({
      symbol: 'KEL',
      snapshotType: 'CLOSE',
      sessionDate: '2026-08-21',
      recordedAt: '2026-08-21T06:59:00.000Z',
      price: 8.2,
    });
    await send('price KEL 8 low 7 high 9 volume 100');
    await send('predict KEL');

    expect(await send('review today')).toContain('Pending: 1');
    expect(database.predictionReviews.listForSession('2026-08-21')).toHaveLength(0);
  });

  it('does not reuse a prior-session intraday snapshot as a current signal', async () => {
    database.stockSnapshots.add({
      symbol: 'EFERT',
      snapshotType: 'INTRADAY',
      sessionDate: '2026-08-20',
      recordedAt: '2026-08-20T07:00:00.000Z',
      price: 190,
      low: 185,
      high: 195,
      volume: 100,
    });

    expect(await send('predict EFERT')).toContain(
      'No current-session intraday price snapshot exists',
    );
    expect(await send('buy table')).toContain('No intraday snapshots are available');
    const sellTable = await send('sell table');
    expect(sellTable).toContain('EFERT | Held 190');
    expect(sellTable).toContain('Last N/A');
  });
});

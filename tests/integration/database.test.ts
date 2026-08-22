import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createDatabaseContext,
  INITIAL_PORTFOLIO,
  seedDatabase,
  type DatabaseContext,
} from '../../src/database';
import type { NewPrediction, PredictionReason } from '../../src/domain/types';

const SEED_TIME = '2026-08-21T09:00:00.000Z';
const SESSION_DATE = '2026-08-21';

const REASONING: readonly PredictionReason[] = [
  {
    factor: 'MARKET_TREND',
    available: true,
    contribution: 1,
    explanation: 'Market trend is positive.',
  },
  {
    factor: 'INTRADAY_POSITION',
    available: true,
    contribution: 1,
    explanation: 'Price is in the upper part of the range.',
  },
  {
    factor: 'PRICE_VS_AVERAGE',
    available: true,
    contribution: 0.5,
    explanation: 'Price is above the holding average.',
  },
  {
    factor: 'BID_ASK_PRESSURE',
    available: false,
    contribution: 0,
    explanation: 'Order-book pressure is unavailable.',
  },
  {
    factor: 'VOLUME',
    available: false,
    contribution: 0,
    explanation: 'Volume history is unavailable.',
  },
];

function predictionInput(
  stockSnapshotId: number,
  createdAt: string,
  overrides: Partial<NewPrediction> = {},
): NewPrediction {
  return {
    symbol: 'efert',
    sessionDate: SESSION_DATE,
    stockSnapshotId,
    referencePrice: 191,
    direction: 'UP',
    score: 2.5,
    probability: 0.64,
    reasoning: REASONING,
    modelVersion: 'heuristic-v1',
    createdAt,
    ...overrides,
  };
}

describe('SQLite database infrastructure', () => {
  let context: DatabaseContext | undefined;

  afterEach(() => {
    context?.close();
    context = undefined;
  });

  function openMemory(): DatabaseContext {
    context = createDatabaseContext(':memory:', { seedTimestamp: SEED_TIME });
    return context;
  }

  it('creates all requested tables, indexes, migration metadata, and connection pragmas', () => {
    const database = openMemory().connection;
    const tables = database
      .prepare(`
        SELECT name
        FROM sqlite_master
        WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
        ORDER BY name
      `)
      .pluck()
      .all() as string[];

    expect(tables).toEqual([
      'assistant_messages',
      'assistant_state',
      'cash_state',
      'market_snapshots',
      'owner_preferences',
      'portfolio_holdings',
      'prediction_reviews',
      'predictions',
      'processed_messages',
      'schema_migrations',
      'stock_snapshots',
      'trade_journal',
    ]);
    expect(
      database.prepare('SELECT version, name FROM schema_migrations ORDER BY version').all(),
    ).toEqual([
      { version: 1, name: 'initial_schema' },
      { version: 2, name: 'prediction_reasoning_integrity' },
      { version: 3, name: 'baileys_openai_runtime' },
      { version: 4, name: 'owner_persona_mode' },
      { version: 5, name: 'confirmed_owner_preferences' },
    ]);
    expect(database.pragma('foreign_keys', { simple: true })).toBe(1);
    expect(database.pragma('busy_timeout', { simple: true })).toBe(5_000);

    const indexNames = database
      .prepare(`
        SELECT name
        FROM sqlite_master
        WHERE type = 'index' AND name NOT LIKE 'sqlite_%'
      `)
      .pluck()
      .all() as string[];
    expect(indexNames).toEqual(
      expect.arrayContaining([
        'idx_predictions_symbol_session',
        'idx_stock_snapshots_symbol',
        'idx_stock_snapshots_symbol_type_session',
      ]),
    );
  });

  it('persists an auditable confirmed-preference lifecycle with deduplication', () => {
    const databaseContext = openMemory();
    const ownerJid = '923007654321@s.whatsapp.net';
    const first = databaseContext.ownerPreferences.save({
      ownerJid,
      normalizedText: 'concise replies pasand hain',
      preferenceText: 'Concise replies pasand hain',
      sourceKind: 'AUTO',
      status: 'PENDING',
      now: SEED_TIME,
    });
    expect(first.changed).toBe(true);
    expect(databaseContext.ownerPreferences.latestPending(ownerJid)?.id).toBe(first.preference.id);
    expect(databaseContext.ownerPreferences.save({
      ownerJid,
      normalizedText: 'concise replies pasand hain',
      preferenceText: 'Concise replies pasand hain',
      sourceKind: 'AUTO',
      status: 'PENDING',
      now: SEED_TIME,
    }).changed).toBe(false);
    expect(databaseContext.ownerPreferences.setStatus(
      ownerJid,
      first.preference.id,
      'APPROVED',
      '2026-08-21T09:01:00.000Z',
    )?.status).toBe('APPROVED');
    expect(databaseContext.ownerPreferences.list(ownerJid, 'APPROVED', 10)).toHaveLength(1);
    expect(databaseContext.ownerPreferences.setStatus(
      ownerJid,
      first.preference.id,
      'FORGOTTEN',
      '2026-08-21T09:02:00.000Z',
    )?.status).toBe('FORGOTTEN');
    expect(databaseContext.ownerPreferences.counts(ownerJid)).toEqual({
      PENDING: 0, APPROVED: 0, REJECTED: 0, FORGOTTEN: 1,
    });
  });

  it('persists activation, bounded conversation history, and durable message receipts', () => {
    const databaseContext = openMemory();
    const ownerJid = '923007654321@s.whatsapp.net';
    const state = databaseContext.assistantState.getOrCreate(ownerJid, SEED_TIME);
    expect(state.stockModeActive).toBe(false);
    expect(state.ownerPersona).toBe('SABEEN');
    expect(
      databaseContext.assistantState.setOwnerPersona(
        ownerJid,
        'FURQAN',
        '2026-08-21T09:00:30.000Z',
      ).ownerPersona,
    ).toBe('FURQAN');
    expect(
      databaseContext.assistantState.setStockModeActive(
        ownerJid,
        true,
        '2026-08-21T09:01:00.000Z',
      ).stockModeActive,
    ).toBe(true);
    expect(() =>
      databaseContext.assistantState.getOrCreate(
        '923001111111@s.whatsapp.net',
        '2026-08-21T09:02:00.000Z',
      ),
    ).toThrow(/does not match/i);

    databaseContext.assistantMessages.add({
      ownerJid,
      role: 'user',
      content: 'EFERT ka risk kya hai?',
      createdAt: '2026-08-21T09:03:00.000Z',
    });
    databaseContext.assistantMessages.add({
      ownerJid,
      role: 'assistant',
      content: 'Current local data limited hai.',
      createdAt: '2026-08-21T09:04:00.000Z',
    });
    expect(databaseContext.assistantMessages.listRecent(ownerJid, 1)[0]?.role).toBe('assistant');
    expect(databaseContext.assistantMessages.prune(ownerJid, 1)).toBe(1);

    const receiptInput = {
      messageKey: `${ownerJid}:message-1`,
      messageId: 'message-1',
      senderJid: ownerJid,
      commandText: 'portfolio',
      receivedAt: '2026-08-21T09:05:00.000Z',
    } as const;
    expect(databaseContext.processedMessages.claim(receiptInput)).toBe(true);
    expect(databaseContext.processedMessages.claim(receiptInput)).toBe(false);
    databaseContext.processedMessages.saveResponse(
      receiptInput.messageKey,
      'Portfolio response',
      '2026-08-21T09:06:00.000Z',
    );
    expect(databaseContext.processedMessages.listReady(10)).toHaveLength(1);
    databaseContext.processedMessages.recordSendFailure(
      receiptInput.messageKey,
      'NetworkError',
      '2026-08-21T09:07:00.000Z',
    );
    expect(databaseContext.processedMessages.listReady(10)).toHaveLength(1);
    const sent = databaseContext.processedMessages.markSent(
      receiptInput.messageKey,
      '2026-08-21T09:08:00.000Z',
    );
    expect(sent.status).toBe('SENT');
    expect(databaseContext.processedMessages.listReady(10)).toEqual([]);
  });

  it('enables WAL for a file-backed database', () => {
    const temporaryDirectory = mkdtempSync(join(tmpdir(), 'psx-signalbot-db-'));
    const databasePath = join(temporaryDirectory, 'test.sqlite');
    const fileContext = createDatabaseContext(databasePath, { seedTimestamp: SEED_TIME });

    try {
      expect(fileContext.connection.pragma('journal_mode', { simple: true })).toBe('wal');
    } finally {
      fileContext.close();
      rmSync(temporaryDirectory, { recursive: true, force: true });
    }
  });

  it('seeds the exact portfolio and never overwrites user state on rerun', () => {
    const databaseContext = openMemory();

    expect(databaseContext.holdings.list()).toEqual(
      INITIAL_PORTFOLIO.map((holding) => ({
        ...holding,
        createdAt: SEED_TIME,
        updatedAt: SEED_TIME,
      })),
    );
    expect(databaseContext.cashState.get()).toEqual({
      cashBalance: 0,
      buyingPower: 0,
      updatedAt: SEED_TIME,
    });
    expect(databaseContext.tradeJournal.list()).toEqual([]);

    databaseContext.holdings.save('efert', 12, 200.25, '2026-08-21T10:00:00.000Z');
    seedDatabase(databaseContext.connection, '2026-08-21T11:00:00.000Z');

    expect(databaseContext.holdings.find('EFERT')).toEqual({
      symbol: 'EFERT',
      quantity: 12,
      averagePrice: 200.25,
      createdAt: SEED_TIME,
      updatedAt: '2026-08-21T10:00:00.000Z',
    });
    expect(databaseContext.holdings.list()).toHaveLength(7);
  });

  it('does not re-create a seeded holding after a journaled removal', () => {
    const databaseContext = openMemory();
    const existing = databaseContext.holdings.find('PAEL');
    expect(existing).toBeDefined();

    databaseContext.unitOfWork.transaction(() => {
      databaseContext.holdings.remove('PAEL');
      databaseContext.tradeJournal.add({
        symbol: 'PAEL',
        action: 'ADJUSTMENT',
        quantityDelta: -(existing?.quantity ?? 0),
        previousQuantity: existing?.quantity ?? 0,
        newQuantity: 0,
        ...(existing === undefined ? {} : { previousAveragePrice: existing.averagePrice }),
        note: 'Manual portfolio state sync; no trade execution recorded.',
        createdAt: '2026-08-21T10:00:00.000Z',
      });
    });

    seedDatabase(databaseContext.connection, '2026-08-21T11:00:00.000Z');
    expect(databaseContext.holdings.find('PAEL')).toBeUndefined();
    expect(databaseContext.holdings.list()).toHaveLength(6);
  });

  it('maps optional snapshot fields and resolves latest observations deterministically', () => {
    const databaseContext = openMemory();
    const firstMarket = databaseContext.marketSnapshots.add({
      sessionDate: SESSION_DATE,
      recordedAt: '2026-08-21T08:00:00.000Z',
    });
    const latestMarket = databaseContext.marketSnapshots.add({
      sessionDate: SESSION_DATE,
      recordedAt: '2026-08-21T09:00:00.000Z',
      indexValue: 151_250,
      changePercent: 0.8,
      trend: 'UP',
    });

    expect(firstMarket).not.toHaveProperty('indexValue');
    expect(databaseContext.marketSnapshots.latest()).toEqual(latestMarket);

    const older = databaseContext.stockSnapshots.add({
      symbol: 'efert',
      snapshotType: 'INTRADAY',
      sessionDate: SESSION_DATE,
      recordedAt: '2026-08-21T08:30:00.000Z',
      price: 190,
      low: 188,
      high: 192,
      volume: 100,
    });
    const latest = databaseContext.stockSnapshots.add({
      symbol: 'EFERT',
      snapshotType: 'INTRADAY',
      sessionDate: SESSION_DATE,
      recordedAt: '2026-08-21T09:30:00.000Z',
      price: 191,
      low: 189,
      high: 193,
      volume: 250,
      bidVolume: 80,
      askVolume: 60,
    });
    databaseContext.stockSnapshots.add({
      symbol: 'KEL',
      snapshotType: 'INTRADAY',
      sessionDate: SESSION_DATE,
      recordedAt: '2026-08-21T09:20:00.000Z',
      price: 8,
    });
    const close = databaseContext.stockSnapshots.add({
      symbol: 'efert',
      snapshotType: 'CLOSE',
      sessionDate: SESSION_DATE,
      recordedAt: '2026-08-21T11:00:00.000Z',
      price: 192,
    });

    expect(databaseContext.stockSnapshots.latestIntraday(' efert ')).toEqual(latest);
    expect(databaseContext.stockSnapshots.listLatestIntraday().map(({ symbol }) => symbol)).toEqual([
      'EFERT',
      'KEL',
    ]);
    expect(databaseContext.stockSnapshots.previousPositiveVolumes('EFERT', latest.id, 5)).toEqual([
      100,
    ]);
    expect(older.symbol).toBe('EFERT');
    expect(close).not.toHaveProperty('low');
    expect(databaseContext.stockSnapshots.latestClose('EFERT', SESSION_DATE)).toEqual(close);
  });

  it('queries the latest snapshot within a session instead of filtering a global latest row', () => {
    const databaseContext = openMemory();
    const currentMarket = databaseContext.marketSnapshots.add({
      sessionDate: SESSION_DATE,
      recordedAt: '2026-08-21T09:00:00.000Z',
      changePercent: 0.5,
    });
    databaseContext.marketSnapshots.add({
      sessionDate: '2026-08-20',
      recordedAt: '2026-08-22T09:00:00.000Z',
      changePercent: -2,
    });

    const currentStock = databaseContext.stockSnapshots.add({
      symbol: 'EFERT',
      snapshotType: 'INTRADAY',
      sessionDate: SESSION_DATE,
      recordedAt: '2026-08-21T09:00:00.000Z',
      price: 191,
      low: 189,
      high: 193,
      volume: 100,
    });
    databaseContext.stockSnapshots.add({
      symbol: 'EFERT',
      snapshotType: 'INTRADAY',
      sessionDate: '2026-08-20',
      recordedAt: '2026-08-22T09:00:00.000Z',
      price: 180,
      low: 175,
      high: 185,
      volume: 200,
    });

    expect(databaseContext.marketSnapshots.latest(SESSION_DATE)).toEqual(currentMarket);
    expect(databaseContext.stockSnapshots.latestIntraday('EFERT', SESSION_DATE)).toEqual(
      currentStock,
    );
    expect(databaseContext.stockSnapshots.listLatestIntraday(SESSION_DATE)).toEqual([
      currentStock,
    ]);
  });

  it('persists prediction reasoning and selects the latest prediction per symbol/session', () => {
    const databaseContext = openMemory();
    const snapshot = databaseContext.stockSnapshots.add({
      symbol: 'EFERT',
      snapshotType: 'INTRADAY',
      sessionDate: SESSION_DATE,
      recordedAt: '2026-08-21T09:00:00.000Z',
      price: 191,
    });
    const market = databaseContext.marketSnapshots.add({
      sessionDate: SESSION_DATE,
      recordedAt: '2026-08-21T09:00:00.000Z',
      trend: 'UP',
    });
    const first = databaseContext.predictions.add(
      predictionInput(snapshot.id, '2026-08-21T09:05:00.000Z'),
    );
    const latest = databaseContext.predictions.add(
      predictionInput(snapshot.id, '2026-08-21T09:10:00.000Z', {
        direction: 'SIDEWAYS',
        score: 0.5,
        marketSnapshotId: market.id,
      }),
    );

    expect(first.reasoning).toEqual(REASONING);
    expect(first).not.toHaveProperty('marketSnapshotId');
    expect(latest.marketSnapshotId).toBe(market.id);
    expect(databaseContext.predictions.latestForSymbolAndSession('efert', SESSION_DATE)).toEqual(
      latest,
    );
    expect(databaseContext.predictions.latestPerSymbolForSession(SESSION_DATE)).toEqual([latest]);
    expect(databaseContext.predictions.listForSession(SESSION_DATE)).toEqual([first, latest]);
  });

  it('rejects missing or duplicate prediction reasoning factors', () => {
    const databaseContext = openMemory();
    const snapshot = databaseContext.stockSnapshots.add({
      symbol: 'EFERT',
      snapshotType: 'INTRADAY',
      sessionDate: SESSION_DATE,
      recordedAt: SEED_TIME,
      price: 190,
    });

    expect(() =>
      databaseContext.predictions.add(
        predictionInput(snapshot.id, SEED_TIME, { reasoning: REASONING.slice(0, 4) }),
      ),
    ).toThrow(/exactly five/i);

    const duplicated = [...REASONING.slice(0, 4), REASONING[0] as PredictionReason];
    expect(() =>
      databaseContext.predictions.add(
        predictionInput(snapshot.id, SEED_TIME, { reasoning: duplicated }),
      ),
    ).toThrow(/duplicate/i);
  });

  it('keeps an unchanged prediction review idempotent and updates a corrected close', () => {
    const databaseContext = openMemory();
    const snapshot = databaseContext.stockSnapshots.add({
      symbol: 'EFERT',
      snapshotType: 'INTRADAY',
      sessionDate: SESSION_DATE,
      recordedAt: '2026-08-21T09:00:00.000Z',
      price: 191,
    });
    const prediction = databaseContext.predictions.add(
      predictionInput(snapshot.id, '2026-08-21T09:05:00.000Z'),
    );
    const first = databaseContext.predictionReviews.add({
      predictionId: prediction.id,
      sessionDate: SESSION_DATE,
      actualClose: 193,
      actualDirection: 'UP',
      isCorrect: true,
      changePercent: 1.047,
      reviewedAt: '2026-08-21T11:15:00.000Z',
    });
    const repeated = databaseContext.predictionReviews.add({
      predictionId: prediction.id,
      sessionDate: SESSION_DATE,
      actualClose: 193,
      actualDirection: 'UP',
      isCorrect: true,
      changePercent: 1.047,
      reviewedAt: '2026-08-21T11:30:00.000Z',
    });

    expect(repeated).toEqual(first);
    const corrected = databaseContext.predictionReviews.add({
      predictionId: prediction.id,
      sessionDate: SESSION_DATE,
      actualClose: 100,
      actualDirection: 'DOWN',
      isCorrect: false,
      changePercent: -47,
      reviewedAt: '2026-08-21T11:45:00.000Z',
    });
    expect(corrected).toMatchObject({
      id: first.id,
      actualClose: 100,
      actualDirection: 'DOWN',
      isCorrect: false,
      changePercent: -47,
      reviewedAt: '2026-08-21T11:45:00.000Z',
    });
    expect(databaseContext.predictionReviews.listForSession(SESSION_DATE)).toEqual([corrected]);
  });

  it('enforces foreign keys and core numeric, enum, and probability constraints', () => {
    const databaseContext = openMemory();
    const database = databaseContext.connection;

    expect(() =>
      database
        .prepare(`
          INSERT INTO portfolio_holdings
            (symbol, quantity, average_price, created_at, updated_at)
          VALUES ('ZERO', 0, 1, ?, ?)
        `)
        .run(SEED_TIME, SEED_TIME),
    ).toThrow();
    expect(() =>
      database
        .prepare(`
          INSERT INTO predictions (
            symbol, session_date, stock_snapshot_id, reference_price, direction,
            score, probability, reasoning_json, model_version, created_at
          ) VALUES ('EFERT', ?, 999999, 190, 'UP', 2, 0.73, '[]', 'heuristic-v1', ?)
        `)
        .run(SESSION_DATE, SEED_TIME),
    ).toThrow();

    const snapshot = databaseContext.stockSnapshots.add({
      symbol: 'EFERT',
      snapshotType: 'INTRADAY',
      sessionDate: SESSION_DATE,
      recordedAt: SEED_TIME,
      price: 190,
    });
    expect(() =>
      databaseContext.predictions.add(
        predictionInput(snapshot.id, SEED_TIME, { probability: 0.720_001 }),
      ),
    ).toThrow();
  });

  it('rolls back all repository writes when a unit of work fails', () => {
    const databaseContext = openMemory();

    expect(() =>
      databaseContext.unitOfWork.transaction(() => {
        databaseContext.holdings.save('TEST', 10, 25, '2026-08-21T10:00:00.000Z');
        databaseContext.tradeJournal.add({
          symbol: 'TEST',
          action: 'ADJUSTMENT',
          quantityDelta: 10,
          previousQuantity: 0,
          newQuantity: 10,
          newAveragePrice: 25,
          note: 'Manual portfolio state synchronization',
          createdAt: '2026-08-21T10:00:00.000Z',
        });
        throw new Error('abort transaction');
      }),
    ).toThrow('abort transaction');

    expect(databaseContext.holdings.find('TEST')).toBeUndefined();
    expect(databaseContext.tradeJournal.list()).toEqual([]);
  });

  it('records a close without mutating a holding or fabricating a trade journal entry', () => {
    const databaseContext = openMemory();
    const holdingBefore = databaseContext.holdings.find('EFERT');

    databaseContext.stockSnapshots.add({
      symbol: 'EFERT',
      snapshotType: 'CLOSE',
      sessionDate: SESSION_DATE,
      recordedAt: '2026-08-21T11:00:00.000Z',
      price: 192.5,
    });

    expect(databaseContext.holdings.find('EFERT')).toEqual(holdingBefore);
    expect(databaseContext.tradeJournal.list()).toEqual([]);
  });
});

import Database from 'better-sqlite3';
import type {
  AssistantMessageRepository,
  AssistantStateRepository,
  CashStateRepository,
  HoldingRepository,
  MarketSnapshotRepository,
  OwnerPreferenceRepository,
  PredictionRepository,
  PredictionReviewRepository,
  ProcessedMessageRepository,
  Repositories,
  StockSnapshotRepository,
  TradeJournalRepository,
  UnitOfWork,
} from '../domain/repositories/repositories';
import type {
  AssistantMessage,
  AssistantMessageRole,
  AssistantState,
  CashState,
  Direction,
  Holding,
  MarketSnapshot,
  NewMarketSnapshot,
  NewAssistantMessage,
  NewProcessedMessage,
  NewPrediction,
  NewPredictionReview,
  NewStockSnapshot,
  NewTradeJournalEntry,
  OwnerPersona,
  OwnerPreference,
  OwnerPreferenceSourceKind,
  OwnerPreferenceStatus,
  PredictionFactor,
  PredictionReason,
  PredictionResult,
  PredictionReview,
  ProcessedMessage,
  ProcessedMessageStatus,
  SnapshotType,
  SaveOwnerPreference,
  StockSnapshot,
  TradeJournalEntry,
} from '../domain/types';

interface HoldingRow {
  readonly symbol: string;
  readonly quantity: number;
  readonly average_price: number;
  readonly created_at: string;
  readonly updated_at: string;
}

interface CashStateRow {
  readonly cash_balance: number;
  readonly buying_power: number;
  readonly updated_at: string;
}

interface MarketSnapshotRow {
  readonly id: number;
  readonly session_date: string;
  readonly recorded_at: string;
  readonly index_value: number | null;
  readonly change_percent: number | null;
  readonly trend: Direction | null;
}

interface StockSnapshotRow {
  readonly id: number;
  readonly symbol: string;
  readonly snapshot_type: SnapshotType;
  readonly session_date: string;
  readonly recorded_at: string;
  readonly price: number;
  readonly low: number | null;
  readonly high: number | null;
  readonly volume: number | null;
  readonly bid_volume: number | null;
  readonly ask_volume: number | null;
}

interface PredictionRow {
  readonly id: number;
  readonly symbol: string;
  readonly session_date: string;
  readonly stock_snapshot_id: number;
  readonly market_snapshot_id: number | null;
  readonly reference_price: number;
  readonly direction: Direction;
  readonly score: number;
  readonly probability: number;
  readonly reasoning_json: string;
  readonly model_version: string;
  readonly created_at: string;
}

interface PredictionReviewRow {
  readonly id: number;
  readonly prediction_id: number;
  readonly session_date: string;
  readonly actual_close: number;
  readonly actual_direction: Direction;
  readonly is_correct: 0 | 1;
  readonly change_percent: number;
  readonly reviewed_at: string;
}

interface TradeJournalRow {
  readonly id: number;
  readonly symbol: string;
  readonly action: 'ADJUSTMENT';
  readonly quantity_delta: number;
  readonly previous_quantity: number;
  readonly new_quantity: number;
  readonly previous_average_price: number | null;
  readonly new_average_price: number | null;
  readonly note: string;
  readonly created_at: string;
}

interface AssistantStateRow {
  readonly owner_jid: string;
  readonly stock_mode_active: 0 | 1;
  readonly owner_persona: OwnerPersona;
  readonly updated_at: string;
}

interface AssistantMessageRow {
  readonly id: number;
  readonly owner_jid: string;
  readonly role: AssistantMessageRole;
  readonly content: string;
  readonly created_at: string;
}

interface ProcessedMessageRow {
  readonly message_key: string;
  readonly message_id: string;
  readonly sender_jid: string;
  readonly command_text: string;
  readonly received_at: string;
  readonly status: ProcessedMessageStatus;
  readonly response_text: string | null;
  readonly last_error: string | null;
  readonly sent_at: string | null;
  readonly updated_at: string;
}

interface OwnerPreferenceRow {
  readonly id: number;
  readonly owner_jid: string;
  readonly normalized_text: string;
  readonly preference_text: string;
  readonly source_kind: OwnerPreferenceSourceKind;
  readonly status: OwnerPreferenceStatus;
  readonly source_message_id: string | null;
  readonly created_at: string;
  readonly updated_at: string;
}

interface VolumeRow {
  readonly volume: number;
}

const PREDICTION_FACTORS: readonly PredictionFactor[] = [
  'MARKET_TREND',
  'INTRADAY_POSITION',
  'PRICE_VS_AVERAGE',
  'BID_ASK_PRESSURE',
  'VOLUME',
];

function normalizeSymbol(symbol: string): string {
  return symbol.trim().toUpperCase();
}

function asInsertedId(result: Database.RunResult): number {
  const id = Number(result.lastInsertRowid);
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new Error('SQLite returned an invalid inserted row id');
  }
  return id;
}

function isPredictionFactor(value: unknown): value is PredictionFactor {
  return (
    typeof value === 'string' &&
    PREDICTION_FACTORS.some((candidate) => candidate === value)
  );
}

function validateReasoning(reasoning: readonly PredictionReason[]): void {
  if (reasoning.length !== PREDICTION_FACTORS.length) {
    throw new Error('Prediction reasoning must contain exactly five factors');
  }

  const seen = new Set<PredictionFactor>();
  for (const entry of reasoning) {
    if (
      !isPredictionFactor(entry.factor) ||
      seen.has(entry.factor) ||
      typeof entry.available !== 'boolean' ||
      !Number.isFinite(entry.contribution) ||
      entry.explanation.trim() === ''
    ) {
      throw new Error('Prediction reasoning contains an invalid or duplicate factor');
    }
    seen.add(entry.factor);
  }

  if (PREDICTION_FACTORS.some((factor) => !seen.has(factor))) {
    throw new Error('Prediction reasoning is missing a required factor');
  }
}

function parseReasoning(json: string): readonly PredictionReason[] {
  let value: unknown;
  try {
    value = JSON.parse(json) as unknown;
  } catch (error) {
    throw new Error('Stored prediction reasoning is not valid JSON', { cause: error });
  }

  if (!Array.isArray(value) || value.length === 0) {
    throw new Error('Stored prediction reasoning must be a non-empty array');
  }

  const reasoning = value.map((entry, index) => {
    if (typeof entry !== 'object' || entry === null) {
      throw new Error(`Stored prediction reasoning entry ${index} is invalid`);
    }

    const record = entry as Record<string, unknown>;
    if (
      !isPredictionFactor(record.factor) ||
      typeof record.available !== 'boolean' ||
      typeof record.contribution !== 'number' ||
      !Number.isFinite(record.contribution) ||
      typeof record.explanation !== 'string' ||
      record.explanation.trim() === ''
    ) {
      throw new Error(`Stored prediction reasoning entry ${index} has invalid fields`);
    }

    return {
      factor: record.factor,
      available: record.available,
      contribution: record.contribution,
      explanation: record.explanation,
    };
  });
  validateReasoning(reasoning);
  return reasoning;
}

function mapHolding(row: HoldingRow): Holding {
  return {
    symbol: row.symbol,
    quantity: row.quantity,
    averagePrice: row.average_price,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapCashState(row: CashStateRow): CashState {
  return {
    cashBalance: row.cash_balance,
    buyingPower: row.buying_power,
    updatedAt: row.updated_at,
  };
}

function mapMarketSnapshot(row: MarketSnapshotRow): MarketSnapshot {
  return {
    id: row.id,
    sessionDate: row.session_date,
    recordedAt: row.recorded_at,
    ...(row.index_value === null ? {} : { indexValue: row.index_value }),
    ...(row.change_percent === null ? {} : { changePercent: row.change_percent }),
    ...(row.trend === null ? {} : { trend: row.trend }),
  };
}

function mapStockSnapshot(row: StockSnapshotRow): StockSnapshot {
  return {
    id: row.id,
    symbol: row.symbol,
    snapshotType: row.snapshot_type,
    sessionDate: row.session_date,
    recordedAt: row.recorded_at,
    price: row.price,
    ...(row.low === null ? {} : { low: row.low }),
    ...(row.high === null ? {} : { high: row.high }),
    ...(row.volume === null ? {} : { volume: row.volume }),
    ...(row.bid_volume === null ? {} : { bidVolume: row.bid_volume }),
    ...(row.ask_volume === null ? {} : { askVolume: row.ask_volume }),
  };
}

function mapPrediction(row: PredictionRow): PredictionResult {
  return {
    id: row.id,
    symbol: row.symbol,
    sessionDate: row.session_date,
    stockSnapshotId: row.stock_snapshot_id,
    ...(row.market_snapshot_id === null ? {} : { marketSnapshotId: row.market_snapshot_id }),
    referencePrice: row.reference_price,
    direction: row.direction,
    score: row.score,
    probability: row.probability,
    reasoning: parseReasoning(row.reasoning_json),
    modelVersion: row.model_version,
    createdAt: row.created_at,
  };
}

function mapPredictionReview(row: PredictionReviewRow): PredictionReview {
  return {
    id: row.id,
    predictionId: row.prediction_id,
    sessionDate: row.session_date,
    actualClose: row.actual_close,
    actualDirection: row.actual_direction,
    isCorrect: row.is_correct === 1,
    changePercent: row.change_percent,
    reviewedAt: row.reviewed_at,
  };
}

function mapTradeJournalEntry(row: TradeJournalRow): TradeJournalEntry {
  return {
    id: row.id,
    symbol: row.symbol,
    action: row.action,
    quantityDelta: row.quantity_delta,
    previousQuantity: row.previous_quantity,
    newQuantity: row.new_quantity,
    ...(row.previous_average_price === null
      ? {}
      : { previousAveragePrice: row.previous_average_price }),
    ...(row.new_average_price === null ? {} : { newAveragePrice: row.new_average_price }),
    note: row.note,
    createdAt: row.created_at,
  };
}

function mapAssistantState(row: AssistantStateRow): AssistantState {
  return {
    ownerJid: row.owner_jid,
    stockModeActive: row.stock_mode_active === 1,
    ownerPersona: row.owner_persona,
    updatedAt: row.updated_at,
  };
}

function mapAssistantMessage(row: AssistantMessageRow): AssistantMessage {
  return {
    id: row.id,
    ownerJid: row.owner_jid,
    role: row.role,
    content: row.content,
    createdAt: row.created_at,
  };
}

function mapProcessedMessage(row: ProcessedMessageRow): ProcessedMessage {
  return {
    messageKey: row.message_key,
    messageId: row.message_id,
    senderJid: row.sender_jid,
    commandText: row.command_text,
    receivedAt: row.received_at,
    status: row.status,
    updatedAt: row.updated_at,
    ...(row.response_text === null ? {} : { responseText: row.response_text }),
    ...(row.last_error === null ? {} : { lastError: row.last_error }),
    ...(row.sent_at === null ? {} : { sentAt: row.sent_at }),
  };
}

function mapOwnerPreference(row: OwnerPreferenceRow): OwnerPreference {
  return {
    id: row.id,
    ownerJid: row.owner_jid,
    normalizedText: row.normalized_text,
    preferenceText: row.preference_text,
    sourceKind: row.source_kind,
    status: row.status,
    ...(row.source_message_id === null ? {} : { sourceMessageId: row.source_message_id }),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class SqliteHoldingRepository implements HoldingRepository {
  public constructor(private readonly database: Database.Database) {}

  public list(): Holding[] {
    const rows = this.database
      .prepare('SELECT * FROM portfolio_holdings ORDER BY symbol')
      .all() as HoldingRow[];
    return rows.map(mapHolding);
  }

  public find(symbol: string): Holding | undefined {
    const row = this.database
      .prepare('SELECT * FROM portfolio_holdings WHERE symbol = ?')
      .get(normalizeSymbol(symbol)) as HoldingRow | undefined;
    return row === undefined ? undefined : mapHolding(row);
  }

  public save(symbol: string, quantity: number, averagePrice: number, now: string): Holding {
    const normalizedSymbol = normalizeSymbol(symbol);
    this.database
      .prepare(`
        INSERT INTO portfolio_holdings (
          symbol,
          quantity,
          average_price,
          created_at,
          updated_at
        ) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(symbol) DO UPDATE SET
          quantity = excluded.quantity,
          average_price = excluded.average_price,
          updated_at = excluded.updated_at
      `)
      .run(normalizedSymbol, quantity, averagePrice, now, now);

    const saved = this.find(normalizedSymbol);
    if (saved === undefined) {
      throw new Error(`Holding ${normalizedSymbol} was not persisted`);
    }
    return saved;
  }

  public remove(symbol: string): boolean {
    const result = this.database
      .prepare('DELETE FROM portfolio_holdings WHERE symbol = ?')
      .run(normalizeSymbol(symbol));
    return result.changes > 0;
  }
}

export class SqliteCashStateRepository implements CashStateRepository {
  public constructor(private readonly database: Database.Database) {}

  public get(): CashState {
    const row = this.database
      .prepare('SELECT cash_balance, buying_power, updated_at FROM cash_state WHERE id = 1')
      .get() as CashStateRow | undefined;
    if (row === undefined) {
      throw new Error('Cash state singleton has not been initialized');
    }
    return mapCashState(row);
  }

  public setCashBalance(amount: number, now: string): CashState {
    this.database
      .prepare(`
        INSERT INTO cash_state (id, cash_balance, buying_power, updated_at)
        VALUES (1, ?, 0, ?)
        ON CONFLICT(id) DO UPDATE SET
          cash_balance = excluded.cash_balance,
          updated_at = excluded.updated_at
      `)
      .run(amount, now);
    return this.get();
  }

  public setBuyingPower(amount: number, now: string): CashState {
    this.database
      .prepare(`
        INSERT INTO cash_state (id, cash_balance, buying_power, updated_at)
        VALUES (1, 0, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          buying_power = excluded.buying_power,
          updated_at = excluded.updated_at
      `)
      .run(amount, now);
    return this.get();
  }
}

export class SqliteMarketSnapshotRepository implements MarketSnapshotRepository {
  public constructor(private readonly database: Database.Database) {}

  public add(snapshot: NewMarketSnapshot): MarketSnapshot {
    const result = this.database
      .prepare(`
        INSERT INTO market_snapshots (
          session_date,
          recorded_at,
          index_value,
          change_percent,
          trend
        ) VALUES (?, ?, ?, ?, ?)
      `)
      .run(
        snapshot.sessionDate,
        snapshot.recordedAt,
        snapshot.indexValue ?? null,
        snapshot.changePercent ?? null,
        snapshot.trend ?? null,
      );

    const row = this.database
      .prepare('SELECT * FROM market_snapshots WHERE id = ?')
      .get(asInsertedId(result)) as MarketSnapshotRow | undefined;
    if (row === undefined) {
      throw new Error('Market snapshot was not persisted');
    }
    return mapMarketSnapshot(row);
  }

  public latest(sessionDate?: string): MarketSnapshot | undefined {
    const row = this.database
      .prepare(`
        SELECT *
        FROM market_snapshots
        WHERE (? IS NULL OR session_date = ?)
        ORDER BY recorded_at DESC, id DESC
        LIMIT 1
      `)
      .get(sessionDate ?? null, sessionDate ?? null) as MarketSnapshotRow | undefined;
    return row === undefined ? undefined : mapMarketSnapshot(row);
  }
}

export class SqliteStockSnapshotRepository implements StockSnapshotRepository {
  public constructor(private readonly database: Database.Database) {}

  public add(snapshot: NewStockSnapshot): StockSnapshot {
    const result = this.database
      .prepare(`
        INSERT INTO stock_snapshots (
          symbol,
          snapshot_type,
          session_date,
          recorded_at,
          price,
          low,
          high,
          volume,
          bid_volume,
          ask_volume
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        normalizeSymbol(snapshot.symbol),
        snapshot.snapshotType,
        snapshot.sessionDate,
        snapshot.recordedAt,
        snapshot.price,
        snapshot.low ?? null,
        snapshot.high ?? null,
        snapshot.volume ?? null,
        snapshot.bidVolume ?? null,
        snapshot.askVolume ?? null,
      );

    const row = this.database
      .prepare('SELECT * FROM stock_snapshots WHERE id = ?')
      .get(asInsertedId(result)) as StockSnapshotRow | undefined;
    if (row === undefined) {
      throw new Error('Stock snapshot was not persisted');
    }
    return mapStockSnapshot(row);
  }

  public latestIntraday(symbol: string, sessionDate?: string): StockSnapshot | undefined {
    const row = this.database
      .prepare(`
        SELECT *
        FROM stock_snapshots
        WHERE symbol = ?
          AND snapshot_type = 'INTRADAY'
          AND (? IS NULL OR session_date = ?)
        ORDER BY recorded_at DESC, id DESC
        LIMIT 1
      `)
      .get(normalizeSymbol(symbol), sessionDate ?? null, sessionDate ?? null) as
      | StockSnapshotRow
      | undefined;
    return row === undefined ? undefined : mapStockSnapshot(row);
  }

  public listLatestIntraday(sessionDate?: string): StockSnapshot[] {
    if (sessionDate !== undefined) {
      const rows = this.database
        .prepare(`
          SELECT current.*
          FROM stock_snapshots AS current
          WHERE current.snapshot_type = 'INTRADAY'
            AND current.session_date = ?
            AND NOT EXISTS (
              SELECT 1
              FROM stock_snapshots AS newer
              WHERE newer.symbol = current.symbol
                AND newer.snapshot_type = 'INTRADAY'
                AND newer.session_date = current.session_date
                AND (
                  newer.recorded_at > current.recorded_at
                  OR (newer.recorded_at = current.recorded_at AND newer.id > current.id)
                )
            )
          ORDER BY current.symbol
        `)
        .all(sessionDate) as StockSnapshotRow[];
      return rows.map(mapStockSnapshot);
    }

    const rows = this.database
      .prepare(`
        SELECT current.*
        FROM stock_snapshots AS current
        WHERE current.snapshot_type = 'INTRADAY'
          AND NOT EXISTS (
            SELECT 1
            FROM stock_snapshots AS newer
            WHERE newer.symbol = current.symbol
              AND newer.snapshot_type = 'INTRADAY'
              AND (
                newer.recorded_at > current.recorded_at
                OR (newer.recorded_at = current.recorded_at AND newer.id > current.id)
              )
          )
        ORDER BY current.symbol
      `)
      .all() as StockSnapshotRow[];
    return rows.map(mapStockSnapshot);
  }

  public previousPositiveVolumes(symbol: string, beforeSnapshotId: number, limit: number): number[] {
    if (!Number.isSafeInteger(limit) || limit < 0) {
      throw new RangeError('Volume history limit must be a non-negative safe integer');
    }

    const rows = this.database
      .prepare(`
        SELECT volume
        FROM stock_snapshots
        WHERE symbol = ?
          AND snapshot_type = 'INTRADAY'
          AND id < ?
          AND volume > 0
        ORDER BY id DESC
        LIMIT ?
      `)
      .all(normalizeSymbol(symbol), beforeSnapshotId, limit) as VolumeRow[];
    return rows.map((row) => row.volume);
  }

  public latestClose(symbol: string, sessionDate: string): StockSnapshot | undefined {
    const row = this.database
      .prepare(`
        SELECT *
        FROM stock_snapshots
        WHERE symbol = ? AND snapshot_type = 'CLOSE' AND session_date = ?
        ORDER BY recorded_at DESC, id DESC
        LIMIT 1
      `)
      .get(normalizeSymbol(symbol), sessionDate) as StockSnapshotRow | undefined;
    return row === undefined ? undefined : mapStockSnapshot(row);
  }
}

export class SqlitePredictionRepository implements PredictionRepository {
  public constructor(private readonly database: Database.Database) {}

  public add(prediction: NewPrediction): PredictionResult {
    validateReasoning(prediction.reasoning);
    const result = this.database
      .prepare(`
        INSERT INTO predictions (
          symbol,
          session_date,
          stock_snapshot_id,
          market_snapshot_id,
          reference_price,
          direction,
          score,
          probability,
          reasoning_json,
          model_version,
          created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        normalizeSymbol(prediction.symbol),
        prediction.sessionDate,
        prediction.stockSnapshotId,
        prediction.marketSnapshotId ?? null,
        prediction.referencePrice,
        prediction.direction,
        prediction.score,
        prediction.probability,
        JSON.stringify(prediction.reasoning),
        prediction.modelVersion,
        prediction.createdAt,
      );

    const row = this.database
      .prepare('SELECT * FROM predictions WHERE id = ?')
      .get(asInsertedId(result)) as PredictionRow | undefined;
    if (row === undefined) {
      throw new Error('Prediction was not persisted');
    }
    return mapPrediction(row);
  }

  public latestForSymbolAndSession(
    symbol: string,
    sessionDate: string,
  ): PredictionResult | undefined {
    const row = this.database
      .prepare(`
        SELECT *
        FROM predictions
        WHERE symbol = ? AND session_date = ?
        ORDER BY created_at DESC, id DESC
        LIMIT 1
      `)
      .get(normalizeSymbol(symbol), sessionDate) as PredictionRow | undefined;
    return row === undefined ? undefined : mapPrediction(row);
  }

  public latestPerSymbolForSession(sessionDate: string): PredictionResult[] {
    const rows = this.database
      .prepare(`
        SELECT current.*
        FROM predictions AS current
        WHERE current.session_date = ?
          AND NOT EXISTS (
            SELECT 1
            FROM predictions AS newer
            WHERE newer.symbol = current.symbol
              AND newer.session_date = current.session_date
              AND (
                newer.created_at > current.created_at
                OR (newer.created_at = current.created_at AND newer.id > current.id)
              )
          )
        ORDER BY current.symbol
      `)
      .all(sessionDate) as PredictionRow[];
    return rows.map(mapPrediction);
  }

  public listForSession(sessionDate: string): PredictionResult[] {
    const rows = this.database
      .prepare(`
        SELECT *
        FROM predictions
        WHERE session_date = ?
        ORDER BY symbol, created_at, id
      `)
      .all(sessionDate) as PredictionRow[];
    return rows.map(mapPrediction);
  }
}

export class SqlitePredictionReviewRepository implements PredictionReviewRepository {
  public constructor(private readonly database: Database.Database) {}

  public add(review: NewPredictionReview): PredictionReview {
    this.database
      .prepare(`
        INSERT INTO prediction_reviews (
          prediction_id,
          session_date,
          actual_close,
          actual_direction,
          is_correct,
          change_percent,
          reviewed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(prediction_id) DO UPDATE SET
          session_date = excluded.session_date,
          actual_close = excluded.actual_close,
          actual_direction = excluded.actual_direction,
          is_correct = excluded.is_correct,
          change_percent = excluded.change_percent,
          reviewed_at = excluded.reviewed_at
        WHERE prediction_reviews.actual_close <> excluded.actual_close
          OR prediction_reviews.actual_direction <> excluded.actual_direction
          OR prediction_reviews.is_correct <> excluded.is_correct
          OR prediction_reviews.change_percent <> excluded.change_percent
      `)
      .run(
        review.predictionId,
        review.sessionDate,
        review.actualClose,
        review.actualDirection,
        review.isCorrect ? 1 : 0,
        review.changePercent,
        review.reviewedAt,
      );

    const saved = this.findByPredictionId(review.predictionId);
    if (saved === undefined) {
      throw new Error(`Review for prediction ${review.predictionId} was not persisted`);
    }
    return saved;
  }

  public findByPredictionId(predictionId: number): PredictionReview | undefined {
    const row = this.database
      .prepare('SELECT * FROM prediction_reviews WHERE prediction_id = ?')
      .get(predictionId) as PredictionReviewRow | undefined;
    return row === undefined ? undefined : mapPredictionReview(row);
  }

  public listForSession(sessionDate: string): PredictionReview[] {
    const rows = this.database
      .prepare(`
        SELECT *
        FROM prediction_reviews
        WHERE session_date = ?
        ORDER BY reviewed_at, id
      `)
      .all(sessionDate) as PredictionReviewRow[];
    return rows.map(mapPredictionReview);
  }
}

export class SqliteTradeJournalRepository implements TradeJournalRepository {
  public constructor(private readonly database: Database.Database) {}

  public add(entry: NewTradeJournalEntry): TradeJournalEntry {
    const result = this.database
      .prepare(`
        INSERT INTO trade_journal (
          symbol,
          action,
          quantity_delta,
          previous_quantity,
          new_quantity,
          previous_average_price,
          new_average_price,
          note,
          created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        normalizeSymbol(entry.symbol),
        entry.action,
        entry.quantityDelta,
        entry.previousQuantity,
        entry.newQuantity,
        entry.previousAveragePrice ?? null,
        entry.newAveragePrice ?? null,
        entry.note,
        entry.createdAt,
      );

    const row = this.database
      .prepare('SELECT * FROM trade_journal WHERE id = ?')
      .get(asInsertedId(result)) as TradeJournalRow | undefined;
    if (row === undefined) {
      throw new Error('Trade journal entry was not persisted');
    }
    return mapTradeJournalEntry(row);
  }

  public list(): TradeJournalEntry[] {
    const rows = this.database
      .prepare('SELECT * FROM trade_journal ORDER BY created_at, id')
      .all() as TradeJournalRow[];
    return rows.map(mapTradeJournalEntry);
  }
}

export class SqliteAssistantStateRepository implements AssistantStateRepository {
  public constructor(private readonly database: Database.Database) {}

  public getOrCreate(ownerJid: string, now: string): AssistantState {
    this.database
      .prepare(`
        INSERT INTO assistant_state (id, owner_jid, stock_mode_active, owner_persona, updated_at)
        VALUES (1, ?, 0, 'SABEEN', ?)
        ON CONFLICT(id) DO NOTHING
      `)
      .run(ownerJid, now);

    const row = this.database
      .prepare('SELECT owner_jid, stock_mode_active, owner_persona, updated_at FROM assistant_state WHERE id = 1')
      .get() as AssistantStateRow | undefined;
    if (row === undefined) {
      throw new Error('Assistant state singleton was not initialized');
    }
    if (row.owner_jid !== ownerJid) {
      throw new Error('Configured WhatsApp owner does not match persisted assistant owner');
    }
    return mapAssistantState(row);
  }

  public setStockModeActive(ownerJid: string, active: boolean, now: string): AssistantState {
    this.getOrCreate(ownerJid, now);
    this.database
      .prepare(`
        UPDATE assistant_state
        SET stock_mode_active = ?, updated_at = ?
        WHERE id = 1 AND owner_jid = ?
      `)
      .run(active ? 1 : 0, now, ownerJid);
    return this.getOrCreate(ownerJid, now);
  }

  public setOwnerPersona(ownerJid: string, persona: OwnerPersona, now: string): AssistantState {
    this.getOrCreate(ownerJid, now);
    this.database
      .prepare(`
        UPDATE assistant_state
        SET owner_persona = ?, stock_mode_active = 0, updated_at = ?
        WHERE id = 1 AND owner_jid = ?
      `)
      .run(persona, now, ownerJid);
    return this.getOrCreate(ownerJid, now);
  }
}

export class SqliteAssistantMessageRepository implements AssistantMessageRepository {
  public constructor(private readonly database: Database.Database) {}

  public add(message: NewAssistantMessage): AssistantMessage {
    const result = this.database
      .prepare(`
        INSERT INTO assistant_messages (owner_jid, role, content, created_at)
        VALUES (?, ?, ?, ?)
      `)
      .run(message.ownerJid, message.role, message.content, message.createdAt);
    const row = this.database
      .prepare('SELECT * FROM assistant_messages WHERE id = ?')
      .get(asInsertedId(result)) as AssistantMessageRow | undefined;
    if (row === undefined) {
      throw new Error('Assistant message was not persisted');
    }
    return mapAssistantMessage(row);
  }

  public listRecent(ownerJid: string, limit: number): AssistantMessage[] {
    if (!Number.isSafeInteger(limit) || limit < 0) {
      throw new RangeError('Assistant history limit must be a non-negative safe integer');
    }
    if (limit === 0) {
      return [];
    }
    const rows = this.database
      .prepare(`
        SELECT *
        FROM (
          SELECT *
          FROM assistant_messages
          WHERE owner_jid = ?
          ORDER BY created_at DESC, id DESC
          LIMIT ?
        )
        ORDER BY created_at, id
      `)
      .all(ownerJid, limit) as AssistantMessageRow[];
    return rows.map(mapAssistantMessage);
  }

  public clear(ownerJid: string): number {
    return this.database.prepare('DELETE FROM assistant_messages WHERE owner_jid = ?').run(ownerJid)
      .changes;
  }

  public prune(ownerJid: string, keepLatest: number): number {
    if (!Number.isSafeInteger(keepLatest) || keepLatest < 0) {
      throw new RangeError('Assistant history retention must be a non-negative safe integer');
    }
    if (keepLatest === 0) {
      return this.clear(ownerJid);
    }
    return this.database
      .prepare(`
        DELETE FROM assistant_messages
        WHERE owner_jid = ?
          AND id NOT IN (
            SELECT id
            FROM assistant_messages
            WHERE owner_jid = ?
            ORDER BY created_at DESC, id DESC
            LIMIT ?
          )
      `)
      .run(ownerJid, ownerJid, keepLatest).changes;
  }
}

export class SqliteProcessedMessageRepository implements ProcessedMessageRepository {
  public constructor(private readonly database: Database.Database) {}

  public claim(message: NewProcessedMessage): boolean {
    const result = this.database
      .prepare(`
        INSERT INTO processed_messages (
          message_key, message_id, sender_jid, command_text, received_at, status, updated_at
        ) VALUES (?, ?, ?, ?, ?, 'RECEIVED', ?)
        ON CONFLICT DO NOTHING
      `)
      .run(
        message.messageKey,
        message.messageId,
        message.senderJid,
        message.commandText,
        message.receivedAt,
        message.receivedAt,
      );
    return result.changes === 1;
  }

  public find(messageKey: string): ProcessedMessage | undefined {
    const row = this.database
      .prepare('SELECT * FROM processed_messages WHERE message_key = ?')
      .get(messageKey) as ProcessedMessageRow | undefined;
    return row === undefined ? undefined : mapProcessedMessage(row);
  }

  public saveResponse(messageKey: string, responseText: string, now: string): ProcessedMessage {
    this.database
      .prepare(`
        UPDATE processed_messages
        SET status = 'RESPONSE_READY', response_text = ?, last_error = NULL, updated_at = ?
        WHERE message_key = ? AND status IN ('RECEIVED', 'FAILED')
      `)
      .run(responseText, now, messageKey);
    return this.require(messageKey);
  }

  public markSent(messageKey: string, now: string): ProcessedMessage {
    this.database
      .prepare(`
        UPDATE processed_messages
        SET status = 'SENT', sent_at = ?, last_error = NULL, updated_at = ?
        WHERE message_key = ? AND response_text IS NOT NULL
      `)
      .run(now, now, messageKey);
    return this.require(messageKey);
  }

  public markIgnored(messageKey: string, now: string): ProcessedMessage {
    this.database
      .prepare(`
        UPDATE processed_messages
        SET status = 'IGNORED', updated_at = ?
        WHERE message_key = ? AND status = 'RECEIVED'
      `)
      .run(now, messageKey);
    return this.require(messageKey);
  }

  public markFailed(messageKey: string, error: string, now: string): ProcessedMessage {
    this.database
      .prepare(`
        UPDATE processed_messages
        SET status = 'FAILED', last_error = ?, updated_at = ?
        WHERE message_key = ? AND status = 'RECEIVED'
      `)
      .run(error, now, messageKey);
    return this.require(messageKey);
  }

  public recordSendFailure(messageKey: string, error: string, now: string): ProcessedMessage {
    this.database
      .prepare(`
        UPDATE processed_messages
        SET last_error = ?, updated_at = ?
        WHERE message_key = ? AND status = 'RESPONSE_READY'
      `)
      .run(error, now, messageKey);
    return this.require(messageKey);
  }

  public listReady(limit: number): ProcessedMessage[] {
    if (!Number.isSafeInteger(limit) || limit <= 0) {
      throw new RangeError('Pending response limit must be a positive safe integer');
    }
    const rows = this.database
      .prepare(`
        SELECT *
        FROM processed_messages
        WHERE status = 'RESPONSE_READY' AND response_text IS NOT NULL
        ORDER BY updated_at, message_key
        LIMIT ?
      `)
      .all(limit) as ProcessedMessageRow[];
    return rows.map(mapProcessedMessage);
  }

  private require(messageKey: string): ProcessedMessage {
    const message = this.find(messageKey);
    if (message === undefined) {
      throw new Error(`Processed message ${messageKey} does not exist`);
    }
    return message;
  }
}

export class SqliteOwnerPreferenceRepository implements OwnerPreferenceRepository {
  public constructor(private readonly database: Database.Database) {}

  public save(input: SaveOwnerPreference): { readonly preference: OwnerPreference; readonly changed: boolean } {
    const existing = this.findByNormalizedText(input.ownerJid, input.normalizedText);
    if (existing !== undefined && (existing.status === 'APPROVED' || existing.status === input.status)) {
      return { preference: existing, changed: false };
    }
    if (existing !== undefined) {
      this.database.prepare(`
        UPDATE owner_preferences
        SET preference_text = ?, source_kind = ?, status = ?, source_message_id = ?, updated_at = ?
        WHERE id = ? AND owner_jid = ?
      `).run(
        input.preferenceText,
        input.sourceKind,
        input.status,
        input.sourceMessageId ?? null,
        input.now,
        existing.id,
        input.ownerJid,
      );
      return { preference: this.require(input.ownerJid, existing.id), changed: true };
    }
    const result = this.database.prepare(`
      INSERT INTO owner_preferences (
        owner_jid, normalized_text, preference_text, source_kind, status,
        source_message_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      input.ownerJid,
      input.normalizedText,
      input.preferenceText,
      input.sourceKind,
      input.status,
      input.sourceMessageId ?? null,
      input.now,
      input.now,
    );
    return { preference: this.require(input.ownerJid, asInsertedId(result)), changed: true };
  }

  public find(ownerJid: string, id: number): OwnerPreference | undefined {
    const row = this.database.prepare(
      'SELECT * FROM owner_preferences WHERE owner_jid = ? AND id = ?',
    ).get(ownerJid, id) as OwnerPreferenceRow | undefined;
    return row === undefined ? undefined : mapOwnerPreference(row);
  }

  public findByNormalizedText(ownerJid: string, normalizedText: string): OwnerPreference | undefined {
    const row = this.database.prepare(
      'SELECT * FROM owner_preferences WHERE owner_jid = ? AND normalized_text = ?',
    ).get(ownerJid, normalizedText) as OwnerPreferenceRow | undefined;
    return row === undefined ? undefined : mapOwnerPreference(row);
  }

  public latestPending(ownerJid: string): OwnerPreference | undefined {
    const row = this.database.prepare(`
      SELECT * FROM owner_preferences
      WHERE owner_jid = ? AND status = 'PENDING'
      ORDER BY updated_at DESC, id DESC LIMIT 1
    `).get(ownerJid) as OwnerPreferenceRow | undefined;
    return row === undefined ? undefined : mapOwnerPreference(row);
  }

  public list(ownerJid: string, status: OwnerPreferenceStatus, limit: number): OwnerPreference[] {
    if (!Number.isSafeInteger(limit) || limit <= 0) {
      throw new RangeError('Owner preference limit must be a positive safe integer');
    }
    const rows = this.database.prepare(`
      SELECT * FROM owner_preferences
      WHERE owner_jid = ? AND status = ?
      ORDER BY updated_at DESC, id DESC LIMIT ?
    `).all(ownerJid, status, limit) as OwnerPreferenceRow[];
    return rows.map(mapOwnerPreference);
  }

  public setStatus(
    ownerJid: string,
    id: number,
    status: OwnerPreferenceStatus,
    now: string,
  ): OwnerPreference | undefined {
    const result = this.database.prepare(`
      UPDATE owner_preferences SET status = ?, updated_at = ?
      WHERE owner_jid = ? AND id = ?
    `).run(status, now, ownerJid, id);
    return result.changes === 0 ? undefined : this.require(ownerJid, id);
  }

  public counts(ownerJid: string): Readonly<Record<OwnerPreferenceStatus, number>> {
    const rows = this.database.prepare(`
      SELECT status, count(*) AS count FROM owner_preferences
      WHERE owner_jid = ? GROUP BY status
    `).all(ownerJid) as Array<{ readonly status: OwnerPreferenceStatus; readonly count: number }>;
    const result: Record<OwnerPreferenceStatus, number> = {
      PENDING: 0,
      APPROVED: 0,
      REJECTED: 0,
      FORGOTTEN: 0,
    };
    for (const row of rows) result[row.status] = row.count;
    return result;
  }

  public latestUpdatedAt(ownerJid: string): string | undefined {
    const value = this.database.prepare(`
      SELECT updated_at FROM owner_preferences
      WHERE owner_jid = ? ORDER BY updated_at DESC, id DESC LIMIT 1
    `).pluck().get(ownerJid) as string | undefined;
    return value;
  }

  private require(ownerJid: string, id: number): OwnerPreference {
    const result = this.find(ownerJid, id);
    if (result === undefined) throw new Error(`Owner preference ${id} does not exist`);
    return result;
  }
}

export class SqliteUnitOfWork implements UnitOfWork {
  public constructor(private readonly database: Database.Database) {}

  public transaction<T>(operation: () => T): T {
    return this.database.transaction(operation)();
  }
}

export function createSqliteRepositories(database: Database.Database): Repositories {
  return {
    holdings: new SqliteHoldingRepository(database),
    cashState: new SqliteCashStateRepository(database),
    marketSnapshots: new SqliteMarketSnapshotRepository(database),
    stockSnapshots: new SqliteStockSnapshotRepository(database),
    predictions: new SqlitePredictionRepository(database),
    predictionReviews: new SqlitePredictionReviewRepository(database),
    tradeJournal: new SqliteTradeJournalRepository(database),
    assistantState: new SqliteAssistantStateRepository(database),
    assistantMessages: new SqliteAssistantMessageRepository(database),
    processedMessages: new SqliteProcessedMessageRepository(database),
    ownerPreferences: new SqliteOwnerPreferenceRepository(database),
    unitOfWork: new SqliteUnitOfWork(database),
  };
}

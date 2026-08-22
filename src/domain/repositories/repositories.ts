import type {
  AssistantMessage,
  AssistantState,
  CashState,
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
  OwnerPreferenceStatus,
  PredictionResult,
  PredictionReview,
  ProcessedMessage,
  StockSnapshot,
  SaveOwnerPreference,
  TradeJournalEntry,
} from '../types';

export interface HoldingRepository {
  list(): Holding[];
  find(symbol: string): Holding | undefined;
  save(symbol: string, quantity: number, averagePrice: number, now: string): Holding;
  remove(symbol: string): boolean;
}

export interface CashStateRepository {
  get(): CashState;
  setCashBalance(amount: number, now: string): CashState;
  setBuyingPower(amount: number, now: string): CashState;
}

export interface MarketSnapshotRepository {
  add(snapshot: NewMarketSnapshot): MarketSnapshot;
  latest(sessionDate?: string): MarketSnapshot | undefined;
}

export interface StockSnapshotRepository {
  add(snapshot: NewStockSnapshot): StockSnapshot;
  latestIntraday(symbol: string, sessionDate?: string): StockSnapshot | undefined;
  listLatestIntraday(sessionDate?: string): StockSnapshot[];
  previousPositiveVolumes(symbol: string, beforeSnapshotId: number, limit: number): number[];
  latestClose(symbol: string, sessionDate: string): StockSnapshot | undefined;
}

export interface PredictionRepository {
  add(prediction: NewPrediction): PredictionResult;
  latestForSymbolAndSession(symbol: string, sessionDate: string): PredictionResult | undefined;
  latestPerSymbolForSession(sessionDate: string): PredictionResult[];
  listForSession(sessionDate: string): PredictionResult[];
}

export interface PredictionReviewRepository {
  add(review: NewPredictionReview): PredictionReview;
  findByPredictionId(predictionId: number): PredictionReview | undefined;
  listForSession(sessionDate: string): PredictionReview[];
}

export interface TradeJournalRepository {
  add(entry: NewTradeJournalEntry): TradeJournalEntry;
  list(): TradeJournalEntry[];
}

export interface UnitOfWork {
  transaction<T>(operation: () => T): T;
}

export interface AssistantStateRepository {
  getOrCreate(ownerJid: string, now: string): AssistantState;
  setStockModeActive(ownerJid: string, active: boolean, now: string): AssistantState;
  setOwnerPersona(ownerJid: string, persona: OwnerPersona, now: string): AssistantState;
}

export interface AssistantMessageRepository {
  add(message: NewAssistantMessage): AssistantMessage;
  listRecent(ownerJid: string, limit: number): AssistantMessage[];
  clear(ownerJid: string): number;
  prune(ownerJid: string, keepLatest: number): number;
}

export interface ProcessedMessageRepository {
  claim(message: NewProcessedMessage): boolean;
  find(messageKey: string): ProcessedMessage | undefined;
  saveResponse(messageKey: string, responseText: string, now: string): ProcessedMessage;
  markSent(messageKey: string, now: string): ProcessedMessage;
  markIgnored(messageKey: string, now: string): ProcessedMessage;
  markFailed(messageKey: string, error: string, now: string): ProcessedMessage;
  recordSendFailure(messageKey: string, error: string, now: string): ProcessedMessage;
  listReady(limit: number): ProcessedMessage[];
}

export interface OwnerPreferenceRepository {
  save(input: SaveOwnerPreference): { readonly preference: OwnerPreference; readonly changed: boolean };
  find(ownerJid: string, id: number): OwnerPreference | undefined;
  findByNormalizedText(ownerJid: string, normalizedText: string): OwnerPreference | undefined;
  latestPending(ownerJid: string): OwnerPreference | undefined;
  list(ownerJid: string, status: OwnerPreferenceStatus, limit: number): OwnerPreference[];
  setStatus(
    ownerJid: string,
    id: number,
    status: OwnerPreferenceStatus,
    now: string,
  ): OwnerPreference | undefined;
  counts(ownerJid: string): Readonly<Record<OwnerPreferenceStatus, number>>;
  latestUpdatedAt(ownerJid: string): string | undefined;
}

export interface Repositories {
  readonly holdings: HoldingRepository;
  readonly cashState: CashStateRepository;
  readonly marketSnapshots: MarketSnapshotRepository;
  readonly stockSnapshots: StockSnapshotRepository;
  readonly predictions: PredictionRepository;
  readonly predictionReviews: PredictionReviewRepository;
  readonly tradeJournal: TradeJournalRepository;
  readonly assistantState: AssistantStateRepository;
  readonly assistantMessages: AssistantMessageRepository;
  readonly processedMessages: ProcessedMessageRepository;
  readonly ownerPreferences: OwnerPreferenceRepository;
  readonly unitOfWork: UnitOfWork;
}

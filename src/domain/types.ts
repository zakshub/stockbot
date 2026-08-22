export type Direction = 'UP' | 'DOWN' | 'SIDEWAYS';

export type Action = 'BUY' | 'SELL' | 'HOLD' | 'WATCH';

export type SnapshotType = 'INTRADAY' | 'CLOSE';

export type PredictionFactor =
  | 'MARKET_TREND'
  | 'INTRADAY_POSITION'
  | 'PRICE_VS_AVERAGE'
  | 'BID_ASK_PRESSURE'
  | 'VOLUME';

export interface Holding {
  readonly symbol: string;
  readonly quantity: number;
  readonly averagePrice: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CashState {
  readonly cashBalance: number;
  readonly buyingPower: number;
  readonly updatedAt: string;
}

export interface StockSnapshot {
  readonly id: number;
  readonly symbol: string;
  readonly snapshotType: SnapshotType;
  readonly sessionDate: string;
  readonly recordedAt: string;
  readonly price: number;
  readonly low?: number;
  readonly high?: number;
  readonly volume?: number;
  readonly bidVolume?: number;
  readonly askVolume?: number;
}

export interface NewStockSnapshot {
  readonly symbol: string;
  readonly snapshotType: SnapshotType;
  readonly sessionDate: string;
  readonly recordedAt: string;
  readonly price: number;
  readonly low?: number;
  readonly high?: number;
  readonly volume?: number;
  readonly bidVolume?: number;
  readonly askVolume?: number;
}

export interface MarketSnapshot {
  readonly id: number;
  readonly sessionDate: string;
  readonly recordedAt: string;
  readonly indexValue?: number;
  readonly changePercent?: number;
  readonly trend?: Direction;
}

export interface NewMarketSnapshot {
  readonly sessionDate: string;
  readonly recordedAt: string;
  readonly indexValue?: number;
  readonly changePercent?: number;
  readonly trend?: Direction;
}

export interface PredictionReason {
  readonly factor: PredictionFactor;
  readonly available: boolean;
  readonly contribution: number;
  readonly explanation: string;
}

export interface PredictionEvaluation {
  readonly direction: Direction;
  readonly score: number;
  readonly probability: number;
  readonly modelVersion: string;
  readonly reasoning: readonly PredictionReason[];
}

export interface PredictionResult extends PredictionEvaluation {
  readonly id: number;
  readonly symbol: string;
  readonly sessionDate: string;
  readonly stockSnapshotId: number;
  readonly marketSnapshotId?: number;
  readonly referencePrice: number;
  readonly createdAt: string;
}

export interface NewPrediction extends PredictionEvaluation {
  readonly symbol: string;
  readonly sessionDate: string;
  readonly stockSnapshotId: number;
  readonly marketSnapshotId?: number;
  readonly referencePrice: number;
  readonly createdAt: string;
}

export interface PredictionReview {
  readonly id: number;
  readonly predictionId: number;
  readonly sessionDate: string;
  readonly actualClose: number;
  readonly actualDirection: Direction;
  readonly isCorrect: boolean;
  readonly changePercent: number;
  readonly reviewedAt: string;
}

export interface NewPredictionReview {
  readonly predictionId: number;
  readonly sessionDate: string;
  readonly actualClose: number;
  readonly actualDirection: Direction;
  readonly isCorrect: boolean;
  readonly changePercent: number;
  readonly reviewedAt: string;
}

export interface TradeJournalEntry {
  readonly id: number;
  readonly symbol: string;
  readonly action: 'ADJUSTMENT';
  readonly quantityDelta: number;
  readonly previousQuantity: number;
  readonly newQuantity: number;
  readonly previousAveragePrice?: number;
  readonly newAveragePrice?: number;
  readonly note: string;
  readonly createdAt: string;
}

export interface NewTradeJournalEntry {
  readonly symbol: string;
  readonly action: 'ADJUSTMENT';
  readonly quantityDelta: number;
  readonly previousQuantity: number;
  readonly newQuantity: number;
  readonly previousAveragePrice?: number;
  readonly newAveragePrice?: number;
  readonly note: string;
  readonly createdAt: string;
}

export interface IncomingTextMessage {
  readonly senderId: string;
  readonly text: string;
  readonly messageId?: string;
  readonly receivedAt?: string;
}

export type OwnerPersona = 'SABEEN' | 'FURQAN';

export interface AssistantState {
  readonly ownerJid: string;
  readonly stockModeActive: boolean;
  readonly ownerPersona: OwnerPersona;
  readonly updatedAt: string;
}

export type AssistantMessageRole = 'user' | 'assistant';

export interface AssistantMessage {
  readonly id: number;
  readonly ownerJid: string;
  readonly role: AssistantMessageRole;
  readonly content: string;
  readonly createdAt: string;
}

export interface NewAssistantMessage {
  readonly ownerJid: string;
  readonly role: AssistantMessageRole;
  readonly content: string;
  readonly createdAt: string;
}

export type ProcessedMessageStatus =
  | 'RECEIVED'
  | 'RESPONSE_READY'
  | 'SENT'
  | 'IGNORED'
  | 'FAILED';

export interface ProcessedMessage {
  readonly messageKey: string;
  readonly messageId: string;
  readonly senderJid: string;
  readonly commandText: string;
  readonly receivedAt: string;
  readonly status: ProcessedMessageStatus;
  readonly responseText?: string;
  readonly lastError?: string;
  readonly sentAt?: string;
  readonly updatedAt: string;
}

export interface NewProcessedMessage {
  readonly messageKey: string;
  readonly messageId: string;
  readonly senderJid: string;
  readonly commandText: string;
  readonly receivedAt: string;
}

export type OwnerPreferenceStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'FORGOTTEN';
export type OwnerPreferenceSourceKind = 'AUTO' | 'EXPLICIT';

export interface OwnerPreference {
  readonly id: number;
  readonly ownerJid: string;
  readonly normalizedText: string;
  readonly preferenceText: string;
  readonly sourceKind: OwnerPreferenceSourceKind;
  readonly status: OwnerPreferenceStatus;
  readonly sourceMessageId?: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface SaveOwnerPreference {
  readonly ownerJid: string;
  readonly normalizedText: string;
  readonly preferenceText: string;
  readonly sourceKind: OwnerPreferenceSourceKind;
  readonly status: 'PENDING' | 'APPROVED';
  readonly sourceMessageId?: string;
  readonly now: string;
}

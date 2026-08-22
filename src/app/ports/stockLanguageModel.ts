export interface StockConversationTurn {
  readonly role: 'user' | 'assistant';
  readonly content: string;
}

export interface ConversationImage {
  readonly data: Uint8Array;
  readonly mimeType: 'image/jpeg' | 'image/png';
}

export type ConversationMode = 'SABEEN' | 'FURQAN' | 'PUBLIC' | 'STOCK';

export interface StockConversationRequest {
  readonly ownerJid: string;
  readonly mode: ConversationMode;
  readonly portfolioContext?: string;
  readonly history: readonly StockConversationTurn[];
  readonly images?: readonly ConversationImage[];
  readonly reviewerNotes?: string;
  readonly approvedPreferences?: readonly string[];
}

export interface StockLanguageModel {
  respond(request: StockConversationRequest): Promise<string>;
}

export interface StockConversationTurn {
  readonly role: 'user' | 'assistant';
  readonly content: string;
}

export type ConversationMode = 'NORMAL' | 'STOCK';

export interface StockConversationRequest {
  readonly ownerJid: string;
  readonly mode: ConversationMode;
  readonly portfolioContext?: string;
  readonly history: readonly StockConversationTurn[];
}

export interface StockLanguageModel {
  respond(request: StockConversationRequest): Promise<string>;
}

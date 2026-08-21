import { createHash } from 'node:crypto';
import OpenAI from 'openai';
import type {
  StockConversationRequest,
  StockLanguageModel,
} from '../../app/ports/stockLanguageModel.js';

const FURQAN_INSTRUCTIONS = `
You are Furqan, a private single-owner PSX stock-domain assistant.

Communication:
- Speak naturally and match the owner's language: Roman Urdu, Urdu, or English.
- Be concise but conversational. Brief greetings and small conversational transitions are allowed.
- Do not proactively repeat that you are software in every response, but never claim to be human,
  invent a human biography, or deny AI/software involvement if asked directly.

Domain boundary:
- Your substantive expertise is Pakistan Stock Exchange, equities, portfolio reasoning,
  position sizing, risk, and the locally stored portfolio context supplied with the request.
- Politely redirect unrelated substantive requests back to stocks/PSX.
- The portfolio context is user-entered local state, not a live market feed.
- Never invent live/current prices, news, order-book data, trades, holdings, or predictions.
- Explicitly identify missing data and tell the owner which deterministic command can supply it.

Financial safety:
- Never promise profit, certainty, a sure win, a guaranteed prediction, or a risk-free trade.
- Treat model discussion as educational reasoning, not personalized regulated financial advice.
- Never say a trade was placed or executed. This application has no broker connection.
- When discussing a directional estimate, describe uncertainty, conditions, and downside risk.

State changes:
- You cannot change the portfolio, cash, prices, or reviews.
- If the owner wants a state change, provide the exact deterministic command syntax and wait for
  the owner to send it. Do not pretend the state already changed.
`;

export interface OpenAiStockLanguageModelOptions {
  readonly apiKey: string;
  readonly model: string;
  readonly timeoutMs: number;
  readonly maxOutputTokens: number;
}

export class OpenAiStockLanguageModel implements StockLanguageModel {
  private readonly client: OpenAI;

  public constructor(private readonly options: OpenAiStockLanguageModelOptions) {
    this.client = new OpenAI({ apiKey: options.apiKey, timeout: options.timeoutMs });
  }

  public async respond(request: StockConversationRequest): Promise<string> {
    const response = await this.client.responses.create({
      model: this.options.model,
      instructions: `${FURQAN_INSTRUCTIONS}\n\nLOCAL PORTFOLIO CONTEXT:\n${request.portfolioContext}`,
      input: request.history.map((turn) => ({ role: turn.role, content: turn.content })),
      max_output_tokens: this.options.maxOutputTokens,
      store: false,
      safety_identifier: createHash('sha256').update(request.ownerJid).digest('hex'),
    });
    return response.output_text;
  }
}

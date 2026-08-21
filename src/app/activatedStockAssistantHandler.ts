import { parseCommand } from './commands/index.js';
import type { StockLanguageModel } from './ports/stockLanguageModel.js';
import type { TextMessageHandler } from './ports/textMessageHandler.js';
import type { Repositories } from '../domain/repositories/repositories.js';
import type { IncomingTextMessage } from '../domain/types.js';
import type { Clock } from '../shared/clock.js';
import { toSessionDate, toUtcIso } from '../shared/date.js';
import { normalizeWhatsAppJid } from '../shared/whatsappIdentity.js';

const COMMAND_PREFIXES = new Set([
  'help',
  'portfolio',
  'cash',
  'buying',
  'update',
  'price',
  'predict',
  'buy',
  'sell',
  'close',
  'review',
]);

export interface ActivatedStockAssistantHandlerOptions {
  readonly ownerJid: string;
  readonly commandHandler: TextMessageHandler;
  readonly repositories: Repositories;
  readonly clock: Clock;
  readonly timeZone: string;
  readonly historyLimit: number;
  readonly languageModel?: StockLanguageModel;
}

function normalizePhrase(text: string): string {
  return text.trim().replace(/\s+/g, ' ').toLowerCase();
}

function looksLikeDeterministicCommand(text: string): boolean {
  const first = normalizePhrase(text).split(' ', 1)[0];
  return first !== undefined && COMMAND_PREFIXES.has(first);
}

export class ActivatedStockAssistantHandler implements TextMessageHandler {
  private readonly ownerJid: string;

  public constructor(private readonly options: ActivatedStockAssistantHandlerOptions) {
    this.ownerJid = normalizeWhatsAppJid(options.ownerJid);
    this.options.repositories.assistantState.getOrCreate(this.ownerJid, this.nowIso());
  }

  public async handle(message: IncomingTextMessage): Promise<string> {
    if (normalizeWhatsAppJid(message.senderId) !== this.ownerJid) {
      return '';
    }

    const phrase = normalizePhrase(message.text);
    if (phrase === 'active stock') {
      const state = this.options.repositories.assistantState.setStockModeActive(
        this.ownerJid,
        true,
        this.nowIso(),
      );
      return state.stockModeActive
        ? 'Stock mode active hai. Main Furqan hoon—portfolio command chala sakte hain ya PSX/stock sawal natural language mein pooch sakte hain.'
        : 'Stock mode activate nahi ho saka.';
    }

    if (phrase === 'deactive stock' || phrase === 'deactivate stock') {
      this.options.repositories.unitOfWork.transaction(() => {
        this.options.repositories.assistantState.setStockModeActive(
          this.ownerJid,
          false,
          this.nowIso(),
        );
        this.options.repositories.assistantMessages.clear(this.ownerJid);
      });
      return 'Stock mode off kar diya hai aur conversational history clear ho gayi hai.';
    }

    const state = this.options.repositories.assistantState.getOrCreate(
      this.ownerJid,
      this.nowIso(),
    );
    if (!state.stockModeActive) {
      return 'Stock mode inactive hai. Activate karne ke liye likhein: active stock';
    }

    const parsed = parseCommand(message.text);
    if (parsed.ok || looksLikeDeterministicCommand(message.text)) {
      return this.options.commandHandler.handle(message);
    }

    return this.respondConversationally(message.text);
  }

  private async respondConversationally(text: string): Promise<string> {
    const languageModel = this.options.languageModel;
    if (languageModel === undefined) {
      return 'Natural stock conversation ke liye OPENAI_API_KEY configure nahi hai. Filhal help likh kar deterministic commands use karein.';
    }

    const now = this.nowIso();
    this.options.repositories.assistantMessages.add({
      ownerJid: this.ownerJid,
      role: 'user',
      content: text.trim(),
      createdAt: now,
    });
    this.options.repositories.assistantMessages.prune(
      this.ownerJid,
      this.options.historyLimit,
    );

    try {
      const response = await languageModel.respond({
        ownerJid: this.ownerJid,
        portfolioContext: this.buildPortfolioContext(),
        history: this.options.repositories.assistantMessages
          .listRecent(this.ownerJid, this.options.historyLimit)
          .map((entry) => ({ role: entry.role, content: entry.content })),
      });
      const clean = response.trim();
      if (clean === '') {
        throw new Error('Language model returned empty text');
      }
      this.options.repositories.assistantMessages.add({
        ownerJid: this.ownerJid,
        role: 'assistant',
        content: clean,
        createdAt: this.nowIso(),
      });
      this.options.repositories.assistantMessages.prune(
        this.ownerJid,
        this.options.historyLimit,
      );
      return clean;
    } catch (error: unknown) {
      console.error(
        'Stock conversation request failed',
        error instanceof Error ? error.name : 'UnknownError',
      );
      return 'Abhi stock conversation service respond nahi kar rahi. Deterministic commands available hain; help likhein ya thori dair baad dobara try karein.';
    }
  }

  private buildPortfolioContext(): string {
    const sessionDate = toSessionDate(this.options.clock.now(), this.options.timeZone);
    const holdings = this.options.repositories.holdings.list();
    const prices = this.options.repositories.stockSnapshots.listLatestIntraday(sessionDate);
    const cash = this.options.repositories.cashState.get();
    const predictions = this.options.repositories.predictions.latestPerSymbolForSession(sessionDate);

    return JSON.stringify({
      contextGeneratedAtUtc: this.nowIso(),
      sessionDate,
      dataPolicy:
        'Local user-entered data only. No live market feed is connected; missing data must not be invented.',
      cash,
      holdings,
      latestCurrentSessionPrices: prices,
      latestCurrentSessionPredictions: predictions,
    });
  }

  private nowIso(): string {
    return toUtcIso(this.options.clock.now());
  }
}

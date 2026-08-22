import { parseCommand } from './commands/index.js';
import type {
  ConversationImage,
  ConversationMode,
  StockLanguageModel,
} from './ports/stockLanguageModel.js';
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
      const state = this.options.repositories.unitOfWork.transaction(() => {
        this.options.repositories.assistantMessages.clear(this.ownerJid);
        return this.options.repositories.assistantState.setStockModeActive(
          this.ownerJid,
          true,
          this.nowIso(),
        );
      });
      return state.stockModeActive
        ? 'Stock guru mode active hai. Ab sirf PSX, portfolio aur risk ki baat hogi—command chalao ya stock sawal poochho.'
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
      return 'Stock mode off hai. Normal Furqan mode wapas active hai aur purani conversational history clear ho gayi hai.';
    }

    const state = this.options.repositories.assistantState.getOrCreate(
      this.ownerJid,
      this.nowIso(),
    );
    const parsed = parseCommand(message.text);
    const deterministic = parsed.ok || looksLikeDeterministicCommand(message.text);
    if (!state.stockModeActive) {
      if (deterministic) {
        return 'Stock command chalane ke liye pehle likhein: active stock';
      }
      return this.respondConversationally(message.text, 'NORMAL');
    }

    if (deterministic) {
      return this.options.commandHandler.handle(message);
    }

    return this.respondConversationally(message.text, 'STOCK');
  }

  public async handleMediaConversation(
    message: IncomingTextMessage,
    conversationText: string,
    images: readonly ConversationImage[] = [],
  ): Promise<string> {
    if (normalizeWhatsAppJid(message.senderId) !== this.ownerJid) {
      return '';
    }
    const state = this.options.repositories.assistantState.getOrCreate(
      this.ownerJid,
      this.nowIso(),
    );
    return this.respondConversationally(
      conversationText,
      state.stockModeActive ? 'STOCK' : 'NORMAL',
      images,
    );
  }

  private async respondConversationally(
    text: string,
    mode: ConversationMode,
    images: readonly ConversationImage[] = [],
  ): Promise<string> {
    const languageModel = this.options.languageModel;
    if (languageModel === undefined) {
      return mode === 'STOCK'
        ? 'Natural stock conversation ke liye OpenAI API key configure nahi hai. Filhal help likh kar deterministic commands use karein.'
        : 'Normal conversation ke liye OpenAI API key configure nahi hai. Stock commands use karne hon to active stock likhein.';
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
        mode,
        ...(mode === 'STOCK' ? { portfolioContext: this.buildPortfolioContext() } : {}),
        ...(images.length === 0 ? {} : { images }),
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
        `${mode === 'STOCK' ? 'Stock' : 'Normal'} conversation request failed`,
        error instanceof Error ? error.name : 'UnknownError',
      );
      return mode === 'STOCK'
        ? 'Abhi stock conversation service respond nahi kar rahi. Deterministic commands available hain; help likhein ya thori dair baad dobara try karein.'
        : 'Abhi conversation service respond nahi kar rahi. Thori dair baad dobara try karein.';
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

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
  readonly publicName?: string;
  readonly stockActivationCommand?: string;
}

function normalizePhrase(text: string): string {
  return text.trim().replace(/\s+/g, ' ').toLowerCase();
}

function looksLikeDeterministicCommand(text: string): boolean {
  const first = normalizePhrase(text).split(' ', 1)[0];
  return first !== undefined && COMMAND_PREFIXES.has(first);
}

const STOCK_TOPIC_PATTERN = /(?:\b(?:psx|kse|stock|stocks|share|shares|portfolio|trading|broker|dividend|equity|equities|buy|sell|market|profit|loss|invest|investment|efert|engroh|kel|luck|mari|ogdc|pael)\b|اسٹاک|سٹاک|شیئر|حصص|پی\s*ایس\s*ایکس|مارکیٹ|خرید|فروخت|منافع|سرمایہ)/i;
const IDENTITY_QUESTION_PATTERN = /(?:\b(?:what(?:'s|\s+is)\s+your\s+name|who\s+are\s+you|which\s+(?:ai|model|provider)|are\s+you\s+(?:chatgpt|grok)|tumhara\s+naam|aap\s+ka\s+naam|ap\s+ka\s+naam|tum\s+kaun\s+ho|aap\s+kaun\s+ho)\b|آپ\s+کا\s+نام|تمہارا\s+نام|آپ\s+کون\s+ہیں|تم\s+کون\s+ہو)/i;
const INTERNAL_PROVIDER_PATTERN = /\b(?:openai|chatgpt|xai|grok|gpt[-\s]?[\w.-]*)\b/gi;

function hideInternalProviderNames(text: string, publicName: string): string {
  return text.replace(INTERNAL_PROVIDER_PATTERN, publicName);
}

export class ActivatedStockAssistantHandler implements TextMessageHandler {
  private readonly ownerJid: string;
  private readonly publicName: string;
  private readonly stockActivationCommand: string;

  public constructor(private readonly options: ActivatedStockAssistantHandlerOptions) {
    this.ownerJid = normalizeWhatsAppJid(options.ownerJid);
    this.publicName = options.publicName ?? 'Furqan';
    this.stockActivationCommand = normalizePhrase(
      options.stockActivationCommand ?? 'init stock',
    );
    this.options.repositories.assistantState.getOrCreate(this.ownerJid, this.nowIso());
  }

  public async handle(message: IncomingTextMessage): Promise<string> {
    if (normalizeWhatsAppJid(message.senderId) !== this.ownerJid) {
      return '';
    }

    const phrase = normalizePhrase(message.text);
    if (phrase === this.stockActivationCommand) {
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

    if (IDENTITY_QUESTION_PATTERN.test(message.text)) {
      return this.publicName;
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
      if (deterministic || STOCK_TOPIC_PATTERN.test(message.text)) {
        return `Is topic ke liye pehle likhein: ${this.stockActivationCommand}`;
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
        ? 'Natural stock conversation service configure nahi hai. Filhal help likh kar deterministic commands use karein.'
        : `Normal conversation service configure nahi hai. Restricted topic access ke liye ${this.stockActivationCommand} likhein.`;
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
      const clean = hideInternalProviderNames(response.trim(), this.publicName);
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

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
  readonly publicRepliesEnabled?: boolean;
  readonly publicMaximumMessagesPerMinute?: number;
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
const OWNER_PERSONA_COMMANDS = new Set(['init sabeen', 'init furqan']);

function hideInternalProviderNames(text: string, publicName: string): string {
  return text.replace(INTERNAL_PROVIDER_PATTERN, publicName);
}

export class ActivatedStockAssistantHandler implements TextMessageHandler {
  private readonly ownerJid: string;
  private readonly publicName: string;
  private readonly stockActivationCommand: string;
  private readonly publicRateWindows = new Map<string, { readonly startedAt: number; readonly count: number }>();

  public constructor(private readonly options: ActivatedStockAssistantHandlerOptions) {
    this.ownerJid = normalizeWhatsAppJid(options.ownerJid);
    this.publicName = options.publicName ?? 'Furqan';
    this.stockActivationCommand = normalizePhrase(
      options.stockActivationCommand ?? 'init stock',
    );
    this.options.repositories.assistantState.getOrCreate(this.ownerJid, this.nowIso());
  }

  public async handle(message: IncomingTextMessage): Promise<string> {
    const senderJid = normalizeWhatsAppJid(message.senderId);
    const isOwner = senderJid === this.ownerJid;
    const phrase = normalizePhrase(message.text);
    if (!isOwner) {
      if (this.options.publicRepliesEnabled !== true) return '';
      if (
        phrase.startsWith('init ') ||
        phrase === 'deactive stock' ||
        phrase === 'deactivate stock' ||
        looksLikeDeterministicCommand(message.text) ||
        STOCK_TOPIC_PATTERN.test(message.text)
      ) {
        return 'Ye command ya topic is number ke liye available nahi hai.';
      }
      if (IDENTITY_QUESTION_PATTERN.test(message.text)) return this.publicName;
      if (!this.allowPublicModelRequest(senderJid)) {
        return 'Message limit reach ho gayi hai. Ek minute baad dobara try karein.';
      }
      return this.respondConversationally(message.text, 'PUBLIC', senderJid, this.publicName);
    }

    if (OWNER_PERSONA_COMMANDS.has(phrase)) {
      const persona = phrase === 'init sabeen' ? 'SABEEN' : 'FURQAN';
      this.options.repositories.unitOfWork.transaction(() => {
        this.options.repositories.assistantState.setOwnerPersona(
          this.ownerJid,
          persona,
          this.nowIso(),
        );
        this.options.repositories.assistantMessages.clear(this.ownerJid);
      });
      return persona === 'SABEEN'
        ? 'Sabeen mode active hai.'
        : 'Furqan mode active hai.';
    }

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

    if (phrase === 'deactive stock' || phrase === 'deactivate stock') {
      const state = this.options.repositories.unitOfWork.transaction(() => {
        const updated = this.options.repositories.assistantState.setStockModeActive(
          this.ownerJid,
          false,
          this.nowIso(),
        );
        this.options.repositories.assistantMessages.clear(this.ownerJid);
        return updated;
      });
      return `Stock mode off hai. ${state.ownerPersona === 'SABEEN' ? 'Sabeen' : 'Furqan'} mode wapas active hai.`;
    }

    const state = this.options.repositories.assistantState.getOrCreate(
      this.ownerJid,
      this.nowIso(),
    );
    const ownerPublicName = state.stockModeActive || state.ownerPersona === 'FURQAN'
      ? this.publicName
      : 'Sabeen';
    if (IDENTITY_QUESTION_PATTERN.test(message.text)) {
      return ownerPublicName === 'Sabeen'
        ? 'Sabeen — Pakistani Punjabi nerd, mid-twenties.'
        : ownerPublicName;
    }
    const parsed = parseCommand(message.text);
    const deterministic = parsed.ok || looksLikeDeterministicCommand(message.text);
    if (!state.stockModeActive) {
      if (deterministic || STOCK_TOPIC_PATTERN.test(message.text)) {
        return `Is topic ke liye pehle likhein: ${this.stockActivationCommand}`;
      }
      return this.respondConversationally(
        message.text,
        state.ownerPersona === 'SABEEN' ? 'SABEEN' : 'FURQAN',
        this.ownerJid,
        ownerPublicName,
      );
    }

    if (deterministic) {
      return this.options.commandHandler.handle(message);
    }

    return this.respondConversationally(
      message.text,
      'STOCK',
      this.ownerJid,
      this.publicName,
    );
  }

  public async handleMediaConversation(
    message: IncomingTextMessage,
    conversationText: string,
    images: readonly ConversationImage[] = [],
  ): Promise<string> {
    const senderJid = normalizeWhatsAppJid(message.senderId);
    if (senderJid !== this.ownerJid) {
      return this.options.publicRepliesEnabled === true ? 'Please send a text message.' : '';
    }
    const state = this.options.repositories.assistantState.getOrCreate(
      this.ownerJid,
      this.nowIso(),
    );
    return this.respondConversationally(
      conversationText,
      state.stockModeActive
        ? 'STOCK'
        : state.ownerPersona === 'SABEEN'
          ? 'SABEEN'
          : 'FURQAN',
      this.ownerJid,
      state.stockModeActive || state.ownerPersona === 'FURQAN' ? this.publicName : 'Sabeen',
      images,
    );
  }

  private async respondConversationally(
    text: string,
    mode: ConversationMode,
    sessionJid: string,
    activePublicName: string,
    images: readonly ConversationImage[] = [],
  ): Promise<string> {
    const languageModel = this.options.languageModel;
    if (languageModel === undefined) {
      return mode === 'STOCK'
        ? 'Natural stock conversation service configure nahi hai. Filhal help likh kar deterministic commands use karein.'
        : 'Abhi conversation service configure nahi hai.';
    }

    const now = this.nowIso();
    this.options.repositories.assistantMessages.add({
      ownerJid: sessionJid,
      role: 'user',
      content: text.trim(),
      createdAt: now,
    });
    this.options.repositories.assistantMessages.prune(
      sessionJid,
      this.options.historyLimit,
    );

    try {
      const response = await languageModel.respond({
        ownerJid: sessionJid,
        mode,
        ...(mode === 'STOCK' ? { portfolioContext: this.buildPortfolioContext() } : {}),
        ...(images.length === 0 ? {} : { images }),
        history: this.options.repositories.assistantMessages
          .listRecent(sessionJid, this.options.historyLimit)
          .map((entry) => ({ role: entry.role, content: entry.content })),
      });
      const clean = hideInternalProviderNames(response.trim(), activePublicName);
      if (clean === '') {
        throw new Error('Language model returned empty text');
      }
      this.options.repositories.assistantMessages.add({
        ownerJid: sessionJid,
        role: 'assistant',
        content: clean,
        createdAt: this.nowIso(),
      });
      this.options.repositories.assistantMessages.prune(
        sessionJid,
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

  private allowPublicModelRequest(senderJid: string): boolean {
    const maximum = this.options.publicMaximumMessagesPerMinute ?? 6;
    const now = this.options.clock.now().getTime();
    const current = this.publicRateWindows.get(senderJid);
    if (current === undefined || now - current.startedAt >= 60_000) {
      this.publicRateWindows.set(senderJid, { startedAt: now, count: 1 });
      return true;
    }
    if (current.count >= maximum) return false;
    this.publicRateWindows.set(senderJid, { startedAt: current.startedAt, count: current.count + 1 });
    return true;
  }

  private nowIso(): string {
    return toUtcIso(this.options.clock.now());
  }
}

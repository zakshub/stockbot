import { SignalBotCommandHandler } from './signalBotCommandHandler.js';
import { ActivatedStockAssistantHandler } from './activatedStockAssistantHandler.js';
import type { TextMessageHandler } from './ports/textMessageHandler.js';
import type { AppConfig } from '../config/config.js';
import { createDatabaseContext, type DatabaseContext } from '../database/index.js';
import { SystemClock, type Clock } from '../shared/clock.js';
import { OpenAiStockLanguageModel } from '../infrastructure/openai/openAiStockLanguageModel.js';
import { phoneNumberToJid } from '../shared/whatsappIdentity.js';

export interface SignalBotApplication {
  readonly handler: TextMessageHandler;
  readonly whatsAppHandler: TextMessageHandler;
  readonly database: DatabaseContext;
  close(): void;
}

export function createApplication(config: AppConfig, clock: Clock = new SystemClock()): SignalBotApplication {
  const database = createDatabaseContext(config.databasePath);
  const handler = new SignalBotCommandHandler({
    repositories: database,
    clock,
    timeZone: config.timeZone,
  });
  const primaryOwner = config.whatsappAllowedNumbers[0];
  if (primaryOwner === undefined) {
    database.close();
    throw new Error('At least one WhatsApp owner number must be configured');
  }
  const ownerJid = phoneNumberToJid(primaryOwner);
  const languageModel =
    config.openAiApiKey === undefined
      ? undefined
      : new OpenAiStockLanguageModel({
          apiKey: config.openAiApiKey,
          model: config.openAiModel,
          timeoutMs: config.openAiTimeoutMs,
          maxOutputTokens: config.openAiMaxOutputTokens,
        });
  const whatsAppHandler = new ActivatedStockAssistantHandler({
    ownerJid,
    commandHandler: handler,
    repositories: database,
    clock,
    timeZone: config.timeZone,
    historyLimit: config.assistantHistoryLimit,
    ...(languageModel === undefined ? {} : { languageModel }),
  });

  return {
    handler,
    whatsAppHandler,
    database,
    close: () => database.close(),
  };
}

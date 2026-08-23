import { readFileSync } from 'node:fs';
import { SignalBotCommandHandler } from './signalBotCommandHandler.js';
import { ActivatedStockAssistantHandler } from './activatedStockAssistantHandler.js';
import type { TextMessageHandler } from './ports/textMessageHandler.js';
import type { WhatsAppMessageHandler } from './ports/whatsAppMessageHandler.js';
import type { AppConfig } from '../config/config.js';
import { createDatabaseContext, type DatabaseContext } from '../database/index.js';
import { SystemClock, type Clock } from '../shared/clock.js';
import { OpenAiStockLanguageModel } from '../infrastructure/openai/openAiStockLanguageModel.js';
import { OpenAiMediaService } from '../infrastructure/openai/openAiMediaService.js';
import { XAiLanguageModel } from '../infrastructure/xai/xAiLanguageModel.js';
import { RoutedLanguageModel } from '../infrastructure/ai/routedLanguageModel.js';
import { FfmpegVideoPreprocessor } from '../infrastructure/media/ffmpegVideoPreprocessor.js';
import { FurqanWhatsAppHandler } from './furqanWhatsAppHandler.js';
import { phoneNumberToJid } from '../shared/whatsappIdentity.js';
import { SabeenProfileStore } from '../infrastructure/personality/sabeenProfileStore.js';

export interface SignalBotApplication {
  readonly handler: TextMessageHandler;
  readonly whatsAppHandler: WhatsAppMessageHandler;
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
  const sabeenRuntimeProfile = readFileSync(config.sabeenPersonalityPath, 'utf8').trim();
  if (sabeenRuntimeProfile === '') {
    database.close();
    throw new Error('Sabeen personality profile is empty');
  }
  const sabeenProfileStore = new SabeenProfileStore(config.sabeenPrivateSourcePath);
  try {
    sabeenProfileStore.syncApproved(
      database.ownerPreferences.list(
        ownerJid,
        'APPROVED',
        config.sabeenMaximumApprovedPreferences,
      ),
    );
  } catch (error) {
    database.close();
    throw error;
  }
  const openAiLanguageModel =
    config.openAiApiKey === undefined
      ? undefined
      : new OpenAiStockLanguageModel({
          apiKey: config.openAiApiKey,
          model: config.openAiModel,
          timeoutMs: config.openAiTimeoutMs,
          maxOutputTokens: config.openAiMaxOutputTokens,
          publicName: config.assistantPublicName,
          stockActivationCommand: config.stockActivationCommand,
          sabeenRuntimeProfile,
          sabeenPrivateProfileProvider: () => sabeenProfileStore.readCurrentProfile(),
        });
  const grokLanguageModel =
    config.xAiApiKey === undefined
      ? undefined
      : new XAiLanguageModel({
          apiKey: config.xAiApiKey,
          model: config.xAiModel,
          timeoutMs: config.xAiTimeoutMs,
          maxOutputTokens: config.openAiMaxOutputTokens,
          publicName: config.assistantPublicName,
          stockActivationCommand: config.stockActivationCommand,
          sabeenRuntimeProfile,
          sabeenPrivateProfileProvider: () => sabeenProfileStore.readCurrentProfile(),
        });
  const languageModel =
    openAiLanguageModel === undefined && grokLanguageModel === undefined
      ? undefined
      : new RoutedLanguageModel({
          ...(openAiLanguageModel === undefined ? {} : { openAi: openAiLanguageModel }),
          ...(grokLanguageModel === undefined ? {} : { grok: grokLanguageModel }),
        });
  const activatedHandler = new ActivatedStockAssistantHandler({
    ownerJid,
    commandHandler: handler,
    repositories: database,
    clock,
    timeZone: config.timeZone,
    historyLimit: config.assistantHistoryLimit,
    ...(languageModel === undefined ? {} : { languageModel }),
    publicName: config.assistantPublicName,
    stockActivationCommand: config.stockActivationCommand,
    publicRepliesEnabled: config.whatsappPublicRepliesEnabled,
    publicMaximumMessagesPerMinute: config.whatsappPublicMaximumMessagesPerMinute,
    sabeenLearningEnabled: config.sabeenLearningEnabled,
    sabeenMaximumApprovedPreferences: config.sabeenMaximumApprovedPreferences,
    sabeenProfileStore,
    blockedNumbers: config.whatsappBlockedNumbers,
  });
  const openAiMediaService =
    config.openAiApiKey === undefined
      ? undefined
      : new OpenAiMediaService({
          apiKey: config.openAiApiKey,
          transcriptionModel: config.openAiTranscriptionModel,
          imageModel: config.openAiImageModel,
          timeoutMs: config.openAiTimeoutMs,
        });
  const videoPreprocessor = new FfmpegVideoPreprocessor({
    ffmpegPath: config.ffmpegPath,
    maximumFrames: config.videoMaximumFrames,
    frameIntervalSeconds: config.videoFrameIntervalSeconds,
    ...(openAiMediaService === undefined ? {} : { transcriber: openAiMediaService }),
  });
  const whatsAppHandler = new FurqanWhatsAppHandler({
    ownerJid,
    textHandler: activatedHandler,
    imageMaximumBytes: config.mediaImageMaximumBytes,
    audioMaximumBytes: config.mediaAudioMaximumBytes,
    videoMaximumBytes: config.mediaVideoMaximumBytes,
    videoPreprocessor,
    ...(openAiMediaService === undefined
      ? {}
      : { transcriber: openAiMediaService, imageGenerator: openAiMediaService }),
  });

  return {
    handler,
    whatsAppHandler,
    database,
    close: () => database.close(),
  };
}

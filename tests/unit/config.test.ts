import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/config/config';
import { ConfigurationError } from '../../src/shared/errors';

describe('loadConfig', () => {
  const whatsappEnvironment = {
    WHATSAPP_BOT_NUMBER: '03001234567',
    WHATSAPP_ALLOWED_NUMBERS: '03007654321',
  } as const;

  it('loads validated defaults with required WhatsApp identity overrides', () => {
    expect(loadConfig({ DB_PATH: ':memory:', ...whatsappEnvironment })).toMatchObject({
      databasePath: ':memory:',
      timeZone: 'Asia/Karachi',
      host: '127.0.0.1',
      port: 3000,
      maxBodyBytes: 16_384,
      whatsappExpectedBotNumber: '923001234567',
      whatsappAllowedNumbers: ['923007654321'],
      whatsappBlockedNumbers: [],
      whatsappPublicRepliesEnabled: false,
      whatsappPublicMaximumMessagesPerMinute: 6,
      openAiModel: 'gpt-5.4-mini',
      openAiTranscriptionModel: 'gpt-transcribe',
      openAiImageModel: 'gpt-image-2',
      xAiModel: 'grok-4.6',
      assistantPublicName: 'Furqan',
      stockActivationCommand: 'init stock',
      normalConversationProvider: 'XAI',
      stockConversationProvider: 'OPENAI',
      ownerDefaultPersona: 'SABEEN',
      sabeenLearningEnabled: true,
      sabeenLearningRequiresConfirmation: true,
      sabeenMaximumApprovedPreferences: 100,
      mediaImageMaximumBytes: 10_485_760,
      mediaAudioMaximumBytes: 20_971_520,
      mediaVideoMaximumBytes: 41_943_040,
    });
  });

  it.each([
    [{ DB_PATH: ':memory:', ...whatsappEnvironment, PORT: '0' }, 'PORT'],
    [{ DB_PATH: ':memory:', ...whatsappEnvironment, PORT: '65536' }, 'PORT'],
    [{ DB_PATH: ':memory:', ...whatsappEnvironment, PORT: '3.5' }, 'PORT'],
    [{ DB_PATH: ':memory:', ...whatsappEnvironment, MAX_BODY_BYTES: '1048577' }, 'MAX_BODY_BYTES'],
    [{ DB_PATH: ':memory:', ...whatsappEnvironment, APP_TIME_ZONE: 'Not/AZone' }, 'APP_TIME_ZONE'],
    [{ DB_PATH: ':memory:', ...whatsappEnvironment, WHATSAPP_BOT_NUMBER: 'abc' }, 'WHATSAPP_BOT_NUMBER'],
    [{ DB_PATH: ':memory:', ...whatsappEnvironment, WHATSAPP_ALLOWED_NUMBERS: ',,' }, 'WHATSAPP_ALLOWED_NUMBERS'],
    [{ DB_PATH: ':memory:', ...whatsappEnvironment, OPENAI_TIMEOUT_MS: '120001' }, 'OPENAI_TIMEOUT_MS'],
    [{ DB_PATH: ':memory:', ...whatsappEnvironment, XAI_TIMEOUT_MS: '120001' }, 'XAI_TIMEOUT_MS'],
    [{ DB_PATH: ':memory:', ...whatsappEnvironment, VIDEO_MAX_FRAMES: '31' }, 'VIDEO_MAX_FRAMES'],
    [{ DB_PATH: ':memory:', ...whatsappEnvironment, STOCK_ACTIVATION_COMMAND: 'active stock' }, 'STOCK_ACTIVATION_COMMAND'],
    [{ DB_PATH: ':memory:', ...whatsappEnvironment, NORMAL_CONVERSATION_PROVIDER: 'OPENAI' }, 'NORMAL_CONVERSATION_PROVIDER'],
    [{ DB_PATH: ':memory:', ...whatsappEnvironment, WHATSAPP_PUBLIC_REPLIES_ENABLED: 'yes' }, 'WHATSAPP_PUBLIC_REPLIES_ENABLED'],
    [{ DB_PATH: ':memory:', ...whatsappEnvironment, WHATSAPP_PUBLIC_MAX_MESSAGES_PER_MINUTE: '61' }, 'WHATSAPP_PUBLIC_MAX_MESSAGES_PER_MINUTE'],
    [{ DB_PATH: ':memory:', ...whatsappEnvironment, OWNER_DEFAULT_PERSONA: 'FURQAN' }, 'OWNER_DEFAULT_PERSONA'],
    [{ DB_PATH: ':memory:', ...whatsappEnvironment, WHATSAPP_BLOCKED_NUMBERS: 'abc' }, 'WHATSAPP_BLOCKED_NUMBERS'],
    [{ DB_PATH: ':memory:', ...whatsappEnvironment, WHATSAPP_BLOCKED_NUMBERS: '03007654321' }, 'WHATSAPP_BLOCKED_NUMBERS'],
    [{ DB_PATH: ':memory:', ...whatsappEnvironment, SABEEN_LEARNING_REQUIRES_CONFIRMATION: 'false' }, 'SABEEN_LEARNING_REQUIRES_CONFIRMATION'],
    [{ DB_PATH: ':memory:', ...whatsappEnvironment, SABEEN_MAX_APPROVED_PREFERENCES: '501' }, 'SABEEN_MAX_APPROVED_PREFERENCES'],
  ] as const)('rejects invalid environment bounds: %o', (environment, field) => {
    expect(() => loadConfig(environment)).toThrow(ConfigurationError);
    expect(() => loadConfig(environment)).toThrow(field);
  });

  it.each(['WHATSAPP_BOT_NUMBER', 'WHATSAPP_ALLOWED_NUMBERS'] as const)(
    'requires %s instead of using a public default',
    (field) => {
      const environment: NodeJS.ProcessEnv = {
        DB_PATH: ':memory:',
        ...whatsappEnvironment,
      };
      delete environment[field];
      expect(() => loadConfig(environment)).toThrow(field);
    },
  );

  it('normalizes and deduplicates private blocked numbers', () => {
    expect(loadConfig({
      DB_PATH: ':memory:',
      ...whatsappEnvironment,
      WHATSAPP_BLOCKED_NUMBERS: '03009998888, 923009998888',
    }).whatsappBlockedNumbers).toEqual(['923009998888']);
  });
});

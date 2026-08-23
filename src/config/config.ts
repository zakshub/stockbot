import { resolve } from 'node:path';
import { ConfigurationError } from '../shared/errors';

export interface AppConfig {
  readonly nodeEnv: string;
  readonly databasePath: string;
  readonly timeZone: string;
  readonly host: string;
  readonly port: number;
  readonly maxBodyBytes: number;
  readonly whatsappAuthDirectory: string;
  readonly whatsappExpectedBotNumber: string;
  readonly whatsappAllowedNumbers: readonly string[];
  readonly whatsappBlockedNumbers: readonly string[];
  readonly whatsappPublicRepliesEnabled: boolean;
  readonly whatsappPublicMaximumMessagesPerMinute: number;
  readonly whatsappReconnectMaximumMs: number;
  readonly openAiApiKey?: string;
  readonly openAiModel: string;
  readonly openAiTimeoutMs: number;
  readonly openAiMaxOutputTokens: number;
  readonly openAiTranscriptionModel: string;
  readonly openAiImageModel: string;
  readonly xAiApiKey?: string;
  readonly xAiModel: string;
  readonly xAiTimeoutMs: number;
  readonly assistantPublicName: string;
  readonly stockActivationCommand: string;
  readonly normalConversationProvider: 'XAI';
  readonly stockConversationProvider: 'OPENAI';
  readonly ownerDefaultPersona: 'SABEEN';
  readonly sabeenPersonalityPath: string;
  readonly sabeenPrivateSourcePath: string;
  readonly sabeenLearningEnabled: boolean;
  readonly sabeenLearningRequiresConfirmation: true;
  readonly sabeenMaximumApprovedPreferences: number;
  readonly mediaImageMaximumBytes: number;
  readonly mediaAudioMaximumBytes: number;
  readonly mediaVideoMaximumBytes: number;
  readonly ffmpegPath: string;
  readonly videoMaximumFrames: number;
  readonly videoFrameIntervalSeconds: number;
  readonly assistantHistoryLimit: number;
}

function parsePositiveInteger(value: string | undefined, fallback: number, name: string): number {
  if (value === undefined || value.trim() === '') {
    return fallback;
  }

  if (!/^\d+$/.test(value)) {
    throw new ConfigurationError(`${name} must be a positive integer`);
  }

  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    throw new ConfigurationError(`${name} must be a positive integer`);
  }
  return parsed;
}

function parseBoundedPositiveInteger(
  value: string | undefined,
  fallback: number,
  name: string,
  maximum: number,
): number {
  const parsed = parsePositiveInteger(value, fallback, name);
  if (parsed > maximum) {
    throw new ConfigurationError(`${name} must be between 1 and ${maximum}`);
  }
  return parsed;
}

function validateTimeZone(timeZone: string): string {
  try {
    new Intl.DateTimeFormat('en', { timeZone }).format();
    return timeZone;
  } catch {
    throw new ConfigurationError(`APP_TIME_ZONE is invalid: ${timeZone}`);
  }
}

function parseFixedValue<TExpected extends string>(
  value: string | undefined,
  fallback: string,
  name: string,
  expected: TExpected,
): TExpected {
  const parsed = value?.trim() || fallback;
  if (parsed.toUpperCase() !== expected.toUpperCase()) {
    throw new ConfigurationError(`${name} must be ${expected}`);
  }
  return expected;
}

function parseBoolean(value: string | undefined, fallback: boolean, name: string): boolean {
  if (value === undefined || value.trim() === '') return fallback;
  const normalized = value.trim().toLowerCase();
  if (normalized === 'true') return true;
  if (normalized === 'false') return false;
  throw new ConfigurationError(`${name} must be true or false`);
}

function parseRequiredTrue(value: string | undefined, name: string): true {
  if (!parseBoolean(value, true, name)) {
    throw new ConfigurationError(`${name} must be true`);
  }
  return true;
}

function parsePhoneNumber(value: string, name: string): string {
  const digits = value.replace(/[^0-9]/g, '');
  const normalized = digits.startsWith('0') ? `92${digits.slice(1)}` : digits;
  if (!/^\d{10,15}$/.test(normalized)) {
    throw new ConfigurationError(`${name} must contain a valid international phone number`);
  }
  return normalized;
}

function parseAllowedNumbers(value: string | undefined): readonly string[] {
  const raw = value?.trim() || '';
  const numbers = raw
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item !== '')
    .map((item) => parsePhoneNumber(item, 'WHATSAPP_ALLOWED_NUMBERS'));
  const unique = [...new Set(numbers)];
  if (unique.length === 0) {
    throw new ConfigurationError('WHATSAPP_ALLOWED_NUMBERS must include at least one number');
  }
  return unique;
}

function parseBlockedNumbers(value: string | undefined): readonly string[] {
  const raw = value?.trim() || '';
  return [...new Set(
    raw
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item !== '')
      .map((item) => parsePhoneNumber(item, 'WHATSAPP_BLOCKED_NUMBERS')),
  )];
}

export function loadConfig(environment: NodeJS.ProcessEnv = process.env): AppConfig {
  const databasePathValue = environment.DB_PATH?.trim() || './data/psx-signalbot.sqlite';
  const timeZone = validateTimeZone(environment.APP_TIME_ZONE?.trim() || 'Asia/Karachi');
  const host = environment.HOST?.trim() || '127.0.0.1';
  const authDirectoryValue = environment.WHATSAPP_AUTH_DIR?.trim() || './data/whatsapp-auth';
  const sabeenPersonalityPathValue =
    environment.SABEEN_PERSONALITY_PATH?.trim() ||
    './docs/personality/owner/runtime-profile.md';
  const sabeenPrivateSourcePathValue =
    environment.SABEEN_PRIVATE_SOURCE_PATH?.trim() || './docs/personality/owner/sabeen.txt';
  const apiKey = environment.FURQAN_OPENAI_API_KEY?.trim();
  const xAiApiKey = environment.FURQAN_XAI_API_KEY?.trim();
  const whatsappExpectedBotNumber = parsePhoneNumber(
    environment.WHATSAPP_BOT_NUMBER?.trim() || '',
    'WHATSAPP_BOT_NUMBER',
  );
  const whatsappAllowedNumbers = parseAllowedNumbers(environment.WHATSAPP_ALLOWED_NUMBERS);
  const whatsappBlockedNumbers = parseBlockedNumbers(environment.WHATSAPP_BLOCKED_NUMBERS);
  const protectedNumbers = new Set([whatsappExpectedBotNumber, ...whatsappAllowedNumbers]);
  if (whatsappBlockedNumbers.some((number) => protectedNumbers.has(number))) {
    throw new ConfigurationError(
      'WHATSAPP_BLOCKED_NUMBERS must not include the configured bot or owner number',
    );
  }

  return {
    nodeEnv: environment.NODE_ENV?.trim() || 'development',
    databasePath: databasePathValue === ':memory:' ? databasePathValue : resolve(databasePathValue),
    timeZone,
    host,
    port: parseBoundedPositiveInteger(environment.PORT, 3000, 'PORT', 65_535),
    maxBodyBytes: parseBoundedPositiveInteger(
      environment.MAX_BODY_BYTES,
      16_384,
      'MAX_BODY_BYTES',
      1_048_576,
    ),
    whatsappAuthDirectory: resolve(authDirectoryValue),
    whatsappExpectedBotNumber,
    whatsappAllowedNumbers,
    whatsappBlockedNumbers,
    whatsappPublicRepliesEnabled: parseBoolean(
      environment.WHATSAPP_PUBLIC_REPLIES_ENABLED,
      false,
      'WHATSAPP_PUBLIC_REPLIES_ENABLED',
    ),
    whatsappPublicMaximumMessagesPerMinute: parseBoundedPositiveInteger(
      environment.WHATSAPP_PUBLIC_MAX_MESSAGES_PER_MINUTE,
      6,
      'WHATSAPP_PUBLIC_MAX_MESSAGES_PER_MINUTE',
      60,
    ),
    whatsappReconnectMaximumMs: parseBoundedPositiveInteger(
      environment.WHATSAPP_RECONNECT_MAX_MS,
      60_000,
      'WHATSAPP_RECONNECT_MAX_MS',
      300_000,
    ),
    ...(apiKey === undefined || apiKey === '' ? {} : { openAiApiKey: apiKey }),
    openAiModel: environment.OPENAI_MODEL?.trim() || 'gpt-5.4-mini',
    openAiTimeoutMs: parseBoundedPositiveInteger(
      environment.OPENAI_TIMEOUT_MS,
      30_000,
      'OPENAI_TIMEOUT_MS',
      120_000,
    ),
    openAiMaxOutputTokens: parseBoundedPositiveInteger(
      environment.OPENAI_MAX_OUTPUT_TOKENS,
      800,
      'OPENAI_MAX_OUTPUT_TOKENS',
      4_000,
    ),
    openAiTranscriptionModel:
      environment.OPENAI_TRANSCRIPTION_MODEL?.trim() || 'gpt-transcribe',
    openAiImageModel: environment.OPENAI_IMAGE_MODEL?.trim() || 'gpt-image-2',
    ...(xAiApiKey === undefined || xAiApiKey === '' ? {} : { xAiApiKey }),
    xAiModel: environment.XAI_MODEL?.trim() || 'grok-4.6',
    xAiTimeoutMs: parseBoundedPositiveInteger(
      environment.XAI_TIMEOUT_MS,
      30_000,
      'XAI_TIMEOUT_MS',
      120_000,
    ),
    assistantPublicName: parseFixedValue(
      environment.FURQAN_PUBLIC_NAME,
      'Furqan',
      'FURQAN_PUBLIC_NAME',
      'Furqan',
    ),
    stockActivationCommand: parseFixedValue(
      environment.STOCK_ACTIVATION_COMMAND,
      'init stock',
      'STOCK_ACTIVATION_COMMAND',
      'init stock',
    ),
    normalConversationProvider: parseFixedValue(
      environment.NORMAL_CONVERSATION_PROVIDER,
      'XAI',
      'NORMAL_CONVERSATION_PROVIDER',
      'XAI',
    ),
    stockConversationProvider: parseFixedValue(
      environment.STOCK_CONVERSATION_PROVIDER,
      'OPENAI',
      'STOCK_CONVERSATION_PROVIDER',
      'OPENAI',
    ),
    ownerDefaultPersona: parseFixedValue(
      environment.OWNER_DEFAULT_PERSONA,
      'SABEEN',
      'OWNER_DEFAULT_PERSONA',
      'SABEEN',
    ),
    sabeenPersonalityPath: resolve(sabeenPersonalityPathValue),
    sabeenPrivateSourcePath: resolve(sabeenPrivateSourcePathValue),
    sabeenLearningEnabled: parseBoolean(
      environment.SABEEN_LEARNING_ENABLED,
      true,
      'SABEEN_LEARNING_ENABLED',
    ),
    sabeenLearningRequiresConfirmation: parseRequiredTrue(
      environment.SABEEN_LEARNING_REQUIRES_CONFIRMATION,
      'SABEEN_LEARNING_REQUIRES_CONFIRMATION',
    ),
    sabeenMaximumApprovedPreferences: parseBoundedPositiveInteger(
      environment.SABEEN_MAX_APPROVED_PREFERENCES,
      100,
      'SABEEN_MAX_APPROVED_PREFERENCES',
      500,
    ),
    mediaImageMaximumBytes: parseBoundedPositiveInteger(
      environment.MEDIA_IMAGE_MAX_BYTES,
      10 * 1_048_576,
      'MEDIA_IMAGE_MAX_BYTES',
      100 * 1_048_576,
    ),
    mediaAudioMaximumBytes: parseBoundedPositiveInteger(
      environment.MEDIA_AUDIO_MAX_BYTES,
      20 * 1_048_576,
      'MEDIA_AUDIO_MAX_BYTES',
      100 * 1_048_576,
    ),
    mediaVideoMaximumBytes: parseBoundedPositiveInteger(
      environment.MEDIA_VIDEO_MAX_BYTES,
      40 * 1_048_576,
      'MEDIA_VIDEO_MAX_BYTES',
      100 * 1_048_576,
    ),
    ffmpegPath: environment.FFMPEG_PATH?.trim() || 'ffmpeg',
    videoMaximumFrames: parseBoundedPositiveInteger(
      environment.VIDEO_MAX_FRAMES,
      12,
      'VIDEO_MAX_FRAMES',
      30,
    ),
    videoFrameIntervalSeconds: parseBoundedPositiveInteger(
      environment.VIDEO_FRAME_INTERVAL_SECONDS,
      10,
      'VIDEO_FRAME_INTERVAL_SECONDS',
      60,
    ),
    assistantHistoryLimit: parseBoundedPositiveInteger(
      environment.ASSISTANT_HISTORY_LIMIT,
      20,
      'ASSISTANT_HISTORY_LIMIT',
      100,
    ),
  };
}

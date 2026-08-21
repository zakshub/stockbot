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
  readonly whatsappReconnectMaximumMs: number;
  readonly openAiApiKey?: string;
  readonly openAiModel: string;
  readonly openAiTimeoutMs: number;
  readonly openAiMaxOutputTokens: number;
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

export function loadConfig(environment: NodeJS.ProcessEnv = process.env): AppConfig {
  const databasePathValue = environment.DB_PATH?.trim() || './data/psx-signalbot.sqlite';
  const timeZone = validateTimeZone(environment.APP_TIME_ZONE?.trim() || 'Asia/Karachi');
  const host = environment.HOST?.trim() || '127.0.0.1';
  const authDirectoryValue = environment.WHATSAPP_AUTH_DIR?.trim() || './data/whatsapp-auth';
  const apiKey = environment.FURQAN_OPENAI_API_KEY?.trim();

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
    whatsappExpectedBotNumber: parsePhoneNumber(
      environment.WHATSAPP_BOT_NUMBER?.trim() || '',
      'WHATSAPP_BOT_NUMBER',
    ),
    whatsappAllowedNumbers: parseAllowedNumbers(environment.WHATSAPP_ALLOWED_NUMBERS),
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
    assistantHistoryLimit: parseBoundedPositiveInteger(
      environment.ASSISTANT_HISTORY_LIMIT,
      20,
      'ASSISTANT_HISTORY_LIMIT',
      100,
    ),
  };
}

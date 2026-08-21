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
      openAiModel: 'gpt-5.4-mini',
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
});

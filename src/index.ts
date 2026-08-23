import { config as loadDotEnv } from 'dotenv';
import { BaileysWhatsAppAdapter } from './adapters/whatsapp/baileysWhatsAppAdapter.js';
import { HttpWhatsAppAdapter } from './adapters/whatsapp/httpWhatsAppAdapter.js';
import { createApplication } from './app/createApplication.js';
import { loadConfig } from './config/config.js';

loadDotEnv({ quiet: true });

async function main(): Promise<void> {
  const config = loadConfig();
  const application = createApplication(config);
  const healthAdapter = new HttpWhatsAppAdapter(application.handler, {
    host: config.host,
    port: config.port,
    maxBodyBytes: config.maxBodyBytes,
    allowMessages: false,
  });
  const whatsAppAdapter = new BaileysWhatsAppAdapter(
    application.whatsAppHandler,
    application.database.processedMessages,
    {
      authDirectory: config.whatsappAuthDirectory,
      expectedBotNumber: config.whatsappExpectedBotNumber,
      allowedNumbers: config.whatsappAllowedNumbers,
      blockedNumbers: config.whatsappBlockedNumbers,
      publicRepliesEnabled: config.whatsappPublicRepliesEnabled,
      reconnectMaximumMs: config.whatsappReconnectMaximumMs,
    },
  );
  const adapters = [whatsAppAdapter, healthAdapter] as const;
  let stopping = false;

  const shutdown = async (signal: string): Promise<void> => {
    if (stopping) {
      return;
    }
    stopping = true;
    console.log(`Received ${signal}; stopping psx-signalbot.`);
    try {
      await Promise.all(adapters.map(async (adapter) => adapter.stop()));
      application.close();
    } catch (error: unknown) {
      console.error('Shutdown failed', error);
      process.exitCode = 1;
    }
  };

  process.once('SIGINT', () => void shutdown('SIGINT'));
  process.once('SIGTERM', () => void shutdown('SIGTERM'));

  try {
    await healthAdapter.start();
    console.log(`Health endpoint listening at http://${config.host}:${config.port}/health`);
    await whatsAppAdapter.start();
  } catch (error: unknown) {
    await Promise.all(adapters.map(async (adapter) => adapter.stop().catch(() => undefined)));
    application.close();
    throw error;
  }
}

void main().catch((error: unknown) => {
  console.error('psx-signalbot failed to start', error);
  process.exitCode = 1;
});

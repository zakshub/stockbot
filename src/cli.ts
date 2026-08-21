import { config as loadDotEnv } from 'dotenv';
import { ConsoleWhatsAppAdapter } from './adapters/whatsapp/consoleWhatsAppAdapter.js';
import { createApplication } from './app/createApplication.js';
import { loadConfig } from './config/config.js';

loadDotEnv({ quiet: true });

async function main(): Promise<void> {
  const application = createApplication(loadConfig());
  const adapter = new ConsoleWhatsAppAdapter(application.handler);
  let stopped = false;

  const stop = async (): Promise<void> => {
    if (stopped) {
      return;
    }
    stopped = true;
    await adapter.stop();
    application.close();
  };

  process.once('SIGINT', () => void stop());
  process.once('SIGTERM', () => void stop());
  process.once('beforeExit', () => application.close());
  await adapter.start();
}

void main().catch((error: unknown) => {
  console.error('Local console failed to start', error);
  process.exitCode = 1;
});

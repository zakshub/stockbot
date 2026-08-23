import { config as loadDotEnv } from 'dotenv';
import { loadConfig } from '../config/config.js';

loadDotEnv({ quiet: true });

function lastFour(value: string): string {
  return value.slice(-4);
}

function main(): void {
  const config = loadConfig();
  console.log('Runtime configuration is valid.');
  console.log(`Database: ${config.databasePath}`);
  console.log(`WhatsApp auth directory: ${config.whatsappAuthDirectory}`);
  console.log(`Expected bot number ending: ${lastFour(config.whatsappExpectedBotNumber)}`);
  console.log(
    `Allowed owner endings: ${config.whatsappAllowedNumbers.map(lastFour).join(', ')}`,
  );
  console.log(`Blocked WhatsApp numbers configured: ${config.whatsappBlockedNumbers.length}`);
  console.log(`Public text replies enabled: ${config.whatsappPublicRepliesEnabled ? 'YES' : 'NO'}`);
  console.log(`Public messages/minute/sender: ${config.whatsappPublicMaximumMessagesPerMinute}`);
  console.log(`OpenAI model: ${config.openAiModel}`);
  console.log(`OpenAI API key configured: ${config.openAiApiKey === undefined ? 'NO' : 'YES'}`);
  console.log(`xAI model: ${config.xAiModel}`);
  console.log(`xAI API key configured: ${config.xAiApiKey === undefined ? 'NO' : 'YES'}`);
  console.log(`Public assistant name: ${config.assistantPublicName}`);
  console.log(`Stock activation command: ${config.stockActivationCommand}`);
  console.log(`Normal conversation provider: ${config.normalConversationProvider}`);
  console.log(`Stock conversation provider: ${config.stockConversationProvider}`);
  console.log(`Owner default persona: ${config.ownerDefaultPersona}`);
  console.log(`Sabeen personality profile: ${config.sabeenPersonalityPath}`);
  console.log(`Sabeen private source: ${config.sabeenPrivateSourcePath}`);
  console.log(`Sabeen confirmed learning: ${config.sabeenLearningEnabled ? 'ENABLED' : 'DISABLED'}`);
  console.log(`Sabeen learning requires confirmation: ${config.sabeenLearningRequiresConfirmation ? 'YES' : 'NO'}`);
  console.log(`Sabeen approved preference limit: ${config.sabeenMaximumApprovedPreferences}`);
  console.log(`FFmpeg executable: ${config.ffmpegPath}`);
}

try {
  main();
} catch (error: unknown) {
  console.error('Runtime configuration is invalid', error instanceof Error ? error.message : error);
  process.exitCode = 1;
}

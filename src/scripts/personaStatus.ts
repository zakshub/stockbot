import { config as loadDotEnv } from 'dotenv';
import { loadConfig } from '../config/config.js';
import { createDatabaseContext } from '../database/index.js';
import { SabeenProfileStore } from '../infrastructure/personality/sabeenProfileStore.js';
import { phoneNumberToJid } from '../shared/whatsappIdentity.js';

loadDotEnv({ quiet: true });

function main(): void {
  const config = loadConfig();
  const owner = config.whatsappAllowedNumbers[0];
  if (owner === undefined) throw new Error('No owner is configured');
  const ownerJid = phoneNumberToJid(owner);
  const database = createDatabaseContext(config.databasePath, { seed: false });
  try {
    const state = database.assistantState.getOrCreate(ownerJid, new Date().toISOString());
    const profile = new SabeenProfileStore(config.sabeenPrivateSourcePath).status();
    const counts = database.ownerPreferences.counts(ownerJid);
    console.log('Sabeen persona status');
    console.log(`Active owner mode: ${state.stockModeActive ? 'STOCK / OpenAI' : state.ownerPersona === 'SABEEN' ? 'SABEEN / xAI' : 'FURQAN / OpenAI'}`);
    console.log(`Private source: ${profile.path}`);
    console.log(`Private source bytes: ${profile.bytes}`);
    console.log(`Private source SHA-256: ${profile.sha256}`);
    console.log(`Private source modified UTC: ${profile.modifiedAt}`);
    console.log(`Confirmed learning enabled: ${config.sabeenLearningEnabled ? 'YES' : 'NO'}`);
    console.log(`Confirmation required: ${config.sabeenLearningRequiresConfirmation ? 'YES' : 'NO'}`);
    console.log(`Preferences: approved=${counts.APPROVED}, pending=${counts.PENDING}, rejected=${counts.REJECTED}, forgotten=${counts.FORGOTTEN}`);
    console.log(`Latest preference update UTC: ${database.ownerPreferences.latestUpdatedAt(ownerJid) ?? 'none'}`);
  } finally {
    database.close();
  }
}

try {
  main();
} catch (error: unknown) {
  console.error('Could not read Sabeen persona status', error instanceof Error ? error.message : error);
  process.exitCode = 1;
}

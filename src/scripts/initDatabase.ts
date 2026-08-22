import { config as loadDotEnv } from 'dotenv';
import { loadConfig } from '../config/config.js';
import { createDatabaseContext } from '../database/index.js';

loadDotEnv({ quiet: true });

function main(): void {
  const config = loadConfig();
  const database = createDatabaseContext(config.databasePath);
  try {
    const holdingCount = database.holdings.list().length;
    console.log(`Database initialized at ${config.databasePath}`);
    console.log(`Portfolio holdings present: ${holdingCount}`);
  } finally {
    database.close();
  }
}

try {
  main();
} catch (error: unknown) {
  console.error('Database initialization failed', error);
  process.exitCode = 1;
}

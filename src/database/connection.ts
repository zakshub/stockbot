import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import Database from 'better-sqlite3';

const DEFAULT_BUSY_TIMEOUT_MS = 5_000;

function isInMemoryPath(databasePath: string): boolean {
  return databasePath === ':memory:';
}

function validateBusyTimeout(value: number): number {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new RangeError('SQLite busy timeout must be a positive safe integer');
  }

  return value;
}

export function openSqliteConnection(
  databasePath: string,
  busyTimeoutMs = DEFAULT_BUSY_TIMEOUT_MS,
): Database.Database {
  if (databasePath.trim() === '') {
    throw new Error('SQLite database path must not be empty');
  }

  const timeout = validateBusyTimeout(busyTimeoutMs);
  if (!isInMemoryPath(databasePath)) {
    mkdirSync(dirname(databasePath), { recursive: true });
  }

  const database = new Database(databasePath, { timeout });

  try {
    database.pragma('foreign_keys = ON');
    database.pragma(`busy_timeout = ${timeout}`);

    if (database.pragma('foreign_keys', { simple: true }) !== 1) {
      throw new Error('SQLite foreign-key enforcement could not be enabled');
    }

    if (!isInMemoryPath(databasePath)) {
      const journalMode = database.pragma('journal_mode = WAL', { simple: true });
      if (typeof journalMode !== 'string' || journalMode.toLowerCase() !== 'wal') {
        throw new Error(`SQLite WAL mode could not be enabled (active mode: ${String(journalMode)})`);
      }
    }

    return database;
  } catch (error) {
    database.close();
    throw error;
  }
}

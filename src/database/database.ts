import Database from 'better-sqlite3';
import type { Repositories } from '../domain/repositories/repositories';
import { openSqliteConnection } from './connection';
import { runMigrations } from './migrations';
import { createSqliteRepositories } from './repositories';
import { seedDatabase } from './seed';

export interface CreateDatabaseOptions {
  readonly busyTimeoutMs?: number;
  readonly seed?: boolean;
  readonly seedTimestamp?: string;
}

export interface DatabaseContext extends Repositories {
  readonly connection: Database.Database;
  close(): void;
}

class SqliteDatabaseContext implements DatabaseContext {
  public readonly holdings;
  public readonly cashState;
  public readonly marketSnapshots;
  public readonly stockSnapshots;
  public readonly predictions;
  public readonly predictionReviews;
  public readonly tradeJournal;
  public readonly assistantState;
  public readonly assistantMessages;
  public readonly processedMessages;
  public readonly ownerPreferences;
  public readonly unitOfWork;

  public constructor(
    public readonly connection: Database.Database,
    repositories: Repositories,
  ) {
    this.holdings = repositories.holdings;
    this.cashState = repositories.cashState;
    this.marketSnapshots = repositories.marketSnapshots;
    this.stockSnapshots = repositories.stockSnapshots;
    this.predictions = repositories.predictions;
    this.predictionReviews = repositories.predictionReviews;
    this.tradeJournal = repositories.tradeJournal;
    this.assistantState = repositories.assistantState;
    this.assistantMessages = repositories.assistantMessages;
    this.processedMessages = repositories.processedMessages;
    this.ownerPreferences = repositories.ownerPreferences;
    this.unitOfWork = repositories.unitOfWork;
  }

  public close(): void {
    if (this.connection.open) {
      this.connection.close();
    }
  }
}

export function createDatabaseContext(
  databasePath: string,
  options: CreateDatabaseOptions = {},
): DatabaseContext {
  const connection = openSqliteConnection(databasePath, options.busyTimeoutMs);

  try {
    runMigrations(connection);
    if (options.seed !== false) {
      seedDatabase(connection, options.seedTimestamp);
    }

    return new SqliteDatabaseContext(connection, createSqliteRepositories(connection));
  } catch (error) {
    connection.close();
    throw error;
  }
}

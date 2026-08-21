import Database from 'better-sqlite3';

export interface SeedHolding {
  readonly symbol: string;
  readonly quantity: number;
  readonly averagePrice: number;
}

export const INITIAL_PORTFOLIO: readonly SeedHolding[] = [
  { symbol: 'EFERT', quantity: 190, averagePrice: 189.51 },
  { symbol: 'ENGROH', quantity: 70, averagePrice: 270.95 },
  { symbol: 'KEL', quantity: 329, averagePrice: 7.88 },
  { symbol: 'LUCK', quantity: 40, averagePrice: 469.25 },
  { symbol: 'MARI', quantity: 15, averagePrice: 689.6 },
  { symbol: 'OGDC', quantity: 68, averagePrice: 329.63 },
  { symbol: 'PAEL', quantity: 1, averagePrice: 45.38 },
];

export function seedDatabase(database: Database.Database, timestamp = new Date().toISOString()): void {
  const insertHolding = database.prepare(`
    INSERT INTO portfolio_holdings (
      symbol,
      quantity,
      average_price,
      created_at,
      updated_at
    ) SELECT
      @symbol,
      @quantity,
      @averagePrice,
      @timestamp,
      @timestamp
    WHERE NOT EXISTS (
      SELECT 1
      FROM trade_journal
      WHERE symbol = @symbol
    )
    ON CONFLICT(symbol) DO NOTHING
  `);
  const insertCashState = database.prepare(`
    INSERT INTO cash_state (id, cash_balance, buying_power, updated_at)
    VALUES (1, 0, 0, @timestamp)
    ON CONFLICT(id) DO NOTHING
  `);

  database.transaction(() => {
    for (const holding of INITIAL_PORTFOLIO) {
      insertHolding.run({ ...holding, timestamp });
    }
    insertCashState.run({ timestamp });
  })();
}

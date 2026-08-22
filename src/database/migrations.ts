import Database from 'better-sqlite3';

interface Migration {
  readonly version: number;
  readonly name: string;
  readonly sql: string;
}

interface AppliedMigrationRow {
  readonly version: number;
  readonly name: string;
}

const MAX_FINITE_REAL = '1.7976931348623157e308';

const migrations: readonly Migration[] = [
  {
    version: 1,
    name: 'initial_schema',
    sql: `
      CREATE TABLE portfolio_holdings (
        symbol TEXT PRIMARY KEY
          CHECK (
            length(symbol) BETWEEN 1 AND 12
            AND symbol = upper(symbol)
            AND symbol = trim(symbol)
            AND symbol NOT GLOB '*[^A-Z0-9.-]*'
          ),
        quantity INTEGER NOT NULL
          CHECK (typeof(quantity) = 'integer' AND quantity > 0),
        average_price REAL NOT NULL
          CHECK (average_price > 0 AND average_price <= ${MAX_FINITE_REAL}),
        created_at TEXT NOT NULL CHECK (length(created_at) > 0),
        updated_at TEXT NOT NULL CHECK (length(updated_at) > 0)
      );

      CREATE TABLE cash_state (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        cash_balance REAL NOT NULL
          CHECK (cash_balance >= 0 AND cash_balance <= ${MAX_FINITE_REAL}),
        buying_power REAL NOT NULL
          CHECK (buying_power >= 0 AND buying_power <= ${MAX_FINITE_REAL}),
        updated_at TEXT NOT NULL CHECK (length(updated_at) > 0)
      );

      CREATE TABLE market_snapshots (
        id INTEGER PRIMARY KEY,
        session_date TEXT NOT NULL
          CHECK (session_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
        recorded_at TEXT NOT NULL CHECK (length(recorded_at) > 0),
        index_value REAL
          CHECK (index_value IS NULL OR (index_value > 0 AND index_value <= ${MAX_FINITE_REAL})),
        change_percent REAL
          CHECK (
            change_percent IS NULL
            OR change_percent BETWEEN -${MAX_FINITE_REAL} AND ${MAX_FINITE_REAL}
          ),
        trend TEXT CHECK (trend IS NULL OR trend IN ('UP', 'DOWN', 'SIDEWAYS'))
      );

      CREATE INDEX idx_market_snapshots_recorded_at
        ON market_snapshots(recorded_at DESC, id DESC);

      CREATE TABLE stock_snapshots (
        id INTEGER PRIMARY KEY,
        symbol TEXT NOT NULL
          CHECK (
            length(symbol) BETWEEN 1 AND 12
            AND symbol = upper(symbol)
            AND symbol = trim(symbol)
            AND symbol NOT GLOB '*[^A-Z0-9.-]*'
          ),
        snapshot_type TEXT NOT NULL CHECK (snapshot_type IN ('INTRADAY', 'CLOSE')),
        session_date TEXT NOT NULL
          CHECK (session_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
        recorded_at TEXT NOT NULL CHECK (length(recorded_at) > 0),
        price REAL NOT NULL CHECK (price > 0 AND price <= ${MAX_FINITE_REAL}),
        low REAL CHECK (low IS NULL OR (low > 0 AND low <= ${MAX_FINITE_REAL})),
        high REAL CHECK (high IS NULL OR (high > 0 AND high <= ${MAX_FINITE_REAL})),
        volume INTEGER CHECK (
          volume IS NULL OR (typeof(volume) = 'integer' AND volume >= 0)
        ),
        bid_volume INTEGER CHECK (
          bid_volume IS NULL OR (typeof(bid_volume) = 'integer' AND bid_volume >= 0)
        ),
        ask_volume INTEGER CHECK (
          ask_volume IS NULL OR (typeof(ask_volume) = 'integer' AND ask_volume >= 0)
        ),
        CHECK (low IS NULL OR low <= price),
        CHECK (high IS NULL OR price <= high),
        CHECK (low IS NULL OR high IS NULL OR low <= high)
      );

      CREATE INDEX idx_stock_snapshots_symbol
        ON stock_snapshots(symbol);
      CREATE INDEX idx_stock_snapshots_symbol_type_session
        ON stock_snapshots(symbol, snapshot_type, session_date, recorded_at DESC, id DESC);

      CREATE TABLE predictions (
        id INTEGER PRIMARY KEY,
        symbol TEXT NOT NULL
          CHECK (
            length(symbol) BETWEEN 1 AND 12
            AND symbol = upper(symbol)
            AND symbol = trim(symbol)
            AND symbol NOT GLOB '*[^A-Z0-9.-]*'
          ),
        session_date TEXT NOT NULL
          CHECK (session_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
        stock_snapshot_id INTEGER NOT NULL
          REFERENCES stock_snapshots(id) ON DELETE RESTRICT,
        market_snapshot_id INTEGER
          REFERENCES market_snapshots(id) ON DELETE RESTRICT,
        reference_price REAL NOT NULL
          CHECK (reference_price > 0 AND reference_price <= ${MAX_FINITE_REAL}),
        direction TEXT NOT NULL CHECK (direction IN ('UP', 'DOWN', 'SIDEWAYS')),
        score REAL NOT NULL
          CHECK (score BETWEEN -${MAX_FINITE_REAL} AND ${MAX_FINITE_REAL}),
        probability REAL NOT NULL CHECK (probability >= 0 AND probability <= 0.72),
        reasoning_json TEXT NOT NULL CHECK (
          json_valid(reasoning_json)
          AND json_type(reasoning_json) = 'array'
          AND json_array_length(reasoning_json) > 0
        ),
        model_version TEXT NOT NULL CHECK (length(model_version) > 0),
        created_at TEXT NOT NULL CHECK (length(created_at) > 0)
      );

      CREATE INDEX idx_predictions_symbol_session
        ON predictions(symbol, session_date, created_at DESC, id DESC);

      CREATE TABLE prediction_reviews (
        id INTEGER PRIMARY KEY,
        prediction_id INTEGER NOT NULL UNIQUE
          REFERENCES predictions(id) ON DELETE RESTRICT,
        session_date TEXT NOT NULL
          CHECK (session_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
        actual_close REAL NOT NULL
          CHECK (actual_close > 0 AND actual_close <= ${MAX_FINITE_REAL}),
        actual_direction TEXT NOT NULL CHECK (actual_direction IN ('UP', 'DOWN', 'SIDEWAYS')),
        is_correct INTEGER NOT NULL CHECK (is_correct IN (0, 1)),
        change_percent REAL NOT NULL
          CHECK (change_percent BETWEEN -${MAX_FINITE_REAL} AND ${MAX_FINITE_REAL}),
        reviewed_at TEXT NOT NULL CHECK (length(reviewed_at) > 0)
      );

      CREATE INDEX idx_prediction_reviews_session
        ON prediction_reviews(session_date, reviewed_at, id);

      CREATE TABLE trade_journal (
        id INTEGER PRIMARY KEY,
        symbol TEXT NOT NULL
          CHECK (
            length(symbol) BETWEEN 1 AND 12
            AND symbol = upper(symbol)
            AND symbol = trim(symbol)
            AND symbol NOT GLOB '*[^A-Z0-9.-]*'
          ),
        action TEXT NOT NULL CHECK (action = 'ADJUSTMENT'),
        quantity_delta INTEGER NOT NULL CHECK (typeof(quantity_delta) = 'integer'),
        previous_quantity INTEGER NOT NULL
          CHECK (typeof(previous_quantity) = 'integer' AND previous_quantity >= 0),
        new_quantity INTEGER NOT NULL
          CHECK (typeof(new_quantity) = 'integer' AND new_quantity >= 0),
        previous_average_price REAL CHECK (
          previous_average_price IS NULL
          OR previous_average_price BETWEEN 0 AND ${MAX_FINITE_REAL}
        ),
        new_average_price REAL CHECK (
          new_average_price IS NULL
          OR new_average_price BETWEEN 0 AND ${MAX_FINITE_REAL}
        ),
        note TEXT NOT NULL CHECK (length(trim(note)) > 0),
        created_at TEXT NOT NULL CHECK (length(created_at) > 0),
        CHECK (quantity_delta = new_quantity - previous_quantity)
      );

      CREATE INDEX idx_trade_journal_symbol_created
        ON trade_journal(symbol, created_at, id);
    `,
  },
  {
    version: 2,
    name: 'prediction_reasoning_integrity',
    sql: `
      CREATE TRIGGER validate_prediction_reasoning_insert
      BEFORE INSERT ON predictions
      FOR EACH ROW
      WHEN json_array_length(NEW.reasoning_json) <> 5
        OR (
          SELECT count(DISTINCT json_extract(value, '$.factor'))
          FROM json_each(NEW.reasoning_json)
          WHERE json_extract(value, '$.factor') IN (
            'MARKET_TREND',
            'INTRADAY_POSITION',
            'PRICE_VS_AVERAGE',
            'BID_ASK_PRESSURE',
            'VOLUME'
          )
        ) <> 5
      BEGIN
        SELECT RAISE(ABORT, 'prediction reasoning must contain five unique factors');
      END;

      CREATE TRIGGER validate_prediction_reasoning_update
      BEFORE UPDATE OF reasoning_json ON predictions
      FOR EACH ROW
      WHEN json_array_length(NEW.reasoning_json) <> 5
        OR (
          SELECT count(DISTINCT json_extract(value, '$.factor'))
          FROM json_each(NEW.reasoning_json)
          WHERE json_extract(value, '$.factor') IN (
            'MARKET_TREND',
            'INTRADAY_POSITION',
            'PRICE_VS_AVERAGE',
            'BID_ASK_PRESSURE',
            'VOLUME'
          )
        ) <> 5
      BEGIN
        SELECT RAISE(ABORT, 'prediction reasoning must contain five unique factors');
      END;
    `,
  },
  {
    version: 3,
    name: 'baileys_openai_runtime',
    sql: `
      CREATE TABLE assistant_state (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        owner_jid TEXT NOT NULL CHECK (length(trim(owner_jid)) > 0),
        stock_mode_active INTEGER NOT NULL DEFAULT 0 CHECK (stock_mode_active IN (0, 1)),
        updated_at TEXT NOT NULL CHECK (length(updated_at) > 0)
      );

      CREATE TABLE assistant_messages (
        id INTEGER PRIMARY KEY,
        owner_jid TEXT NOT NULL CHECK (length(trim(owner_jid)) > 0),
        role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
        content TEXT NOT NULL CHECK (length(trim(content)) > 0),
        created_at TEXT NOT NULL CHECK (length(created_at) > 0)
      );

      CREATE INDEX idx_assistant_messages_owner_created
        ON assistant_messages(owner_jid, created_at DESC, id DESC);

      CREATE TABLE processed_messages (
        message_key TEXT PRIMARY KEY CHECK (length(trim(message_key)) > 0),
        message_id TEXT NOT NULL CHECK (length(trim(message_id)) > 0),
        sender_jid TEXT NOT NULL CHECK (length(trim(sender_jid)) > 0),
        command_text TEXT NOT NULL CHECK (length(trim(command_text)) > 0),
        received_at TEXT NOT NULL CHECK (length(received_at) > 0),
        status TEXT NOT NULL CHECK (
          status IN ('RECEIVED', 'RESPONSE_READY', 'SENT', 'IGNORED', 'FAILED')
        ),
        response_text TEXT,
        last_error TEXT,
        sent_at TEXT,
        updated_at TEXT NOT NULL CHECK (length(updated_at) > 0),
        UNIQUE(sender_jid, message_id),
        CHECK (status <> 'RESPONSE_READY' OR length(trim(response_text)) > 0),
        CHECK (status <> 'SENT' OR (length(trim(response_text)) > 0 AND sent_at IS NOT NULL))
      );

      CREATE INDEX idx_processed_messages_delivery
        ON processed_messages(status, updated_at, message_key);
    `,
  },
  {
    version: 4,
    name: 'owner_persona_mode',
    sql: `
      ALTER TABLE assistant_state
      ADD COLUMN owner_persona TEXT NOT NULL DEFAULT 'SABEEN'
        CHECK (owner_persona IN ('SABEEN', 'FURQAN'));
    `,
  },
  {
    version: 5,
    name: 'confirmed_owner_preferences',
    sql: `
      CREATE TABLE owner_preferences (
        id INTEGER PRIMARY KEY,
        owner_jid TEXT NOT NULL CHECK (length(trim(owner_jid)) > 0),
        normalized_text TEXT NOT NULL CHECK (length(trim(normalized_text)) BETWEEN 1 AND 240),
        preference_text TEXT NOT NULL CHECK (length(trim(preference_text)) BETWEEN 1 AND 240),
        source_kind TEXT NOT NULL CHECK (source_kind IN ('AUTO', 'EXPLICIT')),
        status TEXT NOT NULL CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'FORGOTTEN')),
        source_message_id TEXT,
        created_at TEXT NOT NULL CHECK (length(created_at) > 0),
        updated_at TEXT NOT NULL CHECK (length(updated_at) > 0),
        UNIQUE(owner_jid, normalized_text)
      );

      CREATE INDEX idx_owner_preferences_owner_status_updated
        ON owner_preferences(owner_jid, status, updated_at DESC, id DESC);
    `,
  },
];

function ensureMigrationTable(database: Database.Database): void {
  database.transaction(() => {
    database.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY CHECK (version > 0),
        name TEXT NOT NULL UNIQUE CHECK (length(name) > 0),
        applied_at TEXT NOT NULL CHECK (length(applied_at) > 0)
      );
    `);
  })();
}

export function runMigrations(database: Database.Database): void {
  ensureMigrationTable(database);

  const applied = database
    .prepare('SELECT version, name FROM schema_migrations ORDER BY version')
    .all() as AppliedMigrationRow[];
  const knownByVersion = new Map(migrations.map((migration) => [migration.version, migration]));

  for (const row of applied) {
    const known = knownByVersion.get(row.version);
    if (known === undefined) {
      throw new Error(`Database contains unknown migration version ${row.version}`);
    }
    if (known.name !== row.name) {
      throw new Error(
        `Migration ${row.version} name mismatch: expected ${known.name}, found ${row.name}`,
      );
    }
  }

  const appliedVersions = new Set(applied.map((row) => row.version));
  const recordMigration = database.prepare(
    'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
  );

  for (const migration of migrations) {
    if (appliedVersions.has(migration.version)) {
      continue;
    }

    database.transaction(() => {
      database.exec(migration.sql);
      recordMigration.run(migration.version, migration.name, new Date().toISOString());
    })();
  }
}

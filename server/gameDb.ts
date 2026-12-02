import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { GAME_CONFIG, QUOTED_SERIES_CATALOG } from '../src/config/gameConfig';
import { getGameDayKey } from './gameTime';

export type GameDatabase = DatabaseSync;

export function openGameDatabase(dbPath?: string): GameDatabase {
  const resolvedPath =
    dbPath ||
    process.env.GBADOO_GAME_DB_PATH ||
    path.resolve(process.cwd(), '.data', 'gbadoo-game.db');

  if (resolvedPath !== ':memory:') {
    fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
  }

  const db = new DatabaseSync(resolvedPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');

  initSchema(db);
  seedMarketState(db);
  return db;
}

function initSchema(db: GameDatabase): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS game_global_config (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS game_accounts (
      user_id TEXT PRIMARY KEY,
      display_name TEXT NOT NULL DEFAULT '',
      avatar_url TEXT,
      email TEXT,
      birth_date TEXT,
      is_adult INTEGER NOT NULL DEFAULT 0,
      is_team INTEGER NOT NULL DEFAULT 0,
      is_suspicious_rater INTEGER NOT NULL DEFAULT 0,
      referred_by_user_id TEXT,
      account_created_at TEXT NOT NULL,
      last_refill_month TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    -- Registre strictement en ajout seul : les soldes se recalculent par SUM(amount)
    CREATE TABLE IF NOT EXISTS game_ledger (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL,
      amount INTEGER NOT NULL,
      event_type TEXT NOT NULL,
      ref_type TEXT,
      ref_id TEXT,
      idempotency_key TEXT NOT NULL UNIQUE,
      is_external_credit INTEGER NOT NULL DEFAULT 0,
      metadata_json TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES game_accounts(user_id)
    );

    CREATE INDEX IF NOT EXISTS idx_game_ledger_user_created
      ON game_ledger(user_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_game_ledger_event_user
      ON game_ledger(event_type, user_id, created_at);

    CREATE TRIGGER IF NOT EXISTS game_ledger_no_update
      BEFORE UPDATE ON game_ledger
      BEGIN
        SELECT RAISE(ABORT, 'game_ledger est en ajout seul : UPDATE interdit');
      END;

    CREATE TRIGGER IF NOT EXISTS game_ledger_no_delete
      BEFORE DELETE ON game_ledger
      BEGIN
        SELECT RAISE(ABORT, 'game_ledger est en ajout seul : DELETE interdit');
      END;

    CREATE TABLE IF NOT EXISTS video_watch_progress (
      user_id TEXT NOT NULL,
      video_id TEXT NOT NULL,
      series_id TEXT,
      family TEXT,
      watched_seconds REAL NOT NULL DEFAULT 0,
      duration_seconds REAL NOT NULL DEFAULT 0,
      max_ratio REAL NOT NULL DEFAULT 0,
      completed_80_at TEXT,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (user_id, video_id)
    );

    CREATE TABLE IF NOT EXISTS story_submissions_game (
      video_id TEXT PRIMARY KEY,
      series_id TEXT NOT NULL,
      family TEXT NOT NULL,
      author_user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      is_validated INTEGER NOT NULL DEFAULT 0,
      collaborators_consented INTEGER NOT NULL DEFAULT 1,
      views_count INTEGER NOT NULL DEFAULT 0,
      validated_at TEXT,
      rewarded_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS game_evaluations (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      video_id TEXT NOT NULL,
      series_id TEXT NOT NULL,
      family TEXT NOT NULL,
      author_user_id TEXT,
      resonance INTEGER NOT NULL CHECK (resonance BETWEEN 0 AND 100),
      impact INTEGER NOT NULL CHECK (impact BETWEEN 0 AND 100),
      authenticity INTEGER NOT NULL CHECK (authenticity BETWEEN 0 AND 100),
      originality INTEGER NOT NULL CHECK (originality BETWEEN 0 AND 100),
      mean_score REAL NOT NULL,
      weight REAL NOT NULL DEFAULT 1,
      is_holder_at_eval INTEGER NOT NULL DEFAULT 0,
      is_holder_at_settle INTEGER,
      is_suspicious_snapshot INTEGER NOT NULL DEFAULT 0,
      editable_until TEXT NOT NULL,
      settled_for_author_at TEXT,
      author_cauris_awarded INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (user_id, video_id)
    );

    CREATE INDEX IF NOT EXISTS idx_game_evaluations_series
      ON game_evaluations(series_id, family);
    CREATE INDEX IF NOT EXISTS idx_game_evaluations_video
      ON game_evaluations(video_id);
    CREATE INDEX IF NOT EXISTS idx_game_evaluations_user_created
      ON game_evaluations(user_id, created_at);

    CREATE TABLE IF NOT EXISTS duo_evaluations (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      duo_id TEXT NOT NULL,
      series_id TEXT NOT NULL,
      resonance INTEGER NOT NULL CHECK (resonance BETWEEN 0 AND 100),
      impact INTEGER NOT NULL CHECK (impact BETWEEN 0 AND 100),
      authenticity INTEGER NOT NULL CHECK (authenticity BETWEEN 0 AND 100),
      originality INTEGER NOT NULL CHECK (originality BETWEEN 0 AND 100),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (user_id, duo_id)
    );

    CREATE INDEX IF NOT EXISTS idx_duo_evaluations_duo
      ON duo_evaluations(duo_id);

    CREATE TABLE IF NOT EXISTS game_orders (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      series_id TEXT NOT NULL,
      side TEXT NOT NULL CHECK (side IN ('BUY', 'SELL')),
      shares INTEGER NOT NULL CHECK (shares >= 1),
      unit_price REAL NOT NULL,
      gross_cauris INTEGER NOT NULL,
      fee_cauris INTEGER NOT NULL,
      net_cauris INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES game_accounts(user_id)
    );

    CREATE INDEX IF NOT EXISTS idx_game_orders_user_created
      ON game_orders(user_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_game_orders_series_created
      ON game_orders(series_id, created_at);

    CREATE TABLE IF NOT EXISTS game_position_lots (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      series_id TEXT NOT NULL,
      order_id TEXT NOT NULL,
      shares_initial INTEGER NOT NULL CHECK (shares_initial >= 1),
      shares_remaining INTEGER NOT NULL CHECK (shares_remaining >= 0),
      unit_price REAL NOT NULL,
      unlocked_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES game_accounts(user_id),
      FOREIGN KEY (order_id) REFERENCES game_orders(id)
    );

    CREATE INDEX IF NOT EXISTS idx_game_lots_user_series
      ON game_position_lots(user_id, series_id, shares_remaining);

    CREATE TABLE IF NOT EXISTS series_market_state (
      series_id TEXT PRIMARY KEY,
      family TEXT NOT NULL CHECK (family IN ('DUO', 'FOCUS')),
      title TEXT NOT NULL,
      is_launched INTEGER NOT NULL DEFAULT 0,
      launched_at TEXT,
      current_price REAL NOT NULL DEFAULT 10,
      v_value REAL NOT NULL DEFAULT 10,
      d_pressure REAL NOT NULL DEFAULT 0,
      q_quality REAL NOT NULL DEFAULT 0.5,
      p_participation REAL NOT NULL DEFAULT 0,
      reference_24h_price REAL NOT NULL DEFAULT 10,
      reference_24h_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS series_price_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      series_id TEXT NOT NULL,
      price REAL NOT NULL,
      v_value REAL NOT NULL,
      d_pressure REAL NOT NULL,
      q_quality REAL NOT NULL,
      p_participation REAL NOT NULL,
      recorded_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_series_price_history_series_time
      ON series_price_history(series_id, recorded_at);

    CREATE TABLE IF NOT EXISTS series_price_daily (
      series_id TEXT NOT NULL,
      day_key TEXT NOT NULL,
      open_price REAL NOT NULL,
      close_price REAL NOT NULL,
      min_price REAL NOT NULL,
      max_price REAL NOT NULL,
      q_quality REAL NOT NULL,
      p_participation REAL NOT NULL,
      PRIMARY KEY (series_id, day_key)
    );

    CREATE TABLE IF NOT EXISTS series_staff_roles (
      series_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('EFFIGIE', 'EQUIPE')),
      created_at TEXT NOT NULL,
      PRIMARY KEY (series_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS user_referrals (
      referred_user_id TEXT PRIMARY KEY,
      referrer_user_id TEXT NOT NULL,
      first_validated_video_id TEXT,
      rewarded_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS daily_portfolio_snapshots (
      user_id TEXT NOT NULL,
      day_key TEXT NOT NULL,
      closing_value_cauris REAL NOT NULL,
      external_credits_day_cauris REAL NOT NULL DEFAULT 0,
      has_shares INTEGER NOT NULL DEFAULT 0,
      daily_twr_factor REAL NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      PRIMARY KEY (user_id, day_key)
    );

    CREATE INDEX IF NOT EXISTS idx_daily_snapshots_day
      ON daily_portfolio_snapshots(day_key, has_shares);
  `);
}

function seedMarketState(db: GameDatabase): void {
  const nowIso = new Date().toISOString();
  const todayKey = getGameDayKey();

  db.prepare(
    `INSERT OR IGNORE INTO game_global_config (key, value, updated_at) VALUES (?, ?, ?)`
  ).run('is_launched', 'false', nowIso);

  const insertState = db.prepare(`
    INSERT OR IGNORE INTO series_market_state (
      series_id, family, title, is_launched, launched_at,
      current_price, v_value, d_pressure, q_quality, p_participation,
      reference_24h_price, reference_24h_at, updated_at
    ) VALUES (?, ?, ?, 0, NULL, ?, ?, 0, 0.5, 0, ?, ?, ?)
  `);

  const countHistory = db.prepare(
    `SELECT COUNT(*) AS cnt FROM series_price_history WHERE series_id = ?`
  );
  const insertHistory = db.prepare(`
    INSERT INTO series_price_history (
      series_id, price, v_value, d_pressure, q_quality, p_participation, recorded_at
    ) VALUES (?, ?, ?, 0, 0.5, 0, ?)
  `);
  const insertDaily = db.prepare(`
    INSERT OR IGNORE INTO series_price_daily (
      series_id, day_key, open_price, close_price, min_price, max_price, q_quality, p_participation
    ) VALUES (?, ?, ?, ?, ?, ?, 0.5, 0)
  `);

  for (const series of QUOTED_SERIES_CATALOG) {
    insertState.run(
      series.id,
      series.family,
      series.title,
      GAME_CONFIG.STARTING_PRICE,
      GAME_CONFIG.STARTING_PRICE,
      GAME_CONFIG.STARTING_PRICE,
      nowIso,
      nowIso
    );
    const row = countHistory.get(series.id) as { cnt: number };
    if (!row || row.cnt === 0) {
      insertHistory.run(
        series.id,
        GAME_CONFIG.STARTING_PRICE,
        GAME_CONFIG.STARTING_PRICE,
        nowIso
      );
      insertDaily.run(
        series.id,
        todayKey,
        GAME_CONFIG.STARTING_PRICE,
        GAME_CONFIG.STARTING_PRICE,
        GAME_CONFIG.STARTING_PRICE,
        GAME_CONFIG.STARTING_PRICE
      );
    }
  }
}

export function withTransaction<T>(db: GameDatabase, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = fn();
    db.exec('COMMIT;');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // ignore rollback errors
    }
    throw err;
  }
}

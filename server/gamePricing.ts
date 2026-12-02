import {
  GAME_CONFIG,
  QUOTED_SERIES_BY_ID,
  QUOTED_SERIES_CATALOG,
  QuotedSeriesFamily
} from '../src/config/gameConfig';
import { GameDatabase, withTransaction } from './gameDb';
import { GameDomainError } from './gameAccountService';
import { getGameDayKey } from './gameTime';

export interface SeriesCriteriaAverages {
  resonance: number | null;
  impact: number | null;
  authenticity: number | null;
  originality: number | null;
  overall: number | null;
}

export interface SeriesPricePoint {
  timestamp: string;
  price: number;
  isDailySummary: boolean;
}

export interface SeriesStatsSnapshot {
  seriesId: string;
  family: QuotedSeriesFamily;
  title: string;
  subtitle: string;
  posterUrl: string;
  globalLaunched: boolean;
  seriesLaunched: boolean;
  isLaunched: boolean;
  launchedAt: string | null;
  currentPrice: number;
  vValue: number;
  dPressure: number;
  qQuality: number;
  pParticipation: number;
  change24hAbs: number;
  change24hPct: number;
  change7dAbs: number;
  change7dPct: number;
  change30dAbs: number;
  change30dPct: number;
  storytellersCount: number;
  evaluationsCount: number;
  criteriaAverages: SeriesCriteriaAverages;
  caurisPlacedTotal: number;
  totalSharesHeld: number;
  expectationRank: number;
  priceHistory: SeriesPricePoint[];
  updatedAt: string;
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function round4(n: number): number {
  return Math.round((n + Number.EPSILON) * 10000) / 10000;
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

export function isGlobalLaunched(db: GameDatabase): boolean {
  const row = db
    .prepare(`SELECT value FROM game_global_config WHERE key = 'is_launched'`)
    .get() as { value: string } | undefined;
  return row?.value === 'true';
}

function findReferencePriceAt(
  db: GameDatabase,
  seriesId: string,
  targetDate: Date
): number {
  const targetIso = targetDate.toISOString();
  const hourly = db
    .prepare(
      `SELECT price FROM series_price_history
       WHERE series_id = ? AND recorded_at <= ?
       ORDER BY recorded_at DESC
       LIMIT 1`
    )
    .get(seriesId, targetIso) as { price: number } | undefined;
  if (hourly) {
    return Number(hourly.price);
  }

  const targetDayKey = getGameDayKey(targetDate);
  const daily = db
    .prepare(
      `SELECT close_price FROM series_price_daily
       WHERE series_id = ? AND day_key <= ?
       ORDER BY day_key DESC
       LIMIT 1`
    )
    .get(seriesId, targetDayKey) as { close_price: number } | undefined;
  if (daily) {
    return Number(daily.close_price);
  }

  const earliestHourly = db
    .prepare(
      `SELECT price FROM series_price_history
       WHERE series_id = ?
       ORDER BY recorded_at ASC
       LIMIT 1`
    )
    .get(seriesId) as { price: number } | undefined;
  if (earliestHourly) {
    return Number(earliestHourly.price);
  }

  return GAME_CONFIG.STARTING_PRICE;
}

/**
 * Agrège en résumé journalier (series_price_daily) les points horaires plus vieux que 30 jours,
 * puis supprime les points horaires agrégés.
 */
export function rollupOldPriceHistory(
  db: GameDatabase,
  now: Date = new Date()
): { rolledUpDays: number; deletedHourlyRows: number } {
  const cutoffDate = new Date(
    now.getTime() - GAME_CONFIG.HISTORY_HOURLY_RETENTION_DAYS * 24 * 3600 * 1000
  );
  const cutoffDayKey = getGameDayKey(cutoffDate);
  const cutoffIso = cutoffDate.toISOString();

  const oldRows = db
    .prepare(
      `SELECT id, series_id, price, q_quality, p_participation, recorded_at
       FROM series_price_history
       WHERE recorded_at < ?
       ORDER BY recorded_at ASC, id ASC`
    )
    .all(cutoffIso) as Array<{
    id: number;
    series_id: string;
    price: number;
    q_quality: number;
    p_participation: number;
    recorded_at: string;
  }>;

  if (oldRows.length === 0) {
    return { rolledUpDays: 0, deletedHourlyRows: 0 };
  }

  type GroupAgg = {
    seriesId: string;
    dayKey: string;
    openPrice: number;
    closePrice: number;
    minPrice: number;
    maxPrice: number;
    qQuality: number;
    pParticipation: number;
    rowIds: number[];
  };

  const groups = new Map<string, GroupAgg>();

  for (const row of oldRows) {
    const dayKey = getGameDayKey(new Date(row.recorded_at));
    if (dayKey >= cutoffDayKey) {
      continue;
    }
    const key = `${row.series_id}::${dayKey}`;
    const price = Number(row.price);
    const existing = groups.get(key);
    if (!existing) {
      groups.set(key, {
        seriesId: row.series_id,
        dayKey,
        openPrice: price,
        closePrice: price,
        minPrice: price,
        maxPrice: price,
        qQuality: Number(row.q_quality),
        pParticipation: Number(row.p_participation),
        rowIds: [Number(row.id)]
      });
    } else {
      existing.closePrice = price;
      existing.minPrice = Math.min(existing.minPrice, price);
      existing.maxPrice = Math.max(existing.maxPrice, price);
      existing.qQuality = Number(row.q_quality);
      existing.pParticipation = Number(row.p_participation);
      existing.rowIds.push(Number(row.id));
    }
  }

  if (groups.size === 0) {
    return { rolledUpDays: 0, deletedHourlyRows: 0 };
  }

  const upsertDaily = db.prepare(`
    INSERT INTO series_price_daily (
      series_id, day_key, open_price, close_price, min_price, max_price, q_quality, p_participation
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(series_id, day_key) DO UPDATE SET
      close_price = excluded.close_price,
      min_price = MIN(series_price_daily.min_price, excluded.min_price),
      max_price = MAX(series_price_daily.max_price, excluded.max_price),
      q_quality = excluded.q_quality,
      p_participation = excluded.p_participation
  `);
  const deleteRow = db.prepare(`DELETE FROM series_price_history WHERE id = ?`);

  let deletedCount = 0;
  for (const group of groups.values()) {
    upsertDaily.run(
      group.seriesId,
      group.dayKey,
      group.openPrice,
      group.closePrice,
      group.minPrice,
      group.maxPrice,
      group.qQuality,
      group.pParticipation
    );
    for (const rowId of group.rowIds) {
      deleteRow.run(rowId);
      deletedCount += 1;
    }
  }

  return { rolledUpDays: groups.size, deletedHourlyRows: deletedCount };
}

/**
 * Recalcule Q, P, V, D et le cours de chacune des 16 séries cotées,
 * applique le gel à 10 avant lancement, le plancher à 1, la borne ±10 % / 24 h,
 * enregistre l'historique horaire et agrège les points > 30 jours.
 */
export function tickAllSeriesPrices(
  db: GameDatabase,
  now: Date = new Date()
): { updatedCount: number; rolledUpDays: number; deletedHourlyRows: number } {
  const nowIso = now.toISOString();
  const todayKey = getGameDayKey(now);
  const yesterdayDate = new Date(now.getTime() - 24 * 3600 * 1000);
  const dWindowStartIso = new Date(
    now.getTime() - GAME_CONFIG.MARKET_PRESSURE_WINDOW_DAYS * 24 * 3600 * 1000
  ).toISOString();

  let rollupStats = { rolledUpDays: 0, deletedHourlyRows: 0 };

  withTransaction(db, () => {
    const globalLaunched = isGlobalLaunched(db);

    const stateRows = db
      .prepare(`SELECT series_id, is_launched, current_price FROM series_market_state`)
      .all() as Array<{ series_id: string; is_launched: number; current_price: number }>;
    const stateMap = new Map(stateRows.map((r) => [r.series_id, r]));

    // Taille totale actuelle des cauris placés sur toutes les séries pour normaliser D
    const placedTotalRow = db
      .prepare(
        `SELECT COALESCE(SUM(l.shares_remaining * s.current_price), 0) AS total_placed
         FROM game_position_lots l
         JOIN series_market_state s ON s.series_id = l.series_id
         WHERE l.shares_remaining > 0`
      )
      .get() as { total_placed: number } | undefined;
    const totalPlacedAllSeries = Number(placedTotalRow?.total_placed ?? 0);
    const pressureDenom = Math.max(
      GAME_CONFIG.MARKET_PRESSURE_SCALE_CAURIS,
      totalPlacedAllSeries
    );

    // Précharger les évaluations valides (ni détenteur au moment du vote, ni détenteur au règlement, ni suspect)
    const evalRows = db
      .prepare(
        `SELECT e.series_id, e.mean_score, e.weight
         FROM game_evaluations e
         LEFT JOIN game_accounts a ON a.user_id = e.user_id
         WHERE e.is_holder_at_eval = 0
           AND (e.is_holder_at_settle IS NULL OR e.is_holder_at_settle = 0)
           AND e.is_suspicious_snapshot = 0
           AND COALESCE(a.is_suspicious_rater, 0) = 0`
      )
      .all() as Array<{ series_id: string; mean_score: number; weight: number }>;

    const evalAggBySeries = new Map<string, { weightedSum: number; totalWeight: number }>();
    for (const row of evalRows) {
      const weight = Number(row.weight || 1);
      const meanScore = Number(row.mean_score);
      const prev = evalAggBySeries.get(row.series_id) || { weightedSum: 0, totalWeight: 0 };
      prev.weightedSum += meanScore * weight;
      prev.totalWeight += weight;
      evalAggBySeries.set(row.series_id, prev);
    }

    // Précharger le nombre de conteurs uniques validés par série
    const storytellerRows = db
      .prepare(
        `SELECT series_id, COUNT(DISTINCT author_user_id) AS cnt
         FROM story_submissions_game
         WHERE is_validated = 1
         GROUP BY series_id`
      )
      .all() as Array<{ series_id: string; cnt: number }>;
    const storytellersBySeries = new Map(
      storytellerRows.map((r) => [r.series_id, Number(r.cnt)])
    );

    // Précharger les ordres des 14 derniers jours pour D
    const recentOrders = db
      .prepare(
        `SELECT series_id, side, gross_cauris, created_at
         FROM game_orders
         WHERE created_at >= ? AND created_at <= ?`
      )
      .all(dWindowStartIso, nowIso) as Array<{
      series_id: string;
      side: 'BUY' | 'SELL';
      gross_cauris: number;
      created_at: string;
    }>;

    const netWeightedFlowBySeries = new Map<string, number>();
    const nowMs = now.getTime();
    for (const ord of recentOrders) {
      const createdMs = Date.parse(ord.created_at);
      if (!Number.isFinite(createdMs)) continue;
      const ageDays = Math.max(0, (nowMs - createdMs) / (24 * 3600 * 1000));
      const decay = Math.max(0, 1 - ageDays / GAME_CONFIG.MARKET_PRESSURE_WINDOW_DAYS);
      const sign = ord.side === 'BUY' ? 1 : -1;
      const prev = netWeightedFlowBySeries.get(ord.series_id) || 0;
      netWeightedFlowBySeries.set(ord.series_id, prev + sign * Number(ord.gross_cauris) * decay);
    }

    const updateState = db.prepare(`
      UPDATE series_market_state
      SET current_price = ?,
          v_value = ?,
          d_pressure = ?,
          q_quality = ?,
          p_participation = ?,
          reference_24h_price = ?,
          reference_24h_at = ?,
          updated_at = ?
      WHERE series_id = ?
    `);

    const insertHistory = db.prepare(`
      INSERT INTO series_price_history (
        series_id, price, v_value, d_pressure, q_quality, p_participation, recorded_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    const existingSameTimestamp = db.prepare(
      `SELECT id FROM series_price_history WHERE series_id = ? AND recorded_at = ? LIMIT 1`
    );

    const upsertDaily = db.prepare(`
      INSERT INTO series_price_daily (
        series_id, day_key, open_price, close_price, min_price, max_price, q_quality, p_participation
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(series_id, day_key) DO UPDATE SET
        close_price = excluded.close_price,
        min_price = MIN(series_price_daily.min_price, excluded.min_price),
        max_price = MAX(series_price_daily.max_price, excluded.max_price),
        q_quality = excluded.q_quality,
        p_participation = excluded.p_participation
    `);

    for (const series of QUOTED_SERIES_CATALOG) {
      const st = stateMap.get(series.id);
      const seriesLaunched = Number(st?.is_launched ?? 0) === 1;
      const effectiveLaunched = globalLaunched && seriesLaunched;

      const evalAgg = evalAggBySeries.get(series.id) || { weightedSum: 0, totalWeight: 0 };
      const qRaw =
        (evalAgg.weightedSum +
          GAME_CONFIG.BAYESIAN_PRIOR_WEIGHT * GAME_CONFIG.BAYESIAN_PRIOR_MEAN) /
        (evalAgg.totalWeight + GAME_CONFIG.BAYESIAN_PRIOR_WEIGHT) /
        100;
      const qQuality = clamp(qRaw, 0, 1);

      const storytellersCount = storytellersBySeries.get(series.id) || 0;
      const pParticipation = Math.min(
        1,
        storytellersCount / GAME_CONFIG.PARTICIPATION_TARGET_STORYTELLERS
      );

      let vValue: number = GAME_CONFIG.STARTING_PRICE;
      let dPressure: number = 0;
      let nextPrice: number = GAME_CONFIG.STARTING_PRICE;
      const ref24hPrice = effectiveLaunched
        ? findReferencePriceAt(db, series.id, yesterdayDate)
        : GAME_CONFIG.STARTING_PRICE;

      if (effectiveLaunched) {
        vValue =
          GAME_CONFIG.STARTING_PRICE *
          (1 + (qQuality - 0.5) + 0.5 * pParticipation);

        const netFlow = netWeightedFlowBySeries.get(series.id) || 0;
        dPressure = clamp(
          netFlow / pressureDenom,
          -GAME_CONFIG.MARKET_PRESSURE_MAX,
          GAME_CONFIG.MARKET_PRESSURE_MAX
        );

        const rawCourse = Math.max(GAME_CONFIG.MIN_FLOOR_PRICE, vValue * (1 + dPressure));
        const minAllowed =
          Math.ceil(
            (Math.max(
              GAME_CONFIG.MIN_FLOOR_PRICE,
              ref24hPrice * (1 - GAME_CONFIG.DAILY_MAX_CHANGE_RATE)
            ) -
              1e-9) *
              100
          ) / 100;
        const maxAllowed =
          Math.floor(
            (ref24hPrice * (1 + GAME_CONFIG.DAILY_MAX_CHANGE_RATE) + 1e-9) * 100
          ) / 100;

        nextPrice = Math.max(
          GAME_CONFIG.MIN_FLOOR_PRICE,
          clamp(round2(rawCourse), minAllowed, maxAllowed)
        );
      }

      updateState.run(
        nextPrice,
        round4(vValue),
        round4(dPressure),
        round4(qQuality),
        round4(pParticipation),
        round2(ref24hPrice),
        yesterdayDate.toISOString(),
        nowIso,
        series.id
      );

      const dup = existingSameTimestamp.get(series.id, nowIso) as { id: number } | undefined;
      if (!dup) {
        insertHistory.run(
          series.id,
          nextPrice,
          round4(vValue),
          round4(dPressure),
          round4(qQuality),
          round4(pParticipation),
          nowIso
        );
      }

      upsertDaily.run(
        series.id,
        todayKey,
        nextPrice,
        nextPrice,
        nextPrice,
        nextPrice,
        round4(qQuality),
        round4(pParticipation)
      );
    }

    rollupStats = rollupOldPriceHistory(db, now);
  });

  return {
    updatedCount: QUOTED_SERIES_CATALOG.length,
    ...rollupStats
  };
}

/**
 * Active ou désactive le lancement manuel global ou d'une série spécifique.
 * Avant lancement : le cours reste figé à 10 cauris.
 */
export function setLaunchState(
  db: GameDatabase,
  params: { isLaunched: boolean; seriesId?: string },
  now: Date = new Date()
): {
  globalLaunched: boolean;
  seriesId?: string;
  seriesLaunched?: boolean;
  effectiveLaunched: boolean;
} {
  const nowIso = now.toISOString();

  if (params.seriesId) {
    if (!QUOTED_SERIES_BY_ID[params.seriesId]) {
      throw new GameDomainError(400, 'INVALID_SERIES_ID', 'Série cotée inconnue.');
    }

    withTransaction(db, () => {
      if (params.isLaunched) {
        db.prepare(
          `UPDATE series_market_state
           SET is_launched = 1,
               launched_at = COALESCE(launched_at, ?),
               updated_at = ?
           WHERE series_id = ?`
        ).run(nowIso, nowIso, params.seriesId);
      } else {
        db.prepare(
          `UPDATE series_market_state
           SET is_launched = 0,
               current_price = ?,
               v_value = ?,
               d_pressure = 0,
               reference_24h_price = ?,
               updated_at = ?
           WHERE series_id = ?`
        ).run(
          GAME_CONFIG.STARTING_PRICE,
          GAME_CONFIG.STARTING_PRICE,
          GAME_CONFIG.STARTING_PRICE,
          nowIso,
          params.seriesId
        );
      }
    });

    tickAllSeriesPrices(db, now);
    const globalLaunched = isGlobalLaunched(db);
    return {
      globalLaunched,
      seriesId: params.seriesId,
      seriesLaunched: params.isLaunched,
      effectiveLaunched: globalLaunched && params.isLaunched
    };
  }

  withTransaction(db, () => {
    db.prepare(
      `INSERT INTO game_global_config (key, value, updated_at)
       VALUES ('is_launched', ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
    ).run(params.isLaunched ? 'true' : 'false', nowIso);

    if (params.isLaunched) {
      db.prepare(
        `UPDATE series_market_state
         SET is_launched = 1,
             launched_at = COALESCE(launched_at, ?),
             updated_at = ?`
      ).run(nowIso, nowIso);
    } else {
      db.prepare(
        `UPDATE series_market_state
         SET is_launched = 0,
             current_price = ?,
             v_value = ?,
             d_pressure = 0,
             reference_24h_price = ?,
             updated_at = ?`
      ).run(
        GAME_CONFIG.STARTING_PRICE,
        GAME_CONFIG.STARTING_PRICE,
        GAME_CONFIG.STARTING_PRICE,
        nowIso,
        nowIso
      );
    }
  });

  tickAllSeriesPrices(db, now);
  return {
    globalLaunched: params.isLaunched,
    effectiveLaunched: params.isLaunched
  };
}

function buildCombinedPriceHistory(
  db: GameDatabase,
  seriesId: string,
  now: Date
): SeriesPricePoint[] {
  const dailyRows = db
    .prepare(
      `SELECT day_key, close_price FROM series_price_daily
       WHERE series_id = ?
       ORDER BY day_key ASC`
    )
    .all(seriesId) as Array<{ day_key: string; close_price: number }>;

  const hourlyRows = db
    .prepare(
      `SELECT recorded_at, price FROM series_price_history
       WHERE series_id = ?
       ORDER BY recorded_at ASC`
    )
    .all(seriesId) as Array<{ recorded_at: string; price: number }>;

  const hourlyDays = new Set(hourlyRows.map((h) => getGameDayKey(new Date(h.recorded_at))));
  const combined: SeriesPricePoint[] = [];

  for (const d of dailyRows) {
    if (!hourlyDays.has(d.day_key)) {
      combined.push({
        timestamp: `${d.day_key}T23:59:59.000Z`,
        price: round2(Number(d.close_price)),
        isDailySummary: true
      });
    }
  }

  for (const h of hourlyRows) {
    combined.push({
      timestamp: h.recorded_at,
      price: round2(Number(h.price)),
      isDailySummary: false
    });
  }

  if (combined.length === 0) {
    combined.push({
      timestamp: now.toISOString(),
      price: GAME_CONFIG.STARTING_PRICE,
      isDailySummary: false
    });
  }

  return combined;
}

/**
 * Retourne les statistiques consolidées des 16 séries cotées sur le Marché des histoires,
 * incluant les rangs d'attente du public (cauris placés).
 */
export function getAllSeriesStats(
  db: GameDatabase,
  now: Date = new Date()
): SeriesStatsSnapshot[] {
  const globalLaunched = isGlobalLaunched(db);
  const stateRows = db
    .prepare(`SELECT * FROM series_market_state`)
    .all() as Array<Record<string, any>>;
  const stateMap = new Map(stateRows.map((r) => [r.series_id as string, r]));

  const heldRows = db
    .prepare(
      `SELECT l.series_id,
              COALESCE(SUM(l.shares_remaining), 0) AS shares_held,
              COALESCE(SUM(l.shares_remaining * s.current_price), 0) AS cauris_placed
       FROM game_position_lots l
       JOIN series_market_state s ON s.series_id = l.series_id
       WHERE l.shares_remaining > 0
       GROUP BY l.series_id`
    )
    .all() as Array<{ series_id: string; shares_held: number; cauris_placed: number }>;
  const heldMap = new Map(heldRows.map((r) => [r.series_id, r]));

  const storytellerRows = db
    .prepare(
      `SELECT series_id, COUNT(DISTINCT author_user_id) AS cnt
       FROM story_submissions_game
       WHERE is_validated = 1
       GROUP BY series_id`
    )
    .all() as Array<{ series_id: string; cnt: number }>;
  const storytellerMap = new Map(storytellerRows.map((r) => [r.series_id, Number(r.cnt)]));

  const criteriaRows = db
    .prepare(
      `SELECT e.series_id,
              COUNT(*) AS eval_count,
              AVG(e.resonance) AS avg_res,
              AVG(e.impact) AS avg_imp,
              AVG(e.authenticity) AS avg_auth,
              AVG(e.originality) AS avg_orig,
              AVG(e.mean_score) AS avg_all
       FROM game_evaluations e
       LEFT JOIN game_accounts a ON a.user_id = e.user_id
       WHERE e.is_holder_at_eval = 0
         AND (e.is_holder_at_settle IS NULL OR e.is_holder_at_settle = 0)
         AND e.is_suspicious_snapshot = 0
         AND COALESCE(a.is_suspicious_rater, 0) = 0
       GROUP BY e.series_id`
    )
    .all() as Array<{
    series_id: string;
    eval_count: number;
    avg_res: number;
    avg_imp: number;
    avg_auth: number;
    avg_orig: number;
    avg_all: number;
  }>;
  const criteriaMap = new Map(criteriaRows.map((r) => [r.series_id, r]));

  const d24h = new Date(now.getTime() - 24 * 3600 * 1000);
  const d7d = new Date(now.getTime() - 7 * 24 * 3600 * 1000);
  const d30d = new Date(now.getTime() - 30 * 24 * 3600 * 1000);

  const unsorted: SeriesStatsSnapshot[] = QUOTED_SERIES_CATALOG.map((series) => {
    const st = stateMap.get(series.id);
    const seriesLaunched = Number(st?.is_launched ?? 0) === 1;
    const effectiveLaunched = globalLaunched && seriesLaunched;
    const currentPrice = effectiveLaunched
      ? round2(Number(st?.current_price ?? GAME_CONFIG.STARTING_PRICE))
      : GAME_CONFIG.STARTING_PRICE;

    const ref24 = effectiveLaunched
      ? findReferencePriceAt(db, series.id, d24h)
      : GAME_CONFIG.STARTING_PRICE;
    const ref7 = effectiveLaunched
      ? findReferencePriceAt(db, series.id, d7d)
      : GAME_CONFIG.STARTING_PRICE;
    const ref30 = effectiveLaunched
      ? findReferencePriceAt(db, series.id, d30d)
      : GAME_CONFIG.STARTING_PRICE;

    const calcDelta = (ref: number) => ({
      abs: round2(currentPrice - ref),
      pct: ref > 0 ? round2(((currentPrice - ref) / ref) * 100) : 0
    });

    const delta24 = calcDelta(ref24);
    const delta7 = calcDelta(ref7);
    const delta30 = calcDelta(ref30);

    const crit = criteriaMap.get(series.id);
    const evaluationsCount = Number(crit?.eval_count ?? 0);
    const criteriaAverages: SeriesCriteriaAverages =
      evaluationsCount > 0 && crit
        ? {
            resonance: Math.round(Number(crit.avg_res) * 10) / 10,
            impact: Math.round(Number(crit.avg_imp) * 10) / 10,
            authenticity: Math.round(Number(crit.avg_auth) * 10) / 10,
            originality: Math.round(Number(crit.avg_orig) * 10) / 10,
            overall: Math.round(Number(crit.avg_all) * 10) / 10
          }
        : {
            resonance: null,
            impact: null,
            authenticity: null,
            originality: null,
            overall: null
          };

    const held = heldMap.get(series.id);
    const caurisPlacedTotal = Math.round(Number(held?.cauris_placed ?? 0));
    const totalSharesHeld = Number(held?.shares_held ?? 0);

    return {
      seriesId: series.id,
      family: series.family,
      title: series.title,
      subtitle: series.subtitle,
      posterUrl: series.posterUrl,
      globalLaunched,
      seriesLaunched,
      isLaunched: effectiveLaunched,
      launchedAt: (st?.launched_at as string | null) ?? null,
      currentPrice,
      vValue: effectiveLaunched ? round2(Number(st?.v_value ?? GAME_CONFIG.STARTING_PRICE)) : GAME_CONFIG.STARTING_PRICE,
      dPressure: effectiveLaunched ? round4(Number(st?.d_pressure ?? 0)) : 0,
      qQuality: round4(Number(st?.q_quality ?? 0.5)),
      pParticipation: round4(Number(st?.p_participation ?? 0)),
      change24hAbs: delta24.abs,
      change24hPct: delta24.pct,
      change7dAbs: delta7.abs,
      change7dPct: delta7.pct,
      change30dAbs: delta30.abs,
      change30dPct: delta30.pct,
      storytellersCount: storytellerMap.get(series.id) || 0,
      evaluationsCount,
      criteriaAverages,
      caurisPlacedTotal,
      totalSharesHeld,
      expectationRank: 1,
      priceHistory: buildCombinedPriceHistory(db, series.id, now),
      updatedAt: (st?.updated_at as string) || now.toISOString()
    };
  });

  // Calcul du rang d'attente du public (tri décroissant par cauris placés)
  const rankedOrder = [...unsorted].sort((a, b) => {
    if (b.caurisPlacedTotal !== a.caurisPlacedTotal) {
      return b.caurisPlacedTotal - a.caurisPlacedTotal;
    }
    return a.title.localeCompare(b.title, 'fr');
  });
  const rankBySeries = new Map(rankedOrder.map((s, idx) => [s.seriesId, idx + 1]));

  return unsorted.map((s) => ({
    ...s,
    expectationRank: rankBySeries.get(s.seriesId) || 1
  }));
}

/**
 * Fonction unique et centralisée pour lire les statistiques d'une série cotée.
 */
export function getSerieStats(
  db: GameDatabase,
  seriesId: string,
  now: Date = new Date()
): SeriesStatsSnapshot {
  if (!QUOTED_SERIES_BY_ID[seriesId]) {
    throw new GameDomainError(404, 'SERIES_NOT_FOUND', 'Série cotée introuvable.');
  }
  const all = getAllSeriesStats(db, now);
  const found = all.find((s) => s.seriesId === seriesId);
  if (!found) {
    throw new GameDomainError(404, 'SERIES_NOT_FOUND', 'Série cotée introuvable.');
  }
  return found;
}

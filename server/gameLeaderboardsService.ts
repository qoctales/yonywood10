import {
  EVALUATION_CRITERIA,
  EvaluationCriterionKey,
  GAME_CONFIG,
  GAME_DISCLAIMER,
  MARKET_NAME,
  QUOTED_SERIES_BY_ID
} from '../src/config/gameConfig';
import { GameDatabase, withTransaction } from './gameDb';
import { GameDomainError, getBalanceCauris } from './gameAccountService';
import { getAllSeriesStats, isGlobalLaunched } from './gamePricing';
import { getGameDayKey, getGameMonthKey } from './gameTime';

export type LeaderboardWindow = '7d' | '30d' | 'all';

export interface ScoreBucketItem {
  label: string;
  min: number;
  max: number;
  count: number;
  pct: number;
}

export interface AuthorCriterionDistribution {
  key: EvaluationCriterionKey;
  label: string;
  average: number | null;
  buckets: ScoreBucketItem[] | null;
}

export interface AuthorDailyEvolutionPoint {
  dayKey: string;
  evaluationsCount: number;
  averageScore: number | null;
  caurisEarned: number;
}

export interface AuthorStoryStats {
  videoId: string;
  seriesId: string;
  seriesTitle: string;
  title: string;
  viewsCount: number;
  evaluatorsCount: number;
  minEvaluationsForAverages: number;
  hasEnoughEvaluations: boolean;
  criteriaAverages: {
    resonance: number | null;
    impact: number | null;
    authenticity: number | null;
    originality: number | null;
    overall: number | null;
  };
  distributions: AuthorCriterionDistribution[];
  summarySentence: string | null;
  dailyEvolution: AuthorDailyEvolutionPoint[];
  caurisEarnedFromEvaluations: number;
  caurisEarnedPublication: number;
  remainingVideoCap: number;
  maxVideoCap: number;
  monthlyStorytellerEarned: number;
  remainingMonthlyCap: number;
  maxMonthlyCap: number;
}

export interface ExpectationLeaderboardEntry {
  rank: number;
  seriesId: string;
  family: 'DUO' | 'FOCUS';
  title: string;
  subtitle: string;
  posterUrl: string;
  caurisPlacedTotal: number;
  totalSharesHeld: number;
  currentPrice: number;
  isLaunched: boolean;
  storytellersCount: number;
}

export interface SeriesLeaderboardEntry {
  rank: number;
  seriesId: string;
  family: 'DUO' | 'FOCUS';
  title: string;
  subtitle: string;
  posterUrl: string;
  currentPrice: number;
  change24hAbs: number;
  change24hPct: number;
  change7dPct: number;
  storytellersCount: number;
  evaluationsCount: number;
  overallAverage: number | null;
  isLaunched: boolean;
}

export interface DenicheurLeaderboardEntry {
  rank: number;
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  twrPct: number;
  totalPortfolioValueCauris: number;
  activeDaysCount: number;
  firstShareDay: string;
}

export interface LeaderboardsResponse {
  marketName: string;
  disclaimer: string;
  globalLaunched: boolean;
  window: LeaderboardWindow;
  expectation: ExpectationLeaderboardEntry[];
  series: {
    byPrice: SeriesLeaderboardEntry[];
    topGainers24h: SeriesLeaderboardEntry[];
  };
  denicheurs: DenicheurLeaderboardEntry[];
}

function round1(n: number): number {
  return Math.round((n + Number.EPSILON) * 10) / 10;
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

const SCORE_BUCKETS = [
  { label: '0-25', min: 0, max: 25 },
  { label: '26-50', min: 26, max: 50 },
  { label: '51-75', min: 51, max: 75 },
  { label: '76-100', min: 76, max: 100 }
] as const;

function buildNeutralSummarySentence(averages: {
  resonance: number;
  impact: number;
  authenticity: number;
  originality: number;
  overall: number;
}): string {
  const ranked: Array<{ key: EvaluationCriterionKey; value: number; high: string; midLow: string }> = [
    {
      key: 'resonance',
      value: averages.resonance,
      high: 'Forte résonance',
      midLow: 'résonance plus partagée'
    },
    {
      key: 'impact',
      value: averages.impact,
      high: 'Fort impact',
      midLow: 'impact plus nuancé'
    },
    {
      key: 'authenticity',
      value: averages.authenticity,
      high: 'Très authentique',
      midLow: 'authenticité plus discutée'
    },
    {
      key: 'originality',
      value: averages.originality,
      high: 'Très originale',
      midLow: 'jugée plus classique sur la forme'
    }
  ];

  const sorted = [...ranked].sort((a, b) => b.value - a.value);
  const best = sorted[0];
  const lowest = sorted[sorted.length - 1];
  const bestVal = Math.round(best.value);
  const lowVal = Math.round(lowest.value);

  if (bestVal - lowVal <= 8) {
    return `Accueil équilibré sur les quatre critères (${Math.round(averages.overall)} en moyenne).`;
  }

  return `${best.high} (${bestVal}), ${lowest.midLow} (${lowVal}).`;
}

/**
 * Retourne les statistiques privées d'une histoire publiée par le conteur.
 * Strictement réservé à l'auteur (403 sinon). Masque les 4 moyennes et répartitions sous 10 évaluations.
 * N'expose jamais de note individuelle, ni l'identité d'un évaluateur, ni de classement inter-conteurs.
 */
export function getAuthorStoryStats(
  db: GameDatabase,
  callerUserId: string,
  videoId: string,
  now: Date = new Date()
): AuthorStoryStats {
  const cleanVideoId = videoId.trim();
  if (!cleanVideoId) {
    throw new GameDomainError(400, 'INVALID_VIDEO_ID', 'Identifiant vidéo requis.');
  }

  const story = db
    .prepare(
      `SELECT video_id, series_id, family, author_user_id, title, views_count, rewarded_at
       FROM story_submissions_game
       WHERE video_id = ?`
    )
    .get(cleanVideoId) as
    | {
        video_id: string;
        series_id: string;
        family: string;
        author_user_id: string;
        title: string;
        views_count: number;
        rewarded_at: string | null;
      }
    | undefined;

  if (!story) {
    throw new GameDomainError(404, 'STORY_NOT_FOUND', 'Histoire introuvable.');
  }

  if (story.author_user_id !== callerUserId) {
    throw new GameDomainError(
      403,
      'FORBIDDEN_AUTHOR_ONLY',
      'Statistiques privées réservées à l’auteur de cette histoire.'
    );
  }

  const watchRow = db
    .prepare(
      `SELECT COUNT(*) AS watchers
       FROM video_watch_progress
       WHERE video_id = ? AND watched_seconds > 0`
    )
    .get(cleanVideoId) as { watchers: number } | undefined;

  const viewsCount = Math.max(Number(story.views_count || 0), Number(watchRow?.watchers || 0));

  // Uniquement les évaluations non suspectes, SANS jamais lire ou exposer l'ID de l'évaluateur
  const evalRows = db
    .prepare(
      `SELECT e.resonance, e.impact, e.authenticity, e.originality, e.mean_score,
              e.weight, e.author_cauris_awarded, e.created_at
       FROM game_evaluations e
       LEFT JOIN game_accounts a ON a.user_id = e.user_id
       WHERE e.video_id = ?
         AND e.is_suspicious_snapshot = 0
         AND COALESCE(a.is_suspicious_rater, 0) = 0
       ORDER BY e.created_at ASC`
    )
    .all(cleanVideoId) as Array<{
    resonance: number;
    impact: number;
    authenticity: number;
    originality: number;
    mean_score: number;
    weight: number;
    author_cauris_awarded: number;
    created_at: string;
  }>;

  const evaluatorsCount = evalRows.length;
  const minEvals = GAME_CONFIG.AUTHOR_STATS_MIN_EVALUATIONS;
  const hasEnoughEvaluations = evaluatorsCount >= minEvals;

  let criteriaAverages: AuthorStoryStats['criteriaAverages'] = {
    resonance: null,
    impact: null,
    authenticity: null,
    originality: null,
    overall: null
  };
  let summarySentence: string | null = null;

  if (hasEnoughEvaluations && evaluatorsCount > 0) {
    let wSum = 0;
    let rSum = 0;
    let iSum = 0;
    let aSum = 0;
    let oSum = 0;
    for (const row of evalRows) {
      const w = Number(row.weight) || 1;
      wSum += w;
      rSum += Number(row.resonance) * w;
      iSum += Number(row.impact) * w;
      aSum += Number(row.authenticity) * w;
      oSum += Number(row.originality) * w;
    }
    const r = round1(rSum / wSum);
    const i = round1(iSum / wSum);
    const a = round1(aSum / wSum);
    const o = round1(oSum / wSum);
    const overall = round1((r + i + a + o) / 4);
    criteriaAverages = {
      resonance: r,
      impact: i,
      authenticity: a,
      originality: o,
      overall
    };
    summarySentence = buildNeutralSummarySentence({
      resonance: r,
      impact: i,
      authenticity: a,
      originality: o,
      overall
    });
  }

  const distributions: AuthorCriterionDistribution[] = EVALUATION_CRITERIA.map((meta) => {
    const avgValue = criteriaAverages[meta.key];
    if (!hasEnoughEvaluations) {
      return {
        key: meta.key,
        label: meta.label,
        average: null,
        buckets: null
      };
    }

    const counts = SCORE_BUCKETS.map(() => 0);
    for (const row of evalRows) {
      const score = Number(row[meta.key]);
      const idx = SCORE_BUCKETS.findIndex((b) => score >= b.min && score <= b.max);
      if (idx >= 0) counts[idx] += 1;
    }

    const buckets: ScoreBucketItem[] = SCORE_BUCKETS.map((b, idx) => ({
      label: b.label,
      min: b.min,
      max: b.max,
      count: counts[idx],
      pct: evaluatorsCount > 0 ? round1((counts[idx] / evaluatorsCount) * 100) : 0
    }));

    return {
      key: meta.key,
      label: meta.label,
      average: avgValue,
      buckets
    };
  });

  // Évolution jour par jour (masque la note moyenne quotidienne tant que le seuil global de 10 n'est pas atteint)
  const dayMap = new Map<
    string,
    { count: number; weightedSum: number; weightSum: number; caurisEarned: number }
  >();
  let totalVideoEvalCauris = 0;

  for (const row of evalRows) {
    const d = new Date(row.created_at);
    const dayKey = Number.isNaN(d.getTime()) ? getGameDayKey(now) : getGameDayKey(d);
    const w = Number(row.weight) || 1;
    const awarded = Number(row.author_cauris_awarded || 0);
    totalVideoEvalCauris += awarded;

    const prev = dayMap.get(dayKey) || {
      count: 0,
      weightedSum: 0,
      weightSum: 0,
      caurisEarned: 0
    };
    prev.count += 1;
    prev.weightedSum += Number(row.mean_score) * w;
    prev.weightSum += w;
    prev.caurisEarned += awarded;
    dayMap.set(dayKey, prev);
  }

  const dailyEvolution: AuthorDailyEvolutionPoint[] = Array.from(dayMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([dayKey, agg]) => ({
      dayKey,
      evaluationsCount: agg.count,
      averageScore:
        hasEnoughEvaluations && agg.weightSum > 0
          ? round1(agg.weightedSum / agg.weightSum)
          : null,
      caurisEarned: agg.caurisEarned
    }));

  // Plafond mensuel du conteur sur l'ensemble de ses vidéos
  const monthKey = getGameMonthKey(now);
  const monthlyRows = db
    .prepare(
      `SELECT amount, created_at
       FROM game_ledger
       WHERE user_id = ? AND event_type = 'STORYTELLER_EVAL_REWARD'`
    )
    .all(callerUserId) as Array<{ amount: number; created_at: string }>;

  let monthlyStorytellerEarned = 0;
  for (const r of monthlyRows) {
    const d = new Date(r.created_at);
    if (!Number.isNaN(d.getTime()) && getGameMonthKey(d) === monthKey) {
      monthlyStorytellerEarned += Number(r.amount);
    }
  }

  const seriesMeta = QUOTED_SERIES_BY_ID[story.series_id];

  return {
    videoId: story.video_id,
    seriesId: story.series_id,
    seriesTitle: seriesMeta?.title || story.series_id,
    title: story.title,
    viewsCount,
    evaluatorsCount,
    minEvaluationsForAverages: minEvals,
    hasEnoughEvaluations,
    criteriaAverages,
    distributions,
    summarySentence,
    dailyEvolution,
    caurisEarnedFromEvaluations: totalVideoEvalCauris,
    caurisEarnedPublication: story.rewarded_at ? GAME_CONFIG.STORY_VALIDATED_REWARD_CAURIS : 0,
    remainingVideoCap: Math.max(0, GAME_CONFIG.MAX_STORYTELLER_CAURIS_PER_VIDEO - totalVideoEvalCauris),
    maxVideoCap: GAME_CONFIG.MAX_STORYTELLER_CAURIS_PER_VIDEO,
    monthlyStorytellerEarned,
    remainingMonthlyCap: Math.max(
      0,
      GAME_CONFIG.MAX_STORYTELLER_CAURIS_PER_MONTH - monthlyStorytellerEarned
    ),
    maxMonthlyCap: GAME_CONFIG.MAX_STORYTELLER_CAURIS_PER_MONTH
  };
}

/**
 * Enregistre ou met à jour les snapshots quotidiens du portefeuille de chaque compte pour le TWR :
 *   facteur_jour = (valeur_soir - crédits_externes_jour) / valeur_veille
 * - Crédits externes neutralisés (is_external_credit = 1) : 1 000, 300/mois, +1 éval, +25 histoire, +50 parrainage, gains conteur
 * - Frais d'ordre 1 % (is_external_credit = 0) comptés en perte réelle
 * - Premier jour sans veille : V_end / crédits_externes_jour (si > 0) pour capturer les frais du jour 1
 */
export function recordDailyPortfolioSnapshots(
  db: GameDatabase,
  now: Date = new Date()
): { dayKey: string; recordedCount: number } {
  const dayKey = getGameDayKey(now);
  const nowIso = now.toISOString();
  let recordedCount = 0;

  withTransaction(db, () => {
    const globalLaunched = isGlobalLaunched(db);
    const stateRows = db
      .prepare(`SELECT series_id, is_launched, current_price FROM series_market_state`)
      .all() as Array<{ series_id: string; is_launched: number; current_price: number }>;

    const priceMap = new Map<string, number>();
    for (const s of stateRows) {
      priceMap.set(
        s.series_id,
        globalLaunched && Number(s.is_launched) === 1
          ? round2(Number(s.current_price))
          : GAME_CONFIG.STARTING_PRICE
      );
    }

    const accounts = db
      .prepare(`SELECT user_id FROM game_accounts`)
      .all() as Array<{ user_id: string }>;

    const heldLots = db
      .prepare(
        `SELECT user_id, series_id, SUM(shares_remaining) AS shares
         FROM game_position_lots
         WHERE shares_remaining > 0
         GROUP BY user_id, series_id`
      )
      .all() as Array<{ user_id: string; series_id: string; shares: number }>;

    const holdingsByUser = new Map<string, { value: number; hasShares: boolean }>();
    for (const lot of heldLots) {
      const shares = Number(lot.shares || 0);
      if (shares <= 0) continue;
      const price = priceMap.get(lot.series_id) ?? GAME_CONFIG.STARTING_PRICE;
      const prev = holdingsByUser.get(lot.user_id) || { value: 0, hasShares: false };
      prev.value += shares * price;
      prev.hasShares = true;
      holdingsByUser.set(lot.user_id, prev);
    }

    // Crédits externes du jour par utilisateur (selon fuseau Africa/Porto-Novo)
    const extRows = db
      .prepare(
        `SELECT user_id, amount, created_at
         FROM game_ledger
         WHERE is_external_credit = 1`
      )
      .all() as Array<{ user_id: string; amount: number; created_at: string }>;

    const extDayByUser = new Map<string, number>();
    for (const row of extRows) {
      const d = new Date(row.created_at);
      if (!Number.isNaN(d.getTime()) && getGameDayKey(d) === dayKey) {
        extDayByUser.set(row.user_id, (extDayByUser.get(row.user_id) || 0) + Number(row.amount));
      }
    }

    const prevSnapshotStmt = db.prepare(`
      SELECT closing_value_cauris
      FROM daily_portfolio_snapshots
      WHERE user_id = ? AND day_key < ?
      ORDER BY day_key DESC
      LIMIT 1
    `);

    const upsertStmt = db.prepare(`
      INSERT INTO daily_portfolio_snapshots (
        user_id, day_key, closing_value_cauris, external_credits_day_cauris,
        has_shares, daily_twr_factor, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id, day_key) DO UPDATE SET
        closing_value_cauris = excluded.closing_value_cauris,
        external_credits_day_cauris = excluded.external_credits_day_cauris,
        has_shares = MAX(daily_portfolio_snapshots.has_shares, excluded.has_shares),
        daily_twr_factor = excluded.daily_twr_factor
    `);

    for (const acc of accounts) {
      const balance = getBalanceCauris(db, acc.user_id);
      const hold = holdingsByUser.get(acc.user_id) || { value: 0, hasShares: false };
      const closingValue = round2(balance + hold.value);
      const extDay = extDayByUser.get(acc.user_id) || 0;

      const prevRow = prevSnapshotStmt.get(acc.user_id, dayKey) as
        | { closing_value_cauris: number }
        | undefined;

      let factor = 1;
      if (prevRow) {
        const prevVal = Number(prevRow.closing_value_cauris);
        if (prevVal > 0) {
          factor = Math.max(0, (closingValue - extDay) / prevVal);
        }
      } else if (extDay > 0) {
        factor = Math.max(0, closingValue / extDay);
      }

      upsertStmt.run(
        acc.user_id,
        dayKey,
        closingValue,
        extDay,
        hold.hasShares ? 1 : 0,
        factor,
        nowIso
      );
      recordedCount += 1;
    }
  });

  return { dayKey, recordedCount };
}

function computeDenicheursLeaderboard(
  db: GameDatabase,
  window: LeaderboardWindow,
  now: Date
): DenicheurLeaderboardEntry[] {
  recordDailyPortfolioSnapshots(db, now);

  const windowDays = window === '7d' ? 7 : window === '30d' ? 30 : null;
  const minWindowDayKey =
    windowDays !== null
      ? getGameDayKey(new Date(now.getTime() - (windowDays - 1) * 24 * 3600 * 1000))
      : null;

  // Premiers jours avec ≥ 1 part par compte hors équipe Gbadoo
  const firstShareRows = db
    .prepare(
      `SELECT s.user_id, a.display_name, a.avatar_url, MIN(s.day_key) AS first_share_day
       FROM daily_portfolio_snapshots s
       JOIN game_accounts a ON a.user_id = s.user_id
       WHERE s.has_shares = 1 AND a.is_team = 0
       GROUP BY s.user_id`
    )
    .all() as Array<{
    user_id: string;
    display_name: string;
    avatar_url: string | null;
    first_share_day: string;
  }>;

  if (firstShareRows.length === 0) {
    return [];
  }

  const allSnapshotsStmt = db.prepare(`
    SELECT day_key, closing_value_cauris, daily_twr_factor
    FROM daily_portfolio_snapshots
    WHERE user_id = ? AND day_key >= ?
    ORDER BY day_key ASC
  `);

  const unsorted: Array<Omit<DenicheurLeaderboardEntry, 'rank'>> = [];

  for (const user of firstShareRows) {
    const startDay =
      minWindowDayKey && minWindowDayKey > user.first_share_day
        ? minWindowDayKey
        : user.first_share_day;

    const snaps = allSnapshotsStmt.all(user.user_id, startDay) as Array<{
      day_key: string;
      closing_value_cauris: number;
      daily_twr_factor: number;
    }>;

    if (snaps.length === 0) continue;

    let chainedFactor = 1;
    for (const s of snaps) {
      chainedFactor *= Number(s.daily_twr_factor);
    }

    const latestValue = Math.round(Number(snaps[snaps.length - 1].closing_value_cauris));
    const twrPct = round2((chainedFactor - 1) * 100);

    unsorted.push({
      userId: user.user_id,
      displayName: user.display_name || 'Dénicheur Gbadoo',
      avatarUrl: user.avatar_url || null,
      twrPct,
      totalPortfolioValueCauris: latestValue,
      activeDaysCount: snaps.length,
      firstShareDay: user.first_share_day
    });
  }

  unsorted.sort((a, b) => {
    if (b.twrPct !== a.twrPct) return b.twrPct - a.twrPct;
    if (b.totalPortfolioValueCauris !== a.totalPortfolioValueCauris) {
      return b.totalPortfolioValueCauris - a.totalPortfolioValueCauris;
    }
    return a.displayName.localeCompare(b.displayName, 'fr');
  });

  return unsorted.map((entry, idx) => ({
    rank: idx + 1,
    ...entry
  }));
}

/**
 * Retourne les classements permanents en temps réel :
 * - Attente du public (par cauris placés)
 * - Séries (par cours + les plus fortes hausses 24 h)
 * - Dénicheurs (TWR hors crédits externes et bonus, filtres 7j / 30j / Depuis le début)
 */
export function getLeaderboards(
  db: GameDatabase,
  window: LeaderboardWindow = 'all',
  now: Date = new Date()
): LeaderboardsResponse {
  const validWindow: LeaderboardWindow =
    window === '7d' || window === '30d' || window === 'all' ? window : 'all';
  const globalLaunched = isGlobalLaunched(db);
  const allSeries = getAllSeriesStats(db, now);

  const expectationSorted = [...allSeries].sort((a, b) => {
    if (b.caurisPlacedTotal !== a.caurisPlacedTotal) {
      return b.caurisPlacedTotal - a.caurisPlacedTotal;
    }
    return a.title.localeCompare(b.title, 'fr');
  });

  const expectation: ExpectationLeaderboardEntry[] = expectationSorted.map((s, idx) => ({
    rank: idx + 1,
    seriesId: s.seriesId,
    family: s.family,
    title: s.title,
    subtitle: s.subtitle,
    posterUrl: s.posterUrl,
    caurisPlacedTotal: s.caurisPlacedTotal,
    totalSharesHeld: s.totalSharesHeld,
    currentPrice: s.currentPrice,
    isLaunched: s.isLaunched,
    storytellersCount: s.storytellersCount
  }));

  const byPriceSorted = [...allSeries].sort((a, b) => {
    if (b.currentPrice !== a.currentPrice) return b.currentPrice - a.currentPrice;
    if (b.change24hPct !== a.change24hPct) return b.change24hPct - a.change24hPct;
    return a.title.localeCompare(b.title, 'fr');
  });

  const byPrice: SeriesLeaderboardEntry[] = byPriceSorted.map((s, idx) => ({
    rank: idx + 1,
    seriesId: s.seriesId,
    family: s.family,
    title: s.title,
    subtitle: s.subtitle,
    posterUrl: s.posterUrl,
    currentPrice: s.currentPrice,
    change24hAbs: s.change24hAbs,
    change24hPct: s.change24hPct,
    change7dPct: s.change7dPct,
    storytellersCount: s.storytellersCount,
    evaluationsCount: s.evaluationsCount,
    overallAverage: s.criteriaAverages.overall,
    isLaunched: s.isLaunched
  }));

  const topGainers24h: SeriesLeaderboardEntry[] = [...byPrice]
    .sort((a, b) => {
      if (b.change24hPct !== a.change24hPct) return b.change24hPct - a.change24hPct;
      if (b.change24hAbs !== a.change24hAbs) return b.change24hAbs - a.change24hAbs;
      return b.currentPrice - a.currentPrice;
    })
    .map((s, idx) => ({ ...s, rank: idx + 1 }));

  const denicheurs = computeDenicheursLeaderboard(db, validWindow, now);

  return {
    marketName: MARKET_NAME,
    disclaimer: GAME_DISCLAIMER,
    globalLaunched,
    window: validWindow,
    expectation,
    series: {
      byPrice,
      topGainers24h
    },
    denicheurs
  };
}

export function getUserDenicheurRank(
  db: GameDatabase,
  userId: string,
  now: Date = new Date()
): number | null {
  const board = computeDenicheursLeaderboard(db, 'all', now);
  const found = board.find((e) => e.userId === userId);
  return found ? found.rank : null;
}

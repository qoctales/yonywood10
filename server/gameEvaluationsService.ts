import crypto from 'node:crypto';
import {
  GAME_CONFIG,
  QUOTED_SERIES_BY_ID
} from '../src/config/gameConfig';
import { GameDatabase, withTransaction } from './gameDb';
import {
  appendLedgerEntry,
  GameDomainError
} from './gameAccountService';
import { addHoursIso, getGameDayKey, getGameMonthKey } from './gameTime';

export type StoryFamily = 'DUO' | 'FOCUS' | 'SAGAS' | 'PORTRAIT';

export interface WatchProgressResult {
  videoId: string;
  watchedSeconds: number;
  durationSeconds: number;
  ratio: number;
  canEvaluate: boolean;
}

export interface FourCriteriaScores {
  resonance: number;
  impact: number;
  authenticity: number;
  originality: number;
}

export interface SubmittedEvaluationResult {
  evaluationId: string;
  videoId: string;
  seriesId: string;
  family: StoryFamily;
  resonance: number;
  impact: number;
  authenticity: number;
  originality: number;
  meanScore: number;
  weight: number;
  isHolderAtEval: boolean;
  isSuspicious: boolean;
  editableUntil: string;
  caurisAwardedToEvaluator: number;
  dailyEvaluationsRewardedCount: number;
  dailyEvaluationsRewardedMax: number;
  isUpdate: boolean;
}

export interface VideoPublicAverages {
  videoId: string;
  evaluationsCount: number;
  resonance: number | null;
  impact: number | null;
  authenticity: number | null;
  originality: number | null;
  overall: number | null;
}

export interface ValidatedStoryResult {
  videoId: string;
  seriesId: string;
  family: StoryFamily;
  authorUserId: string;
  authorCaurisAwarded: number;
  referrerUserId: string | null;
  referrerCaurisAwarded: number;
}

export interface SettlementRunResult {
  processedCount: number;
  awardedCount: number;
  totalCaurisAwarded: number;
}

function round1(n: number): number {
  return Math.round((n + Number.EPSILON) * 10) / 10;
}

function validateScoreInt(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 100) {
    throw new GameDomainError(
      400,
      'INVALID_CRITERION_SCORE',
      `Le critère « ${label} » doit être un entier entre 0 et 100.`
    );
  }
  return value;
}

function normalizeFamily(raw: unknown): StoryFamily {
  const up = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
  if (up === 'DUO' || up === 'FOCUS' || up === 'SAGAS' || up === 'PORTRAIT') {
    return up;
  }
  return 'FOCUS';
}

function countTodayRewardedEvals(db: GameDatabase, userId: string, now: Date): number {
  const dayKey = getGameDayKey(now);
  const rows = db
    .prepare(
      `SELECT created_at
       FROM game_ledger
       WHERE user_id = ? AND event_type = 'EVALUATION_REWARD'`
    )
    .all(userId) as Array<{ created_at: string }>;

  let count = 0;
  for (const r of rows) {
    const d = new Date(r.created_at);
    if (!Number.isNaN(d.getTime()) && getGameDayKey(d) === dayKey) {
      count += 1;
    }
  }
  return count;
}

function countMonthlyLedgerEvents(
  db: GameDatabase,
  userId: string,
  eventType: string,
  now: Date
): { count: number; totalAmount: number } {
  const monthKey = getGameMonthKey(now);
  const rows = db
    .prepare(
      `SELECT amount, created_at
       FROM game_ledger
       WHERE user_id = ? AND event_type = ?`
    )
    .all(userId, eventType) as Array<{ amount: number; created_at: string }>;

  let count = 0;
  let totalAmount = 0;
  for (const r of rows) {
    const d = new Date(r.created_at);
    if (!Number.isNaN(d.getTime()) && getGameMonthKey(d) === monthKey) {
      count += 1;
      totalAmount += Number(r.amount);
    }
  }
  return { count, totalAmount };
}

function isUserHolderOfSeries(db: GameDatabase, userId: string, seriesId: string): boolean {
  if (!QUOTED_SERIES_BY_ID[seriesId]) return false;
  const row = db
    .prepare(
      `SELECT COALESCE(SUM(shares_remaining), 0) AS shares
       FROM game_position_lots
       WHERE user_id = ? AND series_id = ? AND shares_remaining > 0`
    )
    .get(userId, seriesId) as { shares: number } | undefined;
  return Number(row?.shares || 0) > 0;
}

/**
 * Enregistre le temps de visionnage actif d'une vidéo côté serveur.
 * Une vidéo devient évaluable uniquement à partir de 80 % de lecture active.
 */
export function recordActiveWatchProgress(
  db: GameDatabase,
  userId: string,
  params: {
    videoId: string;
    seriesId?: string;
    family?: string;
    deltaSeconds: number;
    durationSeconds: number;
  },
  now: Date = new Date()
): WatchProgressResult {
  const videoId = params.videoId.trim();
  if (!videoId) {
    throw new GameDomainError(400, 'INVALID_VIDEO_ID', 'Identifiant vidéo requis.');
  }

  const deltaSeconds = Number.isFinite(params.deltaSeconds)
    ? Math.max(0, Math.min(10, params.deltaSeconds))
    : 0;
  const durationSeconds = Number.isFinite(params.durationSeconds)
    ? Math.max(1, params.durationSeconds)
    : 1;
  const nowIso = now.toISOString();
  const seriesId = params.seriesId?.trim() || null;
  const family = params.family ? normalizeFamily(params.family) : null;

  let result!: WatchProgressResult;

  withTransaction(db, () => {
    const existing = db
      .prepare(
        `SELECT watched_seconds, duration_seconds, max_ratio, completed_80_at
         FROM video_watch_progress
         WHERE user_id = ? AND video_id = ?`
      )
      .get(userId, videoId) as
      | {
          watched_seconds: number;
          duration_seconds: number;
          max_ratio: number;
          completed_80_at: string | null;
        }
      | undefined;

    const prevWatched = existing ? Number(existing.watched_seconds) : 0;
    const effectiveDuration = Math.max(existing ? Number(existing.duration_seconds) : 0, durationSeconds);
    const nextWatched = Math.min(effectiveDuration, prevWatched + deltaSeconds);
    const nextRatio = Math.min(
      1,
      Math.max(existing ? Number(existing.max_ratio) : 0, nextWatched / effectiveDuration)
    );
    const completed80At =
      existing?.completed_80_at ||
      (nextRatio >= GAME_CONFIG.MIN_WATCH_RATIO ? nowIso : null);

    if (!existing) {
      db.prepare(`
        INSERT INTO video_watch_progress (
          user_id, video_id, series_id, family, watched_seconds, duration_seconds,
          max_ratio, completed_80_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        userId,
        videoId,
        seriesId,
        family,
        nextWatched,
        effectiveDuration,
        nextRatio,
        completed80At,
        nowIso
      );

      // Première vue enregistrée pour l'histoire si connue
      if (nextWatched > 0) {
        db.prepare(
          `UPDATE story_submissions_game SET views_count = views_count + 1 WHERE video_id = ?`
        ).run(videoId);
      }
    } else {
      db.prepare(`
        UPDATE video_watch_progress
        SET series_id = COALESCE(series_id, ?),
            family = COALESCE(family, ?),
            watched_seconds = ?,
            duration_seconds = ?,
            max_ratio = ?,
            completed_80_at = COALESCE(completed_80_at, ?),
            updated_at = ?
        WHERE user_id = ? AND video_id = ?
      `).run(
        seriesId,
        family,
        nextWatched,
        effectiveDuration,
        nextRatio,
        completed80At,
        nowIso,
        userId,
        videoId
      );

      if (prevWatched === 0 && nextWatched > 0) {
        db.prepare(
          `UPDATE story_submissions_game SET views_count = views_count + 1 WHERE video_id = ?`
        ).run(videoId);
      }
    }

    result = {
      videoId,
      watchedSeconds: round1(nextWatched),
      durationSeconds: round1(effectiveDuration),
      ratio: Math.round(nextRatio * 1000) / 1000,
      canEvaluate: Boolean(completed80At)
    };
  });

  return result;
}

export function getWatchProgressForUser(
  db: GameDatabase,
  userId: string,
  videoIds: string[]
): Record<string, WatchProgressResult> {
  const cleanIds = Array.from(new Set(videoIds.map((id) => id.trim()).filter(Boolean)));
  const out: Record<string, WatchProgressResult> = {};
  if (cleanIds.length === 0) return out;

  const stmt = db.prepare(
    `SELECT video_id, watched_seconds, duration_seconds, max_ratio, completed_80_at
     FROM video_watch_progress
     WHERE user_id = ? AND video_id = ?`
  );

  for (const vid of cleanIds) {
    const row = stmt.get(userId, vid) as
      | {
          video_id: string;
          watched_seconds: number;
          duration_seconds: number;
          max_ratio: number;
          completed_80_at: string | null;
        }
      | undefined;
    if (row) {
      out[vid] = {
        videoId: vid,
        watchedSeconds: round1(Number(row.watched_seconds)),
        durationSeconds: round1(Number(row.duration_seconds)),
        ratio: Math.round(Number(row.max_ratio) * 1000) / 1000,
        canEvaluate: Boolean(row.completed_80_at)
      };
    }
  }
  return out;
}

/**
 * Enregistre une histoire publiée & validée (modération + accord collaborateurs)
 * et attribue :
 * - +25 cauris à l'auteur (max 10 histoires récompensées/mois)
 * - +50 cauris au parrain lors de la 1re histoire validée de son filleul (max 5/mois)
 */
export function registerValidatedStory(
  db: GameDatabase,
  params: {
    videoId: string;
    seriesId: string;
    family: StoryFamily;
    authorUserId: string;
    title: string;
    collaboratorsConsented?: boolean;
    isValidated?: boolean;
  },
  now: Date = new Date()
): ValidatedStoryResult {
  const videoId = params.videoId.trim();
  const seriesId = params.seriesId.trim();
  const authorUserId = params.authorUserId.trim();
  const title = params.title.trim() || 'Histoire Gbadoo';
  const family = normalizeFamily(params.family);
  const collaboratorsConsented = params.collaboratorsConsented !== false ? 1 : 0;
  const isValidated = params.isValidated !== false ? 1 : 0;
  const nowIso = now.toISOString();

  if (!videoId || !seriesId || !authorUserId) {
    throw new GameDomainError(400, 'INVALID_STORY', 'videoId, seriesId et authorUserId requis.');
  }

  let authorCaurisAwarded = 0;
  let referrerUserId: string | null = null;
  let referrerCaurisAwarded = 0;

  withTransaction(db, () => {
    const existing = db
      .prepare(
        `SELECT video_id, rewarded_at
         FROM story_submissions_game
         WHERE video_id = ?`
      )
      .get(videoId) as { video_id: string; rewarded_at: string | null } | undefined;

    if (!existing) {
      db.prepare(`
        INSERT INTO story_submissions_game (
          video_id, series_id, family, author_user_id, title,
          is_validated, collaborators_consented, views_count, validated_at, rewarded_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, NULL, ?)
      `).run(
        videoId,
        seriesId,
        family,
        authorUserId,
        title,
        isValidated,
        collaboratorsConsented,
        isValidated ? nowIso : null,
        nowIso
      );
    } else {
      db.prepare(`
        UPDATE story_submissions_game
        SET series_id = ?, family = ?, title = ?,
            is_validated = ?, collaborators_consented = ?,
            validated_at = COALESCE(validated_at, ?)
        WHERE video_id = ?
      `).run(
        seriesId,
        family,
        title,
        isValidated,
        collaboratorsConsented,
        isValidated ? nowIso : null,
        videoId
      );
    }

    if (isValidated === 1 && collaboratorsConsented === 1) {
      // 1. Prime histoire validée (+25 cauris, max 10/mois)
      const alreadyRewarded = Boolean(existing?.rewarded_at);
      if (!alreadyRewarded) {
        const monthlyStories = countMonthlyLedgerEvents(
          db,
          authorUserId,
          'STORY_VALIDATED_REWARD',
          now
        );
        if (monthlyStories.count < GAME_CONFIG.MAX_REWARDED_STORIES_PER_MONTH) {
          const inserted = appendLedgerEntry(db, {
            userId: authorUserId,
            amount: GAME_CONFIG.STORY_VALIDATED_REWARD_CAURIS,
            eventType: 'STORY_VALIDATED_REWARD',
            idempotencyKey: `story_validated_${videoId}`,
            refType: 'story',
            refId: videoId,
            isExternalCredit: true,
            metadata: { seriesId, family },
            createdAt: nowIso
          });
          if (inserted) {
            authorCaurisAwarded = GAME_CONFIG.STORY_VALIDATED_REWARD_CAURIS;
            db.prepare(`UPDATE story_submissions_game SET rewarded_at = ? WHERE video_id = ?`).run(
              nowIso,
              videoId
            );
          }
        }
      }

      // 2. Prime de parrainage (+50 cauris à la 1re histoire validée du filleul, max 5/mois)
      const referralRow = db
        .prepare(
          `SELECT referrer_user_id, rewarded_at
           FROM user_referrals
           WHERE referred_user_id = ?`
        )
        .get(authorUserId) as { referrer_user_id: string; rewarded_at: string | null } | undefined;

      let candidateReferrer = referralRow?.referrer_user_id || null;
      if (!candidateReferrer) {
        const acc = db
          .prepare(`SELECT referred_by_user_id FROM game_accounts WHERE user_id = ?`)
          .get(authorUserId) as { referred_by_user_id: string | null } | undefined;
        candidateReferrer = acc?.referred_by_user_id || null;
      }

      if (
        candidateReferrer &&
        candidateReferrer !== authorUserId &&
        !referralRow?.rewarded_at
      ) {
        const monthlyReferrals = countMonthlyLedgerEvents(
          db,
          candidateReferrer,
          'REFERRAL_STORY_REWARD',
          now
        );
        if (monthlyReferrals.count < GAME_CONFIG.MAX_REFERRALS_PER_MONTH) {
          const insertedRef = appendLedgerEntry(db, {
            userId: candidateReferrer,
            amount: GAME_CONFIG.REFERRAL_REWARD_CAURIS,
            eventType: 'REFERRAL_STORY_REWARD',
            idempotencyKey: `referral_first_story_${authorUserId}`,
            refType: 'referral',
            refId: authorUserId,
            isExternalCredit: true,
            metadata: { referredUserId: authorUserId, videoId, seriesId },
            createdAt: nowIso
          });

          if (insertedRef) {
            referrerUserId = candidateReferrer;
            referrerCaurisAwarded = GAME_CONFIG.REFERRAL_REWARD_CAURIS;
            db.prepare(`
              INSERT INTO user_referrals (referred_user_id, referrer_user_id, first_validated_video_id, rewarded_at, created_at)
              VALUES (?, ?, ?, ?, ?)
              ON CONFLICT(referred_user_id) DO UPDATE SET
                first_validated_video_id = COALESCE(first_validated_video_id, excluded.first_validated_video_id),
                rewarded_at = COALESCE(rewarded_at, excluded.rewarded_at)
            `).run(authorUserId, candidateReferrer, videoId, nowIso, nowIso);
          }
        }
      }
    }
  });

  return {
    videoId,
    seriesId,
    family,
    authorUserId,
    authorCaurisAwarded,
    referrerUserId,
    referrerCaurisAwarded
  };
}

/**
 * Enregistre ou modifie (dans les 24 h) une évaluation à 4 curseurs obligatoires.
 */
export function submitGameEvaluation(
  db: GameDatabase,
  userId: string,
  params: {
    videoId: string;
    seriesId: string;
    family: StoryFamily;
    authorUserId?: string;
    resonance: number;
    impact: number;
    authenticity: number;
    originality: number;
  },
  now: Date = new Date(),
  options?: { skipWatchCheck?: boolean }
): SubmittedEvaluationResult {
  const videoId = params.videoId.trim();
  const seriesId = params.seriesId.trim();
  const family = normalizeFamily(params.family);

  if (!videoId || !seriesId) {
    throw new GameDomainError(400, 'INVALID_EVALUATION', 'videoId et seriesId requis.');
  }

  const resonance = validateScoreInt(params.resonance, 'Résonance');
  const impact = validateScoreInt(params.impact, 'Impact');
  const authenticity = validateScoreInt(params.authenticity, 'Authenticité');
  const originality = validateScoreInt(params.originality, 'Originalité');
  const meanScore = (resonance + impact + authenticity + originality) / 4;
  const nowIso = now.toISOString();

  let result!: SubmittedEvaluationResult;

  withTransaction(db, () => {
    const account = db
      .prepare(
        `SELECT user_id, account_created_at, is_suspicious_rater
         FROM game_accounts
         WHERE user_id = ?`
      )
      .get(userId) as
      | { user_id: string; account_created_at: string; is_suspicious_rater: number }
      | undefined;

    if (!account) {
      throw new GameDomainError(404, 'ACCOUNT_NOT_FOUND', 'Compte introuvable.');
    }

    // Résoudre l'auteur connu
    const submission = db
      .prepare(`SELECT author_user_id FROM story_submissions_game WHERE video_id = ?`)
      .get(videoId) as { author_user_id: string } | undefined;
    const resolvedAuthorId = submission?.author_user_id || params.authorUserId?.trim() || null;

    if (resolvedAuthorId && resolvedAuthorId === userId) {
      throw new GameDomainError(
        403,
        'SELF_EVALUATION_FORBIDDEN',
        'Vous ne pouvez pas évaluer votre propre vidéo.'
      );
    }

    // Vérification serveur du visionnage actif >= 80 % (contournable uniquement si skipWatchCheck est demandé)
    if (!options?.skipWatchCheck) {
      const watch = db
        .prepare(
          `SELECT completed_80_at
           FROM video_watch_progress
           WHERE user_id = ? AND video_id = ?`
        )
        .get(userId, videoId) as { completed_80_at: string | null } | undefined;

      if (!watch || !watch.completed_80_at) {
        throw new GameDomainError(
          403,
          'WATCH_REQUIRED_80',
          'Regardez au moins 80 % de la vidéo avant de l’évaluer.'
        );
      }
    }

    const existing = db
      .prepare(
        `SELECT id, editable_until, is_holder_at_eval, weight, is_suspicious_snapshot
         FROM game_evaluations
         WHERE user_id = ? AND video_id = ?`
      )
      .get(userId, videoId) as
      | {
          id: string;
          editable_until: string;
          is_holder_at_eval: number;
          weight: number;
          is_suspicious_snapshot: number;
        }
      | undefined;

    if (existing) {
      if (nowIso > existing.editable_until) {
        throw new GameDomainError(
          403,
          'EVAL_EDIT_WINDOW_EXPIRED',
          'Cette évaluation est définitive (délai de modification de 24 h dépassé).'
        );
      }

      db.prepare(`
        UPDATE game_evaluations
        SET resonance = ?, impact = ?, authenticity = ?, originality = ?,
            mean_score = ?, updated_at = ?
        WHERE id = ?
      `).run(resonance, impact, authenticity, originality, meanScore, nowIso, existing.id);

      const dailyCount = countTodayRewardedEvals(db, userId, now);
      result = {
        evaluationId: existing.id,
        videoId,
        seriesId,
        family,
        resonance,
        impact,
        authenticity,
        originality,
        meanScore: Math.round(meanScore * 100) / 100,
        weight: Number(existing.weight),
        isHolderAtEval: Number(existing.is_holder_at_eval) === 1,
        isSuspicious: Number(existing.is_suspicious_snapshot) === 1 || Number(account.is_suspicious_rater) === 1,
        editableUntil: existing.editable_until,
        caurisAwardedToEvaluator: 0,
        dailyEvaluationsRewardedCount: dailyCount,
        dailyEvaluationsRewardedMax: GAME_CONFIG.MAX_REWARDED_EVALS_PER_DAY,
        isUpdate: true
      };
      return;
    }

    // Nouvelle évaluation
    const createdMs = new Date(account.account_created_at).getTime();
    const ageDays = Number.isNaN(createdMs)
      ? GAME_CONFIG.YOUNG_ACCOUNT_DAYS
      : (now.getTime() - createdMs) / (24 * 60 * 60 * 1000);
    const weight =
      ageDays < GAME_CONFIG.YOUNG_ACCOUNT_DAYS ? GAME_CONFIG.YOUNG_ACCOUNT_WEIGHT : 1;

    const isHolder = isUserHolderOfSeries(db, userId, seriesId) ? 1 : 0;

    // Détection de notes identiques répétées sur les 10 dernières vidéos évaluées (>= 5 identiques => suspect)
    const recentEvals = db
      .prepare(
        `SELECT resonance, impact, authenticity, originality
         FROM game_evaluations
         WHERE user_id = ?
         ORDER BY created_at DESC
         LIMIT ?`
      )
      .all(userId, Math.max(1, GAME_CONFIG.IDENTICAL_SCORE_WINDOW - 1)) as Array<{
      resonance: number;
      impact: number;
      authenticity: number;
      originality: number;
    }>;

    let matchingTuples = 1; // inclut la note courante
    for (const prev of recentEvals) {
      if (
        Number(prev.resonance) === resonance &&
        Number(prev.impact) === impact &&
        Number(prev.authenticity) === authenticity &&
        Number(prev.originality) === originality
      ) {
        matchingTuples += 1;
      }
    }

    const triggeredSuspicious =
      matchingTuples >= GAME_CONFIG.IDENTICAL_SCORE_REPEAT_THRESHOLD ? 1 : 0;
    const isSuspicious = triggeredSuspicious === 1 || Number(account.is_suspicious_rater) === 1 ? 1 : 0;

    if (triggeredSuspicious === 1 && Number(account.is_suspicious_rater) === 0) {
      db.prepare(`UPDATE game_accounts SET is_suspicious_rater = 1, updated_at = ? WHERE user_id = ?`).run(
        nowIso,
        userId
      );
    }

    const evaluationId = `ev-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`;
    const editableUntil = addHoursIso(now, GAME_CONFIG.EVAL_EDIT_WINDOW_HOURS);

    db.prepare(`
      INSERT INTO game_evaluations (
        id, user_id, video_id, series_id, family, author_user_id,
        resonance, impact, authenticity, originality, mean_score, weight,
        is_holder_at_eval, is_holder_at_settle, is_suspicious_snapshot,
        editable_until, settled_for_author_at, author_cauris_awarded,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, NULL, 0, ?, ?)
    `).run(
      evaluationId,
      userId,
      videoId,
      seriesId,
      family,
      resolvedAuthorId,
      resonance,
      impact,
      authenticity,
      originality,
      meanScore,
      weight,
      isHolder,
      isSuspicious,
      editableUntil,
      nowIso,
      nowIso
    );

    // +1 cauri pour l'évaluateur (max 30 / jour Porto-Novo)
    let caurisAwarded = 0;
    const todayCountBefore = countTodayRewardedEvals(db, userId, now);
    if (todayCountBefore < GAME_CONFIG.MAX_REWARDED_EVALS_PER_DAY) {
      const inserted = appendLedgerEntry(db, {
        userId,
        amount: GAME_CONFIG.EVALUATION_REWARD_CAURIS,
        eventType: 'EVALUATION_REWARD',
        idempotencyKey: `eval_reward_${userId}_${videoId}`,
        refType: 'evaluation',
        refId: evaluationId,
        isExternalCredit: true,
        metadata: { videoId, seriesId, family, dayKey: getGameDayKey(now) },
        createdAt: nowIso
      });
      if (inserted) {
        caurisAwarded = GAME_CONFIG.EVALUATION_REWARD_CAURIS;
      }
    }

    result = {
      evaluationId,
      videoId,
      seriesId,
      family,
      resonance,
      impact,
      authenticity,
      originality,
      meanScore: Math.round(meanScore * 100) / 100,
      weight,
      isHolderAtEval: isHolder === 1,
      isSuspicious: isSuspicious === 1,
      editableUntil,
      caurisAwardedToEvaluator: caurisAwarded,
      dailyEvaluationsRewardedCount: todayCountBefore + (caurisAwarded > 0 ? 1 : 0),
      dailyEvaluationsRewardedMax: GAME_CONFIG.MAX_REWARDED_EVALS_PER_DAY,
      isUpdate: false
    };
  });

  return result;
}

/**
 * Règle les évaluations arrivées à maturité (>= 24 h après création)
 * pour attribuer les cauris du conteur (0, 1, 2 ou 3) selon :
 * - compte évaluateur >= 7 jours
 * - non détenteur de parts de la série (au vote ET au règlement 24 h)
 * - non suspect (snapshot et état actuel)
 * - non croisé (l'auteur n'a pas évalué une vidéo de cet évaluateur)
 * - non invité par l'auteur
 * - plafonds : 150 cauris / vidéo et 600 cauris / mois par conteur
 */
export function settleMatureEvaluations(
  db: GameDatabase,
  now: Date = new Date()
): SettlementRunResult {
  const nowIso = now.toISOString();
  let processedCount = 0;
  let awardedCount = 0;
  let totalCaurisAwarded = 0;

  withTransaction(db, () => {
    const pending = db
      .prepare(
        `SELECT e.id, e.user_id, e.video_id, e.series_id, e.family, e.author_user_id,
                e.mean_score, e.weight, e.is_holder_at_eval, e.is_suspicious_snapshot,
                a.is_suspicious_rater AS current_suspicious_rater,
                a.referred_by_user_id AS evaluator_referred_by,
                s.author_user_id AS submission_author_id
         FROM game_evaluations e
         JOIN game_accounts a ON a.user_id = e.user_id
         LEFT JOIN story_submissions_game s ON s.video_id = e.video_id
         WHERE e.settled_for_author_at IS NULL AND e.editable_until <= ?
         ORDER BY e.created_at ASC`
      )
      .all(nowIso) as Array<{
      id: string;
      user_id: string;
      video_id: string;
      series_id: string;
      family: string;
      author_user_id: string | null;
      mean_score: number;
      weight: number;
      is_holder_at_eval: number;
      is_suspicious_snapshot: number;
      current_suspicious_rater: number;
      evaluator_referred_by: string | null;
      submission_author_id: string | null;
    }>;

    const updateSettleStmt = db.prepare(`
      UPDATE game_evaluations
      SET is_holder_at_settle = ?, settled_for_author_at = ?, author_cauris_awarded = ?
      WHERE id = ?
    `);

    const checkCrossEvalStmt = db.prepare(`
      SELECT 1 AS found
      FROM game_evaluations ge
      LEFT JOIN story_submissions_game ss ON ss.video_id = ge.video_id
      WHERE ge.user_id = ?
        AND COALESCE(ss.author_user_id, ge.author_user_id) = ?
      LIMIT 1
    `);

    const checkReferralStmt = db.prepare(`
      SELECT 1 AS found
      FROM user_referrals
      WHERE referred_user_id = ? AND referrer_user_id = ?
      LIMIT 1
    `);

    const getVideoAwardedSumStmt = db.prepare(`
      SELECT COALESCE(SUM(author_cauris_awarded), 0) AS total
      FROM game_evaluations
      WHERE video_id = ?
    `);

    for (const row of pending) {
      processedCount += 1;
      const authorId = row.submission_author_id || row.author_user_id;
      const holderAtSettle = isUserHolderOfSeries(db, row.user_id, row.series_id) ? 1 : 0;

      if (!authorId || authorId === row.user_id) {
        updateSettleStmt.run(holderAtSettle, nowIso, 0, row.id);
        continue;
      }

      const authorExists = db
        .prepare(`SELECT 1 FROM game_accounts WHERE user_id = ?`)
        .get(authorId);
      if (!authorExists) {
        updateSettleStmt.run(holderAtSettle, nowIso, 0, row.id);
        continue;
      }

      // 1. Compte évaluateur >= 7 jours (poids = 1)
      if (Number(row.weight) < 1) {
        updateSettleStmt.run(holderAtSettle, nowIso, 0, row.id);
        continue;
      }

      // 2. Non suspect
      if (Number(row.is_suspicious_snapshot) === 1 || Number(row.current_suspicious_rater) === 1) {
        updateSettleStmt.run(holderAtSettle, nowIso, 0, row.id);
        continue;
      }

      // 3. Non détenteur au moment du vote ET au moment du règlement 24 h
      if (Number(row.is_holder_at_eval) === 1 || holderAtSettle === 1) {
        updateSettleStmt.run(holderAtSettle, nowIso, 0, row.id);
        continue;
      }

      // 4. Pas d'invité du conteur qui évalue le conteur
      const isReferredByAuthor =
        row.evaluator_referred_by === authorId ||
        Boolean(checkReferralStmt.get(row.user_id, authorId));
      if (isReferredByAuthor) {
        updateSettleStmt.run(holderAtSettle, nowIso, 0, row.id);
        continue;
      }

      // 5. Pas d'évaluation croisée (A évalue B et B évalue A)
      const hasCrossEval = Boolean(checkCrossEvalStmt.get(authorId, row.user_id));
      if (hasCrossEval) {
        updateSettleStmt.run(holderAtSettle, nowIso, 0, row.id);
        continue;
      }

      // 6. Barème 0 / 1 / 2 / 3 selon la moyenne des 4 curseurs
      const mean = Number(row.mean_score);
      let baseCauris = 0;
      for (const tier of GAME_CONFIG.STORYTELLER_REWARD_TIERS) {
        if (mean >= tier.minMean) {
          baseCauris = tier.cauris;
          break;
        }
      }

      if (baseCauris <= 0) {
        updateSettleStmt.run(holderAtSettle, nowIso, 0, row.id);
        continue;
      }

      // 7. Plafonds 150 / vidéo et 600 / mois
      const videoRow = getVideoAwardedSumStmt.get(row.video_id) as { total: number };
      const videoRemaining = Math.max(
        0,
        GAME_CONFIG.MAX_STORYTELLER_CAURIS_PER_VIDEO - Number(videoRow?.total || 0)
      );

      const monthlyStoryteller = countMonthlyLedgerEvents(
        db,
        authorId,
        'STORYTELLER_EVAL_REWARD',
        now
      );
      const monthRemaining = Math.max(
        0,
        GAME_CONFIG.MAX_STORYTELLER_CAURIS_PER_MONTH - monthlyStoryteller.totalAmount
      );

      const award = Math.min(baseCauris, videoRemaining, monthRemaining);
      if (award <= 0) {
        updateSettleStmt.run(holderAtSettle, nowIso, 0, row.id);
        continue;
      }

      const inserted = appendLedgerEntry(db, {
        userId: authorId,
        amount: award,
        eventType: 'STORYTELLER_EVAL_REWARD',
        idempotencyKey: `storyteller_eval_${row.id}`,
        refType: 'evaluation',
        refId: row.id,
        isExternalCredit: true,
        metadata: {
          videoId: row.video_id,
          seriesId: row.series_id,
          meanScore: mean
        },
        createdAt: nowIso
      });

      if (inserted) {
        updateSettleStmt.run(holderAtSettle, nowIso, award, row.id);
        awardedCount += 1;
        totalCaurisAwarded += award;
      } else {
        updateSettleStmt.run(holderAtSettle, nowIso, 0, row.id);
      }
    }
  });

  return { processedCount, awardedCount, totalCaurisAwarded };
}

/**
 * Retourne les moyennes publiques agrégées d'une liste de vidéos
 * (lecture seule pour ResonanceFaceToFaceCard et aperçus).
 */
export function getPublicVideoAverages(
  db: GameDatabase,
  videoIds: string[]
): Record<string, VideoPublicAverages> {
  const cleanIds = Array.from(new Set(videoIds.map((id) => id.trim()).filter(Boolean)));
  const result: Record<string, VideoPublicAverages> = {};
  if (cleanIds.length === 0) return result;

  const stmt = db.prepare(`
    SELECT resonance, impact, authenticity, originality, weight
    FROM game_evaluations
    WHERE video_id = ? AND is_suspicious_snapshot = 0
  `);

  for (const vid of cleanIds) {
    const rows = stmt.all(vid) as Array<{
      resonance: number;
      impact: number;
      authenticity: number;
      originality: number;
      weight: number;
    }>;

    if (rows.length === 0) {
      result[vid] = {
        videoId: vid,
        evaluationsCount: 0,
        resonance: null,
        impact: null,
        authenticity: null,
        originality: null,
        overall: null
      };
      continue;
    }

    let wSum = 0;
    let rSum = 0;
    let iSum = 0;
    let aSum = 0;
    let oSum = 0;

    for (const row of rows) {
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

    result[vid] = {
      videoId: vid,
      evaluationsCount: rows.length,
      resonance: r,
      impact: i,
      authenticity: a,
      originality: o,
      overall: round1((r + i + a + o) / 4)
    };
  }

  return result;
}

/**
 * Retourne les évaluations personnelles du joueur connecté pour une série de vidéos.
 */
export function getUserEvaluationsForVideos(
  db: GameDatabase,
  userId: string,
  videoIds: string[]
): Record<
  string,
  {
    videoId: string;
    resonance: number;
    impact: number;
    authenticity: number;
    originality: number;
    meanScore: number;
    editableUntil: string;
    updatedAt: string;
  }
> {
  const cleanIds = Array.from(new Set(videoIds.map((id) => id.trim()).filter(Boolean)));
  const out: Record<string, any> = {};
  if (cleanIds.length === 0) return out;

  const stmt = db.prepare(`
    SELECT video_id, resonance, impact, authenticity, originality, mean_score, editable_until, updated_at
    FROM game_evaluations
    WHERE user_id = ? AND video_id = ?
  `);

  for (const vid of cleanIds) {
    const row = stmt.get(userId, vid) as
      | {
          video_id: string;
          resonance: number;
          impact: number;
          authenticity: number;
          originality: number;
          mean_score: number;
          editable_until: string;
          updated_at: string;
        }
      | undefined;

    if (row) {
      out[vid] = {
        videoId: row.video_id,
        resonance: Number(row.resonance),
        impact: Number(row.impact),
        authenticity: Number(row.authenticity),
        originality: Number(row.originality),
        meanScore: Math.round(Number(row.mean_score) * 10) / 10,
        editableUntil: row.editable_until,
        updatedAt: row.updated_at
      };
    }
  }
  return out;
}

/**
 * Réinitialisation admin réversible du drapeau suspect sur un compte.
 */
export function resetSuspiciousRaterFlag(
  db: GameDatabase,
  targetUserId: string,
  clearSnapshots = false,
  now: Date = new Date()
): { userId: string; isSuspiciousRater: false; snapshotsCleared: number } {
  const nowIso = now.toISOString();
  const exists = db
    .prepare(`SELECT user_id FROM game_accounts WHERE user_id = ?`)
    .get(targetUserId);
  if (!exists) {
    throw new GameDomainError(404, 'ACCOUNT_NOT_FOUND', 'Compte introuvable.');
  }

  let snapshotsCleared = 0;
  withTransaction(db, () => {
    db.prepare(`UPDATE game_accounts SET is_suspicious_rater = 0, updated_at = ? WHERE user_id = ?`).run(
      nowIso,
      targetUserId
    );
    if (clearSnapshots) {
      const info = db
        .prepare(
          `UPDATE game_evaluations SET is_suspicious_snapshot = 0 WHERE user_id = ? AND is_suspicious_snapshot = 1`
        )
        .run(targetUserId);
      snapshotsCleared = Number(info.changes || 0);
    }
  });

  return {
    userId: targetUserId,
    isSuspiciousRater: false,
    snapshotsCleared
  };
}

export interface DuoEvaluationState {
  duoId: string;
  evaluationsCount: number;
  userEvaluation: {
    resonance: number;
    impact: number;
    authenticity: number;
    originality: number;
    updatedAt: string;
  } | null;
  publicAverages: {
    resonance: number | null;
    impact: number | null;
    authenticity: number | null;
    originality: number | null;
  };
}

/**
 * Enregistre l'évaluation interactive d'un duo (4 curseurs 0-100 gauche ↔ droite entre A et B).
 */
export function submitDuoEvaluation(
  db: GameDatabase,
  userId: string,
  params: {
    duoId: string;
    seriesId?: string;
    resonance: number;
    impact: number;
    authenticity: number;
    originality: number;
  },
  now: Date = new Date()
): DuoEvaluationState {
  const duoId = params.duoId.trim();
  const seriesId = (params.seriesId || 'duo').trim();
  if (!duoId) {
    throw new GameDomainError(400, 'INVALID_DUO_ID', 'Identifiant du duo requis.');
  }

  const resonance = validateScoreInt(params.resonance, 'Résonance');
  const impact = validateScoreInt(params.impact, 'Impact');
  const authenticity = validateScoreInt(params.authenticity, 'Authenticité');
  const originality = validateScoreInt(params.originality, 'Originalité');
  const nowIso = now.toISOString();

  withTransaction(db, () => {
    const existing = db
      .prepare(`SELECT id FROM duo_evaluations WHERE user_id = ? AND duo_id = ?`)
      .get(userId, duoId) as { id: string } | undefined;

    if (existing) {
      db.prepare(`
        UPDATE duo_evaluations
        SET series_id = ?, resonance = ?, impact = ?, authenticity = ?, originality = ?, updated_at = ?
        WHERE id = ?
      `).run(seriesId, resonance, impact, authenticity, originality, nowIso, existing.id);
    } else {
      const id = `duo-ev-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`;
      db.prepare(`
        INSERT INTO duo_evaluations (
          id, user_id, duo_id, series_id,
          resonance, impact, authenticity, originality,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(id, userId, duoId, seriesId, resonance, impact, authenticity, originality, nowIso, nowIso);
    }
  });

  return getDuoEvaluationsState(db, userId, [duoId])[duoId];
}

export function getDuoEvaluationsState(
  db: GameDatabase,
  userId: string,
  duoIds: string[]
): Record<string, DuoEvaluationState> {
  const cleanIds = Array.from(new Set(duoIds.map((id) => id.trim()).filter(Boolean)));
  const result: Record<string, DuoEvaluationState> = {};
  if (cleanIds.length === 0) return result;

  const userStmt = db.prepare(`
    SELECT resonance, impact, authenticity, originality, updated_at
    FROM duo_evaluations
    WHERE user_id = ? AND duo_id = ?
  `);

  const avgStmt = db.prepare(`
    SELECT
      COUNT(*) AS cnt,
      AVG(resonance) AS resonance,
      AVG(impact) AS impact,
      AVG(authenticity) AS authenticity,
      AVG(originality) AS originality
    FROM duo_evaluations
    WHERE duo_id = ?
  `);

  for (const duoId of cleanIds) {
    const mine = userStmt.get(userId, duoId) as
      | {
          resonance: number;
          impact: number;
          authenticity: number;
          originality: number;
          updated_at: string;
        }
      | undefined;

    const agg = avgStmt.get(duoId) as
      | {
          cnt: number;
          resonance: number | null;
          impact: number | null;
          authenticity: number | null;
          originality: number | null;
        }
      | undefined;

    const cnt = Number(agg?.cnt || 0);
    result[duoId] = {
      duoId,
      evaluationsCount: cnt,
      userEvaluation: mine
        ? {
            resonance: Number(mine.resonance),
            impact: Number(mine.impact),
            authenticity: Number(mine.authenticity),
            originality: Number(mine.originality),
            updatedAt: mine.updated_at
          }
        : null,
      publicAverages:
        cnt > 0
          ? {
              resonance: agg?.resonance !== null && agg?.resonance !== undefined ? round1(Number(agg.resonance)) : null,
              impact: agg?.impact !== null && agg?.impact !== undefined ? round1(Number(agg.impact)) : null,
              authenticity: agg?.authenticity !== null && agg?.authenticity !== undefined ? round1(Number(agg.authenticity)) : null,
              originality: agg?.originality !== null && agg?.originality !== undefined ? round1(Number(agg.originality)) : null
            }
          : {
              resonance: null,
              impact: null,
              authenticity: null,
              originality: null
            }
    };
  }

  return result;
}


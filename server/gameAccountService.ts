import { GAME_CONFIG, QUOTED_SERIES_BY_ID } from '../src/config/gameConfig';
import { GameDatabase, withTransaction } from './gameDb';
import {
  computeAgeYearsAtDate,
  getGameDayKey,
  getGameMonthKey,
  getNextMonthlyRefillIso
} from './gameTime';

export type SeriesStaffRole = 'EFFIGIE' | 'EQUIPE';

export interface SeriesRoleAssignment {
  seriesId: string;
  role: SeriesStaffRole;
}

export interface GameAccountProfile {
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  email: string | null;
  hasBirthDate: boolean;
  isAdult: boolean;
  isTeam: boolean;
  seriesRoles: SeriesRoleAssignment[];
  isSuspiciousRater: boolean;
  referredByUserId: string | null;
  accountCreatedAt: string;
  balanceCauris: number;
  nextRefillDate: string;
  dailyEvaluationsRewardedCount: number;
  dailyEvaluationsRewardedMax: number;
  isBootstrapAdmin: boolean;
}

const BOOTSTRAP_ADMIN_EMAIL = 'romeoeshe@gmail.com';

export function getBalanceCauris(db: GameDatabase, userId: string): number {
  const row = db
    .prepare(`SELECT COALESCE(SUM(amount), 0) AS balance FROM game_ledger WHERE user_id = ?`)
    .get(userId) as { balance: number } | undefined;
  return Number(row?.balance ?? 0);
}

export function getUserSeriesRoles(db: GameDatabase, userId: string): SeriesRoleAssignment[] {
  const rows = db
    .prepare(`SELECT series_id, role FROM series_staff_roles WHERE user_id = ? ORDER BY series_id ASC`)
    .all(userId) as Array<{ series_id: string; role: SeriesStaffRole }>;
  return rows.map((r) => ({ seriesId: r.series_id, role: r.role }));
}

export function appendLedgerEntry(
  db: GameDatabase,
  params: {
    userId: string;
    amount: number;
    eventType: string;
    idempotencyKey: string;
    refType?: string | null;
    refId?: string | null;
    isExternalCredit?: boolean;
    metadata?: Record<string, unknown> | null;
    createdAt?: string;
  }
): boolean {
  const nowIso = params.createdAt || new Date().toISOString();
  const stmt = db.prepare(`
    INSERT OR IGNORE INTO game_ledger (
      user_id, amount, event_type, ref_type, ref_id,
      idempotency_key, is_external_credit, metadata_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const info = stmt.run(
    params.userId,
    Math.round(params.amount),
    params.eventType,
    params.refType ?? null,
    params.refId ?? null,
    params.idempotencyKey,
    params.isExternalCredit ? 1 : 0,
    params.metadata ? JSON.stringify(params.metadata) : null,
    nowIso
  );
  return Number(info.changes) > 0;
}

export function ensureGameAccount(
  db: GameDatabase,
  user: {
    uid: string;
    email?: string;
    emailVerified?: boolean;
    name?: string;
    picture?: string;
    referredByUserId?: string;
  },
  now: Date = new Date()
): GameAccountProfile {
  const nowIso = now.toISOString();
  const currentMonth = getGameMonthKey(now);
  const currentDay = getGameDayKey(now);

  withTransaction(db, () => {
    const existing = db
      .prepare(`SELECT user_id, account_created_at, last_refill_month, birth_date, is_adult FROM game_accounts WHERE user_id = ?`)
      .get(user.uid) as
      | {
          user_id: string;
          account_created_at: string;
          last_refill_month: string | null;
          birth_date: string | null;
          is_adult: number;
        }
      | undefined;

    if (!existing) {
      const refCandidate =
        user.referredByUserId && user.referredByUserId !== user.uid
          ? user.referredByUserId.trim().slice(0, 128)
          : null;
      const validReferrer = refCandidate
        ? (db
            .prepare(`SELECT user_id FROM game_accounts WHERE user_id = ?`)
            .get(refCandidate) as { user_id: string } | undefined)?.user_id ?? null
        : null;

      db.prepare(`
        INSERT INTO game_accounts (
          user_id, display_name, avatar_url, email,
          birth_date, is_adult, is_team, is_suspicious_rater,
          referred_by_user_id, account_created_at, last_refill_month,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, NULL, 0, 0, 0, ?, ?, ?, ?, ?)
      `).run(
        user.uid,
        (user.name || user.email?.split('@')[0] || 'Membre Gbadoo').slice(0, 120),
        user.picture || null,
        user.email || null,
        validReferrer,
        nowIso,
        currentMonth,
        nowIso,
        nowIso
      );

      if (validReferrer) {
        db.prepare(`
          INSERT OR IGNORE INTO user_referrals (
            referred_user_id, referrer_user_id, created_at
          ) VALUES (?, ?, ?)
        `).run(user.uid, validReferrer, nowIso);
      }

      appendLedgerEntry(db, {
        userId: user.uid,
        amount: GAME_CONFIG.INITIAL_SIGNUP_CAURIS,
        eventType: 'SIGNUP_GRANT',
        idempotencyKey: `signup_${user.uid}`,
        refType: 'account',
        refId: user.uid,
        isExternalCredit: true,
        metadata: { reason: "Dotation initiale d'inscription" },
        createdAt: nowIso
      });
    } else {
      // Mettre à jour nom/avatar/email non sensibles si fournis
      if (user.name || user.picture || user.email) {
        db.prepare(`
          UPDATE game_accounts
          SET display_name = COALESCE(NULLIF(?, ''), display_name),
              avatar_url = COALESCE(?, avatar_url),
              email = COALESCE(?, email),
              updated_at = ?
          WHERE user_id = ?
        `).run(user.name || '', user.picture || null, user.email || null, nowIso, user.uid);
      }

      // Recalculer la majorité dynamiquement (cas d'un mineur qui fête ses 18 ans)
      if (existing.birth_date) {
        const computedAge = computeAgeYearsAtDate(existing.birth_date, now);
        const computedAdult = computedAge !== null && computedAge >= GAME_CONFIG.MIN_ADULT_AGE ? 1 : 0;
        if (computedAdult !== Number(existing.is_adult)) {
          db.prepare(`UPDATE game_accounts SET is_adult = ?, updated_at = ? WHERE user_id = ?`).run(
            computedAdult,
            nowIso,
            user.uid
          );
        }
      }

      // Recharge mensuelle paresseuse idempotente si le mois courant est postérieur au mois d'inscription
      const signupMonth = getGameMonthKey(new Date(existing.account_created_at));
      if (signupMonth < currentMonth && existing.last_refill_month !== currentMonth) {
        const credited = appendLedgerEntry(db, {
          userId: user.uid,
          amount: GAME_CONFIG.MONTHLY_REFILL_CAURIS,
          eventType: 'MONTHLY_REFILL',
          idempotencyKey: `monthly_${currentMonth}_${user.uid}`,
          refType: 'monthly',
          refId: currentMonth,
          isExternalCredit: true,
          metadata: { month: currentMonth },
          createdAt: nowIso
        });
        if (credited || existing.last_refill_month !== currentMonth) {
          db.prepare(
            `UPDATE game_accounts SET last_refill_month = ?, updated_at = ? WHERE user_id = ?`
          ).run(currentMonth, nowIso, user.uid);
        }
      }
    }
  });

  const row = db
    .prepare(`SELECT * FROM game_accounts WHERE user_id = ?`)
    .get(user.uid) as Record<string, any>;

  const dailyEvalRow = db
    .prepare(
      `SELECT COUNT(*) AS cnt FROM game_ledger
       WHERE user_id = ? AND event_type = 'EVALUATION_REWARD'
         AND json_extract(metadata_json, '$.dayKey') = ?`
    )
    .get(user.uid, currentDay) as { cnt: number } | undefined;

  const isBootstrapAdmin =
    Boolean(user.email && user.email === BOOTSTRAP_ADMIN_EMAIL && user.emailVerified !== false);

  return {
    userId: row.user_id,
    displayName: row.display_name,
    avatarUrl: row.avatar_url || null,
    email: row.email || null,
    hasBirthDate: Boolean(row.birth_date),
    isAdult: Number(row.is_adult) === 1,
    isTeam: Number(row.is_team) === 1,
    seriesRoles: getUserSeriesRoles(db, user.uid),
    isSuspiciousRater: Number(row.is_suspicious_rater) === 1,
    referredByUserId: row.referred_by_user_id || null,
    accountCreatedAt: row.account_created_at,
    balanceCauris: getBalanceCauris(db, user.uid),
    nextRefillDate: getNextMonthlyRefillIso(now),
    dailyEvaluationsRewardedCount: Number(dailyEvalRow?.cnt ?? 0),
    dailyEvaluationsRewardedMax: GAME_CONFIG.MAX_REWARDED_EVALS_PER_DAY,
    isBootstrapAdmin
  };
}

export class GameDomainError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/**
 * Enregistre la date de naissance privée côté serveur et calcule is_adult selon Africa/Porto-Novo.
 * Refuse les dates invalides, futures ou antérieures à 1900. Refuse une modification après enregistrement.
 */
export function recordUserBirthDate(
  db: GameDatabase,
  userId: string,
  rawBirthDate: string,
  now: Date = new Date()
): { hasBirthDate: true; isAdult: boolean } {
  const trimmed = String(rawBirthDate || '').trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) {
    throw new GameDomainError(400, 'INVALID_BIRTH_DATE', 'Format de date invalide (attendu : AAAA-MM-JJ).');
  }
  const year = Number(match[1]);
  if (year < 1900) {
    throw new GameDomainError(400, 'INVALID_BIRTH_DATE', 'Date de naissance invalide.');
  }

  const age = computeAgeYearsAtDate(trimmed, now);
  if (age === null || age < 0 || age > 130) {
    throw new GameDomainError(400, 'INVALID_BIRTH_DATE', 'Date de naissance invalide ou future.');
  }

  const isAdult = age >= GAME_CONFIG.MIN_ADULT_AGE;
  const nowIso = now.toISOString();

  withTransaction(db, () => {
    const existing = db
      .prepare(`SELECT birth_date FROM game_accounts WHERE user_id = ?`)
      .get(userId) as { birth_date: string | null } | undefined;

    if (!existing) {
      throw new GameDomainError(404, 'ACCOUNT_NOT_FOUND', 'Compte introuvable.');
    }
    if (existing.birth_date) {
      throw new GameDomainError(
        409,
        'BIRTH_DATE_ALREADY_SET',
        'Votre date de naissance est déjà enregistrée.'
      );
    }

    db.prepare(
      `UPDATE game_accounts SET birth_date = ?, is_adult = ?, updated_at = ? WHERE user_id = ?`
    ).run(trimmed, isAdult ? 1 : 0, nowIso, userId);
  });

  return { hasBirthDate: true, isAdult };
}

/**
 * Liquide sans frais (0 % de commission) toutes les positions d'un utilisateur sur une série
 * ou sur toutes les séries (lorsqu'un rôle d'égérie ou d'équipe est attribué).
 */
function liquidateUserPositionsFeeFreeInTx(
  db: GameDatabase,
  userId: string,
  seriesIdFilter: string | null,
  reason: string,
  nowIso: string
): { liquidatedSeries: string[]; creditedCauris: number } {
  const lotsQuery = seriesIdFilter
    ? db.prepare(
        `SELECT id, series_id, shares_remaining FROM game_position_lots
         WHERE user_id = ? AND series_id = ? AND shares_remaining > 0`
      )
    : db.prepare(
        `SELECT id, series_id, shares_remaining FROM game_position_lots
         WHERE user_id = ? AND shares_remaining > 0`
      );

  const lots = (seriesIdFilter ? lotsQuery.all(userId, seriesIdFilter) : lotsQuery.all(userId)) as Array<{
    id: string;
    series_id: string;
    shares_remaining: number;
  }>;

  if (lots.length === 0) {
    return { liquidatedSeries: [], creditedCauris: 0 };
  }

  const sharesBySeries = new Map<string, number>();
  for (const lot of lots) {
    sharesBySeries.set(lot.series_id, (sharesBySeries.get(lot.series_id) || 0) + Number(lot.shares_remaining));
    db.prepare(`UPDATE game_position_lots SET shares_remaining = 0 WHERE id = ?`).run(lot.id);
  }

  let totalCredited = 0;
  const liquidatedSeries: string[] = [];

  for (const [seriesId, shares] of sharesBySeries.entries()) {
    const stateRow = db
      .prepare(`SELECT current_price FROM series_market_state WHERE series_id = ?`)
      .get(seriesId) as { current_price: number } | undefined;
    const unitPrice = Number(stateRow?.current_price ?? GAME_CONFIG.STARTING_PRICE);
    const grossCauris = Math.round(shares * unitPrice);
    const orderId = `liq-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    db.prepare(`
      INSERT INTO game_orders (
        id, user_id, series_id, side, shares, unit_price,
        gross_cauris, fee_cauris, net_cauris, created_at
      ) VALUES (?, ?, ?, 'SELL', ?, ?, ?, 0, ?, ?)
    `).run(orderId, userId, seriesId, shares, unitPrice, grossCauris, grossCauris, nowIso);

    if (grossCauris > 0) {
      appendLedgerEntry(db, {
        userId,
        amount: grossCauris,
        eventType: 'ROLE_LIQUIDATION',
        idempotencyKey: `role_liq_${orderId}`,
        refType: 'order',
        refId: orderId,
        isExternalCredit: false,
        metadata: { seriesId, shares, unitPrice, feeCauris: 0, reason },
        createdAt: nowIso
      });
    }

    totalCredited += grossCauris;
    liquidatedSeries.push(seriesId);
  }

  return { liquidatedSeries, creditedCauris: totalCredited };
}

export function setUserTeamRole(
  db: GameDatabase,
  targetUserId: string,
  isTeam: boolean,
  now: Date = new Date()
): { isTeam: boolean; liquidatedSeries: string[]; creditedCauris: number } {
  const nowIso = now.toISOString();
  let liquidation = { liquidatedSeries: [] as string[], creditedCauris: 0 };

  withTransaction(db, () => {
    const exists = db
      .prepare(`SELECT user_id FROM game_accounts WHERE user_id = ?`)
      .get(targetUserId) as { user_id: string } | undefined;
    if (!exists) {
      throw new GameDomainError(404, 'ACCOUNT_NOT_FOUND', 'Compte introuvable.');
    }

    db.prepare(`UPDATE game_accounts SET is_team = ?, updated_at = ? WHERE user_id = ?`).run(
      isTeam ? 1 : 0,
      nowIso,
      targetUserId
    );

    if (isTeam) {
      liquidation = liquidateUserPositionsFeeFreeInTx(
        db,
        targetUserId,
        null,
        'Attribution rôle équipe Gbadoo',
        nowIso
      );
    }
  });

  return { isTeam, ...liquidation };
}

export function setUserSeriesRole(
  db: GameDatabase,
  targetUserId: string,
  seriesId: string,
  role: SeriesStaffRole | null,
  now: Date = new Date()
): { seriesRoles: SeriesRoleAssignment[]; liquidatedSeries: string[]; creditedCauris: number } {
  if (!QUOTED_SERIES_BY_ID[seriesId]) {
    throw new GameDomainError(400, 'INVALID_SERIES_ID', 'Série cotée inconnue.');
  }

  const nowIso = now.toISOString();
  let liquidation = { liquidatedSeries: [] as string[], creditedCauris: 0 };

  withTransaction(db, () => {
    const exists = db
      .prepare(`SELECT user_id FROM game_accounts WHERE user_id = ?`)
      .get(targetUserId) as { user_id: string } | undefined;
    if (!exists) {
      throw new GameDomainError(404, 'ACCOUNT_NOT_FOUND', 'Compte introuvable.');
    }

    if (role === null) {
      db.prepare(`DELETE FROM series_staff_roles WHERE series_id = ? AND user_id = ?`).run(
        seriesId,
        targetUserId
      );
    } else {
      db.prepare(`
        INSERT INTO series_staff_roles (series_id, user_id, role, created_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(series_id, user_id) DO UPDATE SET role = excluded.role
      `).run(seriesId, targetUserId, role, nowIso);

      liquidation = liquidateUserPositionsFeeFreeInTx(
        db,
        targetUserId,
        seriesId,
        `Attribution rôle ${role} sur ${seriesId}`,
        nowIso
      );
    }
  });

  return {
    seriesRoles: getUserSeriesRoles(db, targetUserId),
    ...liquidation
  };
}

/**
 * Recharge mensuelle automatique le 1er du mois (et rattrapage idempotent tout au long du mois)
 * pour tous les comptes créés avant le mois en cours.
 */
export function runMonthlyRefills(
  db: GameDatabase,
  now: Date = new Date()
): { monthKey: string; creditedCount: number } {
  const currentMonth = getGameMonthKey(now);
  const nowIso = now.toISOString();
  let creditedCount = 0;

  withTransaction(db, () => {
    const accounts = db
      .prepare(`SELECT user_id, account_created_at, last_refill_month FROM game_accounts`)
      .all() as Array<{ user_id: string; account_created_at: string; last_refill_month: string | null }>;

    const updateLastRefill = db.prepare(
      `UPDATE game_accounts SET last_refill_month = ?, updated_at = ? WHERE user_id = ?`
    );

    for (const acc of accounts) {
      const signupMonth = getGameMonthKey(new Date(acc.account_created_at));
      if (signupMonth >= currentMonth) continue;
      if (acc.last_refill_month === currentMonth) continue;

      const inserted = appendLedgerEntry(db, {
        userId: acc.user_id,
        amount: GAME_CONFIG.MONTHLY_REFILL_CAURIS,
        eventType: 'MONTHLY_REFILL',
        idempotencyKey: `monthly_${currentMonth}_${acc.user_id}`,
        refType: 'monthly',
        refId: currentMonth,
        isExternalCredit: true,
        metadata: { month: currentMonth },
        createdAt: nowIso
      });

      if (inserted) {
        creditedCount += 1;
      }
      updateLastRefill.run(currentMonth, nowIso, acc.user_id);
    }
  });

  return { monthKey: currentMonth, creditedCount };
}

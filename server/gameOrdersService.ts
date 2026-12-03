import crypto from 'node:crypto';
import {
  GAME_CONFIG,
  GAME_DISCLAIMER,
  MARKET_NAME,
  QUOTED_SERIES_BY_ID,
  QUOTED_SERIES_CATALOG
} from '../src/config/gameConfig';
import { GameDatabase, withTransaction } from './gameDb';
import {
  appendLedgerEntry,
  GameDomainError,
  getBalanceCauris,
  getUserSeriesRoles
} from './gameAccountService';
import { isGlobalLaunched } from './gamePricing';
import { getUserDenicheurRank } from './gameLeaderboardsService';
import { addHoursIso, getGameDayKey, getNextMonthlyRefillIso } from './gameTime';

export type OrderSide = 'BUY' | 'SELL';

export interface PlacedOrderResult {
  orderId: string;
  seriesId: string;
  seriesTitle: string;
  side: OrderSide;
  shares: number;
  unitPrice: number;
  grossCauris: number;
  feeCauris: number;
  netCauris: number;
  balanceCauris: number;
  createdAt: string;
  disclaimer: string;
}

export interface PortfolioPositionItem {
  seriesId: string;
  seriesTitle: string;
  family: 'DUO' | 'FOCUS';
  posterUrl: string;
  sharesTotal: number;
  sharesUnlocked: number;
  sharesLocked: number;
  nextUnlockAt: string | null;
  avgPurchasePrice: number;
  currentPrice: number;
  costBasisCauris: number;
  currentValueCauris: number;
  unrealizedDiffCauris: number;
  unrealizedDiffPct: number;
  portfolioWeightPct: number;
  isAtOrAboveCap: boolean;
}

export interface PortfolioOrderItem {
  id: string;
  seriesId: string;
  seriesTitle: string;
  side: OrderSide;
  shares: number;
  unitPrice: number;
  grossCauris: number;
  feeCauris: number;
  netCauris: number;
  createdAt: string;
}

export interface PortfolioHistoryPoint {
  dayKey: string;
  valueCauris: number;
}

export interface UserPortfolioResponse {
  marketName: string;
  disclaimer: string;
  balanceCauris: number;
  holdingsValueCauris: number;
  totalPortfolioValueCauris: number;
  nextRefillDate: string;
  monthlyRefillCauris: number;
  leaderboardRank: number | null;
  isTeam: boolean;
  excludedSeriesIds: string[];
  positions: PortfolioPositionItem[];
  orders: PortfolioOrderItem[];
  valueHistory: PortfolioHistoryPoint[];
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function getEffectiveSeriesPriceInTx(db: GameDatabase, seriesId: string): number {
  const globalLaunched = isGlobalLaunched(db);
  const row = db
    .prepare(`SELECT is_launched, current_price FROM series_market_state WHERE series_id = ?`)
    .get(seriesId) as { is_launched: number; current_price: number } | undefined;
  if (!row || !globalLaunched || Number(row.is_launched) !== 1) {
    return GAME_CONFIG.STARTING_PRICE;
  }
  return round2(Number(row.current_price));
}

/**
 * Exécute un ordre atomique BUY ou SELL en cauris fictifs côté serveur :
 * - Réservé aux comptes >= 18 ans (vérifié côté serveur)
 * - Refusé aux membres de l'équipe Gbadoo et aux égéries/équipe de la série concernée
 * - Parts entières >= 1 uniquement
 * - Frais fictifs de 1 % (min 1 cauri) retirés du jeu (ORDER_FEE_BURN dans game_ledger)
 * - Délai de revente de 24 h par lot (FIFO sur unlocked_at <= now)
 * - Plafond de 40 % de la valeur pré-ordre hors frais sur une seule série à l'achat
 *   (si la hausse fait dépasser 40 %, l'utilisateur garde ses parts mais ne peut plus en racheter)
 */
export function placeGameOrder(
  db: GameDatabase,
  userId: string,
  params: { seriesId: string; side: OrderSide; shares: number },
  now: Date = new Date()
): PlacedOrderResult {
  const seriesDef = QUOTED_SERIES_BY_ID[params.seriesId];
  if (!seriesDef) {
    throw new GameDomainError(400, 'INVALID_SERIES_ID', 'Série cotée inconnue ou non négociable.');
  }

  if (params.side !== 'BUY' && params.side !== 'SELL') {
    throw new GameDomainError(400, 'INVALID_ORDER_SIDE', 'Sens d’ordre invalide (BUY ou SELL requis).');
  }

  if (!Number.isInteger(params.shares) || params.shares < GAME_CONFIG.MIN_SHARES_PER_ORDER) {
    throw new GameDomainError(
      400,
      'INVALID_SHARES',
      'Le nombre de parts doit être un entier positif (minimum 1).'
    );
  }

  const nowIso = now.toISOString();
  let result!: PlacedOrderResult;

  withTransaction(db, () => {
    const account = db
      .prepare(`SELECT user_id, birth_date, is_adult, is_team FROM game_accounts WHERE user_id = ?`)
      .get(userId) as
      | { user_id: string; birth_date: string | null; is_adult: number; is_team: number }
      | undefined;

    if (!account) {
      throw new GameDomainError(404, 'ACCOUNT_NOT_FOUND', 'Compte introuvable.');
    }
    if (account.birth_date && Number(account.is_adult) !== 1) {
      throw new GameDomainError(
        403,
        'MINOR_RESTRICTED',
        `${MARKET_NAME} est réservé aux personnes majeures (18 ans et plus).`
      );
    }
    if (Number(account.is_team) === 1) {
      throw new GameDomainError(
        403,
        'ROLE_EXCLUDED',
        'Les membres de l’équipe Yonywood ne peuvent pas détenir ou négocier de parts.'
      );
    }

    const staffRole = db
      .prepare(`SELECT role FROM series_staff_roles WHERE series_id = ? AND user_id = ?`)
      .get(params.seriesId, userId) as { role: string } | undefined;
    if (staffRole) {
      throw new GameDomainError(
        403,
        'ROLE_EXCLUDED',
        'Les égéries et membres d’équipe d’une série ne peuvent pas négocier de parts sur leur propre série.'
      );
    }

    const unitPrice = getEffectiveSeriesPriceInTx(db, params.seriesId);
    const grossCauris = Math.max(1, Math.round(params.shares * unitPrice));
    const feeCauris = Math.max(
      GAME_CONFIG.MIN_ORDER_FEE_CAURIS,
      Math.round(grossCauris * GAME_CONFIG.ORDER_FEE_RATE)
    );
    const orderId = `ord-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`;
    const balanceBefore = getBalanceCauris(db, userId);

    if (params.side === 'BUY') {
      const totalDebit = grossCauris + feeCauris;
      if (balanceBefore < totalDebit) {
        throw new GameDomainError(
          400,
          'INSUFFICIENT_BALANCE',
          feeCauris > 0
            ? `Solde insuffisant : ${totalDebit} yonits requis (frais de ${feeCauris} ${feeCauris > 1 ? 'yonits' : 'yonit'} inclus), solde actuel ${balanceBefore} yonits.`
            : `Solde insuffisant : ${totalDebit} yonits requis, solde actuel ${balanceBefore} yonits.`
        );
      }

      // Valeur pré-ordre hors frais du portefeuille et de la série ciblée
      const globalLaunched = isGlobalLaunched(db);
      const lots = db
        .prepare(
          `SELECT l.series_id, l.shares_remaining, s.is_launched, s.current_price
           FROM game_position_lots l
           JOIN series_market_state s ON s.series_id = l.series_id
           WHERE l.user_id = ? AND l.shares_remaining > 0`
        )
        .all(userId) as Array<{
        series_id: string;
        shares_remaining: number;
        is_launched: number;
        current_price: number;
      }>;

      let holdingsValueBefore = 0;
      let targetSeriesValueBefore = 0;
      for (const lot of lots) {
        const price =
          globalLaunched && Number(lot.is_launched) === 1
            ? round2(Number(lot.current_price))
            : GAME_CONFIG.STARTING_PRICE;
        const val = Number(lot.shares_remaining) * price;
        holdingsValueBefore += val;
        if (lot.series_id === params.seriesId) {
          targetSeriesValueBefore += val;
        }
      }

      const preOrderPortfolioValue = balanceBefore + holdingsValueBefore;
      const maxAllowedSeriesValue =
        preOrderPortfolioValue * GAME_CONFIG.MAX_PORTFOLIO_SERIES_SHARE;
      const postOrderTargetValue = targetSeriesValueBefore + grossCauris;

      if (postOrderTargetValue > maxAllowedSeriesValue + 1e-6) {
        throw new GameDomainError(
          400,
          'SERIES_CAP_EXCEEDED',
          `Plafond de 40 % atteint sur ${seriesDef.title} : maximum ${Math.floor(maxAllowedSeriesValue)} yonits sur une même série.`
        );
      }

      db.prepare(`
        INSERT INTO game_orders (
          id, user_id, series_id, side, shares, unit_price,
          gross_cauris, fee_cauris, net_cauris, created_at
        ) VALUES (?, ?, ?, 'BUY', ?, ?, ?, ?, ?, ?)
      `).run(
        orderId,
        userId,
        params.seriesId,
        params.shares,
        unitPrice,
        grossCauris,
        feeCauris,
        totalDebit,
        nowIso
      );

      const lotId = `lot-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`;
      const unlockedAt = addHoursIso(now, GAME_CONFIG.SELL_LOCK_HOURS);
      db.prepare(`
        INSERT INTO game_position_lots (
          id, user_id, series_id, order_id, shares_initial, shares_remaining,
          unit_price, unlocked_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        lotId,
        userId,
        params.seriesId,
        orderId,
        params.shares,
        params.shares,
        unitPrice,
        unlockedAt,
        nowIso
      );

      appendLedgerEntry(db, {
        userId,
        amount: -grossCauris,
        eventType: 'ORDER_BUY',
        idempotencyKey: `order_buy_${orderId}`,
        refType: 'order',
        refId: orderId,
        isExternalCredit: false,
        metadata: {
          seriesId: params.seriesId,
          shares: params.shares,
          unitPrice
        },
        createdAt: nowIso
      });

      if (feeCauris > 0) {
        appendLedgerEntry(db, {
          userId,
          amount: -feeCauris,
          eventType: 'ORDER_FEE_BURN',
          idempotencyKey: `order_fee_${orderId}`,
          refType: 'order',
          refId: orderId,
          isExternalCredit: false,
          metadata: {
            seriesId: params.seriesId,
            side: 'BUY',
            feeRate: GAME_CONFIG.ORDER_FEE_RATE
          },
          createdAt: nowIso
        });
      }

      result = {
        orderId,
        seriesId: params.seriesId,
        seriesTitle: seriesDef.title,
        side: 'BUY',
        shares: params.shares,
        unitPrice,
        grossCauris,
        feeCauris,
        netCauris: totalDebit,
        balanceCauris: getBalanceCauris(db, userId),
        createdAt: nowIso,
        disclaimer: GAME_DISCLAIMER
      };
      return;
    }

    // SELL : FIFO sur les lots débloqués (>= 24 h après achat)
    const seriesLots = db
      .prepare(
        `SELECT id, shares_remaining, unlocked_at
         FROM game_position_lots
         WHERE user_id = ? AND series_id = ? AND shares_remaining > 0
         ORDER BY unlocked_at ASC, created_at ASC`
      )
      .all(userId, params.seriesId) as Array<{
      id: string;
      shares_remaining: number;
      unlocked_at: string;
    }>;

    let totalSharesHeld = 0;
    let unlockedShares = 0;
    let nextLockedAt: string | null = null;

    for (const lot of seriesLots) {
      const rem = Number(lot.shares_remaining);
      totalSharesHeld += rem;
      if (lot.unlocked_at <= nowIso) {
        unlockedShares += rem;
      } else if (!nextLockedAt || lot.unlocked_at < nextLockedAt) {
        nextLockedAt = lot.unlocked_at;
      }
    }

    if (totalSharesHeld < params.shares) {
      throw new GameDomainError(
        400,
        'INSUFFICIENT_SHARES',
        `Vous détenez ${totalSharesHeld} part(s) sur cette série.`
      );
    }

    if (unlockedShares < params.shares) {
      throw new GameDomainError(
        400,
        'SELL_LOCKED',
        `Chaque part doit être conservée au moins 24 h avant revente (${unlockedShares} part(s) disponible(s) actuellement).`,
      );
    }

    let remainingToSell = params.shares;
    const updateLot = db.prepare(`UPDATE game_position_lots SET shares_remaining = ? WHERE id = ?`);
    for (const lot of seriesLots) {
      if (remainingToSell <= 0) break;
      if (lot.unlocked_at > nowIso) continue;
      const available = Number(lot.shares_remaining);
      const take = Math.min(available, remainingToSell);
      if (take > 0) {
        updateLot.run(available - take, lot.id);
        remainingToSell -= take;
      }
    }

    const netProceeds = Math.max(0, grossCauris - feeCauris);

    db.prepare(`
      INSERT INTO game_orders (
        id, user_id, series_id, side, shares, unit_price,
        gross_cauris, fee_cauris, net_cauris, created_at
      ) VALUES (?, ?, ?, 'SELL', ?, ?, ?, ?, ?, ?)
    `).run(
      orderId,
      userId,
      params.seriesId,
      params.shares,
      unitPrice,
      grossCauris,
      feeCauris,
      netProceeds,
      nowIso
    );

    appendLedgerEntry(db, {
      userId,
      amount: grossCauris,
      eventType: 'ORDER_SELL',
      idempotencyKey: `order_sell_${orderId}`,
      refType: 'order',
      refId: orderId,
      isExternalCredit: false,
      metadata: {
        seriesId: params.seriesId,
        shares: params.shares,
        unitPrice
      },
      createdAt: nowIso
    });

    if (feeCauris > 0) {
      appendLedgerEntry(db, {
        userId,
        amount: -feeCauris,
        eventType: 'ORDER_FEE_BURN',
        idempotencyKey: `order_fee_${orderId}`,
        refType: 'order',
        refId: orderId,
        isExternalCredit: false,
        metadata: {
          seriesId: params.seriesId,
          side: 'SELL',
          feeRate: GAME_CONFIG.ORDER_FEE_RATE
        },
        createdAt: nowIso
      });
    }

    result = {
      orderId,
      seriesId: params.seriesId,
      seriesTitle: seriesDef.title,
      side: 'SELL',
      shares: params.shares,
      unitPrice,
      grossCauris,
      feeCauris,
      netCauris: netProceeds,
      balanceCauris: getBalanceCauris(db, userId),
      createdAt: nowIso,
      disclaimer: GAME_DISCLAIMER
    };
  });

  return result;
}

/**
 * Retourne le portefeuille complet du joueur authentifié côté serveur.
 */
export function getUserPortfolio(
  db: GameDatabase,
  userId: string,
  now: Date = new Date()
): UserPortfolioResponse {
  const nowIso = now.toISOString();
  const account = db
    .prepare(`SELECT user_id, is_team FROM game_accounts WHERE user_id = ?`)
    .get(userId) as { user_id: string; is_team: number } | undefined;

  if (!account) {
    throw new GameDomainError(404, 'ACCOUNT_NOT_FOUND', 'Compte introuvable.');
  }

  const balanceCauris = getBalanceCauris(db, userId);
  const globalLaunched = isGlobalLaunched(db);
  const staffRoles = getUserSeriesRoles(db, userId);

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

  const lots = db
    .prepare(
      `SELECT series_id, shares_remaining, unit_price, unlocked_at
       FROM game_position_lots
       WHERE user_id = ? AND shares_remaining > 0`
    )
    .all(userId) as Array<{
    series_id: string;
    shares_remaining: number;
    unit_price: number;
    unlocked_at: string;
  }>;

  type PosAgg = {
    sharesTotal: number;
    sharesUnlocked: number;
    sharesLocked: number;
    nextUnlockAt: string | null;
    costBasis: number;
  };
  const bySeries = new Map<string, PosAgg>();

  for (const lot of lots) {
    const rem = Number(lot.shares_remaining);
    const agg = bySeries.get(lot.series_id) || {
      sharesTotal: 0,
      sharesUnlocked: 0,
      sharesLocked: 0,
      nextUnlockAt: null,
      costBasis: 0
    };
    agg.sharesTotal += rem;
    agg.costBasis += rem * Number(lot.unit_price);
    if (lot.unlocked_at <= nowIso) {
      agg.sharesUnlocked += rem;
    } else {
      agg.sharesLocked += rem;
      if (!agg.nextUnlockAt || lot.unlocked_at < agg.nextUnlockAt) {
        agg.nextUnlockAt = lot.unlocked_at;
      }
    }
    bySeries.set(lot.series_id, agg);
  }

  let holdingsValueCauris = 0;
  for (const [seriesId, agg] of bySeries.entries()) {
    const currentPrice = priceMap.get(seriesId) ?? GAME_CONFIG.STARTING_PRICE;
    holdingsValueCauris += agg.sharesTotal * currentPrice;
  }
  holdingsValueCauris = Math.round(holdingsValueCauris);
  const totalPortfolioValueCauris = balanceCauris + holdingsValueCauris;

  const positions: PortfolioPositionItem[] = [];
  for (const series of QUOTED_SERIES_CATALOG) {
    const agg = bySeries.get(series.id);
    if (!agg || agg.sharesTotal <= 0) continue;

    const currentPrice = priceMap.get(series.id) ?? GAME_CONFIG.STARTING_PRICE;
    const avgPurchasePrice = round2(agg.costBasis / agg.sharesTotal);
    const currentValueCauris = Math.round(agg.sharesTotal * currentPrice);
    const costBasisCauris = Math.round(agg.costBasis);
    const unrealizedDiffCauris = currentValueCauris - costBasisCauris;
    const unrealizedDiffPct =
      costBasisCauris > 0 ? round2((unrealizedDiffCauris / costBasisCauris) * 100) : 0;
    const portfolioWeightPct =
      totalPortfolioValueCauris > 0
        ? round2((currentValueCauris / totalPortfolioValueCauris) * 100)
        : 0;

    positions.push({
      seriesId: series.id,
      seriesTitle: series.title,
      family: series.family,
      posterUrl: series.posterUrl,
      sharesTotal: agg.sharesTotal,
      sharesUnlocked: agg.sharesUnlocked,
      sharesLocked: agg.sharesLocked,
      nextUnlockAt: agg.nextUnlockAt,
      avgPurchasePrice,
      currentPrice,
      costBasisCauris,
      currentValueCauris,
      unrealizedDiffCauris,
      unrealizedDiffPct,
      portfolioWeightPct,
      isAtOrAboveCap: portfolioWeightPct >= GAME_CONFIG.MAX_PORTFOLIO_SERIES_SHARE * 100 - 0.01
    });
  }

  positions.sort((a, b) => b.currentValueCauris - a.currentValueCauris);

  const orderRows = db
    .prepare(
      `SELECT id, series_id, side, shares, unit_price, gross_cauris, fee_cauris, net_cauris, created_at
       FROM game_orders
       WHERE user_id = ?
       ORDER BY created_at DESC
       LIMIT 60`
    )
    .all(userId) as Array<{
    id: string;
    series_id: string;
    side: OrderSide;
    shares: number;
    unit_price: number;
    gross_cauris: number;
    fee_cauris: number;
    net_cauris: number;
    created_at: string;
  }>;

  const orders: PortfolioOrderItem[] = orderRows.map((o) => ({
    id: o.id,
    seriesId: o.series_id,
    seriesTitle: QUOTED_SERIES_BY_ID[o.series_id]?.title || o.series_id,
    side: o.side,
    shares: Number(o.shares),
    unitPrice: round2(Number(o.unit_price)),
    grossCauris: Number(o.gross_cauris),
    feeCauris: Number(o.fee_cauris),
    netCauris: Number(o.net_cauris),
    createdAt: o.created_at
  }));

  // Courbe d'évolution quotidienne du portefeuille
  const snapshotRows = db
    .prepare(
      `SELECT day_key, closing_value_cauris
       FROM daily_portfolio_snapshots
       WHERE user_id = ?
       ORDER BY day_key ASC
       LIMIT 60`
    )
    .all(userId) as Array<{ day_key: string; closing_value_cauris: number }>;

  const todayKey = getGameDayKey(now);
  const valueHistory: PortfolioHistoryPoint[] = snapshotRows.map((s) => ({
    dayKey: s.day_key,
    valueCauris: Math.round(Number(s.closing_value_cauris))
  }));
  const todayIdx = valueHistory.findIndex((h) => h.dayKey === todayKey);
  if (todayIdx >= 0) {
    valueHistory[todayIdx] = { dayKey: todayKey, valueCauris: totalPortfolioValueCauris };
  } else {
    valueHistory.push({ dayKey: todayKey, valueCauris: totalPortfolioValueCauris });
  }

  return {
    marketName: MARKET_NAME,
    disclaimer: GAME_DISCLAIMER,
    balanceCauris,
    holdingsValueCauris,
    totalPortfolioValueCauris,
    nextRefillDate: getNextMonthlyRefillIso(now),
    monthlyRefillCauris: GAME_CONFIG.MONTHLY_REFILL_CAURIS,
    leaderboardRank: Number(account.is_team) === 1 ? null : getUserDenicheurRank(db, userId, now),
    isTeam: Number(account.is_team) === 1,
    excludedSeriesIds: staffRoles.map((r) => r.seriesId),
    positions,
    orders,
    valueHistory
  };
}

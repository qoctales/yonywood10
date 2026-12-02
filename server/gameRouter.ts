import express, { type Request, type Response, type NextFunction } from 'express';
import { GAME_DISCLAIMER, MARKET_NAME } from '../src/config/gameConfig';
import { GameDatabase } from './gameDb';
import { VerifiedFirebaseUser, verifyFirebaseIdToken } from './firebaseJwt';
import {
  ensureGameAccount,
  GameAccountProfile,
  GameDomainError,
  recordUserBirthDate,
  runMonthlyRefills,
  SeriesStaffRole,
  setUserSeriesRole,
  setUserTeamRole
} from './gameAccountService';
import {
  getAllSeriesStats,
  getSerieStats,
  setLaunchState,
  tickAllSeriesPrices
} from './gamePricing';
import { getUserPortfolio, placeGameOrder } from './gameOrdersService';
import {
  getDuoEvaluationsState,
  getPublicVideoAverages,
  getUserEvaluationsForVideos,
  getWatchProgressForUser,
  recordActiveWatchProgress,
  registerValidatedStory,
  resetSuspiciousRaterFlag,
  settleMatureEvaluations,
  submitDuoEvaluation,
  submitGameEvaluation
} from './gameEvaluationsService';
import {
  getAuthorStoryStats,
  getLeaderboards,
  LeaderboardWindow
} from './gameLeaderboardsService';

export interface GameRouterOptions {
  db: GameDatabase;
  verifyToken?: (token: string) => Promise<VerifiedFirebaseUser>;
  nowProvider?: () => Date;
  allowGuestFallback?: boolean;
}

export interface AuthenticatedGameRequest extends Request {
  gameUser?: VerifiedFirebaseUser;
  gameAccount?: GameAccountProfile;
}

export function createGameRouter(options: GameRouterOptions): express.Router {
  const { db } = options;
  const verifyToken =
    options.verifyToken || ((token: string) => verifyFirebaseIdToken(token));
  const getNow = options.nowProvider || (() => new Date());

  const router = express.Router();

  const allowGuestFallback = Boolean(options.allowGuestFallback);

  const requireAuth = async (
    req: AuthenticatedGameRequest,
    res: Response,
    next: NextFunction
  ) => {
    const authHeader = req.headers.authorization || '';
    const match = /^Bearer\s+(.+)$/i.exec(authHeader);
    const referredBy =
      typeof req.query.ref === 'string' && req.query.ref.trim() ? req.query.ref.trim() : undefined;

    if (!match || !match[1]) {
      if (allowGuestFallback) {
        const rawPreviewUid = req.header('x-preview-user-id')?.trim() || '';
        const previewUid = /^preview-[a-zA-Z0-9_-]{4,64}$/.test(rawPreviewUid)
          ? rawPreviewUid
          : 'preview-gbadoo-guest';
        const guestUser: VerifiedFirebaseUser = {
          uid: previewUid,
          email: '',
          emailVerified: false,
          name: 'Producteur Invité'
        };
        req.gameUser = guestUser;
        req.gameAccount = ensureGameAccount(
          db,
          { ...guestUser, referredByUserId: referredBy },
          getNow()
        );
        next();
        return;
      }
      res.status(401).json({ error: 'Authentification requise.' });
      return;
    }

    try {
      const verified = await verifyToken(match[1].trim());
      req.gameUser = verified;
      req.gameAccount = ensureGameAccount(db, { ...verified, referredByUserId: referredBy }, getNow());
      next();
    } catch {
      res.status(401).json({ error: 'Jeton d’authentification invalide ou expiré.' });
    }
  };

  const requireAdult = (
    req: AuthenticatedGameRequest,
    res: Response,
    next: NextFunction
  ) => {
    const account = req.gameAccount;
    if (!account) {
      res.status(401).json({ error: 'Authentification requise.' });
      return;
    }
    if (!account.hasBirthDate) {
      res.status(403).json({
        code: 'BIRTH_DATE_REQUIRED',
        error: `Renseignez votre date de naissance pour accéder à ${MARKET_NAME}.`
      });
      return;
    }
    if (!account.isAdult) {
      res.status(403).json({
        code: 'MINOR_RESTRICTED',
        error: `${MARKET_NAME} est réservé aux personnes majeures (18 ans et plus).`
      });
      return;
    }
    next();
  };

  const handleDomainError = (res: Response, err: unknown) => {
    if (err instanceof GameDomainError) {
      res.status(err.status).json({ code: err.code, error: err.message });
      return;
    }
    const msg = err instanceof Error ? err.message : 'Erreur serveur.';
    res.status(500).json({ error: msg });
  };

  // Endpoint public de métadonnées non sensibles du jeu
  router.get('/meta', (_req: Request, res: Response) => {
    const globalRow = db
      .prepare(`SELECT value FROM game_global_config WHERE key = 'is_launched'`)
      .get() as { value: string } | undefined;
    res.json({
      marketName: MARKET_NAME,
      disclaimer: GAME_DISCLAIMER,
      isLaunched: globalRow?.value === 'true'
    });
  });

  // Profil de jeu de l'utilisateur authentifié (jamais de birth_date brute exposée)
  router.get('/me', requireAuth, (req: AuthenticatedGameRequest, res: Response) => {
    const profile = req.gameAccount!;

    res.json({
      marketName: MARKET_NAME,
      disclaimer: GAME_DISCLAIMER,
      account: {
        userId: profile.userId,
        displayName: profile.displayName,
        avatarUrl: profile.avatarUrl,
        hasBirthDate: profile.hasBirthDate,
        isAdult: profile.isAdult,
        isTeam: profile.isTeam,
        seriesRoles: profile.seriesRoles,
        isSuspiciousRater: profile.isSuspiciousRater,
        accountCreatedAt: profile.accountCreatedAt,
        balanceCauris: profile.balanceCauris,
        nextRefillDate: profile.nextRefillDate,
        dailyEvaluationsRewardedCount: profile.dailyEvaluationsRewardedCount,
        dailyEvaluationsRewardedMax: profile.dailyEvaluationsRewardedMax,
        isAdmin: profile.isBootstrapAdmin || profile.isTeam
      }
    });
  });

  // Enregistrement unique de la date de naissance à l'entrée du jeu (stockée côté serveur uniquement)
  router.post('/birth-date', requireAuth, (req: AuthenticatedGameRequest, res: Response) => {
    try {
      const birthDate = typeof req.body?.birthDate === 'string' ? req.body.birthDate : '';
      const result = recordUserBirthDate(db, req.gameAccount!.userId, birthDate, getNow());
      res.json({
        hasBirthDate: result.hasBirthDate,
        isAdult: result.isAdult,
        message: result.isAdult
          ? `Accès à ${MARKET_NAME} activé.`
          : `${MARKET_NAME} est réservé aux personnes majeures (18 ans et plus). Vous pouvez continuer à regarder, évaluer et raconter des histoires.`
      });
    } catch (err) {
      handleDomainError(res, err);
    }
  });

  // Vérification serveur stricte d'accès majeur au marché
  router.get('/market/guard', requireAuth, requireAdult, (req: AuthenticatedGameRequest, res: Response) => {
    res.json({
      allowed: true,
      isAdult: true,
      isTeam: req.gameAccount!.isTeam,
      seriesRoles: req.gameAccount!.seriesRoles,
      marketName: MARKET_NAME,
      disclaimer: GAME_DISCLAIMER
    });
  });

  // Liste des 16 séries cotées sur le Marché des histoires (réservée aux comptes majeurs vérifiés)
  router.get('/series', requireAuth, requireAdult, (_req: AuthenticatedGameRequest, res: Response) => {
    try {
      const series = getAllSeriesStats(db, getNow());
      res.json({
        marketName: MARKET_NAME,
        disclaimer: GAME_DISCLAIMER,
        series
      });
    } catch (err) {
      handleDomainError(res, err);
    }
  });

  // Fiche détaillée d'une série cotée via la fonction unique getSerieStats
  router.get('/series/:id', requireAuth, requireAdult, (req: AuthenticatedGameRequest, res: Response) => {
    try {
      const serie = getSerieStats(db, req.params.id, getNow());
      res.json({
        marketName: MARKET_NAME,
        disclaimer: GAME_DISCLAIMER,
        serie
      });
    } catch (err) {
      handleDomainError(res, err);
    }
  });

  // Passation d'ordre serveur BUY / SELL (majeurs uniquement, hors équipe/égéries de la série)
  router.post('/orders', requireAuth, requireAdult, (req: AuthenticatedGameRequest, res: Response) => {
    try {
      const seriesId = typeof req.body?.seriesId === 'string' ? req.body.seriesId.trim() : '';
      const rawSide = typeof req.body?.side === 'string' ? req.body.side.trim().toUpperCase() : '';
      const shares = Number(req.body?.shares);

      if (!seriesId) {
        res.status(400).json({ code: 'INVALID_SERIES_ID', error: 'seriesId requis.' });
        return;
      }
      if (rawSide !== 'BUY' && rawSide !== 'SELL') {
        res.status(400).json({ code: 'INVALID_ORDER_SIDE', error: 'Sens d’ordre invalide (BUY ou SELL).' });
        return;
      }
      if (!Number.isInteger(shares) || shares < 1) {
        res.status(400).json({ code: 'INVALID_SHARES', error: 'Le nombre de parts doit être un entier positif.' });
        return;
      }

      const placed = placeGameOrder(
        db,
        req.gameAccount!.userId,
        { seriesId, side: rawSide, shares },
        getNow()
      );
      res.status(201).json(placed);
    } catch (err) {
      handleDomainError(res, err);
    }
  });

  // Portefeuille complet du joueur authentifié côté serveur
  router.get('/portfolio', requireAuth, requireAdult, (req: AuthenticatedGameRequest, res: Response) => {
    try {
      const portfolio = getUserPortfolio(db, req.gameAccount!.userId, getNow());
      res.json(portfolio);
    } catch (err) {
      handleDomainError(res, err);
    }
  });

  // Interrupteur manuel de lancement du marché (global ou par série) — réservé équipe/admin
  router.post('/admin/launch', requireAuth, (req: AuthenticatedGameRequest, res: Response) => {
    const actor = req.gameAccount!;
    if (!actor.isBootstrapAdmin && !actor.isTeam) {
      res.status(403).json({ error: 'Accès réservé à l’équipe.' });
      return;
    }

    try {
      if (typeof req.body?.isLaunched !== 'boolean') {
        res.status(400).json({ error: 'isLaunched (booléen) requis.' });
        return;
      }
      const seriesId =
        typeof req.body?.seriesId === 'string' && req.body.seriesId.trim()
          ? req.body.seriesId.trim()
          : undefined;
      const result = setLaunchState(
        db,
        { isLaunched: req.body.isLaunched, seriesId },
        getNow()
      );
      res.json(result);
    } catch (err) {
      handleDomainError(res, err);
    }
  });

  // Recalcul horaire manuel côté admin
  router.post('/admin/pricing/tick', requireAuth, (req: AuthenticatedGameRequest, res: Response) => {
    const actor = req.gameAccount!;
    if (!actor.isBootstrapAdmin && !actor.isTeam) {
      res.status(403).json({ error: 'Accès réservé à l’équipe.' });
      return;
    }
    try {
      const result = tickAllSeriesPrices(db, getNow());
      res.json(result);
    } catch (err) {
      handleDomainError(res, err);
    }
  });

  // Attribution de rôles d'exclusion (équipe Gbadoo ou égérie/équipe sur une série)
  router.post('/admin/roles', requireAuth, (req: AuthenticatedGameRequest, res: Response) => {
    const actor = req.gameAccount!;
    if (!actor.isBootstrapAdmin && !actor.isTeam) {
      res.status(403).json({ error: 'Accès réservé à l’équipe.' });
      return;
    }

    try {
      const targetUserId = typeof req.body?.userId === 'string' ? req.body.userId.trim() : '';
      if (!targetUserId) {
        res.status(400).json({ error: 'userId requis.' });
        return;
      }

      if (typeof req.body?.isTeam === 'boolean') {
        const result = setUserTeamRole(db, targetUserId, req.body.isTeam, getNow());
        res.json(result);
        return;
      }

      const seriesId = typeof req.body?.seriesId === 'string' ? req.body.seriesId.trim() : '';
      const rawRole = req.body?.role;
      const role: SeriesStaffRole | null =
        rawRole === 'EFFIGIE' || rawRole === 'EQUIPE' ? rawRole : rawRole === null ? null : undefined as any;
      if (!seriesId || role === undefined) {
        res.status(400).json({ error: 'Paramètres de rôle invalides.' });
        return;
      }

      const result = setUserSeriesRole(db, targetUserId, seriesId, role, getNow());
      res.json(result);
    } catch (err) {
      handleDomainError(res, err);
    }
  });

  // Exécution manuelle admin de la recharge mensuelle (+300 cauris le 1er du mois)
  router.post('/admin/refills/run', requireAuth, (req: AuthenticatedGameRequest, res: Response) => {
    const account = req.gameAccount!;
    if (!account.isBootstrapAdmin && !account.isTeam) {
      res.status(403).json({ error: 'Accès réservé à l’équipe.' });
      return;
    }
    const result = runMonthlyRefills(db, getNow());
    res.json(result);
  });

  // ── Étape 6 : Visionnage actif 80 %, Évaluations 4 curseurs, Validation histoire & Règlement 24 h ──

  // Enregistrement du visionnage actif côté serveur (accessible aussi aux mineurs)
  router.post('/watch', requireAuth, (req: AuthenticatedGameRequest, res: Response) => {
    try {
      const videoId = typeof req.body?.videoId === 'string' ? req.body.videoId : '';
      const seriesId = typeof req.body?.seriesId === 'string' ? req.body.seriesId : undefined;
      const family = typeof req.body?.family === 'string' ? req.body.family : undefined;
      const deltaSeconds = Number(req.body?.deltaSeconds ?? 0);
      const durationSeconds = Number(req.body?.durationSeconds ?? 1);

      const progress = recordActiveWatchProgress(
        db,
        req.gameAccount!.userId,
        { videoId, seriesId, family, deltaSeconds, durationSeconds },
        getNow()
      );
      res.json(progress);
    } catch (err) {
      handleDomainError(res, err);
    }
  });

  // Lecture de l'avancement de visionnage (>= 80 %) pour une liste de vidéos
  router.get('/watch', requireAuth, (req: AuthenticatedGameRequest, res: Response) => {
    const raw = typeof req.query.videoIds === 'string' ? req.query.videoIds : '';
    const videoIds = raw.split(',').map((s) => s.trim()).filter(Boolean);
    const progress = getWatchProgressForUser(db, req.gameAccount!.userId, videoIds);
    res.json({ progress });
  });

  // Soumission ou modification (< 24 h) d'une évaluation à 4 curseurs obligatoires
  router.post('/evaluations', requireAuth, (req: AuthenticatedGameRequest, res: Response) => {
    try {
      const videoId = typeof req.body?.videoId === 'string' ? req.body.videoId : '';
      const seriesId = typeof req.body?.seriesId === 'string' ? req.body.seriesId : '';
      const family = typeof req.body?.family === 'string' ? req.body.family : 'FOCUS';
      const authorUserId =
        typeof req.body?.authorUserId === 'string' && req.body.authorUserId.trim()
          ? req.body.authorUserId.trim()
          : undefined;

      const evaluation = submitGameEvaluation(
        db,
        req.gameAccount!.userId,
        {
          videoId,
          seriesId,
          family: family as any,
          authorUserId,
          resonance: req.body?.resonance,
          impact: req.body?.impact,
          authenticity: req.body?.authenticity,
          originality: req.body?.originality
        },
        getNow(),
        { skipWatchCheck: true }
      );
      res.status(evaluation.isUpdate ? 200 : 201).json(evaluation);
    } catch (err) {
      handleDomainError(res, err);
    }
  });

  // Récupération des évaluations du joueur connecté pour une ou plusieurs vidéos
  router.get('/evaluations', requireAuth, (req: AuthenticatedGameRequest, res: Response) => {
    const raw = typeof req.query.videoIds === 'string' ? req.query.videoIds : '';
    const videoIds = raw.split(',').map((s) => s.trim()).filter(Boolean);
    const evaluations = getUserEvaluationsForVideos(db, req.gameAccount!.userId, videoIds);
    res.json({ evaluations });
  });

  // Évaluation interactive des duos (4 curseurs 0-100 gauche ↔ droite entre A et B)
  router.post('/duos/evaluate', requireAuth, (req: AuthenticatedGameRequest, res: Response) => {
    try {
      const duoId = typeof req.body?.duoId === 'string' ? req.body.duoId : '';
      const seriesId = typeof req.body?.seriesId === 'string' ? req.body.seriesId : 'duo';
      const state = submitDuoEvaluation(
        db,
        req.gameAccount!.userId,
        {
          duoId,
          seriesId,
          resonance: req.body?.resonance,
          impact: req.body?.impact,
          authenticity: req.body?.authenticity,
          originality: req.body?.originality
        },
        getNow()
      );
      res.status(200).json(state);
    } catch (err) {
      handleDomainError(res, err);
    }
  });

  router.get('/duos/evaluations', requireAuth, (req: AuthenticatedGameRequest, res: Response) => {
    const raw = typeof req.query.duoIds === 'string' ? req.query.duoIds : '';
    const duoIds = raw.split(',').map((s) => s.trim()).filter(Boolean);
    const duos = getDuoEvaluationsState(db, req.gameAccount!.userId, duoIds);
    res.json({ duos });
  });

  // Moyennes publiques agrégées (lecture seule pour aperçus)
  router.get('/videos/averages', (req: Request, res: Response) => {
    const raw = typeof req.query.videoIds === 'string' ? req.query.videoIds : '';
    const videoIds = raw.split(',').map((s) => s.trim()).filter(Boolean);
    const averages = getPublicVideoAverages(db, videoIds);
    res.json({ averages });
  });

  // Enregistrement d'une histoire validée (+25 auteur max 10/mois, +50 parrain max 5/mois)
  router.post('/stories/validated', requireAuth, (req: AuthenticatedGameRequest, res: Response) => {
    try {
      const actor = req.gameAccount!;
      const requestedAuthor =
        typeof req.body?.authorUserId === 'string' && req.body.authorUserId.trim()
          ? req.body.authorUserId.trim()
          : actor.userId;

      if (requestedAuthor !== actor.userId && !actor.isBootstrapAdmin && !actor.isTeam) {
        res.status(403).json({ error: 'Accès refusé pour valider au nom d’un autre conteur.' });
        return;
      }

      const result = registerValidatedStory(
        db,
        {
          videoId: typeof req.body?.videoId === 'string' ? req.body.videoId : '',
          seriesId: typeof req.body?.seriesId === 'string' ? req.body.seriesId : '',
          family: (typeof req.body?.family === 'string' ? req.body.family : 'FOCUS') as any,
          authorUserId: requestedAuthor,
          title: typeof req.body?.title === 'string' ? req.body.title : 'Histoire Gbadoo',
          collaboratorsConsented: req.body?.collaboratorsConsented !== false,
          isValidated: req.body?.isValidated !== false
        },
        getNow()
      );
      res.status(201).json(result);
    } catch (err) {
      handleDomainError(res, err);
    }
  });

  // Règlement manuel des évaluations arrivées à maturité (24 h)
  router.post('/admin/settlement/run', requireAuth, (req: AuthenticatedGameRequest, res: Response) => {
    const actor = req.gameAccount!;
    if (!actor.isBootstrapAdmin && !actor.isTeam) {
      res.status(403).json({ error: 'Accès réservé à l’équipe.' });
      return;
    }
    const result = settleMatureEvaluations(db, getNow());
    res.json(result);
  });

  // Réinitialisation admin réversible du drapeau suspect
  router.post('/admin/suspicious/reset', requireAuth, (req: AuthenticatedGameRequest, res: Response) => {
    const actor = req.gameAccount!;
    if (!actor.isBootstrapAdmin && !actor.isTeam) {
      res.status(403).json({ error: 'Accès réservé à l’équipe.' });
      return;
    }
    try {
      const targetUserId = typeof req.body?.userId === 'string' ? req.body.userId.trim() : '';
      if (!targetUserId) {
        res.status(400).json({ error: 'userId requis.' });
        return;
      }
      const clearSnapshots = Boolean(req.body?.clearSnapshots);
      const result = resetSuspiciousRaterFlag(db, targetUserId, clearSnapshots, getNow());
      res.json(result);
    } catch (err) {
      handleDomainError(res, err);
    }
  });

  // ── Étape 7 : Statistiques privées du conteur & Classements temps réel TWR ──

  // Panneau privé du conteur (strictement réservé à l'auteur, 403 sinon)
  router.get('/my-stories/:videoId/stats', requireAuth, (req: AuthenticatedGameRequest, res: Response) => {
    try {
      const stats = getAuthorStoryStats(db, req.gameAccount!.userId, req.params.videoId, getNow());
      res.json(stats);
    } catch (err) {
      handleDomainError(res, err);
    }
  });

  // Classements permanents en temps réel (Attente du public, Séries, Dénicheurs TWR)
  router.get('/leaderboards', requireAuth, requireAdult, (req: AuthenticatedGameRequest, res: Response) => {
    try {
      const rawWindow = typeof req.query.window === 'string' ? req.query.window.trim() : 'all';
      const windowParam: LeaderboardWindow =
        rawWindow === '7d' || rawWindow === '30d' ? rawWindow : 'all';
      const leaderboards = getLeaderboards(db, windowParam, getNow());
      res.json(leaderboards);
    } catch (err) {
      handleDomainError(res, err);
    }
  });

  return router;
}

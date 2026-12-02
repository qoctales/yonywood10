import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import { openGameDatabase } from '../gameDb';
import {
  ensureGameAccount,
  recordUserBirthDate,
  runMonthlyRefills,
  setUserTeamRole
} from '../gameAccountService';
import { placeGameOrder, getUserPortfolio } from '../gameOrdersService';
import { setLaunchState, tickAllSeriesPrices } from '../gamePricing';
import {
  recordActiveWatchProgress,
  registerValidatedStory,
  settleMatureEvaluations,
  submitGameEvaluation
} from '../gameEvaluationsService';
import {
  getAuthorStoryStats,
  getLeaderboards,
  recordDailyPortfolioSnapshots
} from '../gameLeaderboardsService';
import { createGameRouter } from '../gameRouter';

async function withTestServer(
  nowRef: { current: Date },
  run: (baseUrl: string, db: ReturnType<typeof openGameDatabase>) => Promise<void>
) {
  const db = openGameDatabase(':memory:');
  const app = express();
  app.use(express.json());
  app.use(
    '/api/game',
    createGameRouter({
      db,
      verifyToken: async (token: string) => ({
        uid: token,
        email: `${token}@example.com`,
        emailVerified: true,
        name: `Nom ${token}`,
        picture: null
      }),
      nowProvider: () => nowRef.current
    })
  );

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    await run(baseUrl, db);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db.close();
  }
}

test('Étape 7.1 — Stats privées conteur : 403 non-auteur, masquage < 10 évals, moyennes + tranches >= 10, plafonds', () => {
  const db = openGameDatabase(':memory:');
  try {
    const tCreated = new Date('2026-06-01T10:00:00.000Z');
    const tDay1 = new Date('2026-06-15T10:00:00.000Z');
    const tSettle = new Date('2026-06-16T12:00:00.000Z');

    ensureGameAccount(db, { uid: 'author-1', email: 'a1@example.com' }, tCreated);
    ensureGameAccount(db, { uid: 'intruder-1', email: 'i1@example.com' }, tCreated);

    registerValidatedStory(
      db,
      {
        videoId: 'vid-private-1',
        seriesId: 'modernite-tradition',
        family: 'DUO',
        authorUserId: 'author-1',
        title: 'Mon récit intime'
      },
      tCreated
    );

    // Non-auteur -> 403
    assert.throws(
      () => getAuthorStoryStats(db, 'intruder-1', 'vid-private-1', tDay1),
      (err: any) => err?.status === 403 && err?.code === 'FORBIDDEN_AUTHOR_ONLY'
    );

    // 9 évaluations (< 10) : moyennes et répartitions strictement masquées
    for (let i = 1; i <= 9; i += 1) {
      const uid = `rater-${i}`;
      ensureGameAccount(db, { uid, email: `${uid}@example.com` }, tCreated);
      recordActiveWatchProgress(
        db,
        uid,
        { videoId: 'vid-private-1', seriesId: 'modernite-tradition', family: 'DUO', deltaSeconds: 9, durationSeconds: 10 },
        tDay1
      );
      submitGameEvaluation(
        db,
        uid,
        {
          videoId: 'vid-private-1',
          seriesId: 'modernite-tradition',
          family: 'DUO',
          resonance: 60 + i,
          impact: 70 + i,
          authenticity: 80 + i,
          originality: 40 + i
        },
        tDay1
      );
    }

    const under10 = getAuthorStoryStats(db, 'author-1', 'vid-private-1', tDay1);
    assert.equal(under10.viewsCount, 9);
    assert.equal(under10.evaluatorsCount, 9);
    assert.equal(under10.hasEnoughEvaluations, false);
    assert.equal(under10.criteriaAverages.resonance, null);
    assert.equal(under10.criteriaAverages.overall, null);
    assert.equal(under10.summarySentence, null);
    for (const d of under10.distributions) {
      assert.equal(d.average, null);
      assert.equal(d.buckets, null);
    }

    // 10e évaluation + règlement 24 h -> moyennes, tranches, phrase neutre & cauris visibles
    ensureGameAccount(db, { uid: 'rater-10', email: 'r10@example.com' }, tCreated);
    recordActiveWatchProgress(
      db,
      'rater-10',
      { videoId: 'vid-private-1', seriesId: 'modernite-tradition', family: 'DUO', deltaSeconds: 9, durationSeconds: 10 },
      tDay1
    );
    submitGameEvaluation(
      db,
      'rater-10',
      {
        videoId: 'vid-private-1',
        seriesId: 'modernite-tradition',
        family: 'DUO',
        resonance: 60,
        impact: 75,
        authenticity: 85,
        originality: 40
      },
      tDay1
    );

    settleMatureEvaluations(db, tSettle);

    const over10 = getAuthorStoryStats(db, 'author-1', 'vid-private-1', tSettle);
    assert.equal(over10.evaluatorsCount, 10);
    assert.equal(over10.hasEnoughEvaluations, true);
    assert.ok(over10.criteriaAverages.authenticity !== null && over10.criteriaAverages.authenticity > 80);
    assert.ok(over10.criteriaAverages.originality !== null && over10.criteriaAverages.originality < 50);
    assert.ok(over10.summarySentence && over10.summarySentence.length > 10);
    for (const d of over10.distributions) {
      assert.ok(Array.isArray(d.buckets) && d.buckets.length === 4);
      const totalBucketCount = d.buckets.reduce((acc, b) => acc + b.count, 0);
      assert.equal(totalBucketCount, 10);
    }
    assert.ok(over10.caurisEarnedFromEvaluations > 0);
    assert.equal(over10.remainingVideoCap, 150 - over10.caurisEarnedFromEvaluations);
    assert.equal(over10.remainingMonthlyCap, 600 - over10.monthlyStorytellerEarned);
    assert.equal(over10.dailyEvolution.length, 1);

    // Jamais de note individuelle ou d'identifiant d'évaluateur dans l'objet retourné
    const jsonText = JSON.stringify(over10);
    assert.equal(jsonText.includes('rater-1'), false);
    assert.equal(jsonText.includes('rater-10'), false);
  } finally {
    db.close();
  }
});

test('Étape 7.2 — Classement Dénicheurs TWR : neutralise +1000/+300/+25/+1, frais 1% en perte, exclut équipe', () => {
  const db = openGameDatabase(':memory:');
  try {
    const day1 = new Date('2026-06-30T10:00:00.000Z');
    const day2 = new Date('2026-07-01T10:00:00.000Z'); // Recharge +300 le 1er juillet !
    const day3 = new Date('2026-07-02T10:00:00.000Z');

    // Joueur actif qui achète 40 parts @ 10 (= 400 + 4 frais) le jour 1
    ensureGameAccount(db, { uid: 'trader-1', email: 't1@example.com' }, day1);
    recordUserBirthDate(db, 'trader-1', '1990-01-01', day1);
    placeGameOrder(db, 'trader-1', { seriesId: 'fiat-luxe', side: 'BUY', shares: 40 }, day1);

    // Joueur inactif (0 part) -> ne doit JAMAIS figurer dans Dénicheurs
    ensureGameAccount(db, { uid: 'holder-zero', email: 'z@example.com' }, day1);
    recordUserBirthDate(db, 'holder-zero', '1990-01-01', day1);

    // Membre équipe Gbadoo -> exclu de Dénicheurs même si snapshot enregistré
    ensureGameAccount(db, { uid: 'team-1', email: 'team@example.com' }, day1);
    recordUserBirthDate(db, 'team-1', '1990-01-01', day1);
    setUserTeamRole(db, 'team-1', true, day1);

    // Snapshot fin jour 1 : valeur = 1000 - 4 = 996 sur capital 1000 => -0,40 % (frais 1 % comptés en perte)
    recordDailyPortfolioSnapshots(db, day1);
    const boardDay1 = getLeaderboards(db, 'all', day1);
    assert.equal(boardDay1.denicheurs.length, 1);
    assert.equal(boardDay1.denicheurs[0].userId, 'trader-1');
    assert.equal(boardDay1.denicheurs[0].twrPct, -0.4);
    assert.equal(boardDay1.expectation[0].seriesId, 'fiat-luxe');
    assert.equal(boardDay1.expectation[0].caurisPlacedTotal, 400);

    // Jour 2 : recharge mensuelle +300 + éval +1 + histoire validée +25 (= +326 crédits externes)
    runMonthlyRefills(db, day2);
    registerValidatedStory(
      db,
      { videoId: 'vid-fiat-1', seriesId: 'fiat-luxe', family: 'FOCUS', authorUserId: 'trader-1', title: 'Histoire' },
      day2
    );
    ensureGameAccount(db, { uid: 'other-story-owner', email: 'o@example.com' }, day1);
    recordActiveWatchProgress(
      db,
      'trader-1',
      { videoId: 'vid-other-1', seriesId: 'e-vivi', family: 'FOCUS', deltaSeconds: 9, durationSeconds: 10 },
      day2
    );
    submitGameEvaluation(
      db,
      'trader-1',
      {
        videoId: 'vid-other-1',
        seriesId: 'e-vivi',
        family: 'FOCUS',
        authorUserId: 'other-story-owner',
        resonance: 75,
        impact: 75,
        authenticity: 75,
        originality: 75
      },
      day2
    );

    // Snapshot fin jour 2 : les +326 crédits externes sont neutralisés -> TWR reste identique (-0,40 %) !
    recordDailyPortfolioSnapshots(db, day2);
    const boardDay2 = getLeaderboards(db, 'all', day2);
    assert.equal(boardDay2.denicheurs[0].twrPct, -0.4);
    assert.equal(boardDay2.denicheurs[0].totalPortfolioValueCauris, 1322);

    // Jour 3 : lancement marché + bonnes notes sur fiat-luxe -> le cours de fiat-luxe monte au-dessus de 10 !
    ensureGameAccount(db, { uid: 'critic-1', email: 'c1@example.com' }, day1);
    for (let k = 1; k <= 5; k += 1) {
      const vid = `vid-fiat-eval-${k}`;
      const authorUid = `author-x-${k}`;
      ensureGameAccount(db, { uid: authorUid, email: `${authorUid}@example.com` }, day1);
      registerValidatedStory(
        db,
        { videoId: vid, seriesId: 'fiat-luxe', family: 'FOCUS', authorUserId: authorUid, title: vid },
        day1
      );
      recordActiveWatchProgress(
        db,
        'critic-1',
        { videoId: vid, seriesId: 'fiat-luxe', family: 'FOCUS', deltaSeconds: 9, durationSeconds: 10 },
        day3
      );
      submitGameEvaluation(
        db,
        'critic-1',
        { videoId: vid, seriesId: 'fiat-luxe', family: 'FOCUS', resonance: 92, impact: 90, authenticity: 95, originality: 88 },
        day3
      );
    }

    setLaunchState(db, { isLaunched: true }, day3);
    tickAllSeriesPrices(db, day3);

    const boardDay3 = getLeaderboards(db, 'all', day3);
    assert.equal(boardDay3.series.byPrice[0].seriesId, 'fiat-luxe');
    assert.ok(boardDay3.series.byPrice[0].currentPrice > 10);
    assert.equal(boardDay3.series.topGainers24h[0].seriesId, 'fiat-luxe');
    assert.ok(boardDay3.denicheurs[0].twrPct > 0);

    // Vue 7 jours vs Depuis le début cohérente et rang reflété dans Mon portefeuille
    const board7d = getLeaderboards(db, '7d', day3);
    assert.equal(board7d.denicheurs[0].twrPct, boardDay3.denicheurs[0].twrPct);
    const pf = getUserPortfolio(db, 'trader-1', day3);
    assert.equal(pf.leaderboardRank, 1);
  } finally {
    db.close();
  }
});

test('Étape 7.3 — Endpoints HTTP /api/game/my-stories/:videoId/stats et /api/game/leaderboards', async () => {
  const nowRef = { current: new Date('2026-07-05T12:00:00.000Z') };
  await withTestServer(nowRef, async (baseUrl) => {
    const authAdult = { Authorization: 'Bearer user-adult', 'Content-Type': 'application/json' };
    const authMinor = { Authorization: 'Bearer user-minor', 'Content-Type': 'application/json' };

    await fetch(`${baseUrl}/api/game/me`, { headers: authAdult });
    await fetch(`${baseUrl}/api/game/birth-date`, {
      method: 'POST',
      headers: authAdult,
      body: JSON.stringify({ birthDate: '1992-03-15' })
    });

    await fetch(`${baseUrl}/api/game/me`, { headers: authMinor });
    await fetch(`${baseUrl}/api/game/birth-date`, {
      method: 'POST',
      headers: authMinor,
      body: JSON.stringify({ birthDate: '2012-03-15' })
    });

    // Un mineur est bloqué sur /leaderboards (403 MINOR_RESTRICTED)
    const minorLb = await fetch(`${baseUrl}/api/game/leaderboards?window=7d`, { headers: authMinor });
    assert.equal(minorLb.status, 403);

    // L'auteur publie une histoire (même mineur peut consulter ses propres stats)
    const pub = await fetch(`${baseUrl}/api/game/stories/validated`, {
      method: 'POST',
      headers: authMinor,
      body: JSON.stringify({
        videoId: 'vid-http-stats',
        seriesId: 'hoxo',
        family: 'FOCUS',
        title: 'Récit mineur'
      })
    });
    assert.equal(pub.status, 201);

    // Un autre utilisateur -> 403
    const forbidden = await fetch(`${baseUrl}/api/game/my-stories/vid-http-stats/stats`, {
      headers: authAdult
    });
    assert.equal(forbidden.status, 403);

    // L'auteur -> 200
    const ownerStats = await fetch(`${baseUrl}/api/game/my-stories/vid-http-stats/stats`, {
      headers: authMinor
    });
    assert.equal(ownerStats.status, 200);
    const statsJson = (await ownerStats.json()) as any;
    assert.equal(statsJson.videoId, 'vid-http-stats');
    assert.equal(statsJson.hasEnoughEvaluations, false);

    // Un majeur peut lire /leaderboards?window=30d
    const adultLb = await fetch(`${baseUrl}/api/game/leaderboards?window=30d`, { headers: authAdult });
    assert.equal(adultLb.status, 200);
    const lbJson = (await adultLb.json()) as any;
    assert.equal(lbJson.expectation.length, 16);
    assert.equal(lbJson.series.byPrice.length, 16);
    assert.equal(lbJson.window, '30d');
  });
});

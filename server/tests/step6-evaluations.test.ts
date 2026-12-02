import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import { openGameDatabase } from '../gameDb';
import { ensureGameAccount, recordUserBirthDate } from '../gameAccountService';
import { placeGameOrder } from '../gameOrdersService';
import { createGameRouter } from '../gameRouter';
import {
  getPublicVideoAverages,
  getUserEvaluationsForVideos,
  recordActiveWatchProgress,
  registerValidatedStory,
  resetSuspiciousRaterFlag,
  settleMatureEvaluations,
  submitGameEvaluation
} from '../gameEvaluationsService';

async function withTestServer(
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
        name: token,
        picture: null
      }),
      nowProvider: () => new Date('2026-06-20T12:00:00.000Z')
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

test('Étape 6.1 — Visionnage 80 %, 4 curseurs obligatoires, +1 cauri/éval (30/j) et fenêtre 24 h', () => {
  const db = openGameDatabase(':memory:');
  try {
    const t0 = new Date('2026-06-01T10:00:00.000Z');
    ensureGameAccount(db, { uid: 'author-1', email: 'a1@example.com' }, t0);
    ensureGameAccount(db, { uid: 'rater-1', email: 'r1@example.com' }, t0);

    const tEval = new Date('2026-06-15T10:00:00.000Z'); // >= 7 jours
    registerValidatedStory(
      db,
      {
        videoId: 'vid-duo-a',
        seriesId: 'modernite-tradition',
        family: 'DUO',
        authorUserId: 'author-1',
        title: 'Histoire A'
      },
      t0
    );

    // 70 % de visionnage -> rejeté
    const p1 = recordActiveWatchProgress(
      db,
      'rater-1',
      { videoId: 'vid-duo-a', seriesId: 'modernite-tradition', family: 'DUO', deltaSeconds: 7, durationSeconds: 10 },
      tEval
    );
    assert.equal(p1.canEvaluate, false);

    assert.throws(
      () =>
        submitGameEvaluation(
          db,
          'rater-1',
          {
            videoId: 'vid-duo-a',
            seriesId: 'modernite-tradition',
            family: 'DUO',
            resonance: 80,
            impact: 80,
            authenticity: 80,
            originality: 80
          },
          tEval
        ),
      (err: any) => err?.code === 'WATCH_REQUIRED_80'
    );

    // +1 s -> 80 % atteint
    const p2 = recordActiveWatchProgress(
      db,
      'rater-1',
      { videoId: 'vid-duo-a', seriesId: 'modernite-tradition', family: 'DUO', deltaSeconds: 1, durationSeconds: 10 },
      tEval
    );
    assert.equal(p2.canEvaluate, true);

    // Curseur manquant / hors bornes -> 400
    assert.throws(
      () =>
        submitGameEvaluation(
          db,
          'rater-1',
          {
            videoId: 'vid-duo-a',
            seriesId: 'modernite-tradition',
            family: 'DUO',
            resonance: 80,
            impact: 80,
            authenticity: 80,
            originality: null as any
          },
          tEval
        ),
      (err: any) => err?.code === 'INVALID_CRITERION_SCORE'
    );

    // Auto-évaluation -> 403
    recordActiveWatchProgress(
      db,
      'author-1',
      { videoId: 'vid-duo-a', seriesId: 'modernite-tradition', family: 'DUO', deltaSeconds: 9, durationSeconds: 10 },
      tEval
    );
    assert.throws(
      () =>
        submitGameEvaluation(
          db,
          'author-1',
          {
            videoId: 'vid-duo-a',
            seriesId: 'modernite-tradition',
            family: 'DUO',
            resonance: 90,
            impact: 90,
            authenticity: 90,
            originality: 90
          },
          tEval
        ),
      (err: any) => err?.code === 'SELF_EVALUATION_FORBIDDEN'
    );

    // Soumission valide -> +1 cauri
    const submitted = submitGameEvaluation(
      db,
      'rater-1',
      {
        videoId: 'vid-duo-a',
        seriesId: 'modernite-tradition',
        family: 'DUO',
        resonance: 84,
        impact: 76,
        authenticity: 88,
        originality: 72
      },
      tEval
    );
    assert.equal(submitted.caurisAwardedToEvaluator, 1);
    assert.equal(submitted.dailyEvaluationsRewardedCount, 1);
    assert.equal(submitted.isUpdate, false);

    // Modification dans les 24h -> sans nouveau cauri
    const tWithin24h = new Date('2026-06-15T18:00:00.000Z');
    const updated = submitGameEvaluation(
      db,
      'rater-1',
      {
        videoId: 'vid-duo-a',
        seriesId: 'modernite-tradition',
        family: 'DUO',
        resonance: 90,
        impact: 80,
        authenticity: 90,
        originality: 80
      },
      tWithin24h
    );
    assert.equal(updated.isUpdate, true);
    assert.equal(updated.caurisAwardedToEvaluator, 0);
    assert.equal(updated.meanScore, 85);

    // Modification après 24h -> rejetée
    const tAfter24h = new Date('2026-06-16T10:01:00.000Z');
    assert.throws(
      () =>
        submitGameEvaluation(
          db,
          'rater-1',
          {
            videoId: 'vid-duo-a',
            seriesId: 'modernite-tradition',
            family: 'DUO',
            resonance: 50,
            impact: 50,
            authenticity: 50,
            originality: 50
          },
          tAfter24h
        ),
      (err: any) => err?.code === 'EVAL_EDIT_WINDOW_EXPIRED'
    );

    // Plafond quotidien de 30 évaluations récompensées (+1 cauri/j)
    for (let i = 1; i <= 31; i += 1) {
      const vid = `vid-daily-${i}`;
      recordActiveWatchProgress(
        db,
        'rater-1',
        { videoId: vid, seriesId: 'horizons-benin', family: 'DUO', deltaSeconds: 9, durationSeconds: 10 },
        tEval
      );
      const res = submitGameEvaluation(
        db,
        'rater-1',
        {
          videoId: vid,
          seriesId: 'horizons-benin',
          family: 'DUO',
          resonance: (60 + i) % 100,
          impact: (65 + i) % 100,
          authenticity: (70 + i) % 100,
          originality: (55 + i) % 100
        },
        new Date(tEval.getTime() + i * 1000)
      );
      if (i <= 29) {
        assert.equal(res.caurisAwardedToEvaluator, 1);
      } else {
        assert.equal(res.caurisAwardedToEvaluator, 0);
      }
    }
  } finally {
    db.close();
  }
});

test('Étape 6.2 — Gains du conteur différés 24h (0/1/2/3), anti-triche et plafonds 150/vidéo et 600/mois', () => {
  const db = openGameDatabase(':memory:');
  try {
    const tCreatedOld = new Date('2026-06-01T10:00:00.000Z');
    const tEval = new Date('2026-06-15T10:00:00.000Z');
    const tCreatedYoung = new Date('2026-06-13T10:00:00.000Z'); // < 7 jours
    const tSettle = new Date('2026-06-16T11:00:00.000Z');

    // Auteur + parrain
    ensureGameAccount(db, { uid: 'parrain-1', email: 'p@example.com' }, tCreatedOld);
    ensureGameAccount(db, { uid: 'author-main', email: 'am@example.com', referredByUserId: 'parrain-1' }, tCreatedOld);
    const storyRes = registerValidatedStory(
      db,
      {
        videoId: 'vid-main',
        seriesId: 'modernite-tradition',
        family: 'DUO',
        authorUserId: 'author-main',
        title: 'Mon récit'
      },
      tCreatedOld
    );
    assert.equal(storyRes.authorCaurisAwarded, 25);
    assert.equal(storyRes.referrerCaurisAwarded, 50);

    // 1. Évaluateur normal (moyenne 85 -> 3 cauris)
    ensureGameAccount(db, { uid: 'rater-ok-3', email: 'ok3@example.com' }, tCreatedOld);
    // 2. Évaluateur normal (moyenne 75, dans 70-84 -> 2 cauris)
    ensureGameAccount(db, { uid: 'rater-ok-2', email: 'ok2@example.com' }, tCreatedOld);
    // 3. Évaluateur normal (moyenne 55, dans 50-69 -> 1 cauri)
    ensureGameAccount(db, { uid: 'rater-ok-1', email: 'ok1@example.com' }, tCreatedOld);
    // 4. Évaluateur normal (moyenne 45, < 50 -> 0 cauri)
    ensureGameAccount(db, { uid: 'rater-ok-0', email: 'ok0@example.com' }, tCreatedOld);
    // 5. Compte < 7 jours (poids 0.5, 0 cauri conteur)
    ensureGameAccount(db, { uid: 'rater-young', email: 'ry@example.com' }, tCreatedYoung);
    // 6. Détenteur de la série au moment du vote (0 cauri conteur)
    ensureGameAccount(db, { uid: 'rater-holder-before', email: 'hb@example.com' }, tCreatedOld);
    recordUserBirthDate(db, 'rater-holder-before', '1990-01-01', tEval);
    placeGameOrder(db, 'rater-holder-before', { seriesId: 'modernite-tradition', side: 'BUY', shares: 1 }, tEval);
    // 7. Détenteur acquis PENDANT les 24 h (0 cauri conteur au règlement!)
    ensureGameAccount(db, { uid: 'rater-holder-after', email: 'ha@example.com' }, tCreatedOld);
    recordUserBirthDate(db, 'rater-holder-after', '1990-01-01', tEval);
    // 8. Invité par author-main (0 cauri conteur)
    ensureGameAccount(db, { uid: 'rater-invited', email: 'inv@example.com', referredByUserId: 'author-main' }, tCreatedOld);
    // 9. Évaluation croisée (author-main a aussi évalué rater-cross)
    ensureGameAccount(db, { uid: 'rater-cross', email: 'cr@example.com' }, tCreatedOld);
    registerValidatedStory(
      db,
      {
        videoId: 'vid-of-cross',
        seriesId: 'horizons-benin',
        family: 'DUO',
        authorUserId: 'rater-cross',
        title: 'Récit Cross'
      },
      tCreatedOld
    );
    recordActiveWatchProgress(db, 'author-main', { videoId: 'vid-of-cross', seriesId: 'horizons-benin', family: 'DUO', deltaSeconds: 9, durationSeconds: 10 }, tEval);
    submitGameEvaluation(db, 'author-main', { videoId: 'vid-of-cross', seriesId: 'horizons-benin', family: 'DUO', resonance: 85, impact: 85, authenticity: 85, originality: 85 }, tEval);

    const raters: Array<[string, number]> = [
      ['rater-ok-3', 85],
      ['rater-ok-2', 75],
      ['rater-ok-1', 55],
      ['rater-ok-0', 45],
      ['rater-young', 90],
      ['rater-holder-before', 90],
      ['rater-holder-after', 90],
      ['rater-invited', 90],
      ['rater-cross', 90]
    ];

    for (const [uid, score] of raters) {
      recordActiveWatchProgress(
        db,
        uid,
        { videoId: 'vid-main', seriesId: 'modernite-tradition', family: 'DUO', deltaSeconds: 9, durationSeconds: 10 },
        tEval
      );
      const sub = submitGameEvaluation(
        db,
        uid,
        {
          videoId: 'vid-main',
          seriesId: 'modernite-tradition',
          family: 'DUO',
          resonance: score,
          impact: score,
          authenticity: score,
          originality: score
        },
        tEval
      );
      if (uid === 'rater-young') assert.equal(sub.weight, 0.5);
      else assert.equal(sub.weight, 1);
    }

    // rater-holder-after achète 1 part 2 h après le vote (avant le règlement à +24 h)
    placeGameOrder(
      db,
      'rater-holder-after',
      { seriesId: 'modernite-tradition', side: 'BUY', shares: 1 },
      new Date('2026-06-15T12:00:00.000Z')
    );

    // Avant 24h -> rien réglé
    const earlySettle = settleMatureEvaluations(db, new Date('2026-06-16T09:00:00.000Z'));
    assert.equal(earlySettle.processedCount, 0);

    // À +24h -> seuls ok-3 (+3), ok-2 (+2), ok-1 (+1) payent = 6 cauris !
    const matureSettle = settleMatureEvaluations(db, tSettle);
    assert.equal(matureSettle.totalCaurisAwarded, 6);
    assert.equal(matureSettle.awardedCount, 3);

    const rows = db
      .prepare(`SELECT user_id, author_cauris_awarded FROM game_evaluations WHERE video_id = 'vid-main'`)
      .all() as Array<{ user_id: string; author_cauris_awarded: number }>;
    const byUser = Object.fromEntries(rows.map((r) => [r.user_id, r.author_cauris_awarded]));
    assert.equal(byUser['rater-ok-3'], 3);
    assert.equal(byUser['rater-ok-2'], 2);
    assert.equal(byUser['rater-ok-1'], 1);
    assert.equal(byUser['rater-ok-0'], 0);
    assert.equal(byUser['rater-young'], 0);
    assert.equal(byUser['rater-holder-before'], 0);
    assert.equal(byUser['rater-holder-after'], 0);
    assert.equal(byUser['rater-invited'], 0);
    assert.equal(byUser['rater-cross'], 0);

    // Moyennes publiques en lecture seule incluent rater-young à poids 0.5
    const avgs = getPublicVideoAverages(db, ['vid-main']);
    assert.equal(avgs['vid-main'].evaluationsCount, 9);
    assert.ok(avgs['vid-main'].overall !== null);

    // Plafond 150 cauris / vidéo (on ajoute 55 votes à 90 => seulement 144 de plus car 6 + 144 = 150)
    for (let i = 1; i <= 55; i += 1) {
      const uid = `mass-rater-${i}`;
      ensureGameAccount(db, { uid, email: `${uid}@example.com` }, tCreatedOld);
      recordActiveWatchProgress(db, uid, { videoId: 'vid-main', seriesId: 'modernite-tradition', family: 'DUO', deltaSeconds: 9, durationSeconds: 10 }, tEval);
      submitGameEvaluation(db, uid, { videoId: 'vid-main', seriesId: 'modernite-tradition', family: 'DUO', resonance: 90, impact: 90, authenticity: 90, originality: 90 }, tEval);
    }
    const cappedSettle = settleMatureEvaluations(db, tSettle);
    assert.equal(cappedSettle.totalCaurisAwarded, 144);
  } finally {
    db.close();
  }
});

test('Étape 6.3 — Anti-triche 5 notes identiques sur 10 + réinitialisation admin réversible + endpoints HTTP', async () => {
  await withTestServer(async (baseUrl, db) => {
    const oldDate = new Date('2026-06-01T10:00:00.000Z');
    ensureGameAccount(db, { uid: 'bot-rater', email: 'bot@example.com' }, oldDate);
    ensureGameAccount(db, { uid: 'story-owner', email: 'owner@example.com' }, oldDate);

    // Watch progress via HTTP + 5 mêmes tuples (77, 77, 77, 77)
    for (let i = 1; i <= 5; i += 1) {
      const vid = `vid-spam-${i}`;
      registerValidatedStory(
        db,
        { videoId: vid, seriesId: 'horizons-benin', family: 'DUO', authorUserId: 'story-owner', title: vid },
        oldDate
      );
      const wRes = await fetch(`${baseUrl}/api/game/watch`, {
        method: 'POST',
        headers: { Authorization: 'Bearer bot-rater', 'Content-Type': 'application/json' },
        body: JSON.stringify({ videoId: vid, seriesId: 'horizons-benin', family: 'DUO', deltaSeconds: 9, durationSeconds: 10 })
      });
      assert.equal(wRes.status, 200);

      const eRes = await fetch(`${baseUrl}/api/game/evaluations`, {
        method: 'POST',
        headers: { Authorization: 'Bearer bot-rater', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          videoId: vid,
          seriesId: 'horizons-benin',
          family: 'DUO',
          resonance: 77,
          impact: 77,
          authenticity: 77,
          originality: 77
        })
      });
      assert.equal(eRes.status, 201);
      const body = (await eRes.json()) as any;
      if (i < 5) {
        assert.equal(body.isSuspicious, false);
      } else {
        assert.equal(body.isSuspicious, true);
      }
    }

    // L'évaluation suspecte du 5e vote est exclue des moyennes publiques
    const avgsRes = await fetch(`${baseUrl}/api/game/videos/averages?videoIds=vid-spam-5`);
    assert.equal(avgsRes.status, 200);
    const avgsJson = (await avgsRes.json()) as any;
    assert.equal(avgsJson.averages['vid-spam-5'].evaluationsCount, 0);

    // Mes évaluations HTTP
    const myEvals = getUserEvaluationsForVideos(db, 'bot-rater', ['vid-spam-1', 'vid-spam-5']);
    assert.equal(myEvals['vid-spam-1'].resonance, 77);
    assert.equal(myEvals['vid-spam-5'].originality, 77);

    // Réinitialisation admin réversible
    const reset = resetSuspiciousRaterFlag(db, 'bot-rater', true, new Date('2026-06-20T12:00:00.000Z'));
    assert.equal(reset.isSuspiciousRater, false);
    assert.equal(reset.snapshotsCleared, 1);
  });
});

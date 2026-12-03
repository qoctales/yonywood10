import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import { openGameDatabase } from '../gameDb';
import { ensureGameAccount, recordUserBirthDate } from '../gameAccountService';
import { getSerieStats, rollupOldPriceHistory, setLaunchState, tickAllSeriesPrices } from '../gamePricing';
import { createGameRouter } from '../gameRouter';
import { GAME_CONFIG } from '../../src/config/gameConfig';

describe('Étape 3 — Moteur de cours Q/P/V/D, gel avant lancement, clamp ±10%/24h, rollup > 30 j et getSerieStats', () => {
  it('fige le cours à 16 avant lancement même avec évaluations, histoires et ordres', () => {
    const db = openGameDatabase(':memory:');
    try {
      const t0 = new Date('2026-12-01T10:00:00Z');
      ensureGameAccount(db, { uid: 'u1', name: 'Conteur 1' }, t0);
      ensureGameAccount(db, { uid: 'u2', name: 'Evaluateur 2' }, new Date('2026-11-01T10:00:00Z'));

      // Ajouter 1 histoire validée et une note à 100
      db.prepare(`
        INSERT INTO story_submissions_game (video_id, series_id, family, author_user_id, title, is_validated, created_at)
        VALUES ('vid-1', 'modernite-tradition', 'DUO', 'u1', 'Histoire 1', 1, ?)
      `).run(t0.toISOString());

      db.prepare(`
        INSERT INTO game_evaluations (
          id, user_id, video_id, series_id, family, author_user_id,
          resonance, impact, authenticity, originality, mean_score, weight,
          is_holder_at_eval, is_suspicious_snapshot, editable_until, created_at, updated_at
        ) VALUES ('ev-1', 'u2', 'vid-1', 'modernite-tradition', 'DUO', 'u1', 100, 100, 100, 100, 100, 1, 0, 0, ?, ?, ?)
      `).run(t0.toISOString(), t0.toISOString(), t0.toISOString());

      // Ordre d'achat avant lancement
      db.prepare(`
        INSERT INTO game_orders (id, user_id, series_id, side, shares, unit_price, gross_cauris, fee_cauris, net_cauris, created_at)
        VALUES ('ord-1', 'u1', 'modernite-tradition', 'BUY', 25, 16, 400, 0, 400, ?)
      `).run(t0.toISOString());
      db.prepare(`
        INSERT INTO game_position_lots (id, user_id, series_id, order_id, shares_initial, shares_remaining, unit_price, unlocked_at, created_at)
        VALUES ('lot-1', 'u1', 'modernite-tradition', 'ord-1', 25, 25, 16, ?, ?)
      `).run(t0.toISOString(), t0.toISOString());

      tickAllSeriesPrices(db, new Date('2026-12-01T11:00:00Z'));
      const statsBefore = getSerieStats(db, 'modernite-tradition', new Date('2026-12-01T11:00:00Z'));

      assert.equal(statsBefore.isLaunched, false);
      assert.equal(statsBefore.currentPrice, GAME_CONFIG.STARTING_PRICE);
      assert.equal(statsBefore.caurisPlacedTotal, 400);
      assert.equal(statsBefore.expectationRank, 1);
      assert.equal(statsBefore.storytellersCount, 1);
    } finally {
      db.close();
    }
  });

  it('calcule Q, P, V, D, applique le clamp ±10 % / 24 h, le plancher à 1 et exclut les détenteurs de Q', () => {
    const db = openGameDatabase(':memory:');
    try {
      const t0 = new Date('2026-12-01T10:00:00Z');
      // Comptes de plus de 7 jours pour poids 1.0
      const oldCreated = new Date('2026-10-01T10:00:00Z');
      for (let i = 1; i <= 55; i += 1) {
        ensureGameAccount(db, { uid: `story-${i}`, name: `Conteur ${i}` }, oldCreated);
      }
      ensureGameAccount(db, { uid: 'eval-valid', name: 'Eval Valide' }, oldCreated);
      ensureGameAccount(db, { uid: 'eval-holder', name: 'Eval Détenteur' }, oldCreated);

      // Activer le lancement global
      setLaunchState(db, { isLaunched: true }, t0);

      // 50 conteurs uniques validés -> P = 1.0
      const insertStory = db.prepare(`
        INSERT INTO story_submissions_game (video_id, series_id, family, author_user_id, title, is_validated, created_at)
        VALUES (?, 'fiat-luxe', 'FOCUS', ?, ?, 1, ?)
      `);
      for (let i = 1; i <= 50; i += 1) {
        insertStory.run(`fl-vid-${i}`, `story-${i}`, `Histoire ${i}`, t0.toISOString());
      }

      // Note valide à 100 (poids 1), et une note à 0 d'un détenteur (doit être ignorée dans Q)
      db.prepare(`
        INSERT INTO game_evaluations (
          id, user_id, video_id, series_id, family, author_user_id,
          resonance, impact, authenticity, originality, mean_score, weight,
          is_holder_at_eval, is_suspicious_snapshot, editable_until, created_at, updated_at
        ) VALUES ('ev-good', 'eval-valid', 'fl-vid-1', 'fiat-luxe', 'FOCUS', 'story-1', 100, 100, 100, 100, 100, 1, 0, 0, ?, ?, ?)
      `).run(t0.toISOString(), t0.toISOString(), t0.toISOString());

      db.prepare(`
        INSERT INTO game_evaluations (
          id, user_id, video_id, series_id, family, author_user_id,
          resonance, impact, authenticity, originality, mean_score, weight,
          is_holder_at_eval, is_suspicious_snapshot, editable_until, created_at, updated_at
        ) VALUES ('ev-holder', 'eval-holder', 'fl-vid-2', 'fiat-luxe', 'FOCUS', 'story-2', 0, 0, 0, 0, 0, 1, 1, 0, ?, ?, ?)
      `).run(t0.toISOString(), t0.toISOString(), t0.toISOString());

      // Tick à t0 + 1h : Q = (100 + 20*50) / (1 + 20) / 100 = 1100 / 2100 ≈ 0.5238, P = 1 -> V ≈ 24.38
      // Clamp ±10 % par rapport à 16 -> max 17.60
      const t1 = new Date('2026-12-01T11:00:00Z');
      tickAllSeriesPrices(db, t1);
      const s1 = getSerieStats(db, 'fiat-luxe', t1);

      const expectedQ = (100 + 20 * 50) / 21 / 100;
      assert.ok(Math.abs(s1.qQuality - expectedQ) < 0.001);
      assert.equal(s1.pParticipation, 1);
      assert.equal(s1.evaluationsCount, 1); // l'évaluation du détenteur n'est pas comptée
      assert.equal(s1.currentPrice, 17.6); // borné à +10 % sur 24h

      // À t1 + 25h, l'ancre 24h est t1 (17.6 cauris), donc le cours peut monter jusqu'à 17.6 * 1.1 = 19.36
      const t25 = new Date('2026-12-02T12:00:00Z');
      tickAllSeriesPrices(db, t25);
      const s2 = getSerieStats(db, 'fiat-luxe', t25);
      assert.equal(s2.currentPrice, 19.36);

      // Pause manuelle d'une seule série -> revient figée à 16
      setLaunchState(db, { isLaunched: false, seriesId: 'fiat-luxe' }, t25);
      const sPaused = getSerieStats(db, 'fiat-luxe', t25);
      assert.equal(sPaused.isLaunched, false);
      assert.equal(sPaused.currentPrice, 16);
    } finally {
      db.close();
    }
  });

  it('agrège les points horaires > 30 jours dans series_price_daily sans perdre la variation 30j', () => {
    const db = openGameDatabase(':memory:');
    try {
      const oldDay1 = new Date('2026-10-15T10:00:00Z');
      const oldDay2 = new Date('2026-10-15T14:00:00Z');
      db.prepare(`
        INSERT INTO series_price_history (series_id, price, v_value, d_pressure, q_quality, p_participation, recorded_at)
        VALUES ('hoxo', 10.5, 10.5, 0, 0.52, 0.1, ?)
      `).run(oldDay1.toISOString());
      db.prepare(`
        INSERT INTO series_price_history (series_id, price, v_value, d_pressure, q_quality, p_participation, recorded_at)
        VALUES ('hoxo', 11.2, 11.2, 0, 0.55, 0.12, ?)
      `).run(oldDay2.toISOString());

      const now = new Date('2026-12-01T12:00:00Z');
      const res = rollupOldPriceHistory(db, now);
      assert.ok(res.rolledUpDays >= 1);
      assert.equal(res.deletedHourlyRows, 2);

      const daily = db
        .prepare(`SELECT open_price, close_price, min_price, max_price FROM series_price_daily WHERE series_id = 'hoxo' AND day_key = '2026-10-15'`)
        .get() as { open_price: number; close_price: number; min_price: number; max_price: number };
      assert.equal(daily.open_price, 10.5);
      assert.equal(daily.close_price, 11.2);
      assert.equal(daily.min_price, 10.5);
      assert.equal(daily.max_price, 11.2);
    } finally {
      db.close();
    }
  });

  it('protège GET /api/game/series contre les mineurs (403) et expose /admin/launch aux admins uniquement', async () => {
    const db = openGameDatabase(':memory:');
    const now = new Date('2026-12-01T12:00:00Z');
    const app = express();
    app.use(express.json());
    app.use(
      '/api/game',
      createGameRouter({
        db,
        nowProvider: () => now,
        verifyToken: async (token) => {
          if (token === 'minor') return { uid: 'u-minor', name: 'Mineur' };
          if (token === 'adult') return { uid: 'u-adult', name: 'Majeur' };
          if (token === 'admin') return { uid: 'u-admin', email: 'romeoeshe@gmail.com', emailVerified: true };
          throw new Error('bad token');
        }
      })
    );

    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      ensureGameAccount(db, { uid: 'u-minor', name: 'Mineur' }, now);
      recordUserBirthDate(db, 'u-minor', '2011-01-01', now);
      ensureGameAccount(db, { uid: 'u-adult', name: 'Majeur' }, now);
      recordUserBirthDate(db, 'u-adult', '1995-01-01', now);

      const minorRes = await fetch(`${baseUrl}/api/game/series`, {
        headers: { Authorization: 'Bearer minor' }
      });
      assert.equal(minorRes.status, 403);

      const adultRes = await fetch(`${baseUrl}/api/game/series`, {
        headers: { Authorization: 'Bearer adult' }
      });
      assert.equal(adultRes.status, 200);
      const adultJson = (await adultRes.json()) as { series: Array<{ seriesId: string }> };
      assert.equal(adultJson.series.length, 16);

      const launchForbidden = await fetch(`${baseUrl}/api/game/admin/launch`, {
        method: 'POST',
        headers: { Authorization: 'Bearer adult', 'Content-Type': 'application/json' },
        body: JSON.stringify({ isLaunched: true })
      });
      assert.equal(launchForbidden.status, 403);

      const launchOk = await fetch(`${baseUrl}/api/game/admin/launch`, {
        method: 'POST',
        headers: { Authorization: 'Bearer admin', 'Content-Type': 'application/json' },
        body: JSON.stringify({ isLaunched: true })
      });
      assert.equal(launchOk.status, 200);
      const launchJson = (await launchOk.json()) as { globalLaunched: boolean; effectiveLaunched: boolean };
      assert.equal(launchJson.globalLaunched, true);
      assert.equal(launchJson.effectiveLaunched, true);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      db.close();
    }
  });
});

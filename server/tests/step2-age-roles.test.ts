import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import { openGameDatabase } from '../gameDb';
import { appendLedgerEntry, ensureGameAccount, getBalanceCauris } from '../gameAccountService';
import { createGameRouter } from '../gameRouter';

describe('Étape 2 — Date de naissance, contrôle 18+ serveur et rôles équipe/égérie', () => {
  async function startTestServer(fixedNow: Date) {
    const db = openGameDatabase(':memory:');
    const app = express();
    app.use(express.json());
    app.use(
      '/api/game',
      createGameRouter({
        db,
        nowProvider: () => fixedNow,
        verifyToken: async (token) => {
          if (token === 'minor-token') {
            return { uid: 'u-minor', name: 'Jeune Conteur' };
          }
          if (token === 'adult-token') {
            return { uid: 'u-adult', name: 'Majeur Conteur' };
          }
          if (token === 'admin-token') {
            return { uid: 'u-admin', email: 'romeoeshe@gmail.com', emailVerified: true, name: 'Admin' };
          }
          throw new Error('invalid token');
        }
      })
    );

    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    return {
      db,
      baseUrl: `http://127.0.0.1:${port}`,
      close: async () => {
        await new Promise<void>((resolve) => server.close(() => resolve()));
        db.close();
      }
    };
  }

  it('bloque l’accès marché tant que la date de naissance manque ou si < 18 ans, et autorise à ≥ 18 ans', async () => {
    const { baseUrl, close } = await startTestServer(new Date('2026-12-01T12:00:00Z'));
    try {
      // Avant saisie de date : /market/guard renvoie 403 BIRTH_DATE_REQUIRED
      const beforeGuard = await fetch(`${baseUrl}/api/game/market/guard`, {
        headers: { Authorization: 'Bearer minor-token' }
      });
      assert.equal(beforeGuard.status, 403);
      const beforeJson = (await beforeGuard.json()) as { code: string };
      assert.equal(beforeGuard.status, 403);
      assert.equal(beforeJson.code, 'BIRTH_DATE_REQUIRED');

      // Date invalide (2010-02-31) -> 400
      const invalidRes = await fetch(`${baseUrl}/api/game/birth-date`, {
        method: 'POST',
        headers: { Authorization: 'Bearer minor-token', 'Content-Type': 'application/json' },
        body: JSON.stringify({ birthDate: '2010-02-31' })
      });
      assert.equal(invalidRes.status, 400);

      // Compte mineur (né le 2010-05-10 -> 16 ans en 2026) -> isAdult=false, /market/guard -> 403 MINOR_RESTRICTED
      const minorSubmit = await fetch(`${baseUrl}/api/game/birth-date`, {
        method: 'POST',
        headers: { Authorization: 'Bearer minor-token', 'Content-Type': 'application/json' },
        body: JSON.stringify({ birthDate: '2010-05-10' })
      });
      assert.equal(minorSubmit.status, 200);
      const minorSubmitJson = (await minorSubmit.json()) as { isAdult: boolean; hasBirthDate: boolean };
      assert.equal(minorSubmitJson.hasBirthDate, true);
      assert.equal(minorSubmitJson.isAdult, false);

      const minorGuard = await fetch(`${baseUrl}/api/game/market/guard`, {
        headers: { Authorization: 'Bearer minor-token' }
      });
      assert.equal(minorGuard.status, 403);
      const minorGuardJson = (await minorGuard.json()) as { code: string };
      assert.equal(minorGuardJson.code, 'MINOR_RESTRICTED');

      // Tentative de triche en modifiant sa date de naissance -> 409
      const cheatRes = await fetch(`${baseUrl}/api/game/birth-date`, {
        method: 'POST',
        headers: { Authorization: 'Bearer minor-token', 'Content-Type': 'application/json' },
        body: JSON.stringify({ birthDate: '1990-01-01' })
      });
      assert.equal(cheatRes.status, 409);

      // Compte majeur (né le 2000-03-20 -> 26 ans) -> isAdult=true, /market/guard -> 200
      const adultSubmit = await fetch(`${baseUrl}/api/game/birth-date`, {
        method: 'POST',
        headers: { Authorization: 'Bearer adult-token', 'Content-Type': 'application/json' },
        body: JSON.stringify({ birthDate: '2000-03-20' })
      });
      assert.equal(adultSubmit.status, 200);
      const adultSubmitJson = (await adultSubmit.json()) as { isAdult: boolean };
      assert.equal(adultSubmitJson.isAdult, true);

      const adultGuard = await fetch(`${baseUrl}/api/game/market/guard`, {
        headers: { Authorization: 'Bearer adult-token' }
      });
      assert.equal(adultGuard.status, 200);
      const adultGuardJson = (await adultGuard.json()) as { allowed: boolean };
      assert.equal(adultGuardJson.allowed, true);

      // /me ne renvoie jamais birthDate brute
      const meRes = await fetch(`${baseUrl}/api/game/me`, {
        headers: { Authorization: 'Bearer adult-token' }
      });
      const meJson = (await meRes.json()) as { account: Record<string, unknown> };
      assert.equal('birthDate' in meJson.account, false);
      assert.equal('birth_date' in meJson.account, false);
    } finally {
      await close();
    }
  });

  it('attribue les rôles équipe/égérie côté admin et liquide sans frais les parts concernées', async () => {
    const fixedNow = new Date('2026-12-01T12:00:00Z');
    const { db, baseUrl, close } = await startTestServer(fixedNow);
    try {
      ensureGameAccount(db, { uid: 'u-adult', name: 'Majeur Conteur' }, fixedNow);

      // Simuler une position active de 3 parts à 10 cauris sur modernite-tradition
      db.prepare(`
        INSERT INTO game_orders (id, user_id, series_id, side, shares, unit_price, gross_cauris, fee_cauris, net_cauris, created_at)
        VALUES ('ord-seed-1', 'u-adult', 'modernite-tradition', 'BUY', 3, 10, 30, 1, 31, ?)
      `).run(fixedNow.toISOString());
      db.prepare(`
        INSERT INTO game_position_lots (id, user_id, series_id, order_id, shares_initial, shares_remaining, unit_price, unlocked_at, created_at)
        VALUES ('lot-seed-1', 'u-adult', 'modernite-tradition', 'ord-seed-1', 3, 3, 10, ?, ?)
      `).run(fixedNow.toISOString(), fixedNow.toISOString());
      appendLedgerEntry(db, {
        userId: 'u-adult',
        amount: -31,
        eventType: 'ORDER_BUY',
        idempotencyKey: 'seed-buy-1',
        createdAt: fixedNow.toISOString()
      });
      assert.equal(getBalanceCauris(db, 'u-adult'), 969);

      // Non-admin refusé (403)
      const nonAdminRes = await fetch(`${baseUrl}/api/game/admin/roles`, {
        method: 'POST',
        headers: { Authorization: 'Bearer adult-token', 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: 'u-adult', seriesId: 'modernite-tradition', role: 'EFFIGIE' })
      });
      assert.equal(nonAdminRes.status, 403);

      // Admin attribue rôle EFFIGIE -> liquidation sans frais (3 * 10 = +30 cauris)
      const adminRes = await fetch(`${baseUrl}/api/game/admin/roles`, {
        method: 'POST',
        headers: { Authorization: 'Bearer admin-token', 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: 'u-adult', seriesId: 'modernite-tradition', role: 'EFFIGIE' })
      });
      assert.equal(adminRes.status, 200);
      const adminJson = (await adminRes.json()) as {
        liquidatedSeries: string[];
        creditedCauris: number;
      };
      assert.deepEqual(adminJson.liquidatedSeries, ['modernite-tradition']);
      assert.equal(adminJson.creditedCauris, 30);
      assert.equal(getBalanceCauris(db, 'u-adult'), 999);
    } finally {
      await close();
    }
  });
});

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import { openGameDatabase } from '../gameDb';
import { ensureGameAccount, getBalanceCauris, runMonthlyRefills } from '../gameAccountService';
import { createGameRouter } from '../gameRouter';
import { GAME_CONFIG, MARKET_NAME, QUOTED_SERIES_CATALOG } from '../../src/config/gameConfig';

describe('Étape 1 — Registre serveur en ajout seul et dotations cauris', () => {
  it('verrouille game_ledger en ajout seul (UPDATE et DELETE interdits par triggers SQL)', () => {
    const db = openGameDatabase(':memory:');
    ensureGameAccount(db, { uid: 'u-trig', email: 'trig@example.com', name: 'Testeur' }, new Date('2026-01-15T10:00:00Z'));

    assert.equal(getBalanceCauris(db, 'u-trig'), GAME_CONFIG.INITIAL_SIGNUP_CAURIS);

    assert.throws(() => {
      db.prepare(`UPDATE game_ledger SET amount = 999999 WHERE user_id = ?`).run('u-trig');
    }, /ajout seul/i);

    assert.throws(() => {
      db.prepare(`DELETE FROM game_ledger WHERE user_id = ?`).run('u-trig');
    }, /ajout seul/i);

    assert.equal(getBalanceCauris(db, 'u-trig'), GAME_CONFIG.INITIAL_SIGNUP_CAURIS);
    db.close();
  });

  it('crédite 1 000 cauris à l’inscription de façon idempotente puis +300 le 1er des mois suivants', () => {
    const db = openGameDatabase(':memory:');
    const jan = new Date('2026-01-15T10:00:00Z');
    const feb = new Date('2026-02-01T00:05:00Z');

    const first = ensureGameAccount(db, { uid: 'u-month', name: 'Aïcha' }, jan);
    assert.equal(first.balanceCauris, 1000);

    // Double appel le même mois : toujours 1000
    const second = ensureGameAccount(db, { uid: 'u-month', name: 'Aïcha' }, jan);
    assert.equal(second.balanceCauris, 1000);

    // Recharge du mois d'inscription : aucun crédit supplémentaire
    const sameMonthRefill = runMonthlyRefills(db, jan);
    assert.equal(sameMonthRefill.creditedCount, 0);
    assert.equal(getBalanceCauris(db, 'u-month'), 1000);

    // Passage au 1er février : +300 cauris exactement une fois
    const febRefill1 = runMonthlyRefills(db, feb);
    assert.equal(febRefill1.creditedCount, 1);
    assert.equal(getBalanceCauris(db, 'u-month'), 1300);

    const febRefill2 = runMonthlyRefills(db, feb);
    assert.equal(febRefill2.creditedCount, 0);
    assert.equal(getBalanceCauris(db, 'u-month'), 1300);
    db.close();
  });

  it('protège GET /api/game/me par JWT (401 sans jeton valide) et expose les 16 séries sans birthDate', async () => {
    assert.equal(MARKET_NAME, 'Productions');
    assert.equal(QUOTED_SERIES_CATALOG.length, 16);

    const db = openGameDatabase(':memory:');
    const app = express();
    app.use(express.json());
    app.use(
      '/api/game',
      createGameRouter({
        db,
        verifyToken: async (token) => {
          if (token === 'valid-test-token') {
            return { uid: 'u-jwt-1', email: 'jwt@example.com', name: 'Koffi Test' };
          }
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
      const unauth = await fetch(`${baseUrl}/api/game/me`);
      assert.equal(unauth.status, 401);

      const badAuth = await fetch(`${baseUrl}/api/game/me`, {
        headers: { Authorization: 'Bearer invalid-token' }
      });
      assert.equal(badAuth.status, 401);

      const okRes = await fetch(`${baseUrl}/api/game/me`, {
        headers: { Authorization: 'Bearer valid-test-token' }
      });
      assert.equal(okRes.status, 200);
      const body = (await okRes.json()) as {
        marketName: string;
        account: Record<string, unknown>;
      };
      assert.equal(body.marketName, 'Productions');
      assert.equal(body.account.balanceCauris, 1000);
      assert.equal('birthDate' in body.account, false);
      assert.equal('birth_date' in body.account, false);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      db.close();
    }
  });
});

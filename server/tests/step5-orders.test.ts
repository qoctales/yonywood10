import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import { openGameDatabase } from '../gameDb';
import { ensureGameAccount, recordUserBirthDate, setUserSeriesRole, setUserTeamRole } from '../gameAccountService';
import { createGameRouter } from '../gameRouter';
import { getUserPortfolio, placeGameOrder } from '../gameOrdersService';
import { setLaunchState } from '../gamePricing';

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
      nowProvider: () => new Date('2026-06-15T12:00:00.000Z')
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

test('Étape 5.1 — Achat valide, sans frais et plafond 40 % pré-ordre', () => {
  const db = openGameDatabase(':memory:');
  try {
    const now = new Date('2026-06-15T12:00:00.000Z');
    ensureGameAccount(db, { uid: 'player-cap', email: 'cap@example.com' }, now);
    recordUserBirthDate(db, 'player-cap', '1992-04-10', now);

    // Solde initial 256 cauris. À 16 cauris la part, 40 % = 102,4 cauris -> 6 parts max.
    // 7 parts = 112 cauris > 102,4 -> rejeté.
    assert.throws(
      () =>
        placeGameOrder(
          db,
          'player-cap',
          { seriesId: 'modernite-tradition', side: 'BUY', shares: 7 },
          now
        ),
      (err: any) => err?.code === 'SERIES_CAP_EXCEEDED'
    );

    // 6 parts = 96 cauris, sans frais -> 96 cauris débités, solde 160
    const placed = placeGameOrder(
      db,
      'player-cap',
      { seriesId: 'modernite-tradition', side: 'BUY', shares: 6 },
      now
    );
    assert.equal(placed.grossCauris, 96);
    assert.equal(placed.feeCauris, 0);
    assert.equal(placed.netCauris, 96);
    assert.equal(placed.balanceCauris, 160);

    // Vérifier qu'aucune ligne ORDER_FEE_BURN n'est écrite (frais = 0)
    const feeEntry = db
      .prepare(
        `SELECT amount FROM game_ledger WHERE user_id = 'player-cap' AND event_type = 'ORDER_FEE_BURN'`
      )
      .get();
    assert.equal(feeEntry, undefined);

    // Si le cours monte ensuite à 24 cauris, la série pèse > 40 % :
    // l'utilisateur garde ses 6 parts, ne peut plus en racheter, et peut vendre après 24h.
    setLaunchState(db, { isLaunched: true }, now);
    db.prepare(`UPDATE series_market_state SET current_price = 24 WHERE series_id = 'modernite-tradition'`).run();

    const portfolioAfterRise = getUserPortfolio(db, 'player-cap', now);
    assert.equal(portfolioAfterRise.positions[0].sharesTotal, 6);
    assert.equal(portfolioAfterRise.positions[0].isAtOrAboveCap, true);

    assert.throws(
      () =>
        placeGameOrder(
          db,
          'player-cap',
          { seriesId: 'modernite-tradition', side: 'BUY', shares: 1 },
          now
        ),
      (err: any) => err?.code === 'SERIES_CAP_EXCEEDED'
    );
  } finally {
    db.close();
  }
});

test('Étape 5.2 — Délai de revente 24 h par lot FIFO et rejet solde insuffisant', () => {
  const db = openGameDatabase(':memory:');
  try {
    const t0 = new Date('2026-06-15T10:00:00.000Z');
    ensureGameAccount(db, { uid: 'player-lock', email: 'lock@example.com' }, t0);
    recordUserBirthDate(db, 'player-lock', '1990-01-01', t0);

    // Solde insuffisant (17 parts à 16 cauris = 272 > 256)
    assert.throws(
      () =>
        placeGameOrder(
          db,
          'player-lock',
          { seriesId: 'jesus-legba', side: 'BUY', shares: 17 },
          t0
        ),
      (err: any) => err?.code === 'INSUFFICIENT_BALANCE'
    );

    // Achat lot 1 (3 parts à t0 = 48 cauris)
    placeGameOrder(db, 'player-lock', { seriesId: 'jesus-legba', side: 'BUY', shares: 3 }, t0);

    // Revente à t0 + 23h59 -> bloquée (SELL_LOCKED)
    const t23h59 = new Date('2026-06-16T09:59:00.000Z');
    assert.throws(
      () =>
        placeGameOrder(
          db,
          'player-lock',
          { seriesId: 'jesus-legba', side: 'SELL', shares: 3 },
          t23h59
        ),
      (err: any) => err?.code === 'SELL_LOCKED'
    );

    // Achat lot 2 (3 parts à t0 + 24h = 48 cauris)
    const t24h = new Date('2026-06-16T10:00:00.000Z');
    placeGameOrder(db, 'player-lock', { seriesId: 'jesus-legba', side: 'BUY', shares: 3 }, t24h);

    // À t24h : 3 parts débloquées (lot 1), 3 parts bloquées (lot 2)
    // Vendre 4 parts doit échouer, vendre 3 parts réussit sans frais (3 * 16 = 48 cauris)
    assert.throws(
      () =>
        placeGameOrder(
          db,
          'player-lock',
          { seriesId: 'jesus-legba', side: 'SELL', shares: 4 },
          t24h
        ),
      (err: any) => err?.code === 'SELL_LOCKED'
    );

    const sold = placeGameOrder(
      db,
      'player-lock',
      { seriesId: 'jesus-legba', side: 'SELL', shares: 3 },
      t24h
    );
    assert.equal(sold.grossCauris, 48);
    assert.equal(sold.feeCauris, 0);
    assert.equal(sold.netCauris, 48);

    const pAfter = getUserPortfolio(db, 'player-lock', t24h);
    assert.equal(pAfter.positions.length, 1);
    assert.equal(pAfter.positions[0].sharesTotal, 3);
    assert.equal(pAfter.positions[0].sharesLocked, 3);
    assert.equal(pAfter.orders.length, 3);
  } finally {
    db.close();
  }
});

test('Étape 5.3 — Exclusions HTTP mineur (403), égérie série (403) et équipe Gbadoo (403)', async () => {
  await withTestServer(async (baseUrl, db) => {
    const now = new Date('2026-06-15T12:00:00.000Z');
    ensureGameAccount(db, { uid: 'minor-usr', email: 'minor@example.com' }, now);
    recordUserBirthDate(db, 'minor-usr', '2012-03-01', now);

    const minorRes = await fetch(`${baseUrl}/api/game/orders`, {
      method: 'POST',
      headers: { Authorization: 'Bearer minor-usr', 'Content-Type': 'application/json' },
      body: JSON.stringify({ seriesId: 'artistes', side: 'BUY', shares: 2 })
    });
    assert.equal(minorRes.status, 403);

    ensureGameAccount(db, { uid: 'effigie-usr', email: 'effigie@example.com' }, now);
    recordUserBirthDate(db, 'effigie-usr', '1991-01-01', now);
    setUserSeriesRole(db, 'effigie-usr', 'artistes', 'EFFIGIE', now);

    const effigieRes = await fetch(`${baseUrl}/api/game/orders`, {
      method: 'POST',
      headers: { Authorization: 'Bearer effigie-usr', 'Content-Type': 'application/json' },
      body: JSON.stringify({ seriesId: 'artistes', side: 'BUY', shares: 2 })
    });
    assert.equal(effigieRes.status, 403);

    // L'égérie sur 'artistes' peut toutefois acheter sur une autre série
    const otherRes = await fetch(`${baseUrl}/api/game/orders`, {
      method: 'POST',
      headers: { Authorization: 'Bearer effigie-usr', 'Content-Type': 'application/json' },
      body: JSON.stringify({ seriesId: 'diasporas', side: 'BUY', shares: 2 })
    });
    assert.equal(otherRes.status, 201);

    // Passage en équipe Gbadoo -> refus global 403
    setUserTeamRole(db, 'effigie-usr', true, now);
    const teamRes = await fetch(`${baseUrl}/api/game/orders`, {
      method: 'POST',
      headers: { Authorization: 'Bearer effigie-usr', 'Content-Type': 'application/json' },
      body: JSON.stringify({ seriesId: 'diasporas', side: 'BUY', shares: 1 })
    });
    assert.equal(teamRes.status, 403);

    // GET /api/game/portfolio pour un adulte valide
    ensureGameAccount(db, { uid: 'adult-ok', email: 'adult@example.com' }, now);
    recordUserBirthDate(db, 'adult-ok', '1988-05-05', now);
    await fetch(`${baseUrl}/api/game/orders`, {
      method: 'POST',
      headers: { Authorization: 'Bearer adult-ok', 'Content-Type': 'application/json' },
      body: JSON.stringify({ seriesId: 'fiat-luxe', side: 'BUY', shares: 5 })
    });

    const portfolioRes = await fetch(`${baseUrl}/api/game/portfolio`, {
      headers: { Authorization: 'Bearer adult-ok' }
    });
    assert.equal(portfolioRes.status, 200);
    const portfolioJson = (await portfolioRes.json()) as {
      balanceCauris: number;
      positions: Array<{ seriesId: string; sharesTotal: number }>;
    };
    assert.equal(portfolioJson.balanceCauris, 176); // 256 - (5 * 16)
    assert.equal(portfolioJson.positions[0].seriesId, 'fiat-luxe');
    assert.equal(portfolioJson.positions[0].sharesTotal, 5);
  });
});

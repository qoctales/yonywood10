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

test('Étape 5.1 — Achat valide, frais brûlés 1 % et plafond 40 % pré-ordre hors frais', () => {
  const db = openGameDatabase(':memory:');
  try {
    const now = new Date('2026-06-15T12:00:00.000Z');
    ensureGameAccount(db, { uid: 'player-cap', email: 'cap@example.com' }, now);
    recordUserBirthDate(db, 'player-cap', '1992-04-10', now);

    // Solde initial 1 000 cauris. À 10 cauris la part, 40 % = 400 cauris -> 40 parts max.
    // 41 parts = 410 cauris > 400 -> rejeté.
    assert.throws(
      () =>
        placeGameOrder(
          db,
          'player-cap',
          { seriesId: 'modernite-tradition', side: 'BUY', shares: 41 },
          now
        ),
      (err: any) => err?.code === 'SERIES_CAP_EXCEEDED'
    );

    // 40 parts = 400 cauris + 1 % (4 cauris) = 404 cauris débités, solde 596
    const placed = placeGameOrder(
      db,
      'player-cap',
      { seriesId: 'modernite-tradition', side: 'BUY', shares: 40 },
      now
    );
    assert.equal(placed.grossCauris, 400);
    assert.equal(placed.feeCauris, 4);
    assert.equal(placed.netCauris, 404);
    assert.equal(placed.balanceCauris, 596);

    // Vérifier la trace ORDER_FEE_BURN dans game_ledger
    const feeEntry = db
      .prepare(
        `SELECT amount, event_type, is_external_credit FROM game_ledger WHERE user_id = 'player-cap' AND event_type = 'ORDER_FEE_BURN'`
      )
      .get() as { amount: number; event_type: string; is_external_credit: number };
    assert.equal(feeEntry.amount, -4);
    assert.equal(feeEntry.is_external_credit, 0);

    // Si le cours monte ensuite à 15 cauris, la série pèse > 40 % :
    // l'utilisateur garde ses 40 parts, ne peut plus en racheter, et peut vendre après 24h.
    setLaunchState(db, { isLaunched: true }, now);
    db.prepare(`UPDATE series_market_state SET current_price = 15 WHERE series_id = 'modernite-tradition'`).run();

    const portfolioAfterRise = getUserPortfolio(db, 'player-cap', now);
    assert.equal(portfolioAfterRise.positions[0].sharesTotal, 40);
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

    // Solde insuffisant (101 parts à 10 cauris)
    assert.throws(
      () =>
        placeGameOrder(
          db,
          'player-lock',
          { seriesId: 'jesus-legba', side: 'BUY', shares: 101 },
          t0
        ),
      (err: any) => err?.code === 'INSUFFICIENT_BALANCE'
    );

    // Achat lot 1 (10 parts à t0)
    placeGameOrder(db, 'player-lock', { seriesId: 'jesus-legba', side: 'BUY', shares: 10 }, t0);

    // Revente à t0 + 23h59 -> bloquée (SELL_LOCKED)
    const t23h59 = new Date('2026-06-16T09:59:00.000Z');
    assert.throws(
      () =>
        placeGameOrder(
          db,
          'player-lock',
          { seriesId: 'jesus-legba', side: 'SELL', shares: 5 },
          t23h59
        ),
      (err: any) => err?.code === 'SELL_LOCKED'
    );

    // Achat lot 2 (5 parts à t0 + 24h)
    const t24h = new Date('2026-06-16T10:00:00.000Z');
    placeGameOrder(db, 'player-lock', { seriesId: 'jesus-legba', side: 'BUY', shares: 5 }, t24h);

    // À t24h : 10 parts débloquées (lot 1), 5 parts bloquées (lot 2)
    // Vendre 11 parts doit échouer, vendre 10 parts réussit avec frais minimum 1 cauri (1% de 100 = 1)
    assert.throws(
      () =>
        placeGameOrder(
          db,
          'player-lock',
          { seriesId: 'jesus-legba', side: 'SELL', shares: 11 },
          t24h
        ),
      (err: any) => err?.code === 'SELL_LOCKED'
    );

    const sold = placeGameOrder(
      db,
      'player-lock',
      { seriesId: 'jesus-legba', side: 'SELL', shares: 10 },
      t24h
    );
    assert.equal(sold.grossCauris, 100);
    assert.equal(sold.feeCauris, 1);
    assert.equal(sold.netCauris, 99);

    const pAfter = getUserPortfolio(db, 'player-lock', t24h);
    assert.equal(pAfter.positions.length, 1);
    assert.equal(pAfter.positions[0].sharesTotal, 5);
    assert.equal(pAfter.positions[0].sharesLocked, 5);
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
    assert.equal(portfolioJson.balanceCauris, 949); // 1000 - (50 + 1)
    assert.equal(portfolioJson.positions[0].seriesId, 'fiat-luxe');
    assert.equal(portfolioJson.positions[0].sharesTotal, 5);
  });
});

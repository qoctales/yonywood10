# Bilan d'implémentation — Jeu fictif Gbadoo (`Marché des histoires`)

> Ce bilan résume ce qui a été réalisé sur les **8 étapes** du plan (`docs/PLAN-JEU-GBADOO.md`), les vérifications automatisées exécutées, les audits `localStorage` et mots interdits, ainsi que les limites connues du bac à sable.

---

## 1. Synthèse des livrables par étape

1. **Étape 1 — Configuration unique & Registre serveur `game_ledger`**
   - Configuration unique centralisée dans `src/config/gameConfig.ts` (`MARKET_NAME = 'Marché des histoires'`, `GAME_DISCLAIMER = 'Jeu : cauris fictifs, aucune valeur réelle'`, tous les paramètres numériques du jeu et les `16` séries cotées : `8` Duocumentaires + `8` Focus).
   - Base SQL serveur (`server/gameDb.ts` via `node:sqlite`) avec registre `game_ledger` strictement en ajout seul protégé par triggers SQL (`BEFORE UPDATE` / `BEFORE DELETE`).
   - Vérification JWT Firebase côté serveur via certificats publics Google X.509 (`server/firebaseJwt.ts`) et compte de jeu idempotent (`+1 000` cauris à l'inscription, `+300` le 1er du mois en heure `Africa/Porto-Novo`).
   - Durcissement de `firestore.rules` (blocage des écritures client sur `share_purchases`).

2. **Étape 2 — Contrôle d'âge `18+` côté serveur et rôles d'exclusion**
   - Collecte privée de la date de naissance à la première entrée dans le jeu (`AgeGatePrompt.tsx`, `POST /api/game/birth-date`), sans exposition publique de `birth_date`.
   - Blocage strict (`403 MINOR_RESTRICTED`) des mineurs sur `/api/game/series`, `/api/game/orders`, `/api/game/portfolio`, `/api/game/leaderboards` tout en conservant le visionnage, l'évaluation et le dépôt d'histoires ouverts.
   - Gestion des rôles `is_team` et `EFFIGIE`/`EQUIPE` par série (`POST /api/game/admin/roles`) avec liquidation sans frais des parts incompatibles.

3. **Étape 3 — Moteur de cours (`Q`, `P`, `V`, `D`), gel avant lancement & `getSerieStats`**
   - Implémentation dans `server/gamePricing.ts` : lissage bayésien `Q` (`+ 20 × 50`), participation `P = min(1, conteurs / 50)`, `V`, pression nette amortie sur `14` jours `D` (`±20 %`), plancher à `1` cauri, borne de variation `±10 % / 24 h`, agrégation journalière au-delà de `30` jours (`series_price_daily`), interrupteur manuel `is_launched` (cours figé à `10` avant lancement), fonction unique `getSerieStats(serieId)` et tâche horaire dans `server.ts`.

4. **Étape 4 — Écran `Marché des histoires` & navigation 5 onglets**
   - Création de `src/components/MarketScreen.tsx` (carrousel 9:16 recto/verso au tap, filtres Toutes/Duos/Focus, état `Avant-première` et rang d'attente, mention permanente `GAME_DISCLAIMER`).
   - Ajout du 5e onglet dans `src/components/BottomMenu.tsx` et route `/marche-des-histoires` dans `src/App.tsx`.
   - Nouvelle illustration de la carte 7 (`src/assets/images/hero_card7_marche_cauris_1796166816900.jpg`) dédiée aux cauris sans pièces ni monnaie réelle.

5. **Étape 5 — Ordres atomiques serveur & `Mon portefeuille` (remplacement 10D)**
   - Exécution atomique `BUY`/`SELL` (`server/gameOrdersService.ts`, `POST /api/game/orders`) : parts entières ≥ 1, frais fictifs brûlés `1 %` (`min 1` cauri), verrou de revente `24 h` par lot FIFO, plafond `40 %` pré-ordre hors frais à l'achat (sans vente forcée en cas de hausse).
   - Écran `src/components/game/MyPortfolioView.tsx` et intégration du module Acheter/Vendre et du lien `« Défendre cette série »` dans `MarketScreen.tsx`, en remplacement de l'ancien flux 10D en `FCFA`/`localStorage`.

6. **Étape 6 — Évaluation à 4 curseurs, 80 % de lecture active, gains `+1/+25/+50`, gain conteur `0–3` & anti-triche**
   - Unification dans `src/components/game/FourCriteriaEvalPanel.tsx` et `src/components/ResonanceModal.tsx` : 4 curseurs obligatoires (`Résonance`, `Impact`, `Authenticité`, `Originalité`, entiers `0–100`, départ `null`).
   - `ResonanceFaceToFaceCard.tsx` converti en affichage lecture seule des moyennes publiques séparées A et B (suppression totale de `pctA = 100 - val`), avec évaluation séparée A puis B dans `DuoFeedScreen.tsx`.
   - Suivi serveur de lecture active `>= 80 %` (`src/hooks/useActiveVideoWatch.ts`, `/api/game/watch`) connecté dans `DuoFeedScreen`, `FocusScreen`, `SagasScreen`, `ProtagonistTeaserModal`, `MatrixExplorer`, `DirectSwipePersonView`, `MatrixStoryVideoModal`.
   - Crédits `+1` cauri/éval (max `30/j`), `+25` histoire validée (max `10/mois`), `+50` parrainage (max `5/mois`), règlement différé `24 h` pour le conteur (`0/1/2/3`, plafonds `150/vidéo`, `600/mois`) avec contrôles anti-triche (`< 7 j` poids `0.5`, détenteurs au vote ET à 24 h exclus, `5/10` identiques réversible, croisées `A <-> B`, invité -> parrain).

7. **Étape 7 — Statistiques privées du conteur (`Mes histoires`) & Classements temps réel TWR**
   - Service `server/gameLeaderboardsService.ts` et routes `/api/game/my-stories/:videoId/stats` + `/api/game/leaderboards`.
   - Panneau privé `src/components/game/StoryStatsPanel.tsx` intégré dans `src/components/mon-studio/MyVideosCarouselSection.tsx` : strictement limité à l'auteur (`403` sinon), masquage des moyennes/répartitions sous `10` évaluations, 4 tranches `0-25`/`26-50`/`51-75`/`76-100`, phrase neutre bienveillante, évolution jour par jour, cauris et plafonds restants.
   - Écran `src/components/LeaderboardsScreen.tsx` (`/classements`) avec `Attente du public`, `Séries` (+ `Plus fortes hausses`), et `Dénicheurs` en TWR chaîné journalier neutralisant les crédits externes (`+1000`, `+300`, `+1`, `+25`, `+50`, gains conteur), comptant les frais de `1 %` en perte et excluant `is_team = 1` (filtres `Depuis le début`, `30 jours`, `7 jours`).

8. **Étape 8 — Onboarding 8 cartes, documentation et recette finale**
   - Mise à jour de `src/constants/platformOnboardingContent.ts`, rédaction de `docs/onboarding-cartes.md`, `docs/DECISIONS-JEU-GBADOO.md` et du présent bilan.

---

## 2. Résultats des tests et vérifications

- `server/tests/step1-ledger.test.ts` : **3/3 réussis** (triggers `game_ledger`, dotation `1 000`, idempotence mensuelle `+300`, auth JWT `401`).
- `server/tests/step2-age-roles.test.ts` : **2/2 réussis** (blocage mineur `403`, déblocage `18+`, liquidation sans frais des rôles équipe/égérie).
- `server/tests/step3-pricing.test.ts` : **4/4 réussis** (gel avant lancement à `10`, `Q/P/V/D`, plancher `1`, clamp `±10 % / 24 h`, agrégation `> 30 j`, `getSerieStats`).
- `server/tests/step5-orders.test.ts` : **3/3 réussis** (achat + frais brûlés `1 %`, plafond `40 %`, délai `24 h` FIFO, exclusions HTTP).
- `server/tests/step6-evaluations.test.ts` : **3/3 réussis** (`80 %` visionnage, 4 curseurs, fenêtre `24 h`, règlement différé `0/1/2/3`, anti-triche `5/10` réversible, plafond `150/vidéo`).
- `server/tests/step7-stats-leaderboards.test.ts` : **3/3 réussis** (`403` non-auteur, masquage `< 10` évals, TWR neutralisant crédits externes et comptant `1 %` en perte, exclusion équipe).
- `npm run lint` (`tsc --noEmit`) : **succès** (`0` erreur TypeScript).
- `npx eslint firestore.rules` : **succès**.
- `npm run build` : **succès** (bundle production + PWA générés).

---

## 3. Audit `localStorage` et mots interdits

### Audit `localStorage`
- **Données du jeu (`soldes`, `ordres`, `cours`, `positions`, `visionnages`, `évaluations`)** : **0 occurrence** dans `localStorage`. Toutes les données legacy `yonywood_duo_watch_progress` et `yonywood_resonance_*` ont été supprimées côté client.
- **Clés `localStorage` conservées (non liées au jeu / préférences UI uniquement)** :
  - `gbadoo_platform_onboarding_v2_seen` (`PlatformOnboardingScreen.tsx`)
  - `yonywood_selected_series`, `yonywood_last_screen` (`App.tsx`)
  - `yonywood_blocked_videos`, `yonywood_four_faces_muted`, `yonywood_push_new_message`, `yonywood_message_preview` (`userPreferencesService.ts`)
  - `yonywood_custom_series` (`mockData.ts`), `yonywood_admin_*` (`adminBackOfficeData.ts`), `yonywood_orders_v1` / `yonywood_contributions_v1` (`transactionService.ts` — boutique legacy masquée sous `SHOW_FINANCIAL_SCREENS = false`).

### Audit mots interdits (`rendement`, `retour sur investissement`, `rétrocession`, `dividende`, `gain garanti`, `FCFA`, `€`)
- **Textes visibles du jeu (`Marché des histoires`, `Mon portefeuille`, `Classements`, `Statistiques conteur`, `Évaluations`, `Onboarding 8 cartes`)** : **0 mot interdit**, aucune mention de `FCFA` ni `€`. Mention permanente `« Jeu : cauris fictifs, aucune valeur réelle »` affichée sur le marché, le portefeuille et chaque ordre.
- **Occurrences restantes hors périmètre du jeu (laissées intactes)** :
  - Boutique/offres/publicité/vidéastes hors jeu : `AdminAdvertisingTab.tsx` (`€`), `RequestVideographerScreen.tsx` (`€`), `TransactionsScreen.tsx` / `OrdersAndContributionsModal.tsx` / `transactionService.ts` (`€`, sous `SHOW_FINANCIAL_SCREENS = false`), `mockData.ts` (`€`), `UniverseDimensionPage.tsx` (`€`, page legacy non reliée au jeu).
  - Citation écologique sans lien financier dans `src/data/matrixData.ts:1785` (`« Mesurer le rendement par le nombre d’arbres plantés et d’artisans fiers. »`).
  - Clé technique interne `dividendEarned` dans `src/types.ts` / `AdminDashboard.tsx` (l'interface d'administration affiche explicitement l'unité `cauris`).

---

## 4. Limites du bac à sable et opérations restantes avant mise en production

1. **Déploiement Firebase / `firestore.rules`** : `firebase-applet-config.json` est absent du bac à sable. Avant la mise en production, exécuter `deploy_firebase` une fois la configuration Firebase liée afin de pousser les règles de `firestore.rules` (qui verrouillent `share_purchases` côté client).
2. **Gestion de branches Git** : lors d'une réhydratation de l'environnement du bac à sable après l'Étape 5, le dossier `.git` n'était plus présent dans l'instantané du conteneur. Avant fusion ou mise en production, vérifier/synchroniser l'arbre de travail avec le dépôt Git cible.
3. **Configuration de production** : conserver les sauvegardes du fichier SQLite (`.data/gbadoo-game.db`) ou migrer l'adaptateur `server/gameDb.ts` vers Cloud SQL PostgreSQL si l'application doit tourner sur plusieurs instances en parallèle (voir `docs/DECISIONS-JEU-GBADOO.md`).

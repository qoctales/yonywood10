# Plan d'implémentation — Mécanique du jeu Gbadoo (`Marché des histoires`)

> Document de suivi mis à jour pour l'implémentation autonome de bout en bout d'après `public/assets/aistudio/gbadoo-mecanique-du-jeu-2_4e68fc02.md` et les décisions validées.  
> **Légende** : `vérifié` = lu directement dans le code ; `supposé` = non exécuté en production faute de projet Firebase lié dans ce bac à sable.

---

## Règles invariantes (cadre validé)
- Nom unique du marché dans l'interface : **`Marché des histoires`** (sans article, défini dans une constante unique `MARKET_NAME`).
- **Zéro argent réel** : aucun achat de cauris, aucun retrait, aucune devise (`FCFA`, `€`) ni aucun mot interdit (`rendement`, `retour sur investissement`, `rétrocession`, `dividende`, `gain garanti`) dans les textes liés au jeu.
- Mention permanente **`« Jeu : cauris fictifs, aucune valeur réelle »`** sur le marché, le portefeuille et chaque ordre.
- **Source de vérité serveur** : soldes, ordres, cours, positions, visionnages et évaluations stockés en base SQL serveur (`server/gameDb.ts`, registre `game_ledger` en ajout seul), jamais dans `localStorage`.
- **Toutes les constantes numériques** centralisées dans `src/config/gameConfig.ts`.

---

## Inventaire rapide & écarts (avant implémentation)

| Bloc | État initial (`vérifié` dans le code) | Écart vs cahier des charges | Statut |
|---|---|---|---|
| Connexion & âge | Google Auth (`AuthModal.tsx`, `authContext.tsx`), aucune date de naissance ni contrôle 18+ | Ajouter date de naissance à l'entrée du jeu, validation serveur 18+, blocage marché mineurs | À faire |
| 16 séries | `SERIES_REGISTRY` (8 Duos) + `FOCUS_DATA` (8 Focus) présents et complets | Ajouter `is_launched` (global + par série) et état de cours | Fait (catalogue) / À faire (marché) |
| Lecteur & visionnage | `DuoFeedScreen.tsx` (`MIN_EVAL_WATCH_SECONDS = 5`), `FocusScreen.tsx` sans évaluation | Exiger 80 % de lecture active (`!paused && !document.hidden`) côté serveur | Partiel |
| Évaluation | `ResonanceFaceToFaceCard.tsx` (1 curseur `pctA = 100 - val` + 3 anciens critères, défaut 50) | 4 curseurs obligatoires sans défaut (`Résonance`, `Impact`, `Authenticité`, `Originalité`), A puis B séparés sur Duos | À refaire |
| Simulation 10D & vocabulaire | `SubmitStoryScreen`, `PortfolioScreen`, `TransactionsScreen`, `coproductionService.ts` utilisent `FCFA`, `€` et `localStorage` | Purger mots/devises interdits du jeu, remplacer par `Marché des histoires` et `Mon portefeuille` serveur | À remplacer |
| Stockage serveur & `game_ledger` | Aucune base SQL dans `server.ts` ; `firebase-applet-config.json` absent (`vérifié`) | Socle `node:sqlite` + triggers append-only + vérification JWT Google X.509 | À faire |
| Cours, stats conteur, classements TWR | `getSeriesStats` mock statique dans `coproductionService.ts` ; aucun classement ni stats privées | Moteur horaire `Q/P/V/D`, agrégation > 30 j, `getSerieStats`, stats auteur ≥ 10 évals, classements temps réel TWR | À faire |

---

## Plan en 8 étapes ordonnées (cases cochées après vérification de chaque étape)

### Étape 1 — Configuration unique, `game_ledger` serveur, purge `FCFA`/mots interdits, dotation 1 000 & recharge 300/mois
- [x] **Objectif** : Mettre en place `src/config/gameConfig.ts`, la base serveur SQLite (`server/gameDb.ts`) avec registre `game_ledger` en ajout seul protégé par triggers SQL, l'authentification JWT Firebase (`server/firebaseJwt.ts`), les crédits `+1 000` (inscription) et `+300` (1er du mois idempotent), corriger la compilation (`src/services/firebase.ts`, `src/services/api.ts`) et purger les termes/devises interdits et données `localStorage` du jeu.
- **Livrable** : `gameConfig.ts`, `server/gameDb.ts`, `server/firebaseJwt.ts`, `server/gameService.ts`, routes `/api/game/me` + planificateur mensuel, `firestore.rules` durci (`share_purchases` non modifiable côté client), écrans legacy/10D nettoyés.
- **Vérification** : Tests automatisés (`UPDATE`/`DELETE` rejetés sur `game_ledger`, `+1 000` et idempotence `+300`), `npm run lint`, `npm run build`, `npx eslint firestore.rules`, `grep` mots interdits.

### Étape 2 — Date de naissance, restriction 18+ côté serveur et message court mineurs
- [x] **Objectif** : Demander la date de naissance à la première entrée dans une fonctionnalité de jeu (`Marché des histoires`, `Mon portefeuille`) sans bloquer l'inscription/visionnage/évaluation, stocker la date de façon privée côté serveur et interdire tout accès marché aux comptes mineurs (`< 18 ans`).
- **Livrable** : Endpoint `POST /api/game/birth-date`, champ privé `birth_date` & `is_adult`, service client `src/services/gameApi.ts`, composant `AgeGatePrompt.tsx`, drapeau `is_team` & vérification des rôles `seriesRoles`.
- **Vérification** : Tests automatisés compte < 18 ans (`403` sur marché/ordres + affichage message court) et compte ≥ 18 ans (déblocage).

### Étape 3 — Moteur de cours des 16 séries, cron horaire, historique & agrégation > 30 j, `is_launched`, `getSerieStats`
- [x] **Objectif** : Implémenter le calcul exact `Q`, `P`, `V`, `D` (14 jours), `Cours = max(1, V × (1 + D))` borné à `±10 % / 24 h`, l'interrupteur manuel `is_launched` (cours figé à `10` avant lancement), le cron horaire, l'agrégation en résumé journalier au-delà de 30 jours et la fonction unique `getSerieStats(serieId)`.
- **Livrable** : Moteur de cotation dans `server/gamePricing.ts`, endpoints `GET /api/game/series`, `GET /api/game/series/:id`, `POST /api/game/admin/launch`.
- **Vérification** : Tests unitaires sur `Q`, `P`, `V`, `D`, plancher à `1`, clamp `±10 % / 24 h`, cours figé à `10` quand `is_launched = false`, rollup > 30 jours, `getSerieStats`.

### Étape 4 — Page `Marché des histoires` (lecture seule) + 5e onglet navigation + illustration carte 7
- [x] **Objectif** : Construire l'écran `Marché des histoires` au format plein écran du jeu (cartes verticales 9:16 swipe, recto/verso retournable au tap, filtres Tous/Duos/Focus, état `Avant-première` + rang d'attente avant lancement), ajouter le 5e onglet dans `BottomMenu.tsx` et régénérer l'illustration de la carte 7 sans pièces/argent réel.
- **Livrable** : `src/components/MarketScreen.tsx`, 5e onglet dans `BottomMenu.tsx`, route `/marche-des-histoires` dans `App.tsx`, nouvelle image cauris pour la carte 7.
- **Vérification** : Compilation, lint, contrôle absence d'accès mineur et présence de la mention `« Jeu : cauris fictifs, aucune valeur réelle »`.

### Étape 5 — Achat/vente serveur, exclusions égéries/équipe, `Mon portefeuille` et remplacement 10D
- [x] **Objectif** : Activer les ordres d'achat et de vente atomiques côté serveur (parts entières ≥ 1, frais brûlés `1 %`, blocage revente `24 h` par lot, plafond `40 %` pré-ordre hors frais, refus/liquidation sans frais en cas d'attribution de rôle égérie/équipe), construire `Mon portefeuille` et remplacer les anciens boutons 10D FCFA dans `SubmitStoryScreen.tsx` / `CoproductionsSection.tsx`.
- **Livrable** : `POST /api/game/orders`, module Acheter/Vendre et bouton `« Défendre cette série »` dans `MarketScreen.tsx`, `src/components/MyPortfolioView.tsx` intégré à l'espace personnel.
- **Vérification** : Tests serveur (solde insuffisant, vente < 24 h bloquée, plafond 40 %, blocage achat si hausse > 40 % sans vente forcée, blocage égérie/équipe).

### Étape 6 — Évaluation à 4 curseurs obligatoires, 80 % visionnage, gains `+1/+25/+50`, gain conteur `0–3` & anti-triche
- [x] **Objectif** : Unifier l'évaluation à 4 curseurs (`Résonance`, `Impact`, `Authenticité`, `Originalité`) sans défaut (A puis B séparés pour Duocumentaires ; lecture seule publique pour `ResonanceFaceToFaceCard` sans `100 - val`), imposer `80 %` de visionnage actif, créditer `+1` (max 30/j), `+25` (histoire validée max 10/mois), `+50` (parrainage max 5/mois) et le gain conteur après 24 h (`0/1/2/3`, plafonds `150/vidéo` & `600/mois`) avec anti-triche (`< 7 j` poids `0.5`, détenteurs exclus de `Q`, `5/10` identiques, croisées `A <-> B`, invité -> parrain).
- **Livrable** : Endpoints `/api/game/watch`, `/api/game/evaluations`, `/api/game/stories/validated`, `/api/game/referrals` + règlement 24 h ; composants `FourCriteriaEvalPanel.tsx`, `ResonanceFaceToFaceCard.tsx` refactorisé, intégrations `DuoFeedScreen`, `FocusScreen`, `SagasScreen`, `ProfileSettingsScreen`.
- **Vérification** : Tests anti-triche, 80 % visionnage, blocage sans 4 curseurs, fenêtre 24 h, capture/re-contrôle détenteur, `5/10` identiques réversible.

### Étape 7 — Statistiques privées du conteur (`Mes histoires`) & Classements temps réel (`Dénicheurs` TWR)
- [x] **Objectif** : Déployer le panneau privé de statistiques d'histoire (strictement réservé à l'auteur, 4 moyennes masquées sous 10 évaluations, histogrammes par 4 tranches, phrase neutre bienveillante, évolution jour/jour, cauris et plafonds restants) et les classements permanents (`Attente du public`, `Séries` + plus fortes hausses, `Dénicheurs` en TWR avec filtres `7 jours` / `30 jours` / `Depuis le début`).
- **Livrable** : `GET /api/game/my-stories/:videoId/stats`, `GET /api/game/leaderboards`, moteur de snapshots quotidiens TWR, `StoryStatsPanel.tsx`, `LeaderboardsScreen.tsx`.
- **Vérification** : Tests TWR (neutralisation `+1 000`/`+300`/`+50`/`+25`/`+1`, frais `1 %` comptés en perte), masquage < 10 évals, `403` si non-auteur.

### Étape 8 — Onboarding 8 cartes, `docs/onboarding-cartes.md`, `docs/BILAN-JEU-GBADOO.md` & recette finale
- [x] **Objectif** : Mettre à jour les textes des 8 cartes d'onboarding (dont carte 7 `Marché des histoires`), rédiger `docs/onboarding-cartes.md` et `docs/BILAN-JEU-GBADOO.md`, purger les ultimes restes `localStorage` du jeu et exécuter la suite complète de tests et vérifications.
- **Livrable** : `docs/onboarding-cartes.md`, `src/constants/platformOnboardingContent.ts`, `docs/BILAN-JEU-GBADOO.md`.
- **Vérification** : `node --test`, `npm run lint`, `npx eslint firestore.rules`, `npm run build`, smoke test HTTP serveur.

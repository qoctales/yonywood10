# Décisions autonomes — Jeu fictif Gbadoo (`Marché des histoires`)

Ce journal recense chaque décision d'architecture, de sécurité, de calcul ou d'ergonomie prise de façon autonome lorsque le cahier des charges (`public/assets/aistudio/gbadoo-mecanique-du-jeu-2_4e68fc02.md`) laissait un point ouvert.

---

## 1. Stockage serveur : `node:sqlite` natif derrière Express + vérification JWT Firebase par certificats X.509 Google
- **Décision** : Utiliser le module natif de Node 22 (`node:sqlite`, `DatabaseSync`) persisté dans `.data/gbadoo-game.db` côté serveur (`server/gameDb.ts`), et vérifier les jetons `Authorization: Bearer <idToken>` directement via `crypto.verify` et les clés publiques officielles Google (`https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com`) sans utiliser le SDK `firebase-admin` pour Firestore ni provisionner Cloud SQL.
- **Raison** :
  1. Le projet tourne déjà sur Node `v22.23.5` avec `server.ts` (Express) — `node:sqlite` n'ajoute aucune dépendance npm et garantit de vraies transactions ACID (`BEGIN IMMEDIATE`) et des triggers SQL `BEFORE UPDATE` / `BEFORE DELETE` (`RAISE(ABORT, ...)`) rendant `game_ledger` strictement en ajout seul.
  2. Le provisionnement Firebase / Cloud SQL interactif exige une confirmation UI utilisateur bloquante (impossible pendant une exécution autonome) et les appels `firebase-admin` Firestore exigent des rôles IAM absents du palier gratuit sans facturation. La vérification JWT X.509 publique ne requiert aucun rôle IAM.
- **Comment la changer** :
  - Extraire l'interface de persistance de `server/gameDb.ts` vers `pg` (`DATABASE_URL`) après provisionnement Cloud SQL (`cloudsql-setup`) pour un déploiement multi-instances (Cloud Run). Aucun contrat d'API `/api/game/*` n'a besoin de changer.

## 2. Chargement résilient de Firebase côté client (`src/services/firebase.ts`)
- **Décision** : Charger `firebase-applet-config.json` via `import.meta.glob('/firebase-applet-config.json', { eager: true })` avec repli sur `import.meta.env.VITE_FIREBASE_*` et une configuration d'initialisation neutre uniquement si aucun des deux n'est présent au build.
- **Raison** : Dans le snapshot initial, `firebase-applet-config.json` (ignoré par `.gitignore`) était absent, faisant échouer `tsc --noEmit` (`TS2307`). Ce mécanisme permet à l'application de compiler et de basculer automatiquement dès que le fichier est restauré via l'assistant Firebase, sans écrire de secrets en dur.
- **Comment la changer** : Relancer l'étape UI Firebase pour régénérer `/firebase-applet-config.json` ou renseigner les variables `VITE_FIREBASE_*` dans l'environnement.

## 3. Nom du marché dans une constante unique & 5e onglet de navigation
- **Décision** : Définir `MARKET_NAME = 'Marché des histoires'` (sans article devant) dans `src/config/gameConfig.ts` et l'utiliser partout dans l'interface, les routes (`/marche-des-histoires`) et le **5e onglet** de `src/components/BottomMenu.tsx`.
- **Raison** : `SHOW_PORTRAIT_IN_BAR` étant `false`, la barre inférieure ne comptait que 4 onglets (`Studio`, `Duocumentaires`, `Focus`, `Sagas`) ; ajouter `Marché des histoires` en 5e position respecte la limite ergonomique de 5 onglets sans masquer l'existant.
- **Comment la changer** : Modifier `MARKET_NAME` dans `src/config/gameConfig.ts` ou réorganiser l'ordre dans `src/components/BottomMenu.tsx`.

## 4. Collecte de la date de naissance à la première entrée dans le jeu (18+)
- **Décision** : Ne pas ajouter de modale bloquante à l'inscription ou à l'ouverture de l'application ; demander la date de naissance (`AgeGatePrompt`) uniquement la première fois qu'un utilisateur ouvre `Marché des histoires`, `Mon portefeuille` ou une action de positionnement. La vérification de majorité (`>= 18 ans` révolus) et le stockage privé de `birth_date` se font côté serveur (`POST /api/game/birth-date`), et aucune donnée personnelle de naissance n'est exposée publiquement.
- **Raison** : Les mineurs doivent pouvoir regarder, évaluer et raconter des histoires sans friction, tout en étant strictement exclus des écrans et routes du marché.
- **Comment la changer** : Modifier `AgeGatePrompt.tsx` ou déplacer son appel si une collecte à l'inscription devait devenir souhaitée plus tard.

## 5. Formule de pression d'achat (`D`), horloge métier et amortissement 14 jours
- **Décision** :
  - Calculer la pression d'achat `D` sur les ordres des `14` derniers jours avec décroissance linéaire temporelle `w(ageDays) = max(0, 1 - ageDays / 14)` sur le flux net en cauris (`achats - ventes`), normalisé par `max(MARKET_PRESSURE_SCALE_CAURIS, totalCaurisPlacedOnAllSeries)` où `MARKET_PRESSURE_SCALE_CAURIS = 2000`, puis borné à `[-0.20, +0.20]`.
  - Utiliser le fuseau `Africa/Porto-Novo` (`UTC+1`, heure du Bénin) pour le passage au 1er du mois (recharge `+300`), la limite de `30` évaluations récompensées/jour et les plafonds mensuels.
  - Agréger en résumé journalier (`series_price_daily`) tout point de `series_price_history` de plus de `30` jours.
- **Raison** : Une normalisation plancher à `2 000` cauris évite qu'un tout premier ordre au lancement ne sature immédiatement `D` à `+20 %` tout en restant sensible dès quelques joueurs actifs.
- **Comment la changer** : Ajuster `MARKET_PRESSURE_WINDOW_DAYS`, `MARKET_PRESSURE_SCALE_CAURIS`, `MARKET_PRESSURE_MAX` et `GAME_TIMEZONE` dans `src/config/gameConfig.ts`.

## 6. Arrondi des frais fictifs de 1 % et calcul TWR des Dénicheurs
- **Décision** :
  - Frais de `1 %` arrondis au cauri le plus proche avec minimum `1` cauri (`Math.max(1, Math.round(grossCauris * ORDER_FEE_RATE))`), brûlés du jeu dans `game_ledger` (`event_type = 'ORDER_FEE_BURN'`).
  - Classement **Dénicheurs** en rendement pondéré dans le temps (TWR) chaîné par journée : `r_t = (valeur_soir - credits_externes_jour) / valeur_veille - 1`, en comptant les frais de `1 %` comme une baisse de portefeuille et en démarrant la série TWR du joueur au premier jour où il détient au moins 1 part. En intra-jour temps réel, la journée en cours utilise le portefeuille live (`cauris + valeur des parts au cours actuel`).
- **Raison** : Les cauris étant manipulés en entiers propres côté affichage/ordres (tout en supportant des cours décimaux à 2 décimales pour les séries), un minimum de `1` cauri garantit que tout ordre paie bien un frais de friction anti-aller-retour.
- **Comment la changer** : Modifier `ORDER_FEE_RATE` ou `MIN_ORDER_FEE_CAURIS` dans `src/config/gameConfig.ts`.

## 7. Document `textes-duos-focus-portraits.md` absent
- **Décision** : Conserver les synopsis, descriptions et questions existants de `src/data/seriesRegistry.ts`, `src/data/focusData.ts` et `src/data/mockData.ts`.
- **Raison** : Le fichier `textes-duos-focus-portraits.md` n'a pas été joint ni trouvé dans `/public/assets/aistudio/`.
- **Comment la changer** : Mettre à jour `seriesRegistry.ts` / `focusData.ts` lorsque le fichier éditorial sera fourni.

## 8. Sécurisation `firestore.rules` sur l'ancien flux `share_purchases`
- **Décision** : Désactiver les écritures client (`allow create, update, delete: if false;`) sur `share_purchases` dans `firestore.rules` (en laissant la lecture propriétaire/admin pour préserver l'historique éventuel sans rien supprimer) dès que l'API serveur `/api/game/orders` remplace le flux `10D`.
- **Raison** : Empêcher toute création ou falsification de parts côté client Firestore tout en ne supprimant aucune donnée existante. Note : le déploiement vers Firebase nécessite le fichier `firebase-applet-config.json` (non présent dans ce bac à sable) et sera signalé dans `docs/BILAN-JEU-GBADOO.md`.
- **Comment la changer** : Rétablir ou adapter les règles dans `firestore.rules` puis exécuter `deploy_firebase`.

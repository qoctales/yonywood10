# Gbadoo — Spécification de Sécurité Firestore (Phases 0, Étape 3 & Étape 4)

## 1. Invariants de Données & Isolation PII

1. **Isolation stricte des données personnelles (PII)** : `/users/{userId}` contient l'e-mail et le téléphone ; lecture (`get`) réservée exclusivement au propriétaire (`request.auth.uid == userId`) ou à l'administrateur vérifié (`isAdmin()`). Les cartes publiques sans PII sont isolées dans `/public_profiles/{userId}`.
2. **Prévention de l'auto-élévation de privilèges** : Un utilisateur ne peut jamais s'attribuer `role: 'ADMIN'` lors de l'inscription ni modifier son champ `role` lors d'une mise à jour. Seul l'administrateur vérifié peut gérer `/admins/{userId}` ou promouvoir un rôle.
3. **Intégrité d'auteur et de workflow éditorial (`submitted_videos`, `cooptations`, `reports`)** : Toute vidéo ou cooptation impose l'auteur (`userId` / `referentId == request.auth.uid`) et des horodatages serveur (`request.time`). Seul `isAdmin()` peut valider ou rejeter une cooptation ou résoudre un signalement.
4. **Requêtes sécurisées sans délégation client** : Aucune règle `allow list: if isSignedIn();` ni `allow read: if true;`. Chaque `allow list` évalue `resource.data` sans appel `get()`/`exists()` afin d'éviter toute explosion de coûts O(n).
5. **Master Gate & Atomicité des échanges (`exchange_invitations` / `message_threads` / `messages`)** : Les salons privés utilisent deux champs scalaires (`participantAId`, `participantBId`) jamais modifiables après création ; l'acceptation d'une invitation garantit l'existence atomique du fil (`existsAfter`), et chaque message vérifie la participation au fil parent via `get()`.
6. **Bornage volumétrique systématique** : Toutes les chaînes, scores numériques et listes (dont `credits.*`, `selectedSeriesFilter`, `blockedVideoIds` et `statusHistory`) sont bornés en taille et validés par type/regex pour empêcher les attaques par épuisement de stockage.
7. **Souveraineté des transactions, lignée et préférences (`marketplace_orders`, `project_contributions`, `lineage_invitations`, `user_preferences`)** : Les commandes, contributions et préférences sont strictement cloisonnées à leur détenteur (`buyerId`, `contributorId`, `userId` == `request.auth.uid`), les invitations de lignée empêchent l'auto-invitation et verrouillent les états terminaux (`ACCEPTED`/`DECLINED`), et l'administration (`backoffice_applications`, `admin_datasets`, `admin_audit_logs`) reste exclusivement réservée à `isAdmin()` / `isBootstrapAdmin()` avec journal d'audit immuable (append-only).

## 2. Les 12 Charges Offensives (« Dirty Dozen ») + Étape 4

1. **Shadow Update (`users`)** : Ajout d'un champ fantôme `isVerified: true` ou `creditsBalance: 9999` lors de la mise à jour du profil → `PERMISSION_DENIED`.
2. **Privilege Escalation (`users` create)** : Création d'un document `/users/{uid}` avec `role: 'ADMIN'` par un utilisateur standard → `PERMISSION_DENIED`.
3. **Role Tampering (`users` update)** : Modification du champ `role` vers `'ADMIN'` sur son propre profil → `PERMISSION_DENIED`.
4. **Email Spoofing (`isAdmin`)** : Authentification avec l'e-mail admin mais `email_verified: false` → `PERMISSION_DENIED`.
5. **PII Leak (`users` get cross-user)** : Lecture du profil `/users/{otherUid}` contenant e-mail/téléphone par un tiers authentifié → `PERMISSION_DENIED`.
6. **Unfiltered Scraping (`submitted_videos` list)** : Requête `collection('submitted_videos')` sans clause `where('status', '==', 'APPROVED')` ni `where('userId', '==', uid)` → `PERMISSION_DENIED`.
7. **Self-Interaction Hijack (`exchange_invitations` / `lineage_invitations` create)** : Envoi d'une invitation avec `senderId == recipientId` / `fromUserId == toUserId` ou `status: 'ACCEPTED'` dès la création → `PERMISSION_DENIED`.
8. **Cross-Thread Injection (`message_threads/*/messages` create)** : Envoi d'un message dans un fil dont l'utilisateur n'est ni `participantAId` ni `participantBId` → `PERMISSION_DENIED`.
9. **Terminal Lock Bypass (`submitted_videos` / `cooptations` / `marketplace_orders` update)** : Modification d'un document déjà `REJECTED`, `VALIDEE`/`REFUSEE` ou `TERMINEE` par un non-admin → `PERMISSION_DENIED`.
10. **ID Poisoning (`submitted_videos` / `message_threads` / `marketplace_orders` create)** : Identifiant de document `../../../hack` ou chaîne de 1500 caractères → `PERMISSION_DENIED` (`isValidId`).
11. **Timestamp Forgery (`submitted_videos` / `reports` / `story_evaluations` / `admin_audit_logs`)** : Envoi d'une date client antidatée au lieu de `serverTimestamp()` (`request.time`) → `PERMISSION_DENIED`.
12. **Unauthenticated Report Spam & Audit Tampering (`reports` create / `admin_audit_logs` update-delete)** : Création anonyme/usurpée de signalement ou tentative de modification/suppression d'une entrée du journal d'audit → `PERMISSION_DENIED`.

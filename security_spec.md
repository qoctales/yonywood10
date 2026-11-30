# Gbadoo — Spécification de Sécurité Firestore (Phase 0)

## 1. Invariants de Données & Isolation PII

1. **Isolation stricte des données personnelles (PII)** : `/users/{userId}` contient l'e-mail et le téléphone ; lecture (`get`) réservée exclusivement au propriétaire (`request.auth.uid == userId`) ou à l'administrateur vérifié (`isAdmin()`). Les cartes publiques sans PII sont isolées dans `/public_profiles/{userId}`.
2. **Prévention de l'auto-élévation de privilèges** : Un utilisateur ne peut jamais s'attribuer `role: 'ADMIN'` lors de l'inscription ni modifier son champ `role` lors d'une mise à jour. Seul l'administrateur vérifié peut gérer `/admins/{userId}` ou promouvoir un rôle.
3. **Intégrité d'auteur et de workflow éditorial (`submitted_videos`)** : Toute vidéo soumise impose `userId == request.auth.uid`, `status == 'PENDING'` à la création, et des horodatages serveur (`request.time`). Seul `isAdmin()` peut approuver (`APPROVED`) ou rejeter (`REJECTED`). Une vidéo `REJECTED` est verrouillée pour le créateur.
4. **Requêtes sécurisées sans délégation client** : Aucune règle `allow list: if isSignedIn();` ni `allow read: if true;`. Chaque `allow list` évalue `resource.data` sans appel `get()`/`exists()` afin d'éviter toute explosion de coûts O(n).
5. **Bornage volumétrique systématique** : Toutes les chaînes et listes (dont `credits.*` et `selectedSeriesFilter`) sont bornées en taille et validées par type/regex pour empêcher les attaques par épuisement de stockage.

## 2. Les 12 Charges Offensives (« Dirty Dozen »)

1. **Shadow Update (`users`)** : Ajout d'un champ fantôme `isVerified: true` ou `creditsBalance: 9999` lors de la mise à jour du profil → `PERMISSION_DENIED` (`affectedKeys().hasOnly(...)` + `keys().hasOnly(...)`).
2. **Privilege Escalation (`users` create)** : Création d'un document `/users/{uid}` avec `role: 'ADMIN'` par un utilisateur standard → `PERMISSION_DENIED`.
3. **Role Tampering (`users` update)** : Modification du champ `role` vers `'ADMIN'` sur son propre profil → `PERMISSION_DENIED`.
4. **Email Spoofing (`isAdmin`)** : Authentification avec l'e-mail admin mais `email_verified: false` → `PERMISSION_DENIED`.
5. **PII Leak (`users` get cross-user)** : Lecture du profil `/users/{otherUid}` contenant e-mail/téléphone par un tiers authentifié → `PERMISSION_DENIED`.
6. **Unfiltered Scraping (`submitted_videos` list)** : Requête `collection('submitted_videos')` sans clause `where('status', '==', 'APPROVED')` ni `where('userId', '==', uid)` → `PERMISSION_DENIED`.
7. **Self-Approval (`submitted_videos` create)** : Soumission directe d'une vidéo avec `status: 'APPROVED'` → `PERMISSION_DENIED`.
8. **Creator Status Override (`submitted_videos` update)** : Le créateur tente de passer `status` de `'PENDING'` à `'APPROVED'` → `PERMISSION_DENIED`.
9. **Terminal Lock Bypass (`submitted_videos` update)** : Le créateur tente de modifier une vidéo déjà `'REJECTED'` → `PERMISSION_DENIED`.
10. **ID Poisoning (`submitted_videos` create)** : Identifiant de document `../../../hack` ou chaîne de 1500 caractères → `PERMISSION_DENIED` (`isValidId`).
11. **Timestamp Forgery (`submitted_videos` / `reports`)** : Envoi d'une date client antidatée au lieu de `serverTimestamp()` (`request.time`) → `PERMISSION_DENIED`.
12. **Unauthenticated Report Spam (`reports` create)** : Création anonyme ou usurpation de `reportedByUid` vers un autre UID → `PERMISSION_DENIED`.

# Gbadoo : mécanique du jeu fictif (version 1)

Document de cadrage, **décisions validées**, avant rédaction du prompt pour AI Studio. Tous les chiffres sont des valeurs de départ « à régler » : ils iront dans un seul fichier de configuration.

---

## 1. Principe

Un marché boursier **fictif** où l'on mise sur les séries qui, selon soi, auront le plus de résonance, d'impact, d'authenticité et d'originalité. Le cours d'une série bouge avec les évaluations du public et le nombre de personnes qui racontent une histoire.

**À quoi il sert**
- Attirer du monde avant même l'arrivée des histoires.
- Mesurer **ce que le public attend** : les séries sur lesquelles on se positionne en premier.
- Faire évaluer les histoires et faire raconter.
- Initier, sans risque, au fonctionnement d'un marché et à la gestion d'un budget.

**Ce que ce n'est pas.** Aucun argent réel n'entre dans le jeu, et aucun texte de l'application n'en parle : pas de devise (ni FCFA, ni €), pas de gain, pas de lot, pas de retrait. Les cauris n'ont aucune valeur, ne sont pas transférables entre joueurs et ne s'achètent pas. Les revenus du projet viennent d'ailleurs (sponsors, publicité), hors du jeu.

**Vocabulaire.** La monnaie du jeu s'appelle le **cauri** (pluriel : cauris). Autres mots : parts, cours, marché, portefeuille, cote, dénicheur. Mots interdits dans l'application : rendement, retour sur investissement, rétrocession, dividende, gain garanti.

---

## 2. Ce qui se négocie

| Famille | Évaluée | Cotée sur le marché |
|---|---|---|
| Duocumentaires (8 séries) | oui | **oui** |
| Focus (8 séries) | oui | **oui** |
| Sagas (entreprises) | oui | non |
| Portrait | oui | non, jamais sur des personnes |

- **16 séries cotées** au lancement : les 8 duos et les 8 Focus. On mise sur une série (Dixeat, Bambous ‹ › Irokos…), jamais sur une personne ni sur une vidéo.
- **Sagas non cotées.** Elles servent à financer le projet : une entreprise partenaire pourrait être tentée d'influencer le cours. Elles gardent la mention « Partenaire ».
- **Portrait : évalué, pas coté.** Plus tard, on pourra coter des ensembles (par exemple « Portraits de la diaspora »).

---

## 3. Évaluer une vidéo

Ouvert à tout moment, à tout utilisateur connecté, y compris les nouveaux arrivants.

**Quatre curseurs, de 0 à 100, tous obligatoires.** C'est la seule façon d'évaluer une vidéo : il n'y a pas de note rapide. Les curseurs démarrent sans valeur et le bouton « Valider » ne s'active que quand les quatre ont été placés. Chaque critère s'affiche avec sa phrase d'explication :
- **Résonance** : je me reconnais dans cette histoire, ou je suis d'accord avec elle.
- **Impact** : cette histoire m'a fait réfléchir, ou agir, même si je ne suis pas d'accord.
- **Authenticité** : cette histoire m'a semblé vraie.
- **Originalité** : je n'avais jamais entendu une histoire comme celle-là.

La résonance et l'impact sont **indépendants** : une histoire peut avoir un fort impact sans que l'on soit d'accord avec elle.

**Règles**
- Une évaluation par personne et par vidéo, modifiable pendant 24 h (une modification ne rapporte pas de nouveaux cauris).
- Il faut avoir regardé au moins 80 % de la vidéo.
- Aucune évaluation de sa propre vidéo.
- Un compte de moins de 7 jours compte pour moitié.
- Une personne qui détient des parts d'une série peut l'évaluer, mais sa note **ne compte pas** dans le cours de cette série.
- L'auteur voit des statistiques agrégées (voir §8), jamais une note individuelle ni l'identité d'un évaluateur.

---

## 4. Le cours d'une part

**Cours de départ : 10 cauris.**

**Valeur de la série (V)**, recalculée toutes les heures :
- **Q** (qualité) : moyenne des quatre critères de toutes les vidéos de la série, lissée pour qu'elle ne saute pas avec trois votes : `Q = (somme des notes pondérées + 20 × 50) / (nombre d'évaluations pondérées + 20) / 100`.
- **P** (participation) : `P = min(1, nombre de personnes différentes qui ont raconté / 50)`.
- `V = cours de départ × (1 + (Q − 0,5) + 0,5 × P)`, soit entre 0,5 et 2 fois le cours de départ.

**Pression d'achat (D).** Les achats et ventes comptent, mais peu : un bonus ou malus de **±20 % au maximum**, calculé sur les achats nets des 14 derniers jours rapportés à la taille du marché, qui s'estompe avec le temps.

**Cours = V × (1 + D)**, avec un plancher de 1 cauri et une variation maximale de ±10 % par jour.

**Avant le lancement**, le cours est figé à 10 : aucune histoire n'existe encore.

**Défendre une série.** Les joueurs qui ont des parts ont intérêt à faire raconter des histoires : la participation pèse 40 % de la valeur. Chaque série a un lien d'invitation « Raconter dans cette série ».

---

## 5. Acheter et vendre

- **Marché permanent**, y compris avant le lancement (au cours de 10). On peut donc se positionner dès la présentation des séries, et changer d'avis.
- **La plateforme est la contrepartie** : on peut toujours acheter ou vendre au cours affiché, sans attendre un autre joueur.
- Parts entières, minimum 1.
- Frais fictifs de 1 % par ordre, en cauris (ils retirent des cauris du jeu).
- Une part achetée ne peut pas être revendue avant 24 h.
- Maximum 40 % de la valeur du portefeuille sur une seule série.
- Ni vente à découvert, ni emprunt, ni levier.
- Les égéries et l'équipe ne détiennent pas de parts de leur propre série.

---

## 6. Les cauris

| Événement | Cauris |
|---|---|
| Inscription | 1 000 |
| Recharge mensuelle (le 1er, tous les comptes) | + 300 |
| Évaluer une vidéo | + 1 par vidéo, maximum **30 par jour** (on peut évaluer autant que l'on veut) |
| Publier une histoire validée | + 25 (plafond proposé : 10 histoires récompensées par mois) |
| Recevoir une évaluation (le conteur) | + 0 à 3 selon la note de l'évaluation, avec plafonds (voir ci-dessous) |
| Inviter quelqu'un qui publie une histoire validée | + 50, pour **5 personnes au maximum par mois** |

- **Histoire validée** : acceptée par la modération et, si d'autres personnes sont créditées, avec leur accord.
- Ceux qui racontent gagnent des cauris en plus de la mise en lumière de leur histoire, et peuvent s'en servir pour se positionner sur le marché comme tous les autres.

**Gain du conteur à chaque évaluation reçue.** Plus une histoire est bien évaluée, plus elle rapporte à son auteur. La note d'une évaluation est la moyenne de ses quatre curseurs :
- moins de 50 : 0 cauri (jamais de perte de cauris) ;
- de 50 à 69 : 1 cauri ;
- de 70 à 84 : 2 cauris ;
- 85 et plus : 3 cauris.

**Plafonds** (à régler) : 150 cauris par vidéo et 600 cauris par mois pour un même conteur. Au-delà, l'histoire continue d'être évaluée mais ne rapporte plus.

**Conditions** : l'évaluation doit être définitive (après les 24 h de modification), venir d'un compte de plus de 7 jours, et ne pas être une évaluation croisée (A évalue B et B évalue A) ni venir d'une personne invitée par l'auteur.
- Les bonus récompensent d'abord les histoires : on doit gagner plus en regardant et en racontant qu'en spéculant.

---

## 7. Classements (en temps réel, en permanence)

Pas de bilan de manche : les classements se mettent à jour en continu et ne se remettent jamais à zéro.

- **Attente du public (séries)** : avant le lancement, les séries sont classées par cauris placés. C'est le signal le plus utile pour savoir ce que le public attend.
- **Séries** : après le lancement, classement par cours, avec « les plus fortes hausses ».
- **Dénicheurs (joueurs)** : classement par progression en % de la valeur du portefeuille (cauris plus parts), **hors recharges et bonus**. Un seul classement permanent, avec des filtres d'affichage « 7 jours » et « 30 jours » (de simples vues) pour que les nouveaux arrivants puissent y figurer.
- **Badges** : pas en version 1, à venir dans un second temps.

---

## 8. Statistiques de mes histoires (panneau du conteur)

Pour chaque vidéo partagée, dans l'espace personnel, **visible uniquement par son auteur** :
- le nombre de vues et le nombre de personnes qui l'ont évaluée ;
- les **quatre moyennes** (résonance, impact, authenticité, originalité), affichées à partir de 10 évaluations ;
- la **répartition** des notes pour chaque critère (par exemple 0-25, 26-50, 51-75, 76-100) ;
- une **lecture en une phrase**, générée à partir des moyennes, sur un ton neutre et bienveillant : « Très authentique (82), jugée peu originale (41) », « Fort impact (78), résonance plus partagée (52) » ;
- l'évolution jour par jour ;
- les cauris gagnés grâce à cette vidéo, et le plafond restant.

**Jamais** : une note individuelle, l'identité d'un évaluateur, ni un classement par rapport aux autres conteurs.

---

## 9. Calendrier de lancement

1. **Présentation et positionnement.** Les séries sont présentées, par l'équipe et par des égéries, pour donner envie de choisir. Chacun peut déjà se positionner sur les séries de son choix (cours figé à 10, revente possible après 24 h). Le classement d'attente est visible en direct.
2. **Lancement.** Les histoires arrivent, les évaluations commencent, le cours se met à bouger.
3. **Ensuite.** Recharge de 300 cauris chaque mois, classements permanents.

---

## 10. Écrans

- **Marché** : les 16 séries, avec cours, variation sur 24 h / 7 j / 30 j, nombre de conteurs, note moyenne. Filtres Duos / Focus.
- **Fiche série** : vidéo de présentation par l'égérie, courbe du cours, quatre notes moyennes, dernières histoires, boutons Acheter et Vendre (avec total, frais et la mention « Jeu : cauris fictifs, aucune valeur réelle »), bouton « Défendre cette série ».
- **Mon portefeuille** (espace personnel) : solde, valeur totale, courbe, une ligne par série (parts, prix moyen d'achat, cours, variation en cauris et en %), historique des ordres, date de la prochaine recharge, rang. Il remplace la simulation d'achat du prompt 10D (qui parlait de FCFA et stockait dans `localStorage`).
- **Évaluer** : à la fin de la vidéo, dans le lecteur, avec les quatre curseurs obligatoires et le compteur de cauris gagnés aujourd'hui (sur 30).
- **Mes histoires** (espace personnel) : le panneau de statistiques du §8 et les cauris gagnés grâce aux évaluations reçues.
- **Classements** : attente du public, séries, dénicheurs.

---

## 11. Garde-fous

- **Triche** : un compte par personne, comptes neufs à poids réduit, visionnage minimum avant d'évaluer, évaluations plafonnées en cauris, plafonds de variation du cours, évaluations croisées et évaluations répétées à l'identique (mêmes quatre notes sur de nombreuses vidéos) sans effet sur les cauris du conteur.
- **Éthique** : jamais de cote sur une personne ; l'auteur ne voit que des statistiques agrégées (à partir de 10 évaluations), formulées avec bienveillance, sans classement par rapport aux autres conteurs.
- **Mention permanente** « Jeu : cauris fictifs » sur le marché, le portefeuille et chaque ordre.
- **Âge** : marché réservé aux **18 ans et plus**. L'inscription demande une date de naissance ; un compte mineur peut évaluer et raconter, mais ne voit pas le marché.
- **Juridique** : faire relire les conditions d'utilisation du jeu par un juriste avant la publication, et vérifier les règles des boutiques d'applications sur les jeux à mécanique boursière.

---

## 12. Technique (pour l'agent)

- Les **soldes, ordres et cours sont côté serveur**, jamais dans `localStorage`.
- Un **registre en ajout seul** (`game_ledger`) : chaque mouvement de cauris est une ligne jamais modifiée, et les soldes se recalculent depuis ce registre.
- Tables : comptes de jeu, évaluations, ordres, positions (dérivées), historique des cours.
- Une fonction unique pour les statistiques d'une série (`getSerieStats`, déjà prévue au prompt 10D).
- Tous les chiffres de ce document dans **un seul fichier de configuration**.

---

## 13. Décisions validées

1. Sagas non cotées.
2. Aucun argent réel : pas d'achat de cauris, aucun texte qui en parle.
3. Revente permanente, avec un délai de 24 h après l'achat des parts.
4. 1 000 cauris à l'inscription, recharge de 300 cauris par mois.
5. Marché réservé aux 18 ans et plus.
6. Cauris d'activité : + 1 par vidéo évaluée (30 par jour au maximum), + 25 par histoire validée, + 50 par personne invitée qui publie (5 par mois au maximum).
7. Classements permanents en temps réel ; pas de bilan de manche.
8. Badges dans un second temps.
9. Le critère « Sincérité » devient « **Authenticité** ».
10. **Quatre critères** d'évaluation (résonance, impact, authenticité, originalité), **tous obligatoires** ; pas de note rapide.
11. Un conteur gagne des cauris à chaque évaluation reçue, selon la note, avec des plafonds.
12. Un panneau de statistiques par vidéo pour le conteur.

## 14. Points ouverts

- **Plafond d'histoires récompensées** : 10 par mois proposé, pour qu'on ne publie pas à la chaîne pour gagner des cauris.
- **Paliers et plafonds du gain du conteur** : 0 / 1 / 2 / 3 cauris par évaluation, 150 par vidéo et 600 par mois. Valeurs à régler avec les premières données.
- **Vérification par téléphone.** Aujourd'hui seule la connexion Google existe. Proposition : lancer avec Google plus une déclaration « j'ai 18 ans », et ajouter le téléphone ensuite.
- **Ordre d'envoi.** Après les prompts 10B, 10D et 10E.

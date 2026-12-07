# FFF – mon club amateur

Suivez dans Gladys les matchs de votre club de football amateur : prochain match de chaque équipe, derniers résultats et classement, lus sur le site de la Fédération française de football (FFF). Inspirée de l'intégration Home Assistant du même nom, sur le modèle de FFHandball.

## Installation

1. Dans Gladys, ouvrez **Intégrations**, puis le store des intégrations externes.
2. Cherchez **FFF – mon club amateur** et cliquez sur **Installer**.
3. Attendez que le conteneur démarre : l'intégration apparaît dans la liste.

## Configuration

1. Sur [fff.fr](https://www.fff.fr/3-les-clubs/index.html), cherchez votre club et ouvrez sa page. Le **numéro du club** est dans l'adresse : `…/competition/club/503959-u-s-hindisheim/…` → `503959`.
2. Dans l'onglet **Configuration** de l'intégration, saisissez ce numéro (vous pouvez aussi coller l'adresse entière).
3. Facultatif : l'**intervalle de rafraîchissement** (30 minutes par défaut, 10 minutes minimum) et le **rappel de match** (24 heures avant le coup d'envoi par défaut).
4. Enregistrez, puis cliquez sur **Tester le numéro du club** : l'intégration affiche le nom du club, son nombre d'équipes et de matchs à venir.

Aucun compte n'est nécessaire : les calendriers et résultats de la FFF sont publics. L'intégration a besoin d'internet (service en ligne) et ne concerne que les clubs français.

## Appareils

Dans l'onglet **Découverte**, chaque équipe du club engagée cette saison apparaît (« HINDISHEIM US – Senior 1 », « HINDISHEIM US – U13 2 »…). Ajoutez celles que vous suivez. Chaque équipe expose :

| Fonctionnalité                | Contenu                                                                                |
| ----------------------------- | -------------------------------------------------------------------------------------- |
| Prochain match                | texte, par ex. `dim. 13/12 15:00 · vs ERSTEIN FC` (`vs` à domicile, `@` à l'extérieur) |
| Jours avant le prochain match | 0 le jour du match, 1 la veille…                                                       |
| Dernier résultat              | texte, par ex. `3-1 @ ERSTEIN FC` (buts de l'équipe en premier)                        |
| Buts marqués / encaissés      | du dernier match                                                                       |
| Classement / points           | dans la poule du championnat, quand la FFF le publie                                   |

Les valeurs sont relues à l'intervalle choisi, pour toutes les équipes en une fois.

## Scènes et tableaux de bord

**Déclencheurs** (carte « FFF – mon club amateur » de l'éditeur de scènes) :

- **Résultat de match publié** : le score final d'un match est publié. Filtres : équipe, issue (victoire, nul, défaite), domicile ou extérieur. Variables : équipe, adversaire, score, buts marqués, buts encaissés, compétition.
- **Match à venir** : une fois par match, le nombre d'heures configuré avant le coup d'envoi. Filtres : équipe, domicile ou extérieur. Variables : équipe, adversaire, coup d'envoi, terrain, compétition, heures restantes.
- **Match reprogrammé** : un match à venir change de date ou d'heure, ou est reporté. Filtres : équipe, type de changement. Variables : équipe, adversaire, ancien et nouveau coup d'envoi, compétition.

Au premier démarrage, l'intégration prend la saison en cours comme point de départ : elle ne rejoue pas les anciens résultats. Elle garde ensuite en mémoire (dans `/data`) ce qu'elle a déjà annoncé, même après un redémarrage.

**Actions** :

- **Rafraîchir les matchs du club** : relit tout de suite le site de la FFF. Sorties : nombre d'équipes, nombre de matchs à venir.
- **Lire le prochain match d'une équipe** : sorties adversaire, domicile/extérieur, coup d'envoi (date ISO et texte), jours restants, terrain, compétition, et « match trouvé ».
- **Lire le dernier résultat d'une équipe** : sorties adversaire, score, buts marqués et encaissés, issue (`win`, `draw`, `loss`), compétition, et « résultat trouvé ».

Exemple : chaque samedi à 9 h, « Lire le prochain match » de l'équipe Senior 1, puis envoyer un message « Match {{adversaire}} {{coup d'envoi (texte)}} à {{terrain}} ».

**Widget « Matchs du club »** : les prochains matchs (avec un lien vers la fiche du match sur la FFF), les derniers résultats en vert, gris ou rouge, et un bouton **Rafraîchir**. Réglage facultatif : une équipe, pour n'afficher qu'elle.

## Limites

- Les données viennent de l'API publique du site fff.fr, qui n'est pas documentée : la FFF peut la modifier ou limiter son accès. En cas de refus, l'état de connexion de l'intégration l'indique et elle réessaie toutes les 5 minutes, en gardant les dernières données.
- Le classement n'est disponible que pour les championnats ; les coupes et plateaux n'en ont pas.

## Aide

Une question ou un problème ? Posez-la sur le [forum de la communauté Gladys](https://community.gladysassistant.com) ou ouvrez une issue sur le [dépôt GitHub](https://github.com/prohand/gladys-fff-mon-club-amateur/issues).

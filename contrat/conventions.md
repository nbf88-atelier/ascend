# ASCEND — Contrat de données — Conventions communes
Version du contrat : 1.1 — 28/11/2026 (révision de 18:50)
Révision du 28/11/2026, 18:50 : exemple de bilan corrigé (ventre du goblet squat, 1,5 tour, muscle et priorité) ; 111 tests.
Révision du 28/11/2026, 16:00 : dates avec heure obligatoirement avec fuseau ; 2 exemples corrigés ; 111 tests.

## 1. En-tête de chaque fichier
Chaque fichier JSON commence par ces trois champs :
- "contrat": toujours "ascend"
- "type": "bibliotheque", "profils", "programme", "bilan", "sauvegarde" ou "tests"
- "version": "1.1"
L'appli refuse un fichier sans ces champs ou d'une version inconnue.

## 2. Identifiants
- Lettres minuscules, chiffres et tiret bas uniquement : ^[a-z0-9_]+$
- Aucun accent, aucun espace. Exemple : developpe_incline_30
- Un identifiant ne change jamais une fois créé.
- Le nom affiché est un champ séparé, copié mot pour mot de l'historique.

## 3. Unités
- Charges : kilogrammes, par haltère, nombre décimal avec un point (12.5), par pas de 0,5.
- Poids du corps : "charge_kg": 0.
- Durées : secondes, nombre entier (90, pas "1 min 30").
- Dates : AAAA-MM-JJ. Heures : AAAA-MM-JJTHH:MM:SS, heure de Paris.
- Les formats date et date-time sont toujours vérifiés.
  date : AAAA-MM-JJ, jour réel du calendrier.
  date-time : RFC 3339 avec fuseau obligatoire, par exemple 2026-11-29T18:00:00+01:00.
- Semaine : du lundi au dimanche, notée AAAA-Www (2026-W49).
- Banc : "droit" = dossier vertical à 90° (« Mets le banc droit ») ; "plat" = banc à plat, 0° (« Mets le banc à plat ») ;
  "incline_30" (« Mets le banc à 30 degrés ») ; "incline_45" (« Mets le banc à 45 degrés »). Le décliné n'existe pas.

## 4. Matériel
- Une paire indique ses charges et "reglage_rapide" (charge changée en moins de 10 s).
- Un poids seul (haltère ou kettlebell) indique son objet et sa charge.
- "utilise_paire" : paire démontée pour former un poids seul.
  L'haltère assemblé utilise "halteres_vis" : les deux sont interdits dans un même bloc.
- Exercice « paire » : une paire. Exercice « un_poids » : un poids seul
  ou un haltère d'une paire ; l'objet du poids seul doit figurer dans le matériel de l'exercice.

## 4 bis. Statut des exercices
- "exclu" : retiré pour douleur ou risque. Coach ne le propose jamais ; l'appli le refuse.
  Exclus actuels : curls poignet (« Mal au poignet. »), kettlebell swing en échauffement
  (« Trop dur à froid pour le dos. »).
- "actif" avec une case "retrait" : retiré par le passé pour une autre raison.
  La raison est notée mot pour mot, ou « non présent dans les sources fournies ».
  Coach ne le repropose qu'avec une justification écrite.
- "consignes_relues" : false par défaut. Passe à true quand Nicolas relit les consignes,
  à l'entrée de l'exercice dans un programme, avec sa démonstration (LOT 8).
- Un exercice qui demande un apprentissage de la technique le dit dans ses consignes :
  « Apprends la technique avant de charger. »
- Mouvements du poignet (extension du poignet, rotation de l'avant-bras) : actifs,
  même famille que les curls poignet exclus. Coach justifie leur entrée dans un programme.

## 4 ter. Bibliothèque réelle
- Fichier exercices.json, à la racine du dépôt, conforme à bibliotheque.schema.json.
- Elle contient tous les exercices faisables avec le matériel de Nicolas.
- Un exercice distinct = un geste, un matériel ou une position du banc qui change le travail.
  Aller lentement, faire une pause ou tenir la position sont des méthodes, pas des exercices.
- Absents volontairement : sauts (refus de Nicolas), tractions et tirages verticaux
  (ni barre ni élastique), flexion nordique (pas d'appui fixe pour les pieds), banc décliné.
- Un exercice jugé non faisable n'est pas dans la bibliothèque.

## 5. Mesure d'un exercice
- "mesure": "fois" ou "duree"
- "cible": un nombre pour tous les tours, ou une liste d'un nombre par tour
- "le_plus_possible": "aucun", "dernier_tour" ou "tous_les_tours"
  Échauffement et étirements : toujours "aucun".
- "cotes": 1 (les deux côtés ensemble) ou 2 (un côté puis l'autre)
  Avec 2 côtés : un seul chiffre par tour, valable pour chaque côté.

## 6. Repos (en secondes, 0 si aucun)
- "repos_entre_exercices_s" : entre deux exercices d'un même bloc
- "repos_fin_tour_s" : après chaque tour, sauf le dernier
- "repos_avant_bloc_suivant_s" : après le dernier tour du bloc.
  Au moins 90 si le bloc suivant a un réglage. 0 pour le dernier bloc.

## 7. Muscles et priorités
- Chaque exercice a un muscle principal et 0 à 3 muscles secondaires.
- Volume : 1 par tour pour le muscle principal, 0,5 pour chaque secondaire.
  Échauffement et étirements ne comptent pas.
- Correspondance priorités → muscles :
  - epaules : epaules, arriere_epaules
  - bras : biceps, triceps, avant_bras
  - poitrine : poitrine
  - dos : dos, lombaires
  - jambes : cuisses, ischios, fessiers, mollets
  - ventre : ventre, obliques
  - corps_entier n'est rattaché à aucune priorité.

## 8. Records
- Deux records par exercice : meilleur tour et meilleur total
  (somme des tours d'une séance).
- Un record est lié à une charge. Si la charge change, le record à battre
  repart de zéro. Les anciens records restent gardés et consultables.
- Record battu : un tour dépasse le meilleur tour, ou le total dépasse
  le meilleur total. Un exercice compte 1 au plus dans « records battus ».
- Premier record : sans record existant, la première performance le crée.
  Ce n'est pas un record battu. L'appli affiche « Nouveau record » à part,
  et le compte dans « nouveaux records », hors du but de la séance.
- Échauffement et étirements : aucun record.

## 9. Suivi
- Les propositions (monter, garder, baisser, retirer) sont calculées
  par couple séance + exercice. Coach décide.
- « Raté deux semaines de suite » se lit pour le même couple séance + exercice.
- Douleur : zone obligatoire parmi epaule, coude, poignet, dos, genou, autre.

## 10. Textes affichés
- Phrases de 10 mots au plus.
- Mots interdits, refusés à l'import : série, set, RPE, échec, max, tempo.
  Le filtre vise le mot entier, sans tenir compte des majuscules ni des accents.
- Vocabulaire : « tour », « fois », « le plus possible ».

## 11. Règles de cohérence et codes de refus
Un fichier qui passe son modèle est ensuite vérifié par ces règles.
Chaque refus affiche le code, la cause en une phrase, l'endroit et la correction.

Règles sur un seul fichier :
- phrase_trop_longue : phrase de plus de 10 mots.
- mot_interdit : série, set, RPE, échec, max ou tempo dans un texte.
- identifiant_double : identifiant présent deux fois (exercice, séance).
- principal_dans_secondaires : muscle principal répété en secondaire.
- semaine_hors_phase : numéro de semaine supérieur au total de la phase.
- cibles_tours : liste de cibles de longueur différente du nombre de tours.
- proposition_double : deux propositions pour le même couple séance + exercice.
- seance_absente : proposition ou douleur liée à une séance absente du bilan.
- programme_actif_absent : programme actif absent des programmes sauvegardés.
- profil_actif_absent : profil actif absent du matériel sauvegardé.

Règles de cohérence d'un programme (avec bibliothèque, profils et date du jour) :
- profil_inconnu : profil de la séance absent des profils.
- profil_pas_disponible : date du jour avant la date de disponibilité du profil.
- repos_avant_reglage : moins de 90 s avant un bloc qui a un réglage.
- exercice_inconnu : exercice absent de la bibliothèque.
- exercice_exclu : exercice au statut exclu.
- mesure_differente : mesure différente de la bibliothèque.
- equipement_absent_profil : banc, réglage de banc, tapis ou mur absent du profil.
- materiel_absent_profil : materiel_id ou materiel_id_apres absent du profil.
- type_charge_incompatible : exercice en paire avec un poids seul.
- objet_incompatible : poids seul dont l'objet n'est pas dans le matériel de l'exercice.
- charge_absente_profil : charge absente de ce matériel, ou charge sur un exercice sans charge.
- charge_baissee_pas_plus_legere : charge baissée égale ou plus lourde.
- meme_paire_sans_reglage_rapide : charge baissée sur la même paire sans réglage rapide.
- methode_sur_duree : méthode sur un exercice en durée, sauf tenue de position.
- conflit_reglage_bloc : dans un bloc, paire sans réglage rapide à deux charges ;
  poids seul avec la paire qu'il utilise ; charge baissée vers une paire utilisée
  à une autre charge par un autre exercice du bloc, même à réglage rapide.

Ordre de vérification : modèle, puis règles sur un seul fichier, puis cohérence.
Le premier refus est le résultat.
Ordre de cohérence, séance par séance : profil, disponibilité ; puis bloc par bloc :
repos avant le bloc suivant ; puis chaque exercice : inconnu, exclu, mesure,
équipement, matériel, type de charge, objet, charge, méthode ; puis, en fin de bloc,
conflit de réglage.

## 12. Tests
- contrat/tests.json liste les cas de référence (111 tests, 25 codes).
- Les modifications s'appliquent en JSON Patch strict : un replace ou un remove
  sur un chemin absent est une erreur d'application du test, jamais un refus.
- La vérification codée dans l'appli doit donner exactement les mêmes résultats.
- Le contexte « exercices » des tests est le fichier exercices.json.
  Toute modification de ce fichier impose de rejouer les tests.

## 13. Erreurs
- Un fichier non conforme est refusé en entier, jamais à moitié.
- Une charge absente du profil matériel de la séance est refusée.

## 14. Exemples
- Tout exemple inventé est marqué « fictif ».
- La séance du 30/11/2026 est l'exemple de test permanent.
  Elle n'a plus les coups de poing alternés, absents de la bibliothèque :
  sur ce point, elle diffère de l'historique. Coach proposera un nouvel échauffement.

# ASCEND — Contrat de données — Conventions communes
Version du contrat : 1.0 — 28/11/2026 (révision de 13:55)

## 1. En-tête de chaque fichier
Chaque fichier JSON commence par ces trois champs :
- "contrat": toujours "ascend"
- "type": "bibliotheque", "profils", "programme", "bilan", "sauvegarde" ou "tests"
- "version": "1.0"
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
- Semaine : du lundi au dimanche, notée AAAA-Www (2026-W49).
- Banc : "droit", "incline_30", "incline_45". Le décliné n'existe pas.

## 4. Matériel
- Une paire indique ses charges et "reglage_rapide" (charge changée en moins de 10 s).
- Un poids seul (haltère ou kettlebell) indique son objet et sa charge.
- "utilise_paire" : paire démontée pour former un poids seul.
  L'haltère assemblé utilise "halteres_vis" : les deux sont interdits dans un même bloc.
- Exercice « paire » : une paire. Exercice « un_poids » : un poids seul
  ou un haltère d'une paire ; l'objet du poids seul doit figurer dans le matériel de l'exercice.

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
- contrat/tests.json liste les cas de référence (102 tests, 25 codes).
- Les modifications s'appliquent en JSON Patch strict : un replace ou un remove
  sur un chemin absent est une erreur d'application du test, jamais un refus.
- La vérification codée dans l'appli doit donner exactement les mêmes résultats.
- La bibliothèque de contexte des tests est provisoire jusqu'au LOT 2.

## 13. Erreurs
- Un fichier non conforme est refusé en entier, jamais à moitié.
- Une charge absente du profil matériel de la séance est refusée.

## 14. Exemples
- Tout exemple inventé est marqué « fictif ».
- La séance du 30/11/2026 est l'exemple de test permanent.

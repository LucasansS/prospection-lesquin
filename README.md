# Prospection – PWA iPhone (Lesquin + communes au choix)

Application web progressive (PWA) de prospection immobilière pour Lesquin (59810).
100 % hors connexion, sans compte, sans serveur de données : tout est stocké dans
l’iPhone (IndexedDB).

## Contenu du dossier

| Fichier | Rôle |
|---|---|
| `index.html` | Page unique de l’application |
| `styles.css` | Mise en forme (iPhone, une main, lecture en extérieur) |
| `app.js` | Logique : rues, BaL, résultats, prospects, fiches, statistiques, sauvegardes |
| `db.js` | Stockage local IndexedDB |
| `streets.js` | Les 136 voies de Lesquin, leurs 3 258 numéros et leurs positions GPS (Base Adresse Nationale, révision du 03/11/2026) |
| `manifest.json` | Manifeste PWA (nom, icônes, mode plein écran) |
| `service-worker.js` | Mise en cache complète pour le fonctionnement hors connexion |
| `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `favicon-32.png` | Icônes (écran d’accueil iOS 180×180) |
| `plus-jakarta-sans-*.woff2` | Police embarquée (aucun appel à Internet) |
| `leaflet.js`, `leaflet.css` | Leaflet 1.9.4 (affichage de la carte), embarqué |
| `geo.js` | Tracé des rues de Lesquin (© OpenStreetMap, ODbL) pour la carte hors connexion |
| `google-apps-script.gs` | Script à coller dans votre feuille Google pour l’envoi des prospects |

## Héberger gratuitement en HTTPS avec GitHub Pages

⚠️ Deux pièges fréquents :
- **github.com/… n’est pas l’application** : c’est la page qui montre vos fichiers de code.
  L’application est à l’adresse **https://VOTRE-PSEUDO.github.io/prospection-lesquin/**.
- **`index.html` doit être à la racine du dépôt**, pas dans un sous-dossier.
  Sur la page du dépôt, vous devez voir directement `index.html`, `app.js`, `icons`…

1. Créez un compte gratuit sur <https://github.com>.
2. **New repository** → nom `prospection-lesquin` → **Public** (seuls les fichiers de
   l’application sont publics, **jamais vos données**, qui restent dans l’iPhone) → **Create repository**.
3. Sur un **ordinateur** (Safari sur iPhone ne permet pas d’envoyer des dossiers) :
   décompressez `prospection-lesquin.zip`, ouvrez le dossier obtenu, sélectionnez **tous les fichiers** (il n’y a aucun sous-dossier) et glissez-le sur **uploading an existing file**.
   → **Commit changes**.
4. **Settings → Pages** → Source : **Deploy from a branch** → Branch **main** / **/(root)** → **Save**.
5. Attendez 1 à 2 minutes puis rechargez **Settings → Pages** : un bandeau
   « Your site is live at https://VOTRE-PSEUDO.github.io/prospection-lesquin/ » apparaît,
   avec un bouton **Visit site**. C’est cette adresse qu’il faut ouvrir dans Safari sur l’iPhone.

### Publier une mise à jour plus tard
Remplacez les fichiers modifiés sur GitHub, puis dans `service-worker.js`
incrémentez `CACHE_VERSION` (ex. `v1.0.1`). À la prochaine ouverture avec
connexion, l’iPhone récupère la nouvelle version ; vos données ne sont pas touchées.

## Installer sur l’iPhone (Safari)

1. Ouvrez **Safari** (pas Chrome) et allez à l’adresse GitHub Pages ci-dessus.
2. Attendez l’affichage de la liste des rues (l’application se met en cache).
3. Touchez le bouton **Partager** (carré avec une flèche vers le haut).
4. Faites défiler et choisissez **Sur l’écran d’accueil**.
5. Vérifiez le nom « Prospection » et touchez **Ajouter**.
6. Lancez l’application depuis l’icône : elle s’ouvre en plein écran.
7. Test hors connexion : activez le mode Avion, rouvrez l’application → tout fonctionne.

Important : utilisez toujours l’icône de l’écran d’accueil (et non l’onglet Safari) :
les données de l’application installée sont séparées de celles de Safari.

## Sauvegarde (à faire chaque semaine)

Onglet **Mes données** → **Exporter une sauvegarde complète** → **Enregistrer dans
Fichiers** (iCloud Drive ou « Sur mon iPhone »). Un bandeau vous le rappelle après
7 jours sans sauvegarde.

Restauration : **Mes données → Restaurer une sauvegarde** → choisissez le fichier
`.json`. Une confirmation est demandée avant de remplacer les données.

Export Excel : deux fichiers CSV (séparateur « ; », encodage UTF‑8 avec BOM) qui
s’ouvrent directement dans Excel en français : adresses/prospects et historique des passages.

## Règles de fonctionnement

- **+ Prospect** : numéro obligatoire, nom, prénom, téléphone, mail, description ; date automatique.
  Plusieurs prospects peuvent être rattachés au même numéro.
- **BaL** : flyer déposé en boîte aux lettres (une personne absente qui reçoit un flyer = BaL ; pas de statut NRP).
- **− Pas d’info** : **PI** (ne vend pas / pas intéressé) ou **Pas d’info** (aucune information donnée).
- Chaque fiche est classée **Prospect** ou **Informations foyer** (choix en haut du formulaire).
- **Rue faite** : cochez la case sur la page de la rue quand vous l’avez terminée. La rue se colore
  sur la carte et dans la liste : **rouge** moins de 4 mois, **orange** de 4 à 8 mois (attendre encore),
  **vert** à partir de 8 mois (vous pouvez y retourner). « Refaite aujourd’hui » remet le compteur à zéro.
- Secteurs : 1 Gare / Centre-ville, 2 Centre ouest, 3 Parc Enchemont / Motte, 4 Lac, 5 Quartier des Arts, 6 Périphérie, 7 CRT.
- Onglet **Prospects** : toutes les fiches et adresses, recherche, filtre par catégorie et statut, tri **+ récent** ou **A → Z**.
- Une adresse = rue + numéro (pas de doublon). Chaque passage est ajouté à l’historique, rien n’est écrasé.
- Le statut **PI reste affiché** (« ne plus prospecter ») même après un nouveau passage, jusqu’à ce que vous
  touchiez **Retirer le PI** sur la fiche de l’adresse.
- Statistiques : les adresses sont comptées une seule fois (statut actuel) ; les passages sont comptés séparément.
- Les secteurs ne sont jamais attribués automatiquement : choisissez-les sur la page de chaque rue.

## Carte des passages

Onglet **Carte** : chaque numéro de Lesquin est un point à sa position officielle (BAN).
Maisons : gris = non visité, vert = prospect, bleu = BaL, orange = pas d’info, rouge = PI.
Rues : couleur selon la date où vous les avez cochées « faites » (voir ci-dessus).
Touchez un point pour voir le statut et la date, enregistrer un **BaL** ou un **Absent**
en un geste, ou ouvrir la fiche. **Ma position** centre la carte sur vous (GPS, fonctionne
hors connexion ; autorisez la localisation pour Safari dans Réglages).

Le plan des rues (OpenStreetMap, gratuit) se charge avec une connexion ; les zones déjà
consultées sont gardées en mémoire et restent visibles hors connexion. Conseil : avant
une tournée, ouvrez la carte en Wi‑Fi et faites défiler le secteur prévu.
Les points colorés s’affichent toujours, même sans plan.

## Envoi des prospects vers Google Sheets (gratuit, sans serveur)

À faire une seule fois (sur ordinateur, c’est plus simple) :

1. Créez une feuille sur <https://sheets.google.com> (ex. « Prospection Lesquin »).
2. Menu **Extensions → Apps Script**. Effacez le contenu, collez tout le fichier
   `google-apps-script.gs`, puis enregistrez (icône disquette).
3. **Déployer → Nouveau déploiement** → roue dentée → **Application Web**.
   - Exécuter en tant que : **Moi**
   - Qui a accès : **Tout le monde**
   - **Déployer**, puis autorisez l’accès avec votre compte Google
     (« Paramètres avancés → Accéder au projet » si Google affiche un avertissement : c’est votre propre script).
4. Copiez l’**URL de l’application Web** (elle se termine par `/exec`).
5. Sur l’iPhone : **Données → Google Sheets** → collez le lien → **Enregistrer le lien** → **Tester le lien**.

Ensuite, un seul geste : **Envoyer les nouveaux prospects** (dans Données, ou le bandeau
vert sur l’écran Rues). Les prospects sont ajoutés à la suite dans l’onglet « Prospects » de
la feuille. Ceux déjà envoyés ne sont jamais renvoyés (le script ignore aussi tout doublon) ;
les modifications faites après l’envoi ne sont pas reportées. Sans connexion, rien n’est perdu :
renvoyez plus tard. Gardez le lien privé : il permet d’ajouter des lignes à votre feuille.

## Version collègues : communes et secteurs personnalisés

- **Au premier lancement**, l’application demande de choisir **1 à 4 communes** (recherche par nom
  ou code postal). Lesquin est intégrée ; les autres communes sont téléchargées une seule fois
  (rues, numéros et positions depuis la Base Adresse Nationale, tracé des rues depuis OpenStreetMap ;
  si OpenStreetMap ne répond pas, un tracé approximatif est calculé à partir des numéros).
  Comptez 30 secondes à 2 minutes par commune, en Wi‑Fi de préférence.
- **Données → Mes communes** : ajouter ou retirer une commune (les adresses enregistrées sont conservées).
- **Données → Mes secteurs** : renommer, ajouter, supprimer ses secteurs librement.
- Chaque collègue installe l’application sur son propre iPhone : les données de chacun restent sur son téléphone.
  Une seule adresse GitHub Pages suffit pour toute l’équipe.

## Rappel Google Agenda

Dans le formulaire d’une fiche (création ou modification) : choisissez **+1 semaine / +1 mois / +3 mois /
+6 mois** ou une date précise, l’heure, puis **Ajouter le rappel dans Google Agenda**. Google Agenda s’ouvre
avec le titre, l’adresse, le téléphone et vos notes déjà remplis : il suffit d’enregistrer.
La date du rappel est aussi notée sur la fiche et dans l’onglet Prospects.

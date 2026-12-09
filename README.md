# Prospection Lesquin – PWA iPhone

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
| `icons/` | Icône écran d’accueil iOS (180×180), icônes 192 et 512 |
| `fonts/` | Police Plus Jakarta Sans embarquée (aucun appel à Internet) |
| `vendor/` | Leaflet 1.9.4 (affichage de la carte), embarqué |
| `google-apps-script.gs` | Script à coller dans votre feuille Google pour l’envoi des prospects |

## Héberger gratuitement en HTTPS avec GitHub Pages

1. Créez un compte gratuit sur <https://github.com> (si vous n’en avez pas).
2. Cliquez sur **New repository** (bouton vert « New »).
   - Nom : `prospection-lesquin`
   - Visibilité : **Public** (obligatoire pour GitHub Pages gratuit ; seuls les
     fichiers de l’application sont publics, **jamais vos données**, qui restent dans l’iPhone).
   - Cliquez sur **Create repository**.
3. Sur la page du dépôt, cliquez sur **uploading an existing file**.
4. Faites glisser **tout le contenu** de ce dossier (les fichiers `index.html`,
   `app.js`… et les dossiers `icons` et `fonts`) – pas le dossier lui-même.
   Cliquez sur **Commit changes**.
5. Allez dans **Settings → Pages**.
   - Source : **Deploy from a branch**
   - Branch : **main** / dossier **/(root)** → **Save**.
6. Patientez 1 à 2 minutes. L’adresse apparaît en haut de la page Pages :
   `https://VOTRE-PSEUDO.github.io/prospection-lesquin/` (HTTPS automatique).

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
- **− Résultat** : **PI** (pas intéressé) ou **Absent** (passage sans dépôt de flyer).
- Une adresse = rue + numéro (pas de doublon). Chaque passage est ajouté à l’historique, rien n’est écrasé.
- Le statut **PI reste affiché** (« ne plus prospecter ») même après un nouveau passage, jusqu’à ce que vous
  touchiez **Retirer le PI** sur la fiche de l’adresse.
- Statistiques : les adresses sont comptées une seule fois (statut actuel) ; les passages sont comptés séparément.
- Les secteurs ne sont jamais attribués automatiquement : choisissez-les sur la page de chaque rue.

## Carte des passages

Onglet **Carte** : chaque numéro de Lesquin est un point à sa position officielle (BAN).
Gris = non visité, vert = prospect, bleu = BaL, orange = absent, rouge = PI.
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

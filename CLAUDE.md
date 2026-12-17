# Dofus Kamas — contexte pour Claude

Outil perso pour gagner des kamas sur Dofus, en sections :
- **Farm** : kamas/heure par sous-zone, team de 8 persos, estimations projetées sur la prospection actuelle (`currentTeam`).
- **Familiers** : Nourriture (prix max rentable des ressources), Candidats (revente niveau 100).
- **Équipements** : Brisage (`shared/gear.ts`, `pages/Breaking.tsx`, `components/Gear.tsx`). Craft FM Revente (`pages/CraftFm.tsx`, champs `fmCost`/`fmPrice`) est retiré du menu et des routes le temps que l'utilisateur revoie son fonctionnement.
- **Divers** : **Mes personnages** (`pages/CharactersPage.tsx`, table `characters`) : classe, niveau, prospection, skin ; glissés dans la team farm.
- **Hôtel des ventes** (`/hdv/*`) : **Marché** (`pages/Prices.tsx`, prix HDV datés partagés par tout, table `prices`, tes relevés + Huzounet), **En vente** (`pages/OnSale.tsx`, table `listings`), **Historique des ventes** (`pages/SalesHistory.tsx`). Onglets Ressources / Consommables / Équipements / Animaux (`shared/hdv.ts`).

Ex-« Dofus Farm » : le dossier local, le volume Docker `dofus-farm-data` et le fichier `dofus-farm.db` gardent l'ancien nom (données existantes).

## Stack
- Serveur : Node 24, TypeScript exécuté directement (pas de build), `node:http` + petit routeur (`server/http.ts`), SQLite via `node:sqlite` (`server/db.ts`, migrations par `user_version`), zod.
- Interface : React 19 + Vite + Tailwind 4 + **Vibe Design** (design system commun, `AppShell`, `Panel`, `Stat`…), react-query.
- Calculs partagés serveur/interface : `shared/farm.ts` (formule de prospection, projection, évaluation d'une zone). Tests : `test/*.test.ts` (`npm test`).

## DofusDB
- `https://api.dofusdb.fr`, sans clé, 50 résultats max par page. `$select[]` casse le champ `img` des objets : récupérer les objets en entier.
- La liste des zones est synchronisée au premier démarrage (`syncZones`) ; monstres et objets d'une zone sont chargés à sa première ouverture puis mis en cache (`loadZone`, `?refresh=1` pour recharger).
- Drops : `percentDropsForGrades` (moyenne des grades). Les conditions (`criterions`) sont lues par `classify` (`shared/drops.ts`) : métier (`Pj`/`PJ`, ex. viandes = Chasseur), anomalie (`HA`/`HS`), donjon (`Mt`), sous-zone (`PB=`) ; quête, événement et code inconnu → drop écarté. `isGlobal` → drop global.
- Objets écartés (`items.excluded`) : non échangeables, Friandise, Fée d'artifice, Malédiction, Mutation, Événements, apparat, quête. C'est ce qui retire les drops des monstres d'événement (Bouftou d'Halouine…), qui n'ont aucun drapeau dans DofusDB.
- Éklâmes : absentes des drops DofusDB, ajoutées à chaque zone au palier du niveau max de ses monstres (`eklameFor`).
- Archimonstres (`isMiniBoss`), monstres de quête et cachés : pas comptés dans les taux.

## Doob (doob-dofus.github.io)
- Ses kamas/h par zone (B8) sont lus dans le bloc JSON `<script id="farm-data">` de sa page d'accueil (`measured` : n nom, r région, k kamas/combat, h kamas/h, d date des prix, u fiche) — `server/doob.ts`.
- Relu au plus une fois par jour (cache dans `settings.doob`), 10 min entre deux tentatives après une erreur. Rapprochement : nom + région, sinon nom contenu dans la région.
- Usage perso uniquement (ses CGU interdisent la réutilisation de ses mesures) : on ne garde que le chiffre, attribué à Doob, jamais republié.

## Huzounet (huzounet.fr/market)
- HDV communautaire (prix relevés par ses joueurs) : `GET /api/market/prices?server=<id>&items=<ids,…>` (ids DofusDB, 50 max par appel), prix unitaire = `numerator / denominator`, date `receivedAt`, `stale` si ancien — `server/huzounet.ts`.
- Lu seulement au clic (bouton ↻ par ligne de prix, bouton « Prix Huzounet » par page) via `POST /api/prices/huzounet` : relevé avec `source='huzounet'` et `observed_at`, **seulement si l'observation est plus récente que le dernier prix** (date d'observation, sinon de saisie : `isNewer`) ; sinon le prix saisi est gardé (`kept`). Un relevé du jour n'est remplacé que par un relevé de la même source. Serveur dans les Réglages (`huzServer`, 292 = Orukam).
- Obtention d'un familier : `GET /api/market/catalogue?server=<id>&item=<id>` → bloc `exchange` (PNJ, position, conditions, `oncePerCharacter`, ingrédients id/quantité/échangeable). Au clic « Remplir depuis Huzounet » (`POST /api/pets/candidates/:id/huzounet`) : première ressource et sa quantité, détail ajouté à la note.
- Usage perso uniquement (ses mentions interdisent la réutilisation) : jamais republié.

## Personnages et team farm
- `characters` (nom, classe parmi `BREEDS`, niveau, PP, `skin` = image en data URL WebP 160 px ou adresse https, `skin_link` = lien Barbofus). Au premier démarrage, `seedCharacters` crée les personnages depuis l'ancienne `settings.team` (drapeau `charactersSeeded`).
- `settings.farmTeam` (ids, 1 à 8, `PUT /api/characters`) ; `syncTeam` recalcule `settings.team` (nom + PP) à chaque changement : les calculs de farm lisent toujours `team`. Les Réglages ne font plus que résumer la team.
- Barbofus dessine ses skins dans le navigateur (pas d'image derrière un lien) : on dépose l'image exportée ; sinon pastille de couleur aux initiales de la classe (`CharAvatar`). CSP : `img-src https:` pour les skins donnés par adresse ; les images déposées sont lues en `data:` (pas de `blob:`).
- Candidats : `pet_candidates.obtained_by` (ids des personnages qui ont obtenu le familier), bouton « Obtenu ».

## Hôtel des ventes
- Catégorie d'un objet = son nom de type rapproché de `GET huzounet.fr/api/market/types` (familles resources/runes → Ressources, equipment/cosmetics → Équipements, consumables → Consommables ; Familier, Montilier, Dragodinde, Muldo, Volkorne, Monture domptée → Animaux ; type inconnu → Ressources). Liste gardée un jour dans `settings.huzTypes` (`huzCategories`). Les tests posent ce cache pour ne pas appeler le réseau ; `npm test` tourne sur une base en mémoire (`DB_FILE=:memory:`), jamais sur `data/`.
- `listings` : une ligne = `count` lots de `lot` (1/10/100/1000) à `price` le lot, `listed_at`, `sold_at` (null = en vente), `cost` (montant engagé pour obtenir un lot, null = non renseigné ; gardé par la vente partielle). Mise en vente à plusieurs lignes (`POST /api/listings`, bouton étiquette sur le Marché et les drops d'une zone), modification groupée (`PUT /api/listings` : prix, vendu, remis en vente), vente partielle (`POST /api/listings/:id/sell` découpe la ligne), retrait (`POST /api/listings/delete` : le serveur ne lit pas le corps des DELETE).
- Bénéfice = total × (1 − `hdvTax`, taxe de mise en vente 2 %) − lots × `cost` (coût absent = 0, affiché en gris) : `listingProfit`/`saleSums` (`shared/hdv.ts`). Coût modifiable dans En vente (ligne ou groupé) et dans l'Historique (ventes jour par jour).
- En vente : cases, Maj + clic = plage. Historique : délai de vente par lot (moyen, médian = « en général »), kamas/lots par jour (barres SVG faites main), jour à l'heure de Paris (`dayOf`).

## Équipements
- Recettes : `GET /recipes?resultId=` de DofusDB (`ingredientIds` + `quantities`), en cache dans `recipes` (`loadRecipe`). Recherche limitée aux super-types d'équipement (amulette 1, arme 2, anneau 3, ceinture 4, bottes 5, bouclier 7, chapeau 10, cape 11).
- Brisage : pas de formule officielle ; on note le coefficient du briseur et la valeur des runes, supposée proportionnelle au coefficient → valeur à 100 % et coefficient seuil (`evalGear`). Taxe HDV dans les Réglages (`hdvTax`, 2 % par défaut).
- Routes : `/farm/*`, `/equipements/*`, `/familiers/*`, `/hdv/*` ; les anciennes adresses (`/zones/:id`, `/classement`, `/divers/prix`…) redirigent.

## Familiers
- XP par ressource : référentiel **xp-familier de Tenmalexis** (https://tenmalexis.github.io/xp-familier/, liste `const ALL = [{nom, xp}]` de la page, XP par unité ; Croquette enrichie écartée), lu à la première ouverture puis gardé dans `pet_xp` (`server/pets.ts`, `parseXpFamilier`) ; noms rapprochés de DofusDB par lots (`itemsByName`) puis sans accents (`itemByLooseName`). **Seules les ressources retrouvées dans DofusDB sont affichées.** Un tableau d'une autre source en base (ancien Jeuxonline : `settings.petxp.source`) est relu automatiquement. Usage perso, chiffre attribué à sa source, jamais republié.
- Croquette enrichie = 500 XP (effet 2820 de DofusDB), niveau 1 → 100 = 196 159 XP (`shared/pets.ts`). Prix max d'une ressource = XP × min(prix croquette / 500, budget / 196 159).
- Réglages : `petCroquette`, `petBudget` (null = sans plafond), `petHidden` (ressources cachées, jamais rentables, par nom), `petFavorites` (favoris en tête de liste, filtre « Favoris uniquement »). Filtre « Rentables uniquement » : prix HDV connu ≤ prix max par unité.
- Section Familiers (`/familiers/*`) : **Nourriture** (`pages/Pets.tsx`) et **Candidats** (`pages/PetCandidates.tsx`, table `pet_candidates`). Essences de gardien de donjon écartées (retirées du jeu, encore dans DofusDB).
- Candidats : prix niv. 1 et 100 et ventes 30 j (`sales30`, dans `pet_candidates`, pas dans `prices`) saisis, obtention = ressource × quantité au prix HDV ou coût saisi, succès en note. Succès, quêtes et monstres qui donnent le familier (`achievementsThatReward`, `questsThatReward`, `dropMonsterIds` de sa fiche DofusDB) sont lus par le serveur à l'ajout, ou au premier affichage pour les anciens, et gardés dans `pet_candidates.sources` (`loadPetSources`) ; la ressource à échanger se remplit au clic depuis Huzounet (ci-dessus). Toggle de page « Achat / Obtention » (localStorage `candidats:mode`) : le gain niv. 100 et la « marge minimale » partent du prix niv. 1 ou de l'obtention, plus le budget max nourriture `petBudget` compté en entier (le pire cas ; rien si pas de budget), `evalCandidate`. Le budget se modifie en haut de Candidats comme dans Nourriture (même réglage). Clic sur un familier → fiche (prix, résultat, obtention, détail de la note découpé sur « · », sources DofusDB, lien Huzounet). La colonne Obtention n'affiche que le coût, le détail est en infobulle. `use_obtain` (ancienne case par familier) n'est plus utilisé.

## Points d'attention
- `PUT /api/sessions/:id` est partiel : aucun défaut zod (sinon les champs absents sont écrasés). Les drops se modifient un par un (`PUT /api/sessions/:id/drops/:item`).
- Prix : un relevé par objet et par jour (une correction le même jour remplace le relevé).
- `POST /api/live/fight` est appelé par un raccourci clavier global (curl, Raccourcis macOS) : pas d'en-tête Origin, donc accepté.

## Déploiement
Commit sur `main` puis `~/.claude/bin/ship ~/Git/dofus-farm` (dépôt `dofus-kamas` → pipeline Release → image GHCR `dofus-kamas` → stack Dockhand `dofus-kamas`, port 3270).

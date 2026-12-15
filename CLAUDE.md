# Dofus Farm — contexte pour Claude

Outil perso de suivi de farm Dofus : kamas/heure par sous-zone, team de 8 persos, prospection simulée, prix HDV datés.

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

## Points d'attention
- `PUT /api/sessions/:id` est partiel : aucun défaut zod (sinon les champs absents sont écrasés). Les drops se modifient un par un (`PUT /api/sessions/:id/drops/:item`).
- Prix : un relevé par objet et par jour (une correction le même jour remplace le relevé).
- `POST /api/live/fight` est appelé par un raccourci clavier global (curl, Raccourcis macOS) : pas d'en-tête Origin, donc accepté.

## Déploiement
Commit sur `main` puis `~/.claude/bin/ship ~/Git/dofus-farm` (pipeline Release → image GHCR → stack Dockhand `dofus-farm`, port 3270).

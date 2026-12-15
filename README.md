# Dofus Farm

[![Vibe Design](https://img.shields.io/badge/Vibe%20Design-1.6.0-0ea5e9)](https://github.com/AymericLeFeyer/vibe-design)

**Quelle zone rapporte le plus de kamas par heure ?** On farme une zone pendant une heure avec sa team, on compte les combats et les drops, on note les prix HDV : l'app calcule les kamas par combat et par heure, et classe les zones.

## Ce que ça fait

- **Zones** : toutes les sous-zones de DofusDB classées par niveau, avec leurs monstres et leurs drops (taux de base par monstre).
- **Session chrono** : un chrono et un compteur de combats. En jeu, un raccourci clavier global compte chaque combat (voir plus bas).
- **Tableau des ressources** : taux de base, taux avec la team, PP pour 100 %, drops, prix HDV, valeur du lot, ventes 30 j, kamas par combat, jours pour écouler une heure de farm.
- **Simulation** : change la taille de la team (B1 à B8) et la prospection de chaque perso ; les drops mesurés sont projetés.
- **Prix qui vivent** : chaque relevé de prix et de ventes 30 j est daté et gardé. Mettre à jour les prix suffit à recalculer le classement, sans refaire de session.
- **Classement** : kamas/heure, kamas/combat et « écoulable/heure » (plafonné par les ventes 30 j).

## Calculs

| | |
|---|---|
| Multiplicateur de prospection (communautaire) | m(PP) = 0,74 + 1,755 / (1 + e^((150 − PP) / 85)), au moins 1×, au plus ≈ 2,5× |
| Multiplicateur (option « PP / 100 ») | PP / 100 |
| Taux d'un perso | min(100 %, taux de base × m(PP)) |
| Taux team | moyenne des taux des persos (chacun tire ses drops séparément) |
| PP pour 100 % | inverse de la formule ; « impossible » si le taux de base est trop bas |
| Drops simulés | drops comptés × drops attendus(team simulée) ÷ drops attendus(team de la session) |
| Kamas / combat | (valeur des drops + kamas de combat) ÷ combats |
| Écoulable / heure | chaque ressource plafonnée à ventes 30 j ÷ 30 × part du marché captable |

Les taux de base viennent de DofusDB (moyenne des grades). Archimonstres, monstres de quête et drops conditionnés à une quête sont ignorés.

## Compter les combats sans quitter le jeu

Pendant une session chrono, `POST /api/live/fight` ajoute un combat (`{"delta":-1}` pour corriger).

Sur macOS, avec l'app **Raccourcis** : nouveau raccourci → « Obtenir le contenu de l'URL » → `http://<homelab>:3270/api/live/fight`, méthode POST → « Ajouter un raccourci clavier ». Ou n'importe quel lanceur :

```bash
curl -s -X POST http://192.168.68.87:3270/api/live/fight
```

## Développement

Node 24 (le serveur est du TypeScript exécuté directement, base `node:sqlite`).

```bash
npm install
npm run build && npm start      # http://localhost:3000
npm run dev:web                 # interface avec rechargement (proxy vers l'API sur 3000)
npm test && npm run typecheck
```

## Déploiement

Chaque push sur `main` lance la pipeline Release (typecheck, tests, image `ghcr.io/aymericlefeyer/dofus-farm`), puis la stack Dockhand `dofus-farm` est redéployée (`~/.claude/bin/ship`). Port 3270, données dans le volume `dofus-farm-data`.

Données de jeu : [DofusDB](https://dofusdb.fr). Site de fan non officiel, Dofus est une marque d'Ankama.

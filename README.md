# Anki Perso

Application personnelle de cartes mémoire (SRS façon Anki), pensée pour être utilisée sur **téléphone** (PWA) et **ordinateur**, hébergée gratuitement sur **Vercel** et extensible avec une IA via JSON/GitHub.

## Fonctionnalités

- **Répétition espacée progressive (SRS SM-2)** : sur chaque nouvelle carte, choix progressif (`À revoir` **1 min**, `Difficile` **10 min**, `Bien` **1 j**, `Facile` **3 j**), réapprentissage sur erreur, limite quotidienne configurable et mode **Révision libre**.
- **Paquet unifié `Europe` (92 cartes = 46 pays × 2 compétences)** :
  - **Drapeaux → Pays & Capitale** (46 cartes SVG haute netteté + mini-carte au verso) et **Localisation sur la carte** (46 cartes interactives) mélangés de manière variée sans jamais répéter le même pays deux fois de suite.
  - Chaque compétence garde sa propre progression SRS indépendante (valider un drapeau ne valide jamais la localisation du pays).
  - Carte d’Europe interactive avec **zoom tactile à deux doigts (pinch-to-zoom)**, déplacement fluide, boutons `+`/`−`/`↺`, pastilles tactiles pour les micro-États et feedback visuel immédiat.
- **Synchronisation auto Téléphone ↔ Ordinateur** : mode hors-ligne immédiat dans `localStorage` + fusion automatique sans conflit via **Upstash Redis** et protection par **code PIN**.
- **Ajout facile de nouvelles catégories** :
  - directement dans l’app via **Ajouter un paquet (IA / JSON)** (avec générateur de prompt prêt à copier), ou
  - en ajoutant un fichier JSON dans `src/data/decks/` sur GitHub (voir [`DECK_SCHEMA.md`](./DECK_SCHEMA.md)).

---

## Déployer sur Vercel (gratuit)

1. **Importer le projet sur Vercel** : connecte ce dépôt GitHub (`Choukamo/Anki_Perso`) sur [vercel.com](https://vercel.com) et lance un premier déploiement.
2. **Activer la synchro Téléphone ↔ Ordinateur** :
   - Dans ton projet Vercel, ouvre l’onglet **Storage** → **Create Database** → **Upstash Redis** (plan gratuit).
   - Associe-la à ton projet (les variables `UPSTASH_REDIS_REST_URL` et `UPSTASH_REDIS_REST_TOKEN` ou `KV_REST_API_*` sont ajoutées automatiquement).
3. **Protéger par un code PIN** :
   - Dans **Settings → Environment Variables**, ajoute `ANKI_PIN` avec ton code secret (ex. `4829`).
   - Redéploie le projet une fois.

## Installer sur téléphone (PWA)

- **iPhone (Safari)** : ouvre l’URL Vercel → bouton **Partager** → **Sur l’écran d’accueil**.
- **Android (Chrome)** : ouvre l’URL Vercel → menu `⋮` → **Installer l’application**.

## Développement local

```bash
npm install
npm run dev
```

Pour tester la synchronisation serveur en local sans Upstash Redis :

```bash
ANKI_PIN=1234 ANKI_LOCAL_DB=1 npm run dev
```

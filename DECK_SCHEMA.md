# Schéma des paquets JSON — Anki Perso

Ce document décrit le format JSON utilisé pour ajouter de nouvelles catégories et cartes à **Anki Perso** (soit en ajoutant un fichier `.json` dans `src/data/decks/` et en l'important dans `src/data/decks/index.ts`, soit directement dans l'application via **Importer un paquet (JSON / IA)**).

## Structure d'un paquet (`Deck`)

```json
{
  "id": "identifiant-unique-kebab-case",
  "title": "Titre du paquet",
  "description": "Courte description du contenu.",
  "category": "Nom de la catégorie",
  "icon": "globe",
  "newPerDay": 15,
  "cards": [ ... ]
}
```

### Champs du paquet
- `id` *(requis, string)* : identifiant unique en minuscules/tirets (ex. `"japonais-vocabulaire-n5"`).
- `title` *(requis, string)* : titre affiché dans la liste des paquets.
- `description` *(requis, string)* : courte description.
- `category` *(requis, string)* : catégorie pour regrouper les paquets (ex. `"Géographie"`, `"Langues"`, `"Culture générale"`, `"Code"`).
- `icon` *(optionnel, string)* : `"flag"`, `"map"`, `"globe"`, `"book"`, `"sparkles"`, `"code"`, `"brain"`.
- `newPerDay` *(optionnel, number)* : limite quotidienne de nouvelles cartes par défaut (15 si absent).
- `cards` *(requis, array)* : liste des cartes (`Card[]`).

## Types de cartes (`type`)

Chaque carte a un `id` unique (préfixer avec l'`id` du paquet, ex. `"japonais-001"`), un `type`, un objet `front`, un objet `back`, et un tableau optionnel `tags`.

### 1. `"basic"` — Carte classique recto / verso
Idéal pour le vocabulaire, les dates, les définitions, la programmation, etc.

```json
{
  "id": "vocab-001",
  "type": "basic",
  "front": {
    "text": "こんにちは",
    "subtitle": "Konnichiwa"
  },
  "back": {
    "title": "Bonjour",
    "subtitle": "Salutation utilisée en journée",
    "note": "Écrit en hiragana"
  },
  "tags": ["salutations"]
}
```

### 2. `"flag"` — Drapeau -> Pays + Capitale
Affiche un drapeau SVG net au recto, et révèle le pays, la capitale et éventuellement sa localisation sur la carte au verso.

```json
{
  "id": "eu-flag-fr",
  "type": "flag",
  "front": {
    "flagCode": "fr"
  },
  "back": {
    "title": "France",
    "subtitle": "Paris",
    "mapId": "europe",
    "regionCode": "FR"
  },
  "tags": ["europe-ouest"]
}
```

### 3. `"map-locate"` — Trouver le pays sur la carte
Affiche le nom d'un territoire au recto + une carte muette interactive. L'utilisateur clique sur la carte pour situer le pays et reçoit un feedback visuel immédiat.

```json
{
  "id": "eu-loc-fr",
  "type": "map-locate",
  "front": {
    "text": "France",
    "mapId": "europe",
    "regionCode": "FR",
    "flagCode": "fr"
  },
  "back": {
    "title": "France",
    "subtitle": "Paris",
    "flagCode": "fr",
    "mapId": "europe",
    "regionCode": "FR"
  },
  "tags": ["europe-ouest"]
}
```

### 4. `"map-identify"` — Pays surligné sur carte -> Nom + Capitale
Affiche une carte avec un pays mis en évidence au recto, et révèle son nom et sa capitale au verso.

```json
{
  "id": "eu-id-fr",
  "type": "map-identify",
  "front": {
    "mapId": "europe",
    "regionCode": "FR"
  },
  "back": {
    "title": "France",
    "subtitle": "Paris",
    "flagCode": "fr",
    "mapId": "europe",
    "regionCode": "FR"
  }
}
```

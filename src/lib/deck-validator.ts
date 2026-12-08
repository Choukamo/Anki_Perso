import type { Card, CardSide, CardType, Deck } from '@/types/anki';

const VALID_CARD_TYPES: ReadonlySet<CardType> = new Set([
  'basic',
  'flag',
  'map-locate',
  'map-identify',
]);

function slugifyId(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

function sanitizeSide(raw: unknown): CardSide | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const side: CardSide = {};
  if (typeof obj.text === 'string' && obj.text.trim()) side.text = obj.text.trim();
  if (typeof obj.title === 'string' && obj.title.trim()) side.title = obj.title.trim();
  if (typeof obj.subtitle === 'string' && obj.subtitle.trim()) side.subtitle = obj.subtitle.trim();
  if (typeof obj.note === 'string' && obj.note.trim()) side.note = obj.note.trim();
  if (typeof obj.flagCode === 'string' && obj.flagCode.trim()) {
    side.flagCode = obj.flagCode.trim().toLowerCase();
  }
  if (typeof obj.mapId === 'string' && obj.mapId.trim()) {
    side.mapId = obj.mapId.trim().toLowerCase();
  }
  if (typeof obj.regionCode === 'string' && obj.regionCode.trim()) {
    side.regionCode = obj.regionCode.trim().toUpperCase();
  }
  return side;
}

export function validateDeckJson(
  raw: string
): { ok: true; deck: Deck } | { ok: false; errors: string[] } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, errors: ['Le JSON est vide.'] };
  }

  // Strip optional markdown ```json fences that AI chatbots frequently output
  const cleaned = trimmed
    .replace(/^```(?:json)?\s*\n?/i, '')
    .replace(/\n?```\s*$/i, '')
    .trim();

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err) {
    return {
      ok: false,
      errors: [
        `JSON invalide : ${err instanceof Error ? err.message : 'erreur de syntaxe'}`,
      ],
    };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, errors: ['Le JSON doit être un objet représentant un paquet.'] };
  }

  const obj = parsed as Record<string, unknown>;
  const errors: string[] = [];

  const title = typeof obj.title === 'string' ? obj.title.trim() : '';
  if (!title) errors.push('Champ "title" manquant ou vide.');

  const rawId = typeof obj.id === 'string' ? obj.id.trim() : '';
  const id = slugifyId(rawId || title);
  if (!id) errors.push('Champ "id" manquant ou invalide.');

  const description =
    typeof obj.description === 'string' && obj.description.trim()
      ? obj.description.trim()
      : 'Paquet importé';

  const category =
    typeof obj.category === 'string' && obj.category.trim()
      ? obj.category.trim()
      : 'Général';

  const icon = typeof obj.icon === 'string' && obj.icon.trim() ? obj.icon.trim() : 'sparkles';

  const newPerDay =
    typeof obj.newPerDay === 'number' && Number.isFinite(obj.newPerDay) && obj.newPerDay >= 1
      ? Math.min(200, Math.round(obj.newPerDay))
      : 15;

  if (!Array.isArray(obj.cards) || obj.cards.length === 0) {
    errors.push('Le champ "cards" doit être un tableau contenant au moins 1 carte.');
    return { ok: false, errors };
  }

  const cards: Card[] = [];
  const seenCardIds = new Set<string>();

  obj.cards.forEach((item, index) => {
    const label = `Carte #${index + 1}`;
    if (!item || typeof item !== 'object') {
      errors.push(`${label} : objet invalide.`);
      return;
    }
    const rawCard = item as Record<string, unknown>;
    const typeRaw = typeof rawCard.type === 'string' ? rawCard.type.trim() : 'basic';
    if (!VALID_CARD_TYPES.has(typeRaw as CardType)) {
      errors.push(
        `${label} : type "${typeRaw}" non supporté (attendu: basic, flag, map-locate, map-identify).`
      );
      return;
    }
    const type = typeRaw as CardType;

    const front = sanitizeSide(rawCard.front);
    const back = sanitizeSide(rawCard.back);
    if (!front) {
      errors.push(`${label} : objet "front" manquant.`);
      return;
    }
    if (!back) {
      errors.push(`${label} : objet "back" manquant.`);
      return;
    }

    if (type === 'basic' && !front.text && !front.title) {
      errors.push(`${label} (basic) : "front.text" requis.`);
    }
    if (type === 'flag' && !front.flagCode) {
      errors.push(`${label} (flag) : "front.flagCode" (code ISO-2 ex: "fr") requis.`);
    }
    if (type === 'map-locate' && (!front.text || !front.regionCode)) {
      errors.push(`${label} (map-locate) : "front.text" et "front.regionCode" requis.`);
    }
    if (type === 'map-identify' && !front.regionCode) {
      errors.push(`${label} (map-identify) : "front.regionCode" requis.`);
    }
    if (!back.title && !back.text) {
      errors.push(`${label} : "back.title" requis.`);
    }

    const baseCardId =
      typeof rawCard.id === 'string' && rawCard.id.trim()
        ? rawCard.id.trim()
        : `${id}-card-${index + 1}`;

    if (seenCardIds.has(baseCardId)) {
      errors.push(`${label} : identifiant en double "${baseCardId}".`);
      return;
    }
    seenCardIds.add(baseCardId);

    const tags = Array.isArray(rawCard.tags)
      ? rawCard.tags.filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
      : undefined;

    cards.push({
      id: baseCardId,
      type,
      front,
      back,
      ...(tags && tags.length > 0 ? { tags } : {}),
    });
  });

  if (errors.length > 0) {
    return { ok: false, errors: errors.slice(0, 10) };
  }

  return {
    ok: true,
    deck: {
      id,
      title,
      description,
      category,
      icon,
      newPerDay,
      cards,
    },
  };
}

export function buildAiPrompt(topic: string): string {
  const subject = topic.trim() || 'Vocabulaire anglais essentiel (20 cartes)';
  return `Génère un paquet Anki Perso au format JSON strict (sans texte avant ni après) sur le thème : "${subject}".

Respecte exactement ce schéma JSON :
{
  "id": "identifiant-unique-kebab-case",
  "title": "Titre court en français",
  "description": "Description en une phrase",
  "category": "Catégorie (ex: Langues, Géographie, Culture générale, Sciences, Code)",
  "icon": "sparkles",
  "newPerDay": 15,
  "cards": [
    {
      "id": "prefixe-001",
      "type": "basic",
      "front": {
        "text": "Question ou mot au recto",
        "subtitle": "Indice ou prononciation optionnel"
      },
      "back": {
        "title": "Réponse principale",
        "subtitle": "Précision ou traduction optionnelle",
        "note": "Exemple ou moyen mnémotechnique optionnel"
      },
      "tags": ["tag-optionnel"]
    }
  ]
}

Règles :
- Chaque "id" de carte doit être unique et préfixé par l'id du paquet.
- Si c'est un paquet de drapeaux, utilise "type": "flag" avec "front": { "flagCode": "xx" } (code ISO-2 minuscule) et "back": { "title": "Pays", "subtitle": "Capitale" }.
- Renvoie uniquement du JSON valide.`;
}

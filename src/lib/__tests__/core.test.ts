import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStudyQueue,
  createInitialProgress,
  formatIntervalDuration,
  getDeckCounts,
  getLocalDateKey,
  getRatingPreviews,
  reviewCard,
  spaceSiblings,
} from '../srs';
import { computeStreak, createEmptyStore, mergeStores } from '../sync-merge';
import { buildAiPrompt, validateDeckJson } from '../deck-validator';
import { BUILT_IN_DECKS } from '@/data/decks';
import type { Card, CardProgress, Deck } from '@/types/anki';

const DAY_MS = 24 * 60 * 60 * 1000;
const MIN_MS = 60 * 1000;

test('SRS: new card transitions smoothly (1 min, 10 min, 1 j, 3 j) and learning steps work', () => {
  const t0 = 1_700_000_000_000;
  const fresh = createInitialProgress('c1', t0);

  // À revoir -> learning step 0 (1 min)
  const again = reviewCard(fresh, 1, t0);
  assert.equal(again.state, 'learning');
  assert.equal(again.step, 0);
  assert.equal(again.due, t0 + 1 * MIN_MS);
  assert.equal(again.reps, 1);

  // Difficile on new -> learning step 1 (10 min)
  const hard = reviewCard(fresh, 2, t0);
  assert.equal(hard.state, 'learning');
  assert.equal(hard.step, 1);
  assert.equal(hard.due, t0 + 10 * MIN_MS);

  // Bien on new -> graduates to review at 1 day
  const goodNew = reviewCard(fresh, 3, t0);
  assert.equal(goodNew.state, 'review');
  assert.equal(goodNew.interval, 1);
  assert.equal(goodNew.due, t0 + 1 * DAY_MS);

  // Facile on new -> graduates to review at 3 days
  const easyNew = reviewCard(fresh, 4, t0);
  assert.equal(easyNew.state, 'review');
  assert.equal(easyNew.interval, 3);
  assert.equal(easyNew.ease, 2.65);
  assert.equal(easyNew.due, t0 + 3 * DAY_MS);

  // A failed card (step 0) takes 10 min on Bien, then 1 day on second Bien
  const step1 = reviewCard(again, 3, t0 + 1 * MIN_MS);
  assert.equal(step1.state, 'learning');
  assert.equal(step1.step, 1);
  assert.equal(step1.due, t0 + 11 * MIN_MS);

  const graduated = reviewCard(step1, 3, t0 + 11 * MIN_MS);
  assert.equal(graduated.state, 'review');
  assert.equal(graduated.interval, 1);
});

test('SRS: review card SM-2 intervals and lapse relearning', () => {
  const t0 = 1_700_000_000_000;
  const reviewed = {
    ...createInitialProgress('c2', t0),
    state: 'review' as const,
    interval: 10,
    ease: 2.5,
    reps: 4,
    due: t0,
  };

  const good = reviewCard(reviewed, 3, t0);
  assert.equal(good.state, 'review');
  assert.equal(good.interval, 25);
  assert.equal(good.ease, 2.5);

  const hard = reviewCard(reviewed, 2, t0);
  assert.equal(hard.interval, 12);
  assert.equal(hard.ease, 2.35);

  const easy = reviewCard(reviewed, 4, t0);
  assert.equal(easy.interval, 33);
  assert.equal(easy.ease, 2.65);

  const lapsed = reviewCard(reviewed, 1, t0);
  assert.equal(lapsed.state, 'relearning');
  assert.equal(lapsed.lapses, 1);
  assert.equal(lapsed.ease, 2.3);
  assert.equal(lapsed.interval, 3);
  assert.equal(lapsed.due, t0 + 10 * MIN_MS);

  const graduatedBack = reviewCard(lapsed, 3, t0 + 10 * MIN_MS);
  assert.equal(graduatedBack.state, 'review');
  assert.equal(graduatedBack.interval, 3);
});

test('SRS: previews, daily new card limit, and queue order', () => {
  const t0 = new Date('2026-05-10T12:00:00Z').getTime();
  const fresh = createInitialProgress('c3', t0);
  const previews = getRatingPreviews(fresh, t0);
  assert.equal(previews[1], '1 min');
  assert.equal(previews[2], '10 min');
  assert.equal(previews[3], '1 j');
  assert.equal(previews[4], '3 j');
  assert.equal(formatIntervalDuration(45 * DAY_MS), '1,5 mois');

  const deck: Deck = {
    id: 'test-deck',
    title: 'Test',
    description: 'Desc',
    category: 'Test',
    cards: Array.from({ length: 10 }, (_, i) => ({
      id: `card-${i}`,
      type: 'basic',
      front: { text: `Q${i}` },
      back: { title: `A${i}` },
    })),
  };

  const dateKey = getLocalDateKey(t0);
  const progressMap = {
    'card-0': {
      ...createInitialProgress('card-0', t0),
      state: 'learning' as const,
      step: 0,
      due: t0 - 1000,
      reps: 1,
      updatedAt: t0 - 1000,
    },
    'card-1': {
      ...createInitialProgress('card-1', t0),
      state: 'review' as const,
      interval: 25,
      due: t0 - 5000,
      reps: 5,
      updatedAt: t0 - 5000,
    },
  };

  const counts = getDeckCounts(
    deck,
    progressMap,
    { [dateKey]: { 'test-deck': { newCount: 2, reviewCount: 1, updatedAt: t0 } } },
    { 'test-deck': { newPerDay: 5, updatedAt: t0 } },
    16,
    t0
  );
  assert.equal(counts.learningDue, 1);
  assert.equal(counts.reviewDue, 1);
  assert.equal(counts.newDue, 3);
  assert.equal(counts.mastered, 1);
  assert.equal(counts.totalDue, 5);

  const queue = buildStudyQueue(
    deck,
    progressMap,
    { [dateKey]: { 'test-deck': { newCount: 2, reviewCount: 1, updatedAt: t0 } } },
    { 'test-deck': { newPerDay: 5, updatedAt: t0 } },
    16,
    t0
  );
  assert.equal(queue[0], 'card-0');
  assert.equal(queue[1], 'card-1');
  assert.equal(queue.length, 5);
});

test('Unified Europe deck: independent flag/map progress and non-adjacent siblings', () => {
  assert.equal(BUILT_IN_DECKS.length, 1);
  const europe = BUILT_IN_DECKS[0];
  assert.equal(europe.id, 'europe');
  assert.equal(europe.cards.length, 92);

  const flagCount = europe.cards.filter((c) => c.type === 'flag').length;
  const locCount = europe.cards.filter((c) => c.type === 'map-locate').length;
  assert.equal(flagCount, 46);
  assert.equal(locCount, 46);

  // Validating eu-flag-fr must NOT affect eu-loc-fr
  const t0 = 1_700_000_000_000;
  const progressMap: Record<string, CardProgress> = {
    'eu-flag-fr': reviewCard(createInitialProgress('eu-flag-fr', t0), 4, t0),
  };
  assert.equal(progressMap['eu-flag-fr'].interval, 3);
  assert.equal(progressMap['eu-loc-fr'], undefined);

  // Initial queue mixes flag & map-locate without two same-country cards back-to-back
  const queue = buildStudyQueue(europe, progressMap, {}, {}, 16, t0);
  assert.equal(queue.length, 16);

  const cardById = new Map<string, Card>(europe.cards.map((c) => [c.id, c]));
  const typesInQueue = new Set(queue.map((id) => cardById.get(id)?.type));
  assert.ok(typesInQueue.has('flag'));
  assert.ok(typesInQueue.has('map-locate'));

  for (let i = 1; i < queue.length; i += 1) {
    const prev = cardById.get(queue[i - 1]);
    const curr = cardById.get(queue[i]);
    const prevCode = prev?.front.regionCode || prev?.back.regionCode;
    const currCode = curr?.front.regionCode || curr?.back.regionCode;
    assert.notEqual(prevCode, currCode, `Adjacent country ${currCode} at index ${i}`);
  }

  // Direct spaceSiblings check
  const sampleIds = ['eu-flag-fr', 'eu-loc-fr', 'eu-flag-de', 'eu-loc-de', 'eu-flag-it', 'eu-loc-it'];
  const spaced = spaceSiblings(sampleIds, cardById, 2);
  for (let i = 1; i < spaced.length; i += 1) {
    const prev = cardById.get(spaced[i - 1]);
    const curr = cardById.get(spaced[i]);
    assert.notEqual(
      prev?.front.regionCode || prev?.back.regionCode,
      curr?.front.regionCode || curr?.back.regionCode
    );
  }
});

test('Sync merge: keeps newest card progress, merges daily stats with max, respects tombstones', () => {
  const local = createEmptyStore(100);
  local.progress['c1'] = {
    ...createInitialProgress('c1', 100),
    state: 'review',
    reps: 2,
    updatedAt: 200,
  };
  local.progress['c2'] = {
    ...createInitialProgress('c2', 100),
    state: 'learning',
    reps: 1,
    updatedAt: 150,
  };
  local.dailyStats['2026-05-10'] = {
    europe: { newCount: 5, reviewCount: 2, updatedAt: 200 },
  };

  const remote = createEmptyStore(300);
  remote.progress['c1'] = {
    ...createInitialProgress('c1', 100),
    state: 'learning',
    reps: 1,
    updatedAt: 120,
  };
  remote.progress['c2'] = {
    ...createInitialProgress('c2', 100),
    state: 'review',
    reps: 3,
    updatedAt: 300,
  };
  remote.customDecks['custom-1'] = {
    deck: {
      id: 'custom-1',
      title: 'Deleted',
      description: 'x',
      category: 'Test',
      cards: [],
    },
    deleted: true,
    updatedAt: 300,
  };
  remote.dailyStats['2026-05-10'] = {
    europe: { newCount: 3, reviewCount: 7, updatedAt: 300 },
  };

  const merged = mergeStores(local, remote);
  assert.equal(merged.progress['c1'].updatedAt, 200);
  assert.equal(merged.progress['c2'].updatedAt, 300);
  assert.equal(merged.customDecks['custom-1'].deleted, true);
  assert.equal(merged.dailyStats['2026-05-10']['europe'].newCount, 5);
  assert.equal(merged.dailyStats['2026-05-10']['europe'].reviewCount, 7);
});

test('Streak: counts consecutive days ending today or yesterday', () => {
  const now = new Date(2026, 4, 10, 14, 0, 0).getTime();
  const d0 = getLocalDateKey(now);
  const d1 = getLocalDateKey(now - DAY_MS);
  const d2 = getLocalDateKey(now - 2 * DAY_MS);
  const d4 = getLocalDateKey(now - 4 * DAY_MS);

  const stats = {
    [d0]: { a: { newCount: 1, reviewCount: 0, updatedAt: now } },
    [d1]: { a: { newCount: 0, reviewCount: 3, updatedAt: now } },
    [d2]: { a: { newCount: 2, reviewCount: 0, updatedAt: now } },
    [d4]: { a: { newCount: 5, reviewCount: 0, updatedAt: now } },
  };
  assert.equal(computeStreak(stats, now), 3);

  delete stats[d0];
  assert.equal(computeStreak(stats, now), 2);
});

test('Deck validator: parses markdown-wrapped JSON and rejects invalid cards', () => {
  const valid = validateDeckJson(`\`\`\`json
  {
    "title": "Japonais Base",
    "category": "Langues",
    "cards": [
      {
        "id": "jp-1",
        "type": "basic",
        "front": { "text": "ありがとう" },
        "back": { "title": "Merci", "subtitle": "Arigatō" }
      }
    ]
  }
  \`\`\``);
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.deck.id, 'japonais-base');
    assert.equal(valid.deck.cards.length, 1);
  }

  const invalid = validateDeckJson('{"title": "", "cards": [{"type": "flag", "front": {}, "back": {}}]}');
  assert.equal(invalid.ok, false);
  if (!invalid.ok) {
    assert.ok(invalid.errors.length >= 2);
  }

  const prompt = buildAiPrompt('Capitales d’Asie');
  assert.ok(prompt.includes('Capitales d’Asie'));
});

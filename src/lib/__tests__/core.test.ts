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

function makeSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

test('SRS: new card transitions smoothly (1 min, 10 min, 1 j, 3 j) and learning steps work', () => {
  const t0 = 1_700_000_000_000;
  const fresh = createInitialProgress('c1', t0);

  const again = reviewCard(fresh, 1, t0);
  assert.equal(again.state, 'learning');
  assert.equal(again.step, 0);
  assert.equal(again.due, t0 + 1 * MIN_MS);
  assert.equal(again.reps, 1);

  const hard = reviewCard(fresh, 2, t0);
  assert.equal(hard.state, 'learning');
  assert.equal(hard.step, 1);
  assert.equal(hard.due, t0 + 10 * MIN_MS);

  const goodNew = reviewCard(fresh, 3, t0);
  assert.equal(goodNew.state, 'review');
  assert.equal(goodNew.interval, 1);
  assert.equal(goodNew.due, t0 + 1 * DAY_MS);

  const easyNew = reviewCard(fresh, 4, t0);
  assert.equal(easyNew.state, 'review');
  assert.equal(easyNew.interval, 3);
  assert.equal(easyNew.ease, 2.65);
  assert.equal(easyNew.due, t0 + 3 * DAY_MS);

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

test('SRS: enforces total daily Anki card limit across reviews + new cards', () => {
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
    cards: Array.from({ length: 30 }, (_, i) => ({
      id: `card-${i}`,
      type: 'basic',
      front: { text: `Q${i}` },
      back: { title: `A${i}` },
    })),
  };

  const dateKey = getLocalDateKey(t0);
  const progressMap: Record<string, CardProgress> = {
    'card-0': {
      ...createInitialProgress('card-0', t0),
      state: 'learning',
      step: 0,
      due: t0 - 1000,
      reps: 1,
      updatedAt: t0 - 1000,
    },
  };
  // 10 due review cards
  for (let i = 1; i <= 10; i += 1) {
    progressMap[`card-${i}`] = {
      ...createInitialProgress(`card-${i}`, t0),
      state: 'review',
      interval: i === 1 ? 25 : 4,
      due: t0 - 5000,
      reps: 3,
      updatedAt: t0 - 5000,
    };
  }

  // Suppose user already completed 3 cards today; daily limit is 15 -> 12 remaining quota (10 reviews + 2 new) + 1 learningDue = 13 total
  const counts = getDeckCounts(
    deck,
    progressMap,
    { [dateKey]: { 'test-deck': { newCount: 2, reviewCount: 1, updatedAt: t0 } } },
    { 'test-deck': { newPerDay: 15, updatedAt: t0 } },
    15,
    t0
  );
  assert.equal(counts.learningDue, 1);
  assert.equal(counts.reviewDue, 10);
  assert.equal(counts.newDue, 2);
  assert.equal(counts.mastered, 1);
  assert.equal(counts.totalDue, 13);

  const queue = buildStudyQueue(
    deck,
    progressMap,
    { [dateKey]: { 'test-deck': { newCount: 2, reviewCount: 1, updatedAt: t0 } } },
    { 'test-deck': { newPerDay: 15, updatedAt: t0 } },
    15,
    t0,
    0,
    makeSeededRng(42)
  );
  assert.equal(queue.length, 13);
});

test('Unified Europe deck: true random mix of flags & maps, 15/day cap, no streaks > 2, independent progress', () => {
  assert.equal(BUILT_IN_DECKS.length, 1);
  const europe = BUILT_IN_DECKS[0];
  assert.equal(europe.id, 'europe');
  assert.equal(europe.newPerDay, 15);
  assert.equal(europe.cards.length, 92);

  const t0 = 1_700_000_000_000;
  const progressMap: Record<string, CardProgress> = {
    'eu-flag-fr': reviewCard(createInitialProgress('eu-flag-fr', t0), 4, t0),
  };
  assert.equal(progressMap['eu-flag-fr'].interval, 3);
  assert.equal(progressMap['eu-loc-fr'], undefined);

  const queueA = buildStudyQueue(europe, progressMap, {}, {}, 15, t0, 0, makeSeededRng(101));
  const queueB = buildStudyQueue(europe, progressMap, {}, {}, 15, t0, 0, makeSeededRng(202));

  assert.equal(queueA.length, 15);
  assert.equal(queueB.length, 15);
  assert.notDeepEqual(queueA, queueB, 'Different RNG seeds should produce truly random queues');

  const cardById = new Map<string, Card>(europe.cards.map((c) => [c.id, c]));

  for (const queue of [queueA, queueB]) {
    let flagCount = 0;
    let locCount = 0;
    let sameTypeStreak = 0;
    let lastType = '';

    for (let i = 0; i < queue.length; i += 1) {
      const curr = cardById.get(queue[i])!;
      if (curr.type === 'flag') flagCount += 1;
      if (curr.type === 'map-locate') locCount += 1;

      if (curr.type === lastType) {
        sameTypeStreak += 1;
      } else {
        sameTypeStreak = 1;
        lastType = curr.type;
      }
      assert.ok(sameTypeStreak <= 2, `Type streak ${sameTypeStreak} exceeded 2 at index ${i}`);

      if (i > 0) {
        const prev = cardById.get(queue[i - 1])!;
        const prevCode = prev.front.regionCode || prev.back.regionCode;
        const currCode = curr.front.regionCode || curr.back.regionCode;
        assert.notEqual(prevCode, currCode, `Adjacent country ${currCode} at index ${i}`);
      }
    }

    // Balanced ~50/50 draw for 15 cards -> 7/8 or 8/7
    assert.ok(flagCount >= 7 && flagCount <= 8, `Expected balanced flags, got ${flagCount}`);
    assert.ok(locCount >= 7 && locCount <= 8, `Expected balanced map-locate, got ${locCount}`);
  }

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

import type {
  Card,
  CardProgress,
  DailyDeckStats,
  Deck,
  DeckCounts,
  DeckSettings,
  Rating,
} from '@/types/anki';

export const LEARNING_STEPS_MIN = [1, 10] as const;
export const RELEARNING_STEPS_MIN = [10] as const;
export const GRADUATING_INTERVAL_DAYS = 1;
export const EASY_INTERVAL_DAYS = 3;
export const MIN_EASE = 1.3;
export const INITIAL_EASE = 2.5;
export const LEARN_AHEAD_MS = 20 * 60 * 1000;
export const DEFAULT_NEW_PER_DAY = 16;

const MIN_MS = 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export function getLocalDateKey(now: number = Date.now()): string {
  const d = new Date(now);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function createInitialProgress(cardId: string, now: number = Date.now()): CardProgress {
  return {
    cardId,
    state: 'new',
    step: 0,
    ease: INITIAL_EASE,
    interval: 0,
    reps: 0,
    lapses: 0,
    due: now,
    lastReview: null,
    updatedAt: 0,
  };
}

function roundEase(ease: number): number {
  return Math.round(Math.max(MIN_EASE, ease) * 100) / 100;
}

export function reviewCard(
  current: CardProgress,
  rating: Rating,
  now: number = Date.now()
): CardProgress {
  const nextReps = current.reps + 1;

  if (current.state === 'new') {
    if (rating === 1) {
      return {
        ...current,
        state: 'learning',
        step: 0,
        reps: nextReps,
        due: now + LEARNING_STEPS_MIN[0] * MIN_MS,
        lastReview: now,
        updatedAt: now,
      };
    }

    if (rating === 2) {
      return {
        ...current,
        state: 'learning',
        step: 1,
        reps: nextReps,
        due: now + LEARNING_STEPS_MIN[1] * MIN_MS,
        lastReview: now,
        updatedAt: now,
      };
    }

    if (rating === 3) {
      return {
        ...current,
        state: 'review',
        step: 0,
        interval: GRADUATING_INTERVAL_DAYS,
        reps: nextReps,
        due: now + GRADUATING_INTERVAL_DAYS * DAY_MS,
        lastReview: now,
        updatedAt: now,
      };
    }

    // rating === 4 (Facile)
    return {
      ...current,
      state: 'review',
      step: 0,
      interval: EASY_INTERVAL_DAYS,
      ease: roundEase(current.ease + 0.15),
      reps: nextReps,
      due: now + EASY_INTERVAL_DAYS * DAY_MS,
      lastReview: now,
      updatedAt: now,
    };
  }

  if (current.state === 'learning') {
    const step = Math.max(0, current.step);

    if (rating === 1) {
      return {
        ...current,
        state: 'learning',
        step: 0,
        reps: nextReps,
        due: now + LEARNING_STEPS_MIN[0] * MIN_MS,
        lastReview: now,
        updatedAt: now,
      };
    }

    if (rating === 2) {
      const delayMin = step === 0 ? 6 : LEARNING_STEPS_MIN[1];
      return {
        ...current,
        state: 'learning',
        step,
        reps: nextReps,
        due: now + delayMin * MIN_MS,
        lastReview: now,
        updatedAt: now,
      };
    }

    if (rating === 3) {
      if (step === 0) {
        return {
          ...current,
          state: 'learning',
          step: 1,
          reps: nextReps,
          due: now + LEARNING_STEPS_MIN[1] * MIN_MS,
          lastReview: now,
          updatedAt: now,
        };
      }
      return {
        ...current,
        state: 'review',
        step: 0,
        interval: GRADUATING_INTERVAL_DAYS,
        reps: nextReps,
        due: now + GRADUATING_INTERVAL_DAYS * DAY_MS,
        lastReview: now,
        updatedAt: now,
      };
    }

    // rating === 4 (Facile)
    const easyInterval = step === 0 ? GRADUATING_INTERVAL_DAYS : EASY_INTERVAL_DAYS;
    return {
      ...current,
      state: 'review',
      step: 0,
      interval: easyInterval,
      ease: step === 0 ? current.ease : roundEase(current.ease + 0.15),
      reps: nextReps,
      due: now + easyInterval * DAY_MS,
      lastReview: now,
      updatedAt: now,
    };
  }

  if (current.state === 'review') {
    const baseInterval = Math.max(1, current.interval);

    if (rating === 1) {
      const lapsedInterval = Math.max(1, Math.round(baseInterval * 0.25));
      return {
        ...current,
        state: 'relearning',
        step: 0,
        ease: roundEase(current.ease - 0.2),
        interval: lapsedInterval,
        reps: nextReps,
        lapses: current.lapses + 1,
        due: now + RELEARNING_STEPS_MIN[0] * MIN_MS,
        lastReview: now,
        updatedAt: now,
      };
    }

    if (rating === 2) {
      const newInterval = Math.max(baseInterval + 1, Math.round(baseInterval * 1.2));
      return {
        ...current,
        state: 'review',
        step: 0,
        ease: roundEase(current.ease - 0.15),
        interval: newInterval,
        reps: nextReps,
        due: now + newInterval * DAY_MS,
        lastReview: now,
        updatedAt: now,
      };
    }

    if (rating === 3) {
      const newInterval = Math.max(baseInterval + 1, Math.round(baseInterval * current.ease));
      return {
        ...current,
        state: 'review',
        step: 0,
        interval: newInterval,
        reps: nextReps,
        due: now + newInterval * DAY_MS,
        lastReview: now,
        updatedAt: now,
      };
    }

    // rating === 4 (Facile)
    const goodInterval = Math.max(baseInterval + 1, Math.round(baseInterval * current.ease));
    const newInterval = Math.max(goodInterval + 1, Math.round(goodInterval * 1.3));
    return {
      ...current,
      state: 'review',
      step: 0,
      ease: roundEase(current.ease + 0.15),
      interval: newInterval,
      reps: nextReps,
      due: now + newInterval * DAY_MS,
      lastReview: now,
      updatedAt: now,
    };
  }

  // state === 'relearning'
  if (rating === 1) {
    return {
      ...current,
      state: 'relearning',
      step: 0,
      reps: nextReps,
      due: now + 1 * MIN_MS,
      lastReview: now,
      updatedAt: now,
    };
  }

  if (rating === 2) {
    return {
      ...current,
      state: 'relearning',
      step: 0,
      reps: nextReps,
      due: now + RELEARNING_STEPS_MIN[0] * MIN_MS,
      lastReview: now,
      updatedAt: now,
    };
  }

  if (rating === 3) {
    const gradInterval = Math.max(1, current.interval);
    return {
      ...current,
      state: 'review',
      step: 0,
      interval: gradInterval,
      reps: nextReps,
      due: now + gradInterval * DAY_MS,
      lastReview: now,
      updatedAt: now,
    };
  }

  // rating === 4 in relearning
  const easyInterval = Math.max(2, current.interval + 1);
  return {
    ...current,
    state: 'review',
    step: 0,
    interval: easyInterval,
    ease: roundEase(current.ease + 0.05),
    reps: nextReps,
    due: now + easyInterval * DAY_MS,
    lastReview: now,
    updatedAt: now,
  };
}

export function formatIntervalDuration(ms: number): string {
  const minutes = Math.max(1, Math.round(ms / MIN_MS));
  if (minutes < 60) {
    return `${minutes} min`;
  }
  const hours = Math.round(minutes / 60);
  if (hours < 24) {
    return `${hours} h`;
  }
  const days = Math.round(ms / DAY_MS);
  if (days < 14) {
    return `${days} j`;
  }
  if (days < 30) {
    const weeks = Math.round((days / 7) * 10) / 10;
    return `${String(weeks).replace('.', ',')} sem.`;
  }
  if (days < 365) {
    const months = Math.round((days / 30) * 10) / 10;
    return `${String(months).replace('.', ',')} mois`;
  }
  const years = Math.round((days / 365) * 10) / 10;
  return `${String(years).replace('.', ',')} an${years >= 2 ? 's' : ''}`;
}

export function getRatingPreviews(
  current: CardProgress,
  now: number = Date.now()
): Record<Rating, string> {
  return {
    1: formatIntervalDuration(reviewCard(current, 1, now).due - now),
    2: formatIntervalDuration(reviewCard(current, 2, now).due - now),
    3: formatIntervalDuration(reviewCard(current, 3, now).due - now),
    4: formatIntervalDuration(reviewCard(current, 4, now).due - now),
  };
}

export function getDeckCounts(
  deck: Deck,
  progressMap: Record<string, CardProgress>,
  dailyStats: Record<string, Record<string, DailyDeckStats>>,
  deckSettings: Record<string, DeckSettings>,
  defaultNewPerDay: number = DEFAULT_NEW_PER_DAY,
  now: number = Date.now()
): DeckCounts {
  const todayKey = getLocalDateKey(now);
  const newLimitToday = deckSettings[deck.id]?.newPerDay ?? deck.newPerDay ?? defaultNewPerDay;
  const newStudiedToday = dailyStats[todayKey]?.[deck.id]?.newCount ?? 0;
  const remainingNewQuota = Math.max(0, newLimitToday - newStudiedToday);

  let rawNew = 0;
  let learningDue = 0;
  let reviewDue = 0;
  let mastered = 0;

  for (const card of deck.cards) {
    const prog = progressMap[card.id];
    if (!prog || prog.state === 'new') {
      rawNew += 1;
    } else if (prog.state === 'learning' || prog.state === 'relearning') {
      if (prog.due <= now + LEARN_AHEAD_MS) {
        learningDue += 1;
      }
    } else if (prog.state === 'review') {
      if (prog.due <= now) {
        reviewDue += 1;
      }
      if (prog.interval >= 21) {
        mastered += 1;
      }
    }
  }

  const newDue = Math.min(rawNew, remainingNewQuota);
  return {
    newDue,
    learningDue,
    reviewDue,
    totalDue: newDue + learningDue + reviewDue,
    mastered,
    total: deck.cards.length,
    newStudiedToday,
    newLimitToday,
  };
}

function getCardSiblingKey(card: Card | undefined): string | null {
  if (!card) return null;
  return card.front.regionCode || card.back.regionCode || null;
}

export function spaceSiblings(
  cardIds: string[],
  cardById: Map<string, Card>,
  minGap: number = 3
): string[] {
  const remaining = [...cardIds];
  const result: string[] = [];
  const recentKeys: (string | null)[] = [];

  while (remaining.length > 0) {
    let pickIdx = -1;

    for (let gap = minGap; gap >= 1; gap -= 1) {
      const windowKeys = new Set(
        recentKeys.slice(-gap).filter((k): k is string => k !== null)
      );
      pickIdx = remaining.findIndex((id) => {
        const key = getCardSiblingKey(cardById.get(id));
        return !key || !windowKeys.has(key);
      });
      if (pickIdx !== -1) break;
    }

    if (pickIdx === -1) pickIdx = 0;
    const [chosenId] = remaining.splice(pickIdx, 1);
    result.push(chosenId);
    recentKeys.push(getCardSiblingKey(cardById.get(chosenId)));
  }

  return result;
}

export function buildStudyQueue(
  deck: Deck,
  progressMap: Record<string, CardProgress>,
  dailyStats: Record<string, Record<string, DailyDeckStats>>,
  deckSettings: Record<string, DeckSettings>,
  defaultNewPerDay: number = DEFAULT_NEW_PER_DAY,
  now: number = Date.now(),
  extraNewAllowance: number = 0
): string[] {
  const todayKey = getLocalDateKey(now);
  const baseLimit = deckSettings[deck.id]?.newPerDay ?? deck.newPerDay ?? defaultNewPerDay;
  const newStudiedToday = dailyStats[todayKey]?.[deck.id]?.newCount ?? 0;
  const remainingNewQuota = Math.max(0, baseLimit + extraNewAllowance - newStudiedToday);

  const cardById = new Map<string, Card>();
  const learningNow: { id: string; due: number }[] = [];
  const learningAhead: { id: string; due: number }[] = [];
  const reviewDue: { id: string; due: number }[] = [];
  const newCards: string[] = [];

  for (const card of deck.cards) {
    cardById.set(card.id, card);
    const prog = progressMap[card.id];
    if (!prog || prog.state === 'new') {
      newCards.push(card.id);
    } else if (prog.state === 'learning' || prog.state === 'relearning') {
      if (prog.due <= now) {
        learningNow.push({ id: card.id, due: prog.due });
      } else if (prog.due <= now + LEARN_AHEAD_MS) {
        learningAhead.push({ id: card.id, due: prog.due });
      }
    } else if (prog.state === 'review' && prog.due <= now) {
      reviewDue.push({ id: card.id, due: prog.due });
    }
  }

  learningNow.sort((a, b) => a.due - b.due);
  learningAhead.sort((a, b) => a.due - b.due);
  reviewDue.sort((a, b) => a.due - b.due);

  const selectedNew = newCards.slice(0, remainingNewQuota);

  // Interleave reviews and new cards cleanly while prioritizing overdue learning cards first
  const mixed: string[] = [];
  const revIds = reviewDue.map((x) => x.id);
  let r = 0;
  let n = 0;
  while (r < revIds.length || n < selectedNew.length) {
    for (let i = 0; i < 3 && r < revIds.length; i += 1) {
      mixed.push(revIds[r++]);
    }
    if (n < selectedNew.length) {
      mixed.push(selectedNew[n++]);
    }
  }

  const spacedMixed = spaceSiblings(mixed, cardById, 3);

  return spaceSiblings(
    [
      ...learningNow.map((x) => x.id),
      ...spacedMixed,
      ...learningAhead.map((x) => x.id),
    ],
    cardById,
    2
  );
}

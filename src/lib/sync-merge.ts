import type { CardProgress, CustomDeckRecord, DailyDeckStats, DeckSettings, SyncPayload } from '@/types/anki';
import { DEFAULT_NEW_PER_DAY, getLocalDateKey } from './srs';

export function createEmptyStore(now: number = 0): SyncPayload {
  return {
    version: 1,
    progress: {},
    customDecks: {},
    deckSettings: {},
    dailyStats: {},
    preferences: {
      theme: 'dark',
      defaultNewPerDay: DEFAULT_NEW_PER_DAY,
      updatedAt: now,
    },
    updatedAt: now,
  };
}

function pickProgress(a: CardProgress | undefined, b: CardProgress | undefined): CardProgress | undefined {
  if (!a) return b;
  if (!b) return a;
  if (b.updatedAt > a.updatedAt) return b;
  if (a.updatedAt > b.updatedAt) return a;
  return b.reps > a.reps ? b : a;
}

function pickCustomDeck(
  a: CustomDeckRecord | undefined,
  b: CustomDeckRecord | undefined
): CustomDeckRecord | undefined {
  if (!a) return b;
  if (!b) return a;
  return b.updatedAt >= a.updatedAt ? b : a;
}

function pickDeckSetting(a: DeckSettings | undefined, b: DeckSettings | undefined): DeckSettings | undefined {
  if (!a) return b;
  if (!b) return a;
  return b.updatedAt >= a.updatedAt ? b : a;
}

function mergeDailyDeckStats(
  a: DailyDeckStats | undefined,
  b: DailyDeckStats | undefined
): DailyDeckStats | undefined {
  if (!a) return b;
  if (!b) return a;
  return {
    newCount: Math.max(a.newCount, b.newCount),
    reviewCount: Math.max(a.reviewCount, b.reviewCount),
    updatedAt: Math.max(a.updatedAt, b.updatedAt),
  };
}

export function mergeStores(local: SyncPayload, remote: SyncPayload): SyncPayload {
  const progress: Record<string, CardProgress> = {};
  const progressKeys = new Set([
    ...Object.keys(local.progress || {}),
    ...Object.keys(remote.progress || {}),
  ]);
  for (const key of progressKeys) {
    const chosen = pickProgress(local.progress?.[key], remote.progress?.[key]);
    if (chosen) progress[key] = chosen;
  }

  const customDecks: Record<string, CustomDeckRecord> = {};
  const deckKeys = new Set([
    ...Object.keys(local.customDecks || {}),
    ...Object.keys(remote.customDecks || {}),
  ]);
  for (const key of deckKeys) {
    const chosen = pickCustomDeck(local.customDecks?.[key], remote.customDecks?.[key]);
    if (chosen) customDecks[key] = chosen;
  }

  const deckSettings: Record<string, DeckSettings> = {};
  const settingKeys = new Set([
    ...Object.keys(local.deckSettings || {}),
    ...Object.keys(remote.deckSettings || {}),
  ]);
  for (const key of settingKeys) {
    const chosen = pickDeckSetting(local.deckSettings?.[key], remote.deckSettings?.[key]);
    if (chosen) deckSettings[key] = chosen;
  }

  const dailyStats: Record<string, Record<string, DailyDeckStats>> = {};
  const dateKeys = new Set([
    ...Object.keys(local.dailyStats || {}),
    ...Object.keys(remote.dailyStats || {}),
  ]);
  for (const dateKey of dateKeys) {
    const localDay = local.dailyStats?.[dateKey] || {};
    const remoteDay = remote.dailyStats?.[dateKey] || {};
    const dayDeckIds = new Set([...Object.keys(localDay), ...Object.keys(remoteDay)]);
    dailyStats[dateKey] = {};
    for (const deckId of dayDeckIds) {
      const merged = mergeDailyDeckStats(localDay[deckId], remoteDay[deckId]);
      if (merged) dailyStats[dateKey][deckId] = merged;
    }
  }

  const localPrefs = local.preferences || { theme: 'dark', defaultNewPerDay: DEFAULT_NEW_PER_DAY, updatedAt: 0 };
  const remotePrefs = remote.preferences || { theme: 'dark', defaultNewPerDay: DEFAULT_NEW_PER_DAY, updatedAt: 0 };
  const preferences = remotePrefs.updatedAt > localPrefs.updatedAt ? remotePrefs : localPrefs;

  return {
    version: 1,
    progress,
    customDecks,
    deckSettings,
    dailyStats,
    preferences,
    updatedAt: Math.max(local.updatedAt || 0, remote.updatedAt || 0),
  };
}

export function isSyncPayload(value: unknown): value is SyncPayload {
  if (!value || typeof value !== 'object') return false;
  const obj = value as Record<string, unknown>;
  return (
    obj.version === 1 &&
    typeof obj.progress === 'object' &&
    obj.progress !== null &&
    typeof obj.customDecks === 'object' &&
    obj.customDecks !== null &&
    typeof obj.deckSettings === 'object' &&
    obj.deckSettings !== null &&
    typeof obj.dailyStats === 'object' &&
    obj.dailyStats !== null
  );
}

function hasActivityOnDay(dayStats: Record<string, DailyDeckStats> | undefined): boolean {
  if (!dayStats) return false;
  return Object.values(dayStats).some((d) => d.newCount > 0 || d.reviewCount > 0);
}

export function computeStreak(
  dailyStats: Record<string, Record<string, DailyDeckStats>>,
  now: number = Date.now()
): number {
  const todayKey = getLocalDateKey(now);
  const yesterdayMs = now - 24 * 60 * 60 * 1000;
  const yesterdayKey = getLocalDateKey(yesterdayMs);

  let cursorMs = now;
  if (!hasActivityOnDay(dailyStats[todayKey])) {
    if (!hasActivityOnDay(dailyStats[yesterdayKey])) {
      return 0;
    }
    cursorMs = yesterdayMs;
  }

  let streak = 0;
  for (let i = 0; i < 3650; i += 1) {
    const key = getLocalDateKey(cursorMs);
    if (!hasActivityOnDay(dailyStats[key])) {
      break;
    }
    streak += 1;
    cursorMs -= 24 * 60 * 60 * 1000;
  }
  return streak;
}

export function getTodayReviewedCount(
  dailyStats: Record<string, Record<string, DailyDeckStats>>,
  now: number = Date.now()
): number {
  const todayKey = getLocalDateKey(now);
  const today = dailyStats[todayKey];
  if (!today) return 0;
  return Object.values(today).reduce((acc, s) => acc + s.newCount + s.reviewCount, 0);
}

'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { BUILT_IN_DECKS } from '@/data/decks';
import {
  createInitialProgress,
  getLocalDateKey,
  reviewCard,
} from '@/lib/srs';
import { createEmptyStore, isSyncPayload, mergeStores } from '@/lib/sync-merge';
import type {
  Card,
  CardProgress,
  Deck,
  Rating,
  SyncPayload,
  ThemeMode,
} from '@/types/anki';

const STORAGE_KEY = 'anki_perso_store_v1';
const THEME_STORAGE_KEY = 'anki_perso_theme';

export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'offline' | 'local-only' | 'error';

interface AnkiContextValue {
  store: SyncPayload;
  decks: Deck[];
  builtInIds: Set<string>;
  theme: ThemeMode;
  toggleTheme: () => void;
  authLoading: boolean;
  requiresPin: boolean;
  authenticated: boolean;
  cloudSyncAvailable: boolean;
  syncStatus: SyncStatus;
  lastSyncedAt: number | null;
  loginWithPin: (pin: string) => Promise<{ ok: boolean; error?: string }>;
  logout: () => Promise<void>;
  syncNow: (overrideStore?: SyncPayload) => Promise<void>;
  recordCardReview: (
    deckId: string,
    cardId: string,
    rating: Rating
  ) => {
    previousProgress: CardProgress | undefined;
    previousWasNew: boolean;
    previousWasReview: boolean;
  };
  undoCardReview: (
    deckId: string,
    cardId: string,
    previousProgress: CardProgress | undefined,
    previousWasNew: boolean,
    previousWasReview: boolean
  ) => void;
  setDeckNewPerDay: (deckId: string, newPerDay: number) => void;
  setDefaultNewPerDay: (newPerDay: number) => void;
  resetDeckProgress: (deckId: string) => void;
  importCustomDeck: (deck: Deck) => void;
  addCardToCustomDeck: (deckId: string, card: Card) => void;
  deleteCustomDeck: (deckId: string) => void;
  exportBackupJson: () => string;
  importBackupJson: (raw: string) => { ok: boolean; error?: string };
}

const AnkiContext = createContext<AnkiContextValue | null>(null);

export function AnkiProvider({ children }: { children: React.ReactNode }) {
  const [store, setStore] = useState<SyncPayload>(() => createEmptyStore(0));
  const [hydrated, setHydrated] = useState(false);
  const [theme, setTheme] = useState<ThemeMode>('dark');
  const [authLoading, setAuthLoading] = useState(true);
  const [requiresPin, setRequiresPin] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [cloudSyncAvailable, setCloudSyncAvailable] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);

  const storeRef = useRef(store);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const syncInFlightRef = useRef(false);

  useEffect(() => {
    storeRef.current = store;
  }, [store]);

  const persistLocal = useCallback((next: SyncPayload) => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      localStorage.setItem(THEME_STORAGE_KEY, next.preferences.theme);
    } catch {
      // Ignore quota issues in private browsing
    }
  }, []);

  const applyTheme = useCallback((nextTheme: ThemeMode) => {
    setTheme(nextTheme);
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-theme', nextTheme);
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
    } catch {
      // Ignore
    }
  }, []);

  const syncNow = useCallback(
    async (overrideStore?: SyncPayload) => {
      if (syncInFlightRef.current) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setSyncStatus('offline');
        return;
      }

      syncInFlightRef.current = true;
      setSyncStatus('syncing');
      const current = overrideStore ?? storeRef.current;

      try {
        const res = await fetch('/api/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          cache: 'no-store',
          body: JSON.stringify({ state: current }),
        });

        if (res.status === 401) {
          setAuthenticated(false);
          setRequiresPin(true);
          setSyncStatus('error');
          return;
        }

        if (!res.ok) {
          setSyncStatus('error');
          return;
        }

        const data = (await res.json()) as {
          syncEnabled: boolean;
          state: SyncPayload;
          syncedAt: number;
        };

        if (!data.syncEnabled) {
          setCloudSyncAvailable(false);
          setSyncStatus('local-only');
          return;
        }

        setCloudSyncAvailable(true);
        const merged = mergeStores(storeRef.current, data.state);
        storeRef.current = merged;
        setStore(merged);
        persistLocal(merged);
        applyTheme(merged.preferences.theme);
        setLastSyncedAt(data.syncedAt || Date.now());
        setSyncStatus('synced');
      } catch {
        setSyncStatus(
          typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'error'
        );
      } finally {
        syncInFlightRef.current = false;
      }
    },
    [applyTheme, persistLocal]
  );

  const scheduleSync = useCallback(
    (nextStore: SyncPayload) => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
      debounceTimerRef.current = setTimeout(() => {
        void syncNow(nextStore);
      }, 700);
    },
    [syncNow]
  );

  // Hydrate from localStorage and check auth/cloud status asynchronously
  useEffect(() => {
    let cancelled = false;

    const bootstrap = async () => {
      await Promise.resolve();
      if (cancelled) return;

      let initial = createEmptyStore(0);
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (isSyncPayload(parsed)) {
            initial = parsed;
          }
        }
        const savedTheme = localStorage.getItem(THEME_STORAGE_KEY);
        if (savedTheme === 'light' || savedTheme === 'dark') {
          initial = {
            ...initial,
            preferences: { ...initial.preferences, theme: savedTheme },
          };
        }
      } catch {
        // Ignore malformed storage
      }

      storeRef.current = initial;
      setStore(initial);
      applyTheme(initial.preferences.theme);
      setHydrated(true);

      try {
        const res = await fetch('/api/auth/status', { cache: 'no-store' });
        if (cancelled) return;
        if (!res.ok) {
          setAuthLoading(false);
          setAuthenticated(true);
          return;
        }
        const status = (await res.json()) as {
          requiresPin: boolean;
          authenticated: boolean;
          cloudSyncAvailable: boolean;
        };
        if (cancelled) return;
        setRequiresPin(status.requiresPin);
        setAuthenticated(status.authenticated);
        setCloudSyncAvailable(status.cloudSyncAvailable);
        setAuthLoading(false);

        if (status.authenticated) {
          if (status.cloudSyncAvailable) {
            await syncNow(initial);
          } else {
            setSyncStatus('local-only');
          }
        }
      } catch {
        if (cancelled) return;
        setAuthLoading(false);
        setAuthenticated(true);
        setSyncStatus(
          typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'local-only'
        );
      }
    };

    void bootstrap();

    if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }

    return () => {
      cancelled = true;
    };
  }, [applyTheme, syncNow]);

  // Sync on tab focus / network reconnect
  useEffect(() => {
    if (!hydrated || !authenticated) return;

    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && cloudSyncAvailable) {
        void syncNow();
      }
    };
    const handleOnline = () => {
      if (cloudSyncAvailable) {
        void syncNow();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('online', handleOnline);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('online', handleOnline);
    };
  }, [authenticated, cloudSyncAvailable, hydrated, syncNow]);

  const mutateStore = useCallback(
    (updater: (prev: SyncPayload) => SyncPayload) => {
      const next = updater(storeRef.current);
      storeRef.current = next;
      setStore(next);
      persistLocal(next);
      if (authenticated) {
        scheduleSync(next);
      }
    },
    [authenticated, persistLocal, scheduleSync]
  );

  const toggleTheme = useCallback(() => {
    const nextTheme: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    applyTheme(nextTheme);
    const now = Date.now();
    mutateStore((prev) => ({
      ...prev,
      preferences: {
        ...prev.preferences,
        theme: nextTheme,
        updatedAt: now,
      },
      updatedAt: now,
    }));
  }, [applyTheme, mutateStore, theme]);

  const loginWithPin = useCallback(
    async (pin: string) => {
      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pin }),
        });
        if (!res.ok) {
          const err = (await res.json().catch(() => ({}))) as { error?: string };
          return { ok: false, error: err.error || 'Code PIN incorrect.' };
        }
        setAuthenticated(true);
        await syncNow(storeRef.current);
        return { ok: true };
      } catch {
        return { ok: false, error: 'Impossible de contacter le serveur.' };
      }
    },
    [syncNow]
  );

  const logout = useCallback(async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore network failure
    }
    if (requiresPin) {
      setAuthenticated(false);
    }
  }, [requiresPin]);

  const recordCardReview = useCallback(
    (deckId: string, cardId: string, rating: Rating) => {
      const now = Date.now();
      const prevProg = storeRef.current.progress[cardId];
      const wasNew = !prevProg || prevProg.state === 'new';
      const wasReview = prevProg?.state === 'review';
      const baseProg = prevProg ?? createInitialProgress(cardId, now);
      const nextProg = reviewCard(baseProg, rating, now);
      const dateKey = getLocalDateKey(now);

      mutateStore((prev) => {
        const dayRecord = prev.dailyStats[dateKey] || {};
        const deckDay = dayRecord[deckId] || { newCount: 0, reviewCount: 0, updatedAt: now };

        return {
          ...prev,
          progress: {
            ...prev.progress,
            [cardId]: nextProg,
          },
          dailyStats: {
            ...prev.dailyStats,
            [dateKey]: {
              ...dayRecord,
              [deckId]: {
                newCount: deckDay.newCount + (wasNew ? 1 : 0),
                reviewCount: deckDay.reviewCount + (wasReview ? 1 : 0),
                updatedAt: now,
              },
            },
          },
          updatedAt: now,
        };
      });

      return { previousProgress: prevProg, previousWasNew: wasNew, previousWasReview: wasReview };
    },
    [mutateStore]
  );

  const undoCardReview = useCallback(
    (
      deckId: string,
      cardId: string,
      previousProgress: CardProgress | undefined,
      previousWasNew: boolean,
      previousWasReview: boolean
    ) => {
      const now = Date.now();
      const dateKey = getLocalDateKey(now);

      mutateStore((prev) => {
        const nextProgressMap = { ...prev.progress };
        if (previousProgress) {
          nextProgressMap[cardId] = { ...previousProgress, updatedAt: now };
        } else {
          delete nextProgressMap[cardId];
        }

        const dayRecord = prev.dailyStats[dateKey] || {};
        const deckDay = dayRecord[deckId];
        const nextDaily = { ...prev.dailyStats };
        if (deckDay) {
          nextDaily[dateKey] = {
            ...dayRecord,
            [deckId]: {
              newCount: Math.max(0, deckDay.newCount - (previousWasNew ? 1 : 0)),
              reviewCount: Math.max(0, deckDay.reviewCount - (previousWasReview ? 1 : 0)),
              updatedAt: now,
            },
          };
        }

        return {
          ...prev,
          progress: nextProgressMap,
          dailyStats: nextDaily,
          updatedAt: now,
        };
      });
    },
    [mutateStore]
  );

  const setDeckNewPerDay = useCallback(
    (deckId: string, newPerDay: number) => {
      const now = Date.now();
      const clamped = Math.max(1, Math.min(200, Math.round(newPerDay)));
      mutateStore((prev) => ({
        ...prev,
        deckSettings: {
          ...prev.deckSettings,
          [deckId]: { newPerDay: clamped, updatedAt: now },
        },
        updatedAt: now,
      }));
    },
    [mutateStore]
  );

  const setDefaultNewPerDay = useCallback(
    (newPerDay: number) => {
      const now = Date.now();
      const clamped = Math.max(1, Math.min(200, Math.round(newPerDay)));
      mutateStore((prev) => ({
        ...prev,
        preferences: {
          ...prev.preferences,
          defaultNewPerDay: clamped,
          updatedAt: now,
        },
        updatedAt: now,
      }));
    },
    [mutateStore]
  );

  const builtInIds = useMemo(() => new Set(BUILT_IN_DECKS.map((d) => d.id)), []);

  const decks = useMemo(() => {
    const customList = Object.values(store.customDecks)
      .filter((r) => !r.deleted && !builtInIds.has(r.deck.id))
      .map((r) => r.deck);
    return [...BUILT_IN_DECKS, ...customList];
  }, [builtInIds, store.customDecks]);

  const resetDeckProgress = useCallback(
    (deckId: string) => {
      const targetDeck = decks.find((d) => d.id === deckId);
      if (!targetDeck) return;
      const now = Date.now();
      mutateStore((prev) => {
        const nextProg = { ...prev.progress };
        for (const card of targetDeck.cards) {
          nextProg[card.id] = {
            ...createInitialProgress(card.id, now),
            updatedAt: now,
          };
        }
        return {
          ...prev,
          progress: nextProg,
          updatedAt: now,
        };
      });
    },
    [decks, mutateStore]
  );

  const importCustomDeck = useCallback(
    (deck: Deck) => {
      const now = Date.now();
      let safeId = deck.id;
      if (builtInIds.has(safeId)) {
        safeId = `${safeId}-custom-${now.toString(36)}`;
      }
      const normalizedDeck: Deck = { ...deck, id: safeId };
      mutateStore((prev) => ({
        ...prev,
        customDecks: {
          ...prev.customDecks,
          [safeId]: {
            deck: normalizedDeck,
            deleted: false,
            updatedAt: now,
          },
        },
        updatedAt: now,
      }));
    },
    [builtInIds, mutateStore]
  );

  const addCardToCustomDeck = useCallback(
    (deckId: string, card: Card) => {
      const now = Date.now();
      mutateStore((prev) => {
        const record = prev.customDecks[deckId];
        if (!record || record.deleted) return prev;
        return {
          ...prev,
          customDecks: {
            ...prev.customDecks,
            [deckId]: {
              ...record,
              deck: {
                ...record.deck,
                cards: [...record.deck.cards, card],
              },
              updatedAt: now,
            },
          },
          updatedAt: now,
        };
      });
    },
    [mutateStore]
  );

  const deleteCustomDeck = useCallback(
    (deckId: string) => {
      if (builtInIds.has(deckId)) return;
      const now = Date.now();
      mutateStore((prev) => {
        const existing = prev.customDecks[deckId];
        if (!existing) return prev;
        return {
          ...prev,
          customDecks: {
            ...prev.customDecks,
            [deckId]: {
              ...existing,
              deleted: true,
              updatedAt: now,
            },
          },
          updatedAt: now,
        };
      });
    },
    [builtInIds, mutateStore]
  );

  const exportBackupJson = useCallback(() => {
    return JSON.stringify(storeRef.current, null, 2);
  }, []);

  const importBackupJson = useCallback(
    (raw: string): { ok: boolean; error?: string } => {
      try {
        const parsed = JSON.parse(raw);
        if (!isSyncPayload(parsed)) {
          return { ok: false, error: 'Ce fichier ne correspond pas à une sauvegarde Anki Perso.' };
        }
        const now = Date.now();
        const merged = mergeStores(storeRef.current, { ...parsed, updatedAt: now });
        storeRef.current = merged;
        setStore(merged);
        persistLocal(merged);
        applyTheme(merged.preferences?.theme || 'dark');
        scheduleSync(merged);
        return { ok: true };
      } catch {
        return { ok: false, error: 'Fichier JSON invalide.' };
      }
    },
    [applyTheme, persistLocal, scheduleSync]
  );

  const value = useMemo<AnkiContextValue>(
    () => ({
      store,
      decks,
      builtInIds,
      theme,
      toggleTheme,
      authLoading,
      requiresPin,
      authenticated,
      cloudSyncAvailable,
      syncStatus,
      lastSyncedAt,
      loginWithPin,
      logout,
      syncNow,
      recordCardReview,
      undoCardReview,
      setDeckNewPerDay,
      setDefaultNewPerDay: setDefaultNewPerDay,
      resetDeckProgress,
      importCustomDeck,
      addCardToCustomDeck,
      deleteCustomDeck,
      exportBackupJson,
      importBackupJson,
    }),
    [
      addCardToCustomDeck,
      authLoading,
      authenticated,
      builtInIds,
      cloudSyncAvailable,
      decks,
      deleteCustomDeck,
      exportBackupJson,
      importBackupJson,
      importCustomDeck,
      lastSyncedAt,
      loginWithPin,
      logout,
      recordCardReview,
      requiresPin,
      resetDeckProgress,
      setDeckNewPerDay,
      setDefaultNewPerDay,
      store,
      syncNow,
      syncStatus,
      theme,
      toggleTheme,
      undoCardReview,
    ]
  );

  return <AnkiContext.Provider value={value}>{children}</AnkiContext.Provider>;
}

export function useAnki(): AnkiContextValue {
  const ctx = useContext(AnkiContext);
  if (!ctx) {
    throw new Error('useAnki must be used inside AnkiProvider');
  }
  return ctx;
}

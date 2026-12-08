export type CardType = 'basic' | 'flag' | 'map-locate' | 'map-identify';

export interface CardSide {
  /** Texte principal (ex: question, nom du pays, mot) */
  text?: string;
  /** Titre principal au verso (ex: nom du pays, réponse) */
  title?: string;
  /** Sous-titre secondaire (ex: capitale, traduction, note) */
  subtitle?: string;
  /** Note complémentaire ou moyen mnémotechnique */
  note?: string;
  /** Code ISO-3166-1 alpha-2 en minuscules pour le drapeau (ex: "fr", "pt") */
  flagCode?: string;
  /** Identifiant de carte géographique (ex: "europe") */
  mapId?: string;
  /** Code ISO-3166-1 alpha-2 en majuscules pour la région sur la carte (ex: "FR", "XK") */
  regionCode?: string;
}

export interface Card {
  id: string;
  type: CardType;
  front: CardSide;
  back: CardSide;
  tags?: string[];
}

export interface Deck {
  id: string;
  title: string;
  description: string;
  category: string;
  icon?: string;
  newPerDay?: number;
  cards: Card[];
}

export interface CustomDeckRecord {
  deck: Deck;
  updatedAt: number;
  deleted?: boolean;
}

export type CardState = 'new' | 'learning' | 'review' | 'relearning';

/** 1 = À revoir (Again), 2 = Difficile (Hard), 3 = Bien (Good), 4 = Facile (Easy) */
export type Rating = 1 | 2 | 3 | 4;

export interface CardProgress {
  cardId: string;
  state: CardState;
  step: number;
  ease: number;
  /** Intervalle en jours (pour le mode review) */
  interval: number;
  reps: number;
  lapses: number;
  /** Timestamp (ms) de la prochaine échéance */
  due: number;
  /** Timestamp (ms) de la dernière révision */
  lastReview: number | null;
  /** Horodatage (ms) pour la fusion hors-ligne / sync */
  updatedAt: number;
}

export interface DeckSettings {
  newPerDay: number;
  updatedAt: number;
}

export interface DailyDeckStats {
  newCount: number;
  reviewCount: number;
  updatedAt: number;
}

export type ThemeMode = 'dark' | 'light';

export interface UserPreferences {
  theme: ThemeMode;
  defaultNewPerDay: number;
  updatedAt: number;
}

export interface SyncPayload {
  version: 1;
  progress: Record<string, CardProgress>;
  customDecks: Record<string, CustomDeckRecord>;
  deckSettings: Record<string, DeckSettings>;
  /** Clé: YYYY-MM-DD (local) -> deckId -> stats */
  dailyStats: Record<string, Record<string, DailyDeckStats>>;
  preferences: UserPreferences;
  updatedAt: number;
}

export interface DeckCounts {
  newDue: number;
  learningDue: number;
  reviewDue: number;
  totalDue: number;
  mastered: number;
  total: number;
  newStudiedToday: number;
  newLimitToday: number;
}

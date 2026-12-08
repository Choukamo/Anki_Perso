import type { Deck } from '@/types/anki';
import europeFlags from './europe-flags.json';
import europeMapLocate from './europe-map-locate.json';

export const BUILT_IN_DECKS: Deck[] = [
  europeFlags as Deck,
  europeMapLocate as Deck,
];

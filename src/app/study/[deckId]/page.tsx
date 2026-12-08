'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  Flag as FlagIcon,
  RotateCcw,
  Undo2,
  XCircle,
} from 'lucide-react';
import { AuthGuard } from '@/components/AuthGuard';
import { EuropeMap } from '@/components/EuropeMap';
import { FlagView } from '@/components/FlagView';
import { useAnki } from '@/context/AnkiContext';
import {
  buildStudyQueue,
  createInitialProgress,
  getRatingPreviews,
  reviewCard,
  spaceSiblings,
} from '@/lib/srs';
import type { Card, CardProgress, Deck, Rating } from '@/types/anki';

interface UndoEntry {
  cardId: string;
  queueSnapshot: string[];
  previousProgress: CardProgress | undefined;
  previousWasNew: boolean;
  previousWasReview: boolean;
}

function buildInitialSessionQueue(
  deck: Deck,
  practiceMode: boolean,
  progressMap: Record<string, CardProgress>,
  dailyStats: ReturnType<typeof useAnki>['store']['dailyStats'],
  deckSettings: ReturnType<typeof useAnki>['store']['deckSettings'],
  defaultNewPerDay: number
): string[] {
  if (practiceMode) {
    const cardById = new Map<string, Card>();
    const shuffled: string[] = [];
    for (const c of deck.cards) {
      cardById.set(c.id, c);
      shuffled.push(c.id);
    }
    for (let i = shuffled.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return spaceSiblings(shuffled, cardById, 3);
  }
  return buildStudyQueue(
    deck,
    progressMap,
    dailyStats,
    deckSettings,
    defaultNewPerDay,
    Date.now(),
    0
  );
}

function StudySession({ deck, practiceMode }: { deck: Deck; practiceMode: boolean }) {
  const { store, recordCardReview, undoCardReview } = useAnki();

  const [queue, setQueue] = useState<string[]>(() =>
    buildInitialSessionQueue(
      deck,
      practiceMode,
      store.progress,
      store.dailyStats,
      store.deckSettings,
      store.preferences.defaultNewPerDay
    )
  );
  const [cardTurn, setCardTurn] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [showFlagHint, setShowFlagHint] = useState(false);
  const [guessedRegion, setGuessedRegion] = useState<{ code: string; name: string } | null>(null);
  const [extraNewAllowance, setExtraNewAllowance] = useState(0);
  const [completedCount, setCompletedCount] = useState(0);
  const [goodCount, setGoodCount] = useState(0);
  const [undoStack, setUndoStack] = useState<UndoEntry[]>([]);
  const [expandedBackMap, setExpandedBackMap] = useState(false);
  const [now, setNow] = useState<number>(() => Date.now());

  const cardMap = useMemo(() => {
    const map = new Map<string, Card>();
    for (const c of deck.cards) map.set(c.id, c);
    return map;
  }, [deck]);

  const currentCardId = queue[0];
  const currentCard = currentCardId ? cardMap.get(currentCardId) : undefined;

  const currentProgress = useMemo(() => {
    if (!currentCardId) return undefined;
    return store.progress[currentCardId] ?? createInitialProgress(currentCardId);
  }, [currentCardId, store.progress]);

  const previews = useMemo(() => {
    if (!currentProgress) return null;
    return getRatingPreviews(currentProgress);
  }, [currentProgress]);

  const handleReveal = useCallback(() => {
    setRevealed(true);
  }, []);

  const handleMapSelect = useCallback((code: string, name: string) => {
    setGuessedRegion({ code, name });
    setRevealed(true);
  }, []);

  const handleRate = useCallback(
    (rating: Rating) => {
      if (!currentCard || !revealed) return;

      const rest = queue.slice(1);
      let nextQueue = rest;

      if (practiceMode) {
        if (rating === 1) {
          const insertAt = Math.min(rest.length, 3);
          nextQueue = [...rest.slice(0, insertAt), currentCard.id, ...rest.slice(insertAt)];
        }
        setCompletedCount((c) => c + 1);
        if (rating >= 3) setGoodCount((g) => g + 1);
        setQueue(nextQueue);
        setCardTurn((t) => t + 1);
        setRevealed(false);
        setShowFlagHint(false);
        setGuessedRegion(null);
        setExpandedBackMap(false);
        return;
      }

      const prevProg = store.progress[currentCard.id];
      const baseProg = prevProg ?? createInitialProgress(currentCard.id);
      const predictedNext = reviewCard(baseProg, rating);

      const { previousProgress, previousWasNew, previousWasReview } = recordCardReview(
        deck.id,
        currentCard.id,
        rating
      );

      setUndoStack((prev) => [
        ...prev.slice(-19),
        {
          cardId: currentCard.id,
          queueSnapshot: queue,
          previousProgress,
          previousWasNew,
          previousWasReview,
        },
      ]);

      // Keep cards still in learning/relearning inside this study session
      if (predictedNext.state === 'learning' || predictedNext.state === 'relearning') {
        const offset = rating === 1 ? 2 : rating === 2 ? 5 : 6;
        const insertAt = Math.min(rest.length, offset);
        nextQueue = [...rest.slice(0, insertAt), currentCard.id, ...rest.slice(insertAt)];
      } else {
        setCompletedCount((c) => c + 1);
        if (rating >= 3) setGoodCount((g) => g + 1);
      }

      setNow(Date.now());
      setQueue(nextQueue);
      setCardTurn((t) => t + 1);
      setRevealed(false);
      setShowFlagHint(false);
      setGuessedRegion(null);
      setExpandedBackMap(false);
    },
    [currentCard, deck.id, practiceMode, queue, recordCardReview, revealed, store.progress]
  );

  const handleUndo = useCallback(() => {
    if (practiceMode || undoStack.length === 0) return;
    const last = undoStack[undoStack.length - 1];
    undoCardReview(
      deck.id,
      last.cardId,
      last.previousProgress,
      last.previousWasNew,
      last.previousWasReview
    );
    setNow(Date.now());
    setQueue(last.queueSnapshot);
    setUndoStack((prev) => prev.slice(0, -1));
    setCardTurn((t) => t + 1);
    setRevealed(false);
    setShowFlagHint(false);
    setGuessedRegion(null);
    setExpandedBackMap(false);
  }, [deck.id, practiceMode, undoCardReview, undoStack]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return;
      }
      if (!currentCard) return;

      if (!revealed) {
        if (e.code === 'Space' || e.key === 'Enter') {
          e.preventDefault();
          handleReveal();
        }
      } else {
        if (e.key === '1') handleRate(1);
        else if (e.key === '2') handleRate(2);
        else if (e.key === '3') handleRate(3);
        else if (e.key === '4') handleRate(4);
      }

      if (e.key.toLowerCase() === 'z' && !e.shiftKey) {
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault();
        }
        handleUndo();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentCard, handleRate, handleReveal, handleUndo, revealed]);

  const remainingExtraEligible = useMemo(() => {
    return deck.cards.filter((c) => {
      const p = store.progress[c.id];
      return !p || p.state === 'new' || (p.state === 'review' && p.due <= now);
    }).length;
  }, [deck.cards, now, store.progress]);

  const handleLoadExtraCards = () => {
    const currentNow = Date.now();
    setNow(currentNow);
    const nextExtra = extraNewAllowance + 10;
    setExtraNewAllowance(nextExtra);
    const more = buildStudyQueue(
      deck,
      store.progress,
      store.dailyStats,
      store.deckSettings,
      store.preferences.defaultNewPerDay,
      currentNow,
      nextExtra
    );
    setQueue(more);
    setCardTurn((t) => t + 1);
  };

  const totalSession = completedCount + queue.length;
  const progressPct = totalSession > 0 ? Math.round((completedCount / totalSession) * 100) : 100;

  const isMapLocate = currentCard?.type === 'map-locate';
  const targetRegionCode = currentCard?.front.regionCode || currentCard?.back.regionCode;
  const isGuessCorrect =
    Boolean(guessedRegion && targetRegionCode && guessedRegion.code === targetRegionCode);

  return (
    <main className="study-page">
      <div className="study-topbar">
        <div className="study-topbar-left">
          <Link href="/" className="icon-btn" aria-label="Retour aux paquets" title="Retour">
            <ArrowLeft size={18} />
          </Link>
          <span className="study-deck-name">{deck.title}</span>
          {practiceMode && <span className="status-badge learning">Révision libre</span>}
        </div>

        <div className="row-gap">
          {!practiceMode && undoStack.length > 0 && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={handleUndo}
              title="Annuler la dernière carte (Z)"
            >
              <Undo2 size={15} />
              Annuler
            </button>
          )}
          <div className="study-queue-pills" aria-label="Cartes restantes">
            <span style={{ color: 'var(--accent)' }}>{queue.length}</span>
            <span style={{ color: 'var(--text-subtle)', fontWeight: 500 }}>rest.</span>
          </div>
        </div>
      </div>

      <div className="study-progress-line" aria-hidden="true">
        <div className="study-progress-line-fill" style={{ width: `${progressPct}%` }} />
      </div>

      {!currentCard ? (
        <div className="flashcard-stage">
          <section className="flashcard" style={{ textAlign: 'center', padding: '36px 24px' }}>
            <div className="deck-icon-box" style={{ width: 52, height: 52 }}>
              <CheckCircle2 size={26} />
            </div>
            <div>
              <h1 className="hero-title" style={{ fontSize: '1.5rem' }}>
                {completedCount > 0 ? 'Session terminée !' : 'Tout est à jour pour aujourd’hui'}
              </h1>
              <p className="hero-sub">
                {completedCount > 0
                  ? `Tu as complété ${completedCount} carte${completedCount > 1 ? 's' : ''} (${Math.round(
                      (goodCount / Math.max(1, completedCount)) * 100
                    )}% de réussite).`
                  : 'Aucune carte n’est due pour le moment dans ce paquet.'}
              </p>
            </div>

            <div className="row-gap" style={{ justifyContent: 'center', marginTop: 6 }}>
              {!practiceMode && remainingExtraEligible > 0 && (
                <button type="button" className="btn btn-primary" onClick={handleLoadExtraCards}>
                  +10 cartes supplémentaires aujourd’hui
                </button>
              )}
              <Link href={`/study/${deck.id}?mode=practice`} className="btn btn-secondary">
                <RotateCcw size={16} />
                Révision libre
              </Link>
              <Link href="/" className="btn btn-ghost">
                Retour aux paquets
              </Link>
            </div>
          </section>
        </div>
      ) : (
        <>
          <div className="flashcard-stage">
            <section
              key={`${currentCard.id}-${cardTurn}`}
              className={`flashcard ${!revealed && !isMapLocate ? 'flashcard-clickable' : ''}`}
              onClick={() => {
                if (!revealed && !isMapLocate) handleReveal();
              }}
            >
              {/* RECTO */}
              {currentCard.type === 'flag' && currentCard.front.flagCode && (
                <>
                  <span className="card-kicker">Drapeau</span>
                  <FlagView
                    code={currentCard.front.flagCode}
                    label={revealed ? currentCard.back.title : 'Pays à identifier'}
                    size="lg"
                  />
                  {!revealed && (
                    <p className="card-subtitle">Quel est ce pays et sa capitale ?</p>
                  )}
                </>
              )}

              {currentCard.type === 'map-locate' && (
                <>
                  <div className="map-locate-header">
                    <div>
                      <span className="card-kicker">Localiser sur la carte</span>
                      <h1 className="card-question-text" style={{ textAlign: 'left', marginTop: 2 }}>
                        {currentCard.front.text}
                      </h1>
                      {!revealed && (
                        <p className="map-pinch-hint">
                          Zoom : deux doigts, molette ou +/−
                        </p>
                      )}
                    </div>

                    {currentCard.front.flagCode && !revealed && (
                      <div className="map-hint-row">
                        {showFlagHint ? (
                          <FlagView code={currentCard.front.flagCode} size="sm" />
                        ) : (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => setShowFlagHint(true)}
                          >
                            <FlagIcon size={14} />
                            Indice drapeau
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {revealed && (
                    <div
                      className={`map-feedback-banner ${isGuessCorrect ? 'correct' : 'wrong'}`}
                      role="status"
                    >
                      {isGuessCorrect ? (
                        <>
                          <CheckCircle2 size={18} />
                          Bien vu ! C’est exactement là.
                        </>
                      ) : guessedRegion ? (
                        <>
                          <XCircle size={18} />
                          Tu as cliqué sur {guessedRegion.name} — la cible est en vert.
                        </>
                      ) : (
                        <>
                          <Eye size={18} />
                          Position révélée en vert sur la carte.
                        </>
                      )}
                    </div>
                  )}

                  <EuropeMap
                    mode="locate"
                    interactive={!revealed}
                    targetCode={targetRegionCode}
                    guessedCode={guessedRegion?.code ?? null}
                    onSelectRegion={handleMapSelect}
                  />
                </>
              )}

              {currentCard.type === 'map-identify' && (
                <>
                  <span className="card-kicker">Identifier le territoire</span>
                  <EuropeMap mode="highlight" targetCode={currentCard.front.regionCode} />
                  {!revealed && (
                    <p className="card-subtitle">Quel est ce pays et sa capitale ?</p>
                  )}
                </>
              )}

              {currentCard.type === 'basic' && (
                <>
                  <span className="card-kicker">Question</span>
                  <h1 className="card-question-text">{currentCard.front.text}</h1>
                  {currentCard.front.subtitle && (
                    <p className="card-subtitle">{currentCard.front.subtitle}</p>
                  )}
                </>
              )}

              {/* VERSO */}
              {revealed && (
                <>
                  <div className="card-divider" />
                  <div className="card-answer-block">
                    {currentCard.back.flagCode && currentCard.type !== 'flag' && (
                      <div style={{ marginBottom: 4 }}>
                        <FlagView
                          code={currentCard.back.flagCode}
                          label={currentCard.back.title}
                          size="md"
                        />
                      </div>
                    )}
                    <h2 className="card-answer-title">
                      {currentCard.back.title || currentCard.back.text}
                    </h2>
                    {currentCard.back.subtitle && (
                      <p className="card-answer-capital">
                        {currentCard.type === 'flag' ||
                        currentCard.type === 'map-locate' ||
                        currentCard.type === 'map-identify'
                          ? `Capitale : ${currentCard.back.subtitle}`
                          : currentCard.back.subtitle}
                      </p>
                    )}
                    {currentCard.back.note && (
                      <p className="card-answer-note">{currentCard.back.note}</p>
                    )}

                    {currentCard.type === 'flag' &&
                      currentCard.back.mapId === 'europe' &&
                      currentCard.back.regionCode && (
                        <div className="card-back-map-wrap">
                          <div
                            className="row-between"
                            style={{
                              marginBottom: 6,
                              fontSize: '0.8rem',
                              color: 'var(--text-subtle)',
                            }}
                          >
                            <span>Situation en Europe · Zoom molette ou doigts</span>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={(e) => {
                                e.stopPropagation();
                                setExpandedBackMap((v) => !v);
                              }}
                              style={{ minHeight: 28, padding: '0 8px', fontSize: '0.78rem' }}
                            >
                              {expandedBackMap ? 'Réduire' : 'Agrandir'}
                            </button>
                          </div>
                          <div
                            style={
                              expandedBackMap ? undefined : { maxWidth: 320, margin: '0 auto' }
                            }
                          >
                            <EuropeMap
                              mode="highlight"
                              targetCode={currentCard.back.regionCode}
                              compact={!expandedBackMap}
                            />
                          </div>
                        </div>
                      )}
                  </div>
                </>
              )}
            </section>
          </div>

          <footer className="study-footer">
            {!revealed ? (
              <button type="button" className="btn btn-primary reveal-btn" onClick={handleReveal}>
                {isMapLocate ? 'Je ne sais pas · Révéler' : 'Afficher la réponse'}
              </button>
            ) : (
              <div>
                <div className="rating-grid" role="group" aria-label="Évaluer votre mémorisation">
                  <button
                    type="button"
                    className="rating-btn"
                    data-rating="1"
                    onClick={() => handleRate(1)}
                  >
                    <span className="rating-label">À revoir</span>
                    <span className="rating-interval">
                      {practiceMode ? 'Revoir' : previews?.[1]}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="rating-btn"
                    data-rating="2"
                    onClick={() => handleRate(2)}
                  >
                    <span className="rating-label">Difficile</span>
                    <span className="rating-interval">
                      {practiceMode ? 'Suivante' : previews?.[2]}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="rating-btn"
                    data-rating="3"
                    onClick={() => handleRate(3)}
                  >
                    <span className="rating-label">Bien</span>
                    <span className="rating-interval">
                      {practiceMode ? 'Suivante' : previews?.[3]}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="rating-btn"
                    data-rating="4"
                    onClick={() => handleRate(4)}
                  >
                    <span className="rating-label">Facile</span>
                    <span className="rating-interval">
                      {practiceMode ? 'Suivante' : previews?.[4]}
                    </span>
                  </button>
                </div>
                <div className="keyboard-hint" aria-hidden="true">
                  <span>
                    <span className="kbd">Espace</span> Révéler
                  </span>
                  <span>
                    <span className="kbd">1</span>–<span className="kbd">4</span> Évaluer
                  </span>
                  <span>
                    <span className="kbd">Z</span> Annuler
                  </span>
                </div>
              </div>
            )}
          </footer>
        </>
      )}
    </main>
  );
}

function StudyContent() {
  const params = useParams<{ deckId: string }>();
  const searchParams = useSearchParams();
  const deckId = params.deckId;
  const practiceMode = searchParams.get('mode') === 'practice';

  const { decks } = useAnki();
  const deck = useMemo(() => decks.find((d) => d.id === deckId), [deckId, decks]);

  if (!deck) {
    return (
      <main className="page-container">
        <div className="surface-panel" style={{ textAlign: 'center', padding: 32 }}>
          <h1 className="modal-title">Paquet introuvable</h1>
          <p className="hero-sub">Ce paquet n’existe plus ou n’a pas encore été importé.</p>
          <div style={{ marginTop: 18 }}>
            <Link href="/" className="btn btn-primary">
              Retour à l’accueil
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return (
    <StudySession
      key={`${deck.id}:${practiceMode ? 'practice' : 'srs'}`}
      deck={deck}
      practiceMode={practiceMode}
    />
  );
}

export default function StudyPage() {
  return (
    <AuthGuard>
      <Suspense
        fallback={
          <main className="page-container">
            <p style={{ color: 'var(--text-muted)' }}>Préparation de la session…</p>
          </main>
        }
      >
        <StudyContent />
      </Suspense>
    </AuthGuard>
  );
}

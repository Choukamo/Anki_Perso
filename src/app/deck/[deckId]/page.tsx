'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Download,
  Play,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import { AuthGuard } from '@/components/AuthGuard';
import { FlagView } from '@/components/FlagView';
import { useAnki } from '@/context/AnkiContext';
import { formatIntervalDuration, getDeckCounts } from '@/lib/srs';
import type { CardProgress } from '@/types/anki';

type CardFilter = 'all' | 'new' | 'learning' | 'due' | 'mastered';
type CardTypeFilter = 'all' | 'flag' | 'map-locate';

function getCardTypeLabel(type: string): string {
  switch (type) {
    case 'flag':
      return 'Drapeau';
    case 'map-locate':
      return 'Carte';
    case 'map-identify':
      return 'Territoire';
    default:
      return 'Carte';
  }
}

function getCardStatusInfo(prog: CardProgress | undefined, now: number): {
  label: string;
  tone: 'new' | 'learning' | 'review' | 'mastered';
} {
  if (!prog || prog.state === 'new') {
    return { label: 'Nouvelle', tone: 'new' };
  }
  if (prog.state === 'learning' || prog.state === 'relearning') {
    return { label: 'En cours', tone: 'learning' };
  }
  if (prog.interval >= 21) {
    return { label: `Maîtrisée · ${prog.interval} j`, tone: 'mastered' };
  }
  if (prog.due <= now) {
    return { label: 'À réviser', tone: 'review' };
  }
  return {
    label: `Dans ${formatIntervalDuration(prog.due - now)}`,
    tone: 'review',
  };
}

export default function DeckDetailPage() {
  const params = useParams<{ deckId: string }>();
  const router = useRouter();
  const deckId = params.deckId;

  const {
    decks,
    builtInIds,
    store,
    setDeckNewPerDay,
    resetDeckProgress,
    addCardToCustomDeck,
    deleteCustomDeck,
  } = useAnki();

  const deck = useMemo(() => decks.find((d) => d.id === deckId), [deckId, decks]);
  const isCustom = Boolean(deck && !builtInIds.has(deck.id));

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<CardFilter>('all');
  const [typeFilter, setTypeFilter] = useState<CardTypeFilter>('all');
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Quick add card form for custom decks
  const [showAddForm, setShowAddForm] = useState(false);
  const [newFront, setNewFront] = useState('');
  const [newBackTitle, setNewBackTitle] = useState('');
  const [newBackSub, setNewBackSub] = useState('');

  const [now, setNow] = useState<number>(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

  const hasMixedTypes = useMemo(() => {
    if (!deck) return false;
    const types = new Set(deck.cards.map((c) => c.type));
    return types.has('flag') && types.has('map-locate');
  }, [deck]);

  const counts = useMemo(() => {
    if (!deck) return null;
    return getDeckCounts(
      deck,
      store.progress,
      store.dailyStats,
      store.deckSettings,
      store.preferences.defaultNewPerDay,
      now
    );
  }, [deck, now, store.dailyStats, store.deckSettings, store.preferences.defaultNewPerDay, store.progress]);

  const filteredCards = useMemo(() => {
    if (!deck) return [];
    const q = query.trim().toLowerCase();
    return deck.cards.filter((card) => {
      if (typeFilter !== 'all' && card.type !== typeFilter) return false;
      const prog = store.progress[card.id];
      if (filter === 'new' && prog && prog.state !== 'new') return false;
      if (
        filter === 'learning' &&
        (!prog || (prog.state !== 'learning' && prog.state !== 'relearning'))
      ) {
        return false;
      }
      if (filter === 'due' && (!prog || prog.state !== 'review' || prog.due > now)) {
        return false;
      }
      if (filter === 'mastered' && (!prog || prog.state !== 'review' || prog.interval < 21)) {
        return false;
      }

      if (!q) return true;
      const haystack = [
        card.front.text,
        card.front.subtitle,
        card.back.title,
        card.back.subtitle,
        ...(card.tags || []),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [deck, filter, now, query, store.progress, typeFilter]);

  if (!deck || !counts) {
    return (
      <AuthGuard>
        <main className="page-container">
          <div className="surface-panel" style={{ textAlign: 'center', padding: 32 }}>
            <h1 className="modal-title">Paquet introuvable</h1>
            <div style={{ marginTop: 16 }}>
              <Link href="/" className="btn btn-primary">
                Retour aux paquets
              </Link>
            </div>
          </div>
        </main>
      </AuthGuard>
    );
  }

  const handleExportDeck = () => {
    const blob = new Blob([JSON.stringify(deck, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${deck.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleAddCard = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFront.trim() || !newBackTitle.trim()) return;
    addCardToCustomDeck(deck.id, {
      id: `${deck.id}-${Date.now().toString(36)}`,
      type: 'basic',
      front: { text: newFront.trim() },
      back: {
        title: newBackTitle.trim(),
        ...(newBackSub.trim() ? { subtitle: newBackSub.trim() } : {}),
      },
    });
    setNewFront('');
    setNewBackTitle('');
    setNewBackSub('');
    setShowAddForm(false);
  };

  const currentLimit =
    store.deckSettings[deck.id]?.newPerDay ??
    deck.newPerDay ??
    store.preferences.defaultNewPerDay;

  return (
    <AuthGuard>
      <main className="page-container">
        <div style={{ marginBottom: 16 }}>
          <Link href="/" className="btn btn-ghost btn-sm" style={{ paddingLeft: 6 }}>
            <ArrowLeft size={16} />
            Tous les paquets
          </Link>
        </div>

        <section className="surface-panel" style={{ marginBottom: 20 }}>
          <div className="row-between" style={{ alignItems: 'flex-start' }}>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div className="deck-category-tag" style={{ marginBottom: 4 }}>
                {deck.category} {isCustom ? '· Perso' : ''}
              </div>
              <h1 className="hero-title" style={{ fontSize: '1.6rem' }}>
                {deck.title}
              </h1>
              <p className="hero-sub">{deck.description}</p>
            </div>

            <div className="row-gap">
              <Link
                href={counts.totalDue > 0 ? `/study/${deck.id}` : `/study/${deck.id}?mode=practice`}
                className="btn btn-primary"
              >
                <Play size={16} />
                {counts.totalDue > 0 ? `Étudier (${counts.totalDue})` : 'Révision libre'}
              </Link>
              {counts.totalDue > 0 && (
                <Link href={`/study/${deck.id}?mode=practice`} className="btn btn-secondary">
                  Révision libre
                </Link>
              )}
            </div>
          </div>

          <div
            className="row-between"
            style={{
              marginTop: 18,
              paddingTop: 16,
              borderTop: '1px solid var(--border)',
            }}
          >
            <div className="row-gap">
              <label
                htmlFor="deck-new-limit"
                style={{ fontSize: '0.86rem', color: 'var(--text-muted)' }}
              >
                Nouvelles cartes / jour :
              </label>
              <input
                id="deck-new-limit"
                type="number"
                min={1}
                max={200}
                className="input"
                style={{ width: 82, padding: '6px 10px' }}
                value={currentLimit}
                onChange={(e) => {
                  const val = Number.parseInt(e.target.value, 10);
                  if (Number.isFinite(val)) setDeckNewPerDay(deck.id, val);
                }}
              />
            </div>

            <div className="row-gap">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleExportDeck}
              >
                <Download size={14} />
                Exporter JSON
              </button>

              {!confirmReset ? (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setConfirmReset(true)}
                >
                  <RotateCcw size={14} />
                  Réinitialiser
                </button>
              ) : (
                <div className="row-gap">
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => {
                      resetDeckProgress(deck.id);
                      setConfirmReset(false);
                    }}
                  >
                    Confirmer la remise à zéro
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setConfirmReset(false)}
                  >
                    Annuler
                  </button>
                </div>
              )}

              {isCustom &&
                (!confirmDelete ? (
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => setConfirmDelete(true)}
                  >
                    <Trash2 size={14} />
                    Supprimer
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => {
                      deleteCustomDeck(deck.id);
                      router.push('/');
                    }}
                  >
                    Confirmer suppression
                  </button>
                ))}
            </div>
          </div>
        </section>

        {isCustom && (
          <div style={{ marginBottom: 16 }}>
            {!showAddForm ? (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setShowAddForm(true)}
              >
                <Plus size={15} />
                Ajouter une carte manuellement
              </button>
            ) : (
              <form className="surface-panel" onSubmit={handleAddCard}>
                <h2 className="modal-title" style={{ fontSize: '1.05rem', marginBottom: 12 }}>
                  Nouvelle carte
                </h2>
                <div className="row-gap" style={{ alignItems: 'stretch' }}>
                  <input
                    type="text"
                    className="input"
                    placeholder="Recto (question / mot)"
                    value={newFront}
                    onChange={(e) => setNewFront(e.target.value)}
                    required
                    style={{ flex: 1, minWidth: 200 }}
                  />
                  <input
                    type="text"
                    className="input"
                    placeholder="Verso (réponse)"
                    value={newBackTitle}
                    onChange={(e) => setNewBackTitle(e.target.value)}
                    required
                    style={{ flex: 1, minWidth: 200 }}
                  />
                  <input
                    type="text"
                    className="input"
                    placeholder="Précision (optionnel)"
                    value={newBackSub}
                    onChange={(e) => setNewBackSub(e.target.value)}
                    style={{ flex: 1, minWidth: 180 }}
                  />
                </div>
                <div className="row-gap" style={{ marginTop: 12, justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setShowAddForm(false)}
                  >
                    Annuler
                  </button>
                  <button type="submit" className="btn btn-primary btn-sm">
                    Ajouter
                  </button>
                </div>
              </form>
            )}
          </div>
        )}

        <div className="row-between" style={{ marginBottom: 14 }}>
          <div style={{ position: 'relative', flex: '1 1 240px', maxWidth: 360 }}>
            <Search
              size={16}
              style={{
                position: 'absolute',
                left: 12,
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-subtle)',
                pointerEvents: 'none',
              }}
            />
            <input
              type="search"
              className="input"
              placeholder="Rechercher un pays, une capitale, un mot…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              style={{ paddingLeft: 36 }}
            />
          </div>

          <div className="row-gap" style={{ flexWrap: 'wrap' }}>
            {hasMixedTypes && (
              <div className="category-tabs" style={{ margin: 0 }} aria-label="Filtrer par compétence">
                {(
                  [
                    ['all', 'Toutes compétences'],
                    ['flag', 'Drapeaux'],
                    ['map-locate', 'Carte'],
                  ] as [CardTypeFilter, string][]
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className="tab-chip"
                    data-active={typeFilter === key}
                    onClick={() => setTypeFilter(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            <div className="category-tabs" style={{ margin: 0 }}>
              {(
                [
                  ['all', `Toutes (${deck.cards.length})`],
                  ['new', 'Nouvelles'],
                  ['learning', 'En cours'],
                  ['due', 'À réviser'],
                  ['mastered', 'Maîtrisées'],
                ] as [CardFilter, string][]
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className="tab-chip"
                  data-active={filter === key}
                  onClick={() => setFilter(key)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <section className="card-browser-list" aria-label="Cartes du paquet">
          {filteredCards.map((card) => {
            const flagCode = card.front.flagCode || card.back.flagCode;
            const status = getCardStatusInfo(store.progress[card.id], now);
            const title = card.back.title || card.front.text || card.id;
            const subtitle =
              card.type === 'basic'
                ? `${card.front.text || ''} → ${card.back.subtitle || ''}`
                : card.back.subtitle
                ? `Capitale : ${card.back.subtitle}`
                : '';

            return (
              <div key={card.id} className="card-browser-row">
                <div className="card-browser-main">
                  {flagCode && <FlagView code={flagCode} label={title} size="sm" />}
                  <div className="card-browser-text">
                    <div className="card-browser-title">{title}</div>
                    {subtitle && <div className="card-browser-sub">{subtitle}</div>}
                  </div>
                </div>
                <div className="row-gap" style={{ gap: 8, flexShrink: 0 }}>
                  {hasMixedTypes && (
                    <span className="type-chip">{getCardTypeLabel(card.type)}</span>
                  )}
                  <span className={`status-badge ${status.tone}`}>{status.label}</span>
                </div>
              </div>
            );
          })}
          {filteredCards.length === 0 && (
            <div className="surface-panel" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
              Aucune carte ne correspond à ce filtre.
            </div>
          )}
        </section>
      </main>
    </AuthGuard>
  );
}

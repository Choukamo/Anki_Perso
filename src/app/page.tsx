'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  BookOpen,
  Brain,
  Code2,
  Flag,
  FolderOpen,
  Globe,
  Map as MapIcon,
  Plus,
  Sparkles,
} from 'lucide-react';
import { AuthGuard } from '@/components/AuthGuard';
import { ImportDeckModal } from '@/components/ImportDeckModal';
import { useAnki } from '@/context/AnkiContext';
import { getDeckCounts } from '@/lib/srs';
import { computeStreak, getTodayReviewedCount } from '@/lib/sync-merge';

function DeckIcon({ icon }: { icon?: string }) {
  switch (icon) {
    case 'flag':
      return <Flag size={20} />;
    case 'map':
      return <MapIcon size={20} />;
    case 'globe':
      return <Globe size={20} />;
    case 'book':
      return <BookOpen size={20} />;
    case 'code':
      return <Code2 size={20} />;
    case 'brain':
      return <Brain size={20} />;
    default:
      return <Sparkles size={20} />;
  }
}

export default function HomePage() {
  const { store, decks, builtInIds } = useAnki();
  const [selectedCategory, setSelectedCategory] = useState<string>('Toutes');
  const [importOpen, setImportOpen] = useState(false);
  const [now, setNow] = useState<number>(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

  const deckEntries = useMemo(() => {
    return decks.map((deck) => ({
      deck,
      isCustom: !builtInIds.has(deck.id),
      counts: getDeckCounts(
        deck,
        store.progress,
        store.dailyStats,
        store.deckSettings,
        store.preferences.defaultNewPerDay,
        now
      ),
    }));
  }, [builtInIds, decks, now, store.dailyStats, store.deckSettings, store.preferences.defaultNewPerDay, store.progress]);

  const categories = useMemo(() => {
    const unique = Array.from(new Set(decks.map((d) => d.category)));
    return ['Toutes', ...unique];
  }, [decks]);

  const filteredDecks = useMemo(() => {
    if (selectedCategory === 'Toutes') return deckEntries;
    return deckEntries.filter((item) => item.deck.category === selectedCategory);
  }, [deckEntries, selectedCategory]);

  const totalDue = useMemo(
    () => deckEntries.reduce((sum, item) => sum + item.counts.totalDue, 0),
    [deckEntries]
  );
  const reviewedToday = useMemo(
    () => getTodayReviewedCount(store.dailyStats, now),
    [now, store.dailyStats]
  );
  const streak = useMemo(
    () => computeStreak(store.dailyStats, now),
    [now, store.dailyStats]
  );

  return (
    <AuthGuard>
      <main className="page-container">
        <div className="hero-row">
          <div>
            <h1 className="hero-title">Tes paquets de révision</h1>
            <p className="hero-sub">
              Mémorisation espacée active sur téléphone et ordinateur.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setImportOpen(true)}
          >
            <Plus size={18} />
            Ajouter un paquet (IA / JSON)
          </button>
        </div>

        <div className="summary-strip" aria-label="Résumé du jour">
          <div className="summary-stat">
            <span className="summary-value accent">{totalDue}</span>
            <span className="summary-label">à réviser aujourd’hui</span>
          </div>
          <div className="summary-stat">
            <span className="summary-value">{reviewedToday}</span>
            <span className="summary-label">
              carte{reviewedToday > 1 ? 's' : ''} vue{reviewedToday > 1 ? 's' : ''} aujourd’hui
            </span>
          </div>
          <div className="summary-stat">
            <span className="summary-value">{streak}</span>
            <span className="summary-label">
              jour{streak > 1 ? 's' : ''} de série
            </span>
          </div>
        </div>

        {categories.length > 2 && (
          <div className="category-tabs" role="tablist" aria-label="Filtrer par catégorie">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={selectedCategory === cat}
                data-active={selectedCategory === cat}
                className="tab-chip"
                onClick={() => setSelectedCategory(cat)}
              >
                {cat}
              </button>
            ))}
          </div>
        )}

        <section className="decks-grid" aria-label="Liste des paquets">
          {filteredDecks.map(({ deck, isCustom, counts }) => {
            const masteryPct =
              counts.total > 0 ? Math.round((counts.mastered / counts.total) * 100) : 0;
            const studyHref =
              counts.totalDue > 0
                ? `/study/${deck.id}`
                : `/study/${deck.id}?mode=practice`;

            return (
              <article key={deck.id} className="deck-card">
                <div>
                  <div className="deck-card-top">
                    <div style={{ minWidth: 0 }}>
                      <div className="deck-meta">
                        <span className="deck-category-tag">{deck.category}</span>
                        {isCustom && (
                          <span className="deck-category-tag" style={{ color: 'var(--accent)' }}>
                            · Perso
                          </span>
                        )}
                      </div>
                      <h2 className="deck-title">{deck.title}</h2>
                    </div>
                    <div className="deck-icon-box" aria-hidden="true">
                      <DeckIcon icon={deck.icon} />
                    </div>
                  </div>
                  <p className="deck-desc">{deck.description}</p>
                </div>

                <div className="deck-counts-row" aria-label="Cartes dues">
                  <span className="srs-counter new">
                    {counts.newDue} <span className="srs-counter-label">nouvelles</span>
                  </span>
                  <span className="srs-counter learning">
                    {counts.learningDue} <span className="srs-counter-label">en cours</span>
                  </span>
                  <span className="srs-counter review">
                    {counts.reviewDue} <span className="srs-counter-label">à revoir</span>
                  </span>
                </div>

                <div className="deck-progress-wrap">
                  <div className="deck-progress-track">
                    <div
                      className="deck-progress-fill"
                      style={{ width: `${masteryPct}%` }}
                    />
                  </div>
                  <div className="deck-progress-text">
                    <span>
                      {counts.mastered} / {counts.total} maîtrisées
                    </span>
                    <span>{masteryPct}%</span>
                  </div>
                </div>

                <div className="deck-actions-row">
                  <Link href={studyHref} className="btn btn-primary">
                    {counts.totalDue > 0
                      ? `Réviser (${counts.totalDue})`
                      : 'Révision libre'}
                  </Link>
                  <Link
                    href={`/deck/${deck.id}`}
                    className="btn btn-secondary"
                    aria-label={`Parcourir les cartes de ${deck.title}`}
                    title="Parcourir & configurer"
                  >
                    <FolderOpen size={17} />
                    Cartes
                  </Link>
                </div>
              </article>
            );
          })}
        </section>
      </main>

      <ImportDeckModal open={importOpen} onClose={() => setImportOpen(false)} />
    </AuthGuard>
  );
}

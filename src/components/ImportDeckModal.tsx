'use client';

import React, { useMemo, useState } from 'react';
import { Check, Copy, FileUp, X } from 'lucide-react';
import { useAnki } from '@/context/AnkiContext';
import { buildAiPrompt, validateDeckJson } from '@/lib/deck-validator';

interface ImportDeckModalProps {
  open: boolean;
  onClose: () => void;
}

export function ImportDeckModal({ open, onClose }: ImportDeckModalProps) {
  const { importCustomDeck } = useAnki();
  const [tab, setTab] = useState<'import' | 'ai'>('import');
  const [rawJson, setRawJson] = useState('');
  const [topic, setTopic] = useState('');
  const [copied, setCopied] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const validation = useMemo(() => {
    if (!rawJson.trim()) return null;
    return validateDeckJson(rawJson);
  }, [rawJson]);

  if (!open) return null;

  const promptText = buildAiPrompt(topic);

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(promptText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setRawJson(text);
    setSuccessMsg(null);
  };

  const handleImport = () => {
    if (!validation || !validation.ok) return;
    importCustomDeck(validation.deck);
    setSuccessMsg(`Paquet « ${validation.deck.title} » (${validation.deck.cards.length} cartes) ajouté.`);
    setRawJson('');
    setTimeout(() => {
      setSuccessMsg(null);
      onClose();
    }, 900);
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="import-modal-title">
      <div className="modal-panel">
        <div className="modal-header">
          <h2 id="import-modal-title" className="modal-title">
            Ajouter un paquet
          </h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fermer">
            <X size={18} />
          </button>
        </div>

        <div className="tabs-bar" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'import'}
            data-active={tab === 'import'}
            className="tabs-bar-btn"
            onClick={() => setTab('import')}
          >
            Importer un JSON
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'ai'}
            data-active={tab === 'ai'}
            className="tabs-bar-btn"
            onClick={() => setTab('ai')}
          >
            Prompt pour l’IA
          </button>
        </div>

        {tab === 'import' ? (
          <>
            <div className="field-group">
              <div className="row-between">
                <label htmlFor="deck-json-input" className="field-label">
                  Coller le JSON généré par l’IA
                </label>
                <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
                  <FileUp size={15} />
                  Fichier .json
                  <input
                    type="file"
                    accept=".json,application/json"
                    onChange={handleFileUpload}
                    style={{ display: 'none' }}
                  />
                </label>
              </div>
              <textarea
                id="deck-json-input"
                className="textarea"
                placeholder='{\n  "title": "Capitales d’Asie",\n  "category": "Géographie",\n  "cards": [ ... ]\n}'
                value={rawJson}
                onChange={(e) => {
                  setRawJson(e.target.value);
                  setSuccessMsg(null);
                }}
              />
            </div>

            {validation && !validation.ok && (
              <div className="alert-box error" role="alert">
                {validation.errors.map((err, i) => (
                  <div key={i}>• {err}</div>
                ))}
              </div>
            )}

            {validation && validation.ok && (
              <div className="alert-box success">
                <div style={{ fontWeight: 700, marginBottom: 4 }}>
                  Prêt à importer : {validation.deck.title}
                </div>
                <div style={{ fontSize: '0.84rem', opacity: 0.9 }}>
                  Catégorie : {validation.deck.category} · {validation.deck.cards.length} carte
                  {validation.deck.cards.length > 1 ? 's' : ''}
                </div>
              </div>
            )}

            {successMsg && (
              <div className="alert-box success">{successMsg}</div>
            )}

            <div className="row-between" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-ghost" onClick={onClose}>
                Annuler
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={!validation || !validation.ok}
                onClick={handleImport}
              >
                Importer ce paquet
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="hero-sub" style={{ margin: 0 }}>
              Écris le sujet souhaité puis copie ce prompt pour demander à l’IA de te générer un
              paquet prêt à importer (ou à ajouter sur GitHub dans{' '}
              <span className="mono">src/data/decks/</span>).
            </p>

            <div className="field-group">
              <label htmlFor="ai-topic-input" className="field-label">
                Sujet de la catégorie ou du paquet
              </label>
              <input
                id="ai-topic-input"
                type="text"
                className="input"
                placeholder="Ex : Vocabulaire japonais JLPT N5 (25 cartes)"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
              />
            </div>

            <div className="field-group">
              <label htmlFor="ai-prompt-preview" className="field-label">
                Prompt prêt à copier
              </label>
              <textarea
                id="ai-prompt-preview"
                readOnly
                className="textarea"
                value={promptText}
                style={{ minHeight: 200 }}
              />
            </div>

            <div className="row-between" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setTab('import')}>
                Aller à l’import
              </button>
              <button type="button" className="btn btn-primary" onClick={handleCopyPrompt}>
                {copied ? <Check size={16} /> : <Copy size={16} />}
                {copied ? 'Prompt copié !' : 'Copier le prompt'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

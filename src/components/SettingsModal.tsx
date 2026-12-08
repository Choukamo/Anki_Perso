'use client';

import React, { useState } from 'react';
import { Download, Lock, RefreshCw, Upload, X } from 'lucide-react';
import { useAnki } from '@/context/AnkiContext';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
}

export function SettingsModal({ open, onClose }: SettingsModalProps) {
  const {
    store,
    cloudSyncAvailable,
    syncStatus,
    lastSyncedAt,
    requiresPin,
    syncNow,
    setDefaultNewPerDay,
    exportBackupJson,
    importBackupJson,
    logout,
  } = useAnki();

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  if (!open) return null;

  const handleExport = () => {
    const json = exportBackupJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `anki-perso-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setFeedback({ type: 'success', text: 'Sauvegarde JSON téléchargée.' });
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const res = importBackupJson(text);
    if (res.ok) {
      setFeedback({ type: 'success', text: 'Sauvegarde fusionnée avec succès.' });
    } else {
      setFeedback({ type: 'error', text: res.error || 'Import impossible.' });
    }
    e.target.value = '';
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="settings-title">
      <div className="modal-panel">
        <div className="modal-header">
          <h2 id="settings-title" className="modal-title">
            Paramètres & Synchronisation
          </h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fermer">
            <X size={18} />
          </button>
        </div>

        <div className={cloudSyncAvailable ? 'alert-box success' : 'alert-box info'}>
          {cloudSyncAvailable ? (
            <div className="row-between">
              <div>
                <div style={{ fontWeight: 700 }}>Synchronisation cloud active</div>
                <div style={{ fontSize: '0.84rem', opacity: 0.9 }}>
                  {syncStatus === 'syncing'
                    ? 'Synchronisation en cours…'
                    : lastSyncedAt
                    ? `Dernière synchro : ${new Date(lastSyncedAt).toLocaleTimeString('fr-FR')}`
                    : 'Connecté entre téléphone et ordinateur.'}
                </div>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => void syncNow()}
                disabled={syncStatus === 'syncing'}
              >
                <RefreshCw size={14} />
                Synchroniser
              </button>
            </div>
          ) : (
            <div>
              <div style={{ fontWeight: 700, marginBottom: 4 }}>
                Mode local actif (base cloud non branchée)
              </div>
              <div style={{ fontSize: '0.84rem', lineHeight: 1.5 }}>
                Ta progression est sauvegardée sur cet appareil. Pour activer la synchro auto
                téléphone ↔ ordinateur sur Vercel : ajoute une base gratuite{' '}
                <strong>Upstash Redis</strong> dans <em>Vercel → Storage</em> et définis{' '}
                <span className="mono">ANKI_PIN</span> dans les variables d’environnement.
              </div>
            </div>
          )}
        </div>

        <div className="field-group">
          <label htmlFor="default-new-per-day" className="field-label">
            Limite de cartes Anki par jour (par défaut)
          </label>
          <input
            id="default-new-per-day"
            type="number"
            min={1}
            max={200}
            className="input"
            value={store.preferences.defaultNewPerDay}
            onChange={(e) => {
              const val = Number.parseInt(e.target.value, 10);
              if (Number.isFinite(val)) setDefaultNewPerDay(val);
            }}
          />
        </div>

        <div className="field-group">
          <span className="field-label">Sauvegarde manuelle (export / import JSON)</span>
          <div className="row-gap">
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleExport}>
              <Download size={15} />
              Exporter ma progression
            </button>
            <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
              <Upload size={15} />
              Restaurer une sauvegarde
              <input
                type="file"
                accept=".json,application/json"
                onChange={handleImportFile}
                style={{ display: 'none' }}
              />
            </label>
          </div>
        </div>

        {feedback && (
          <div className={`alert-box ${feedback.type === 'success' ? 'success' : 'error'}`}>
            {feedback.text}
          </div>
        )}

        <div className="row-between" style={{ paddingTop: 4 }}>
          {requiresPin ? (
            <button
              type="button"
              className="btn btn-danger btn-sm"
              onClick={() => {
                onClose();
                void logout();
              }}
            >
              <Lock size={14} />
              Verrouiller (PIN)
            </button>
          ) : (
            <span style={{ fontSize: '0.82rem', color: 'var(--text-subtle)' }}>
              Code PIN non défini
            </span>
          )}
          <button type="button" className="btn btn-primary btn-sm" onClick={onClose}>
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
}

'use client';

import React, { useState } from 'react';
import { Lock } from 'lucide-react';
import { useAnki } from '@/context/AnkiContext';

export function PinGate() {
  const { loginWithPin } = useAnki();
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pin.trim() || submitting) return;
    setSubmitting(true);
    setError(null);
    const result = await loginWithPin(pin);
    setSubmitting(false);
    if (!result.ok) {
      setError(result.error || 'Code PIN incorrect.');
      setPin('');
    }
  };

  return (
    <main className="pin-screen">
      <form className="pin-card" onSubmit={handleSubmit}>
        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <div className="deck-icon-box" aria-hidden="true">
            <Lock size={20} />
          </div>
        </div>
        <div>
          <h1 className="modal-title" style={{ fontSize: '1.35rem' }}>
            Anki Perso
          </h1>
          <p className="hero-sub" style={{ marginTop: 6 }}>
            Entre ton code PIN pour accéder à tes cartes et synchroniser ta progression.
          </p>
        </div>

        <div className="field-group">
          <label htmlFor="pin-input" className="field-label" style={{ textAlign: 'left' }}>
            Code PIN
          </label>
          <input
            id="pin-input"
            type="password"
            inputMode="numeric"
            autoComplete="current-password"
            autoFocus
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            placeholder="••••"
            className="input pin-input"
            aria-invalid={Boolean(error)}
          />
        </div>

        {error && (
          <div className="alert-box error" role="alert">
            {error}
          </div>
        )}

        <button
          type="submit"
          className="btn btn-primary"
          disabled={!pin.trim() || submitting}
        >
          {submitting ? 'Vérification…' : 'Déverrouiller'}
        </button>
      </form>
    </main>
  );
}

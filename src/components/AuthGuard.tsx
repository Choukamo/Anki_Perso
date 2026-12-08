'use client';

import React, { useState } from 'react';
import { useAnki } from '@/context/AnkiContext';
import { Header } from './Header';
import { PinGate } from './PinGate';
import { SettingsModal } from './SettingsModal';

export function AuthGuard({ children }: { children: React.ReactNode }) {
  const { authLoading, requiresPin, authenticated } = useAnki();
  const [settingsOpen, setSettingsOpen] = useState(false);

  if (authLoading) {
    return (
      <div className="pin-screen">
        <div style={{ color: 'var(--text-muted)', fontSize: '0.95rem' }}>
          Chargement d’Anki Perso…
        </div>
      </div>
    );
  }

  if (requiresPin && !authenticated) {
    return <PinGate />;
  }

  return (
    <div className="app-shell">
      <Header onOpenSettings={() => setSettingsOpen(true)} />
      {children}
      <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  );
}

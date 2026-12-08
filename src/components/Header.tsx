'use client';

import React from 'react';
import { RefreshCw, Settings, Sun, Moon } from 'lucide-react';
import Link from 'next/link';
import { useAnki, type SyncStatus } from '@/context/AnkiContext';

interface HeaderProps {
  onOpenSettings: () => void;
}

function getSyncLabel(status: SyncStatus, cloudAvailable: boolean): string {
  if (!cloudAvailable && status !== 'syncing') {
    return 'Local';
  }
  switch (status) {
    case 'syncing':
      return 'Synchro…';
    case 'synced':
      return 'Synchronisé';
    case 'offline':
      return 'Hors ligne';
    case 'error':
      return 'Erreur synchro';
    case 'local-only':
      return 'Mode local';
    default:
      return 'Prêt';
  }
}

export function Header({ onOpenSettings }: HeaderProps) {
  const { theme, toggleTheme, syncStatus, cloudSyncAvailable, syncNow } = useAnki();
  const syncLabel = getSyncLabel(syncStatus, cloudSyncAvailable);

  return (
    <header className="site-header">
      <div className="header-inner">
        <Link href="/" className="brand-link" aria-label="Anki Perso — Accueil">
          <svg className="brand-mark" viewBox="0 0 64 64" fill="none" aria-hidden="true">
            <rect width="64" height="64" rx="16" fill="#16181d" />
            <rect
              x="21"
              y="14"
              width="28"
              height="35"
              rx="6"
              transform="rotate(6 35 32)"
              fill="#242832"
              stroke="rgba(255,255,255,0.14)"
              strokeWidth="1.5"
            />
            <rect
              x="14"
              y="15"
              width="28"
              height="35"
              rx="6"
              fill="#181a21"
              stroke="#e2a84b"
              strokeWidth="2.5"
            />
            <path
              d="M28 24.5L30.1 29.8L35.7 30.3L31.4 34L32.7 39.5L28 36.5L23.3 39.5L24.6 34L20.3 30.3L25.9 29.8L28 24.5Z"
              fill="#e2a84b"
            />
          </svg>
          <span>Anki Perso</span>
        </Link>

        <div className="header-actions">
          <button
            type="button"
            className="sync-pill"
            data-status={cloudSyncAvailable ? syncStatus : 'local-only'}
            onClick={() => (cloudSyncAvailable ? void syncNow() : onOpenSettings())}
            title={
              cloudSyncAvailable
                ? 'Cliquer pour synchroniser maintenant'
                : 'Stockage local actif — cliquer pour configurer la synchro Vercel'
            }
          >
            <span className="sync-dot" aria-hidden="true" />
            <span className="sync-label">{syncLabel}</span>
            <RefreshCw
              size={13}
              style={
                syncStatus === 'syncing'
                  ? { animation: 'spin 1s linear infinite' }
                  : undefined
              }
            />
          </button>

          <button
            type="button"
            className="icon-btn"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Passer au thème clair' : 'Passer au thème sombre'}
            title={theme === 'dark' ? 'Thème clair' : 'Thème sombre'}
          >
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>

          <button
            type="button"
            className="icon-btn"
            onClick={onOpenSettings}
            aria-label="Paramètres et sauvegarde"
            title="Paramètres"
          >
            <Settings size={18} />
          </button>
        </div>
      </div>
    </header>
  );
}

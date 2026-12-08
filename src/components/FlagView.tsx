'use client';

import React from 'react';

interface FlagViewProps {
  code: string;
  label?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
}

export function FlagView({ code, label, size = 'lg' }: FlagViewProps) {
  const normalized = code.trim().toLowerCase();
  return (
    <div
      className="flag-frame"
      data-size={size}
      role="img"
      aria-label={label ? `Drapeau : ${label}` : `Drapeau ${normalized.toUpperCase()}`}
    >
      <span className={`fi fi-${normalized}`} />
    </div>
  );
}

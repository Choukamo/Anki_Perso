'use client';

import React, { useMemo, useRef, useState } from 'react';
import { Minus, Plus, RotateCcw } from 'lucide-react';
import rawMap from '@/data/maps/europe-map.json';

interface MapRegion {
  code: string;
  name: string;
  d: string;
  pin: [number, number];
  needsPin: boolean;
  isMicrostate: boolean;
}

interface EuropeMapData {
  id: string;
  viewBox: string;
  width: number;
  height: number;
  contextPaths: string[];
  regions: Record<string, MapRegion>;
}

const mapData = rawMap as unknown as EuropeMapData;

interface EuropeMapProps {
  mode: 'highlight' | 'locate';
  targetCode?: string;
  guessedCode?: string | null;
  interactive?: boolean;
  compact?: boolean;
  onSelectRegion?: (code: string, name: string) => void;
}

export function EuropeMap({
  mode,
  targetCode,
  guessedCode,
  interactive = false,
  compact = false,
  onSelectRegion,
}: EuropeMapProps) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [hoveredCode, setHoveredCode] = useState<string | null>(null);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<{
    active: boolean;
    pointerId: number | null;
    startX: number;
    startY: number;
    origPanX: number;
    origPanY: number;
    moved: number;
  }>({
    active: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    origPanX: 0,
    origPanY: 0,
    moved: 0,
  });

  const regionsList = useMemo(() => Object.values(mapData.regions), []);
  const pinRegions = useMemo(() => regionsList.filter((r) => r.needsPin), [regionsList]);

  const clampPan = (x: number, y: number, z: number) => {
    const maxX = ((mapData.width * z - mapData.width) / 2) + 80;
    const maxY = ((mapData.height * z - mapData.height) / 2) + 60;
    return {
      x: Math.max(-maxX, Math.min(maxX, x)),
      y: Math.max(-maxY, Math.min(maxY, y)),
    };
  };

  const handleZoom = (delta: number) => {
    setZoom((prev) => {
      const next = Math.max(1, Math.min(4.2, Math.round((prev + delta) * 100) / 100));
      setPan((p) => clampPan(p.x, p.y, next));
      return next;
    });
  };

  const handleReset = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (compact && zoom === 1) return;
    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origPanX: pan.x,
      origPanY: pan.y,
      moved: 0,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragRef.current.active || dragRef.current.pointerId !== e.pointerId) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    dragRef.current.moved = Math.hypot(dx, dy);

    if (dragRef.current.moved > 5 && svgRef.current) {
      const rect = svgRef.current.getBoundingClientRect();
      const scaleX = mapData.width / Math.max(1, rect.width);
      const scaleY = mapData.height / Math.max(1, rect.height);
      const nextPan = clampPan(
        dragRef.current.origPanX + dx * scaleX,
        dragRef.current.origPanY + dy * scaleY,
        zoom
      );
      setPan(nextPan);
    }
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  const triggerSelect = (region: MapRegion) => {
    if (!interactive || !onSelectRegion) return;
    if (dragRef.current.moved > 6) return;
    onSelectRegion(region.code, region.name);
  };

  const getRegionState = (code: string): 'target' | 'wrong' | 'highlight' | undefined => {
    if (mode === 'highlight') {
      return code === targetCode ? 'highlight' : undefined;
    }
    if (!interactive && targetCode) {
      if (code === targetCode) return 'target';
      if (guessedCode && code === guessedCode && guessedCode !== targetCode) return 'wrong';
    }
    return undefined;
  };

  const targetRegion = targetCode ? mapData.regions[targetCode] : undefined;
  const guessedRegion = guessedCode ? mapData.regions[guessedCode] : undefined;
  const showCorrectionLine =
    mode === 'locate' &&
    !interactive &&
    targetRegion &&
    guessedRegion &&
    targetRegion.code !== guessedRegion.code;

  const cx = mapData.width / 2;
  const cy = mapData.height / 2;
  const transform = `translate(${cx + pan.x}, ${cy + pan.y}) scale(${zoom}) translate(${-cx}, ${-cy})`;

  return (
    <div
      className={`map-container ${compact ? 'compact' : ''}`}
      data-interactive={interactive ? 'true' : 'false'}
    >
      <svg
        ref={svgRef}
        className="map-svg"
        viewBox={mapData.viewBox}
        role="img"
        aria-label="Carte d'Europe"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        <g transform={transform}>
          {/* Neighboring landmasses for geographic context */}
          <g aria-hidden="true">
            {mapData.contextPaths.map((d, idx) => (
              <path key={idx} className="map-context-path" d={d} />
            ))}
          </g>

          {/* Sovereign European countries */}
          <g>
            {regionsList.map((region) => {
              if (!region.d) return null;
              const state = getRegionState(region.code);
              return (
                <path
                  key={region.code}
                  d={region.d}
                  className="map-country-path"
                  data-code={region.code}
                  data-state={state}
                  aria-label={interactive ? 'Territoire cliquable' : region.name}
                  onMouseEnter={interactive ? () => setHoveredCode(region.code) : undefined}
                  onMouseLeave={interactive ? () => setHoveredCode(null) : undefined}
                  onClick={() => triggerSelect(region)}
                />
              );
            })}
          </g>

          {/* Correction vector when the user clicked another country */}
          {showCorrectionLine && (
            <line
              x1={guessedRegion.pin[0]}
              y1={guessedRegion.pin[1]}
              x2={targetRegion.pin[0]}
              y2={targetRegion.pin[1]}
              stroke="var(--accent)"
              strokeWidth={2 / Math.sqrt(zoom)}
              strokeDasharray={`${5 / Math.sqrt(zoom)} ${4 / Math.sqrt(zoom)}`}
              strokeLinecap="round"
              pointerEvents="none"
            />
          )}

          {/* Clickable dots for microstates and small countries */}
          <g>
            {pinRegions.map((region) => {
              const state = getRegionState(region.code);
              const isHovered = hoveredCode === region.code;
              const dotR = (state ? 5.2 : isHovered ? 4.8 : 3.8) / Math.sqrt(zoom);
              const hitR = 11.5 / Math.sqrt(zoom);
              return (
                <g key={`pin-${region.code}`}>
                  {state && (
                    <circle
                      cx={region.pin[0]}
                      cy={region.pin[1]}
                      r={dotR + 4.5 / Math.sqrt(zoom)}
                      className="map-pin-halo"
                      data-state={state}
                    />
                  )}
                  <circle
                    cx={region.pin[0]}
                    cy={region.pin[1]}
                    r={dotR}
                    className="map-pin-dot"
                    data-state={state}
                  />
                  {interactive && (
                    <circle
                      cx={region.pin[0]}
                      cy={region.pin[1]}
                      r={hitR}
                      className="map-pin-hit"
                      data-pin-code={region.code}
                      onMouseEnter={() => setHoveredCode(region.code)}
                      onMouseLeave={() => setHoveredCode(null)}
                      onClick={(e) => {
                        e.stopPropagation();
                        triggerSelect(region);
                      }}
                    />
                  )}
                </g>
              );
            })}
          </g>

          {/* Highlight pin for target in highlight mode when it's a normal small country or island */}
          {targetRegion && !targetRegion.needsPin && (mode === 'highlight' || !interactive) && (
            <circle
              cx={targetRegion.pin[0]}
              cy={targetRegion.pin[1]}
              r={4 / Math.sqrt(zoom)}
              fill="#ffffff"
              stroke={mode === 'highlight' ? 'var(--accent)' : 'var(--success)'}
              strokeWidth={2 / Math.sqrt(zoom)}
              pointerEvents="none"
            />
          )}
        </g>
      </svg>

      {!compact && (
        <div className="map-controls" aria-label="Contrôles de la carte">
          <button
            type="button"
            className="map-ctrl-btn"
            onClick={() => handleZoom(0.6)}
            aria-label="Zoomer"
            title="Zoomer"
          >
            <Plus size={16} />
          </button>
          <button
            type="button"
            className="map-ctrl-btn"
            onClick={() => handleZoom(-0.6)}
            disabled={zoom <= 1}
            aria-label="Dézoomer"
            title="Dézoomer"
          >
            <Minus size={16} />
          </button>
          {zoom > 1 && (
            <button
              type="button"
              className="map-ctrl-btn"
              onClick={handleReset}
              aria-label="Réinitialiser la vue"
              title="Réinitialiser la vue"
            >
              <RotateCcw size={15} />
            </button>
          )}
        </div>
      )}
    </div>
  );
}

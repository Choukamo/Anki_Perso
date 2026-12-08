'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Minus, Plus, RotateCcw } from 'lucide-react';
import rawMap from '@/data/maps/europe-map.json';
import { FlagView } from './FlagView';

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
const MIN_ZOOM = 1;
const MAX_ZOOM = 6;

interface EuropeMapProps {
  mode: 'highlight' | 'locate';
  targetCode?: string;
  guessedCode?: string | null;
  interactive?: boolean;
  compact?: boolean;
  onSelectRegion?: (code: string, name: string) => void;
}

function clampZoom(z: number): number {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(z * 1000) / 1000));
}

function clampPan(x: number, y: number, z: number): { x: number; y: number } {
  if (z <= 1.01) {
    return { x: 0, y: 0 };
  }
  const maxX = (mapData.width * z - mapData.width) / 2 + 80;
  const maxY = (mapData.height * z - mapData.height) / 2 + 60;
  return {
    x: Math.max(-maxX, Math.min(maxX, x)),
    y: Math.max(-maxY, Math.min(maxY, y)),
  };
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
  const zoomRef = useRef(zoom);
  const panRef = useRef(pan);
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const touchPinchActiveRef = useRef(false);
  const suppressClickRef = useRef(false);
  const suppressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const suppressClicksTemporarily = useCallback((ms: number) => {
    suppressClickRef.current = true;
    if (suppressTimerRef.current) clearTimeout(suppressTimerRef.current);
    suppressTimerRef.current = setTimeout(() => {
      suppressClickRef.current = false;
    }, ms);
  }, []);

  useEffect(() => {
    return () => {
      if (suppressTimerRef.current) clearTimeout(suppressTimerRef.current);
    };
  }, []);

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

  const pinchRef = useRef<{
    active: boolean;
    startDist: number;
    startMidSvg: { x: number; y: number };
    startZoom: number;
    startPan: { x: number; y: number };
  }>({
    active: false,
    startDist: 1,
    startMidSvg: { x: mapData.width / 2, y: mapData.height / 2 },
    startZoom: 1,
    startPan: { x: 0, y: 0 },
  });

  useEffect(() => {
    zoomRef.current = zoom;
  }, [zoom]);

  useEffect(() => {
    panRef.current = pan;
  }, [pan]);

  const regionsList = useMemo(() => Object.values(mapData.regions), []);
  const pinRegions = useMemo(() => regionsList.filter((r) => r.needsPin), [regionsList]);

  const clientToSvg = useCallback((clientX: number, clientY: number): { x: number; y: number } => {
    const svg = svgRef.current;
    if (!svg) return { x: mapData.width / 2, y: mapData.height / 2 };

    const ctm = typeof svg.getScreenCTM === 'function' ? svg.getScreenCTM() : null;
    if (ctm) {
      try {
        const pt = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
        return { x: pt.x, y: pt.y };
      } catch {
        // Fallback below if matrix is singular
      }
    }

    const rect = svg.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / Math.max(1, rect.width)) * mapData.width,
      y: ((clientY - rect.top) / Math.max(1, rect.height)) * mapData.height,
    };
  }, []);

  const applyView = useCallback((nextZoom: number, nextPan: { x: number; y: number }) => {
    const z = clampZoom(nextZoom);
    const p = clampPan(nextPan.x, nextPan.y, z);
    zoomRef.current = z;
    panRef.current = p;
    setZoom(z);
    setPan(p);
  }, []);

  const handleZoom = useCallback(
    (delta: number) => {
      const nextZ = clampZoom(zoomRef.current + delta);
      applyView(nextZ, panRef.current);
    },
    [applyView]
  );

  const handleReset = useCallback(() => {
    applyView(1, { x: 0, y: 0 });
  }, [applyView]);

  // Wheel zoom (mouse wheel & trackpad pinch), native two-finger TouchEvent pinch, and iOS gesture prevention
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      let deltaPx = e.deltaY;
      if (e.deltaMode === 1) deltaPx *= 28;
      else if (e.deltaMode === 2) deltaPx *= 300;
      if (deltaPx === 0) return;

      const sensitivity = e.ctrlKey || e.metaKey ? 0.01 : 0.0024;
      const factor = Math.exp(-deltaPx * sensitivity);
      const startZoom = zoomRef.current;
      const startPan = panRef.current;
      const nextZoom = clampZoom(startZoom * factor);
      if (nextZoom === startZoom) return;

      const cursorSvg = clientToSvg(e.clientX, e.clientY);
      const cx = mapData.width / 2;
      const cy = mapData.height / 2;
      const u = (cursorSvg.x - cx - startPan.x) / startZoom + cx;
      const v = (cursorSvg.y - cy - startPan.y) / startZoom + cy;
      const nextPan = {
        x: cursorSvg.x - cx - (u - cx) * nextZoom,
        y: cursorSvg.y - cy - (v - cy) * nextZoom,
      };
      applyView(nextZoom, nextPan);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length >= 2) {
        e.preventDefault();
        touchPinchActiveRef.current = true;
        const t1 = e.touches[0];
        const t2 = e.touches[1];
        const dist = Math.max(12, Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY));
        pinchRef.current = {
          active: true,
          startDist: dist,
          startMidSvg: clientToSvg((t1.clientX + t2.clientX) / 2, (t1.clientY + t2.clientY) / 2),
          startZoom: zoomRef.current,
          startPan: panRef.current,
        };
        dragRef.current.active = false;
        suppressClicksTemporarily(400);
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length >= 2) {
        e.preventDefault();
        touchPinchActiveRef.current = true;
        const t1 = e.touches[0];
        const t2 = e.touches[1];
        const dist = Math.max(12, Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY));
        const midSvg = clientToSvg((t1.clientX + t2.clientX) / 2, (t1.clientY + t2.clientY) / 2);

        if (!pinchRef.current.active) {
          pinchRef.current = {
            active: true,
            startDist: dist,
            startMidSvg: midSvg,
            startZoom: zoomRef.current,
            startPan: panRef.current,
          };
        }

        const { startDist, startMidSvg, startZoom, startPan } = pinchRef.current;
        const nextZoom = clampZoom(startZoom * (dist / startDist));
        const cx = mapData.width / 2;
        const cy = mapData.height / 2;
        const u = (startMidSvg.x - cx - startPan.x) / startZoom + cx;
        const v = (startMidSvg.y - cy - startPan.y) / startZoom + cy;
        applyView(nextZoom, {
          x: midSvg.x - cx - (u - cx) * nextZoom,
          y: midSvg.y - cy - (v - cy) * nextZoom,
        });
        suppressClicksTemporarily(400);
      } else if (e.touches.length === 1 && zoomRef.current > 1.01) {
        // Prevent outer page vertical scroll while panning a zoomed map on mobile
        e.preventDefault();
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (touchPinchActiveRef.current && e.touches.length < 2) {
        touchPinchActiveRef.current = false;
        pinchRef.current.active = false;
        dragRef.current.active = false;
        suppressClicksTemporarily(350);
      }
    };

    const preventGesture = (e: Event) => {
      e.preventDefault();
    };

    svg.addEventListener('wheel', onWheel, { passive: false });
    svg.addEventListener('touchstart', onTouchStart, { passive: false });
    svg.addEventListener('touchmove', onTouchMove, { passive: false });
    svg.addEventListener('touchend', onTouchEnd, { passive: true });
    svg.addEventListener('touchcancel', onTouchEnd, { passive: true });
    svg.addEventListener('gesturestart', preventGesture, { passive: false });
    svg.addEventListener('gesturechange', preventGesture, { passive: false });
    return () => {
      svg.removeEventListener('wheel', onWheel);
      svg.removeEventListener('touchstart', onTouchStart);
      svg.removeEventListener('touchmove', onTouchMove);
      svg.removeEventListener('touchend', onTouchEnd);
      svg.removeEventListener('touchcancel', onTouchEnd);
      svg.removeEventListener('gesturestart', preventGesture);
      svg.removeEventListener('gesturechange', preventGesture);
    };
  }, [applyView, clientToSvg, suppressClicksTemporarily]);

  const startPinchFromActivePointers = useCallback(() => {
    const pts = Array.from(activePointersRef.current.values());
    if (pts.length < 2) return;
    const [p1, p2] = pts;
    const dist = Math.max(12, Math.hypot(p2.x - p1.x, p2.y - p1.y));
    const midClientX = (p1.x + p2.x) / 2;
    const midClientY = (p1.y + p2.y) / 2;

    pinchRef.current = {
      active: true,
      startDist: dist,
      startMidSvg: clientToSvg(midClientX, midClientY),
      startZoom: zoomRef.current,
      startPan: panRef.current,
    };
    dragRef.current.active = false;
    suppressClicksTemporarily(350);
  }, [clientToSvg, suppressClicksTemporarily]);

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (touchPinchActiveRef.current) return;

    if (activePointersRef.current.size >= 2) {
      startPinchFromActivePointers();
      return;
    }

    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origPanX: panRef.current.x,
      origPanY: panRef.current.y,
      moved: 0,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (touchPinchActiveRef.current) return;

    if (activePointersRef.current.size >= 2) {
      if (!pinchRef.current.active) {
        startPinchFromActivePointers();
      }
      const pts = Array.from(activePointersRef.current.values());
      const [p1, p2] = pts;
      const dist = Math.max(12, Math.hypot(p2.x - p1.x, p2.y - p1.y));
      const midSvg = clientToSvg((p1.x + p2.x) / 2, (p1.y + p2.y) / 2);

      const { startDist, startMidSvg, startZoom, startPan } = pinchRef.current;
      const nextZoom = clampZoom(startZoom * (dist / startDist));
      const cx = mapData.width / 2;
      const cy = mapData.height / 2;
      const u = (startMidSvg.x - cx - startPan.x) / startZoom + cx;
      const v = (startMidSvg.y - cy - startPan.y) / startZoom + cy;
      const nextPan = {
        x: midSvg.x - cx - (u - cx) * nextZoom,
        y: midSvg.y - cy - (v - cy) * nextZoom,
      };
      applyView(nextZoom, nextPan);
      suppressClicksTemporarily(350);
      return;
    }

    if (!dragRef.current.active || dragRef.current.pointerId !== e.pointerId) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    dragRef.current.moved = Math.hypot(dx, dy);

    if (dragRef.current.moved > 5 && zoomRef.current > 1.01 && svgRef.current) {
      const rect = svgRef.current.getBoundingClientRect();
      const scaleX = mapData.width / Math.max(1, rect.width);
      const scaleY = mapData.height / Math.max(1, rect.height);
      applyView(zoomRef.current, {
        x: dragRef.current.origPanX + dx * scaleX,
        y: dragRef.current.origPanY + dy * scaleY,
      });
      suppressClicksTemporarily(200);
    }
  };

  const handlePointerEnd = (e: React.PointerEvent<SVGSVGElement>) => {
    const hadPinch =
      touchPinchActiveRef.current || pinchRef.current.active || activePointersRef.current.size >= 2;
    activePointersRef.current.delete(e.pointerId);

    if (activePointersRef.current.size < 2 && !touchPinchActiveRef.current) {
      pinchRef.current.active = false;
    }

    if (hadPinch) {
      suppressClicksTemporarily(350);
    }

    if (activePointersRef.current.size === 1 && !touchPinchActiveRef.current) {
      const [remainingId, remainingPt] = Array.from(activePointersRef.current.entries())[0];
      dragRef.current = {
        active: true,
        pointerId: remainingId,
        startX: remainingPt.x,
        startY: remainingPt.y,
        origPanX: panRef.current.x,
        origPanY: panRef.current.y,
        moved: 0,
      };
    } else if (activePointersRef.current.size === 0) {
      dragRef.current.active = false;
    }
  };

  const triggerSelect = (region: MapRegion) => {
    if (!interactive || !onSelectRegion) return;
    if (suppressClickRef.current) return;
    if (dragRef.current.moved > 6) return;
    if (activePointersRef.current.size > 0) return;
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
  const isZoomed = zoom > 1.05;

  let wrongLabelPos: { leftPct: number; topPct: number; below: boolean } | null = null;
  if (showCorrectionLine && guessedRegion) {
    const sx = (guessedRegion.pin[0] - cx) * zoom + cx + pan.x;
    const sy = (guessedRegion.pin[1] - cy) * zoom + cy + pan.y;
    if (
      sx >= -10 &&
      sx <= mapData.width + 10 &&
      sy >= -10 &&
      sy <= mapData.height + 10
    ) {
      const rawLeftPct = (sx / mapData.width) * 100;
      const rawTopPct = (sy / mapData.height) * 100;
      wrongLabelPos = {
        leftPct: Math.max(15, Math.min(85, rawLeftPct)),
        topPct: Math.max(8, Math.min(92, rawTopPct)),
        below: rawTopPct < 18,
      };
    }
  }

  return (
    <div
      className={`map-container ${compact ? 'compact' : ''}`}
      data-interactive={interactive ? 'true' : 'false'}
      data-zoom={zoom.toFixed(2)}
    >
      <svg
        ref={svgRef}
        className="map-svg"
        viewBox={mapData.viewBox}
        role="img"
        aria-label="Carte d'Europe"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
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
              const hitR = 12 / Math.sqrt(zoom);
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

          {/* Anchor dot on wrongly guessed non-microstate country */}
          {showCorrectionLine && !guessedRegion.needsPin && (
            <circle
              cx={guessedRegion.pin[0]}
              cy={guessedRegion.pin[1]}
              r={3.8 / Math.sqrt(zoom)}
              fill="#ffffff"
              stroke="var(--danger)"
              strokeWidth={2 / Math.sqrt(zoom)}
              pointerEvents="none"
            />
          )}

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

      {showCorrectionLine && wrongLabelPos && (
        <div
          className="map-wrong-label"
          data-below={wrongLabelPos.below ? 'true' : 'false'}
          style={{
            left: `${wrongLabelPos.leftPct.toFixed(2)}%`,
            top: `${wrongLabelPos.topPct.toFixed(2)}%`,
          }}
        >
          <FlagView
            code={guessedRegion.code.toLowerCase()}
            label={guessedRegion.name}
            size="xs"
          />
          <span>{guessedRegion.name}</span>
        </div>
      )}

      {isZoomed && (
        <span className="map-zoom-badge" aria-live="polite">
          {zoom.toFixed(1).replace('.', ',')}×
        </span>
      )}

      <div
        className={`map-controls ${compact ? 'compact' : ''}`}
        aria-label="Contrôles de la carte"
      >
        <button
          type="button"
          className="map-ctrl-btn"
          onClick={(e) => {
            e.stopPropagation();
            handleZoom(0.65);
          }}
          disabled={zoom >= MAX_ZOOM}
          aria-label="Zoomer"
          title="Zoomer"
        >
          <Plus size={compact ? 14 : 16} />
        </button>
        <button
          type="button"
          className="map-ctrl-btn"
          onClick={(e) => {
            e.stopPropagation();
            handleZoom(-0.65);
          }}
          disabled={zoom <= MIN_ZOOM}
          aria-label="Dézoomer"
          title="Dézoomer"
        >
          <Minus size={compact ? 14 : 16} />
        </button>
        {isZoomed && (
          <button
            type="button"
            className="map-ctrl-btn"
            onClick={(e) => {
              e.stopPropagation();
              handleReset();
            }}
            aria-label="Réinitialiser la vue"
            title="Réinitialiser la vue"
          >
            <RotateCcw size={compact ? 13 : 15} />
          </button>
        )}
      </div>
    </div>
  );
}

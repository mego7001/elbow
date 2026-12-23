import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Maximize2, Minus, Plus, Ruler } from 'lucide-react';
import type { Translations } from '../data/i18n';
import type { ComputedElbowResult, GoreResult, JobConfig, Language, LayerToggles, Point2D } from '../types/duct';
import { NumericField } from './NumericField';

interface Viewport2DProps {
  config: JobConfig;
  result: ComputedElbowResult;
  lang: Language;
  t: Translations;
  selectedGoreUid: string | null;
  onSelectGore: (uid: string) => void;
  onToggleLayer: (layer: keyof LayerToggles) => void;
  onRevertKerfToCypCut: () => void;
  onToggleConnectTabs: () => void;
  onUpdateDxf: (patch: Partial<JobConfig['dxf']>) => void;
}

function ptsToPath(pts: Point2D[], close: boolean, ox = 0, oy = 0): string {
  if (pts.length === 0) return '';
  const parts = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${(p.x + ox).toFixed(2)} ${(-(p.y + oy)).toFixed(2)}`);
  if (close) parts.push('Z');
  return parts.join(' ');
}

export function Viewport2D({
  config,
  result,
  lang,
  t,
  selectedGoreUid,
  onSelectGore,
  onToggleLayer,
  onRevertKerfToCypCut,
  onToggleConnectTabs,
  onUpdateDxf,
}: Viewport2DProps) {
  const [mode, setMode] = useState<'nested' | 'single'>('nested');
  const [showDims, setShowDims] = useState(true);
  const [cam, setCam] = useState<{ zoom: number; panX: number; panY: number }>({
    zoom: 1,
    panX: 0,
    panY: 0,
  });
  const [svgSize, setSvgSize] = useState<{ w: number; h: number }>({ w: 960, h: 640 });
  const [cursorMm, setCursorMm] = useState<Point2D>({ x: 0, y: 0 });

  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasWrapRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const camRef = useRef(cam);
  camRef.current = cam;

  const dragRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    panX: number;
    panY: number;
    movedPx: number;
  }>({
    active: false,
    pointerId: -1,
    startX: 0,
    startY: 0,
    panX: 0,
    panY: 0,
    movedPx: 0,
  });

  const activeGore: GoreResult =
    result.gores.find((g) => g.uid === selectedGoreUid) ?? result.gores[0];

  const isConnectedPreview =
    mode === 'nested' && Boolean(config.dxf.connectWithTabs && result.connectedStrip && result.connectedStrip.enabled);
  const strip = isConnectedPreview ? result.connectedStrip! : null;

  // Compute world bounds in CAD millimeters (Y flipped up in drafting coordinates)
  const worldBounds = useMemo(() => {
    if (mode === 'single' && activeGore) {
      const b = activeGore.flat.bbox;
      const pad = Math.max(40, Math.max(b.width, b.height) * 0.14);
      return {
        minX: b.minX - pad,
        minY: -(b.maxY + pad),
        width: b.width + pad * 2,
        height: b.height + pad * 2,
      };
    }
    if (strip) {
      const b = strip.bbox;
      const pad = Math.max(45, Math.max(b.width, b.height) * 0.08);
      return {
        minX: b.minX - pad,
        minY: -(b.maxY + pad),
        width: b.width + pad * 2,
        height: b.height + pad * 2,
      };
    }
    const pad = Math.max(60, Math.max(result.bom.sheetWidthMm, result.bom.sheetLengthMm) * 0.08);
    return {
      minX: -pad,
      minY: -(result.bom.sheetLengthMm + pad),
      width: result.bom.sheetWidthMm + pad * 2,
      height: result.bom.sheetLengthMm + pad * 2,
    };
  }, [mode, activeGore, strip, result.bom.sheetWidthMm, result.bom.sheetLengthMm]);

  // Measure actual SVG container pixels for exact 1:1 pan & cursor-anchored zoom
  useEffect(() => {
    const el = canvasWrapRef.current;
    if (!el) return;
    const update = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 1 && r.height > 1) {
        setSvgSize({ w: r.width, h: r.height });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Reset pan/zoom when switching between single/nested or connected/packed layouts
  useEffect(() => {
    setCam({ zoom: 1, panX: 0, panY: 0 });
  }, [mode, isConnectedPreview]);

  // Base mm-per-screen-pixel at zoom = 1 under SVG preserveAspectRatio="xMidYMid meet"
  const baseUnitPerPx = useMemo(() => {
    const scaleX = svgSize.w / Math.max(1, worldBounds.width);
    const scaleY = svgSize.h / Math.max(1, worldBounds.height);
    const pxPerMm = Math.max(1e-6, Math.min(scaleX, scaleY));
    return 1 / pxPerMm;
  }, [svgSize.w, svgSize.h, worldBounds.width, worldBounds.height]);

  const baseUnitPerPxRef = useRef(baseUnitPerPx);
  baseUnitPerPxRef.current = baseUnitPerPx;

  const zoom = cam.zoom;
  const unitPerPx = baseUnitPerPx / Math.max(0.15, zoom);
  const baseCx = worldBounds.minX + worldBounds.width / 2;
  const baseCy = worldBounds.minY + worldBounds.height / 2;

  const viewBoxStr = useMemo(() => {
    const cx = baseCx - cam.panX;
    const cy = baseCy - cam.panY;
    const vw = worldBounds.width / Math.max(0.15, cam.zoom);
    const vh = worldBounds.height / Math.max(0.15, cam.zoom);
    return `${(cx - vw / 2).toFixed(3)} ${(cy - vh / 2).toFixed(3)} ${vw.toFixed(3)} ${vh.toFixed(3)}`;
  }, [baseCx, baseCy, worldBounds.width, worldBounds.height, cam]);

  // Constant screen-space stroke thickness regardless of zoom (crisp even at 150x on a 5mm tab)
  const strokeScale = unitPerPx;

  const resetCamera = () => setCam({ zoom: 1, panX: 0, panY: 0 });

  const zoomByCenter = (factor: number) => {
    setCam((prev) => ({
      ...prev,
      zoom: Math.max(0.15, Math.min(200, prev.zoom * factor)),
    }));
  };

  // Native non-passive wheel listener for smooth cursor-anchored zoom (prevents browser scroll hijack)
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();

      const rect = svg.getBoundingClientRect();
      if (rect.width <= 1 || rect.height <= 1) return;

      // Normalize wheel delta across mouse wheel & trackpad pinch/scroll
      const rawDelta = e.deltaMode === 1 ? e.deltaY * 32 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
      const clampedDelta = Math.max(-240, Math.min(240, rawDelta));
      const factor = Math.exp(-clampedDelta * 0.0022);

      const dxPx = e.clientX - (rect.left + rect.width / 2);
      const dyPx = e.clientY - (rect.top + rect.height / 2);

      const bu = baseUnitPerPxRef.current;
      setCam((prev) => {
        const nextZoom = Math.max(0.15, Math.min(200, prev.zoom * factor));
        if (Math.abs(nextZoom - prev.zoom) < 1e-6) return prev;
        const oldUnit = bu / prev.zoom;
        const newUnit = bu / nextZoom;
        return {
          zoom: nextZoom,
          panX: prev.panX + dxPx * (newUnit - oldUnit),
          panY: prev.panY + dyPx * (newUnit - oldUnit),
        };
      });
    };
    svg.addEventListener('wheel', handleWheel, { passive: false });
    return () => svg.removeEventListener('wheel', handleWheel);
  }, []);

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0 && e.button !== 1) return;
    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      panX: camRef.current.panX,
      panY: camRef.current.panY,
      movedPx: 0,
    };
  };

  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const svg = e.currentTarget;
    const rect = svg.getBoundingClientRect();
    const curCam = camRef.current;
    const curUnit = baseUnitPerPxRef.current / Math.max(0.15, curCam.zoom);
    const dxCenter = e.clientX - (rect.left + rect.width / 2);
    const dyCenter = e.clientY - (rect.top + rect.height / 2);
    const cx = baseCx - curCam.panX;
    const cy = baseCy - curCam.panY;
    setCursorMm({
      x: cx + dxCenter * curUnit,
      y: -(cy + dyCenter * curUnit),
    });

    if (dragRef.current.active && dragRef.current.pointerId === e.pointerId) {
      const dxPx = e.clientX - dragRef.current.startX;
      const dyPx = e.clientY - dragRef.current.startY;
      const dist = Math.hypot(dxPx, dyPx);
      dragRef.current.movedPx = Math.max(dragRef.current.movedPx, dist);
      if (dragRef.current.movedPx > 3) {
        try {
          if (!svg.hasPointerCapture(e.pointerId)) {
            svg.setPointerCapture(e.pointerId);
          }
        } catch {
          // ignore if capture is unsupported
        }
        setCam((prev) => ({
          ...prev,
          panX: dragRef.current.panX + dxPx * curUnit,
          panY: dragRef.current.panY + dyPx * curUnit,
        }));
      }
    }
  };

  const onPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (dragRef.current.active && dragRef.current.pointerId === e.pointerId) {
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // ignore
      }
      dragRef.current.active = false;
    }
  };

  const goresToDraw = mode === 'single' && activeGore ? [activeGore] : result.gores;
  const layers = config.dxf.layers;

  return (
    <div ref={containerRef} className="relative flex flex-col flex-1 w-full h-full overflow-hidden bg-[#0e1319]">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-b border-[#253040] bg-[#131922]">
        <div className="flex flex-wrap items-center gap-2">
          {/* Mode segmented switch */}
          <div className="flex items-center p-0.5 rounded-md bg-[#0b0f14] border border-[#253040]">
            <button
              onClick={() => setMode('nested')}
              className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mode === 'nested' ? 'bg-[#1f2937] text-white' : 'text-[#8b9bb0] hover:text-white'
              }`}
            >
              {t.viewNested}
            </button>
            <button
              onClick={() => setMode('single')}
              className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mode === 'single' ? 'bg-[#1f2937] text-white' : 'text-[#8b9bb0] hover:text-white'
              }`}
            >
              {t.viewSingle}
            </button>
          </div>

          {/* Gore selector (in single mode or quick jump) */}
          <select
            value={activeGore?.uid ?? ''}
            onChange={(e) => onSelectGore(e.target.value)}
            className="h-8 px-2.5 text-xs font-mono bg-[#0b0f14] border border-[#253040] rounded-md text-[#e6edf5] ltr-num focus:outline-none focus:border-[#e59824]"
          >
            {result.gores.map((g) => (
              <option key={g.uid} value={g.uid}>
                {g.partCode}
              </option>
            ))}
          </select>

          {/* Optional Single-Piece Connected Tab Toggle + Live Width Control */}
          <div className="flex items-center gap-1.5">
            <button
              onClick={onToggleConnectTabs}
              className={`px-2.5 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                config.dxf.connectWithTabs
                  ? 'border-[#e59824] bg-[#e59824]/15 text-[#fcd34d]'
                  : 'border-[#253040] bg-[#1a222d] text-[#8b9bb0] hover:text-white'
              }`}
            >
              {t.viewConnected}
            </button>
            {config.dxf.connectWithTabs && (
              <div className="flex items-center gap-2">
                <label className={`flex items-center gap-1 text-[11px] whitespace-nowrap shrink-0 cursor-pointer px-2 h-7 rounded border transition-colors ${
                  config.dxf.tabFullLine
                    ? 'border-[#e59824] bg-[#e59824]/15 text-[#fcd34d]'
                    : 'border-[#253040] bg-[#0b0f14] text-[#cbd5e1] hover:border-[#324155]'
                }`}>
                  <input
                    type="checkbox"
                    checked={Boolean(config.dxf.tabFullLine)}
                    onChange={(e) => onUpdateDxf({ tabFullLine: e.target.checked })}
                    className="accent-[#e59824]"
                  />
                  <span>{t.tabFullLineShort}</span>
                </label>
                {!config.dxf.tabFullLine && (
                  <label className="flex items-center gap-1 text-[11px] text-[#cbd5e1] whitespace-nowrap shrink-0">
                    <span className="text-[#8b9bb0]">Tab</span>
                    <NumericField
                      min={0.5}
                      step={0.5}
                      value={config.dxf.tabWidthMm ?? 5}
                      onChange={(v) => onUpdateDxf({ tabWidthMm: v })}
                      className="w-16 h-7 px-1.5 rounded bg-[#0b0f14] border border-[#e59824]/60 text-xs font-mono text-[#fcd34d] text-center focus:outline-none focus:border-[#e59824]"
                    />
                  </label>
                )}
                <label className="flex items-center gap-1 text-[11px] text-[#cbd5e1] whitespace-nowrap shrink-0">
                  <span className="text-[#8b9bb0]">Gap</span>
                  <NumericField
                    min={0}
                    max={80}
                    step={0.5}
                    value={config.dxf.tabGapMm ?? 4}
                    onChange={(v) => onUpdateDxf({ tabGapMm: v })}
                    className="w-12 h-7 px-1.5 rounded bg-[#0b0f14] border border-[#253040] text-xs font-mono text-[#e6edf5] text-center focus:outline-none focus:border-[#e59824]"
                  />
                  <span className="text-[#8b9bb0]">{t.mm}</span>
                </label>
              </div>
            )}
          </div>

          {/* CAD Layer Toggles */}
          <div className="flex items-center gap-1.5">
            {([
              ['CUT', '#f59e0b'],
              ['MARK', '#38bdf8'],
              ['DRILL', '#34d399'],
              ['TEXT', '#cbd5e1'],
            ] as const).map(([layer, color]) => (
              <button
                key={layer}
                onClick={() => onToggleLayer(layer)}
                className={`px-2 py-1 text-[11px] font-mono font-medium rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 ${
                  layers[layer]
                    ? 'border-[#324155] bg-[#1a222d] text-[#e6edf5]'
                    : 'border-[#253040] bg-transparent text-[#5d6f85] line-through'
                }`}
              >
                <span className="inline-block h-2 w-2 rounded-sm" style={{ backgroundColor: color, opacity: layers[layer] ? 1 : 0.3 }} />
                {layer}
              </button>
            ))}
          </div>
        </div>

        {/* Zoom & Dimension controls */}
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setShowDims((v) => !v)}
            className={`px-2.5 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1 ${
              showDims
                ? 'border-[#e59824]/70 bg-[#e59824]/15 text-[#fcd34d]'
                : 'border-[#253040] bg-[#1a222d] text-[#8b9bb0] hover:text-white'
            }`}
          >
            <Ruler className="h-3.5 w-3.5" />
            {t.showDimensions}
          </button>
          <button
            onClick={() => zoomByCenter(1 / 1.3)}
            className="p-1.5 rounded border border-[#253040] bg-[#1a222d] text-[#cbd5e1] hover:text-white cursor-pointer"
            title="Zoom out"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <span className="font-mono text-[11px] text-[#8b9bb0] w-14 text-center ltr-num">
            {zoom >= 10 ? `${zoom.toFixed(1)}×` : `${Math.round(zoom * 100)}%`}
          </span>
          <button
            onClick={() => zoomByCenter(1.3)}
            className="p-1.5 rounded border border-[#253040] bg-[#1a222d] text-[#cbd5e1] hover:text-white cursor-pointer"
            title="Zoom in"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={resetCamera}
            className="p-1.5 rounded border border-[#253040] bg-[#1a222d] text-[#cbd5e1] hover:text-white cursor-pointer"
            title={t.resetView}
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Inline safety banners (kerf fallback or reducer Inventor/SolidWorks gate) */}
      {(result.bom.anyKerfIssue || result.bom.requiresCadVerification) && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2 border-b border-[#f59e0b]/40 bg-[#1c1810]">
          <div className="flex items-center gap-2 text-xs text-[#fde68a]">
            <AlertTriangle className="h-4 w-4 text-[#f59e0b] shrink-0" />
            <span>
              {result.bom.anyKerfIssue ? t.kerfFallbackNotice : t.reducerWarningBanner}
            </span>
          </div>
          {result.bom.anyKerfIssue && config.material.kerfMode === 'apply_dxf' && (
            <button
              onClick={onRevertKerfToCypCut}
              className="px-2.5 py-1 text-xs font-medium rounded border border-[#f59e0b] bg-[#f59e0b]/20 text-[#fde68a] hover:bg-[#f59e0b]/30 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t.revertKerfBtn}
            </button>
          )}
        </div>
      )}

      {/* Interactive SVG CAD Canvas (Strictly LTR coordinates) */}
      <div
        ref={canvasWrapRef}
        className="relative flex-1 min-h-0 w-full cad-grid-bg overflow-hidden select-none"
        dir="ltr"
      >
        <svg
          ref={svgRef}
          className="w-full h-full cursor-grab active:cursor-grabbing touch-none select-none block"
          viewBox={viewBoxStr}
          preserveAspectRatio="xMidYMid meet"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onDoubleClick={resetCamera}
        >
          {/* Sheet boundary in Nested Mode (non-connected) */}
          {mode === 'nested' && !strip && (
            <g>
              <rect
                x={0}
                y={-result.bom.sheetLengthMm}
                width={result.bom.sheetWidthMm}
                height={result.bom.sheetLengthMm}
                fill="rgba(19, 25, 34, 0.55)"
                stroke="#324155"
                strokeWidth={strokeScale * 1.4}
                strokeDasharray={`${strokeScale * 10} ${strokeScale * 6}`}
              />
              {showDims && (
                <text
                  x={12}
                  y={-result.bom.sheetLengthMm - strokeScale * 8}
                  fill="#8b9bb0"
                  fontSize={strokeScale * 11}
                  fontFamily="IBM Plex Mono, monospace"
                >
                  SHEET {result.bom.sheetWidthMm.toFixed(0)} × {result.bom.sheetLengthMm.toFixed(0)} mm · Util {result.bom.sheetUtilizationPct.toFixed(1)}%
                </text>
              )}
            </g>
          )}

          {/* Unified Single-Piece Connected CUT Contour + 5mm Bridge Score Lines */}
          {strip && layers.CUT && (
            <path
              d={ptsToPath(strip.unifiedCutContour, true, 0, 0)}
              fill="rgba(245, 158, 11, 0.08)"
              stroke="#fbbf24"
              strokeWidth={strokeScale * 2.0}
            />
          )}
          {strip && layers.MARK && strip.tabMarkLines.map((tm, idx) => (
            <path
              key={`tab-${idx}`}
              d={ptsToPath(tm.points, false, 0, 0)}
              fill="none"
              stroke="#38bdf8"
              strokeWidth={strokeScale * 1.6}
              strokeDasharray={`${strokeScale * 3} ${strokeScale * 2}`}
            />
          ))}
          {strip && showDims && (
            <text
              x={strip.bbox.minX}
              y={-strip.bbox.maxY - strokeScale * 10}
              fill="#fcd34d"
              fontSize={strokeScale * 11}
              fontFamily="IBM Plex Mono, monospace"
            >
              1-PIECE CONNECTED · {strip.tabFullLine ? `FULL LINE (${strip.tabWidthMm.toFixed(0)} mm)` : `TAB ${strip.tabWidthMm.toFixed(1)} mm`} · GAP {strip.tabGapMm.toFixed(1)} mm · {strip.bbox.width.toFixed(0)} × {strip.bbox.height.toFixed(0)} mm
            </text>
          )}

          {/* Render gores */}
          {goresToDraw.map((g) => {
            const ox = strip ? (strip.pieceOffsets[g.uid]?.x ?? 0) : mode === 'single' ? 0 : g.sheetOffset.x;
            const oy = strip ? (strip.pieceOffsets[g.uid]?.y ?? 0) : mode === 'single' ? 0 : g.sheetOffset.y;
            const isSel = activeGore?.uid === g.uid;

            return (
              <g
                key={g.uid}
                onClick={(e) => {
                  e.stopPropagation();
                  if (dragRef.current.movedPx > 5) return;
                  onSelectGore(g.uid);
                }}
                className="cursor-pointer"
              >
                {/* Nominal outline reference when Kerf offset is active */}
                {!strip && config.material.kerfMode === 'apply_dxf' && layers.CUT && (
                  <path
                    d={ptsToPath(g.flat.nominalContour, true, ox, oy)}
                    fill="none"
                    stroke="#64748b"
                    strokeWidth={strokeScale * 0.8}
                    strokeDasharray={`${strokeScale * 4} ${strokeScale * 3}`}
                  />
                )}

                {/* Primary CUT contour (hidden individually when unified strip is drawn) */}
                {!strip && layers.CUT && (
                  <path
                    d={ptsToPath(g.flat.cutContour, true, ox, oy)}
                    fill={isSel ? 'rgba(245, 158, 11, 0.10)' : 'rgba(245, 158, 11, 0.04)'}
                    stroke={isSel ? '#fbbf24' : '#f59e0b'}
                    strokeWidth={strokeScale * (isSel ? 2.1 : 1.5)}
                  />
                )}

                {/* Lead-In / Lead-Out */}
                {layers.CUT && config.dxf.includeLeadInOut && g.flat.leadInPath.length >= 2 && (
                  <path
                    d={ptsToPath(g.flat.leadInPath, false, ox, oy)}
                    fill="none"
                    stroke="#ef4444"
                    strokeWidth={strokeScale * 1.4}
                  />
                )}

                {/* MARK / SCRIBE layer */}
                {layers.MARK &&
                  g.flat.markLines.map((ml, idx) => (
                    <path
                      key={idx}
                      d={ptsToPath(ml.points, false, ox, oy)}
                      fill="none"
                      stroke={ml.kind === 'bend' ? '#60a5fa' : ml.kind === 'tick' ? '#e59824' : '#38bdf8'}
                      strokeWidth={strokeScale * (ml.kind === 'centerline' ? 1.1 : 1.0)}
                      strokeDasharray={
                        ml.kind === 'centerline'
                          ? `${strokeScale * 10} ${strokeScale * 5}`
                          : ml.kind === 'seam_ref'
                            ? `${strokeScale * 4} ${strokeScale * 3}`
                            : undefined
                      }
                    />
                  ))}

                {/* DRILL / HOLE / PUNCH layer */}
                {layers.DRILL &&
                  g.flat.drillPoints.map((dp, idx) => (
                    <g key={idx}>
                      <circle
                        cx={dp.x + ox}
                        cy={-(dp.y + oy)}
                        r={Math.max(dp.radius, strokeScale * 2.6)}
                        fill="rgba(52, 211, 153, 0.25)"
                        stroke="#34d399"
                        strokeWidth={strokeScale * 1.1}
                      />
                    </g>
                  ))}

                {/* TEXT / META layer */}
                {layers.TEXT &&
                  g.flat.labels.map((lbl, idx) => (
                    <text
                      key={idx}
                      x={lbl.x + ox}
                      y={-(lbl.y + oy)}
                      fill={idx === 0 ? '#e6edf5' : '#94a3b8'}
                      fontSize={Math.max(lbl.height, strokeScale * (idx === 0 ? 10 : 7.5))}
                      fontFamily="IBM Plex Mono, monospace"
                    >
                      {lbl.text}
                    </text>
                  ))}

                {/* Dimension callouts in Single Mode or selected gore */}
                {showDims && mode === 'single' && (
                  <g>
                    {/* Width dimension (bottom) */}
                    <line
                      x1={g.flat.bbox.minX + ox}
                      y1={-(g.flat.bbox.minY + oy) + strokeScale * 26}
                      x2={g.flat.bbox.maxX + ox}
                      y2={-(g.flat.bbox.minY + oy) + strokeScale * 26}
                      stroke="#64748b"
                      strokeWidth={strokeScale * 0.9}
                    />
                    <text
                      x={(g.flat.bbox.minX + g.flat.bbox.maxX) * 0.5 + ox}
                      y={-(g.flat.bbox.minY + oy) + strokeScale * 40}
                      textAnchor="middle"
                      fill="#cbd5e1"
                      fontSize={strokeScale * 11}
                      fontFamily="IBM Plex Mono, monospace"
                    >
                      W = {g.flat.bbox.width.toFixed(1)} mm (Circ {g.circumferenceMm.toFixed(1)} mm)
                    </text>

                    {/* Height dimension (left) */}
                    <line
                      x1={g.flat.bbox.minX + ox - strokeScale * 22}
                      y1={-(g.flat.bbox.minY + oy)}
                      x2={g.flat.bbox.minX + ox - strokeScale * 22}
                      y2={-(g.flat.bbox.maxY + oy)}
                      stroke="#64748b"
                      strokeWidth={strokeScale * 0.9}
                    />
                    <text
                      x={g.flat.bbox.minX + ox - strokeScale * 30}
                      y={-((g.flat.bbox.minY + g.flat.bbox.maxY) * 0.5 + oy)}
                      textAnchor="end"
                      dominantBaseline="middle"
                      fill="#cbd5e1"
                      fontSize={strokeScale * 11}
                      fontFamily="IBM Plex Mono, monospace"
                    >
                      H = {g.flat.bbox.height.toFixed(1)} mm
                    </text>
                  </g>
                )}
              </g>
            );
          })}
        </svg>

        {/* Quiet bottom coordinate readout strip */}
        <div className="pointer-events-none absolute bottom-3 start-3 flex flex-wrap items-center gap-3 px-3 py-1 rounded border border-[#253040] bg-[#131922]/90 text-[11px] font-mono text-[#8b9bb0]">
          <span>
            {t.cursorCoord}: X {cursorMm.x.toFixed(1)} · Y {cursorMm.y.toFixed(1)} {t.mm}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {activeGore?.partCode}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {lang === 'ar'
              ? config.material.kerfMode === 'defer_cypcut'
                ? 'Kerf: CypCut (0)'
                : `Kerf: +${config.material.kerfWidthMm.toFixed(2)}mm`
              : config.material.kerfMode === 'defer_cypcut'
                ? 'Kerf: CypCut (0-offset)'
                : `Kerf: +${config.material.kerfWidthMm.toFixed(2)}mm`}
          </span>
        </div>
      </div>
    </div>
  );
}

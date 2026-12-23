import { useState } from 'react';
import { ArrowDown, ArrowUp, AlertTriangle, Plus, Trash2 } from 'lucide-react';
import { MATERIAL_LIST, MATERIAL_SPECS } from '../data/materials';
import type { Translations } from '../data/i18n';
import type {
  BendDirectionPreset,
  ComputedElbowResult,
  CrossSectionShape,
  DimensionReference,
  JobConfig,
  Language,
  MaterialId,
  RoutingSegment,
} from '../types/duct';
import { NumericField } from './NumericField';

interface ParameterInspectorProps {
  config: JobConfig;
  result: ComputedElbowResult;
  lang: Language;
  t: Translations;
  onChange: (next: JobConfig) => void;
}

type SectionKey = 'routing' | 'cross' | 'material' | 'dxf';

export function ParameterInspector({
  config,
  result,
  lang,
  t,
  onChange,
}: ParameterInspectorProps) {
  const [activeTab, setActiveTab] = useState<SectionKey>('routing');

  const sectionTabs: Array<{ key: SectionKey; short: string; full: string }> = [
    { key: 'routing', short: t.tabRoutingShort, full: t.secRouting },
    { key: 'cross', short: t.tabCrossShort, full: t.secCrossSection },
    { key: 'material', short: t.tabMaterialShort, full: t.secMaterial },
    { key: 'dxf', short: t.tabDxfShort, full: t.secDxf },
  ];
  const activeTabMeta = sectionTabs.find((s) => s.key === activeTab) ?? sectionTabs[0];

  const updateSegment = (idx: number, patch: Partial<RoutingSegment>) => {
    const segs = config.segments.map((s, i) => (i === idx ? { ...s, ...patch } : s));
    onChange({ ...config, segments: segs });
  };

  const addElbow = () => {
    const nextIdx = config.segments.length + 1;
    const newSeg: RoutingSegment = {
      id: `seg-${Date.now()}-${nextIdx}`,
      kind: 'elbow',
      totalAngleDeg: 45,
      bendDirection: 'custom',
      rollAngleDeg: 90,
      goreCount: 3,
      useHalfEndGores: true,
      straightOffsetMm: 0,
      twistAngleDeg: 90,
    };
    onChange({ ...config, segments: [...config.segments, newSeg] });
  };

  const addSpool = () => {
    const nextIdx = config.segments.length + 1;
    const defaultDia =
      config.crossSection.shape === 'elliptical'
        ? config.crossSection.ellipseMajorMm
        : config.crossSection.shape === 'rectangular'
          ? config.crossSection.rectWidthMm
          : config.crossSection.diameterMm;
    const newSeg: RoutingSegment = {
      id: `spool-${Date.now()}-${nextIdx}`,
      kind: 'spool',
      totalAngleDeg: 0,
      bendDirection: 'right',
      rollAngleDeg: 0,
      goreCount: 1,
      useHalfEndGores: false,
      straightOffsetMm: 220,
      twistAngleDeg: 0,
      spoolCustomDia: false,
      spoolStartDiaMm: defaultDia,
      spoolEndDiaMm: defaultDia,
    };
    onChange({ ...config, segments: [...config.segments, newSeg] });
  };

  const moveSegment = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= config.segments.length) return;
    const next = [...config.segments];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved);
    onChange({ ...config, segments: next });
  };

  const removeSegment = (idx: number) => {
    if (config.segments.length <= 1) return;
    onChange({ ...config, segments: config.segments.filter((_, i) => i !== idx) });
  };

  const updateMaterial = (patch: Partial<JobConfig['material']>) => {
    const merged = { ...config.material, ...patch };
    const spec = MATERIAL_SPECS[merged.materialId];
    if (merged.autoKFactor && (patch.materialId !== undefined || patch.thicknessMm !== undefined || patch.autoKFactor)) {
      merged.kFactor = spec.getKFactor(merged.thicknessMm);
    }
    if (patch.materialId !== undefined || patch.thicknessMm !== undefined || patch.laserPowerKw !== undefined) {
      merged.kerfWidthMm = spec.getKerfMm(merged.laserPowerKw, merged.thicknessMm);
    }
    onChange({ ...config, material: merged });
  };

  const updateCross = (patch: Partial<JobConfig['crossSection']>) => {
    const merged = { ...config.crossSection, ...patch };
    const refSize =
      merged.shape === 'elliptical'
        ? merged.ellipseMajorMm
        : merged.shape === 'rectangular'
          ? merged.rectWidthMm
          : merged.diameterMm;
    if (patch.rdRatio !== undefined) {
      merged.clrMm = Math.round(patch.rdRatio * Math.max(20, refSize));
    } else if (patch.clrMm !== undefined) {
      merged.rdRatio = Number((patch.clrMm / Math.max(20, refSize)).toFixed(2));
    }
    const nextSegments =
      patch.shape !== undefined && patch.shape !== config.crossSection.shape
        ? config.segments.map((s) =>
            s.kind === 'spool'
              ? { ...s, spoolCustomDia: false, spoolStartDiaMm: refSize, spoolEndDiaMm: refSize }
              : s,
          )
        : config.segments;
    onChange({ ...config, crossSection: merged, segments: nextSegments });
  };

  const matSpec = MATERIAL_SPECS[config.material.materialId];
  const hasErrors = result.issues.some((i) => i.severity === 'error');
  const errorCount = result.issues.filter((i) => i.severity === 'error').length;
  const warnCount = result.issues.filter((i) => i.severity === 'warning').length;

  return (
    <aside className="w-full lg:w-[360px] shrink-0 h-full overflow-hidden border-e border-[#253040] bg-[#131922] flex flex-col">
      {/* Compact Header Metadata */}
      <div className="shrink-0 px-3.5 pt-3 pb-2.5 border-b border-[#253040] space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[#e6edf5] truncate">{t.inspectorTitle}</h2>
          {(errorCount > 0 || warnCount > 0) && (
            <span className={`text-[11px] font-medium ltr-num shrink-0 ${hasErrors ? 'text-[#ef4444]' : 'text-[#f59e0b]'}`}>
              {errorCount > 0 ? `${errorCount} err` : ''}{errorCount > 0 && warnCount > 0 ? ' · ' : ''}{warnCount > 0 ? `${warnCount} warn` : ''}
            </span>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <label className="block space-y-1">
            <span className="text-[11px] text-[#8b9bb0]">{t.jobId}</span>
            <input
              type="text"
              value={config.jobId}
              onChange={(e) => onChange({ ...config, jobId: e.target.value })}
              dir="ltr"
              className="w-full h-7.5 px-2 rounded bg-[#0b0f14] border border-[#253040] text-xs font-mono text-[#e6edf5] focus:outline-none focus:border-[#e59824]"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-[11px] text-[#8b9bb0]">{t.partCode}</span>
            <input
              type="text"
              maxLength={6}
              value={config.partCode}
              onChange={(e) => onChange({ ...config, partCode: e.target.value.toUpperCase() })}
              dir="ltr"
              className="w-full h-7.5 px-2 rounded bg-[#0b0f14] border border-[#253040] text-xs font-mono text-[#e6edf5] uppercase focus:outline-none focus:border-[#e59824]"
            />
          </label>
        </div>
      </div>

      {/* Pinned 4-Tab Bar (all 4 sections visible at once, zero scroll) */}
      <div className="shrink-0 bg-[#0e1319] border-b border-[#253040]">
        <div className="grid grid-cols-4">
          {sectionTabs.map((tab) => {
            const isActive = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                title={tab.full}
                onClick={() => setActiveTab(tab.key)}
                className={`py-2.5 px-1 text-[11px] font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer flex items-center justify-center gap-1 ${
                  isActive
                    ? 'border-[#e59824] text-[#fcd34d] bg-[#131922]'
                    : 'border-transparent text-[#8b9bb0] hover:text-[#e6edf5] hover:bg-[#1a222d]/50'
                }`}
              >
                <span className="truncate">{tab.short}</span>
                {tab.key === 'routing' && (
                  <span className="font-mono text-[10px] px-1 rounded bg-[#0b0f14] text-[#cbd5e1] ltr-num">
                    {config.segments.length}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <div className="px-3.5 py-1.5 bg-[#131922]/70 border-t border-[#253040]/60">
          <span className="text-[11px] font-medium text-[#cbd5e1]">{activeTabMeta.full}</span>
        </div>
      </div>

      {/* Scrollable Single Active Section Body */}
      <div className="flex-1 min-h-0 overflow-y-auto px-3.5 py-3.5">
      {/* Section 1: Path & Multi-Segment Routing */}
      {activeTab === 'routing' && (() => {
          let elbowCounter = 0;
          let spoolCounter = 0;
          const baseDuctDia =
            config.crossSection.shape === 'elliptical'
              ? config.crossSection.ellipseMajorMm
              : config.crossSection.shape === 'rectangular'
                ? config.crossSection.rectWidthMm
                : config.crossSection.diameterMm;

          return (
            <div className="space-y-3">
              <div className="space-y-3">
              {config.segments.map((seg, idx) => {
                const isSpool = seg.kind === 'spool';
                if (isSpool) {
                  spoolCounter += 1;
                  const sNum = spoolCounter;
                  const d1 = seg.spoolStartDiaMm ?? baseDuctDia;
                  const d2 = seg.spoolEndDiaMm ?? d1;
                  const isCone = Math.abs(d1 - d2) >= 0.5 && config.crossSection.shape !== 'rectangular';
                  const isSynced = Math.abs(d1 - baseDuctDia) < 0.1 && Math.abs(d2 - baseDuctDia) < 0.1;

                  return (
                    <div
                      key={seg.id}
                      className="p-3 rounded-md bg-[#0d1620] border border-[#38bdf8]/40 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-xs font-semibold text-[#38bdf8] ltr-num whitespace-nowrap">
                            {t.spoolSegmentLabel} S{sNum}
                          </span>
                          <span className="text-[10px] text-[#7dd3fc]/80 truncate">
                            {isCone ? t.spoolTypeCone : t.spoolTypeStraight}
                          </span>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            onClick={() => moveSegment(idx, -1)}
                            disabled={idx === 0}
                            title={t.moveUp}
                            className="p-1 rounded text-[#8b9bb0] hover:text-white disabled:opacity-25 cursor-pointer disabled:cursor-default"
                          >
                            <ArrowUp className="h-3 w-3" />
                          </button>
                          <button
                            onClick={() => moveSegment(idx, 1)}
                            disabled={idx === config.segments.length - 1}
                            title={t.moveDown}
                            className="p-1 rounded text-[#8b9bb0] hover:text-white disabled:opacity-25 cursor-pointer disabled:cursor-default"
                          >
                            <ArrowDown className="h-3 w-3" />
                          </button>
                          {config.segments.length > 1 && (
                            <button
                              onClick={() => removeSegment(idx)}
                              className="ms-1 text-[11px] text-[#ef4444] hover:text-[#fca5a5] flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" />
                              {t.removeSegment}
                            </button>
                          )}
                        </div>
                      </div>

                      <label className="block space-y-1">
                        <span className="text-[11px] text-[#8b9bb0]">{t.spoolLengthLabel} ({t.mm})</span>
                        <NumericField
                          min={5}
                          max={3000}
                          step={10}
                          value={seg.straightOffsetMm > 0 ? seg.straightOffsetMm : 200}
                          onChange={(v) => updateSegment(idx, { straightOffsetMm: v })}
                          className="w-full h-8 px-2 rounded bg-[#131922] border border-[#38bdf8]/40 text-xs font-mono text-[#e6edf5] focus:outline-none focus:border-[#38bdf8]"
                        />
                      </label>

                      {config.crossSection.shape === 'rectangular' ? (
                        <div className="px-2.5 py-2 rounded bg-[#131922] border border-[#253040] flex items-center justify-between text-[11px]">
                          <span className="text-[#8b9bb0]">{t.shapeRectangular}</span>
                          <span className="font-mono text-[#7dd3fc] ltr-num">
                            {config.crossSection.rectWidthMm} × {config.crossSection.rectHeightMm} {t.mm}
                          </span>
                        </div>
                      ) : (
                        <>
                          <div className="grid grid-cols-2 gap-2">
                            <label className="block space-y-1">
                              <span className="text-[11px] text-[#8b9bb0]">
                                {config.crossSection.shape === 'elliptical' ? `${t.ellipseMajor} 1` : t.spoolStartDia} ({t.mm})
                              </span>
                              <NumericField
                                min={20}
                                max={3000}
                                step={5}
                                value={seg.spoolCustomDia ? d1 : baseDuctDia}
                                onChange={(v) =>
                                  updateSegment(idx, {
                                    spoolCustomDia: true,
                                    spoolStartDiaMm: v,
                                    spoolEndDiaMm: seg.spoolCustomDia ? d2 : baseDuctDia,
                                  })
                                }
                                className="w-full h-8 px-2 rounded bg-[#131922] border border-[#38bdf8]/40 text-xs font-mono text-[#e6edf5] focus:outline-none focus:border-[#38bdf8]"
                              />
                            </label>
                            <label className="block space-y-1">
                              <span className="text-[11px] text-[#8b9bb0]">
                                {config.crossSection.shape === 'elliptical' ? `${t.ellipseMajor} 2` : t.spoolEndDia} ({t.mm})
                              </span>
                              <NumericField
                                min={20}
                                max={3000}
                                step={5}
                                value={seg.spoolCustomDia ? d2 : baseDuctDia}
                                onChange={(v) =>
                                  updateSegment(idx, {
                                    spoolCustomDia: true,
                                    spoolStartDiaMm: seg.spoolCustomDia ? d1 : baseDuctDia,
                                    spoolEndDiaMm: v,
                                  })
                                }
                                className="w-full h-8 px-2 rounded bg-[#131922] border border-[#38bdf8]/40 text-xs font-mono text-[#e6edf5] focus:outline-none focus:border-[#38bdf8]"
                              />
                            </label>
                          </div>

                          {seg.spoolCustomDia && !isSynced && (
                            <button
                              type="button"
                              onClick={() =>
                                updateSegment(idx, {
                                  spoolCustomDia: false,
                                  spoolStartDiaMm: baseDuctDia,
                                  spoolEndDiaMm: baseDuctDia,
                                })
                              }
                              className="text-[10px] text-[#7dd3fc] hover:text-white underline underline-offset-2 cursor-pointer"
                            >
                              {t.spoolSyncDia} ({baseDuctDia} {t.mm})
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  );
                }

                elbowCounter += 1;
                const eNum = elbowCounter;

                return (
                  <div
                    key={seg.id}
                    className="p-3 rounded-md bg-[#0e1319] border border-[#253040] space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#e59824] ltr-num">
                        {t.segmentLabel} E{eNum}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => moveSegment(idx, -1)}
                          disabled={idx === 0}
                          title={t.moveUp}
                          className="p-1 rounded text-[#8b9bb0] hover:text-white disabled:opacity-25 cursor-pointer disabled:cursor-default"
                        >
                          <ArrowUp className="h-3 w-3" />
                        </button>
                        <button
                          onClick={() => moveSegment(idx, 1)}
                          disabled={idx === config.segments.length - 1}
                          title={t.moveDown}
                          className="p-1 rounded text-[#8b9bb0] hover:text-white disabled:opacity-25 cursor-pointer disabled:cursor-default"
                        >
                          <ArrowDown className="h-3 w-3" />
                        </button>
                        {config.segments.length > 1 && (
                          <button
                            onClick={() => removeSegment(idx)}
                            className="ms-1 text-[11px] text-[#ef4444] hover:text-[#fca5a5] flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="h-3 w-3" />
                            {t.removeSegment}
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <label className="block space-y-1">
                        <span className="text-[11px] text-[#8b9bb0]">{t.totalAngle} ({t.deg})</span>
                        <NumericField
                          min={5}
                          max={180}
                          step={5}
                          value={seg.totalAngleDeg}
                          onChange={(v) => updateSegment(idx, { totalAngleDeg: v })}
                          className="w-full h-8 px-2 rounded bg-[#131922] border border-[#253040] text-xs font-mono text-[#e6edf5] focus:outline-none focus:border-[#e59824]"
                        />
                      </label>

                      <label className="block space-y-1">
                        <span className="text-[11px] text-[#8b9bb0]">{t.goreCount}</span>
                        <NumericField
                          min={2}
                          max={16}
                          step={1}
                          integer
                          value={seg.goreCount}
                          onChange={(v) => updateSegment(idx, { goreCount: v })}
                          className="w-full h-8 px-2 rounded bg-[#131922] border border-[#253040] text-xs font-mono text-[#e6edf5] focus:outline-none focus:border-[#e59824]"
                        />
                      </label>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <label className="block space-y-1">
                        <span className="text-[11px] text-[#8b9bb0]">{t.bendDirection}</span>
                        <select
                          value={seg.bendDirection}
                          onChange={(e) => updateSegment(idx, { bendDirection: e.target.value as BendDirectionPreset })}
                          className="w-full h-8 px-2 rounded bg-[#131922] border border-[#253040] text-xs text-[#e6edf5] focus:outline-none focus:border-[#e59824]"
                        >
                          <option value="right">{t.dirRight}</option>
                          <option value="up">{t.dirUp}</option>
                          <option value="left">{t.dirLeft}</option>
                          <option value="down">{t.dirDown}</option>
                          <option value="custom">{t.dirCustom}</option>
                        </select>
                      </label>

                      {seg.bendDirection === 'custom' && (
                        <label className="block space-y-1">
                          <span className="text-[11px] text-[#8b9bb0]">{t.rollAngle}</span>
                          <NumericField
                            min={-360}
                            max={360}
                            step={15}
                            value={seg.rollAngleDeg}
                            onChange={(v) => updateSegment(idx, { rollAngleDeg: v })}
                            className="w-full h-8 px-2 rounded bg-[#131922] border border-[#253040] text-xs font-mono text-[#e6edf5] focus:outline-none focus:border-[#e59824]"
                          />
                        </label>
                      )}
                    </div>

                    {eNum > 1 && (
                      <label className="block space-y-1 pt-2 border-t border-[#253040]">
                        <span className="text-[11px] text-[#8b9bb0]">{t.twistAngle} ({t.deg})</span>
                        <NumericField
                          min={-180}
                          max={180}
                          step={15}
                          value={seg.twistAngleDeg}
                          onChange={(v) => updateSegment(idx, { twistAngleDeg: v })}
                          className="w-full h-8 px-2 rounded bg-[#131922] border border-[#253040] text-xs font-mono text-[#e6edf5] focus:outline-none focus:border-[#e59824]"
                        />
                      </label>
                    )}

                    <label className="flex items-start gap-2 pt-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={seg.useHalfEndGores}
                        onChange={(e) => updateSegment(idx, { useHalfEndGores: e.target.checked })}
                        className="mt-0.5 accent-[#e59824]"
                      />
                      <span className="text-[11px] text-[#cbd5e1] leading-snug">{t.halfEndGores}</span>
                    </label>
                  </div>
                );
              })}

              </div>

              <div className="grid grid-cols-1 gap-2">
                <button
                  onClick={addSpool}
                  className="w-full h-8 rounded border border-dashed border-[#38bdf8]/50 hover:border-[#38bdf8] bg-[#38bdf8]/5 text-xs font-medium text-[#7dd3fc] hover:text-white flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {t.addSpoolBtn}
                </button>
                <button
                  onClick={addElbow}
                  className="w-full h-8 rounded border border-dashed border-[#324155] hover:border-[#e59824] text-xs font-medium text-[#cbd5e1] hover:text-[#fcd34d] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {t.addSegment}
                </button>
              </div>
            </div>
          );
        })()}

      {/* Section 2: Cross-Section Geometry */}
      {activeTab === 'cross' && (
          <div className="space-y-3">
            <label className="block space-y-1">
              <span className="text-[11px] text-[#8b9bb0]">{t.shape}</span>
              <select
                value={config.crossSection.shape}
                onChange={(e) => updateCross({ shape: e.target.value as CrossSectionShape })}
                className="w-full h-8 px-2.5 rounded bg-[#0b0f14] border border-[#253040] text-xs text-[#e6edf5] focus:outline-none focus:border-[#e59824]"
              >
                <option value="circular">{t.shapeCircular}</option>
                <option value="elliptical">{t.shapeElliptical}</option>
                <option value="rectangular">{t.shapeRectangular}</option>
                <option value="transition">{t.shapeTransition}</option>
              </select>
            </label>

            {/* Reference selector */}
            <div className="grid grid-cols-3 gap-1 p-0.5 rounded bg-[#0b0f14] border border-[#253040]">
              {(['ID', 'mean', 'OD'] as DimensionReference[]).map((r) => (
                <button
                  key={r}
                  onClick={() => updateCross({ dimensionRef: r })}
                  className={`py-1 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                    config.crossSection.dimensionRef === r
                      ? 'bg-[#1f2937] text-white'
                      : 'text-[#8b9bb0] hover:text-white'
                  }`}
                >
                  {r === 'ID' ? t.refID : r === 'mean' ? t.refMean : t.refOD}
                </button>
              ))}
            </div>

            {(config.crossSection.shape === 'circular' || config.crossSection.shape === 'transition') && (
              <div className="grid grid-cols-2 gap-2">
                <label className="block space-y-1">
                  <span className="text-[11px] text-[#8b9bb0]">{t.diameter} ({t.mm})</span>
                  <NumericField
                    min={40}
                    max={3000}
                    step={5}
                    value={config.crossSection.diameterMm}
                    onChange={(v) => updateCross({ diameterMm: v })}
                    className="w-full h-8 px-2 rounded bg-[#0b0f14] border border-[#253040] text-xs font-mono text-[#e6edf5] focus:outline-none focus:border-[#e59824]"
                  />
                </label>

                {config.crossSection.shape === 'transition' && (
                  <label className="block space-y-1">
                    <span className="text-[11px] text-[#8b9bb0]">{t.endDiameter} ({t.mm})</span>
                    <NumericField
                      min={40}
                      max={3000}
                      step={5}
                      value={config.crossSection.endDiameterMm}
                      onChange={(v) => updateCross({ endDiameterMm: v })}
                      className="w-full h-8 px-2 rounded bg-[#0b0f14] border border-[#253040] text-xs font-mono text-[#e6edf5] focus:outline-none focus:border-[#e59824]"
                    />
                  </label>
                )}
              </div>
            )}

            {config.crossSection.shape === 'elliptical' && (
              <div className="grid grid-cols-2 gap-2">
                <label className="block space-y-1">
                  <span className="text-[11px] text-[#8b9bb0]">{t.ellipseMajor} ({t.mm})</span>
                  <NumericField
                    min={40}
                    max={3000}
                    step={10}
                    value={config.crossSection.ellipseMajorMm}
                    onChange={(v) => updateCross({ ellipseMajorMm: v })}
                    className="w-full h-8 px-2 rounded bg-[#0b0f14] border border-[#253040] text-xs font-mono text-[#e6edf5] focus:outline-none focus:border-[#e59824]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] text-[#8b9bb0]">{t.ellipseMinor} ({t.mm})</span>
                  <NumericField
                    min={40}
                    max={3000}
                    step={10}
                    value={config.crossSection.ellipseMinorMm}
                    onChange={(v) => updateCross({ ellipseMinorMm: v })}
                    className="w-full h-8 px-2 rounded bg-[#0b0f14] border border-[#253040] text-xs font-mono text-[#e6edf5] focus:outline-none focus:border-[#e59824]"
                  />
                </label>
              </div>
            )}

            {config.crossSection.shape === 'rectangular' && (
              <div className="grid grid-cols-2 gap-2">
                <label className="block space-y-1">
                  <span className="text-[11px] text-[#8b9bb0]">{t.rectWidth} ({t.mm})</span>
                  <NumericField
                    min={40}
                    max={3000}
                    step={10}
                    value={config.crossSection.rectWidthMm}
                    onChange={(v) => updateCross({ rectWidthMm: v })}
                    className="w-full h-8 px-2 rounded bg-[#0b0f14] border border-[#253040] text-xs font-mono text-[#e6edf5] focus:outline-none focus:border-[#e59824]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] text-[#8b9bb0]">{t.rectHeight} ({t.mm})</span>
                  <NumericField
                    min={40}
                    max={3000}
                    step={10}
                    value={config.crossSection.rectHeightMm}
                    onChange={(v) => updateCross({ rectHeightMm: v })}
                    className="w-full h-8 px-2 rounded bg-[#0b0f14] border border-[#253040] text-xs font-mono text-[#e6edf5] focus:outline-none focus:border-[#e59824]"
                  />
                </label>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <label className="block space-y-1">
                <span className="text-[11px] text-[#8b9bb0]">{t.radiusMode}</span>
                <select
                  value={config.crossSection.radiusMode}
                  onChange={(e) => updateCross({ radiusMode: e.target.value as 'CLR' | 'RD_ratio' })}
                  className="w-full h-8 px-2 rounded bg-[#0b0f14] border border-[#253040] text-xs text-[#e6edf5] focus:outline-none focus:border-[#e59824]"
                >
                  <option value="RD_ratio">{t.modeRD}</option>
                  <option value="CLR">{t.modeCLR}</option>
                </select>
              </label>

              {config.crossSection.radiusMode === 'RD_ratio' ? (
                <label className="block space-y-1">
                  <span className="text-[11px] text-[#8b9bb0]">{t.rdRatio}</span>
                  <NumericField
                    min={0.6}
                    max={5}
                    step={0.1}
                    value={config.crossSection.rdRatio}
                    onChange={(v) => updateCross({ rdRatio: v })}
                    className="w-full h-8 px-2 rounded bg-[#0b0f14] border border-[#253040] text-xs font-mono text-[#e6edf5] focus:outline-none focus:border-[#e59824]"
                  />
                </label>
              ) : (
                <label className="block space-y-1">
                  <span className="text-[11px] text-[#8b9bb0]">{t.bendRadius} ({t.mm})</span>
                  <NumericField
                    min={40}
                    max={6000}
                    step={10}
                    value={config.crossSection.clrMm}
                    onChange={(v) => updateCross({ clrMm: v })}
                    className="w-full h-8 px-2 rounded bg-[#0b0f14] border border-[#253040] text-xs font-mono text-[#e6edf5] focus:outline-none focus:border-[#e59824]"
                  />
                </label>
              )}
            </div>

            {result.bom.requiresCadVerification && (
              <div className="p-2.5 rounded border border-[#f59e0b]/40 bg-[#1c1810] flex items-start gap-2">
                <AlertTriangle className="h-3.5 w-3.5 text-[#f59e0b] shrink-0 mt-0.5" />
                <span className="text-[11px] text-[#fde68a] leading-snug">
                  {t.reducerWarningBanner}
                </span>
              </div>
            )}
          </div>
        )}

      {/* Section 3: Material, Forming, Weld & Kerf */}
      {activeTab === 'material' && (
          <div className="space-y-3">
            <label className="block space-y-1">
              <span className="text-[11px] text-[#8b9bb0]">{t.material}</span>
              <select
                value={config.material.materialId}
                onChange={(e) => updateMaterial({ materialId: e.target.value as MaterialId })}
                className="w-full h-8 px-2.5 rounded bg-[#0b0f14] border border-[#253040] text-xs text-[#e6edf5] focus:outline-none focus:border-[#e59824]"
              >
                {MATERIAL_LIST.map((m) => (
                  <option key={m.id} value={m.id}>
                    {lang === 'ar' ? m.nameAr : m.nameEn}
                  </option>
                ))}
              </select>
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="block space-y-1">
                <span className="text-[11px] text-[#8b9bb0]">{t.thickness} ({t.mm})</span>
                <NumericField
                  min={0.5}
                  max={20}
                  step={0.5}
                  value={config.material.thicknessMm}
                  onChange={(v) => updateMaterial({ thicknessMm: v })}
                  className="w-full h-8 px-2 rounded bg-[#0b0f14] border border-[#253040] text-xs font-mono text-[#e6edf5] focus:outline-none focus:border-[#e59824]"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] text-[#8b9bb0]">{t.kFactor}</span>
                <NumericField
                  min={0.2}
                  max={0.6}
                  step={0.01}
                  disabled={config.material.autoKFactor}
                  value={config.material.autoKFactor ? matSpec.getKFactor(config.material.thicknessMm) : config.material.kFactor}
                  onChange={(v) => updateMaterial({ kFactor: v })}
                  className="w-full h-8 px-2 rounded bg-[#0b0f14] border border-[#253040] text-xs font-mono text-[#e6edf5] disabled:opacity-60 focus:outline-none focus:border-[#e59824]"
                />
              </label>
            </div>

            <div className="flex items-center justify-between text-[11px]">
              <label className="flex items-center gap-1.5 cursor-pointer text-[#cbd5e1]">
                <input
                  type="checkbox"
                  checked={config.material.autoKFactor}
                  onChange={(e) => updateMaterial({ autoKFactor: e.target.checked })}
                  className="accent-[#e59824]"
                />
                {t.autoKFactor}
              </label>
              <span className="font-mono text-[#38bdf8] ltr-num">
                Dn={result.bom.effectiveNeutralDiaMm.toFixed(1)}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1 border-t border-[#253040]">
              <label className="block space-y-1">
                <span className="text-[11px] text-[#8b9bb0]">{t.weldType}</span>
                <select
                  value={config.material.weldType}
                  onChange={(e) => updateMaterial({ weldType: e.target.value as 'MIG_CO2' | 'LASER' })}
                  className="w-full h-8 px-2 rounded bg-[#0b0f14] border border-[#253040] text-xs text-[#e6edf5] focus:outline-none focus:border-[#e59824]"
                >
                  <option value="MIG_CO2">CO2 / MIG</option>
                  <option value="LASER">Laser Welding</option>
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] text-[#8b9bb0]">{t.seamType}</span>
                <select
                  value={config.material.seamType}
                  onChange={(e) => updateMaterial({ seamType: e.target.value as 'overlap' | 'butt_gap' })}
                  className="w-full h-8 px-2 rounded bg-[#0b0f14] border border-[#253040] text-xs text-[#e6edf5] focus:outline-none focus:border-[#e59824]"
                >
                  <option value="butt_gap">{t.seamButtGap}</option>
                  <option value="overlap">{t.seamOverlap}</option>
                </select>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {config.material.seamType === 'overlap' ? (
                <label className="block space-y-1">
                  <span className="text-[11px] text-[#8b9bb0]">{t.seamAllowance} ({t.mm})</span>
                  <NumericField
                    min={0}
                    max={40}
                    step={1}
                    value={config.material.seamAllowanceMm}
                    onChange={(v) => updateMaterial({ seamAllowanceMm: v })}
                    className="w-full h-8 px-2 rounded bg-[#0b0f14] border border-[#253040] text-xs font-mono text-[#e6edf5] focus:outline-none focus:border-[#e59824]"
                  />
                </label>
              ) : (
                <label className="block space-y-1">
                  <span className="text-[11px] text-[#8b9bb0]">{t.buttWeldGap} ({t.mm})</span>
                  <NumericField
                    min={0}
                    max={6}
                    step={0.2}
                    value={config.material.buttWeldGapMm}
                    onChange={(v) => updateMaterial({ buttWeldGapMm: v })}
                    className="w-full h-8 px-2 rounded bg-[#0b0f14] border border-[#253040] text-xs font-mono text-[#e6edf5] focus:outline-none focus:border-[#e59824]"
                  />
                </label>
              )}

              <label className="block space-y-1">
                <span className="text-[11px] text-[#8b9bb0]">{t.laserPower}</span>
                <select
                  value={config.material.laserPowerKw}
                  onChange={(e) => updateMaterial({ laserPowerKw: Number(e.target.value) as 3 | 6 })}
                  className="w-full h-8 px-2 rounded bg-[#0b0f14] border border-[#253040] text-xs font-mono text-[#e6edf5] focus:outline-none focus:border-[#e59824]"
                >
                  <option value={3}>3 kW</option>
                  <option value={6}>6 kW</option>
                </select>
              </label>
            </div>

            {/* Safe Kerf Offset Mode */}
            <label className="block space-y-1 pt-1 border-t border-[#253040]">
              <span className="text-[11px] text-[#8b9bb0]">{t.kerfMode}</span>
              <select
                value={config.material.kerfMode}
                onChange={(e) => updateMaterial({ kerfMode: e.target.value as 'defer_cypcut' | 'apply_dxf' })}
                className="w-full h-8 px-2 rounded bg-[#0b0f14] border border-[#253040] text-xs text-[#e6edf5] focus:outline-none focus:border-[#e59824]"
              >
                <option value="defer_cypcut">{t.kerfDefer}</option>
                <option value="apply_dxf">{t.kerfApply}</option>
              </select>
            </label>

            {config.material.kerfMode === 'apply_dxf' && (
              <div className="grid grid-cols-2 gap-2">
                <label className="block space-y-1">
                  <span className="text-[11px] text-[#8b9bb0]">{t.kerfWidth} ({t.mm})</span>
                  <NumericField
                    min={0.05}
                    max={2.0}
                    step={0.02}
                    value={config.material.kerfWidthMm}
                    onChange={(v) => updateMaterial({ kerfWidthMm: v })}
                    className="w-full h-8 px-2 rounded bg-[#0b0f14] border border-[#253040] text-xs font-mono text-[#e6edf5] focus:outline-none focus:border-[#e59824]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] text-[#8b9bb0]">{t.miterLimit}</span>
                  <NumericField
                    min={1.1}
                    max={5.0}
                    step={0.1}
                    value={config.material.miterLimit}
                    onChange={(v) => updateMaterial({ miterLimit: v })}
                    className="w-full h-8 px-2 rounded bg-[#0b0f14] border border-[#253040] text-xs font-mono text-[#e6edf5] focus:outline-none focus:border-[#e59824]"
                  />
                </label>
              </div>
            )}
          </div>
        )}

      {/* Section 4: DXF Export & Layer Settings */}
      {activeTab === 'dxf' && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <label className="block space-y-1">
                <span className="text-[11px] text-[#8b9bb0]">{t.dxfVersion}</span>
                <select
                  value={config.dxf.version}
                  onChange={(e) => onChange({ ...config, dxf: { ...config.dxf, version: e.target.value as 'R12' | 'R2000' } })}
                  className="w-full h-8 px-2 rounded bg-[#0b0f14] border border-[#253040] text-xs font-mono text-[#e6edf5] focus:outline-none focus:border-[#e59824]"
                >
                  <option value="R2000">R2000 (LWPOLYLINE)</option>
                  <option value="R12">R12 (POLYLINE)</option>
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] text-[#8b9bb0]">{t.samplesPerGore}</span>
                <NumericField
                  min={24}
                  max={180}
                  step={12}
                  integer
                  value={config.dxf.samplesPerGore}
                  onChange={(v) => onChange({ ...config, dxf: { ...config.dxf, samplesPerGore: v } })}
                  className="w-full h-8 px-2 rounded bg-[#0b0f14] border border-[#253040] text-xs font-mono text-[#e6edf5] focus:outline-none focus:border-[#e59824]"
                />
              </label>
            </div>

            <label className="block space-y-1">
              <span className="text-[11px] text-[#8b9bb0]">{t.layoutMode}</span>
              <select
                value={config.dxf.layoutMode}
                onChange={(e) =>
                  onChange({
                    ...config,
                    dxf: { ...config.dxf, layoutMode: e.target.value as 'packed_sheet' | 'individual_row' },
                  })
                }
                className="w-full h-8 px-2 rounded bg-[#0b0f14] border border-[#253040] text-xs text-[#e6edf5] focus:outline-none focus:border-[#e59824]"
              >
                <option value="packed_sheet">{t.layoutPacked}</option>
                <option value="individual_row">{t.layoutRow}</option>
              </select>
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="block space-y-1">
                <span className="text-[11px] text-[#8b9bb0]">{t.sheetWidth} ({t.mm})</span>
                <NumericField
                  min={500}
                  max={4000}
                  step={100}
                  value={config.dxf.sheetWidthMm}
                  onChange={(v) => onChange({ ...config, dxf: { ...config.dxf, sheetWidthMm: v } })}
                  className="w-full h-8 px-2 rounded bg-[#0b0f14] border border-[#253040] text-xs font-mono text-[#e6edf5] focus:outline-none focus:border-[#e59824]"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] text-[#8b9bb0]">{t.partSpacing} ({t.mm})</span>
                <NumericField
                  min={4}
                  max={100}
                  step={2}
                  value={config.dxf.partSpacingMm}
                  onChange={(v) => onChange({ ...config, dxf: { ...config.dxf, partSpacingMm: v } })}
                  className="w-full h-8 px-2 rounded bg-[#0b0f14] border border-[#253040] text-xs font-mono text-[#e6edf5] focus:outline-none focus:border-[#e59824]"
                />
              </label>
            </div>

            <label className="flex items-center gap-2 cursor-pointer text-xs text-[#cbd5e1]">
              <input
                type="checkbox"
                checked={config.dxf.includeLeadInOut}
                onChange={(e) => onChange({ ...config, dxf: { ...config.dxf, includeLeadInOut: e.target.checked } })}
                className="accent-[#e59824]"
              />
              {t.leadInOut}
            </label>

            {config.dxf.includeLeadInOut && (
              <div className="grid grid-cols-2 gap-2">
                <label className="block space-y-1">
                  <span className="text-[11px] text-[#8b9bb0]">{t.leadInLen} ({t.mm})</span>
                  <NumericField
                    min={1}
                    max={25}
                    step={1}
                    value={config.dxf.leadInLengthMm}
                    onChange={(v) => onChange({ ...config, dxf: { ...config.dxf, leadInLengthMm: v } })}
                    className="w-full h-8 px-2 rounded bg-[#0b0f14] border border-[#253040] text-xs font-mono text-[#e6edf5] focus:outline-none focus:border-[#e59824]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] text-[#8b9bb0]">{t.leadInAngle} ({t.deg})</span>
                  <NumericField
                    min={10}
                    max={90}
                    step={5}
                    value={config.dxf.leadInAngleDeg}
                    onChange={(v) => onChange({ ...config, dxf: { ...config.dxf, leadInAngleDeg: v } })}
                    className="w-full h-8 px-2 rounded bg-[#0b0f14] border border-[#253040] text-xs font-mono text-[#e6edf5] focus:outline-none focus:border-[#e59824]"
                  />
                </label>
              </div>
            )}

            {/* Optional Connected Single-Piece 5mm Tab */}
            <div className="pt-2 border-t border-[#253040] space-y-2">
              <label className="flex items-start gap-2 cursor-pointer text-xs text-[#e6edf5]">
                <input
                  type="checkbox"
                  checked={Boolean(config.dxf.connectWithTabs)}
                  onChange={(e) =>
                    onChange({
                      ...config,
                      dxf: { ...config.dxf, connectWithTabs: e.target.checked },
                    })
                  }
                  className="mt-0.5 accent-[#e59824]"
                />
                <span className="leading-snug">{t.connectTabsToggle}</span>
              </label>

              {config.dxf.connectWithTabs && (
                <div className="space-y-2">
                  <label className="flex items-start gap-2 text-[11px] text-[#fcd34d] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(config.dxf.tabFullLine)}
                      onChange={(e) =>
                        onChange({
                          ...config,
                          dxf: { ...config.dxf, tabFullLine: e.target.checked },
                        })
                      }
                      className="mt-0.5 accent-[#e59824]"
                    />
                    <span className="leading-snug">{t.tabFullLineLabel}</span>
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <label className={`block space-y-1 ${config.dxf.tabFullLine ? 'opacity-45' : ''}`}>
                      <span className="text-[11px] text-[#8b9bb0]">{t.tabWidthLabel} ({t.mm})</span>
                      <NumericField
                        min={0.5}
                        step={0.5}
                        disabled={Boolean(config.dxf.tabFullLine)}
                        value={config.dxf.tabWidthMm ?? 5}
                        onChange={(v) => onChange({ ...config, dxf: { ...config.dxf, tabWidthMm: v } })}
                        className="w-full h-8 px-2 rounded bg-[#0b0f14] border border-[#e59824]/50 text-xs font-mono text-[#e6edf5] focus:outline-none focus:border-[#e59824] disabled:cursor-not-allowed"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[11px] text-[#8b9bb0]">{t.tabGapLabel} ({t.mm})</span>
                      <NumericField
                        min={0}
                        max={80}
                        step={0.5}
                        value={config.dxf.tabGapMm ?? 4}
                        onChange={(v) => onChange({ ...config, dxf: { ...config.dxf, tabGapMm: v } })}
                        className="w-full h-8 px-2 rounded bg-[#0b0f14] border border-[#253040] text-xs font-mono text-[#e6edf5] focus:outline-none focus:border-[#e59824]"
                      />
                    </label>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}

import { useMemo } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Code2,
  Download,
  FileJson,
  X,
  XCircle,
} from 'lucide-react';
import type { Translations } from '../data/i18n';
import { buildDxfString } from '../engine/dxfWriter';
import { buildPythonHelperScript, downloadTextFile } from '../engine/exporters';
import type { ComputedElbowResult, DxfVersion, JobConfig, Language } from '../types/duct';
import { NumericField } from './NumericField';

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  config: JobConfig;
  result: ComputedElbowResult;
  lang: Language;
  t: Translations;
  selectedGoreUid: string | null;
  onChangeVersion: (v: DxfVersion) => void;
  onUpdateDxf: (patch: Partial<JobConfig['dxf']>) => void;
}

export function ExportModal({
  open,
  onClose,
  config,
  result,
  lang,
  t,
  selectedGoreUid,
  onChangeVersion,
  onUpdateDxf,
}: ExportModalProps) {
  const activeGore = result.gores.find((g) => g.uid === selectedGoreUid) ?? result.gores[0];

  const liveBundle = useMemo(() => {
    if (!open) return null;
    return buildDxfString(config, result, undefined, config.dxf.version);
  }, [open, config, result]);

  if (!open || !liveBundle) return null;

  const { audit } = liveBundle;
  const safeName = config.jobId.toLowerCase().replace(/[^a-z0-9_-]/g, '_') || 'elbow_job';

  const handleDownloadFullDxf = () => {
    downloadTextFile(`${safeName}_${config.dxf.version}.dxf`, liveBundle.content, 'application/dxf');
  };

  const handleDownloadSingleDxf = () => {
    if (!activeGore) return;
    const single = buildDxfString(config, result, [activeGore], config.dxf.version);
    downloadTextFile(`${activeGore.partCode}_${config.dxf.version}.dxf`, single.content, 'application/dxf');
  };

  const handleDownloadPython = () => {
    const py = buildPythonHelperScript(config);
    downloadTextFile(`ductforge_${safeName}.py`, py, 'text/x-python;charset=utf-8');
  };

  const handleDownloadJson = () => {
    downloadTextFile(
      `${safeName}_config.json`,
      JSON.stringify(config, null, 2),
      'application/json;charset=utf-8',
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-2xl border border-[#324155] bg-[#131922] rounded-md shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-[#253040]">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-[#e6edf5]">{t.exportModalTitle}</h2>
            <p className="text-xs text-[#8b9bb0]">{t.exportModalSubtitle}</p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded text-[#8b9bb0] hover:text-white hover:bg-[#1a222d] transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-5">
          {/* Version Selector */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center p-0.5 rounded-md bg-[#0b0f14] border border-[#253040]">
              {(['R2000', 'R12'] as DxfVersion[]).map((ver) => (
                <button
                  key={ver}
                  onClick={() => onChangeVersion(ver)}
                  className={`px-3.5 py-1.5 text-xs font-mono font-medium rounded transition-colors cursor-pointer ${
                    config.dxf.version === ver
                      ? 'bg-[#e59824] text-[#0b0f14]'
                      : 'text-[#8b9bb0] hover:text-white'
                  }`}
                >
                  {ver === 'R2000' ? 'R2000 (LWPOLYLINE)' : 'R12 (POLYLINE/SEQEND)'}
                </button>
              ))}
            </div>

            <div className={`flex items-center gap-1.5 text-xs font-semibold ${audit.passed ? 'text-[#10b981]' : 'text-[#f59e0b]'}`}>
              {audit.passed ? <CheckCircle2 className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
              <span>{audit.passed ? t.auditPassed : t.auditAttention}</span>
            </div>
          </div>

          {/* Optional Single-Piece Connected 5mm Tab Option in Export */}
          <div className="p-3.5 rounded-md border border-[#253040] bg-[#0e1319] space-y-2.5">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(config.dxf.connectWithTabs)}
                onChange={(e) => onUpdateDxf({ connectWithTabs: e.target.checked })}
                className="mt-0.5 accent-[#e59824]"
              />
              <div className="space-y-0.5">
                <span className="text-xs font-semibold text-[#e6edf5]">
                  {t.connectTabsToggle}
                </span>
                <p className="text-[11px] text-[#8b9bb0] leading-relaxed">
                  {t.connectTabsDesc}
                </p>
              </div>
            </label>

            {config.dxf.connectWithTabs && (
              <div className="space-y-2.5 pt-1 ps-6">
                <label className="flex items-start gap-2 text-xs text-[#fcd34d] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(config.dxf.tabFullLine)}
                    onChange={(e) => onUpdateDxf({ tabFullLine: e.target.checked })}
                    className="mt-0.5 accent-[#e59824]"
                  />
                  <span className="leading-snug">{t.tabFullLineLabel}</span>
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <label className={`block space-y-1 ${config.dxf.tabFullLine ? 'opacity-45' : ''}`}>
                    <span className="text-[11px] text-[#8b9bb0]">{t.tabWidthLabel} ({t.mm})</span>
                    <NumericField
                      min={0.5}
                      step={0.5}
                      disabled={Boolean(config.dxf.tabFullLine)}
                      value={config.dxf.tabWidthMm ?? 5}
                      onChange={(v) => onUpdateDxf({ tabWidthMm: v })}
                      className="w-full h-8 px-2.5 rounded bg-[#131922] border border-[#e59824]/60 text-xs font-mono text-[#e6edf5] focus:outline-none focus:border-[#e59824] disabled:cursor-not-allowed"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] text-[#8b9bb0]">{t.tabGapLabel} ({t.mm})</span>
                    <NumericField
                      min={0}
                      max={80}
                      step={0.5}
                      value={config.dxf.tabGapMm ?? 4}
                      onChange={(v) => onUpdateDxf({ tabGapMm: v })}
                      className="w-full h-8 px-2.5 rounded bg-[#131922] border border-[#253040] text-xs font-mono text-[#e6edf5] focus:outline-none focus:border-[#e59824]"
                    />
                  </label>
                </div>
              </div>
            )}
          </div>

          {/* Reducer warning reminder */}
          {result.bom.requiresCadVerification && (
            <div className="p-3 rounded border border-[#f59e0b]/40 bg-[#1c1810] flex items-start gap-2.5 text-xs text-[#fde68a]">
              <AlertTriangle className="h-4 w-4 text-[#f59e0b] shrink-0 mt-0.5" />
              <span>{t.reducerWarningBanner}</span>
            </div>
          )}

          {/* Structural DXF Audit Matrix */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            {[
              { label: t.openLoopsLabel, val: String(audit.openCutLoops), ok: audit.openCutLoops === 0 },
              { label: t.selfIntLabel, val: String(audit.selfIntersections), ok: audit.selfIntersections === 0 },
              { label: t.dupsRemovedLabel, val: String(audit.duplicateVerticesRemoved), ok: true },
              { label: t.tablesValidLabel, val: audit.hasValidTables ? t.yes : t.no, ok: audit.hasValidTables },
              { label: t.handlesValidLabel, val: audit.hasUniqueHandles ? t.yes : t.no, ok: audit.hasUniqueHandles },
              {
                label: t.r12RuleLabel,
                val: config.dxf.version === 'R12' ? (audit.usesLwPolylineInR12 ? t.no : t.yes) : 'N/A (R2000)',
                ok: !audit.usesLwPolylineInR12,
              },
            ].map((row) => (
              <div
                key={row.label}
                className="flex items-center justify-between px-3 py-2 rounded border border-[#253040] bg-[#0e1319]"
              >
                <span className="text-[#8b9bb0]">{row.label}</span>
                <span className={`font-mono font-semibold flex items-center gap-1.5 ltr-num ${row.ok ? 'text-[#10b981]' : 'text-[#ef4444]'}`}>
                  {row.ok ? <CheckCircle2 className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />}
                  {row.val}
                </span>
              </div>
            ))}
          </div>

          {/* Layer Entity Breakdown */}
          <div className="space-y-2">
            <h3 className="text-xs font-semibold text-[#cbd5e1]">{t.entitySummary}</h3>
            <div className="grid grid-cols-4 border border-[#253040] rounded-md bg-[#0e1319] divide-x rtl:divide-x-reverse divide-[#253040] text-center">
              {([
                ['CUT', audit.entityCounts.CUT, '#f59e0b'],
                ['MARK', audit.entityCounts.MARK, '#38bdf8'],
                ['DRILL', audit.entityCounts.DRILL, '#34d399'],
                ['TEXT', audit.entityCounts.TEXT, '#cbd5e1'],
              ] as const).map(([layer, count, color]) => (
                <div key={layer} className="py-2.5">
                  <div className="font-mono text-[11px] font-medium" style={{ color }}>
                    {layer}
                  </div>
                  <div className="font-mono text-sm font-semibold text-[#e6edf5] ltr-num mt-0.5">
                    {count}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Download Actions */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            <button
              onClick={handleDownloadFullDxf}
              className="px-4 py-2.5 rounded bg-[#e59824] hover:bg-[#f0a93b] text-xs font-semibold text-[#0b0f14] flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Download className="h-4 w-4" />
              {t.downloadPackedDxf}
            </button>
            <button
              onClick={handleDownloadSingleDxf}
              className="px-4 py-2.5 rounded border border-[#324155] bg-[#1a222d] hover:bg-[#243040] text-xs font-medium text-[#e6edf5] flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Download className="h-4 w-4 text-[#f59e0b]" />
              {t.downloadSingleDxf}
            </button>
            <button
              onClick={handleDownloadPython}
              className="px-4 py-2.5 rounded border border-[#324155] bg-[#1a222d] hover:bg-[#243040] text-xs font-medium text-[#e6edf5] flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Code2 className="h-4 w-4 text-[#38bdf8]" />
              {t.downloadPython}
            </button>
            <button
              onClick={handleDownloadJson}
              className="px-4 py-2.5 rounded border border-[#324155] bg-[#1a222d] hover:bg-[#243040] text-xs font-medium text-[#e6edf5] flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <FileJson className="h-4 w-4 text-[#34d399]" />
              {t.downloadConfigJson}
            </button>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-[#253040] bg-[#0e1319] flex items-center justify-between text-[11px] text-[#8b9bb0]">
          <span className="font-mono ltr-num">
            {lang === 'ar'
              ? `Sheet ${result.bom.sheetWidthMm.toFixed(0)} × ${result.bom.sheetLengthMm.toFixed(0)} mm · ${config.dxf.version}`
              : `Sheet ${result.bom.sheetWidthMm.toFixed(0)} × ${result.bom.sheetLengthMm.toFixed(0)} mm · ${config.dxf.version}`}
          </span>
          <button
            onClick={onClose}
            className="px-3 py-1 rounded border border-[#253040] hover:text-white transition-colors cursor-pointer"
          >
            {t.close}
          </button>
        </div>
      </div>
    </div>
  );
}

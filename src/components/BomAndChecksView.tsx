import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileJson,
  Info,
  Play,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import type { Translations } from '../data/i18n';
import { buildBomCsv, buildBomJson, downloadTextFile } from '../engine/exporters';
import { runGoldenTestSuite } from '../engine/goldenTests';
import type { ComputedElbowResult, GoldenTestCaseResult, JobConfig, Language } from '../types/duct';

interface BomAndChecksViewProps {
  config: JobConfig;
  result: ComputedElbowResult;
  lang: Language;
  t: Translations;
  onInspectGore2D: (uid: string) => void;
}

export function BomAndChecksView({
  config,
  result,
  lang,
  t,
  onInspectGore2D,
}: BomAndChecksViewProps) {
  const [goldenResults, setGoldenResults] = useState<GoldenTestCaseResult[]>(() =>
    runGoldenTestSuite(config),
  );

  const handleRunGolden = () => {
    setGoldenResults(runGoldenTestSuite(config));
  };

  const handleExportCsv = () => {
    const csv = buildBomCsv(config, result);
    downloadTextFile(`${config.jobId}_BOM.csv`, csv, 'text/csv;charset=utf-8');
  };

  const handleExportJson = () => {
    const json = buildBomJson(config, result);
    downloadTextFile(`${config.jobId}_BOM.json`, json, 'application/json;charset=utf-8');
  };

  const allGoldenPassed = goldenResults.every((r) => r.passed);

  return (
    <div className="flex-1 w-full h-full overflow-y-auto bg-[#0b0f14] p-5 md:p-6 space-y-6">
      {/* KPI Summary Strip (clean single-level surface with hairline dividers) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 border border-[#253040] rounded-md bg-[#131922] divide-y sm:divide-y-0 sm:divide-x sm:rtl:divide-x-reverse divide-[#253040]">
        <div className="p-3.5">
          <p className="text-[11px] text-[#8b9bb0]">{t.totalPieces}</p>
          <p className="mt-1 font-mono text-lg font-semibold text-[#e6edf5] ltr-num">
            {result.bom.totalPieces}
          </p>
        </div>
        <div className="p-3.5">
          <p className="text-[11px] text-[#8b9bb0]">{t.totalWeight}</p>
          <p className="mt-1 font-mono text-lg font-semibold text-[#e6edf5] ltr-num">
            {result.bom.totalWeightKg.toFixed(2)} <span className="text-xs text-[#8b9bb0] font-normal">{t.kg}</span>
          </p>
        </div>
        <div className="p-3.5">
          <p className="text-[11px] text-[#8b9bb0]">{t.totalCutLen}</p>
          <p className="mt-1 font-mono text-lg font-semibold text-[#e6edf5] ltr-num">
            {result.bom.totalCutLengthM.toFixed(2)} <span className="text-xs text-[#8b9bb0] font-normal">m</span>
          </p>
        </div>
        <div className="p-3.5">
          <p className="text-[11px] text-[#8b9bb0]">{t.sheetUtil}</p>
          <p className="mt-1 font-mono text-lg font-semibold text-[#e59824] ltr-num">
            {result.bom.sheetUtilizationPct.toFixed(1)}%
          </p>
        </div>
        <div className="p-3.5">
          <p className="text-[11px] text-[#8b9bb0]">{t.neutralDiaShort}</p>
          <p className="mt-1 font-mono text-lg font-semibold text-[#38bdf8] ltr-num">
            {result.bom.effectiveNeutralDiaMm.toFixed(1)} <span className="text-xs text-[#8b9bb0] font-normal">{t.mm}</span>
          </p>
        </div>
        <div className="p-3.5">
          <p className="text-[11px] text-[#8b9bb0]">{t.taperRatio}</p>
          <p className={`mt-1 font-mono text-lg font-semibold ltr-num ${result.bom.requiresCadVerification ? 'text-[#f59e0b]' : 'text-[#e6edf5]'}`}>
            {result.bom.taperRatio.toFixed(2)}×
          </p>
        </div>
      </div>

      {/* Bill of Materials Table */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-[#e6edf5]">{t.bomTitle}</h2>
          <div className="flex items-center gap-2">
            <button
              onClick={handleExportCsv}
              className="px-3 py-1.5 rounded border border-[#253040] bg-[#131922] hover:bg-[#1a222d] text-xs font-medium text-[#e6edf5] flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              {t.exportCsv}
            </button>
            <button
              onClick={handleExportJson}
              className="px-3 py-1.5 rounded border border-[#253040] bg-[#131922] hover:bg-[#1a222d] text-xs font-medium text-[#e6edf5] flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileJson className="h-3.5 w-3.5" />
              {t.exportBomJson}
            </button>
          </div>
        </div>

        <div className="border border-[#253040] rounded-md bg-[#131922] overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-[#253040] text-[#8b9bb0] bg-[#0e1319]">
                <th className="py-2.5 px-3 text-start font-medium whitespace-nowrap">{t.colCode}</th>
                <th className="py-2.5 px-3 text-start font-medium whitespace-nowrap">{t.colSegment}</th>
                <th className="py-2.5 px-3 text-start font-medium whitespace-nowrap">{t.colRole}</th>
                <th className="py-2.5 px-3 text-end font-medium whitespace-nowrap">{t.colAngle}</th>
                <th className="py-2.5 px-3 text-end font-medium whitespace-nowrap">{t.colCircumference}</th>
                <th className="py-2.5 px-3 text-end font-medium whitespace-nowrap">{t.colHeightMinMax}</th>
                <th className="py-2.5 px-3 text-end font-medium whitespace-nowrap">{t.colWeight}</th>
                <th className="py-2.5 px-3 text-end font-medium whitespace-nowrap">{t.colCutLen}</th>
                <th className="py-2.5 px-3 text-start font-medium whitespace-nowrap">{t.colStatus}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#253040]/70">
              {result.gores.map((g) => (
                <tr
                  key={g.uid}
                  onClick={() => onInspectGore2D(g.uid)}
                  className="hover:bg-[#1a222d] transition-colors cursor-pointer"
                >
                  <td className="py-2 px-3 font-mono font-medium text-[#e59824] whitespace-nowrap ltr-num">
                    {g.partCode}
                  </td>
                  <td className="py-2 px-3 font-mono text-[#cbd5e1] whitespace-nowrap ltr-num">
                    {g.role === 'SPOOL' ? `S${g.segmentIndex}` : `E${g.segmentIndex}`} · {g.matchStartLabel}→{g.matchEndLabel}
                  </td>
                  <td className="py-2 px-3 font-mono text-[#8b9bb0] whitespace-nowrap ltr-num">
                    {g.role}
                  </td>
                  <td className="py-2 px-3 font-mono text-end text-[#e6edf5] whitespace-nowrap ltr-num">
                    {g.includedAngleDeg.toFixed(1)}° ({g.cutAngleDeg.toFixed(2)}°/side)
                  </td>
                  <td className="py-2 px-3 font-mono text-end text-[#e6edf5] whitespace-nowrap ltr-num">
                    {g.circumferenceMm.toFixed(1)} {t.mm}
                  </td>
                  <td className="py-2 px-3 font-mono text-end text-[#cbd5e1] whitespace-nowrap ltr-num">
                    {g.flatHeightMinMm.toFixed(1)} / {g.flatHeightMaxMm.toFixed(1)}
                  </td>
                  <td className="py-2 px-3 font-mono text-end text-[#e6edf5] whitespace-nowrap ltr-num">
                    {g.weightKg.toFixed(2)} {t.kg}
                  </td>
                  <td className="py-2 px-3 font-mono text-end text-[#cbd5e1] whitespace-nowrap ltr-num">
                    {g.cutLengthMm.toFixed(0)} {t.mm}
                  </td>
                  <td className="py-2 px-3 whitespace-nowrap">
                    {g.needsCadVerification || g.flat.kerfSelfIntersection ? (
                      <span className="inline-flex items-center gap-1 text-[#f59e0b] font-medium">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        {t.statusCheck}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[#10b981] font-medium">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {t.statusOk}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Validation Diagnostics */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-[#e6edf5]">{t.validationTitle}</h2>
        {result.issues.length === 0 ? (
          <div className="p-4 rounded-md border border-[#10b981]/30 bg-[#0d1f18] flex items-center gap-2.5 text-sm text-[#a7f3d0]">
            <CheckCircle2 className="h-4 w-4 text-[#10b981] shrink-0" />
            <span>{t.noIssues}</span>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {result.issues.map((issue) => (
              <div
                key={issue.id}
                className={`p-3.5 rounded-md border ${
                  issue.severity === 'error'
                    ? 'border-[#ef4444]/40 bg-[#1f1214]'
                    : issue.severity === 'warning'
                      ? 'border-[#f59e0b]/40 bg-[#1c1810]'
                      : 'border-[#38bdf8]/30 bg-[#0f1822]'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  {issue.severity === 'error' ? (
                    <ShieldAlert className="h-4 w-4 text-[#ef4444] shrink-0 mt-0.5" />
                  ) : issue.severity === 'warning' ? (
                    <AlertTriangle className="h-4 w-4 text-[#f59e0b] shrink-0 mt-0.5" />
                  ) : (
                    <Info className="h-4 w-4 text-[#38bdf8] shrink-0 mt-0.5" />
                  )}
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-semibold text-[#e6edf5]">
                        {lang === 'ar' ? issue.titleAr : issue.titleEn}
                      </span>
                      <span className="text-[10px] font-mono text-[#8b9bb0] ltr-num">
                        {issue.code}
                      </span>
                    </div>
                    <p className="text-xs text-[#cbd5e1] leading-relaxed">
                      {lang === 'ar' ? issue.detailAr : issue.detailEn}
                    </p>
                    <p className="text-[11px] text-[#8b9bb0]">
                      {lang === 'ar' ? issue.remediationAr : issue.remediationEn}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Automated Golden Reference Suite */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h2 className="text-sm font-semibold text-[#e6edf5]">{t.goldenTitle}</h2>
            <span className={`text-xs font-medium ltr-num ${allGoldenPassed ? 'text-[#10b981]' : 'text-[#ef4444]'}`}>
              {goldenResults.filter((r) => r.passed).length}/{goldenResults.length} PASS
            </span>
          </div>
          <button
            onClick={handleRunGolden}
            className="px-3 py-1.5 rounded border border-[#e59824]/60 bg-[#e59824]/15 hover:bg-[#e59824]/25 text-xs font-medium text-[#fcd34d] flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="h-3.5 w-3.5" />
            {t.runGolden}
          </button>
        </div>

        <div className="border border-[#253040] rounded-md bg-[#131922] divide-y divide-[#253040]/70">
          {goldenResults.map((tc) => (
            <div
              key={tc.id}
              className="px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-2"
            >
              <div className="flex items-start gap-2.5 min-w-0">
                {tc.passed ? (
                  <CheckCircle2 className="h-4 w-4 text-[#10b981] shrink-0 mt-0.5" />
                ) : (
                  <XCircle className="h-4 w-4 text-[#ef4444] shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#e6edf5]">
                    {lang === 'ar' ? tc.nameAr : tc.nameEn}
                  </p>
                  <p className="text-[11px] text-[#8b9bb0]">
                    {lang === 'ar' ? tc.noteAr : tc.noteEn}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-[#cbd5e1] md:text-end shrink-0 ltr-num">
                <span className="text-[#8b9bb0]">{tc.expected}</span>
                <span aria-hidden="true">→</span>
                <span className={tc.passed ? 'text-[#10b981]' : 'text-[#ef4444]'}>{tc.actual}</span>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

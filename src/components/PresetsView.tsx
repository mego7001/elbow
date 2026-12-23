import { useRef, useState } from 'react';
import { BookmarkPlus, CheckCircle2, Download, Trash2, Upload } from 'lucide-react';
import type { Translations } from '../data/i18n';
import { downloadTextFile } from '../engine/exporters';
import type { JobConfig, Language, PresetItem } from '../types/duct';

interface PresetsViewProps {
  activeConfig: JobConfig;
  presets: PresetItem[];
  lang: Language;
  t: Translations;
  onLoadPreset: (cfg: JobConfig) => void;
  onSavePreset: (name: string) => void;
  onDeletePreset: (id: string) => void;
}

export function PresetsView({
  activeConfig,
  presets,
  lang,
  t,
  onLoadPreset,
  onSavePreset,
  onDeletePreset,
}: PresetsViewProps) {
  const [name, setName] = useState('');
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    onSavePreset(trimmed);
    setName('');
    setNotice({ kind: 'ok', text: t.savedNotice });
    setTimeout(() => setNotice(null), 3500);
  };

  const handleExportJson = () => {
    downloadTextFile(
      `${activeConfig.jobId}_config.json`,
      JSON.stringify(activeConfig, null, 2),
      'application/json;charset=utf-8',
    );
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as JobConfig;
      if (!parsed || !Array.isArray(parsed.segments) || !parsed.crossSection || !parsed.material || !parsed.dxf) {
        throw new Error('Missing fields');
      }
      onLoadPreset(parsed);
      setNotice({ kind: 'ok', text: t.importSuccess });
    } catch {
      setNotice({ kind: 'err', text: t.importError });
    } finally {
      if (fileRef.current) fileRef.current.value = '';
      setTimeout(() => setNotice(null), 4000);
    }
  };

  return (
    <div className="flex-1 w-full h-full overflow-y-auto bg-[#0b0f14] p-5 md:p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold text-[#e6edf5]">{t.presetsTitle}</h2>
        <div className="flex items-center gap-2">
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportFile}
            className="hidden"
          />
          <button
            onClick={() => fileRef.current?.click()}
            className="px-3 py-1.5 rounded border border-[#253040] bg-[#131922] hover:bg-[#1a222d] text-xs font-medium text-[#e6edf5] flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5" />
            {t.importJobJson}
          </button>
          <button
            onClick={handleExportJson}
            className="px-3 py-1.5 rounded border border-[#253040] bg-[#131922] hover:bg-[#1a222d] text-xs font-medium text-[#e6edf5] flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            {t.exportJobJson}
          </button>
        </div>
      </div>

      {/* Save Current Form */}
      <form
        onSubmit={handleSave}
        className="flex flex-col sm:flex-row gap-2.5 p-4 border border-[#253040] rounded-md bg-[#131922]"
      >
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t.presetNamePlaceholder}
          className="flex-1 h-9 px-3 rounded bg-[#0b0f14] border border-[#253040] text-sm text-[#e6edf5] placeholder:text-[#5d6f85] focus:outline-none focus:border-[#e59824]"
        />
        <button
          type="submit"
          disabled={!name.trim()}
          className="px-4 h-9 rounded bg-[#e59824] hover:bg-[#f0a93b] disabled:opacity-45 text-xs font-semibold text-[#0b0f14] flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <BookmarkPlus className="h-4 w-4" />
          {t.saveCurrentPreset}
        </button>
      </form>

      {notice && (
        <div
          className={`px-4 py-2.5 rounded-md border text-xs flex items-center gap-2 ${
            notice.kind === 'ok'
              ? 'border-[#10b981]/40 bg-[#0d1f18] text-[#a7f3d0]'
              : 'border-[#ef4444]/40 bg-[#1f1214] text-[#fecaca]'
          }`}
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice.text}</span>
        </div>
      )}

      {/* Presets Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {presets.map((p) => {
          const elbowCount = p.config.segments.filter((seg) => seg.kind !== 'spool').length;
          const spoolCount = p.config.segments.filter((seg) => seg.kind === 'spool').length;
          const totalAngle = p.config.segments.reduce(
            (s, seg) => s + (seg.kind === 'spool' ? 0 : seg.totalAngleDeg),
            0,
          );
          return (
            <div
              key={p.id}
              className="border border-[#253040] rounded-md bg-[#131922] p-4 flex flex-col justify-between gap-4 hover:border-[#324155] transition-colors"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 text-[11px] text-[#8b9bb0]">
                  <span>{p.category === 'builtin' ? t.builtinLabel : t.customLabel}</span>
                  <span className="font-mono ltr-num">
                    {p.config.crossSection.shape} · {totalAngle}°
                  </span>
                </div>
                <h3 className="text-sm font-semibold text-[#e6edf5]">
                  {lang === 'ar' ? p.nameAr : p.nameEn}
                </h3>
                <p className="text-xs text-[#8b9bb0] leading-relaxed">
                  {lang === 'ar' ? p.descriptionAr : p.descriptionEn}
                </p>
                <div className="pt-1 flex flex-wrap items-center gap-x-2 text-[11px] font-mono text-[#cbd5e1] ltr-num">
                  <span>{p.config.material.materialId.toUpperCase()}</span>
                  <span aria-hidden="true">·</span>
                  <span>t={p.config.material.thicknessMm}mm</span>
                  <span aria-hidden="true">·</span>
                  <span>{elbowCount}E{spoolCount > 0 ? ` · ${spoolCount}S` : ''}</span>
                  <span aria-hidden="true">·</span>
                  <span>{p.config.dxf.version}</span>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#253040]">
                <button
                  onClick={() => onLoadPreset(p.config)}
                  className="px-3.5 py-1.5 rounded bg-[#1a222d] hover:bg-[#e59824] hover:text-[#0b0f14] text-xs font-semibold text-[#e6edf5] transition-colors cursor-pointer"
                >
                  {t.loadPreset}
                </button>
                {p.category === 'custom' && (
                  <button
                    onClick={() => onDeletePreset(p.id)}
                    className="p-1.5 rounded text-[#8b9bb0] hover:text-[#ef4444] transition-colors cursor-pointer"
                    title={t.deletePreset}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

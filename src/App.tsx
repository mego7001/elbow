import { useEffect, useMemo, useState } from 'react';
import { Globe, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { BomAndChecksView } from './components/BomAndChecksView';
import { ExportModal } from './components/ExportModal';
import { ParameterInspector } from './components/ParameterInspector';
import { PresetsView } from './components/PresetsView';
import { SimulationView } from './components/SimulationView';
import { Viewport2D } from './components/Viewport2D';
import { Viewport3D } from './components/Viewport3D';
import { HelixFoldView } from './components/HelixFoldView';
import { getTranslations } from './data/i18n';
import { BUILTIN_PRESETS, DEFAULT_JOB_CONFIG, normalizeJobConfig } from './data/presets';
import { solveElbowJob } from './engine/elbowSolver';
import type {
  ActiveView,
  DxfVersion,
  JobConfig,
  Language,
  LayerToggles,
  PresetItem,
} from './types/duct';

const STORAGE_LANG_KEY = 'ductforge_lang_v1';
const STORAGE_JOB_KEY = 'ductforge_active_job_v1';
const STORAGE_PRESETS_KEY = 'ductforge_custom_presets_v1';

function loadInitialLang(): Language {
  try {
    const saved = localStorage.getItem(STORAGE_LANG_KEY);
    if (saved === 'ar' || saved === 'en') return saved;
  } catch {
    // ignore storage errors
  }
  return 'ar';
}

function loadInitialConfig(): JobConfig {
  try {
    const raw = localStorage.getItem(STORAGE_JOB_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as JobConfig;
      if (parsed && Array.isArray(parsed.segments) && parsed.crossSection && parsed.material && parsed.dxf) {
        return normalizeJobConfig(parsed);
      }
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_JOB_CONFIG;
}

function loadCustomPresets(): PresetItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_PRESETS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PresetItem[];
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return [];
}

export default function App() {
  const [lang, setLang] = useState<Language>(loadInitialLang);
  const [activeView, setActiveView] = useState<ActiveView>('3d');
  const [config, setConfig] = useState<JobConfig>(loadInitialConfig);
  const [customPresets, setCustomPresets] = useState<PresetItem[]>(loadCustomPresets);
  const [selectedGoreUid, setSelectedGoreUid] = useState<string | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [helixFoldOpen, setHelixFoldOpen] = useState(false);

  const t = useMemo(() => getTranslations(lang), [lang]);

  // Keep document direction & lang synced for native RTL/LTR layout mirroring
  useEffect(() => {
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.lang = lang;
    try {
      localStorage.setItem(STORAGE_LANG_KEY, lang);
    } catch {
      // ignore
    }
  }, [lang]);

  // Persist active job configuration locally for reproducibility
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_JOB_KEY, JSON.stringify(config));
    } catch {
      // ignore
    }
  }, [config]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PRESETS_KEY, JSON.stringify(customPresets));
    } catch {
      // ignore
    }
  }, [customPresets]);

  // Pure deterministic geometry computation
  const result = useMemo(() => solveElbowJob(config), [config]);

  // Ensure selectedGoreUid always points to a valid gore
  useEffect(() => {
    if (result.gores.length === 0) return;
    if (!selectedGoreUid || !result.gores.some((g) => g.uid === selectedGoreUid)) {
      setSelectedGoreUid(result.gores[0].uid);
    }
  }, [result.gores, selectedGoreUid]);

  const allPresets = useMemo(
    () => [...customPresets, ...BUILTIN_PRESETS],
    [customPresets],
  );

  const handleToggleLayer = (layer: keyof LayerToggles) => {
    setConfig((prev) => ({
      ...prev,
      dxf: {
        ...prev.dxf,
        layers: {
          ...prev.dxf.layers,
          [layer]: !prev.dxf.layers[layer],
        },
      },
    }));
  };

  const handleRevertKerfToCypCut = () => {
    setConfig((prev) => ({
      ...prev,
      material: {
        ...prev.material,
        kerfMode: 'defer_cypcut',
      },
    }));
  };

  const handleChangeDxfVersion = (version: DxfVersion) => {
    setConfig((prev) => ({
      ...prev,
      dxf: {
        ...prev.dxf,
        version,
      },
    }));
  };

  const handleUpdateDxf = (patch: Partial<JobConfig['dxf']>) => {
    setConfig((prev) => ({
      ...prev,
      dxf: {
        ...prev.dxf,
        ...patch,
      },
    }));
  };

  const handleToggleConnectTabs = () => {
    setConfig((prev) => ({
      ...prev,
      dxf: {
        ...prev.dxf,
        connectWithTabs: !prev.dxf.connectWithTabs,
        tabWidthMm: prev.dxf.tabWidthMm ?? 5,
        tabGapMm: prev.dxf.tabGapMm ?? 4,
      },
    }));
  };

  const handleLoadPreset = (presetCfg: JobConfig) => {
    setConfig(normalizeJobConfig(JSON.parse(JSON.stringify(presetCfg)) as JobConfig));
    setActiveView('3d');
  };

  const handleSavePreset = (name: string) => {
    const newPreset: PresetItem = {
      id: `custom-${Date.now()}`,
      nameAr: name,
      nameEn: name,
      descriptionAr: `${config.crossSection.shape} · ${config.material.materialId} · ${config.material.thicknessMm} مم`,
      descriptionEn: `${config.crossSection.shape} · ${config.material.materialId} · ${config.material.thicknessMm} mm`,
      category: 'custom',
      createdAt: new Date().toISOString().slice(0, 10),
      config: JSON.parse(JSON.stringify(config)) as JobConfig,
    };
    setCustomPresets((prev) => [newPreset, ...prev]);
  };

  const handleDeletePreset = (id: string) => {
    setCustomPresets((prev) => prev.filter((p) => p.id !== id));
  };

  const handleOpen2DGore = (uid: string) => {
    setSelectedGoreUid(uid);
    setActiveView('2d');
  };

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#0b0f14] text-[#e6edf5]">
      {/* Strict 3-zone Top Navigation Bar */}
      <header className="h-14 shrink-0 px-5 border-b border-[#253040] bg-[#131922] flex items-center justify-between gap-8">
        {/* Zone 1: Single-element brand wordmark */}
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            setActiveView('3d');
          }}
          className="text-lg font-bold tracking-tight text-[#e6edf5] whitespace-nowrap shrink-0 font-mono"
        >
          {t.brand}
        </a>

        {/* Zone 2: 4 concise single-line navigation links */}
        <nav className="flex items-center gap-5 md:gap-7 text-sm font-medium overflow-x-auto no-scrollbar">
          {([
            ['3d', t.nav3d],
            ['2d', t.nav2d],
            ['sim', t.navSim],
            ['bom', t.navBom],
            ['presets', t.navPresets],
          ] as Array<[ActiveView, string]>).map(([id, label]) => (
            <button
              key={id}
              onClick={() => { setHelixFoldOpen(false); setActiveView(id); }}
              className={`py-4 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeView === id
                  ? 'border-[#e59824] text-[#e6edf5]'
                  : 'border-transparent text-[#8b9bb0] hover:text-[#e6edf5]'
              }`}
            >
              {label}
            </button>
          ))}
          <button
            onClick={() => setHelixFoldOpen(true)}
            className={`py-4 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${helixFoldOpen ? 'border-[#e59824] text-[#e6edf5]' : 'border-transparent text-[#8b9bb0] hover:text-[#e6edf5]'}`}
          >HelixFold</button>
        </nav>

        {/* Zone 3: Single primary action */}
        <button
          onClick={() => setExportOpen(true)}
          className="px-4 py-2 rounded-md bg-[#e59824] hover:bg-[#f0a93b] text-xs font-semibold text-[#0b0f14] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {t.exportDxf}
        </button>
      </header>

      {/* Secondary Compact Workspace Utility Strip (inspector toggle + AR/EN switch + active DXF standard) */}
      <div className="h-9 shrink-0 px-4 border-b border-[#253040] bg-[#0e1319] flex items-center justify-between gap-4 text-[11px] text-[#8b9bb0]">
        <div className="flex items-center gap-3 min-w-0">
          {activeView !== 'presets' && (
            <button
              onClick={() => setInspectorOpen((v) => !v)}
              className="flex items-center gap-1.5 text-[#cbd5e1] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {inspectorOpen ? <PanelLeftClose className="h-3.5 w-3.5" /> : <PanelLeftOpen className="h-3.5 w-3.5" />}
              <span>{t.inspectorTitle}</span>
            </button>
          )}
          <span aria-hidden="true" className="hidden sm:inline text-[#324155]">·</span>
          <span className="hidden sm:inline font-mono truncate ltr-num">
            {config.jobId} · {config.dxf.version} · {config.material.kerfMode === 'defer_cypcut' ? 'CypCut Kerf' : `Kerf ${config.material.kerfWidthMm.toFixed(2)}mm`}
          </span>
        </div>

        <button
          onClick={() => setLang((prev) => (prev === 'ar' ? 'en' : 'ar'))}
          className="flex items-center gap-1.5 px-2.5 py-0.5 rounded border border-[#253040] bg-[#131922] hover:border-[#324155] text-[#e6edf5] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Globe className="h-3 w-3 text-[#e59824]" />
          <span>{t.langSwitch}</span>
        </button>
      </div>

      {/* Main Workstation Split Area (live side-by-side with 3D/2D viewports) */}
      <main className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        {!helixFoldOpen && activeView !== 'presets' && inspectorOpen && (
          <div className="max-h-[45vh] lg:max-h-none lg:h-full overflow-hidden shrink-0 border-b lg:border-b-0 border-[#253040]">
            <ParameterInspector
              config={config}
              result={result}
              lang={lang}
              t={t}
              onChange={setConfig}
            />
          </div>
        )}

        <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
          {helixFoldOpen && <HelixFoldView />}
          {!helixFoldOpen && activeView === '3d' && (
            <Viewport3D
              config={config}
              result={result}
              lang={lang}
              t={t}
              selectedGoreUid={selectedGoreUid}
              onSelectGore={setSelectedGoreUid}
              onOpen2D={handleOpen2DGore}
            />
          )}

          {!helixFoldOpen && activeView === '2d' && (
            <Viewport2D
              config={config}
              result={result}
              lang={lang}
              t={t}
              selectedGoreUid={selectedGoreUid}
              onSelectGore={setSelectedGoreUid}
              onToggleLayer={handleToggleLayer}
              onRevertKerfToCypCut={handleRevertKerfToCypCut}
              onToggleConnectTabs={handleToggleConnectTabs}
              onUpdateDxf={handleUpdateDxf}
            />
          )}

          {!helixFoldOpen && activeView === 'sim' && (
            <SimulationView
              config={config}
              result={result}
              lang={lang}
              t={t}
              selectedGoreUid={selectedGoreUid}
              onSelectGore={setSelectedGoreUid}
            />
          )}

          {!helixFoldOpen && activeView === 'bom' && (
            <BomAndChecksView
              config={config}
              result={result}
              lang={lang}
              t={t}
              onInspectGore2D={handleOpen2DGore}
            />
          )}

          {!helixFoldOpen && activeView === 'presets' && (
            <PresetsView
              activeConfig={config}
              presets={allPresets}
              lang={lang}
              t={t}
              onLoadPreset={handleLoadPreset}
              onSavePreset={handleSavePreset}
              onDeletePreset={handleDeletePreset}
            />
          )}
        </div>
      </main>

      {/* Export DXF / Python / JSON Modal */}
      {!helixFoldOpen && <ExportModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        config={config}
        result={result}
        lang={lang}
        t={t}
        selectedGoreUid={selectedGoreUid}
        onChangeVersion={handleChangeDxfVersion}
        onUpdateDxf={handleUpdateDxf}
      />}
    </div>
  );
}

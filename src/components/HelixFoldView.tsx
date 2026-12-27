import { useMemo, useState } from 'react';
import { Download, RotateCcw, Ruler, Layers3, AlertTriangle } from 'lucide-react';
import { exportHelixFoldDxf, generateHelixFold, validateHelixFoldParams, type HelixFoldParams } from '../engine/helixFold';

const initial: HelixFoldParams = {
  lengthMm: 600, widthMm: 80, thicknessMm: 2,
  notchPitchMm: 30, notchHalfOpeningMm: 8, notchDepthMm: 28,
  centerBridgeMm: 24, radiusMm: 180, turns: 1, riseMm: 400,
};

function Field({ label, value, unit, min = 0.1, step = 1, onChange }: {
  label: string; value: number; unit: string; min?: number; step?: number; onChange: (v: number) => void;
}) {
  return <label className="block min-w-0">
    <span className="mb-1 block text-xs text-slate-400">{label}</span>
    <div className="flex items-center rounded-lg border border-slate-700 bg-slate-950 px-3 focus-within:border-amber-500">
      <input className="w-full min-w-0 bg-transparent py-2.5 text-sm text-slate-100 outline-none" type="number" min={min} step={step} value={value}
        onChange={e => onChange(Number(e.target.value))} />
      <span className="pl-2 text-xs text-slate-500">{unit}</span>
    </div>
  </label>;
}

function helixPaths(turns: number, rise: number, radius: number) {
  const paths: string[] = [];
  const cx = 260, cy = 210, scale = Math.min(0.55, 180 / Math.max(radius, 1));
  for (let rib = 0; rib < 6; rib++) {
    let d = '';
    const phase = rib * Math.PI / 3;
    for (let i = 0; i <= 180; i++) {
      const t = i / 180 * turns * Math.PI * 2;
      const x = cx + Math.cos(t + phase) * radius * scale;
      const y = cy + Math.sin(t + phase) * radius * scale * 0.42 - (i / 180) * Math.min(250, rise * 0.42);
      d += (i === 0 ? 'M' : 'L') + x.toFixed(1) + ',' + y.toFixed(1) + ' ';
    }
    paths.push(d);
  }
  return paths;
}

export function HelixFoldView() {
  const [p, setP] = useState<HelixFoldParams>(initial);
  const [showMarks, setShowMarks] = useState(true);
  const [show3d, setShow3d] = useState(true);
  const errors = useMemo(() => validateHelixFoldParams(p), [p]);
  const result = useMemo(() => errors.length ? null : generateHelixFold(p), [p, errors]);
  const patch = (key: keyof HelixFoldParams, value: number) => setP(old => {
    const next = { ...old, [key]: value };
    if (key === 'notchDepthMm') next.centerBridgeMm = Math.max(0, next.widthMm - 2 * value);
    if (key === 'widthMm') next.centerBridgeMm = Math.max(0, value - 2 * next.notchDepthMm);
    return next;
  });
  const download = () => {
    if (!result) return;
    const blob = new Blob([exportHelixFoldDxf(result)], { type: 'application/dxf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'helixfold-v-notch-pattern.dxf'; a.click();
    URL.revokeObjectURL(url);
  };
  const reset = () => setP(initial);
  const paths = useMemo(() => helixPaths(p.turns, p.riseMm, p.radiusMm), [p.turns, p.riseMm, p.radiusMm]);
  const points = result?.contour ?? [];
  const polygon = points.map(pt => `${30 + pt.x / Math.max(p.lengthMm, 1) * 640},${24 + pt.y / Math.max(p.widthMm, 1) * 210}`).join(' ');

  return <div className="h-full min-h-0 overflow-auto bg-[#0b0f14] p-4 text-slate-100 lg:p-6">
    <div className="mx-auto max-w-[1500px] space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><div className="flex items-center gap-2 text-amber-400"><Layers3 size={18}/><span className="text-xs font-semibold uppercase tracking-[.2em]">MetalPlay · Experimental module</span></div>
          <h1 className="mt-1 text-2xl font-bold">HelixFold <span className="text-sm font-normal text-slate-500">v0.2 Preview</span></h1>
          <p className="mt-1 text-sm text-slate-400">Parametric V-notch strip design · flat pattern · helical concept preview</p></div>
        <div className="flex gap-2">
          <button onClick={reset} className="flex items-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-sm hover:border-slate-500"><RotateCcw size={15}/> Reset</button>
          <button onClick={download} disabled={!result} className="flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-40"><Download size={16}/> Export DXF</button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[330px_minmax(0,1fr)]">
        <aside className="space-y-4 rounded-xl border border-slate-800 bg-[#111821] p-4">
          <div className="flex items-center justify-between"><h2 className="font-semibold">Design parameters</h2><Ruler size={16} className="text-amber-400"/></div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Blank length" value={p.lengthMm} unit="mm" onChange={v=>patch('lengthMm',v)}/>
            <Field label="Strip width" value={p.widthMm} unit="mm" onChange={v=>patch('widthMm',v)}/>
            <Field label="Thickness" value={p.thicknessMm} unit="mm" step={0.1} onChange={v=>patch('thicknessMm',v)}/>
            <Field label="Notch pitch" value={p.notchPitchMm} unit="mm" onChange={v=>patch('notchPitchMm',v)}/>
            <Field label="V half opening" value={p.notchHalfOpeningMm} unit="mm" onChange={v=>patch('notchHalfOpeningMm',v)}/>
            <Field label="V depth" value={p.notchDepthMm} unit="mm" onChange={v=>patch('notchDepthMm',v)}/>
            <Field label="Center bridge" value={p.centerBridgeMm} unit="mm" onChange={v=>patch('centerBridgeMm',v)}/>
            <Field label="Helix radius" value={p.radiusMm} unit="mm" onChange={v=>patch('radiusMm',v)}/>
            <Field label="Turns" value={p.turns} unit="turn" step={0.1} onChange={v=>patch('turns',v)}/>
            <Field label="Axial rise" value={p.riseMm} unit="mm" onChange={v=>patch('riseMm',v)}/>
          </div>
          {errors.length > 0 && <div className="rounded-lg border border-red-900 bg-red-950/40 p-3 text-xs text-red-300"><b>Geometry needs correction</b>{errors.map(e=><div key={e} className="mt-1">• {e}</div>)}</div>}
          <div className="space-y-2 border-t border-slate-800 pt-3 text-xs text-slate-400">
            <label className="flex items-center gap-2"><input type="checkbox" checked={showMarks} onChange={e=>setShowMarks(e.target.checked)}/> Show fold / MARK lines</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={show3d} onChange={e=>setShow3d(e.target.checked)}/> Show helical concept preview</label>
          </div>
        </aside>

        <section className="grid min-h-[560px] grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="flex min-h-[400px] flex-col rounded-xl border border-slate-800 bg-[#111821] p-3">
            <div className="mb-2 flex items-center justify-between"><h2 className="text-sm font-semibold">2D · Laser flat pattern</h2><span className="text-[10px] text-slate-500">mm · not to scale on screen</span></div>
            <div className="flex flex-1 items-center justify-center overflow-hidden rounded-lg bg-[#090d12]">
              {result ? <svg viewBox="0 0 700 260" className="h-auto max-h-[420px] w-full" role="img" aria-label="V notch flat pattern">
                <polygon points={polygon} fill="#263746" stroke="#e7a33b" strokeWidth="1.6" vectorEffect="non-scaling-stroke"/>
                {showMarks && result.foldLines.map((line,i)=><line key={i} x1={30+line.a.x/p.lengthMm*640} y1={24+line.a.y/p.widthMm*210} x2={30+line.b.x/p.lengthMm*640} y2={24+line.b.y/p.widthMm*210} stroke="#5dd6c0" strokeWidth="1" strokeDasharray="4 3" vectorEffect="non-scaling-stroke"/>)}
              </svg> : <div className="p-6 text-sm text-red-300">Correct the parameters to generate the flat pattern.</div>}
            </div>
            <div className="mt-2 flex flex-wrap gap-4 text-[11px] text-slate-400"><span><i className="mr-1 inline-block h-2 w-2 bg-amber-400"/> CUT contour</span><span><i className="mr-1 inline-block h-2 w-2 bg-teal-400"/> MARK / fold reference</span></div>
          </div>

          <div className="flex min-h-[400px] flex-col rounded-xl border border-slate-800 bg-[#111821] p-3">
            <div className="mb-2 flex items-center justify-between"><h2 className="text-sm font-semibold">3D · Helical arrangement concept</h2><span className="text-[10px] text-slate-500">6 radial ribs</span></div>
            <div className="flex flex-1 items-center justify-center overflow-hidden rounded-lg bg-[#090d12]">
              {show3d ? <svg viewBox="0 0 520 420" className="h-full max-h-[460px] w-full" role="img" aria-label="Six helical ribs concept">
                <defs><linearGradient id="helixGold" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stopColor="#f4c66a"/><stop offset="1" stopColor="#98601c"/></linearGradient></defs>
                <ellipse cx="260" cy="365" rx="170" ry="32" fill="#263746" stroke="#64748b" strokeWidth="2"/>
                <ellipse cx="260" cy="365" rx="135" ry="23" fill="none" stroke="#94a3b8" strokeDasharray="5 5"/>
                <path d="M260 365 L260 65" stroke="#94a3b8" strokeWidth="7" opacity=".45"/>
                {paths.map((d,i)=><path key={i} d={d} fill="none" stroke="url(#helixGold)" strokeWidth="9" strokeLinecap="round" opacity={.72+i*.04}/>)}
                <text x="260" y="402" textAnchor="middle" fill="#94a3b8" fontSize="11">Ø {Math.round(p.radiusMm*2)} mm reference radius</text>
                <text x="260" y="25" textAnchor="middle" fill="#f1c16b" fontSize="12">Concept only · not a forming simulation</text>
              </svg> : <div className="text-sm text-slate-500">3D preview hidden</div>}
            </div>
          </div>
        </section>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Metric label="Notch stations" value={result?.stations.length ?? '—'}/>
        <Metric label="Retained center web" value={result ? result.bounds.maxY - 2*p.notchDepthMm + ' mm' : '—'}/>
        <Metric label="Helix centerline estimate" value={result ? result.estimatedHelixLengthMm.toFixed(1)+' mm' : '—'}/>
        <Metric label="Helix angle" value={result ? result.estimatedHelixAngleDeg.toFixed(2)+'°' : '—'}/>
      </div>

      <div className="rounded-xl border border-amber-900/60 bg-amber-950/20 p-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-amber-300"><AlertTriangle size={16}/> Engineering validation required</div>
        <ul className="mt-2 grid gap-1 text-xs text-amber-100/70 md:grid-cols-3">
          <li>• This preview is a geometric concept, not a physical forming simulation or FEA.</li>
          <li>• No springback, neutral-axis, fatigue, or bridge load capacity is calculated.</li>
          <li>• Coupon testing and structural review are mandatory before outdoor load-bearing use.</li>
        </ul>
      </div>
    </div>
  </div>;
}

function Metric({label,value}:{label:string;value:string|number}) {
  return <div className="rounded-xl border border-slate-800 bg-[#111821] p-3"><div className="text-[11px] text-slate-500">{label}</div><div className="mt-1 text-lg font-semibold text-slate-100">{value}</div></div>;
}

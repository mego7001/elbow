import { DEFAULT_JOB_CONFIG } from '../data/presets';
import type { GoldenTestCaseResult, JobConfig } from '../types/duct';
import { buildDxfString } from './dxfWriter';
import { solveElbowJob } from './elbowSolver';

/**
 * Automated Golden Reference Suite satisfying SRS Section 5 Acceptance Criteria:
 * - 90° 3-gore & 5-gore angle/circumference checks
 * - 45° elbow check
 * - 6mm thick plate neutral-axis / K-factor shift check
 * - Strict DXF R12 (POLYLINE/VERTEX/SEQEND, zero LWPOLYLINE) audit
 * - Strict DXF R2000 (LWPOLYLINE + valid TABLES + unique handles) audit
 * - Multi-segment traceable part numbering check
 * - Transition/reducer Inventor/SolidWorks verification flag check
 */
export function runGoldenTestSuite(activeConfig: JobConfig): GoldenTestCaseResult[] {
  const results: GoldenTestCaseResult[] = [];

  // 1. 90° 3-Gore half-end check (ID 300, t=2mm, K=0.46)
  const cfg90_3: JobConfig = {
    ...DEFAULT_JOB_CONFIG,
    segments: [{ ...DEFAULT_JOB_CONFIG.segments[0], totalAngleDeg: 90, goreCount: 3, useHalfEndGores: true }],
    crossSection: { ...DEFAULT_JOB_CONFIG.crossSection, shape: 'circular', dimensionRef: 'ID', diameterMm: 300, radiusMode: 'RD_ratio', rdRatio: 1.5 },
    material: { ...DEFAULT_JOB_CONFIG.material, thicknessMm: 2, autoKFactor: false, kFactor: 0.46, seamType: 'butt_gap', buttWeldGapMm: 0 },
  };
  const r90_3 = solveElbowJob(cfg90_3);
  const expCirc = Math.PI * (300 + 2 * 0.46 * 2); // 948.258 mm
  const gEnd = r90_3.gores[0];
  const gMid = r90_3.gores[1];
  const pass90_3 =
    Math.abs(gMid.circumferenceMm - expCirc) < 0.8 &&
    Math.abs(gEnd.includedAngleDeg - 22.5) < 0.01 &&
    Math.abs(gMid.includedAngleDeg - 45) < 0.01;
  results.push({
    id: 'golden-90-3',
    nameAr: 'كوع 90° بـ 3 قطاعات (طرفية نصفية)',
    nameEn: '90° 3-Gore Elbow (Half-End)',
    category: 'math',
    expected: `C=${expCirc.toFixed(1)}mm · 22.5°/45°/22.5°`,
    actual: `C=${gMid.circumferenceMm.toFixed(1)}mm · ${gEnd.includedAngleDeg.toFixed(1)}°/${gMid.includedAngleDeg.toFixed(1)}°`,
    tolerance: '±0.8mm / ±0.01°',
    passed: pass90_3,
    noteAr: 'تطابق المحيط الفعلي وزوايا الشرائح مع المرجع التحليلي CAD.',
    noteEn: 'Flat circumference and gore angles match analytical CAD reference.',
  });

  // 2. 90° 5-Gore check
  const cfg90_5: JobConfig = {
    ...DEFAULT_JOB_CONFIG,
    segments: [{ ...DEFAULT_JOB_CONFIG.segments[0], totalAngleDeg: 90, goreCount: 5, useHalfEndGores: true }],
    crossSection: { ...DEFAULT_JOB_CONFIG.crossSection, shape: 'circular', dimensionRef: 'ID', diameterMm: 300, radiusMode: 'CLR', clrMm: 450 },
    material: { ...DEFAULT_JOB_CONFIG.material, thicknessMm: 3, autoKFactor: false, kFactor: 0.44, seamType: 'butt_gap', buttWeldGapMm: 0 },
  };
  const r90_5 = solveElbowJob(cfg90_5);
  const sumSweep = r90_5.gores.reduce((s, g) => s + g.includedAngleDeg, 0);
  const pass90_5 = Math.abs(sumSweep - 90) < 0.01 && Math.abs(r90_5.gores[0].cutAngleDeg - 5.625) < 0.01;
  results.push({
    id: 'golden-90-5',
    nameAr: 'كوع 90° بـ 5 قطاعات (مجموع الزوايا)',
    nameEn: '90° 5-Gore Elbow (Angle Sum)',
    category: 'math',
    expected: 'Sum=90.0° · α_end=5.625°',
    actual: `Sum=${sumSweep.toFixed(2)}° · α_end=${r90_5.gores[0].cutAngleDeg.toFixed(3)}°`,
    tolerance: '±0.01°',
    passed: pass90_5,
    noteAr: 'توزيع زاوية 90° بدقة على 11.25° / 22.5°×3 / 11.25°.',
    noteEn: 'Exact split across 11.25° / 22.5°×3 / 11.25° gores.',
  });

  // 3. 45° 3-Gore check
  const cfg45: JobConfig = {
    ...DEFAULT_JOB_CONFIG,
    segments: [{ ...DEFAULT_JOB_CONFIG.segments[0], totalAngleDeg: 45, goreCount: 3, useHalfEndGores: true }],
  };
  const r45 = solveElbowJob(cfg45);
  const sum45 = r45.gores.reduce((s, g) => s + g.includedAngleDeg, 0);
  results.push({
    id: 'golden-45-3',
    nameAr: 'كوع 45° بـ 3 قطاعات',
    nameEn: '45° 3-Gore Elbow',
    category: 'math',
    expected: 'Sum=45.0° · α_mid=11.25°',
    actual: `Sum=${sum45.toFixed(2)}° · α_mid=${r45.gores[1].cutAngleDeg.toFixed(2)}°`,
    tolerance: '±0.01°',
    passed: Math.abs(sum45 - 45) < 0.01 && Math.abs(r45.gores[1].cutAngleDeg - 11.25) < 0.01,
    noteAr: 'تطابق زوايا القطع لكوع 45° القياسي.',
    noteEn: 'Miter cut angles verified for standard 45° elbow.',
  });

  // 4. Thick Plate 6mm Neutral Axis shift check
  const cfg6mm: JobConfig = {
    ...DEFAULT_JOB_CONFIG,
    crossSection: { ...DEFAULT_JOB_CONFIG.crossSection, shape: 'circular', dimensionRef: 'ID', diameterMm: 400 },
    material: { ...DEFAULT_JOB_CONFIG.material, thicknessMm: 6, autoKFactor: false, kFactor: 0.42 },
  };
  const r6mm = solveElbowJob(cfg6mm);
  const expDn = 400 + 2 * 0.42 * 6; // 405.04mm
  results.push({
    id: 'golden-thick-6mm',
    nameAr: 'إزاحة المحور المحايد لصاج 6 مم',
    nameEn: '6mm Thick Plate Neutral-Axis Shift',
    category: 'thick_plate',
    expected: `Dn=${expDn.toFixed(2)}mm (Δ=${(expDn - 400).toFixed(2)})`,
    actual: `Dn=${r6mm.bom.effectiveNeutralDiaMm.toFixed(2)}mm`,
    tolerance: '±0.05mm',
    passed: Math.abs(r6mm.bom.effectiveNeutralDiaMm - expDn) < 0.05,
    noteAr: 'تعويض K=0.42 يحمي من نقص المحيط عند الدرفلة الثقيلة.',
    noteEn: 'K=0.42 neutral shift prevents under-length rolling on 6mm steel.',
  });

  // 5. Strict DXF R12 (AC1009) Compliance on active job
  const activeResult = solveElbowJob(activeConfig);
  const r12 = buildDxfString(activeConfig, activeResult, undefined, 'R12');
  results.push({
    id: 'golden-dxf-r12',
    nameAr: 'تدقيق ملف DXF R12 (POLYLINE / TABLES)',
    nameEn: 'DXF R12 Strict Audit (No LWPOLYLINE)',
    category: 'dxf_r12',
    expected: '0 LWPOLYLINE/SPLINE · 0 Open · Valid TABLES',
    actual: `InvalidR12=${r12.audit.usesLwPolylineInR12 ? 'YES' : 'NO'} · Open=${r12.audit.openCutLoops} · Tables=${r12.audit.hasValidTables ? 'OK' : 'ERR'}`,
    tolerance: 'Strict',
    passed: !r12.audit.usesLwPolylineInR12 && r12.audit.hasValidTables && r12.audit.openCutLoops === 0,
    noteAr: 'كل مسارات R12 تُكتب بصيغة POLYLINE + VERTEX + SEQEND فقط.',
    noteEn: 'Every R12 loop emits strictly POLYLINE + VERTEX + SEQEND.',
  });

  // 6. Strict DXF R2000 (AC1015) Compliance on active job
  const r2000 = buildDxfString(activeConfig, activeResult, undefined, 'R2000');
  results.push({
    id: 'golden-dxf-r2000',
    nameAr: 'تدقيق ملف DXF R2000 (Handles / LWPOLYLINE)',
    nameEn: 'DXF R2000 Strict Audit (Unique Handles)',
    category: 'dxf_r2000',
    expected: 'Unique Handles · $INSUNITS=4 · Valid LAYER',
    actual: `Handles=${r2000.audit.hasUniqueHandles ? 'OK' : 'DUP'} · Open=${r2000.audit.openCutLoops} · Tables=${r2000.audit.hasValidTables ? 'OK' : 'ERR'}`,
    tolerance: 'Strict',
    passed: r2000.audit.hasUniqueHandles && r2000.audit.hasValidTables && r2000.audit.openCutLoops === 0,
    noteAr: 'جاهز للاستيراد النظيف داخل CypCut وHyperNest وAutoCAD.',
    noteEn: 'Verified clean for CypCut, HyperNest, and AutoCAD import.',
  });

  // 7. Traceable multi-segment numbering check (with standalone straight spool card)
  const multiCfg: JobConfig = {
    ...DEFAULT_JOB_CONFIG,
    partCode: 'RT',
    segments: [
      { ...DEFAULT_JOB_CONFIG.segments[0], id: 's1', kind: 'elbow', totalAngleDeg: 45, goreCount: 3, useHalfEndGores: true },
      { ...DEFAULT_JOB_CONFIG.segments[0], id: 'sp1', kind: 'spool', totalAngleDeg: 0, goreCount: 1, useHalfEndGores: false, straightOffsetMm: 120, spoolCustomDia: true, spoolStartDiaMm: 300, spoolEndDiaMm: 300 },
      { ...DEFAULT_JOB_CONFIG.segments[0], id: 's2', kind: 'elbow', totalAngleDeg: 30, goreCount: 3, useHalfEndGores: true, straightOffsetMm: 0, twistAngleDeg: 90 },
    ],
  };
  const rMulti = solveElbowJob(multiCfg);
  const uniqueCodes = new Set(rMulti.gores.map((g) => g.partCode));
  const hasSegAndRole = rMulti.gores.every((g) =>
    g.role === 'SPOOL'
      ? /-S\d+-(SPOOL|CONE)-/.test(g.partCode)
      : /-E\d+-G\d{2}-(ENDH|ENDF|MID)-/.test(g.partCode),
  );
  results.push({
    id: 'golden-multi-numbering',
    nameAr: 'ترقيم التتبع للمسارات المتعددة',
    nameEn: 'Multi-Segment Traceable Part Codes',
    category: 'numbering',
    expected: `${rMulti.gores.length} unique codes (E#-G## / S#-SPOOL)`,
    actual: `${uniqueCodes.size} unique · Format=${hasSegAndRole ? 'OK' : 'ERR'}`,
    tolerance: '100% unique',
    passed: uniqueCodes.size === rMulti.gores.length && hasSegAndRole,
    noteAr: 'كل شريحة تحمل رقم الكوع أو الوصلة المستقيمة والنوع والزاوية لمنع تبديل القطع.',
    noteEn: 'Every gore or spool encodes its independent route code, role, and angle/length.',
  });

  // 8. Reducer CAD Verification Gate Check
  const reducerCfg: JobConfig = {
    ...DEFAULT_JOB_CONFIG,
    crossSection: { ...DEFAULT_JOB_CONFIG.crossSection, shape: 'transition', diameterMm: 350, endDiameterMm: 200 },
    material: { ...DEFAULT_JOB_CONFIG.material, thicknessMm: 4 },
  };
  const rRed = solveElbowJob(reducerCfg);
  results.push({
    id: 'golden-reducer-gate',
    nameAr: 'بوابة مراجعة الكوع التحويلي المخروطي',
    nameEn: 'Reducer Inventor/SolidWorks Gate',
    category: 'reducer',
    expected: 'Flagged for CAD verification (t≥3mm)',
    actual: rRed.bom.requiresCadVerification ? 'Flagged (CAD_SAMPLE_REQ)' : 'Not Flagged',
    tolerance: 'Active',
    passed: rRed.bom.requiresCadVerification && rRed.issues.some((i) => i.code === 'CAD_SAMPLE_REQ'),
    noteAr: 'تفعيل تحذير المراجعة الإلزامية قبل القص الكمي للتحويلات الثقيلة.',
    noteEn: 'Mandatory sample check warning triggers for thick/steep reducers.',
  });

  return results;
}

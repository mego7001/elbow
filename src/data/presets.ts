import type { JobConfig, PresetItem, RoutingSegment } from '../types/duct';

/**
 * Splits any legacy elbow segment that has an inline `straightOffsetMm > 0`
 * into an independent `kind: 'spool'` card immediately before the elbow card,
 * so users can edit or delete straight sections on their own.
 */
export function normalizeJobConfig(cfg: JobConfig): JobConfig {
  const defaultDia = cfg.crossSection?.diameterMm ?? 300;
  const migrated: RoutingSegment[] = [];
  let changed = false;

  for (const seg of cfg.segments) {
    if (seg.kind === 'spool') {
      migrated.push({
        ...seg,
        kind: 'spool',
        spoolStartDiaMm: seg.spoolStartDiaMm ?? defaultDia,
        spoolEndDiaMm: seg.spoolEndDiaMm ?? seg.spoolStartDiaMm ?? defaultDia,
      });
    } else if (seg.straightOffsetMm > 0) {
      changed = true;
      const startD = seg.spoolCustomDia ? (seg.spoolStartDiaMm ?? defaultDia) : defaultDia;
      const endD = seg.spoolCustomDia ? (seg.spoolEndDiaMm ?? startD) : startD;
      migrated.push({
        id: `${seg.id}-spool`,
        kind: 'spool',
        totalAngleDeg: 0,
        bendDirection: 'right',
        rollAngleDeg: 0,
        goreCount: 1,
        useHalfEndGores: false,
        straightOffsetMm: seg.straightOffsetMm,
        twistAngleDeg: 0,
        spoolCustomDia: Boolean(seg.spoolCustomDia),
        spoolStartDiaMm: startD,
        spoolEndDiaMm: endD,
      });
      migrated.push({
        ...seg,
        kind: 'elbow',
        straightOffsetMm: 0,
        spoolCustomDia: false,
        spoolStartDiaMm: undefined,
        spoolEndDiaMm: undefined,
      });
    } else {
      migrated.push({
        ...seg,
        kind: 'elbow',
      });
    }
  }

  if (!changed && migrated.every((s, i) => s.kind === cfg.segments[i]?.kind)) {
    return cfg;
  }
  return { ...cfg, segments: migrated };
}

export const DEFAULT_JOB_CONFIG: JobConfig = {
  jobId: 'JOB-2026-01',
  partCode: 'DF',
  notes: 'Standard 90° heavy industrial segmented elbow — verify weld gap before batch cutting.',
  units: 'mm',
  segments: [
    {
      id: 'seg-1',
      totalAngleDeg: 90,
      bendDirection: 'right',
      rollAngleDeg: 0,
      goreCount: 5,
      useHalfEndGores: true,
      straightOffsetMm: 0,
      twistAngleDeg: 0,
    },
  ],
  crossSection: {
    shape: 'circular',
    dimensionRef: 'ID',
    diameterMm: 300,
    endDiameterMm: 220,
    ellipseMajorMm: 360,
    ellipseMinorMm: 240,
    rectWidthMm: 320,
    rectHeightMm: 220,
    radiusMode: 'RD_ratio',
    clrMm: 450,
    rdRatio: 1.5,
  },
  material: {
    materialId: 'carbon_steel',
    thicknessMm: 4,
    autoKFactor: true,
    kFactor: 0.44,
    weldType: 'MIG_CO2',
    seamType: 'butt_gap',
    seamAllowanceMm: 0,
    buttWeldGapMm: 1.5,
    laserPowerKw: 6,
    kerfMode: 'defer_cypcut',
    kerfWidthMm: 0.23,
    miterLimit: 2.0,
    seamPositionDeg: 180,
  },
  dxf: {
    version: 'R2000',
    samplesPerGore: 72,
    includeLeadInOut: false,
    leadInLengthMm: 6,
    leadInAngleDeg: 45,
    layers: {
      CUT: true,
      MARK: true,
      DRILL: true,
      TEXT: true,
    },
    layoutMode: 'packed_sheet',
    sheetWidthMm: 1500,
    partSpacingMm: 22,
    connectWithTabs: false,
    tabWidthMm: 5,
    tabGapMm: 4,
  },
};

export const BUILTIN_PRESETS: PresetItem[] = [
  {
    id: 'builtin-heavy-90-5',
    nameAr: 'كوع صناعي ثقيل 90° (5 قطاعات)',
    nameEn: 'Heavy Industrial 90° (5-Gore)',
    descriptionAr: 'صاج أسود 4 مم، قطر داخلي 300 مم، نصف قطر 1.5D، مع فجوة لحام CO2/MIG وترك Kerf لـ CypCut.',
    descriptionEn: '4mm carbon steel, 300mm ID, 1.5D CLR, butt-weld gap for CO2/MIG, CypCut-deferred kerf.',
    category: 'builtin',
    createdAt: '2026-01-01',
    config: DEFAULT_JOB_CONFIG,
  },
  {
    id: 'builtin-hvac-duct',
    nameAr: 'كوع دكت تكييف مجلفن 90° (4 قطاعات)',
    nameEn: 'HVAC Galvanized Duct 90° (4-Gore)',
    descriptionAr: 'صاج مجلفن 1.0 مم، تداخل دسرة 12 مم، قطر 400 مم، جاهز لقص ليزر 3 kW.',
    descriptionEn: '1.0mm galvanized sheet, 12mm overlap seam, 400mm OD, configured for 3 kW fiber laser.',
    category: 'builtin',
    createdAt: '2026-01-01',
    config: {
      ...DEFAULT_JOB_CONFIG,
      jobId: 'HVAC-90-400',
      partCode: 'HV',
      notes: 'Galvanized HVAC duct elbow with 12mm longitudinal overlap.',
      segments: [
        {
          id: 'seg-1',
          totalAngleDeg: 90,
          bendDirection: 'right',
          rollAngleDeg: 0,
          goreCount: 4,
          useHalfEndGores: true,
          straightOffsetMm: 0,
          twistAngleDeg: 0,
        },
      ],
      crossSection: {
        ...DEFAULT_JOB_CONFIG.crossSection,
        shape: 'circular',
        dimensionRef: 'OD',
        diameterMm: 400,
        radiusMode: 'RD_ratio',
        rdRatio: 1.5,
        clrMm: 600,
      },
      material: {
        ...DEFAULT_JOB_CONFIG.material,
        materialId: 'galvanized',
        thicknessMm: 1.0,
        kFactor: 0.49,
        weldType: 'LASER',
        seamType: 'overlap',
        seamAllowanceMm: 12,
        buttWeldGapMm: 0,
        laserPowerKw: 3,
        kerfWidthMm: 0.14,
      },
    },
  },
  {
    id: 'builtin-exhaust-45',
    nameAr: 'كوع عادم / شيلد ستانلس 45° (3 قطاعات)',
    nameEn: 'Stainless Exhaust / Shield 45° (3-Gore)',
    descriptionAr: 'ستانلس 304 بسمك 2 مم، قطر 127 مم (5 بوصة)، لحام ليزر بدون تداخل.',
    descriptionEn: '2mm SS304, 127mm (5") OD, 1.5D tight sweep, zero-overlap laser weld.',
    category: 'builtin',
    createdAt: '2026-01-01',
    config: {
      ...DEFAULT_JOB_CONFIG,
      jobId: 'EXH-45-127',
      partCode: 'EX',
      notes: 'Stainless 304 exhaust elbow, flush laser butt joint.',
      segments: [
        {
          id: 'seg-1',
          totalAngleDeg: 45,
          bendDirection: 'up',
          rollAngleDeg: 90,
          goreCount: 3,
          useHalfEndGores: true,
          straightOffsetMm: 0,
          twistAngleDeg: 0,
        },
      ],
      crossSection: {
        ...DEFAULT_JOB_CONFIG.crossSection,
        shape: 'circular',
        dimensionRef: 'OD',
        diameterMm: 127,
        radiusMode: 'RD_ratio',
        rdRatio: 1.5,
        clrMm: 190.5,
      },
      material: {
        ...DEFAULT_JOB_CONFIG.material,
        materialId: 'stainless_304',
        thicknessMm: 2.0,
        kFactor: 0.45,
        weldType: 'LASER',
        seamType: 'butt_gap',
        seamAllowanceMm: 0,
        buttWeldGapMm: 0.2,
        laserPowerKw: 3,
        kerfWidthMm: 0.16,
      },
      dxf: {
        ...DEFAULT_JOB_CONFIG.dxf,
        samplesPerGore: 84,
      },
    },
  },
  {
    id: 'builtin-s-offset-3d',
    nameAr: 'مسار متعدد S-Offset مع تدوير 3D',
    nameEn: 'Multi-Segment S-Offset (3D Twist)',
    descriptionAr: 'كوعان متتاليان (45° + 45°) مع وصلة مستقيمة 180 مم وتدوير محوري 90° وترقيم تتبع كامل.',
    descriptionEn: 'Two chained 45° elbows with 180mm straight offset and 90° roll twist + full part coding.',
    category: 'builtin',
    createdAt: '2026-01-01',
    config: {
      ...DEFAULT_JOB_CONFIG,
      jobId: 'ROUTE-S-01',
      partCode: 'RT',
      notes: 'Multi-segment routing check: verify match ticks A/B on weld table.',
      segments: [
        {
          id: 'seg-1',
          kind: 'elbow',
          totalAngleDeg: 45,
          bendDirection: 'right',
          rollAngleDeg: 0,
          goreCount: 3,
          useHalfEndGores: true,
          straightOffsetMm: 0,
          twistAngleDeg: 0,
        },
        {
          id: 'seg-spool-1',
          kind: 'spool',
          totalAngleDeg: 0,
          bendDirection: 'right',
          rollAngleDeg: 0,
          goreCount: 1,
          useHalfEndGores: false,
          straightOffsetMm: 180,
          twistAngleDeg: 0,
          spoolCustomDia: true,
          spoolStartDiaMm: 220,
          spoolEndDiaMm: 220,
        },
        {
          id: 'seg-2',
          kind: 'elbow',
          totalAngleDeg: 45,
          bendDirection: 'custom',
          rollAngleDeg: 90,
          goreCount: 3,
          useHalfEndGores: true,
          straightOffsetMm: 0,
          twistAngleDeg: 90,
        },
      ],
      crossSection: {
        ...DEFAULT_JOB_CONFIG.crossSection,
        shape: 'circular',
        dimensionRef: 'ID',
        diameterMm: 220,
        radiusMode: 'RD_ratio',
        rdRatio: 1.5,
        clrMm: 330,
      },
      material: {
        ...DEFAULT_JOB_CONFIG.material,
        materialId: 'carbon_steel',
        thicknessMm: 3.0,
        kFactor: 0.44,
        weldType: 'MIG_CO2',
        seamType: 'butt_gap',
        buttWeldGapMm: 1.0,
        laserPowerKw: 6,
      },
    },
  },
  {
    id: 'builtin-reducer-90',
    nameAr: 'كوع تحويلي مخروطي (350 إلى 200 مم)',
    nameEn: 'Transition / Reducer Elbow (350→200)',
    descriptionAr: 'مثال اختباري لكوع تحويلي بسمك 4 مم مع تفعيل بوابة المراجعة الهندسية على Inventor/SolidWorks.',
    descriptionEn: 'Tapered reducer elbow with automatic Inventor/SolidWorks sample verification warning.',
    category: 'builtin',
    createdAt: '2026-01-01',
    config: {
      ...DEFAULT_JOB_CONFIG,
      jobId: 'RED-350-200',
      partCode: 'TR',
      notes: 'Tapered reducer — verify sample gore in Inventor/SolidWorks before batch cutting.',
      segments: [
        {
          id: 'seg-1',
          totalAngleDeg: 90,
          bendDirection: 'right',
          rollAngleDeg: 0,
          goreCount: 5,
          useHalfEndGores: true,
          straightOffsetMm: 0,
          twistAngleDeg: 0,
        },
      ],
      crossSection: {
        ...DEFAULT_JOB_CONFIG.crossSection,
        shape: 'transition',
        dimensionRef: 'ID',
        diameterMm: 350,
        endDiameterMm: 200,
        radiusMode: 'CLR',
        clrMm: 480,
        rdRatio: 1.37,
      },
      material: {
        ...DEFAULT_JOB_CONFIG.material,
        materialId: 'carbon_steel',
        thicknessMm: 4.0,
        kFactor: 0.44,
        weldType: 'MIG_CO2',
        seamType: 'butt_gap',
        buttWeldGapMm: 1.5,
      },
    },
  },
  {
    id: 'builtin-rect-duct',
    nameAr: 'كوع مستطيل 90° (320×220 مم)',
    nameEn: 'Rectangular Duct Elbow 90° (320×220)',
    descriptionAr: 'تفريد الجوانب الأربعة المستوية مع خطوط الثني والتكريب على طبقة MARK.',
    descriptionEn: 'Four-face planar unfolding with bend/scribe reference lines on MARK layer.',
    category: 'builtin',
    createdAt: '2026-01-01',
    config: {
      ...DEFAULT_JOB_CONFIG,
      jobId: 'RECT-320-220',
      partCode: 'RC',
      notes: 'Rectangular duct mitered segments with corner bend lines.',
      segments: [
        {
          id: 'seg-1',
          totalAngleDeg: 90,
          bendDirection: 'right',
          rollAngleDeg: 0,
          goreCount: 3,
          useHalfEndGores: true,
          straightOffsetMm: 0,
          twistAngleDeg: 0,
        },
      ],
      crossSection: {
        ...DEFAULT_JOB_CONFIG.crossSection,
        shape: 'rectangular',
        dimensionRef: 'ID',
        rectWidthMm: 320,
        rectHeightMm: 220,
        radiusMode: 'CLR',
        clrMm: 360,
      },
      material: {
        ...DEFAULT_JOB_CONFIG.material,
        materialId: 'galvanized',
        thicknessMm: 1.5,
        kFactor: 0.47,
        seamType: 'overlap',
        seamAllowanceMm: 10,
      },
    },
  },
];

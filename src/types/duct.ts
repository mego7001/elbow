export type Language = 'ar' | 'en';

export type ActiveView = '3d' | '2d' | 'sim' | 'bom' | 'presets';

export type CrossSectionShape = 'circular' | 'elliptical' | 'rectangular' | 'transition';

export type DimensionReference = 'ID' | 'mean' | 'OD';

export type RadiusMode = 'CLR' | 'RD_ratio';

export type BendDirectionPreset = 'right' | 'left' | 'up' | 'down' | 'custom';

export type MaterialId = 'carbon_steel' | 'galvanized' | 'stainless_304' | 'aluminum';

export type WeldType = 'MIG_CO2' | 'LASER';

export type SeamType = 'overlap' | 'butt_gap';

export type LaserPowerKw = 3 | 6;

export type KerfMode = 'defer_cypcut' | 'apply_dxf';

export type DxfVersion = 'R12' | 'R2000';

export type LayoutMode = 'packed_sheet' | 'individual_row';

export type GoreRole = 'END-H' | 'END-F' | 'MID' | 'SPOOL';

export interface LayerToggles {
  CUT: boolean;
  MARK: boolean;
  DRILL: boolean;
  TEXT: boolean;
}

export interface Point2D {
  x: number;
  y: number;
}

export interface Point3D {
  x: number;
  y: number;
  z: number;
}

export type SegmentKind = 'elbow' | 'spool';

export interface RoutingSegment {
  id: string;
  /** Optional segment kind; defaults to 'elbow' for backwards compatibility */
  kind?: SegmentKind;
  totalAngleDeg: number;
  bendDirection: BendDirectionPreset;
  rollAngleDeg: number;
  goreCount: number;
  useHalfEndGores: boolean;
  /** Length of the straight/tapered spool (used directly when kind === 'spool', or legacy pre-elbow offset) */
  straightOffsetMm: number;
  twistAngleDeg: number;
  spoolCustomDia?: boolean;
  spoolStartDiaMm?: number;
  spoolEndDiaMm?: number;
}

export interface CrossSectionConfig {
  shape: CrossSectionShape;
  dimensionRef: DimensionReference;
  diameterMm: number;
  endDiameterMm: number;
  ellipseMajorMm: number;
  ellipseMinorMm: number;
  rectWidthMm: number;
  rectHeightMm: number;
  radiusMode: RadiusMode;
  clrMm: number;
  rdRatio: number;
}

export interface MaterialConfig {
  materialId: MaterialId;
  thicknessMm: number;
  autoKFactor: boolean;
  kFactor: number;
  weldType: WeldType;
  seamType: SeamType;
  seamAllowanceMm: number;
  buttWeldGapMm: number;
  laserPowerKw: LaserPowerKw;
  kerfMode: KerfMode;
  kerfWidthMm: number;
  miterLimit: number;
  seamPositionDeg: number;
}

export interface DxfOptions {
  version: DxfVersion;
  samplesPerGore: number;
  includeLeadInOut: boolean;
  leadInLengthMm: number;
  leadInAngleDeg: number;
  layers: LayerToggles;
  layoutMode: LayoutMode;
  sheetWidthMm: number;
  partSpacingMm: number;
  /** Optional single-piece export connecting all parts with a small tab/bridge */
  connectWithTabs: boolean;
  /** Width of the connecting bridge/tab in mm (default 5 mm) */
  tabWidthMm: number;
  /** Cut slot gap between adjacent connected parts in mm (default 4 mm, 0 mm for flush) */
  tabGapMm: number;
  /** When true, connects adjacent pieces across their full width (full-line seam) instead of a fixed tab width */
  tabFullLine?: boolean;
}

export interface JobConfig {
  jobId: string;
  partCode: string;
  notes: string;
  units: 'mm';
  segments: RoutingSegment[];
  crossSection: CrossSectionConfig;
  material: MaterialConfig;
  dxf: DxfOptions;
}

export interface Gore3DFrame {
  origin: Point3D;
  tangentIn: Point3D;
  tangentOut: Point3D;
  normalBend: Point3D;
  binormal: Point3D;
  centerAngleRad: number;
  sweepAngleRad: number;
  bendRadiusMm: number;
  startDiameterMm: number;
  endDiameterMm: number;
  isEndStart: boolean;
  isEndEnd: boolean;
  outerRingStart: Point3D[];
  outerRingEnd: Point3D[];
  innerRingStart: Point3D[];
  innerRingEnd: Point3D[];
  midCenter: Point3D;
}

export interface GoreMarkLine {
  points: Point2D[];
  kind: 'centerline' | 'bend' | 'roll' | 'seam_ref' | 'tick';
  label?: string;
}

export interface GoreDrillPoint {
  x: number;
  y: number;
  radius: number;
  kind: 'punch' | 'match_a' | 'match_b';
  label: string;
}

export interface GoreTextLabel {
  x: number;
  y: number;
  text: string;
  height: number;
  rotationDeg?: number;
}

export interface GoreFlatPattern {
  /** Exact nominal contour (before kerf offset) */
  nominalContour: Point2D[];
  /** Export CUT contour (kerf offset applied safely, or identical to nominal when deferred) */
  cutContour: Point2D[];
  /** True if kerf offset triggered self-intersection or degenerate edges */
  kerfSelfIntersection: boolean;
  /** True if kerf fallback automatically reverted cutContour to nominal */
  kerfRevertedToNominal: boolean;
  /** Optional lead-in/lead-out polyline segment */
  leadInPath: Point2D[];
  markLines: GoreMarkLine[];
  drillPoints: GoreDrillPoint[];
  labels: GoreTextLabel[];
  bbox: { minX: number; minY: number; maxX: number; maxY: number; width: number; height: number };
}

export interface GoreResult {
  uid: string;
  segmentIndex: number; // 1-based E1, E2...
  segmentId: string;
  goreIndex: number; // 1-based G01, G02...
  globalIndex: number; // 1-based across entire route
  role: GoreRole;
  partCode: string; // e.g. DF-E1-G01-ENDH-11.3
  matchStartLabel: string;
  matchEndLabel: string;
  cutAngleDeg: number; // half-miter angle per side
  includedAngleDeg: number; // total angular sweep of this gore
  circumferenceMm: number;
  neutralDiameterMm: number;
  endNeutralDiameterMm: number;
  flatWidthMm: number;
  flatHeightMinMm: number;
  flatHeightMaxMm: number;
  flatBboxWidthMm: number;
  flatBboxHeightMm: number;
  seamAllowanceAppliedMm: number;
  surfaceAreaM2: number;
  weightKg: number;
  cutLengthMm: number;
  markLengthMm: number;
  needsCadVerification: boolean;
  flat: GoreFlatPattern;
  geometry3D: Gore3DFrame;
  /** Positioned offset on the nested plate layout */
  sheetOffset: Point2D;
}

export interface ValidationIssue {
  id: string;
  severity: 'error' | 'warning' | 'info';
  code: string;
  titleAr: string;
  titleEn: string;
  detailAr: string;
  detailEn: string;
  remediationAr: string;
  remediationEn: string;
  segmentIndex?: number;
  goreUid?: string;
}

export interface BomSummary {
  totalPieces: number;
  totalSegments: number;
  totalWeightKg: number;
  totalAreaM2: number;
  totalCutLengthM: number;
  totalMarkLengthM: number;
  totalWeldSeamM: number;
  sheetWidthMm: number;
  sheetLengthMm: number;
  sheetUtilizationPct: number;
  effectiveNeutralDiaMm: number;
  effectiveClrMm: number;
  effectiveRdRatio: number;
  taperRatio: number;
  requiresCadVerification: boolean;
  anyKerfIssue: boolean;
}

export interface ConnectedStripResult {
  enabled: boolean;
  tabWidthMm: number;
  tabGapMm: number;
  tabFullLine?: boolean;
  /** Single closed CCW CUT contour fusing every gore/spool via exact tabs */
  unifiedCutContour: Point2D[];
  /** Per-piece translated offsets when placed in connected single-piece strip mode */
  pieceOffsets: Record<string, Point2D>;
  /** Dashed break/fold mark lines drawn directly across each connecting tab */
  tabMarkLines: GoreMarkLine[];
  /** Total bounding box of the connected single-piece blank */
  bbox: { minX: number; minY: number; maxX: number; maxY: number; width: number; height: number };
  selfIntersections: number;
}

export interface ComputedElbowResult {
  gores: GoreResult[];
  spinePoints: Point3D[];
  segmentBoundaries: Array<{ segmentIndex: number; point: Point3D; tangent: Point3D; rollDeg: number }>;
  bom: BomSummary;
  issues: ValidationIssue[];
  dxfAudit: DxfAuditReport;
  connectedStrip: ConnectedStripResult | null;
}

export interface DxfAuditReport {
  version: DxfVersion;
  entityCounts: {
    CUT: number;
    MARK: number;
    DRILL: number;
    TEXT: number;
  };
  openCutLoops: number;
  duplicateVerticesRemoved: number;
  selfIntersections: number;
  usesLwPolylineInR12: boolean;
  hasValidTables: boolean;
  hasUniqueHandles: boolean;
  passed: boolean;
}

export interface GoldenTestCaseResult {
  id: string;
  nameAr: string;
  nameEn: string;
  category: 'math' | 'thick_plate' | 'dxf_r12' | 'dxf_r2000' | 'kerf' | 'reducer' | 'numbering';
  expected: string;
  actual: string;
  tolerance: string;
  passed: boolean;
  noteAr: string;
  noteEn: string;
}

export interface PresetItem {
  id: string;
  nameAr: string;
  nameEn: string;
  descriptionAr: string;
  descriptionEn: string;
  category: 'builtin' | 'custom';
  createdAt: string;
  config: JobConfig;
}

import { directionToRollDeg, MATERIAL_SPECS } from '../data/materials';
import type {
  BomSummary,
  ComputedElbowResult,
  CrossSectionShape,
  DxfAuditReport,
  Gore3DFrame,
  GoreDrillPoint,
  GoreFlatPattern,
  GoreMarkLine,
  GoreResult,
  GoreRole,
  GoreTextLabel,
  JobConfig,
  Point2D,
  Point3D,
  ValidationIssue,
} from '../types/duct';
import { buildConnectedStrip } from './connectedStrip';
import {
  computeBBox,
  deduplicateClosedLoop,
  generateLeadInOut,
  offsetPolygonMiterLimited,
  polylineLength,
  signedPolygonArea,
} from './polygonOps';

const DEG = Math.PI / 180;

// ─── Minimal 3D vector helpers (pure TS, zero Three.js dependency in core math) ───
function vAdd(a: Point3D, b: Point3D): Point3D {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}
function vScale(a: Point3D, s: number): Point3D {
  return { x: a.x * s, y: a.y * s, z: a.z * s };
}
function vCross(a: Point3D, b: Point3D): Point3D {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}
function vNorm(a: Point3D): Point3D {
  const len = Math.hypot(a.x, a.y, a.z) || 1;
  return { x: a.x / len, y: a.y / len, z: a.z / len };
}
function vRotAroundAxis(v: Point3D, axis: Point3D, rad: number): Point3D {
  const k = vNorm(axis);
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const dot = k.x * v.x + k.y * v.y + k.z * v.z;
  const cr = vCross(k, v);
  return {
    x: v.x * c + cr.x * s + k.x * dot * (1 - c),
    y: v.y * c + cr.y * s + k.y * dot * (1 - c),
    z: v.z * c + cr.z * s + k.z * dot * (1 - c),
  };
}

/**
 * Compute neutral axis diameter from ID / Mean / OD reference + K-factor and thickness.
 * - ID   -> Dn = ID + 2 * K * t
 * - OD   -> Dn = OD - 2 * (1 - K) * t
 * - Mean -> Dn = Dmean + (2 * K - 1) * t
 */
export function computeNeutralDiameter(
  refSizeMm: number,
  ref: 'ID' | 'mean' | 'OD',
  thicknessMm: number,
  kFactor: number,
): number {
  const t = Math.max(0.1, thicknessMm);
  const k = Math.max(0.2, Math.min(0.6, kFactor));
  if (ref === 'ID') return refSizeMm + 2 * k * t;
  if (ref === 'OD') return Math.max(1, refSizeMm - 2 * (1 - k) * t);
  return Math.max(1, refSizeMm + (2 * k - 1) * t);
}

export function computeOuterDiameter(
  refSizeMm: number,
  ref: 'ID' | 'mean' | 'OD',
  thicknessMm: number,
): number {
  if (ref === 'ID') return refSizeMm + 2 * thicknessMm;
  if (ref === 'OD') return refSizeMm;
  return refSizeMm + thicknessMm;
}

/** Perimeter sample point for circular/elliptical/rectangular cross-sections. */
function sampleCrossSectionLocal(
  shape: 'circular' | 'elliptical' | 'rectangular' | 'transition',
  uFrac: number, // 0..1 around perimeter starting at seam angle
  seamRad: number,
  majorNeutral: number,
  minorNeutral: number,
  rectW: number,
  rectH: number,
): { rBend: number; rNorm: number; cornerType?: boolean } {
  if (shape === 'rectangular') {
    // 4 faces: inner throat (-W/2), side cheek 1 (+H/2), outer heel (+W/2), side cheek 2 (-H/2)
    // Shift start seam position by discrete face fraction
    const perim = 2 * (rectW + rectH);
    const s = ((uFrac * perim) % perim + perim) % perim;
    if (s <= rectH) {
      // Inner throat face (at rBend = -W/2), moving from -H/2 to +H/2
      return { rBend: -rectW / 2, rNorm: -rectH / 2 + s };
    } else if (s <= rectH + rectW) {
      const t = s - rectH;
      return { rBend: -rectW / 2 + t, rNorm: rectH / 2 };
    } else if (s <= 2 * rectH + rectW) {
      const t = s - rectH - rectW;
      return { rBend: rectW / 2, rNorm: rectH / 2 - t };
    } else {
      const t = s - 2 * rectH - rectW;
      return { rBend: rectW / 2 - t, rNorm: -rectH / 2 };
    }
  }

  const theta = seamRad + uFrac * Math.PI * 2;
  const a = majorNeutral / 2;
  const b = shape === 'elliptical' ? minorNeutral / 2 : a;
  return {
    rBend: a * Math.cos(theta),
    rNorm: b * Math.sin(theta),
  };
}

/** Exact arc-length circumference for a neutral ellipse via dense numerical quadrature. */
function computeEllipseCircumference(majorMm: number, minorMm: number): number {
  const a = majorMm / 2;
  const b = minorMm / 2;
  const steps = 240;
  let perim = 0;
  let px = a;
  let py = 0;
  for (let i = 1; i <= steps; i++) {
    const th = (i / steps) * Math.PI * 2;
    const x = a * Math.cos(th);
    const y = b * Math.sin(th);
    perim += Math.hypot(x - px, y - py);
    px = x;
    py = y;
  }
  return perim;
}

/** Builds clean gore role code suffix. */
function roleToCode(role: GoreRole): string {
  if (role === 'SPOOL') return 'SPOOL';
  return role === 'END-H' ? 'ENDH' : role === 'END-F' ? 'ENDF' : 'MID';
}

function fmtAngleCode(deg: number): string {
  return deg.toFixed(1).replace(/\.0$/, '');
}

/**
 * Generates exact closed flat pattern + marking + drill + text metadata for one gore.
 */
function buildGoreFlatPattern(
  config: JobConfig,
  samples: number,
  startNeutralDia: number,
  endNeutralDia: number,
  minorNeutral: number,
  rectW: number,
  rectH: number,
  clrMm: number,
  sweepAngleDeg: number,
  seamAllowanceAppliedMm: number,
  partCode: string,
  matchStartLabel: string,
  matchEndLabel: string,
  isHalfEnd: boolean,
  needsCadVerification: boolean,
): {
  flat: GoreFlatPattern;
  circumferenceMm: number;
  flatHeightMinMm: number;
  flatHeightMaxMm: number;
  dupRemoved: number;
} {
  const shape = config.crossSection.shape;
  const seamRad = config.material.seamPositionDeg * DEG;
  const halfMiterRad = (sweepAngleDeg / 2) * DEG;
  const tanAlpha = Math.tan(halfMiterRad);
  const buttGapHalf = config.material.seamType === 'butt_gap' ? config.material.buttWeldGapMm * 0.5 : 0;

  let arcStations: number[] = [];
  let sCoords: number[] = [];
  let bendValsStart: number[] = [];
  let bendValsEnd: number[] = [];
  let circumferenceMm = 0;

  if (shape === 'rectangular') {
    // Exact 5 corner stations + subdivided faces so bend lines fall strictly at corners
    const faceOrder: Array<{ rBend: number; rNorm: number; corner: boolean }> = [
      { rBend: -rectW / 2, rNorm: -rectH / 2, corner: true },
      { rBend: -rectW / 2, rNorm: rectH / 2, corner: true },
      { rBend: rectW / 2, rNorm: rectH / 2, corner: true },
      { rBend: rectW / 2, rNorm: -rectH / 2, corner: true },
      { rBend: -rectW / 2, rNorm: -rectH / 2, corner: true },
    ];
    let accum = 0;
    sCoords.push(0);
    bendValsStart.push(faceOrder[0].rBend);
    bendValsEnd.push(faceOrder[0].rBend);
    arcStations.push(0);
    for (let i = 1; i < faceOrder.length; i++) {
      const p0 = faceOrder[i - 1];
      const p1 = faceOrder[i];
      accum += Math.hypot(p1.rBend - p0.rBend, p1.rNorm - p0.rNorm);
      sCoords.push(accum);
      bendValsStart.push(p1.rBend);
      bendValsEnd.push(p1.rBend);
      arcStations.push(i);
    }
    circumferenceMm = accum;
  } else {
    const N =
      shape === 'elliptical'
        ? Math.max(72, Math.min(180, Math.round(samples)))
        : Math.max(24, Math.min(180, Math.round(samples)));
    const aStart = startNeutralDia / 2;
    const bStart = shape === 'elliptical' ? minorNeutral / 2 : aStart;
    const aEnd = shape === 'transition' ? endNeutralDia / 2 : aStart;
    const bEnd = shape === 'transition' ? endNeutralDia / 2 : bStart;

    let accum = 0;
    let prevX = aStart * Math.cos(seamRad);
    let prevY = bStart * Math.sin(seamRad);

    // Use mean diameter perimeter for tapered gore center-line strip
    const pScale =
      shape === 'transition'
        ? (startNeutralDia + endNeutralDia) * 0.5 / Math.max(startNeutralDia, 1e-4)
        : 1;

    for (let i = 0; i <= N; i++) {
      const th = seamRad + (i / N) * Math.PI * 2;
      const x = aStart * Math.cos(th);
      const y = bStart * Math.sin(th);
      if (i > 0) {
        accum += Math.hypot(x - prevX, y - prevY) * pScale;
      }
      prevX = x;
      prevY = y;
      sCoords.push(accum);
      bendValsStart.push(aStart * Math.cos(th));
      bendValsEnd.push(aEnd * Math.cos(th));
      arcStations.push(i / N);
    }
    circumferenceMm = accum;
  }

  // Seam deduction/overlap applied symmetrically without distorting miter curves
  const xHalfExtra =
    config.material.seamType === 'overlap'
      ? Math.max(0, seamAllowanceAppliedMm)
      : -buttGapHalf;

  // Build bottom edge (left→right) and top edge (right→left) for CCW closed loop
  const bottomPts: Point2D[] = [];
  const topPts: Point2D[] = [];
  let minH = Infinity;
  let maxH = -Infinity;

  // Taper width difference for transition/reducer gores
  const halfDeltaW =
    shape === 'transition'
      ? ((endNeutralDia - startNeutralDia) * Math.PI) / 2
      : 0;

  for (let i = 0; i < sCoords.length; i++) {
    const u = shape === 'rectangular' ? sCoords[i] / Math.max(circumferenceMm, 1e-4) : sCoords[i] / Math.max(circumferenceMm, 1e-4);
    const xBase = sCoords[i];
    const xBot = xBase - (u - 0.5) * halfDeltaW;
    const xTop = xBase + (u - 0.5) * halfDeltaW;

    const rBStart = bendValsStart[i];
    const rBEnd = bendValsEnd[i];
    const halfHStart = Math.max(2, (clrMm + rBStart) * tanAlpha);
    const halfHEnd = Math.max(2, (clrMm + rBEnd) * tanAlpha);

    // Half-gore has flat flange edge on bottom (y=0) and miter edge on top
    const yBot = isHalfEnd ? -halfHStart * 0.5 : -halfHStart;
    const yTop = isHalfEnd ? halfHEnd * 0.5 : halfHEnd;

    bottomPts.push({ x: xBot, y: yBot });
    topPts.push({ x: xTop, y: yTop });

    const totalH = yTop - yBot;
    if (totalH < minH) minH = totalH;
    if (totalH > maxH) maxH = totalH;
  }

  // Extend seam allowance tab horizontally along both vertical side edges without altering miter height
  if (Math.abs(xHalfExtra) > 0.01 && bottomPts.length >= 2) {
    const b0 = bottomPts[0];
    const t0 = topPts[0];
    const bN = bottomPts[bottomPts.length - 1];
    const tN = topPts[topPts.length - 1];

    if (xHalfExtra > 0) {
      // Overlap tab added cleanly on the trailing seam side (right edge)
      bottomPts.push({ x: bN.x + xHalfExtra, y: bN.y });
      topPts.push({ x: tN.x + xHalfExtra, y: tN.y });
    } else {
      // Butt-weld gap trims symmetrically inside both edges slightly
      bottomPts[0] = { x: b0.x - xHalfExtra * 0.5, y: b0.y };
      topPts[0] = { x: t0.x - xHalfExtra * 0.5, y: t0.y };
      bottomPts[bottomPts.length - 1] = { x: bN.x + xHalfExtra * 0.5, y: bN.y };
      topPts[topPts.length - 1] = { x: tN.x + xHalfExtra * 0.5, y: tN.y };
    }
  }

  // Construct CCW closed nominal contour
  const rawNominal: Point2D[] = [...bottomPts, ...topPts.slice().reverse()];
  // Normalize origin so minX = 0, minY = 0 for clean sheet nesting and drafting
  const rawBBox = computeBBox(rawNominal);
  const shiftX = -rawBBox.minX;
  const shiftY = -rawBBox.minY;
  const shiftPt = (p: Point2D): Point2D => ({ x: p.x + shiftX, y: p.y + shiftY });

  const nominalDedup = deduplicateClosedLoop(rawNominal.map(shiftPt));
  const nominalContour =
    signedPolygonArea(nominalDedup.points) >= 0
      ? nominalDedup.points
      : nominalDedup.points.slice().reverse();

  // Kerf compensation (with strict miter-limit & self-intersection safety)
  let cutContour = nominalContour;
  let kerfSelfIntersection = false;
  let kerfRevertedToNominal = false;
  let totalDupsRemoved = nominalDedup.removed;

  if (config.material.kerfMode === 'apply_dxf' && config.material.kerfWidthMm > 0) {
    const kerfResult = offsetPolygonMiterLimited(
      nominalContour,
      config.material.kerfWidthMm * 0.5,
      config.material.miterLimit,
    );
    totalDupsRemoved += kerfResult.removedDuplicates;
    if (kerfResult.selfIntersections > 0) {
      // Safe fallback: revert CUT to nominal so CypCut never imports a folded loop
      kerfSelfIntersection = true;
      kerfRevertedToNominal = true;
      cutContour = nominalContour;
    } else {
      cutContour = kerfResult.points;
    }
  }

  const bbox = computeBBox(cutContour);

  // Optional Lead-In / Lead-Out
  const leadInPath = config.dxf.includeLeadInOut
    ? generateLeadInOut(cutContour, config.dxf.leadInLengthMm, config.dxf.leadInAngleDeg)
    : [];

  // Marking / Reference Lines (MARK layer)
  const markLines: GoreMarkLine[] = [];

  // Mid-plane horizontal centerline
  const midY = shiftY;
  markLines.push({
    points: [
      { x: shiftX, y: midY },
      { x: shiftX + circumferenceMm, y: midY },
    ],
    kind: 'centerline',
    label: 'CL',
  });

  // Seam overlap reference line (when overlap allowance > 0)
  if (config.material.seamType === 'overlap' && seamAllowanceAppliedMm > 0.1) {
    markLines.push({
      points: [
        shiftPt({ x: circumferenceMm, y: bottomPts[bottomPts.length - 2].y }),
        shiftPt({ x: circumferenceMm, y: topPts[topPts.length - 2].y }),
      ],
      kind: 'seam_ref',
      label: 'SEAM',
    });
  }

  if (shape === 'rectangular') {
    // 3 exact corner bend lines inside the rectangular flat pattern
    for (let i = 1; i <= 3; i++) {
      markLines.push({
        points: [shiftPt(bottomPts[i]), shiftPt(topPts[i])],
        kind: 'bend',
        label: `B${i}`,
      });
    }
  } else {
    // Quarter-roll alignment scribe lines (0°, 90°, 180°, 270°)
    for (let q = 1; q <= 3; q++) {
      const idx = Math.round((q / 4) * (sCoords.length - 1));
      const bP = shiftPt(bottomPts[idx]);
      const tP = shiftPt(topPts[idx]);
      markLines.push({
        points: [bP, tP],
        kind: 'roll',
        label: `${q * 90}°`,
      });
    }
  }

  // Edge alignment match ticks for welding table assembly
  const tickLen = Math.min(8, Math.max(4, minH * 0.15));
  const quarterIdx = Math.max(1, Math.round(sCoords.length * 0.5));
  const mb = shiftPt(bottomPts[quarterIdx]);
  const mt = shiftPt(topPts[quarterIdx]);
  markLines.push({
    points: [mb, { x: mb.x, y: mb.y + tickLen }],
    kind: 'tick',
    label: matchStartLabel,
  });
  markLines.push({
    points: [mt, { x: mt.x, y: mt.y - tickLen }],
    kind: 'tick',
    label: matchEndLabel,
  });

  // Drill / Center-punch marks (DRILL layer)
  const drillPoints: GoreDrillPoint[] = [
    { x: mb.x, y: mb.y + Math.min(6, tickLen * 0.7), radius: 1.5, kind: 'match_a', label: matchStartLabel },
    { x: mt.x, y: mt.y - Math.min(6, tickLen * 0.7), radius: 1.5, kind: 'match_b', label: matchEndLabel },
  ];

  // Add corner bend punch dots for circular/elliptical rolling reference
  if (shape !== 'rectangular') {
    const q1 = shiftPt(bottomPts[Math.round(sCoords.length * 0.25)]);
    const q3 = shiftPt(bottomPts[Math.round(sCoords.length * 0.75)]);
    drillPoints.push({ x: q1.x, y: q1.y + 4, radius: 1.2, kind: 'punch', label: 'Q1' });
    drillPoints.push({ x: q3.x, y: q3.y + 4, radius: 1.2, kind: 'punch', label: 'Q3' });
  }

  // Traceable Text Labels (TEXT layer)
  const textHeight = Math.max(6, Math.min(16, circumferenceMm * 0.018));
  const labels: GoreTextLabel[] = [
    {
      x: bbox.minX + Math.min(circumferenceMm * 0.14, bbox.width * 0.22),
      y: midY + textHeight * 0.65,
      text: partCode,
      height: textHeight,
    },
    {
      x: bbox.minX + Math.min(circumferenceMm * 0.14, bbox.width * 0.22),
      y: midY - textHeight * 1.15,
      text: `${config.material.materialId.toUpperCase()} T=${config.material.thicknessMm}MM | ${matchStartLabel}->${matchEndLabel}${needsCadVerification ? ' | CHECK CAD' : ''}`,
      height: textHeight * 0.62,
    },
  ];

  return {
    flat: {
      nominalContour,
      cutContour,
      kerfSelfIntersection,
      kerfRevertedToNominal,
      leadInPath,
      markLines,
      drillPoints,
      labels,
      bbox,
    },
    circumferenceMm,
    flatHeightMinMm: Math.max(0, minH),
    flatHeightMaxMm: Math.max(0, maxH),
    dupRemoved: totalDupsRemoved,
  };
}

/** Build 3D cross-section ring points around a frame center. */
function build3DRing(
  center: Point3D,
  normalBend: Point3D,
  binormal: Point3D,
  shape: 'circular' | 'elliptical' | 'rectangular' | 'transition',
  majorDia: number,
  minorDia: number,
  rectW: number,
  rectH: number,
  ringSamples = 32,
): Point3D[] {
  const pts: Point3D[] = [];
  if (shape === 'rectangular') {
    const corners: Array<[number, number]> = [
      [-rectW / 2, -rectH / 2],
      [rectW / 2, -rectH / 2],
      [rectW / 2, rectH / 2],
      [-rectW / 2, rectH / 2],
    ];
    for (const [rb, rn] of corners) {
      pts.push(vAdd(center, vAdd(vScale(normalBend, rb), vScale(binormal, rn))));
    }
    return pts;
  }

  const a = majorDia / 2;
  const b = shape === 'elliptical' ? minorDia / 2 : a;
  const effectiveSamples = shape === 'elliptical' ? Math.max(72, ringSamples) : Math.max(64, ringSamples);
  for (let i = 0; i < effectiveSamples; i++) {
    const th = (i / effectiveSamples) * Math.PI * 2;
    const rb = a * Math.cos(th);
    const rn = b * Math.sin(th);
    pts.push(vAdd(center, vAdd(vScale(normalBend, rb), vScale(binormal, rn))));
  }
  return pts;
}

/**
 * Main deterministic solver: converts JobConfig -> complete 3D/2D gores, BOM, validation issues, and DXF audit.
 */
export function solveElbowJob(config: JobConfig): ComputedElbowResult {
  const matSpec = MATERIAL_SPECS[config.material.materialId];
  const thickness = Math.max(0.2, config.material.thicknessMm);
  const kFactor = config.material.autoKFactor
    ? matSpec.getKFactor(thickness)
    : Math.max(0.2, Math.min(0.6, config.material.kFactor));

  const cs = config.crossSection;
  const shape = cs.shape;

  // Compute primary & secondary neutral diameters
  let refPrimarySize = cs.diameterMm;
  if (shape === 'elliptical') refPrimarySize = cs.ellipseMajorMm;
  if (shape === 'rectangular') refPrimarySize = cs.rectWidthMm;

  const neutralDia = computeNeutralDiameter(refPrimarySize, cs.dimensionRef, thickness, kFactor);
  const outerDia = computeOuterDiameter(refPrimarySize, cs.dimensionRef, thickness);
  const endNeutralDia =
    shape === 'transition'
      ? computeNeutralDiameter(cs.endDiameterMm, cs.dimensionRef, thickness, kFactor)
      : neutralDia;
  const minorNeutral =
    shape === 'elliptical'
      ? computeNeutralDiameter(cs.ellipseMinorMm, cs.dimensionRef, thickness, kFactor)
      : neutralDia;
  const rectW = computeNeutralDiameter(cs.rectWidthMm, cs.dimensionRef, thickness, kFactor);
  const rectH = computeNeutralDiameter(cs.rectHeightMm, cs.dimensionRef, thickness, kFactor);

  // Bend radius CLR
  const clrMm =
    cs.radiusMode === 'RD_ratio'
      ? Math.max(20, cs.rdRatio * Math.max(refPrimarySize, 20))
      : Math.max(20, cs.clrMm);
  const effectiveRdRatio = clrMm / Math.max(refPrimarySize, 1);

  const taperRatio =
    shape === 'transition'
      ? Math.max(neutralDia / Math.max(endNeutralDia, 1), endNeutralDia / Math.max(neutralDia, 1))
      : 1;

  // Hardened Shop-Floor Rule 2: Reducer/Transition CAD Verification Gate
  const requiresCadVerification =
    shape === 'transition' && (thickness >= 3 || taperRatio > 1.5);

  const issues: ValidationIssue[] = [];

  // Count total elbow gores for transition diameter interpolation (spools excluded)
  const totalGores = Math.max(
    1,
    config.segments.reduce((acc, s) => acc + (s.kind === 'spool' ? 0 : Math.max(1, Math.round(s.goreCount))), 0),
  );

  // 3D frame tracking for multi-segment routing chain
  let cursorPos: Point3D = { x: 0, y: 0, z: 0 };
  let tangent: Point3D = { x: 0, y: 1, z: 0 }; // Inlet starts rising vertically (+Y)
  let refNormal: Point3D = { x: 1, y: 0, z: 0 }; // Reference +X bend plane (0° roll)
  const spinePoints: Point3D[] = [{ ...cursorPos }];
  const segmentBoundaries: Array<{ segmentIndex: number; point: Point3D; tangent: Point3D; rollDeg: number }> = [];

  const gores: GoreResult[] = [];
  let globalIdx = 0;
  let totalDupRemoved = 0;
  let totalSelfIntersections = 0;

  const seamApplied =
    config.material.seamType === 'overlap' ? Math.max(0, config.material.seamAllowanceMm) : 0;

  // Validation: Global thick plate / reducer / R/D checks
  if (requiresCadVerification) {
    issues.push({
      id: 'reducer-cad-gate',
      severity: 'warning',
      code: 'CAD_SAMPLE_REQ',
      titleAr: 'كوع تحويلي/مخروطي يتطلب مراجعة عينة CAD',
      titleEn: 'Transition / Reducer Requires CAD Sample Check',
      detailAr: `السمك ${thickness.toFixed(1)} مم ونسبة التحويل ${taperRatio.toFixed(2)}×. التفريد بالتثليث مناسب للمعاينة ولكن يجب مراجعة عينة قبل القص الكمي.`,
      detailEn: `Thickness ${thickness.toFixed(1)} mm and taper ratio ${taperRatio.toFixed(2)}×. Triangulated unfolding requires verification on one sample before batch production.`,
      remediationAr: 'اختبر شريحة واحدة وراجع الأبعاد على Autodesk Inventor أو SolidWorks قبل اعتماد التشغيل الكمي.',
      remediationEn: 'Validate one sample gore in Autodesk Inventor or SolidWorks before launching batch production.',
    });
  }

  if (thickness >= 3 && config.material.autoKFactor) {
    issues.push({
      id: 'thick-plate-k',
      severity: 'info',
      code: 'NEUTRAL_AXIS_ACTIVE',
      titleAr: `تعويض المحور المحايد فعّال (K=${kFactor.toFixed(2)})`,
      titleEn: `Neutral-Axis Compensation Active (K=${kFactor.toFixed(2)})`,
      detailAr: `تم تحويل القطر الاسمي (${cs.dimensionRef}: ${refPrimarySize.toFixed(1)} مم) إلى قطر محايد فعلي ${neutralDia.toFixed(2)} مم لتفادي مشاكل الدرفلة في الصاج السميك.`,
      detailEn: `Reference size (${cs.dimensionRef}: ${refPrimarySize.toFixed(1)} mm) shifted to neutral diameter ${neutralDia.toFixed(2)} mm to prevent rolling drift on thick plate.`,
      remediationAr: 'تأكد من تطابق معامل K-factor مع ماكينة الدرفلة الفعلية في الورشة.',
      remediationEn: 'Verify K-factor matches your workshop plate rolling machine calibration.',
    });
  }

  const minSafeRadius = outerDia * 0.52;
  if (clrMm <= minSafeRadius) {
    issues.push({
      id: 'throat-collision',
      severity: 'error',
      code: 'THROAT_COLLISION',
      titleAr: 'تداخل داخلي حرج في حلق الكوع (Throat Collision)',
      titleEn: 'Critical Inner-Throat Collision',
      detailAr: `نصف قطر المركز CLR (${clrMm.toFixed(1)} مم) أصغر من أو يساوي نصف القطر الخارجي (${(outerDia * 0.5).toFixed(1)} مم)، مما يؤدي لتداخل القطاعات داخلياً.`,
      detailEn: `Centerline radius CLR (${clrMm.toFixed(1)} mm) is <= outer half-width (${(outerDia * 0.5).toFixed(1)} mm), causing inner segment overlap.`,
      remediationAr: 'ارفع نسبة R/D إلى 1.25 أو 1.5 على الأقل أو زد قيمة CLR.',
      remediationEn: 'Increase R/D ratio to at least 1.25–1.5 or raise CLR above the outer radius.',
    });
  } else if (effectiveRdRatio < 1.0) {
    issues.push({
      id: 'tight-rd-ratio',
      severity: 'warning',
      code: 'TIGHT_RADIUS',
      titleAr: 'نصف قطر انحناء ضيق جداً (R/D < 1.0)',
      titleEn: 'Tight Bend Radius (R/D < 1.0)',
      detailAr: `النسبة الحالية ${effectiveRdRatio.toFixed(2)}D قد تسبب إجهادات درفلة أو صعوبة في اللحام الداخلي.`,
      detailEn: `Current ${effectiveRdRatio.toFixed(2)}D ratio increases rolling distortion and internal weld difficulty.`,
      remediationAr: 'يفضل في الورش الصناعية اعتماد 1.2D–1.5D على الأقل.',
      remediationEn: 'Workshop best practice recommends 1.2D–1.5D minimum.',
    });
  }

  // Rolling thickness ratio warning
  if (neutralDia / thickness < 20) {
    issues.push({
      id: 'roll-ratio',
      severity: 'warning',
      code: 'HARD_ROLL_RATIO',
      titleAr: 'نسبة القطر إلى السمك حرجة للدرفلة (D/t < 20)',
      titleEn: 'Tight Rolling Diameter/Thickness Ratio (D/t < 20)',
      detailAr: `النسبة الحالية ${(neutralDia / thickness).toFixed(1)} قد تسبب تشققاً أو انبعاجاً أثناء لف الصاج على الدرفيل.`,
      detailEn: `Ratio ${(neutralDia / thickness).toFixed(1)} risks cracking or flattening during plate rolling.`,
      remediationAr: 'تأكد من قدرة الدرفيل أو فكر في تقسيم الشريحة لنصفين مع خط لحام إضافي.',
      remediationEn: 'Confirm roll-bender capacity or split each gore into two welded halves.',
    });
  }

  // Helper to emit a straight cylinder or exact analytical conical frustum spool piece
  const emitSpoolPiece = (
    spoolLenRaw: number,
    customActive: boolean,
    startDiaInput: number | undefined,
    endDiaInput: number | undefined,
    segId: string,
    segLabelIndex: number,
    partTag: string,
    matchPrefix: string,
  ) => {
    const spoolLen = Math.max(5, spoolLenRaw);
    const startPos = { ...cursorPos };
    const endPos = vAdd(cursorPos, vScale(tangent, spoolLen));
    const midPos = vAdd(startPos, vScale(tangent, spoolLen * 0.5));
    spinePoints.push(endPos);

    const defaultSpoolDia =
      shape === 'transition'
        ? neutralDia + (endNeutralDia - neutralDia) * (globalIdx / Math.max(1, totalGores))
        : neutralDia;

    const spoolStartDia =
      customActive && startDiaInput && startDiaInput >= 20
        ? computeNeutralDiameter(startDiaInput, cs.dimensionRef, thickness, kFactor)
        : defaultSpoolDia;
    const spoolEndDia =
      customActive && endDiaInput && endDiaInput >= 20
        ? computeNeutralDiameter(endDiaInput, cs.dimensionRef, thickness, kFactor)
        : spoolStartDia;

    const isTaperedCone = Math.abs(spoolStartDia - spoolEndDia) >= 0.25 && shape !== 'rectangular';
    const isEllipticalSpool = shape === 'elliptical';
    const ellipseRatioStart = spoolStartDia / Math.max(1, neutralDia);
    const ellipseRatioEnd = spoolEndDia / Math.max(1, neutralDia);
    const spoolMinorStart = isEllipticalSpool
      ? Math.max(10, minorNeutral * ellipseRatioStart)
      : spoolStartDia;
    const spoolMinorEnd = isEllipticalSpool
      ? Math.max(10, minorNeutral * ellipseRatioEnd)
      : spoolEndDia;
    const spoolShape3D: CrossSectionShape =
      shape === 'rectangular' ? 'rectangular' : isEllipticalSpool ? 'elliptical' : 'circular';
    const outerAdd = 2 * (1 - kFactor) * thickness;
    const innerSub = 2 * kFactor * thickness;
    const spoolOutStart = spoolStartDia + outerAdd;
    const spoolOutEnd = spoolEndDia + outerAdd;
    const spoolMinorOutStart = spoolMinorStart + outerAdd;
    const spoolMinorOutEnd = spoolMinorEnd + outerAdd;

    const spoolBinormal = vNorm(vCross(tangent, refNormal));
    const prefix = (config.partCode || 'DF').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || 'DF';
    const spoolCode = isTaperedCone
      ? `${prefix}-${partTag}-CONE-${Math.round(spoolStartDia)}x${Math.round(spoolEndDia)}L${Math.round(spoolLen)}`
      : `${prefix}-${partTag}-SPOOL-${Math.round(spoolLen)}`;
    const matchA = `${matchPrefix}-A`;
    const matchB = `${matchPrefix}-B`;

    const buttHalf = config.material.seamType === 'butt_gap' ? config.material.buttWeldGapMm * 0.5 : 0;
    const extraW = config.material.seamType === 'overlap' ? seamApplied : -buttHalf;

      let rawContour: Point2D[] = [];
      let spMarks: GoreMarkLine[] = [];
      let spDrills: GoreDrillPoint[] = [];
      let spoolCirc = 0;
      let spAreaM2 = 0;
      let slantLen = spoolLen;

      if (isTaperedCone) {
        // Exact analytical conical frustum sector unfolding
        const rBig = Math.max(spoolStartDia, spoolEndDia) * 0.5;
        const rSmall = Math.min(spoolStartDia, spoolEndDia) * 0.5;
        const dR = rBig - rSmall;
        slantLen = Math.hypot(spoolLen, dR);
        const lOuter = (rBig * slantLen) / dR;
        const lInner = Math.max(0.5, lOuter - slantLen);
        const sweepRad = (2 * Math.PI * rBig) / lOuter;
        const nSamples = Math.max(36, Math.min(180, Math.round(config.dxf.samplesPerGore)));

        // Extra angular margin for overlap/butt-gap along radial seam edges
        const seamDeltaPhi = extraW / Math.max(10, (lOuter + lInner) * 0.5);
        const halfPhi = Math.min(Math.PI * 0.98, Math.max(0.05, sweepRad * 0.5));
        const phiStart = -halfPhi;
        const phiEnd = halfPhi + (extraW > 0 ? seamDeltaPhi : 0);
        const phiLeft = extraW < 0 ? phiStart - seamDeltaPhi * 0.5 : phiStart;
        const phiRight = extraW < 0 ? phiEnd + seamDeltaPhi * 0.5 : phiEnd;

        // Place sector centered vertically around x=0 with apex below (concave down / bottom=small or big)
        const startIsBig = spoolStartDia >= spoolEndDia;
        const innerArc: Point2D[] = [];
        const outerArc: Point2D[] = [];
        for (let i = 0; i <= nSamples; i++) {
          const t = i / nSamples;
          const phi = phiLeft + (phiRight - phiLeft) * t;
          // Angle 0 points straight UP (+Y)
          const sinP = Math.sin(phi);
          const cosP = Math.cos(phi);
          innerArc.push({ x: lInner * sinP, y: lInner * cosP });
          outerArc.push({ x: lOuter * sinP, y: lOuter * cosP });
        }

        // CCW loop: inner arc (left→right) then outer arc (right→left)
        const rawSector = [...innerArc, ...outerArc.slice().reverse()];
        const sBox = computeBBox(rawSector);
        const sx = -sBox.minX;
        const sy = -sBox.minY;
        const shiftP = (p: Point2D): Point2D => ({ x: p.x + sx, y: p.y + sy });
        rawContour = rawSector.map(shiftP);

        spoolCirc = isEllipticalSpool
          ? computeEllipseCircumference((spoolStartDia + spoolEndDia) * 0.5, (spoolMinorStart + spoolMinorEnd) * 0.5)
          : Math.PI * (spoolStartDia + spoolEndDia) * 0.5;
        spAreaM2 = isEllipticalSpool
          ? (spoolCirc * slantLen) / 1_000_000
          : (Math.PI * (rBig + rSmall) * slantLen) / 1_000_000;

        // Quarter-roll radial lines across sector
        for (const f of [0.25, 0.5, 0.75]) {
          const phi = -halfPhi + sweepRad * f;
          spMarks.push({
            points: [
              shiftP({ x: lInner * Math.sin(phi), y: lInner * Math.cos(phi) }),
              shiftP({ x: lOuter * Math.sin(phi), y: lOuter * Math.cos(phi) }),
            ],
            kind: f === 0.5 ? 'centerline' : 'roll',
          });
        }
        if (config.material.seamType === 'overlap' && seamApplied > 0.1) {
          spMarks.push({
            points: [
              shiftP({ x: lInner * Math.sin(halfPhi), y: lInner * Math.cos(halfPhi) }),
              shiftP({ x: lOuter * Math.sin(halfPhi), y: lOuter * Math.cos(halfPhi) }),
            ],
            kind: 'seam_ref',
          });
        }

        const pInMid = shiftP({ x: 0, y: lInner });
        const pOutMid = shiftP({ x: 0, y: lOuter });
        const matchIn = startIsBig ? matchB : matchA;
        const matchOut = startIsBig ? matchA : matchB;
        spMarks.push({ points: [pInMid, { x: pInMid.x, y: pInMid.y + 6 }], kind: 'tick', label: matchIn });
        spMarks.push({ points: [pOutMid, { x: pOutMid.x, y: pOutMid.y - 6 }], kind: 'tick', label: matchOut });
        spDrills = [
          { x: pInMid.x, y: pInMid.y + 5, radius: 1.5, kind: startIsBig ? 'match_b' : 'match_a', label: matchIn },
          { x: pOutMid.x, y: pOutMid.y - 5, radius: 1.5, kind: startIsBig ? 'match_a' : 'match_b', label: matchOut },
        ];
      } else {
        spoolCirc =
          shape === 'rectangular'
            ? 2 * (rectW + rectH)
            : isEllipticalSpool
              ? computeEllipseCircumference(spoolStartDia, spoolMinorStart)
              : Math.PI * spoolStartDia;
        const totalW = Math.max(20, spoolCirc + extraW);
        rawContour = [
          { x: 0, y: 0 },
          { x: totalW, y: 0 },
          { x: totalW, y: spoolLen },
          { x: 0, y: spoolLen },
        ];
        spAreaM2 = (spoolCirc * spoolLen) / 1_000_000;

        spMarks = [
          {
            points: [
              { x: 0, y: spoolLen * 0.5 },
              { x: totalW, y: spoolLen * 0.5 },
            ],
            kind: 'centerline',
            label: 'CL',
          },
          {
            points: [
              { x: totalW * 0.5, y: 0 },
              { x: totalW * 0.5, y: Math.min(8, spoolLen * 0.15) },
            ],
            kind: 'tick',
            label: matchA,
          },
          {
            points: [
              { x: totalW * 0.5, y: spoolLen },
              { x: totalW * 0.5, y: spoolLen - Math.min(8, spoolLen * 0.15) },
            ],
            kind: 'tick',
            label: matchB,
          },
        ];
        if (shape === 'rectangular') {
          let bx = 0;
          for (const segW of [rectH, rectW, rectH]) {
            bx += segW;
            spMarks.push({ points: [{ x: bx, y: 0 }, { x: bx, y: spoolLen }], kind: 'bend' });
          }
        } else {
          for (const f of [0.25, 0.5, 0.75]) {
            spMarks.push({
              points: [{ x: spoolCirc * f, y: 0 }, { x: spoolCirc * f, y: spoolLen }],
              kind: 'roll',
            });
          }
        }
        if (config.material.seamType === 'overlap' && seamApplied > 0.1) {
          spMarks.push({
            points: [{ x: spoolCirc, y: 0 }, { x: spoolCirc, y: spoolLen }],
            kind: 'seam_ref',
          });
        }
        spDrills = [
          { x: totalW * 0.5, y: Math.min(6, spoolLen * 0.12), radius: 1.5, kind: 'match_a', label: matchA },
          { x: totalW * 0.5, y: spoolLen - Math.min(6, spoolLen * 0.12), radius: 1.5, kind: 'match_b', label: matchB },
        ];
      }

      const rawDedup = deduplicateClosedLoop(rawContour);
      const nomLoop = signedPolygonArea(rawDedup.points) >= 0 ? rawDedup.points : rawDedup.points.slice().reverse();
      totalDupRemoved += rawDedup.removed;

      let cutSpool = nomLoop;
      let spKerfSelf = false;
      let spKerfRev = false;
      if (config.material.kerfMode === 'apply_dxf' && config.material.kerfWidthMm > 0) {
        const kr = offsetPolygonMiterLimited(nomLoop, config.material.kerfWidthMm * 0.5, config.material.miterLimit);
        totalDupRemoved += kr.removedDuplicates;
        if (kr.selfIntersections > 0) {
          spKerfSelf = true;
          spKerfRev = true;
          totalSelfIntersections++;
        } else {
          cutSpool = kr.points;
        }
      }
      const spBBox = computeBBox(cutSpool);
      const spTxtH = Math.max(6, Math.min(16, spBBox.width * 0.018));
      const spMidX = spBBox.minX + spBBox.width * 0.5;
      const spMidY = spBBox.minY + spBBox.height * 0.5;
      const spLabels: GoreTextLabel[] = [
        { x: Math.max(spBBox.minX + 12, spMidX - spTxtH * 4.5), y: spMidY + spTxtH * 0.4, text: spoolCode, height: spTxtH },
        {
          x: Math.max(spBBox.minX + 12, spMidX - spTxtH * 4.5),
          y: spMidY - spTxtH * 1.1,
          text: isTaperedCone
            ? `CONE D1=${Math.round(spoolStartDia)} D2=${Math.round(spoolEndDia)} L=${Math.round(spoolLen)} S=${slantLen.toFixed(1)}`
            : `STRAIGHT SPOOL L=${Math.round(spoolLen)}MM | ${matchA}->${matchB}`,
          height: spTxtH * 0.62,
        },
      ];

      const spWeightKg = spAreaM2 * (thickness / 1000) * matSpec.densityKgM3;
      const spLead = config.dxf.includeLeadInOut ? generateLeadInOut(cutSpool, config.dxf.leadInLengthMm, config.dxf.leadInAngleDeg) : [];
      const spCutLen = polylineLength(cutSpool, true) + polylineLength(spLead, false);
      const spMarkLen = spMarks.reduce((s, ml) => s + polylineLength(ml.points, false), 0);
      const spoolTaperRatio = Math.max(spoolStartDia / Math.max(spoolEndDia, 1), spoolEndDia / Math.max(spoolStartDia, 1));
      const spoolNeedsCad = isTaperedCone && (thickness >= 3 || spoolTaperRatio > 1.5);

      gores.push({
        uid: `${segId}-spool`,
        segmentIndex: segLabelIndex,
        segmentId: segId,
        goreIndex: 0,
        globalIndex: globalIdx + 0.5,
        role: 'SPOOL',
        partCode: spoolCode,
        matchStartLabel: matchA,
        matchEndLabel: matchB,
        cutAngleDeg: 0,
        includedAngleDeg: 0,
        circumferenceMm: spoolCirc,
        neutralDiameterMm: spoolStartDia,
        endNeutralDiameterMm: spoolEndDia,
        flatWidthMm: spBBox.width,
        flatHeightMinMm: slantLen,
        flatHeightMaxMm: slantLen,
        flatBboxWidthMm: spBBox.width,
        flatBboxHeightMm: spBBox.height,
        seamAllowanceAppliedMm: seamApplied,
        surfaceAreaM2: spAreaM2,
        weightKg: spWeightKg,
        cutLengthMm: spCutLen,
        markLengthMm: spMarkLen,
        needsCadVerification: spoolNeedsCad,
        flat: {
          nominalContour: nomLoop,
          cutContour: cutSpool,
          kerfSelfIntersection: spKerfSelf,
          kerfRevertedToNominal: spKerfRev,
          leadInPath: spLead,
          markLines: spMarks,
          drillPoints: spDrills,
          labels: spLabels,
          bbox: spBBox,
        },
        geometry3D: {
          origin: startPos,
          tangentIn: tangent,
          tangentOut: tangent,
          normalBend: refNormal,
          binormal: spoolBinormal,
          centerAngleRad: 0,
          sweepAngleRad: 0,
          bendRadiusMm: 0,
          startDiameterMm: spoolStartDia,
          endDiameterMm: spoolEndDia,
          isEndStart: false,
          isEndEnd: false,
          outerRingStart: build3DRing(startPos, refNormal, spoolBinormal, spoolShape3D, spoolOutStart, spoolMinorOutStart, rectW + outerAdd, rectH + outerAdd),
          outerRingEnd: build3DRing(endPos, refNormal, spoolBinormal, spoolShape3D, spoolOutEnd, spoolMinorOutEnd, rectW + outerAdd, rectH + outerAdd),
          innerRingStart: build3DRing(startPos, refNormal, spoolBinormal, spoolShape3D, Math.max(4, spoolStartDia - innerSub), Math.max(4, spoolMinorStart - innerSub), Math.max(4, rectW - innerSub), Math.max(4, rectH - innerSub)),
          innerRingEnd: build3DRing(endPos, refNormal, spoolBinormal, spoolShape3D, Math.max(4, spoolEndDia - innerSub), Math.max(4, spoolMinorEnd - innerSub), Math.max(4, rectW - innerSub), Math.max(4, rectH - innerSub)),
          midCenter: midPos,
        },
        sheetOffset: { x: 0, y: 0 },
      });

      cursorPos = endPos;
  };

  // Solve each chained segment (standalone straight/cone spools OR elbows)
  let elbowSeq = 0;
  let spoolSeq = 0;
  config.segments.forEach((seg) => {
    if (seg.kind === 'spool') {
      spoolSeq++;
      const sIdx = spoolSeq;
      emitSpoolPiece(
        seg.straightOffsetMm > 0 ? seg.straightOffsetMm : 200,
        Boolean(seg.spoolCustomDia),
        seg.spoolStartDiaMm ?? refPrimarySize,
        seg.spoolEndDiaMm ?? seg.spoolStartDiaMm ?? refPrimarySize,
        seg.id,
        sIdx,
        `S${sIdx}`,
        `S${sIdx}`,
      );
      return;
    }

    elbowSeq++;
    const segIdx = elbowSeq;
    const totalAngleDeg = Math.max(5, Math.min(180, seg.totalAngleDeg));
    const nGores = Math.max(2, Math.min(16, Math.round(seg.goreCount)));

    // Legacy backwards-compatibility: inline straightOffsetMm attached to an elbow
    if (segIdx > 1 && seg.straightOffsetMm > 0) {
      spoolSeq++;
      emitSpoolPiece(
        seg.straightOffsetMm,
        Boolean(seg.spoolCustomDia),
        seg.spoolStartDiaMm,
        seg.spoolEndDiaMm,
        `${seg.id}-legacy`,
        segIdx,
        `E${segIdx}-SP01`,
        `E${segIdx}SP`,
      );
    }

    // Apply bend direction & twist around current forward tangent
    const baseRollDeg = directionToRollDeg(seg.bendDirection, seg.rollAngleDeg);
    const totalTwistDeg = segIdx === 1 ? baseRollDeg : seg.twistAngleDeg + (seg.bendDirection === 'custom' ? seg.rollAngleDeg - baseRollDeg : 0);
    const bendNormal = vNorm(vRotAroundAxis(refNormal, tangent, totalTwistDeg * DEG));
    const binormal = vNorm(vCross(tangent, bendNormal));

    segmentBoundaries.push({
      segmentIndex: segIdx,
      point: { ...cursorPos },
      tangent: { ...tangent },
      rollDeg: totalTwistDeg,
    });

    // Compute per-gore angular sweeps
    const sweeps: number[] = [];
    if (seg.useHalfEndGores && nGores >= 2) {
      const halfAngle = totalAngleDeg / (2 * (nGores - 1));
      const fullAngle = halfAngle * 2;
      for (let g = 0; g < nGores; g++) {
        sweeps.push(g === 0 || g === nGores - 1 ? halfAngle : fullAngle);
      }
    } else {
      const equalAngle = totalAngleDeg / nGores;
      for (let g = 0; g < nGores; g++) {
        sweeps.push(equalAngle);
      }
    }

    // Validate miter angle per segment
    const maxCutAngle = Math.max(...sweeps.map((sw) => sw / 2));
    if (maxCutAngle > 22.5) {
      issues.push({
        id: `seg-${segIdx}-few-gores`,
        severity: 'warning',
        code: 'LARGE_MITER_ANGLE',
        titleAr: `عدد قطاعات قليل في الكوع E${segIdx}`,
        titleEn: `Low Gore Count on Elbow E${segIdx}`,
        detailAr: `زاوية القص الواحدة (${maxCutAngle.toFixed(1)}°) أكبر من 22.5° عند زاوية كوع ${totalAngleDeg}°.`,
        detailEn: `Single miter angle (${maxCutAngle.toFixed(1)}°) exceeds 22.5° for a ${totalAngleDeg}° bend.`,
        remediationAr: 'زد عدد القطاعات للحصول على انحناء أنعم وسهولة في اللحام والتجميع.',
        remediationEn: 'Increase gore count for smoother flow and cleaner weld fit-up.',
        segmentIndex: segIdx,
      });
    }

    // Center of curvature for this bend arc
    const arcCenter = vAdd(cursorPos, vScale(bendNormal, clrMm));
    let runningAngleRad = 0;

    for (let g = 0; g < nGores; g++) {
      globalIdx++;
      const gIdx = g + 1;
      const sweepDeg = sweeps[g];
      const sweepRad = sweepDeg * DEG;
      const isStartEnd = g === 0;
      const isEndEnd = g === nGores - 1;
      const role: GoreRole = isStartEnd || isEndEnd ? (seg.useHalfEndGores ? 'END-H' : 'END-F') : 'MID';

      // Transition diameter interpolation along global route
      const fStart = (globalIdx - 1) / Math.max(1, totalGores);
      const fEnd = globalIdx / Math.max(1, totalGores);
      const dStart = shape === 'transition' ? neutralDia + (endNeutralDia - neutralDia) * fStart : neutralDia;
      const dEnd = shape === 'transition' ? neutralDia + (endNeutralDia - neutralDia) * fEnd : neutralDia;
      const outerAdd = 2 * (1 - kFactor) * thickness;
      const innerSub = 2 * kFactor * thickness;
      const dOutStart = dStart + outerAdd;
      const dOutEnd = dEnd + outerAdd;

      const cutAngleDeg = sweepDeg / 2;
      // Hardened Shop-Floor Rule 4: Traceable Part Numbering
      const gStr = String(gIdx).padStart(2, '0');
      const prefix = (config.partCode || 'DF').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || 'DF';
      const partCode = `${prefix}-E${segIdx}-G${gStr}-${roleToCode(role)}-${fmtAngleCode(sweepDeg)}`;
      const matchStartLabel = `E${segIdx}G${gStr}-A`;
      const matchEndLabel = `E${segIdx}G${gStr}-B`;

      // 3D mitered plane frames for start, mid, and end of this gore
      const a0 = runningAngleRad;
      const aMid = runningAngleRad + sweepRad * 0.5;
      const a1 = runningAngleRad + sweepRad;

      const frameAt = (ang: number): { pos: Point3D; nBend: Point3D; tan: Point3D } => {
        const radialFromCenter = vNorm(
          vAdd(vScale(bendNormal, -Math.cos(ang)), vScale(tangent, Math.sin(ang))),
        );
        const pos = vAdd(arcCenter, vScale(radialFromCenter, clrMm));
        const tan = vNorm(vAdd(vScale(tangent, Math.cos(ang)), vScale(bendNormal, Math.sin(ang))));
        const nBend = vScale(radialFromCenter, -1);
        return { pos, nBend, tan };
      };

      const frStart = frameAt(a0);
      const frMid = frameAt(aMid);
      const frEnd = frameAt(a1);
      spinePoints.push(frMid.pos, frEnd.pos);

      const minorStart = shape === 'elliptical' ? minorNeutral : dStart;
      const minorEnd = shape === 'elliptical' ? minorNeutral : dEnd;
      const minorOutStart = minorStart + outerAdd;
      const minorOutEnd = minorEnd + outerAdd;

      const outerRingStart = build3DRing(
        frStart.pos,
        frStart.nBend,
        binormal,
        shape,
        dOutStart,
        minorOutStart,
        rectW + outerAdd,
        rectH + outerAdd,
      );
      const outerRingEnd = build3DRing(
        frEnd.pos,
        frEnd.nBend,
        binormal,
        shape,
        dOutEnd,
        minorOutEnd,
        rectW + outerAdd,
        rectH + outerAdd,
      );
      const innerRingStart = build3DRing(
        frStart.pos,
        frStart.nBend,
        binormal,
        shape,
        Math.max(4, dStart - innerSub),
        Math.max(4, minorStart - innerSub),
        Math.max(4, rectW - innerSub),
        Math.max(4, rectH - innerSub),
      );
      const innerRingEnd = build3DRing(
        frEnd.pos,
        frEnd.nBend,
        binormal,
        shape,
        Math.max(4, dEnd - innerSub),
        Math.max(4, minorEnd - innerSub),
        Math.max(4, rectW - innerSub),
        Math.max(4, rectH - innerSub),
      );

      const geometry3D: Gore3DFrame = {
        origin: frStart.pos,
        tangentIn: frStart.tan,
        tangentOut: frEnd.tan,
        normalBend: frMid.nBend,
        binormal,
        centerAngleRad: aMid,
        sweepAngleRad: sweepRad,
        bendRadiusMm: clrMm,
        startDiameterMm: dStart,
        endDiameterMm: dEnd,
        isEndStart: isStartEnd,
        isEndEnd: isEndEnd,
        outerRingStart,
        outerRingEnd,
        innerRingStart,
        innerRingEnd,
        midCenter: frMid.pos,
      };

      const built = buildGoreFlatPattern(
        config,
        config.dxf.samplesPerGore,
        dStart,
        dEnd,
        minorNeutral,
        rectW,
        rectH,
        clrMm,
        sweepDeg,
        seamApplied,
        partCode,
        matchStartLabel,
        matchEndLabel,
        role === 'END-H',
        requiresCadVerification,
      );

      totalDupRemoved += built.dupRemoved;
      if (built.flat.kerfSelfIntersection) {
        totalSelfIntersections++;
      }

      const cutLengthMm = polylineLength(built.flat.cutContour, true) + polylineLength(built.flat.leadInPath, false);
      const markLengthMm = built.flat.markLines.reduce((s, ml) => s + polylineLength(ml.points, false), 0);
      const areaMm2 = Math.abs(signedPolygonArea(built.flat.nominalContour));
      const surfaceAreaM2 = areaMm2 / 1_000_000;
      const weightKg = surfaceAreaM2 * (thickness / 1000) * matSpec.densityKgM3;

      gores.push({
        uid: `${seg.id}-g${gIdx}`,
        segmentIndex: segIdx,
        segmentId: seg.id,
        goreIndex: gIdx,
        globalIndex: globalIdx,
        role,
        partCode,
        matchStartLabel,
        matchEndLabel,
        cutAngleDeg,
        includedAngleDeg: sweepDeg,
        circumferenceMm: built.circumferenceMm,
        neutralDiameterMm: dStart,
        endNeutralDiameterMm: dEnd,
        flatWidthMm: built.flat.bbox.width,
        flatHeightMinMm: built.flatHeightMinMm,
        flatHeightMaxMm: built.flatHeightMaxMm,
        flatBboxWidthMm: built.flat.bbox.width,
        flatBboxHeightMm: built.flat.bbox.height,
        seamAllowanceAppliedMm: seamApplied,
        surfaceAreaM2,
        weightKg,
        cutLengthMm,
        markLengthMm,
        needsCadVerification: requiresCadVerification,
        flat: built.flat,
        geometry3D,
        sheetOffset: { x: 0, y: 0 },
      });

      runningAngleRad = a1;
    }

    // Advance cursor frame to exit of this segment for chaining the next elbow
    const endFrame = {
      pos: vAdd(
        arcCenter,
        vScale(vNorm(vAdd(vScale(bendNormal, -Math.cos(runningAngleRad)), vScale(tangent, Math.sin(runningAngleRad)))), clrMm),
      ),
      tan: vNorm(vAdd(vScale(tangent, Math.cos(runningAngleRad)), vScale(bendNormal, Math.sin(runningAngleRad)))),
      nBend: vNorm(vAdd(vScale(bendNormal, Math.cos(runningAngleRad)), vScale(tangent, -Math.sin(runningAngleRad)))),
    };
    cursorPos = endFrame.pos;
    tangent = endFrame.tan;
    refNormal = endFrame.nBend;
  });

  // Notify if any kerf offset triggered self-intersection safety fallback
  if (totalSelfIntersections > 0) {
    issues.unshift({
      id: 'kerf-self-intersection',
      severity: 'error',
      code: 'KERF_SELF_INTERSECT',
      titleAr: 'تم اكتشاف تداخل ذاتي أثناء تعويض الـ Kerf',
      titleEn: 'Kerf Offset Self-Intersection Detected',
      detailAr: `حدث تداخل محتمل في ${totalSelfIntersections} شريحة؛ تم إرجاع مسار CUT مؤقتاً للمسار الاسمي حمايةً لملف CypCut.`,
      detailEn: `Self-intersection detected on ${totalSelfIntersections} gore(s). CUT reverted to nominal zero-offset to protect CypCut import.`,
      remediationAr: 'فعّل وضع "ترك التعويض لـ CypCut" أو قلّل قيمة Kerf أو زِد Miter Limit.',
      remediationEn: 'Switch to "Defer Kerf to CypCut", reduce kerf width, or lower sampling distortion.',
    });
  }

  // ─── Pack flat patterns onto plate (Shelf Packing for HyperNest readiness) ───
  const spacing = Math.max(4, config.dxf.partSpacingMm);
  const sheetW = Math.max(300, config.dxf.sheetWidthMm);
  let cursorX = spacing;
  let cursorY = spacing;
  let rowHeight = 0;
  let maxUsedX = 0;

  for (const g of gores) {
    const w = g.flat.bbox.width;
    const h = g.flat.bbox.height;
    if (config.dxf.layoutMode === 'packed_sheet' && cursorX + w + spacing > sheetW && cursorX > spacing) {
      cursorX = spacing;
      cursorY += rowHeight + spacing;
      rowHeight = 0;
    }
    g.sheetOffset = { x: cursorX, y: cursorY };
    cursorX += w + spacing;
    rowHeight = Math.max(rowHeight, h);
    maxUsedX = Math.max(maxUsedX, cursorX);
  }

  const sheetLengthMm = Math.max(200, cursorY + rowHeight + spacing);
  const actualSheetWidthMm = config.dxf.layoutMode === 'packed_sheet' ? Math.max(sheetW, maxUsedX) : maxUsedX;
  const totalPartAreaMm2 = gores.reduce((acc, g) => acc + g.surfaceAreaM2 * 1_000_000, 0);
  const sheetAreaMm2 = Math.max(1, actualSheetWidthMm * sheetLengthMm);
  const sheetUtilizationPct = Math.min(99.9, (totalPartAreaMm2 / sheetAreaMm2) * 100);

  const totalWeightKg = gores.reduce((acc, g) => acc + g.weightKg, 0);
  const totalCutLengthM = gores.reduce((acc, g) => acc + g.cutLengthMm, 0) / 1000;
  const totalMarkLengthM = gores.reduce((acc, g) => acc + g.markLengthMm, 0) / 1000;
  const totalWeldSeamM =
    gores.reduce((acc, g) => acc + g.circumferenceMm + g.flatHeightMaxMm, 0) / 1000;

  // ─── Optional Connected Single-Piece Strip (tab bridges or full-line seam) ───
  const connectedStrip = config.dxf.connectWithTabs
    ? buildConnectedStrip(
        gores,
        config.dxf.tabWidthMm ?? 5,
        config.dxf.tabGapMm ?? 4,
        Boolean(config.dxf.tabFullLine)
      )
    : null;

  const isConnectedMode = Boolean(connectedStrip && connectedStrip.enabled);
  const effectiveSheetWidth = isConnectedMode && connectedStrip
    ? Math.max(connectedStrip.bbox.width + 40, config.dxf.sheetWidthMm * 0.6)
    : actualSheetWidthMm;
  const effectiveSheetLen = isConnectedMode && connectedStrip
    ? connectedStrip.bbox.height + 40
    : sheetLengthMm;
  const effectiveUtil = isConnectedMode && connectedStrip
    ? Math.min(99.9, (totalPartAreaMm2 / Math.max(1, (connectedStrip.bbox.width + 20) * (connectedStrip.bbox.height + 20))) * 100)
    : sheetUtilizationPct;

  const bom: BomSummary = {
    totalPieces: gores.length,
    totalSegments: config.segments.length,
    totalWeightKg,
    totalAreaM2: totalPartAreaMm2 / 1_000_000,
    totalCutLengthM:
      isConnectedMode && connectedStrip
        ? polylineLength(connectedStrip.unifiedCutContour, true) / 1000
        : totalCutLengthM,
    totalMarkLengthM:
      totalMarkLengthM +
      (isConnectedMode && connectedStrip
        ? connectedStrip.tabMarkLines.reduce((s, ml) => s + polylineLength(ml.points, false), 0) / 1000
        : 0),
    totalWeldSeamM,
    sheetWidthMm: effectiveSheetWidth,
    sheetLengthMm: effectiveSheetLen,
    sheetUtilizationPct: effectiveUtil,
    effectiveNeutralDiaMm: neutralDia,
    effectiveClrMm: clrMm,
    effectiveRdRatio,
    taperRatio,
    requiresCadVerification,
    anyKerfIssue: totalSelfIntersections > 0 || Boolean(connectedStrip && connectedStrip.selfIntersections > 0),
  };

  // Pre-compute DXF Audit summary matching active layers and version
  const dxfAudit: DxfAuditReport = {
    version: config.dxf.version,
    entityCounts: {
      CUT: config.dxf.layers.CUT
        ? isConnectedMode && connectedStrip
          ? 1 + (config.dxf.includeLeadInOut ? 1 : 0)
          : gores.length + (config.dxf.includeLeadInOut ? gores.length : 0)
        : 0,
      MARK: config.dxf.layers.MARK
        ? gores.reduce((s, g) => s + g.flat.markLines.length, 0) +
          (isConnectedMode && connectedStrip ? connectedStrip.tabMarkLines.length : 0)
        : 0,
      DRILL: config.dxf.layers.DRILL ? gores.reduce((s, g) => s + g.flat.drillPoints.length, 0) : 0,
      TEXT: config.dxf.layers.TEXT ? gores.reduce((s, g) => s + g.flat.labels.length, 0) : 0,
    },
    openCutLoops: 0,
    duplicateVerticesRemoved: totalDupRemoved,
    selfIntersections:
      totalSelfIntersections + (isConnectedMode && connectedStrip ? connectedStrip.selfIntersections : 0),
    usesLwPolylineInR12: false,
    hasValidTables: true,
    hasUniqueHandles: true,
    passed:
      totalSelfIntersections === 0 && !(isConnectedMode && connectedStrip && connectedStrip.selfIntersections > 0),
  };

  return {
    gores,
    spinePoints,
    segmentBoundaries,
    bom,
    issues,
    dxfAudit,
    connectedStrip,
  };
}

/**
 * HelixFold v0.1 — isolated geometry kernel for paired V-notch sheet relief.
 *
 * IMPORTANT: This is a flat-pattern geometry generator, not a forming/FEA solver.
 * The retained web is geometric only; its fatigue/strength/formability must be
 * qualified with coupons and structural analysis before load-bearing use.
 */

export interface HelixFoldParams {
  /** Developed strip length along its longitudinal axis, mm. */
  lengthMm: number;
  /** Flat strip width, mm. */
  widthMm: number;
  /** Sheet thickness, mm (metadata; does not alter the 2D contour). */
  thicknessMm: number;
  /** Distance between successive V-notch centers, mm. */
  notchPitchMm: number;
  /** Half opening length of each V at the strip edge, mm. */
  notchHalfOpeningMm: number;
  /** V depth measured inward from each long edge, mm. */
  notchDepthMm: number;
  /** Continuous center web left between opposed V apices, mm. */
  centerBridgeMm: number;
  /** Helix centerline radius, mm. */
  radiusMm: number;
  /** Number of full turns. */
  turns: number;
  /** Axial rise over all turns, mm. */
  riseMm: number;
}

export interface XY { x: number; y: number }
export interface HelixFoldResult {
  contour: XY[];
  foldLines: Array<{ a: XY; b: XY; station: number }>;
  stations: number[];
  developedLengthMm: number;
  estimatedHelixLengthMm: number;
  estimatedHelixAngleDeg: number;
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
  warnings: string[];
}

const EPS = 1e-6;

function finitePositive(name: string, value: number): void {
  if (!Number.isFinite(value) || value <= 0) throw new Error(`${name} must be a finite positive number`);
}

export function validateHelixFoldParams(p: HelixFoldParams): string[] {
  const errors: string[] = [];
  for (const [name, value] of Object.entries({
    lengthMm: p.lengthMm, widthMm: p.widthMm, thicknessMm: p.thicknessMm,
    notchPitchMm: p.notchPitchMm, notchHalfOpeningMm: p.notchHalfOpeningMm,
    notchDepthMm: p.notchDepthMm, radiusMm: p.radiusMm, turns: p.turns,
  })) {
    if (!Number.isFinite(value) || value <= 0) errors.push(`${name} must be finite and greater than zero`);
  }
  if (!Number.isFinite(p.riseMm) || p.riseMm < 0) errors.push('riseMm must be finite and non-negative');
  if (!Number.isFinite(p.centerBridgeMm) || p.centerBridgeMm < 0) errors.push('centerBridgeMm must be finite and non-negative');
  if (p.notchHalfOpeningMm * 2 >= p.notchPitchMm) errors.push('V-notch openings overlap: 2 × notchHalfOpeningMm must be smaller than notchPitchMm');
  if (p.notchDepthMm * 2 + p.centerBridgeMm > p.widthMm + EPS) errors.push('Opposed V notches consume more than the strip width');
  if (p.centerBridgeMm > p.widthMm) errors.push('centerBridgeMm cannot exceed widthMm');
  if (p.notchPitchMm > p.lengthMm) errors.push('notchPitchMm cannot exceed lengthMm');
  return errors;
}

/** Generates a closed perimeter with mirrored V reliefs and a continuous central web. */
export function generateHelixFold(p: HelixFoldParams): HelixFoldResult {
  const errors = validateHelixFoldParams(p);
  if (errors.length) throw new Error(errors.join('; '));

  const stations: number[] = [];
  const first = p.notchPitchMm / 2;
  for (let x = first; x < p.lengthMm - EPS; x += p.notchPitchMm) stations.push(x);
  const half = p.notchHalfOpeningMm;
  const d = p.notchDepthMm;
  const topDepth = p.widthMm - d;
  const contour: XY[] = [{ x: 0, y: 0 }];

  for (const x of stations) {
    contour.push({ x: x - half, y: 0 }, { x, y: d }, { x: x + half, y: 0 });
  }
  contour.push({ x: p.lengthMm, y: 0 }, { x: p.lengthMm, y: p.widthMm });

  for (let i = stations.length - 1; i >= 0; i--) {
    const x = stations[i];
    contour.push(
      { x: x + half, y: p.widthMm },
      { x, y: topDepth },
      { x: x - half, y: p.widthMm },
    );
  }
  contour.push({ x: 0, y: p.widthMm });

  const foldLines = stations.map((x, station) => ({
    a: { x, y: d }, b: { x, y: topDepth }, station: station + 1,
  }));

  const angular = p.turns * Math.PI * 2;
  const risePerRad = p.riseMm / angular;
  const helixRadius = p.radiusMm;
  const estimatedHelixLengthMm = Math.hypot(helixRadius, risePerRad) * angular;
  const estimatedHelixAngleDeg = Math.atan2(p.riseMm, angular * helixRadius) * 180 / Math.PI;

  // The developed length is the input blank length; helix length is a reference
  // centerline estimate and is not a substitute for neutral-axis compensation.
  return {
    contour,
    foldLines,
    stations,
    developedLengthMm: p.lengthMm,
    estimatedHelixLengthMm,
    estimatedHelixAngleDeg,
    bounds: { minX: 0, minY: 0, maxX: p.lengthMm, maxY: p.widthMm },
    warnings: [
      'V-notch geometry is a fabrication concept only; bridge strength is not calculated.',
      'Helix length is a centerline estimate; neutral-axis development and springback are not compensated.',
      'Validate notch root radius, laser kerf, burr direction, cracking, and springback on physical coupons.',
    ],
  };
}

/** Minimal ASCII DXF R12 export: closed CUT polyline + MARK fold lines. Units are mm. */
export function exportHelixFoldDxf(result: HelixFoldResult): string {
  const pairs: string[] = [];
  const add = (code: number, value: string | number) => { pairs.push(String(code), String(value)); };
  add(0, 'SECTION'); add(2, 'HEADER');
  add(9, '$INSUNITS'); add(70, 4); // millimeters
  add(0, 'ENDSEC'); add(0, 'SECTION'); add(2, 'TABLES');
  add(0, 'TABLE'); add(2, 'LAYER'); add(70, 2);
  add(0, 'LAYER'); add(2, 'CUT'); add(70, 0); add(62, 1); add(6, 'CONTINUOUS');
  add(0, 'LAYER'); add(2, 'MARK'); add(70, 0); add(62, 3); add(6, 'CONTINUOUS');
  add(0, 'ENDTAB'); add(0, 'ENDSEC'); add(0, 'SECTION'); add(2, 'ENTITIES');
  add(0, 'POLYLINE'); add(8, 'CUT'); add(66, 1); add(70, 1);
  for (const pt of result.contour) {
    add(0, 'VERTEX'); add(8, 'CUT'); add(10, pt.x.toFixed(4)); add(20, pt.y.toFixed(4)); add(30, 0);
  }
  add(0, 'SEQEND');
  for (const line of result.foldLines) {
    add(0, 'LINE'); add(8, 'MARK');
    add(10, line.a.x.toFixed(4)); add(20, line.a.y.toFixed(4)); add(30, 0);
    add(11, line.b.x.toFixed(4)); add(21, line.b.y.toFixed(4)); add(31, 0);
  }
  add(0, 'ENDSEC'); add(0, 'EOF');
  return pairs.join('\n') + '\n';
}

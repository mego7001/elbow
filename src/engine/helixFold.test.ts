import { generateHelixFold, validateHelixFoldParams, exportHelixFoldDxf, type HelixFoldParams } from './helixFold';

const base: HelixFoldParams = {
  lengthMm: 600, widthMm: 80, thicknessMm: 2,
  notchPitchMm: 30, notchHalfOpeningMm: 8, notchDepthMm: 28,
  centerBridgeMm: 24, radiusMm: 180, turns: 1, riseMm: 400,
};

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

export function runHelixFoldTests(): { passed: number; names: string[] } {
  const names: string[] = [];
  const valid = validateHelixFoldParams(base);
  assert(valid.length === 0, 'baseline parameters should validate'); names.push('valid baseline');
  const result = generateHelixFold(base);
  assert(result.contour.length > 4, 'contour should contain relief vertices'); names.push('contour generation');
  assert(result.stations.length === 20, '600 mm / 30 mm pitch should create 20 centered stations'); names.push('station count');
  assert(result.foldLines.length === result.stations.length, 'one mark line per station'); names.push('fold-line count');
  assert(result.bounds.maxX === 600 && result.bounds.maxY === 80, 'blank bounds'); names.push('blank bounds');
  assert(result.estimatedHelixLengthMm > 0, 'helix length estimate'); names.push('helix length');
  const dxf = exportHelixFoldDxf(result);
  assert(dxf.includes('CUT') && dxf.includes('MARK') && dxf.endsWith('0\nEOF\n'), 'DXF layers and EOF'); names.push('DXF R12 structure');
  const invalid = validateHelixFoldParams({ ...base, notchDepthMm: 41, centerBridgeMm: 10 });
  assert(invalid.some((e) => e.includes('consume more than the strip width')), 'reject overlapping opposed reliefs'); names.push('bridge-width validation');
  const mismatch = validateHelixFoldParams({ ...base, centerBridgeMm: 20 });
  assert(mismatch.some((e) => e.includes('must equal widthMm minus twice notchDepthMm')), 'reject inconsistent bridge geometry'); names.push('bridge consistency');
  return { passed: names.length, names };
}

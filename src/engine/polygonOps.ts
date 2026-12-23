import type { Point2D } from '../types/duct';

const EPS = 1e-4;

export function dist2D(a: Point2D, b: Point2D): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/** Remove consecutive duplicate points (and wrap-around duplicate) within epsilon. */
export function deduplicateClosedLoop(points: Point2D[], epsilon = EPS): {
  points: Point2D[];
  removed: number;
} {
  if (points.length === 0) return { points: [], removed: 0 };
  const clean: Point2D[] = [points[0]];
  let removed = 0;

  for (let i = 1; i < points.length; i++) {
    const prev = clean[clean.length - 1];
    if (dist2D(prev, points[i]) > epsilon) {
      clean.push(points[i]);
    } else {
      removed++;
    }
  }

  while (clean.length > 1 && dist2D(clean[clean.length - 1], clean[0]) <= epsilon) {
    clean.pop();
    removed++;
  }

  return { points: clean, removed };
}

/** Signed shoelace area (>0 means counter-clockwise in standard XY coords). */
export function signedPolygonArea(points: Point2D[]): number {
  let sum = 0;
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const a = points[i];
    const b = points[(i + 1) % n];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum * 0.5;
}

export function ensureCCW(points: Point2D[]): Point2D[] {
  if (signedPolygonArea(points) < 0) {
    return [...points].reverse();
  }
  return points;
}

export function polylineLength(points: Point2D[], closed = false): number {
  if (points.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += dist2D(points[i - 1], points[i]);
  }
  if (closed && points.length > 2) {
    total += dist2D(points[points.length - 1], points[0]);
  }
  return total;
}

export function computeBBox(points: Point2D[]): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
} {
  if (points.length === 0) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: Math.max(0, maxX - minX),
    height: Math.max(0, maxY - minY),
  };
}

function orientation(a: Point2D, b: Point2D, c: Point2D): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function segmentsProperlyIntersect(a: Point2D, b: Point2D, c: Point2D, d: Point2D): boolean {
  // Fast bounding-box rejection
  if (
    Math.max(a.x, b.x) < Math.min(c.x, d.x) - EPS ||
    Math.max(c.x, d.x) < Math.min(a.x, b.x) - EPS ||
    Math.max(a.y, b.y) < Math.min(c.y, d.y) - EPS ||
    Math.max(c.y, d.y) < Math.min(a.y, b.y) - EPS
  ) {
    return false;
  }
  const o1 = orientation(a, b, c);
  const o2 = orientation(a, b, d);
  const o3 = orientation(c, d, a);
  const o4 = orientation(c, d, b);

  return (o1 * o2 < -1e-9) && (o3 * o4 < -1e-9);
}

/** Detect non-adjacent self-intersections inside a closed polygon. */
export function countSelfIntersections(loop: Point2D[]): number {
  const n = loop.length;
  if (n < 4) return 0;
  let count = 0;

  for (let i = 0; i < n; i++) {
    const a = loop[i];
    const b = loop[(i + 1) % n];
    for (let j = i + 2; j < n; j++) {
      // Skip adjacent closing pair (0 and n-1)
      if (i === 0 && j === n - 1) continue;
      const c = loop[j];
      const d = loop[(j + 1) % n];
      if (segmentsProperlyIntersect(a, b, c, d)) {
        count++;
        if (count > 20) return count; // Cap cost for heavily folded loops
      }
    }
  }
  return count;
}

/**
 * Outward miter-limited polygon offset solver for CCW closed loops.
 * - Uses outward right-hand normals of CCW edges.
 * - Clamps sharp convex corners with a clean bevel when miter ratio exceeds `miterLimit`.
 * - Runs self-intersection detection on the result to protect CypCut import integrity.
 */
export function offsetPolygonMiterLimited(
  rawLoop: Point2D[],
  offsetMm: number,
  miterLimit = 2.0,
): { points: Point2D[]; selfIntersections: number; removedDuplicates: number } {
  const dedup = deduplicateClosedLoop(rawLoop);
  const loop = ensureCCW(dedup.points);
  const n = loop.length;

  if (n < 3 || Math.abs(offsetMm) < 1e-6) {
    return { points: loop, selfIntersections: 0, removedDuplicates: dedup.removed };
  }

  // Compute unit outward normal per edge (for CCW edge dir (dx, dy), outward normal is (dy, -dx))
  const normals: Point2D[] = new Array(n);
  const dirs: Point2D[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const a = loop[i];
    const b = loop[(i + 1) % n];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    dirs[i] = { x: dx / len, y: dy / len };
    normals[i] = { x: dy / len, y: -dx / len };
  }

  const out: Point2D[] = [];
  const limit = Math.max(1.05, miterLimit);

  for (let i = 0; i < n; i++) {
    const prevIdx = (i - 1 + n) % n;
    const p = loop[i];
    const n1 = normals[prevIdx];
    const n2 = normals[i];
    const d1 = dirs[prevIdx];
    const d2 = dirs[i];

    // Cross product tells us if corner is convex (>0? for CCW, turning left gives d1 x d2 > 0 -> convex)
    const cross = d1.x * d2.y - d1.y * d2.x;
    const dot = Math.max(-1, Math.min(1, n1.x * n2.x + n1.y * n2.y));

    if (Math.abs(cross) < 1e-6 && dot > 0.99) {
      // Nearly collinear
      out.push({ x: p.x + n2.x * offsetMm, y: p.y + n2.y * offsetMm });
      continue;
    }

    // Bisector normal of the two offset lines
    const bx = n1.x + n2.x;
    const by = n1.y + n2.y;
    const bLen = Math.hypot(bx, by);

    if (bLen < 1e-5) {
      // 180-degree hair-pin: bevel with two points
      out.push({ x: p.x + n1.x * offsetMm, y: p.y + n1.y * offsetMm });
      out.push({ x: p.x + n2.x * offsetMm, y: p.y + n2.y * offsetMm });
      continue;
    }

    const ubx = bx / bLen;
    const uby = by / bLen;
    const cosHalf = ubx * n2.x + uby * n2.y;
    const miterFactor = Math.abs(cosHalf) > 1e-4 ? 1 / cosHalf : limit + 1;

    // On outer convex corners, clamp excessive spikes with a bevel pair
    if (offsetMm > 0 && cross > 0 && miterFactor > limit) {
      const p1 = { x: p.x + n1.x * offsetMm, y: p.y + n1.y * offsetMm };
      const p2 = { x: p.x + n2.x * offsetMm, y: p.y + n2.y * offsetMm };
      const bevelFactor = limit * offsetMm;
      const dx1 = d1.x * Math.min(bevelFactor * 0.25, Math.abs(offsetMm));
      const dy1 = d1.y * Math.min(bevelFactor * 0.25, Math.abs(offsetMm));
      const dx2 = d2.x * Math.min(bevelFactor * 0.25, Math.abs(offsetMm));
      const dy2 = d2.y * Math.min(bevelFactor * 0.25, Math.abs(offsetMm));
      out.push({ x: p1.x + dx1, y: p1.y + dy1 });
      out.push({ x: p2.x - dx2, y: p2.y - dy2 });
    } else if (miterFactor > limit * 1.35) {
      // Concave or extreme corner: clamp safely along bisector
      const clamped = offsetMm * limit;
      out.push({ x: p.x + ubx * clamped, y: p.y + uby * clamped });
    } else {
      const dist = offsetMm * miterFactor;
      out.push({ x: p.x + ubx * dist, y: p.y + uby * dist });
    }
  }

  const cleaned = deduplicateClosedLoop(out);
  const selfIntersections = countSelfIntersections(cleaned.points);

  return {
    points: cleaned.points,
    selfIntersections,
    removedDuplicates: dedup.removed + cleaned.removed,
  };
}

/**
 * Generates an optional external lead-in / lead-out path approaching the start vertex
 * of a closed CCW contour from the outside.
 */
export function generateLeadInOut(
  contour: Point2D[],
  lengthMm: number,
  angleDeg: number,
): Point2D[] {
  if (contour.length < 3 || lengthMm <= 0.1) return [];
  const p0 = contour[0];
  const p1 = contour[1];
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const len = Math.hypot(dx, dy) || 1;
  // Tangent along edge 0 and outward normal (CCW)
  const tx = dx / len;
  const ty = dy / len;
  const nx = ty;
  const ny = -tx;

  const rad = (Math.max(10, Math.min(90, angleDeg)) * Math.PI) / 180;
  const dirX = nx * Math.sin(rad) - tx * Math.cos(rad);
  const dirY = ny * Math.sin(rad) - ty * Math.cos(rad);
  const entry: Point2D = {
    x: p0.x + dirX * lengthMm,
    y: p0.y + dirY * lengthMm,
  };
  return [entry, { x: p0.x, y: p0.y }];
}

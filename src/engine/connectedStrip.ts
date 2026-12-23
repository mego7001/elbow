import type { ConnectedStripResult, GoreMarkLine, GoreResult, Point2D } from '../types/duct';
import { computeBBox, countSelfIntersections, deduplicateClosedLoop, ensureCCW } from './polygonOps';

interface SplitPiece {
  /** Bottom crossing at x = xL */
  bl: Point2D;
  /** Bottom crossing at x = xR */
  br: Point2D;
  /** Top crossing at x = xR */
  tr: Point2D;
  /** Top crossing at x = xL */
  tl: Point2D;
  /** CCW vertices along bottom edge from bl to br (strictly inside [xL, xR]) */
  bottomMid: Point2D[];
  /** CCW vertices along top edge from tr to tl (strictly inside [xL, xR]) */
  topMid: Point2D[];
  /** CCW vertices on right side (from br around right flank to tr) */
  rightChain: Point2D[];
  /** CCW vertices on left side (from tl around left flank to bl) */
  leftChain: Point2D[];
}

/** Find all Y intersections of vertical line x = targetX with edges of a closed CCW loop. */
function findVerticalCrossings(loop: Point2D[], targetX: number): Array<{
  edgeIdx: number;
  t: number;
  y: number;
  p: Point2D;
}> {
  const n = loop.length;
  const hits: Array<{ edgeIdx: number; t: number; y: number; p: Point2D }> = [];

  for (let i = 0; i < n; i++) {
    const a = loop[i];
    const b = loop[(i + 1) % n];
    const minX = Math.min(a.x, b.x);
    const maxX = Math.max(a.x, b.x);
    if (targetX < minX - 1e-6 || targetX > maxX + 1e-6) continue;
    const dx = b.x - a.x;
    if (Math.abs(dx) < 1e-9) continue;
    const t = (targetX - a.x) / dx;
    if (t >= -1e-6 && t <= 1 + 1e-6) {
      const tc = Math.max(0, Math.min(1, t));
      const y = a.y + (b.y - a.y) * tc;
      // Avoid duplicate hits at exact vertices
      if (!hits.some((h) => Math.abs(h.y - y) < 1e-3 && Math.abs(h.edgeIdx - i) <= 1)) {
        hits.push({ edgeIdx: i, t: tc, y, p: { x: targetX, y } });
      }
    }
  }
  hits.sort((a, b) => a.y - b.y);
  return hits;
}

/** Split a closed CCW contour cleanly into left/right/bottom-mid/top-mid chains around [xL, xR]. */
function splitContourAtBridge(loopRaw: Point2D[], xL: number, xR: number): SplitPiece | null {
  const loop = ensureCCW(deduplicateClosedLoop(loopRaw).points);
  const n = loop.length;
  if (n < 3) return null;

  const hitsL = findVerticalCrossings(loop, xL);
  const hitsR = findVerticalCrossings(loop, xR);
  if (hitsL.length < 2 || hitsR.length < 2) return null;

  const bL = hitsL[0];
  const tL = hitsL[hitsL.length - 1];
  const bR = hitsR[0];
  const tR = hitsR[hitsR.length - 1];

  // Helper: collect vertices walking CCW strictly between two edge cuts (exclusive of cut points)
  const walkCCW = (
    start: { edgeIdx: number; t: number },
    end: { edgeIdx: number; t: number },
  ): Point2D[] => {
    const out: Point2D[] = [];
    if (start.edgeIdx === end.edgeIdx && end.t >= start.t) {
      return out;
    }
    let idx = (start.edgeIdx + 1) % n;
    let safety = 0;
    while (idx !== (end.edgeIdx + 1) % n && safety < n + 2) {
      out.push(loop[idx]);
      idx = (idx + 1) % n;
      safety++;
    }
    return out;
  };

  return {
    bl: bL.p,
    br: bR.p,
    tr: tR.p,
    tl: tL.p,
    bottomMid: walkCCW(bL, bR),
    rightChain: walkCCW(bR, tR),
    topMid: walkCCW(tR, tL),
    leftChain: walkCCW(tL, bL),
  };
}

/**
 * Split a closed CCW contour cleanly at its exact leftmost and rightmost extents
 * so adjacent pieces can fuse across their FULL WIDTH (full-line seam), safely
 * handling vertical left/right edges (such as rectangular ducts and straight spools).
 */
function splitContourFullWidth(loopRaw: Point2D[]): SplitPiece | null {
  const loop = ensureCCW(deduplicateClosedLoop(loopRaw).points);
  const n = loop.length;
  if (n < 3) return null;

  let minX = Infinity;
  let maxX = -Infinity;
  for (const p of loop) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
  }

  const tol = Math.max(0.05, (maxX - minX) * 1e-4);
  const leftIdxs: number[] = [];
  const rightIdxs: number[] = [];
  for (let i = 0; i < n; i++) {
    if (Math.abs(loop[i].x - minX) <= tol) leftIdxs.push(i);
    if (Math.abs(loop[i].x - maxX) <= tol) rightIdxs.push(i);
  }
  if (leftIdxs.length === 0 || rightIdxs.length === 0) return null;

  const pickMinY = (idxs: number[]) => idxs.reduce((best, i) => (loop[i].y < loop[best].y ? i : best), idxs[0]);
  const pickMaxY = (idxs: number[]) => idxs.reduce((best, i) => (loop[i].y > loop[best].y ? i : best), idxs[0]);

  const blIdx = pickMinY(leftIdxs);
  const tlIdx = pickMaxY(leftIdxs);
  const brIdx = pickMinY(rightIdxs);
  const trIdx = pickMaxY(rightIdxs);

  const walkExclusive = (startIdx: number, endIdx: number): Point2D[] => {
    const out: Point2D[] = [];
    if (startIdx === endIdx) return out;
    let idx = (startIdx + 1) % n;
    let safety = 0;
    while (idx !== endIdx && safety < n + 2) {
      out.push(loop[idx]);
      idx = (idx + 1) % n;
      safety++;
    }
    return out;
  };

  return {
    bl: loop[blIdx],
    br: loop[brIdx],
    tr: loop[trIdx],
    tl: loop[tlIdx],
    bottomMid: walkExclusive(blIdx, brIdx),
    rightChain: walkExclusive(brIdx, trIdx),
    topMid: walkExclusive(trIdx, tlIdx),
    leftChain: walkExclusive(tlIdx, blIdx),
  };
}

/**
 * Builds a single-piece connected blank fusing every gore & straight spool
 * sequentially along a centered vertical spine using either exact `tabWidthMm`
 * bridges or a full-width seam (`tabFullLine = true`) across `tabGapMm`.
 *
 * Guarantees ONE single closed CCW contour on layer CUT with zero crossings,
 * plus dashed MARK score lines across every joint so the operator can handle,
 * bend, or roll as one piece.
 */
export function buildConnectedStrip(
  gores: GoreResult[],
  tabWidthMm: number,
  tabGapMm: number,
  tabFullLine = false,
): ConnectedStripResult | null {
  if (gores.length === 0) return null;

  const safeGap = Math.max(0, Math.min(80, tabGapMm));
  const minPieceWidth = Math.min(...gores.map((g) => g.flat.bbox.width));
  const useFullLine = Boolean(tabFullLine || tabWidthMm >= minPieceWidth * 0.96);
  const safeTabW = useFullLine
    ? minPieceWidth
    : Math.max(0.5, Math.min(minPieceWidth * 0.95, tabWidthMm));

  // Place every piece centered horizontally on centerX, stacked bottom → top
  const maxW = Math.max(...gores.map((g) => g.flat.bbox.width));
  const centerX = maxW * 0.5;
  const xL = centerX - safeTabW * 0.5;
  const xR = centerX + safeTabW * 0.5;

  const pieceOffsets: Record<string, Point2D> = {};
  const placedSplits: SplitPiece[] = [];
  const tabMarkLines: GoreMarkLine[] = [];

  let cursorY = 0;

  for (let i = 0; i < gores.length; i++) {
    const g = gores[i];
    const b = g.flat.bbox;
    const ox = centerX - (b.minX + b.width * 0.5);
    const oy = cursorY - b.minY;
    pieceOffsets[g.uid] = { x: ox, y: oy };

    const shiftedLoop = g.flat.cutContour.map((p) => ({ x: p.x + ox, y: p.y + oy }));
    const split = useFullLine
      ? splitContourFullWidth(shiftedLoop)
      : splitContourAtBridge(shiftedLoop, xL, xR);
    if (!split) {
      return null;
    }
    placedSplits.push(split);

    // Record MARK break/fold score line across the bridge connecting piece[i-1] to piece[i]
    if (i > 0) {
      const prev = placedSplits[i - 1];
      const gapMidY = (Math.max(prev.tl.y, prev.tr.y) + Math.min(split.bl.y, split.br.y)) * 0.5;
      const markL = useFullLine ? Math.max(prev.tl.x, split.bl.x) : xL;
      const markR = useFullLine ? Math.min(prev.tr.x, split.br.x) : xR;
      tabMarkLines.push({
        points: [
          { x: markL, y: gapMidY },
          { x: markR, y: gapMidY },
        ],
        kind: 'tick',
        label: useFullLine ? 'FULL-LINE' : `TAB-${safeTabW.toFixed(1)}MM`,
      });
    }

    cursorY += b.height + safeGap;
  }

  // Handle single-piece edge case
  if (gores.length === 1) {
    const only = gores[0];
    const off = pieceOffsets[only.uid];
    const contour = ensureCCW(only.flat.cutContour.map((p) => ({ x: p.x + off.x, y: p.y + off.y })));
    return {
      enabled: true,
      tabWidthMm: safeTabW,
      tabGapMm: safeGap,
      tabFullLine: useFullLine,
      unifiedCutContour: contour,
      pieceOffsets,
      tabMarkLines: [],
      bbox: computeBBox(contour),
      selfIntersections: countSelfIntersections(contour),
    };
  }

  // Stitch ALL pieces into ONE single closed CCW perimeter
  const unified: Point2D[] = [];

  // 1. Bottom solid edge of piece 0 (left → right)
  const p0 = placedSplits[0];
  unified.push(p0.bl, ...p0.bottomMid, p0.br);

  // 2. Walk UP the right flank of every piece, jumping straight up across each tab right edge
  for (let i = 0; i < placedSplits.length; i++) {
    const sp = placedSplits[i];
    if (i > 0) {
      unified.push(sp.br);
    }
    unified.push(...sp.rightChain, sp.tr);
  }

  // 3. Top solid edge of last piece (right → left)
  const pLast = placedSplits[placedSplits.length - 1];
  unified.push(...pLast.topMid, pLast.tl);

  // 4. Walk DOWN the left flank of every piece, jumping straight down across each tab left edge
  for (let i = placedSplits.length - 1; i >= 0; i--) {
    const sp = placedSplits[i];
    if (i < placedSplits.length - 1) {
      unified.push(sp.tl);
    }
    unified.push(...sp.leftChain);
    if (i > 0) {
      unified.push(sp.bl);
    }
  }

  const deduped = deduplicateClosedLoop(unified);
  const finalLoop = ensureCCW(deduped.points);
  const bbox = computeBBox(finalLoop);
  const selfIntersections = countSelfIntersections(finalLoop);

  return {
    enabled: true,
    tabWidthMm: safeTabW,
    tabGapMm: safeGap,
    tabFullLine: useFullLine,
    unifiedCutContour: finalLoop,
    pieceOffsets,
    tabMarkLines,
    bbox,
    selfIntersections,
  };
}

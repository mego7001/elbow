import type {
  ComputedElbowResult,
  DxfAuditReport,
  DxfVersion,
  GoreResult,
  JobConfig,
  Point2D,
} from '../types/duct';
import { generateLeadInOut } from './polygonOps';

const LAYERS = [
  { name: 'CUT', aciColor: 30, lineType: 'CONTINUOUS' },   // Amber/Orange for CypCut primary cut
  { name: 'MARK', aciColor: 4, lineType: 'CONTINUOUS' },   // Cyan/Sky for scribe/bend lines
  { name: 'DRILL', aciColor: 3, lineType: 'CONTINUOUS' },  // Green for center-punch/match marks
  { name: 'TEXT', aciColor: 7, lineType: 'CONTINUOUS' },   // White/Light Steel for traceable IDs
] as const;

function fmt(n: number): string {
  // Clean 4-decimal millimeter output with no negative zero
  const v = Math.abs(n) < 1e-6 ? 0 : n;
  return v.toFixed(4);
}

class HandleGen {
  private current = 0x10;
  next(): string {
    const h = this.current.toString(16).toUpperCase();
    this.current += 1;
    return h;
  }
  peekSeed(): string {
    return (this.current + 0x20).toString(16).toUpperCase();
  }
}

/**
 * Generates a strict, CypCut/HyperNest/AutoCAD-compatible ASCII DXF string.
 * - R12 (AC1009): Uses HEADER + TABLES (LTYPE, LAYER, STYLE) + BLOCKS + ENTITIES
 *   with POLYLINE + VERTEX + SEQEND ONLY (zero LWPOLYLINE / SPLINE).
 * - R2000 (AC1015): Uses full HEADER ($INSUNITS=4 mm, $HANDSEED) + CLASSES + TABLES
 *   (with unique handles & AcDbLayerTableRecord) + BLOCKS + ENTITIES (LWPOLYLINE) + OBJECTS.
 */
export function buildDxfString(
  config: JobConfig,
  result: ComputedElbowResult,
  targetGores?: GoreResult[],
  overrideVersion?: DxfVersion,
): { content: string; audit: DxfAuditReport } {
  const version: DxfVersion = overrideVersion ?? config.dxf.version;
  const gores = targetGores ?? result.gores;
  const includeLayers = config.dxf.layers;
  const useConnected =
    !targetGores &&
    Boolean(config.dxf.connectWithTabs && result.connectedStrip && result.connectedStrip.enabled);
  const strip = useConnected ? result.connectedStrip! : null;

  const lines: string[] = [];
  const push = (code: number, value: string | number) => {
    lines.push(String(code), String(value));
  };

  // Global bounding box extents
  let extMinX = 0;
  let extMinY = 0;
  let extMaxX = 100;
  let extMaxY = 100;
  if (strip) {
    extMinX = strip.bbox.minX;
    extMinY = strip.bbox.minY;
    extMaxX = strip.bbox.maxX;
    extMaxY = strip.bbox.maxY;
  } else if (gores.length > 0) {
    extMinX = Infinity;
    extMinY = Infinity;
    extMaxX = -Infinity;
    extMaxY = -Infinity;
    for (const g of gores) {
      const ox = targetGores && targetGores.length === 1 ? 0 : g.sheetOffset.x;
      const oy = targetGores && targetGores.length === 1 ? 0 : g.sheetOffset.y;
      extMinX = Math.min(extMinX, ox);
      extMinY = Math.min(extMinY, oy);
      extMaxX = Math.max(extMaxX, ox + g.flat.bbox.width);
      extMaxY = Math.max(extMaxY, oy + g.flat.bbox.height);
    }
  }

  let entityCounts = { CUT: 0, MARK: 0, DRILL: 0, TEXT: 0 };
  let openCutLoops = 0;

  if (version === 'R12') {
    // ─── DXF R12 (AC1009) ───────────────────────────────────────────
    push(0, 'SECTION');
    push(2, 'HEADER');
    push(9, '$ACADVER');
    push(1, 'AC1009');
    push(9, '$EXTMIN');
    push(10, fmt(extMinX));
    push(20, fmt(extMinY));
    push(30, '0.0');
    push(9, '$EXTMAX');
    push(10, fmt(extMaxX));
    push(20, fmt(extMaxY));
    push(30, '0.0');
    push(9, '$LIMMIN');
    push(10, fmt(extMinX));
    push(20, fmt(extMinY));
    push(9, '$LIMMAX');
    push(10, fmt(extMaxX));
    push(20, fmt(extMaxY));
    push(9, '$MEASUREMENT');
    push(70, 1); // Metric
    push(0, 'ENDSEC');

    // TABLES section (required by CypCut & AutoCAD R12)
    push(0, 'SECTION');
    push(2, 'TABLES');

    // LTYPE table
    push(0, 'TABLE');
    push(2, 'LTYPE');
    push(70, 1);
    push(0, 'LTYPE');
    push(2, 'CONTINUOUS');
    push(70, 0);
    push(3, 'Solid line');
    push(72, 65);
    push(73, 0);
    push(40, '0.0');
    push(0, 'ENDTAB');

    // LAYER table
    push(0, 'TABLE');
    push(2, 'LAYER');
    push(70, LAYERS.length + 1);
    push(0, 'LAYER');
    push(2, '0');
    push(70, 0);
    push(62, 7);
    push(6, 'CONTINUOUS');
    for (const l of LAYERS) {
      push(0, 'LAYER');
      push(2, l.name);
      push(70, 0);
      push(62, l.aciColor);
      push(6, l.lineType);
    }
    push(0, 'ENDTAB');

    // STYLE table
    push(0, 'TABLE');
    push(2, 'STYLE');
    push(70, 1);
    push(0, 'STYLE');
    push(2, 'STANDARD');
    push(70, 0);
    push(40, '0.0');
    push(41, '1.0');
    push(50, '0.0');
    push(71, 0);
    push(42, '2.5');
    push(3, 'txt');
    push(4, '');
    push(0, 'ENDTAB');

    push(0, 'ENDSEC');

    // Empty BLOCKS section (expected by many CAD importers)
    push(0, 'SECTION');
    push(2, 'BLOCKS');
    push(0, 'ENDSEC');

    // ENTITIES section (strictly POLYLINE + VERTEX + SEQEND, CIRCLE, TEXT)
    push(0, 'SECTION');
    push(2, 'ENTITIES');

    const emitR12Polyline = (layer: string, pts: Point2D[], closed: boolean) => {
      if (pts.length < 2) return;
      push(0, 'POLYLINE');
      push(8, layer);
      push(66, 1); // Vertices follow flag
      push(10, '0.0');
      push(20, '0.0');
      push(30, '0.0');
      push(70, closed ? 1 : 0);
      for (const p of pts) {
        push(0, 'VERTEX');
        push(8, layer);
        push(10, fmt(p.x));
        push(20, fmt(p.y));
        push(30, '0.0');
      }
      push(0, 'SEQEND');
      push(8, layer);
    };

    // If connected single-piece mode is active, emit ONE closed CUT loop bridging all pieces via tabs
    if (strip && includeLayers.CUT) {
      emitR12Polyline('CUT', strip.unifiedCutContour, true);
      entityCounts.CUT++;
      if (strip.unifiedCutContour.length < 3) openCutLoops++;

      if (config.dxf.includeLeadInOut) {
        const lead = generateLeadInOut(strip.unifiedCutContour, config.dxf.leadInLengthMm, config.dxf.leadInAngleDeg);
        if (lead.length >= 2) {
          emitR12Polyline('CUT', lead, false);
          entityCounts.CUT++;
        }
      }
    }

    if (strip && includeLayers.MARK) {
      for (const tm of strip.tabMarkLines) {
        emitR12Polyline('MARK', tm.points, false);
        entityCounts.MARK++;
      }
    }

    for (const g of gores) {
      const ox = strip ? (strip.pieceOffsets[g.uid]?.x ?? 0) : targetGores && targetGores.length === 1 ? 0 : g.sheetOffset.x;
      const oy = strip ? (strip.pieceOffsets[g.uid]?.y ?? 0) : targetGores && targetGores.length === 1 ? 0 : g.sheetOffset.y;
      const tr = (p: Point2D): Point2D => ({ x: p.x + ox, y: p.y + oy });

      if (!strip && includeLayers.CUT) {
        const cutPts = g.flat.cutContour.map(tr);
        emitR12Polyline('CUT', cutPts, true);
        entityCounts.CUT++;
        if (cutPts.length < 3) openCutLoops++;

        if (config.dxf.includeLeadInOut && g.flat.leadInPath.length >= 2) {
          emitR12Polyline('CUT', g.flat.leadInPath.map(tr), false);
          entityCounts.CUT++;
        }
      }

      if (includeLayers.MARK) {
        for (const ml of g.flat.markLines) {
          emitR12Polyline('MARK', ml.points.map(tr), false);
          entityCounts.MARK++;
        }
      }

      if (includeLayers.DRILL) {
        for (const dp of g.flat.drillPoints) {
          push(0, 'CIRCLE');
          push(8, 'DRILL');
          push(10, fmt(dp.x + ox));
          push(20, fmt(dp.y + oy));
          push(30, '0.0');
          push(40, fmt(dp.radius));
          entityCounts.DRILL++;
        }
      }

      if (includeLayers.TEXT) {
        for (const lbl of g.flat.labels) {
          push(0, 'TEXT');
          push(8, 'TEXT');
          push(10, fmt(lbl.x + ox));
          push(20, fmt(lbl.y + oy));
          push(30, '0.0');
          push(40, fmt(lbl.height));
          push(1, sanitizeDxfText(lbl.text));
          if (lbl.rotationDeg) {
            push(50, fmt(lbl.rotationDeg));
          }
          entityCounts.TEXT++;
        }
      }
    }

    push(0, 'ENDSEC');
    push(0, 'EOF');
  } else {
    // ─── DXF R2000 (AC1015) ─────────────────────────────────────────
    const hg = new HandleGen();
    const hVportTbl = hg.next();
    const hLtypeTbl = hg.next();
    const hLayerTbl = hg.next();
    const hStyleTbl = hg.next();
    const hAppIdTbl = hg.next();
    const hDimStyleTbl = hg.next();
    const hBlockRecTbl = hg.next();
    const hUcsTbl = hg.next();
    const hViewTbl = hg.next();
    const hModelBlkRec = hg.next();
    const hPaperBlkRec = hg.next();
    const hModelBlk = hg.next();
    const hModelEndBlk = hg.next();
    const hPaperBlk = hg.next();
    const hPaperEndBlk = hg.next();
    const hRootDict = hg.next();
    const hGroupDict = hg.next();

    // Reserve entity handles so we can emit a valid $HANDSEED in HEADER
    const entityBlock: string[] = [];
    const ePush = (code: number, value: string | number) => {
      entityBlock.push(String(code), String(value));
    };

    const emitR2000LwPolyline = (layer: string, pts: Point2D[], closed: boolean) => {
      if (pts.length < 2) return;
      ePush(0, 'LWPOLYLINE');
      ePush(5, hg.next());
      ePush(330, hModelBlkRec);
      ePush(100, 'AcDbEntity');
      ePush(8, layer);
      ePush(100, 'AcDbPolyline');
      ePush(90, pts.length);
      ePush(70, closed ? 1 : 0);
      ePush(43, '0.0');
      for (const p of pts) {
        ePush(10, fmt(p.x));
        ePush(20, fmt(p.y));
      }
    };

    // If connected single-piece mode is active, emit ONE closed LWPOLYLINE on CUT
    if (strip && includeLayers.CUT) {
      emitR2000LwPolyline('CUT', strip.unifiedCutContour, true);
      entityCounts.CUT++;
      if (strip.unifiedCutContour.length < 3) openCutLoops++;

      if (config.dxf.includeLeadInOut) {
        const lead = generateLeadInOut(strip.unifiedCutContour, config.dxf.leadInLengthMm, config.dxf.leadInAngleDeg);
        if (lead.length >= 2) {
          emitR2000LwPolyline('CUT', lead, false);
          entityCounts.CUT++;
        }
      }
    }

    if (strip && includeLayers.MARK) {
      for (const tm of strip.tabMarkLines) {
        emitR2000LwPolyline('MARK', tm.points, false);
        entityCounts.MARK++;
      }
    }

    for (const g of gores) {
      const ox = strip ? (strip.pieceOffsets[g.uid]?.x ?? 0) : targetGores && targetGores.length === 1 ? 0 : g.sheetOffset.x;
      const oy = strip ? (strip.pieceOffsets[g.uid]?.y ?? 0) : targetGores && targetGores.length === 1 ? 0 : g.sheetOffset.y;
      const tr = (p: Point2D): Point2D => ({ x: p.x + ox, y: p.y + oy });

      if (!strip && includeLayers.CUT) {
        const cutPts = g.flat.cutContour.map(tr);
        emitR2000LwPolyline('CUT', cutPts, true);
        entityCounts.CUT++;
        if (cutPts.length < 3) openCutLoops++;

        if (config.dxf.includeLeadInOut && g.flat.leadInPath.length >= 2) {
          emitR2000LwPolyline('CUT', g.flat.leadInPath.map(tr), false);
          entityCounts.CUT++;
        }
      }

      if (includeLayers.MARK) {
        for (const ml of g.flat.markLines) {
          emitR2000LwPolyline('MARK', ml.points.map(tr), false);
          entityCounts.MARK++;
        }
      }

      if (includeLayers.DRILL) {
        for (const dp of g.flat.drillPoints) {
          ePush(0, 'CIRCLE');
          ePush(5, hg.next());
          ePush(330, hModelBlkRec);
          ePush(100, 'AcDbEntity');
          ePush(8, 'DRILL');
          ePush(100, 'AcDbCircle');
          ePush(10, fmt(dp.x + ox));
          ePush(20, fmt(dp.y + oy));
          ePush(30, '0.0');
          ePush(40, fmt(dp.radius));
          entityCounts.DRILL++;
        }
      }

      if (includeLayers.TEXT) {
        for (const lbl of g.flat.labels) {
          ePush(0, 'TEXT');
          ePush(5, hg.next());
          ePush(330, hModelBlkRec);
          ePush(100, 'AcDbEntity');
          ePush(8, 'TEXT');
          ePush(100, 'AcDbText');
          ePush(10, fmt(lbl.x + ox));
          ePush(20, fmt(lbl.y + oy));
          ePush(30, '0.0');
          ePush(40, fmt(lbl.height));
          ePush(1, sanitizeDxfText(lbl.text));
          if (lbl.rotationDeg) {
            ePush(50, fmt(lbl.rotationDeg));
          }
          ePush(7, 'STANDARD');
          ePush(100, 'AcDbText');
          entityCounts.TEXT++;
        }
      }
    }

    // Reserve table record handles
    const hLtypeByBlock = hg.next();
    const hLtypeByLayer = hg.next();
    const hLtypeCont = hg.next();
    const hLayer0 = hg.next();
    const layerHandles = LAYERS.map(() => hg.next());
    const hStyleStd = hg.next();
    const hAppIdAcad = hg.next();
    const hVportActive = hg.next();
    const handSeed = hg.peekSeed();

    // HEADER section
    push(0, 'SECTION');
    push(2, 'HEADER');
    push(9, '$ACADVER');
    push(1, 'AC1015');
    push(9, '$HANDSEED');
    push(5, handSeed);
    push(9, '$INSUNITS');
    push(70, 4); // Millimeters
    push(9, '$MEASUREMENT');
    push(70, 1); // Metric
    push(9, '$EXTMIN');
    push(10, fmt(extMinX));
    push(20, fmt(extMinY));
    push(30, '0.0');
    push(9, '$EXTMAX');
    push(10, fmt(extMaxX));
    push(20, fmt(extMaxY));
    push(30, '0.0');
    push(0, 'ENDSEC');

    // CLASSES section
    push(0, 'SECTION');
    push(2, 'CLASSES');
    push(0, 'ENDSEC');

    // TABLES section
    push(0, 'SECTION');
    push(2, 'TABLES');

    // VPORT table
    push(0, 'TABLE');
    push(2, 'VPORT');
    push(5, hVportTbl);
    push(330, 0);
    push(100, 'AcDbSymbolTable');
    push(70, 1);
    push(0, 'VPORT');
    push(5, hVportActive);
    push(330, hVportTbl);
    push(100, 'AcDbSymbolTableRecord');
    push(100, 'AcDbViewportTableRecord');
    push(2, '*Active');
    push(70, 0);
    push(10, '0.0');
    push(20, '0.0');
    push(11, '1.0');
    push(21, '1.0');
    push(12, fmt((extMinX + extMaxX) * 0.5));
    push(22, fmt((extMinY + extMaxY) * 0.5));
    push(40, fmt(Math.max(200, extMaxY - extMinY) * 1.2));
    push(0, 'ENDTAB');

    // LTYPE table
    push(0, 'TABLE');
    push(2, 'LTYPE');
    push(5, hLtypeTbl);
    push(330, 0);
    push(100, 'AcDbSymbolTable');
    push(70, 3);
    for (const [h, name, desc] of [
      [hLtypeByBlock, 'ByBlock', ''],
      [hLtypeByLayer, 'ByLayer', ''],
      [hLtypeCont, 'Continuous', 'Solid line'],
    ] as const) {
      push(0, 'LTYPE');
      push(5, h);
      push(330, hLtypeTbl);
      push(100, 'AcDbSymbolTableRecord');
      push(100, 'AcDbLinetypeTableRecord');
      push(2, name);
      push(70, 0);
      push(3, desc);
      push(72, 65);
      push(73, 0);
      push(40, '0.0');
    }
    push(0, 'ENDTAB');

    // LAYER table
    push(0, 'TABLE');
    push(2, 'LAYER');
    push(5, hLayerTbl);
    push(330, 0);
    push(100, 'AcDbSymbolTable');
    push(70, LAYERS.length + 1);

    push(0, 'LAYER');
    push(5, hLayer0);
    push(330, hLayerTbl);
    push(100, 'AcDbSymbolTableRecord');
    push(100, 'AcDbLayerTableRecord');
    push(2, '0');
    push(70, 0);
    push(62, 7);
    push(6, 'Continuous');
    push(390, 0);

    LAYERS.forEach((l, idx) => {
      push(0, 'LAYER');
      push(5, layerHandles[idx]);
      push(330, hLayerTbl);
      push(100, 'AcDbSymbolTableRecord');
      push(100, 'AcDbLayerTableRecord');
      push(2, l.name);
      push(70, 0);
      push(62, l.aciColor);
      push(6, 'Continuous');
      push(390, 0);
    });
    push(0, 'ENDTAB');

    // STYLE table
    push(0, 'TABLE');
    push(2, 'STYLE');
    push(5, hStyleTbl);
    push(330, 0);
    push(100, 'AcDbSymbolTable');
    push(70, 1);
    push(0, 'STYLE');
    push(5, hStyleStd);
    push(330, hStyleTbl);
    push(100, 'AcDbSymbolTableRecord');
    push(100, 'AcDbTextStyleTableRecord');
    push(2, 'STANDARD');
    push(70, 0);
    push(40, '0.0');
    push(41, '1.0');
    push(50, '0.0');
    push(71, 0);
    push(42, '2.5');
    push(3, 'txt');
    push(4, '');
    push(0, 'ENDTAB');

    // VIEW & UCS & APPID & DIMSTYLE minimal valid tables
    push(0, 'TABLE');
    push(2, 'VIEW');
    push(5, hViewTbl);
    push(330, 0);
    push(100, 'AcDbSymbolTable');
    push(70, 0);
    push(0, 'ENDTAB');

    push(0, 'TABLE');
    push(2, 'UCS');
    push(5, hUcsTbl);
    push(330, 0);
    push(100, 'AcDbSymbolTable');
    push(70, 0);
    push(0, 'ENDTAB');

    push(0, 'TABLE');
    push(2, 'APPID');
    push(5, hAppIdTbl);
    push(330, 0);
    push(100, 'AcDbSymbolTable');
    push(70, 1);
    push(0, 'APPID');
    push(5, hAppIdAcad);
    push(330, hAppIdTbl);
    push(100, 'AcDbSymbolTableRecord');
    push(100, 'AcDbRegAppTableRecord');
    push(2, 'ACAD');
    push(70, 0);
    push(0, 'ENDTAB');

    push(0, 'TABLE');
    push(2, 'DIMSTYLE');
    push(5, hDimStyleTbl);
    push(330, 0);
    push(100, 'AcDbSymbolTable');
    push(70, 0);
    push(100, 'AcDbDimStyleTable');
    push(0, 'ENDTAB');

    // BLOCK_RECORD table
    push(0, 'TABLE');
    push(2, 'BLOCK_RECORD');
    push(5, hBlockRecTbl);
    push(330, 0);
    push(100, 'AcDbSymbolTable');
    push(70, 2);
    for (const [h, name] of [
      [hModelBlkRec, '*Model_Space'],
      [hPaperBlkRec, '*Paper_Space'],
    ] as const) {
      push(0, 'BLOCK_RECORD');
      push(5, h);
      push(330, hBlockRecTbl);
      push(100, 'AcDbSymbolTableRecord');
      push(100, 'AcDbBlockTableRecord');
      push(2, name);
    }
    push(0, 'ENDTAB');
    push(0, 'ENDSEC');

    // BLOCKS section
    push(0, 'SECTION');
    push(2, 'BLOCKS');
    for (const [hB, hE, hOwner, name] of [
      [hModelBlk, hModelEndBlk, hModelBlkRec, '*Model_Space'],
      [hPaperBlk, hPaperEndBlk, hPaperBlkRec, '*Paper_Space'],
    ] as const) {
      push(0, 'BLOCK');
      push(5, hB);
      push(330, hOwner);
      push(100, 'AcDbEntity');
      push(8, '0');
      push(100, 'AcDbBlockBegin');
      push(2, name);
      push(70, 0);
      push(10, '0.0');
      push(20, '0.0');
      push(30, '0.0');
      push(3, name);
      push(1, '');
      push(0, 'ENDBLK');
      push(5, hE);
      push(330, hOwner);
      push(100, 'AcDbEntity');
      push(8, '0');
      push(100, 'AcDbBlockEnd');
    }
    push(0, 'ENDSEC');

    // ENTITIES section
    push(0, 'SECTION');
    push(2, 'ENTITIES');
    lines.push(...entityBlock);
    push(0, 'ENDSEC');

    // OBJECTS section
    push(0, 'SECTION');
    push(2, 'OBJECTS');
    push(0, 'DICTIONARY');
    push(5, hRootDict);
    push(330, 0);
    push(100, 'AcDbDictionary');
    push(281, 1);
    push(3, 'ACAD_GROUP');
    push(350, hGroupDict);
    push(0, 'DICTIONARY');
    push(5, hGroupDict);
    push(330, hRootDict);
    push(100, 'AcDbDictionary');
    push(281, 1);
    push(0, 'ENDSEC');
    push(0, 'EOF');
  }

  const content = lines.join('\r\n') + '\r\n';
  const verified = auditDxfText(content, version, result, entityCounts, openCutLoops);
  return { content, audit: verified };
}

function sanitizeDxfText(input: string): string {
  // Keep ASCII-safe characters so CypCut / AutoCAD R12 text rendering never garbles
  return input.replace(/[^\x20-\x7E]/g, '-');
}

/** Parses emitted DXF text to verify structural compliance with R12/R2000 rules. */
export function auditDxfText(
  dxf: string,
  version: DxfVersion,
  result: ComputedElbowResult,
  entityCounts: { CUT: number; MARK: number; DRILL: number; TEXT: number },
  openCutLoops: number,
): DxfAuditReport {
  const rows = dxf.split(/\r?\n/);
  let hasLayerTable = false;
  let hasCutLayer = false;
  let hasLwPolyline = false;
  let hasSpline = false;
  let polyCount = 0;
  let seqendCount = 0;
  let handlesSeen = new Set<string>();
  let duplicateHandle = false;

  for (let i = 0; i < rows.length - 1; i += 2) {
    const code = rows[i].trim();
    const val = rows[i + 1].trim();
    if (code === '2' && val === 'LAYER') hasLayerTable = true;
    if (code === '2' && val === 'CUT') hasCutLayer = true;
    if (code === '0' && val === 'LWPOLYLINE') hasLwPolyline = true;
    if (code === '0' && val === 'SPLINE') hasSpline = true;
    if (code === '0' && val === 'POLYLINE') polyCount++;
    if (code === '0' && val === 'SEQEND') seqendCount++;
    if (code === '5' && version === 'R2000') {
      if (handlesSeen.has(val)) duplicateHandle = true;
      handlesSeen.add(val);
    }
  }

  const usesLwPolylineInR12 = version === 'R12' && (hasLwPolyline || hasSpline || polyCount !== seqendCount);
  const hasValidTables = hasLayerTable && hasCutLayer;
  const hasUniqueHandles = version === 'R12' ? true : !duplicateHandle;
  const selfIntersections = result.dxfAudit.selfIntersections;

  const passed =
    !usesLwPolylineInR12 &&
    hasValidTables &&
    hasUniqueHandles &&
    openCutLoops === 0 &&
    !hasSpline &&
    selfIntersections === 0;

  return {
    version,
    entityCounts,
    openCutLoops,
    duplicateVerticesRemoved: result.dxfAudit.duplicateVerticesRemoved,
    selfIntersections,
    usesLwPolylineInR12,
    hasValidTables,
    hasUniqueHandles,
    passed,
  };
}

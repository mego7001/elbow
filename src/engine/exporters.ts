import type { ComputedElbowResult, JobConfig } from '../types/duct';

export function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function buildBomCsv(config: JobConfig, result: ComputedElbowResult): string {
  const headers = [
    'PartCode',
    'Segment',
    'GoreIndex',
    'Role',
    'MatchStart',
    'MatchEnd',
    'CutAngleDeg',
    'IncludedAngleDeg',
    'NeutralDiaMm',
    'CircumferenceMm',
    'FlatHeightMinMm',
    'FlatHeightMaxMm',
    'FlatBBoxWidthMm',
    'FlatBBoxHeightMm',
    'SeamAllowanceMm',
    'SurfaceAreaM2',
    'WeightKg',
    'CutLengthMm',
    'MarkLengthMm',
    'Material',
    'ThicknessMm',
    'KFactor',
    'KerfMode',
    'NeedsCadVerification',
  ];

  const rows = result.gores.map((g) =>
    [
      g.partCode,
      g.role === 'SPOOL' ? `S${g.segmentIndex}` : `E${g.segmentIndex}`,
      g.goreIndex,
      g.role,
      g.matchStartLabel,
      g.matchEndLabel,
      g.cutAngleDeg.toFixed(2),
      g.includedAngleDeg.toFixed(2),
      g.neutralDiameterMm.toFixed(2),
      g.circumferenceMm.toFixed(2),
      g.flatHeightMinMm.toFixed(2),
      g.flatHeightMaxMm.toFixed(2),
      g.flatBboxWidthMm.toFixed(2),
      g.flatBboxHeightMm.toFixed(2),
      g.seamAllowanceAppliedMm.toFixed(2),
      g.surfaceAreaM2.toFixed(4),
      g.weightKg.toFixed(3),
      g.cutLengthMm.toFixed(2),
      g.markLengthMm.toFixed(2),
      config.material.materialId,
      config.material.thicknessMm.toFixed(2),
      config.material.kFactor.toFixed(3),
      config.material.kerfMode,
      g.needsCadVerification ? 'YES_CHECK_INVENTOR_SOLIDWORKS' : 'NO',
    ].join(','),
  );

  return [headers.join(','), ...rows].join('\r\n') + '\r\n';
}

export function buildBomJson(config: JobConfig, result: ComputedElbowResult): string {
  return JSON.stringify(
    {
      schema: 'ductforge-bom-v1',
      generatedAt: new Date().toISOString(),
      jobId: config.jobId,
      partCode: config.partCode,
      cadVerificationWarning: result.bom.requiresCadVerification
        ? 'Tapered/reducer elbow >= 3mm or steep taper ratio: verify one sample in Inventor/SolidWorks before batch cutting.'
        : null,
      summary: result.bom,
      dxfAudit: result.dxfAudit,
      gores: result.gores.map((g) => ({
        partCode: g.partCode,
        segmentIndex: g.segmentIndex,
        goreIndex: g.goreIndex,
        role: g.role,
        matchStartLabel: g.matchStartLabel,
        matchEndLabel: g.matchEndLabel,
        cutAngleDeg: Number(g.cutAngleDeg.toFixed(3)),
        includedAngleDeg: Number(g.includedAngleDeg.toFixed(3)),
        neutralDiameterMm: Number(g.neutralDiameterMm.toFixed(3)),
        circumferenceMm: Number(g.circumferenceMm.toFixed(3)),
        flatHeightMinMm: Number(g.flatHeightMinMm.toFixed(3)),
        flatHeightMaxMm: Number(g.flatHeightMaxMm.toFixed(3)),
        flatBboxWidthMm: Number(g.flatBboxWidthMm.toFixed(3)),
        flatBboxHeightMm: Number(g.flatBboxHeightMm.toFixed(3)),
        surfaceAreaM2: Number(g.surfaceAreaM2.toFixed(5)),
        weightKg: Number(g.weightKg.toFixed(4)),
        cutLengthMm: Number(g.cutLengthMm.toFixed(3)),
        markLengthMm: Number(g.markLengthMm.toFixed(3)),
        needsCadVerification: g.needsCadVerification,
        sheetOffset: { x: Number(g.sheetOffset.x.toFixed(2)), y: Number(g.sheetOffset.y.toFixed(2)) },
      })),
    },
    null,
    2,
  );
}

/**
 * Generates a reproducible standalone Python (ezdxf + numpy) script pre-configured
 * with the exact active JobConfig so the workshop can automate DXF creation offline
 * or integrate it into a PyQt6 / PySide6 desktop shell.
 */
export function buildPythonHelperScript(config: JobConfig): string {
  const jsonPayload = JSON.stringify(config, null, 2)
    .replace(/true/g, 'True')
    .replace(/false/g, 'False')
    .replace(/null/g, 'None');

  return `#!/usr/bin/env python3
"""
DuctForge Reproducible Python Reference Script (ezdxf + numpy)
Job ID: ${config.jobId}
Part Prefix: ${config.partCode}
DXF Target: ${config.dxf.version} (CypCut / HyperNest Compatible)

Usage:
    pip install numpy ezdxf
    python ductforge_${config.jobId.toLowerCase().replace(/[^a-z0-9_-]/g, '_')}.py
"""

from __future__ import annotations
import json
import math
from pathlib import Path
from typing import List, Tuple
import numpy as np
import ezdxf

# Reproducible configuration snapshot exported from DuctForge
JOB_CONFIG = ${jsonPayload}


def compute_neutral_diameter(ref_size: float, ref_mode: str, thickness: float, k_factor: float) -> float:
    t = max(0.1, float(thickness))
    k = max(0.2, min(0.6, float(k_factor)))
    if ref_mode == "ID":
        return ref_size + 2.0 * k * t
    if ref_mode == "OD":
        return max(1.0, ref_size - 2.0 * (1.0 - k) * t)
    return max(1.0, ref_size + (2.0 * k - 1.0) * t)


def build_gore_contour(
    circumference: float,
    neutral_dia: float,
    end_neutral_dia: float,
    clr_mm: float,
    sweep_deg: float,
    is_half_end: bool,
    samples: int,
    seam_deg: float,
    seam_overlap_mm: float,
    butt_gap_mm: float,
) -> Tuple[List[Tuple[float, float]], float]:
    """Generate a closed CCW polyline for a circular or tapered gore."""
    seam_rad = math.radians(seam_deg)
    tan_alpha = math.tan(math.radians(sweep_deg * 0.5))
    thetas = seam_rad + np.linspace(0.0, 2.0 * math.pi, samples + 1)
    r_start = neutral_dia * 0.5
    r_end = end_neutral_dia * 0.5

    u = np.linspace(0.0, 1.0, samples + 1)
    x_base = u * circumference
    half_delta_w = (end_neutral_dia - neutral_dia) * math.pi * 0.5

    bot_pts: List[Tuple[float, float]] = []
    top_pts: List[Tuple[float, float]] = []
    for i, th in enumerate(thetas):
        h_s = max(2.0, (clr_mm + r_start * math.cos(th)) * tan_alpha)
        h_e = max(2.0, (clr_mm + r_end * math.cos(th)) * tan_alpha)
        y_b = -0.5 * h_s if is_half_end else -h_s
        y_t = 0.5 * h_e if is_half_end else h_e
        xb = float(x_base[i] - (u[i] - 0.5) * half_delta_w)
        xt = float(x_base[i] + (u[i] - 0.5) * half_delta_w)
        bot_pts.append((xb, y_b))
        top_pts.append((xt, y_t))

    if seam_overlap_mm > 0.01:
        bot_pts.append((bot_pts[-1][0] + seam_overlap_mm, bot_pts[-1][1]))
        top_pts.append((top_pts[-1][0] + seam_overlap_mm, top_pts[-1][1]))
    elif butt_gap_mm > 0.01:
        g = butt_gap_mm * 0.25
        bot_pts[0] = (bot_pts[0][0] + g, bot_pts[0][1])
        top_pts[0] = (top_pts[0][0] + g, top_pts[0][1])
        bot_pts[-1] = (bot_pts[-1][0] - g, bot_pts[-1][1])
        top_pts[-1] = (top_pts[-1][0] - g, top_pts[-1][1])

    loop = bot_pts + list(reversed(top_pts))
    min_x = min(p[0] for p in loop)
    min_y = min(p[1] for p in loop)
    shifted = [(round(p[0] - min_x, 4), round(p[1] - min_y, 4)) for p in loop]
    return shifted, -min_y


def export_dxf(out_path: Path) -> None:
    dxf_ver = JOB_CONFIG["dxf"]["version"]
    doc = ezdxf.new(dxf_ver)
    if dxf_ver == "R2000":
        doc.header["$INSUNITS"] = 4  # Millimeters

    for name, color in [("CUT", 30), ("MARK", 4), ("DRILL", 3), ("TEXT", 7)]:
        if name not in doc.layers:
            doc.layers.add(name=name, color=color, linetype="CONTINUOUS")

    msp = doc.modelspace()
    cs = JOB_CONFIG["crossSection"]
    mat = JOB_CONFIG["material"]
    ref_size = cs["diameterMm"]
    if cs["shape"] == "elliptical":
        ref_size = cs["ellipseMajorMm"]
    elif cs["shape"] == "rectangular":
        ref_size = cs["rectWidthMm"]

    neutral_dia = compute_neutral_diameter(ref_size, cs["dimensionRef"], mat["thicknessMm"], mat["kFactor"])
    end_neutral_dia = (
        compute_neutral_diameter(cs["endDiameterMm"], cs["dimensionRef"], mat["thicknessMm"], mat["kFactor"])
        if cs["shape"] == "transition"
        else neutral_dia
    )
    clr = cs["rdRatio"] * ref_size if cs["radiusMode"] == "RD_ratio" else cs["clrMm"]

    if cs["shape"] == "transition" and (mat["thicknessMm"] >= 3 or max(neutral_dia / end_neutral_dia, end_neutral_dia / neutral_dia) > 1.5):
        print("[WARNING] Tapered/reducer elbow >= 3mm or steep ratio: verify sample in Inventor / SolidWorks before batch cutting.")

    total_gores = max(1, sum(max(2, int(s["goreCount"])) for s in JOB_CONFIG["segments"] if s.get("kind") != "spool"))
    spacing = float(JOB_CONFIG["dxf"]["partSpacingMm"])
    sheet_w = float(JOB_CONFIG["dxf"]["sheetWidthMm"])
    cx, cy, row_h = spacing, spacing, 0.0
    global_idx = 0
    elbow_idx = 0
    spool_idx = 0

    for seg in JOB_CONFIG["segments"]:
        if seg.get("kind") == "spool":
            spool_idx += 1
            length = max(5.0, float(seg.get("straightOffsetMm", 200.0)))
            d1_raw = float(seg.get("spoolStartDiaMm") or ref_size)
            d2_raw = float(seg.get("spoolEndDiaMm") or d1_raw)
            d1 = compute_neutral_diameter(d1_raw, cs["dimensionRef"], mat["thicknessMm"], mat["kFactor"])
            d2 = compute_neutral_diameter(d2_raw, cs["dimensionRef"], mat["thicknessMm"], mat["kFactor"])
            if cs["shape"] == "elliptical":
                minor_n = compute_neutral_diameter(cs["ellipseMinorMm"], cs["dimensionRef"], mat["thicknessMm"], mat["kFactor"])
                a_m = ((d1 + d2) * 0.5) * 0.5
                b_m = (minor_n * (((d1 + d2) * 0.5) / max(1.0, neutral_dia))) * 0.5
                h = ((a_m - b_m) ** 2) / max(1e-9, (a_m + b_m) ** 2)
                circ = math.pi * (a_m + b_m) * (1.0 + (3.0 * h) / (10.0 + math.sqrt(max(0.0, 4.0 - 3.0 * h))))
            elif cs["shape"] == "rectangular":
                rw = compute_neutral_diameter(cs["rectWidthMm"], cs["dimensionRef"], mat["thicknessMm"], mat["kFactor"])
                rh = compute_neutral_diameter(cs["rectHeightMm"], cs["dimensionRef"], mat["thicknessMm"], mat["kFactor"])
                circ = 2.0 * (rw + rh)
            else:
                circ = math.pi * ((d1 + d2) * 0.5)
            pts = [(0.0, 0.0), (circ, 0.0), (circ, length), (0.0, length)]
            if JOB_CONFIG["dxf"]["layoutMode"] == "packed_sheet" and cx + circ + spacing > sheet_w and cx > spacing:
                cx = spacing
                cy += row_h + spacing
                row_h = 0.0
            shifted = [(p[0] + cx, p[1] + cy) for p in pts]
            if dxf_ver == "R12":
                msp.add_polyline2d(shifted, close=True, dxfattribs={"layer": "CUT"})
            else:
                msp.add_lwpolyline(shifted, close=True, dxfattribs={"layer": "CUT"})
            msp.add_text(
                f"{JOB_CONFIG['partCode']}-S{spool_idx}-SPOOL-{int(round(length))}",
                height=max(6.0, min(14.0, circ * 0.018)),
                dxfattribs={"layer": "TEXT", "insert": (cx + circ * 0.15, cy + length * 0.5)},
            )
            cx += circ + spacing
            row_h = max(row_h, length)
            continue

        elbow_idx += 1
        seg_i = elbow_idx
        n = max(2, int(seg["goreCount"]))
        ang = float(seg["totalAngleDeg"])
        if seg["useHalfEndGores"]:
            half = ang / (2.0 * (n - 1))
            sweeps = [half if (i == 0 or i == n - 1) else half * 2.0 for i in range(n)]
        else:
            sweeps = [ang / n for _ in range(n)]

        for g_i, sw in enumerate(sweeps, start=1):
            global_idx += 1
            f0 = (global_idx - 1) / max(1, total_gores)
            f1 = global_idx / max(1, total_gores)
            d0 = neutral_dia + (end_neutral_dia - neutral_dia) * f0 if cs["shape"] == "transition" else neutral_dia
            d1 = neutral_dia + (end_neutral_dia - neutral_dia) * f1 if cs["shape"] == "transition" else neutral_dia
            circ = math.pi * ((d0 + d1) * 0.5)
            is_end = (g_i == 1 or g_i == n)
            role = ("ENDH" if seg["useHalfEndGores"] else "ENDF") if is_end else "MID"
            code = f"{JOB_CONFIG['partCode']}-E{seg_i}-G{g_i:02d}-{role}-{sw:.1f}"

            pts, mid_y = build_gore_contour(
                circumference=circ,
                neutral_dia=d0,
                end_neutral_dia=d1,
                clr_mm=clr,
                sweep_deg=sw,
                is_half_end=(role == "ENDH"),
                samples=int(JOB_CONFIG["dxf"]["samplesPerGore"]),
                seam_deg=float(mat["seamPositionDeg"]),
                seam_overlap_mm=float(mat["seamAllowanceMm"]) if mat["seamType"] == "overlap" else 0.0,
                butt_gap_mm=float(mat["buttWeldGapMm"]) if mat["seamType"] == "butt_gap" else 0.0,
            )

            pw = max(p[0] for p in pts)
            ph = max(p[1] for p in pts)
            if JOB_CONFIG["dxf"]["layoutMode"] == "packed_sheet" and cx + pw + spacing > sheet_w and cx > spacing:
                cx = spacing
                cy += row_h + spacing
                row_h = 0.0

            shifted = [(p[0] + cx, p[1] + cy) for p in pts]
            if dxf_ver == "R12":
                msp.add_polyline2d(shifted, close=True, dxfattribs={"layer": "CUT"})
                msp.add_polyline2d([(cx, cy + mid_y), (cx + circ, cy + mid_y)], close=False, dxfattribs={"layer": "MARK"})
            else:
                msp.add_lwpolyline(shifted, close=True, dxfattribs={"layer": "CUT"})
                msp.add_lwpolyline([(cx, cy + mid_y), (cx + circ, cy + mid_y)], close=False, dxfattribs={"layer": "MARK"})

            msp.add_text(
                code,
                height=max(6.0, min(14.0, circ * 0.018)),
                dxfattribs={"layer": "TEXT", "insert": (cx + circ * 0.15, cy + mid_y + 8.0)},
            )
            cx += pw + spacing
            row_h = max(row_h, ph)

    doc.saveas(str(out_path))
    print(f"Saved CypCut-ready {dxf_ver} DXF to: {out_path}")


if __name__ == "__main__":
    output = Path(f"{JOB_CONFIG['jobId']}_{JOB_CONFIG['dxf']['version']}.dxf")
    export_dxf(output)
`;
}

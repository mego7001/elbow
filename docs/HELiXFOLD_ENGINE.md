# HelixFold v0.1 — engineering kernel

This module is intentionally isolated from the existing elbow solver.

## Scope
- Creates a 2D flat strip perimeter.
- Places paired, mirrored V-notch reliefs at a configurable pitch.
- Retains a continuous center web between opposed notch apices.
- Produces fold/reference lines on a separate DXF MARK layer.
- Exports a minimal ASCII DXF R12 file in millimeters.
- Estimates ideal helix centerline length from radius, turns, and axial rise.

## Explicit limitations
This is not a forming simulation, FEA, fatigue model, or certified structural design.
The center web is only a geometric constraint. No load capacity is claimed.
No neutral-axis compensation, bend allowance, kerf compensation, notch-root radius,
springback, residual stress, or material-specific fracture model is applied.

## Initial coupon validation
Before using this pattern in a load-bearing outdoor structure, test samples across
the intended material/thickness range. Record actual bend angle, springback, minimum
crack-free bridge width, notch-root cracking, and stiffness. Have the final member,
wind loads, base, anchors, and foundation checked independently.

## Baseline example
600 mm developed strip; 80 mm width; 2 mm sheet; 30 mm notch pitch;
8 mm half-opening; 28 mm notch depth; 24 mm retained center web;
180 mm helix radius; one turn; 400 mm rise.

The baseline is a software fixture, not a manufacturing recommendation.

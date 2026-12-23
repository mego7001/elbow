import * as THREE from 'three';
import type { GoreResult, Point3D } from '../types/duct';

/** Create procedural high-res brushed or galvanized metal texture (zero external assets). */
export function createSimMetalTexture(baseHex: string, isGalvanized: boolean): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  if (isGalvanized) {
    for (let i = 0; i < 820; i++) {
      const x = (i * 97) % size;
      const y = (i * 193) % size;
      const r = 6 + (i % 18);
      const shade =
        i % 3 === 0
          ? 'rgba(255,255,255,0.11)'
          : i % 3 === 1
            ? 'rgba(20,28,38,0.08)'
            : 'rgba(215,228,242,0.08)';
      ctx.fillStyle = shade;
      ctx.beginPath();
      ctx.moveTo(x, y - r);
      ctx.lineTo(x + r * 0.9, y);
      ctx.lineTo(x, y + r * 0.8);
      ctx.lineTo(x - r * 0.85, y + r * 0.1);
      ctx.closePath();
      ctx.fill();
    }
  } else {
    for (let y = 0; y < size; y++) {
      const alpha = (Math.sin(y * 0.65) * 0.5 + 0.5) * 0.065 + (y % 9 === 0 ? 0.03 : 0);
      ctx.fillStyle = y % 2 === 0 ? `rgba(255,255,255,${alpha.toFixed(3)})` : `rgba(0,0,0,${(alpha * 0.65).toFixed(3)})`;
      ctx.fillRect(0, y, size, 1);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 1);
  tex.generateMipmaps = true;
  return tex;
}

export interface RollingMachineRig {
  group: THREE.Group;
  upperRoll: THREE.Mesh;
  lowerRollFront: THREE.Mesh;
  lowerRollRear: THREE.Mesh;
  upperRollGroup: THREE.Group;
  workpieceY: number;
  rollRadius: number;
}

/**
 * Builds a composite industrial 3-roll plate bending machine grounded at y = 0.
 * Rollers run along the Z axis; the flat sheet enters along the X axis and curls upward in XY.
 */
export function buildRollingMachine(
  rollLengthMm: number,
  partDiameterMm: number,
  thicknessMm: number,
): RollingMachineRig {
  const group = new THREE.Group();
  const rLen = Math.max(260, rollLengthMm * 1.28);
  const rRad = Math.max(30, Math.min(82, partDiameterMm * 0.18));
  const spacingX = rRad * 2.55;
  const baseH = Math.max(90, rRad * 2.2);
  const lowerY = baseH + rRad * 1.25;
  const workpieceY = lowerY + rRad;

  const paintMat = new THREE.MeshStandardMaterial({
    color: '#2c3a4c',
    metalness: 0.45,
    roughness: 0.56,
    envMapIntensity: 1.1,
  });
  const darkBaseMat = new THREE.MeshStandardMaterial({
    color: '#1e2733',
    metalness: 0.55,
    roughness: 0.52,
    envMapIntensity: 1.0,
  });
  const chromeRollMat = new THREE.MeshStandardMaterial({
    color: '#cbd5e1',
    metalness: 0.88,
    roughness: 0.22,
    envMapIntensity: 1.4,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: '#e59824',
    metalness: 0.35,
    roughness: 0.45,
  });
  const bronzeMat = new THREE.MeshStandardMaterial({
    color: '#b08952',
    metalness: 0.78,
    roughness: 0.34,
  });

  // Heavy welded skid base resting flush on y = 0
  const baseW = spacingX * 2 + rRad * 2.6;
  const baseDepth = rLen + rRad * 3.8;
  const skidGeo = new THREE.BoxGeometry(baseW, baseH * 0.42, baseDepth);
  const skid = new THREE.Mesh(skidGeo, darkBaseMat);
  skid.position.set(0, baseH * 0.21, 0);
  skid.receiveShadow = true;
  skid.castShadow = true;
  group.add(skid);

  // Side steel A-frame housings (beveled ExtrudeGeometry)
  const frameShape = new THREE.Shape();
  const fw = baseW * 0.44;
  const fh = lowerY + rRad * 4.4;
  frameShape.moveTo(-fw, 0);
  frameShape.lineTo(fw, 0);
  frameShape.lineTo(fw * 0.72, fh);
  frameShape.lineTo(-fw * 0.72, fh);
  frameShape.closePath();

  const frameGeo = new THREE.ExtrudeGeometry(frameShape, {
    depth: rRad * 0.9,
    bevelEnabled: true,
    bevelThickness: 4,
    bevelSize: 4,
    bevelSegments: 2,
  });
  frameGeo.translate(0, 0, -rRad * 0.45);

  const housingZ = rLen * 0.5 + rRad * 0.85;
  for (const side of [-1, 1]) {
    const housing = new THREE.Mesh(frameGeo, paintMat);
    housing.position.set(0, baseH * 0.4, side * housingZ);
    housing.castShadow = true;
    housing.receiveShadow = true;
    group.add(housing);

    // Amber safety accent bar on each housing
    const barGeo = new THREE.BoxGeometry(fw * 1.38, Math.max(8, rRad * 0.22), rRad * 0.98);
    const bar = new THREE.Mesh(barGeo, accentMat);
    bar.position.set(0, baseH * 0.4 + fh * 0.88, side * housingZ);
    group.add(bar);

    // Hydraulic screw-jack cylinders pressing top roll bearings
    const cylGeo = new THREE.CylinderGeometry(rRad * 0.42, rRad * 0.42, rRad * 1.65, 24);
    const cyl = new THREE.Mesh(cylGeo, darkBaseMat);
    cyl.position.set(0, baseH * 0.4 + fh + rRad * 0.75, side * housingZ);
    group.add(cyl);

    const rodGeo = new THREE.CylinderGeometry(rRad * 0.19, rRad * 0.19, rRad * 2.1, 20);
    const rod = new THREE.Mesh(rodGeo, chromeRollMat);
    rod.position.set(0, lowerY + rRad * 2.8, side * housingZ);
    group.add(rod);
  }

  // Two lower pinch/drive rollers oriented along Z
  const rollGeo = new THREE.CylinderGeometry(rRad, rRad, rLen, 48);
  rollGeo.rotateX(Math.PI / 2);

  const shaftGeo = new THREE.CylinderGeometry(rRad * 0.45, rRad * 0.45, rLen + rRad * 3.1, 24);
  shaftGeo.rotateX(Math.PI / 2);

  const lowerRollFront = new THREE.Mesh(rollGeo, chromeRollMat);
  lowerRollFront.position.set(-spacingX * 0.5, lowerY, 0);
  lowerRollFront.castShadow = true;
  lowerRollFront.receiveShadow = true;
  group.add(lowerRollFront);

  const lowerRollRear = new THREE.Mesh(rollGeo, chromeRollMat);
  lowerRollRear.position.set(spacingX * 0.5, lowerY, 0);
  lowerRollRear.castShadow = true;
  lowerRollRear.receiveShadow = true;
  group.add(lowerRollRear);

  // End shaft collars and gear drive accents
  for (const sx of [-spacingX * 0.5, spacingX * 0.5]) {
    const shaft = new THREE.Mesh(shaftGeo, darkBaseMat);
    shaft.position.set(sx, lowerY, 0);
    group.add(shaft);

    const gearGeo = new THREE.CylinderGeometry(rRad * 0.78, rRad * 0.78, rRad * 0.38, 18);
    gearGeo.rotateX(Math.PI / 2);
    const gear = new THREE.Mesh(gearGeo, bronzeMat);
    gear.position.set(sx, lowerY, -housingZ - rRad * 0.65);
    group.add(gear);
  }

  // Upper adjustable bending roll (moves downward onto the sheet during rolling)
  const upperRollGroup = new THREE.Group();
  const topRad = rRad * 1.06;
  const topRollGeo = new THREE.CylinderGeometry(topRad, topRad, rLen, 48);
  topRollGeo.rotateX(Math.PI / 2);
  const upperRoll = new THREE.Mesh(topRollGeo, chromeRollMat);
  upperRoll.castShadow = true;
  upperRoll.receiveShadow = true;
  upperRollGroup.add(upperRoll);

  const topShaft = new THREE.Mesh(shaftGeo, bronzeMat);
  upperRollGroup.add(topShaft);
  upperRollGroup.position.set(0, workpieceY + Math.max(2, thicknessMm) + topRad, 0);
  group.add(upperRollGroup);

  // Entry feed guide rail
  const guideGeo = new THREE.BoxGeometry(rRad * 3.8, Math.max(8, rRad * 0.22), rLen * 0.92);
  const guide = new THREE.Mesh(guideGeo, darkBaseMat);
  guide.position.set(-spacingX * 0.5 - rRad * 2.5, workpieceY - rRad * 0.14, 0);
  guide.receiveShadow = true;
  group.add(guide);

  return {
    group,
    upperRoll,
    lowerRollFront,
    lowerRollRear,
    upperRollGroup,
    workpieceY,
    rollRadius: rRad,
  };
}

/** Sample bottom and top Z edges of a gore flat pattern along u in [0, 1]. */
function sampleFlatProfileZ(gore: GoreResult, nU: number): Array<{ zBot: number; zTop: number }> {
  const contour = gore.flat.nominalContour;
  const bbox = gore.flat.bbox;
  const xMin = bbox.minX;
  const xW = Math.max(1e-3, bbox.width);
  const yMid = (bbox.minY + bbox.maxY) * 0.5;
  const res: Array<{ zBot: number; zTop: number }> = [];

  for (let i = 0; i <= nU; i++) {
    const xTarget = xMin + (i / nU) * xW;
    let lo = Infinity;
    let hi = -Infinity;
    for (let j = 0; j < contour.length; j++) {
      const a = contour[j];
      const b = contour[(j + 1) % contour.length];
      if ((a.x <= xTarget && b.x >= xTarget) || (b.x <= xTarget && a.x >= xTarget)) {
        const dx = b.x - a.x;
        if (Math.abs(dx) < 1e-6) {
          lo = Math.min(lo, a.y, b.y);
          hi = Math.max(hi, a.y, b.y);
        } else {
          const t = (xTarget - a.x) / dx;
          if (t >= -1e-4 && t <= 1 + 1e-4) {
            const y = a.y + (b.y - a.y) * Math.max(0, Math.min(1, t));
            if (y < lo) lo = y;
            if (y > hi) hi = y;
          }
        }
      }
    }
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
      lo = bbox.minY;
      hi = bbox.maxY;
    }
    res.push({ zBot: lo - yMid, zTop: hi - yMid });
  }
  return res;
}

/**
 * Generates or updates a curved/folded sheet-metal BufferGeometry for one gore
 * at progress p in [0, 1] (0 = flat plate, 1 = closed cylinder/ellipse/box).
 */
export function buildRollingSheetGeometry(
  gore: GoreResult,
  shape: 'circular' | 'elliptical' | 'rectangular' | 'transition',
  rectW: number,
  rectH: number,
  progress: number,
  thicknessMm: number,
  ellipseMinorMm: number,
  ellipseMajorMm: number,
): { geometry: THREE.BufferGeometry; leftEdge: Point3D[]; rightEdge: Point3D[] } {
  const p = Math.max(0, Math.min(1, progress));
  const L = Math.max(40, gore.circumferenceMm);
  const tHalf = Math.max(1.2, thicknessMm * 0.65);

  const isRect = shape === 'rectangular';
  const nU = isRect ? 5 : 64;
  const rectHalfW = Math.max(20, rectW * 0.5);
  const rectHVal = Math.max(20, rectH);
  const rectPerim = Math.max(1e-3, 2 * (rectW + rectHVal));
  const rectProfileZ = (): Array<{ zBot: number; zTop: number }> => {
    const fallback = { zBot: -gore.flatHeightMaxMm * 0.5, zTop: gore.flatHeightMaxMm * 0.5 };
    const uStations = [
      0,
      rectHalfW / rectPerim,
      (rectHalfW + rectHVal) / rectPerim,
      (rectHalfW + rectHVal + rectW) / rectPerim,
      (rectHalfW + 2 * rectHVal + rectW) / rectPerim,
      1,
    ];
    const sampled = sampleFlatProfileZ(gore, 60);
    if (sampled.length < 2) return uStations.map(() => fallback);
    return uStations.map((u) => {
      const idx = Math.max(0, Math.min(sampled.length - 1, Math.round(u * (sampled.length - 1))));
      return sampled[idx] ?? fallback;
    });
  };
  const profile = isRect ? rectProfileZ() : sampleFlatProfileZ(gore, nU);

  const spinePts: Array<{ x: number; y: number; nx: number; ny: number }> = [];

  if (isRect) {
    // Progressive 90-degree box-brake folding along exact 4 rectangular faces:
    // Bottom face (rectW) rests flat on y = 0; two vertical sides (rectH) fold up;
    // top face halves (rectW/2 each) meet cleanly at the top seam (0, rectH).
    const fold = p * (Math.PI / 2);
    const rightPts: Array<{ x: number; y: number }> = [];
    let x = rectHalfW;
    let y = 0;
    let a = 0;
    rightPts.push({ x, y }); // R_bot
    a += fold;
    x += rectHVal * Math.cos(a);
    y += rectHVal * Math.sin(a);
    rightPts.push({ x, y }); // R_top
    a += fold;
    x += rectHalfW * Math.cos(a);
    y += rectHalfW * Math.sin(a);
    rightPts.push({ x, y }); // R_seam

    // Left half mirrored: [L_seam, L_top, L_bot]
    const leftPts = rightPts.map((pt) => ({ x: -pt.x, y: pt.y })).reverse();
    const clean = [...leftPts, ...rightPts];
    for (let i = 0; i < clean.length; i++) {
      const prev = clean[Math.max(0, i - 1)];
      const next = clean[Math.min(clean.length - 1, i + 1)];
      const tx = next.x - prev.x;
      const ty = next.y - prev.y;
      const len = Math.hypot(tx, ty) || 1;
      spinePts.push({ x: clean[i].x, y: clean[i].y, nx: -ty / len, ny: tx / len });
    }
  } else if (shape === 'elliptical' && p > 0.001) {
    // Smooth blend from flat line -> closed neutral ellipse centered above y = 0
    const a = ellipseMajorMm * 0.5;
    const b = ellipseMinorMm * 0.5;
    for (let i = 0; i <= nU; i++) {
      const u = i / nU;
      const sFlat = (u - 0.5) * L;
      const theta = -Math.PI / 2 + u * Math.PI * 2;
      const ex = a * Math.cos(theta);
      const ey = b + b * Math.sin(theta);

      // Blend via intermediate constant-curvature arc for natural rolling feel
      const totalAng = Math.max(1e-4, p * Math.PI * 2);
      const R = L / totalAng;
      const phi = sFlat / R;
      const ax = R * Math.sin(phi);
      const ay = R * (1 - Math.cos(phi));

      const blend = Math.pow(p, 1.4);
      const x = ax * (1 - blend) + ex * blend;
      const y = ay * (1 - blend) + ey * blend;
      spinePts.push({ x, y, nx: 0, ny: 1 });
    }
    for (let i = 0; i < spinePts.length; i++) {
      const prev = spinePts[Math.max(0, i - 1)];
      const next = spinePts[Math.min(spinePts.length - 1, i + 1)];
      const tx = next.x - prev.x;
      const ty = next.y - prev.y;
      const len = Math.hypot(tx, ty) || 1;
      spinePts[i].nx = -ty / len;
      spinePts[i].ny = tx / len;
    }
  } else {
    // True constant-arc-length curling: flat at p = 0, closed cylinder at p = 1
    const totalAng = p * Math.PI * 2;
    for (let i = 0; i <= nU; i++) {
      const s = (i / nU - 0.5) * L;
      if (totalAng < 0.002) {
        spinePts.push({ x: s, y: 0, nx: 0, ny: 1 });
      } else {
        const R = L / totalAng;
        const phi = s / R;
        const x = R * Math.sin(phi);
        const y = R * (1 - Math.cos(phi));
        spinePts.push({ x, y, nx: -Math.sin(phi), ny: Math.cos(phi) });
      }
    }
  }

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const addQuad = (
    p0: Point3D,
    p1: Point3D,
    p2: Point3D,
    p3: Point3D,
    u0: number,
    u1: number,
    v0 = 0,
    v1 = 1,
  ) => {
    const base = positions.length / 3;
    positions.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, p2.x, p2.y, p2.z, p3.x, p3.y, p3.z);
    uvs.push(u0, v0, u1, v0, u1, v1, u0, v1);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  const count = spinePts.length;
  const botIn: Point3D[] = [];
  const botOut: Point3D[] = [];
  const topIn: Point3D[] = [];
  const topOut: Point3D[] = [];

  for (let i = 0; i < count; i++) {
    const sp = spinePts[i];
    const pr = profile[Math.min(i, profile.length - 1)];
    botIn.push({ x: sp.x + sp.nx * tHalf, y: sp.y + sp.ny * tHalf, z: pr.zBot });
    botOut.push({ x: sp.x - sp.nx * tHalf, y: sp.y - sp.ny * tHalf, z: pr.zBot });
    topIn.push({ x: sp.x + sp.nx * tHalf, y: sp.y + sp.ny * tHalf, z: pr.zTop });
    topOut.push({ x: sp.x - sp.nx * tHalf, y: sp.y - sp.ny * tHalf, z: pr.zTop });
  }

  for (let i = 0; i < count - 1; i++) {
    const u0 = i / (count - 1);
    const u1 = (i + 1) / (count - 1);
    // Inner surface
    addQuad(botIn[i], botIn[i + 1], topIn[i + 1], topIn[i], u0, u1);
    // Outer surface
    addQuad(botOut[i + 1], botOut[i], topOut[i], topOut[i + 1], u0, u1);
    // Bottom rim cap
    addQuad(botOut[i], botOut[i + 1], botIn[i + 1], botIn[i], u0, u1);
    // Top rim cap
    addQuad(topIn[i], topIn[i + 1], topOut[i + 1], topOut[i], u0, u1);
  }
  // Seam end caps
  addQuad(botIn[0], botOut[0], topOut[0], topIn[0], 0, 1);
  const k = count - 1;
  addQuad(botOut[k], botIn[k], topIn[k], topOut[k], 0, 1);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  return {
    geometry,
    leftEdge: [botOut[0], topOut[0]],
    rightEdge: [botOut[k], topOut[k]],
  };
}

/** Builds a detailed multi-part MIG / Laser welding torch head oriented with tip at local (0,0,0). */
export function buildWeldTorch(isLaser: boolean): {
  group: THREE.Group;
  arcCore: THREE.Mesh;
  arcLight: THREE.PointLight;
} {
  const group = new THREE.Group();

  const bodyMat = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    metalness: 0.35,
    roughness: 0.62,
  });
  const copperMat = new THREE.MeshStandardMaterial({
    color: isLaser ? '#d4d8e0' : '#c87d4b',
    metalness: 0.88,
    roughness: 0.28,
    envMapIntensity: 1.35,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: isLaser ? '#38bdf8' : '#e59824',
    metalness: 0.3,
    roughness: 0.45,
  });

  // Tapered nozzle tip ending at (0, 4, 0)
  const tipGeo = new THREE.CylinderGeometry(isLaser ? 3 : 6, isLaser ? 8 : 11, 28, 24);
  const tip = new THREE.Mesh(tipGeo, copperMat);
  tip.position.y = 18;
  group.add(tip);

  // Insulator ring
  const ringGeo = new THREE.CylinderGeometry(12, 12, 10, 24);
  const ring = new THREE.Mesh(ringGeo, accentMat);
  ring.position.y = 37;
  group.add(ring);

  // Torch neck & handle rising angled away from workpiece
  const neckGeo = new THREE.CylinderGeometry(9, 11, 68, 20);
  const neck = new THREE.Mesh(neckGeo, bodyMat);
  neck.position.set(16, 70, 0);
  neck.rotation.z = -0.38;
  group.add(neck);

  const gripGeo = new THREE.CylinderGeometry(13, 14, 72, 16);
  const grip = new THREE.Mesh(gripGeo, bodyMat);
  grip.position.set(42, 126, 0);
  grip.rotation.z = -0.46;
  group.add(grip);

  // Glowing electric arc core right at nozzle tip
  const arcGeo = new THREE.SphereGeometry(isLaser ? 7 : 10, 16, 16);
  const arcMat = new THREE.MeshBasicMaterial({ color: isLaser ? '#7dd3fc' : '#fff7d6' });
  const arcCore = new THREE.Mesh(arcGeo, arcMat);
  arcCore.position.set(0, 1, 0);
  group.add(arcCore);

  const arcLight = new THREE.PointLight(isLaser ? '#38bdf8' : '#ffaa3b', 0, 520, 1.4);
  arcLight.position.set(0, 12, 0);
  group.add(arcLight);

  return { group, arcCore, arcLight };
}

/** Builds a smooth tube geometry for a weld bead segment from an array of 3D points. */
export function buildWeldBeadMesh(
  points: Point3D[],
  radius: number,
  colorHex: string,
  emissiveHex: string,
  emissiveIntensity: number,
): THREE.Mesh | null {
  if (points.length < 2) return null;
  const vecs = points.map((p) => new THREE.Vector3(p.x, p.y, p.z));
  const curve = new THREE.CatmullRomCurve3(vecs);
  const segs = Math.max(4, Math.min(64, points.length * 2));
  const geo = new THREE.TubeGeometry(curve, segs, radius, 8, false);
  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    emissive: emissiveHex,
    emissiveIntensity,
    metalness: 0.78,
    roughness: 0.34,
  });
  return new THREE.Mesh(geo, mat);
}

/** Builds the final rigid lofted 3D shell geometry for a gore (used during fit-up & welding). */
export function buildRigidGoreShell(gore: GoreResult): THREE.BufferGeometry {
  const { outerRingStart, outerRingEnd, innerRingStart, innerRingEnd } = gore.geometry3D;
  const n = outerRingStart.length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const addQuad = (a: Point3D, b: Point3D, c: Point3D, d: Point3D, u0: number, u1: number) => {
    const base = positions.length / 3;
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, d.x, d.y, d.z);
    uvs.push(u0, 0, u1, 0, u1, 1, u0, 1);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const u0 = i / n;
    const u1 = (i + 1) / n;
    addQuad(outerRingStart[i], outerRingStart[j], outerRingEnd[j], outerRingEnd[i], u0, u1);
    addQuad(innerRingStart[j], innerRingStart[i], innerRingEnd[i], innerRingEnd[j], u0, u1);
    addQuad(innerRingStart[i], innerRingStart[j], outerRingStart[j], outerRingStart[i], u0, u1);
    addQuad(outerRingEnd[i], outerRingEnd[j], innerRingEnd[j], innerRingEnd[i], u0, u1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

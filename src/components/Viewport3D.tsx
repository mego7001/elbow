import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Eye,
  Layers,
  Maximize2,
  RotateCcw,
} from 'lucide-react';
import { MATERIAL_SPECS } from '../data/materials';
import type { Translations } from '../data/i18n';
import type { ComputedElbowResult, GoreResult, JobConfig, Language, Point3D } from '../types/duct';

interface Viewport3DProps {
  config: JobConfig;
  result: ComputedElbowResult;
  lang: Language;
  t: Translations;
  selectedGoreUid: string | null;
  onSelectGore: (uid: string) => void;
  onOpen2D: (uid: string) => void;
}

type CamPreset = 'iso' | 'front' | 'top' | 'side' | 'fit';

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

/** Generate a crisp high-resolution brushed sheet-metal CanvasTexture procedurally (zero 404 assets). */
function createBrushedMetalTexture(baseHex: string, isGalvanized: boolean): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  if (isGalvanized) {
    // Subtle spangle crystallization pattern for galvanized HVAC steel
    for (let i = 0; i < 900; i++) {
      const x = (i * 97) % size;
      const y = (i * 193) % size;
      const r = 6 + (i % 20);
      const shade = i % 3 === 0 ? 'rgba(255,255,255,0.11)' : i % 3 === 1 ? 'rgba(20,28,38,0.08)' : 'rgba(215,228,242,0.08)';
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
    // Fine directional rolled/brushed steel streaks
    for (let y = 0; y < size; y++) {
      const alpha = ((Math.sin(y * 0.65) * 0.5 + 0.5) * 0.065) + ((y % 9 === 0) ? 0.035 : 0);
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
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

/** Build lofted tubular gore shell geometry (outer wall, inner wall, and end caps). */
function buildGoreShellGeometry(
  outerStart: Point3D[],
  outerEnd: Point3D[],
  innerStart: Point3D[],
  innerEnd: Point3D[],
): THREE.BufferGeometry {
  const n = outerStart.length;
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

    // Outer face
    addQuad(outerStart[i], outerStart[j], outerEnd[j], outerEnd[i], u0, u1);
    // Inner face (reversed winding)
    addQuad(innerStart[j], innerStart[i], innerEnd[i], innerEnd[j], u0, u1);
    // Start rim cap
    addQuad(innerStart[i], innerStart[j], outerStart[j], outerStart[i], u0, u1);
    // End rim cap
    addQuad(outerEnd[i], outerEnd[j], innerEnd[j], innerEnd[i], u0, u1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildRingLoop(ring: Point3D[], color: number): THREE.LineLoop {
  const pts = ring.map((p) => new THREE.Vector3(p.x, p.y, p.z));
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.92 });
  return new THREE.LineLoop(geo, mat);
}

/** Build a bolted flange collar aligned exactly to the gore cross-section frame. */
function buildFlangeGroup(
  center: Point3D,
  tangent: Point3D,
  binormal: Point3D,
  ring: Point3D[],
  thicknessMm: number,
  shape: 'circular' | 'elliptical' | 'rectangular' | 'transition',
  boltMat: THREE.Material,
  flangeMat: THREE.Material,
): THREE.Group {
  const grp = new THREE.Group();
  grp.position.set(center.x, center.y, center.z);

  // Build exact right-handed basis matching geo.rotateX(-PI/2):
  //   shape X -> local +X (along nBend)
  //   depth Z -> local +Y (along tangent)
  //   shape Y -> local -Z (along +binormal, so +Z = -binormal = nBend × tangent)
  const yAxis = new THREE.Vector3(tangent.x, tangent.y, tangent.z).normalize();
  const bVec = new THREE.Vector3(binormal.x, binormal.y, binormal.z).normalize();
  let xAxis = new THREE.Vector3().crossVectors(bVec, yAxis);
  if (xAxis.lengthSq() < 1e-6) {
    xAxis = new THREE.Vector3(1, 0, 0);
  }
  xAxis.normalize();
  const zAxis = new THREE.Vector3().crossVectors(xAxis, yAxis).normalize();
  const basis = new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis);
  grp.quaternion.setFromRotationMatrix(basis);

  // Measure actual outer half-extents directly from the 3D cross-section ring
  const cVec = new THREE.Vector3(center.x, center.y, center.z);
  const rel = new THREE.Vector3();
  let maxA = 10;
  let maxB = 10;
  for (const p of ring) {
    rel.set(p.x, p.y, p.z).sub(cVec);
    const pa = Math.abs(rel.dot(xAxis));
    const pb = Math.abs(rel.dot(zAxis));
    if (pa > maxA) maxA = pa;
    if (pb > maxB) maxB = pb;
  }

  const refSize = Math.max(maxA, maxB) * 2;
  const fThick = Math.max(8, Math.min(20, thicknessMm * 2.2));
  const isRect = shape === 'rectangular';
  const isElliptical = shape === 'elliptical' || Math.abs(maxA - maxB) > 1.5;

  if (isRect) {
    const pad = Math.max(24, refSize * 0.08);
    const s = new THREE.Shape();
    const hw = maxA + pad;
    const hh = maxB + pad;
    s.moveTo(-hw, -hh);
    s.lineTo(hw, -hh);
    s.lineTo(hw, hh);
    s.lineTo(-hw, hh);
    s.closePath();

    const hole = new THREE.Path();
    hole.moveTo(-maxA, -maxB);
    hole.lineTo(maxA, -maxB);
    hole.lineTo(maxA, maxB);
    hole.lineTo(-maxA, maxB);
    hole.closePath();
    s.holes.push(hole);

    const geo = new THREE.ExtrudeGeometry(s, { depth: fThick, bevelEnabled: false });
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, flangeMat);
    mesh.position.y = -fThick * 0.5;
    grp.add(mesh);
  } else if (isElliptical) {
    const pad = Math.max(22, refSize * 0.095);
    const rxIn = maxA;
    const ryIn = maxB;
    const rxOut = rxIn + pad;
    const ryOut = ryIn + pad;

    const s = new THREE.Shape();
    s.absellipse(0, 0, rxOut, ryOut, 0, Math.PI * 2, false, 0);
    const hole = new THREE.Path();
    hole.absellipse(0, 0, rxIn, ryIn, 0, Math.PI * 2, true, 0);
    s.holes.push(hole);

    const geo = new THREE.ExtrudeGeometry(s, {
      depth: fThick,
      curveSegments: 72,
      bevelEnabled: true,
      bevelThickness: 1.5,
      bevelSize: 1.2,
      bevelSegments: 3,
    });
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, flangeMat);
    mesh.position.y = -fThick * 0.5;
    grp.add(mesh);

    // Instanced bolts distributed around the elliptical flange collar
    const boltCount = refSize > 350 ? 12 : 8;
    const rxBolt = (rxIn + rxOut) * 0.5;
    const ryBolt = (ryIn + ryOut) * 0.5;
    const boltGeo = new THREE.CylinderGeometry(
      Math.max(4, refSize * 0.017),
      Math.max(4, refSize * 0.017),
      fThick + 8,
      6,
    );
    const bolts = new THREE.InstancedMesh(boltGeo, boltMat, boltCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < boltCount; i++) {
      const a = (i / boltCount) * Math.PI * 2;
      dummy.position.set(Math.cos(a) * rxBolt, 0, -Math.sin(a) * ryBolt);
      dummy.updateMatrix();
      bolts.setMatrixAt(i, dummy.matrix);
    }
    bolts.instanceMatrix.needsUpdate = true;
    bolts.computeBoundingSphere();
    grp.add(bolts);
  } else {
    const innerR = maxA;
    const outerR = innerR + Math.max(24, refSize * 0.11);
    const s = new THREE.Shape();
    s.absarc(0, 0, outerR, 0, Math.PI * 2, false);
    const hole = new THREE.Path();
    hole.absarc(0, 0, innerR, 0, Math.PI * 2, true);
    s.holes.push(hole);

    const geo = new THREE.ExtrudeGeometry(s, {
      depth: fThick,
      curveSegments: 64,
      bevelEnabled: true,
      bevelThickness: 1.5,
      bevelSize: 1.2,
      bevelSegments: 3,
    });
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, flangeMat);
    mesh.position.y = -fThick * 0.5;
    grp.add(mesh);

    // Instanced bolts around circular flange
    const boltCount = refSize > 350 ? 12 : 8;
    const boltR = (innerR + outerR) * 0.5;
    const boltGeo = new THREE.CylinderGeometry(
      Math.max(4, refSize * 0.018),
      Math.max(4, refSize * 0.018),
      fThick + 8,
      6,
    );
    const bolts = new THREE.InstancedMesh(boltGeo, boltMat, boltCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < boltCount; i++) {
      const a = (i / boltCount) * Math.PI * 2;
      dummy.position.set(Math.cos(a) * boltR, 0, Math.sin(a) * boltR);
      dummy.updateMatrix();
      bolts.setMatrixAt(i, dummy.matrix);
    }
    bolts.instanceMatrix.needsUpdate = true;
    bolts.computeBoundingSphere();
    grp.add(bolts);
  }

  return grp;
}

export function Viewport3D({
  config,
  result,
  lang,
  t,
  selectedGoreUid,
  onSelectGore,
  onOpen2D,
}: Viewport3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [dockOpen, setDockOpen] = useState(true);
  const [exploded, setExploded] = useState(0);
  const [wireframe, setWireframe] = useState(false);
  const [showCenterline, setShowCenterline] = useState(true);
  const [showFlanges, setShowFlanges] = useState(true);
  const [contextLost, setContextLost] = useState(false);

  const selectedGore: GoreResult | undefined =
    result.gores.find((g) => g.uid === selectedGoreUid) ?? result.gores[0];

  // Store live refs so Three.js scene updates cleanly without tearing down WebGL context
  const stateRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    renderer: THREE.WebGLRenderer;
    controls: OrbitControls;
    keyLight: THREE.DirectionalLight;
    assemblyGroup: THREE.Group;
    centerlineGroup: THREE.Group;
    flangeGroup: THREE.Group;
    floorGroup: THREE.Group;
    goreEntries: Array<{
      uid: string;
      group: THREE.Group;
      mesh: THREE.Mesh;
      baseOffset: THREE.Vector3;
      explodeDir: THREE.Vector3;
      isSelected: boolean;
    }>;
    flangeEntries: Array<{
      group: THREE.Group;
      basePos: THREE.Vector3;
      explodeDir: THREE.Vector3;
    }>;
    isSoftwareGl: boolean;
    requestRender: () => void;
    targetCamPos: THREE.Vector3 | null;
    targetControlsPos: THREE.Vector3 | null;
    explodedTarget: number;
    explodedCurrent: number;
    boundsCenter: THREE.Vector3;
    boundsRadius: number;
  } | null>(null);

  const onSelectGoreRef = useRef(onSelectGore);
  onSelectGoreRef.current = onSelectGore;

  // Initialize Three.js WebGL scene once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.32;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2.5));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth || 800, container.clientHeight || 600);
    container.appendChild(renderer.domElement);

    const onLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onLost);
    renderer.domElement.addEventListener('webglcontextrestored', onRestored);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#141b24');
    // No distance fog: zoomed-out & exploded CAD assemblies must stay brightly lit at all distances

    // Bright studio environment reflections for high-metalness sheet steel
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = 1.35;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(
      40,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      5,
      45000,
    );
    camera.position.set(1100, 780, 1250);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.maxDistance = 16000;
    controls.minDistance = 80;

    // Balanced 4-point CAD studio rig (consistent illumination even on fully exploded multi-segment ducts)
    const hemi = new THREE.HemisphereLight('#e6f0ff', '#4b5c73', 1.4);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#fff8ee', 2.35);
    keyLight.position.set(1600, 2200, 1600);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.normalBias = 0.05;
    keyLight.shadow.camera.left = -2000;
    keyLight.shadow.camera.right = 2000;
    keyLight.shadow.camera.top = 2000;
    keyLight.shadow.camera.bottom = -2000;
    keyLight.shadow.camera.near = 100;
    keyLight.shadow.camera.far = 9000;
    scene.add(keyLight);
    scene.add(keyLight.target);

    const fillLight = new THREE.DirectionalLight('#cfe2ff', 1.25);
    fillLight.position.set(-1400, 1000, 1500);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight('#9ad0ff', 1.15);
    rimLight.position.set(-1200, 1200, -1500);
    scene.add(rimLight);

    // Subtle ground grid + axes reference
    const floorGroup = new THREE.Group();
    const grid = new THREE.GridHelper(3600, 36, '#3a4d66', '#222e3f');
    grid.position.y = -4;
    if (Array.isArray(grid.material)) {
      grid.material.forEach((m) => {
        m.transparent = true;
        m.opacity = 0.72;
      });
    } else {
      grid.material.transparent = true;
      grid.material.opacity = 0.72;
    }
    floorGroup.add(grid);

    const axes = new THREE.AxesHelper(240);
    axes.position.set(-550, 2, -550);
    floorGroup.add(axes);
    scene.add(floorGroup);

    const assemblyGroup = new THREE.Group();
    const centerlineGroup = new THREE.Group();
    const flangeGroup = new THREE.Group();
    scene.add(assemblyGroup);
    scene.add(centerlineGroup);
    scene.add(flangeGroup);

    // On-demand coalesced rendering loop with software-WebGL fence pacing
    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      gl.flush();
      if (!sync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const poll = () => {
        if (disposed) {
          gl.deleteSync(sync);
          return;
        }
        const status = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 6);
        } else {
          gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 6);
    };

    const requestRender = () => {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;
        const st = stateRef.current;
        let keepAnimating = false;

        if (st) {
          // Smoothly damp exploded view separation
          const diffExp = Math.abs(st.explodedTarget - st.explodedCurrent);
          if (diffExp > 0.002 || st.explodedCurrent !== st.explodedTarget) {
            const settling = diffExp <= 0.002;
            st.explodedCurrent = settling
              ? st.explodedTarget
              : st.explodedCurrent + (st.explodedTarget - st.explodedCurrent) * (st.isSoftwareGl ? 0.5 : 0.18);
            const scale = st.boundsRadius * 0.42 * st.explodedCurrent;
            for (const entry of st.goreEntries) {
              entry.group.position.copy(entry.explodeDir).multiplyScalar(scale);
            }
            for (const f of st.flangeEntries) {
              f.group.position.copy(f.basePos).addScaledVector(f.explodeDir, scale);
            }
            const liveBox = new THREE.Box3().setFromObject(st.assemblyGroup);
            if (st.flangeEntries.length > 0) {
              liveBox.expandByObject(st.flangeGroup);
            }
            if (!liveBox.isEmpty()) {
              // Keep grid always cleanly beneath lowest exploded gore or flange
              st.floorGroup.position.y = liveBox.min.y - 12;
              if (settling) {
                const lc = new THREE.Vector3();
                const ls = new THREE.Sphere();
                liveBox.getCenter(lc);
                liveBox.getBoundingSphere(ls);
                const shExt = Math.max(1800, ls.radius * 2.6);
                st.keyLight.target.position.copy(lc);
                st.keyLight.position.set(lc.x + shExt * 0.95, lc.y + shExt * 1.25, lc.z + shExt * 0.9);
                st.keyLight.shadow.camera.left = -shExt;
                st.keyLight.shadow.camera.right = shExt;
                st.keyLight.shadow.camera.top = shExt;
                st.keyLight.shadow.camera.bottom = -shExt;
                st.keyLight.shadow.camera.far = shExt * 5;
                st.keyLight.shadow.camera.updateProjectionMatrix();
                st.controls.maxDistance = Math.max(16000, ls.radius * 12);
              }
            }
            if (!settling) {
              keepAnimating = true;
            }
          }

          // Smoothly damp camera preset transitions
          if (st.targetCamPos && st.targetControlsPos) {
            const alpha = st.isSoftwareGl ? 0.45 : 0.16;
            camera.position.lerp(st.targetCamPos, alpha);
            controls.target.lerp(st.targetControlsPos, alpha);
            if (
              camera.position.distanceTo(st.targetCamPos) < 2 &&
              controls.target.distanceTo(st.targetControlsPos) < 2
            ) {
              camera.position.copy(st.targetCamPos);
              controls.target.copy(st.targetControlsPos);
              st.targetCamPos = null;
              st.targetControlsPos = null;
            } else {
              keepAnimating = true;
            }
          }
        }

        controls.update();
        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (renderDirty || keepAnimating) {
            requestRender();
          }
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };

    // Cancel camera transitions immediately when user drags/zooms
    controls.addEventListener('start', () => {
      if (stateRef.current) {
        stateRef.current.targetCamPos = null;
        stateRef.current.targetControlsPos = null;
      }
    });
    controls.addEventListener('change', requestRender);

    // Raycast click to select gore
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;
    const onPointerDown = (ev: PointerEvent) => {
      downX = ev.clientX;
      downY = ev.clientY;
    };
    const onPointerUp = (ev: PointerEvent) => {
      if (Math.hypot(ev.clientX - downX, ev.clientY - downY) > 6) return;
      const st = stateRef.current;
      if (!st) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const meshes = st.goreEntries.map((e) => e.mesh);
      const hits = raycaster.intersectObjects(meshes, false);
      if (hits.length > 0) {
        const hitMesh = hits[0].object;
        const found = st.goreEntries.find((e) => e.mesh === hitMesh);
        if (found) {
          onSelectGoreRef.current(found.uid);
        }
      }
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    // Resize observer
    const ro = new ResizeObserver(() => {
      if (disposed) return;
      const w = Math.max(100, container.clientWidth);
      const h = Math.max(100, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    ro.observe(container);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    stateRef.current = {
      scene,
      camera,
      renderer,
      controls,
      keyLight,
      assemblyGroup,
      centerlineGroup,
      flangeGroup,
      floorGroup,
      goreEntries: [],
      flangeEntries: [],
      isSoftwareGl,
      requestRender,
      targetCamPos: null,
      targetControlsPos: null,
      explodedTarget: 0,
      explodedCurrent: 0,
      boundsCenter: new THREE.Vector3(0, 200, 0),
      boundsRadius: 450,
    };

    requestRender();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onRestored);
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      stateRef.current = null;
    };
  }, []);

  // Rebuild 3D gore meshes whenever geometry, material, wireframe, or selection changes
  useEffect(() => {
    const st = stateRef.current;
    if (!st) return;

    // Dispose old objects cleanly
    const disposeGroup = (grp: THREE.Group) => {
      grp.traverse((child) => {
        if ((child as THREE.Mesh).geometry) {
          (child as THREE.Mesh).geometry.dispose();
        }
        const m = (child as THREE.Mesh).material;
        if (m) {
          if (Array.isArray(m)) {
            m.forEach((mm) => {
              if ((mm as THREE.MeshStandardMaterial).map) {
                (mm as THREE.MeshStandardMaterial).map?.dispose();
              }
              mm.dispose();
            });
          } else {
            if ((m as THREE.MeshStandardMaterial).map) {
              (m as THREE.MeshStandardMaterial).map?.dispose();
            }
            m.dispose();
          }
        }
      });
      grp.clear();
    };

    disposeGroup(st.assemblyGroup);
    disposeGroup(st.centerlineGroup);
    disposeGroup(st.flangeGroup);
    st.goreEntries = [];
    st.flangeEntries = [];

    const matSpec = MATERIAL_SPECS[config.material.materialId];
    const metalTex = createBrushedMetalTexture(matSpec.baseColorHex, config.material.materialId === 'galvanized');
    metalTex.anisotropy = st.renderer.capabilities.getMaxAnisotropy();

    const baseMetalMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ffffff'),
      map: metalTex,
      metalness: Math.min(0.82, matSpec.metalness),
      roughness: Math.max(0.28, matSpec.roughness),
      envMapIntensity: 1.3,
      wireframe,
      side: THREE.DoubleSide,
    });

    const selectedMetalMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#f5b453'),
      metalness: 0.55,
      roughness: 0.32,
      emissive: new THREE.Color('#5a3406'),
      emissiveIntensity: 0.45,
      envMapIntensity: 1.25,
      wireframe,
      side: THREE.DoubleSide,
    });

    const flangeMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#566578'),
      metalness: 0.72,
      roughness: 0.36,
      envMapIntensity: 1.25,
    });
    const boltMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#e2e8f0'),
      metalness: 0.85,
      roughness: 0.22,
      envMapIntensity: 1.3,
    });

    const totalGores = result.gores.length;
    const midIdx = (totalGores - 1) / 2;

    result.gores.forEach((g, idx) => {
      const grp = new THREE.Group();
      const geo = buildGoreShellGeometry(
        g.geometry3D.outerRingStart,
        g.geometry3D.outerRingEnd,
        g.geometry3D.innerRingStart,
        g.geometry3D.innerRingEnd,
      );

      const isSelected = selectedGore?.uid === g.uid;
      const mesh = new THREE.Mesh(geo, isSelected ? selectedMetalMat : baseMetalMat);
      mesh.castShadow = !st.isSoftwareGl;
      mesh.receiveShadow = !st.isSoftwareGl;
      grp.add(mesh);

      // Miter seam highlights so every gore split & straight spool reads clearly
      if (!wireframe) {
        const ringColor = isSelected ? 0xf59e0b : g.role === 'SPOOL' ? 0x34d399 : 0x38bdf8;
        grp.add(buildRingLoop(g.geometry3D.outerRingStart, ringColor));
        grp.add(buildRingLoop(g.geometry3D.outerRingEnd, isSelected ? 0xf59e0b : g.role === 'SPOOL' ? 0x34d399 : 0x1e2a38));
      }

      // Compute explode direction radiating outward along gore sequence from mid-elbow
      const explodeDir = new THREE.Vector3(
        g.geometry3D.tangentIn.x + g.geometry3D.tangentOut.x,
        g.geometry3D.tangentIn.y + g.geometry3D.tangentOut.y,
        g.geometry3D.tangentIn.z + g.geometry3D.tangentOut.z,
      ).normalize();
      explodeDir.multiplyScalar((idx - midIdx) * 0.45);

      const scale = st.boundsRadius * 0.42 * st.explodedCurrent;
      grp.position.copy(explodeDir).multiplyScalar(scale);

      st.assemblyGroup.add(grp);
      st.goreEntries.push({
        uid: g.uid,
        group: grp,
        mesh,
        baseOffset: new THREE.Vector3(),
        explodeDir,
        isSelected,
      });
    });

    // Centerline routing spine
    if (result.spinePoints.length >= 2) {
      const pts = result.spinePoints.map((p) => new THREE.Vector3(p.x, p.y, p.z));
      const spineGeo = new THREE.BufferGeometry().setFromPoints(pts);
      const spineMat = new THREE.LineBasicMaterial({ color: 0xe59824, transparent: true, opacity: 0.9 });
      st.centerlineGroup.add(new THREE.Line(spineGeo, spineMat));
      st.centerlineGroup.visible = showCenterline;
    }

    // Inlet & outlet bolted flanges (move coaxially with end gores/spools when exploded)
    if (result.gores.length > 0 && st.goreEntries.length > 0) {
      const first = result.gores[0];
      const last = result.gores[result.gores.length - 1];
      const firstEntry = st.goreEntries[0];
      const lastEntry = st.goreEntries[st.goreEntries.length - 1];
      const explodeScale = st.boundsRadius * 0.42 * st.explodedCurrent;

      const inletTan = new THREE.Vector3(
        first.geometry3D.tangentIn.x,
        first.geometry3D.tangentIn.y,
        first.geometry3D.tangentIn.z,
      ).normalize();
      const inletFlange = buildFlangeGroup(
        first.geometry3D.origin,
        first.geometry3D.tangentIn,
        first.geometry3D.binormal,
        first.geometry3D.outerRingStart,
        config.material.thicknessMm,
        config.crossSection.shape,
        boltMat,
        flangeMat,
      );
      const inletBasePos = inletFlange.position.clone();
      const inletExplodeDir = firstEntry.explodeDir.clone().addScaledVector(inletTan, -0.45);
      inletFlange.position.copy(inletBasePos).addScaledVector(inletExplodeDir, explodeScale);
      st.flangeGroup.add(inletFlange);
      st.flangeEntries.push({
        group: inletFlange,
        basePos: inletBasePos,
        explodeDir: inletExplodeDir,
      });

      const lastEndCenter = last.geometry3D.outerRingEnd.reduce(
        (acc, p) => ({ x: acc.x + p.x, y: acc.y + p.y, z: acc.z + p.z }),
        { x: 0, y: 0, z: 0 },
      );
      const denom = Math.max(1, last.geometry3D.outerRingEnd.length);
      const outletTan = new THREE.Vector3(
        last.geometry3D.tangentOut.x,
        last.geometry3D.tangentOut.y,
        last.geometry3D.tangentOut.z,
      ).normalize();
      const outletFlange = buildFlangeGroup(
        { x: lastEndCenter.x / denom, y: lastEndCenter.y / denom, z: lastEndCenter.z / denom },
        last.geometry3D.tangentOut,
        last.geometry3D.binormal,
        last.geometry3D.outerRingEnd,
        config.material.thicknessMm,
        config.crossSection.shape,
        boltMat,
        flangeMat,
      );
      const outletBasePos = outletFlange.position.clone();
      const outletExplodeDir = lastEntry.explodeDir.clone().addScaledVector(outletTan, 0.45);
      outletFlange.position.copy(outletBasePos).addScaledVector(outletExplodeDir, explodeScale);
      st.flangeGroup.add(outletFlange);
      st.flangeEntries.push({
        group: outletFlange,
        basePos: outletBasePos,
        explodeDir: outletExplodeDir,
      });

      st.flangeGroup.visible = showFlanges;
    }

    // Compute bounds and reposition floor cleanly beneath bottom of assembly & flanges
    const box = new THREE.Box3().setFromObject(st.assemblyGroup);
    if (!box.isEmpty()) {
      const center = new THREE.Vector3();
      const sphere = new THREE.Sphere();
      box.getCenter(center);
      box.getBoundingSphere(sphere);
      st.boundsCenter.copy(center);
      st.boundsRadius = Math.max(180, sphere.radius);
      const floorBox = box.clone();
      if (st.flangeEntries.length > 0) {
        floorBox.expandByObject(st.flangeGroup);
      }
      st.floorGroup.position.y = floorBox.min.y - 12;
      st.controls.maxDistance = Math.max(16000, sphere.radius * 12);

      // Keep shadow frustum centered & wide enough even when exploded far apart
      const shExt = Math.max(1800, sphere.radius * 2.6);
      st.keyLight.target.position.copy(center);
      st.keyLight.position.set(center.x + shExt * 0.95, center.y + shExt * 1.25, center.z + shExt * 0.9);
      st.keyLight.shadow.camera.left = -shExt;
      st.keyLight.shadow.camera.right = shExt;
      st.keyLight.shadow.camera.top = shExt;
      st.keyLight.shadow.camera.bottom = -shExt;
      st.keyLight.shadow.camera.far = shExt * 5;
      st.keyLight.shadow.camera.updateProjectionMatrix();

      // Auto-frame camera smoothly on first build or major radius change
      if (st.controls.target.lengthSq() < 1) {
        const dist = st.boundsRadius * 2.55;
        st.camera.position.set(center.x + dist * 0.72, center.y + dist * 0.45, center.z + dist * 0.78);
        st.controls.target.copy(center);
        st.controls.update();
      }
    }

    st.requestRender();
  }, [config, result, wireframe, selectedGore?.uid]);

  // Update exploded target smoothly
  useEffect(() => {
    const st = stateRef.current;
    if (!st) return;
    st.explodedTarget = exploded;
    st.requestRender();
  }, [exploded]);

  // Toggle visibility without rebuilding meshes
  useEffect(() => {
    const st = stateRef.current;
    if (!st) return;
    st.centerlineGroup.visible = showCenterline;
    st.flangeGroup.visible = showFlanges;
    st.requestRender();
  }, [showCenterline, showFlanges]);

  // Keyboard shortcut 'H' to hide/show bottom control dock
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      if (e.key.toLowerCase() === 'h') {
        setDockOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const moveCamera = (preset: CamPreset) => {
    const st = stateRef.current;
    if (!st) return;
    const liveBox = new THREE.Box3().setFromObject(st.assemblyGroup);
    if (st.flangeGroup.visible) liveBox.expandByObject(st.flangeGroup);
    const c = new THREE.Vector3();
    let rad = st.boundsRadius;
    if (!liveBox.isEmpty()) {
      const ls = new THREE.Sphere();
      liveBox.getCenter(c);
      liveBox.getBoundingSphere(ls);
      rad = Math.max(180, ls.radius);
    } else {
      c.copy(st.boundsCenter);
    }
    const d = rad * (preset === 'fit' ? 2.75 : 2.5);
    let offset = new THREE.Vector3(d * 0.72, d * 0.45, d * 0.78);
    if (preset === 'front') offset = new THREE.Vector3(0, d * 0.08, d);
    if (preset === 'top') offset = new THREE.Vector3(0, d * 1.15, d * 0.08);
    if (preset === 'side') offset = new THREE.Vector3(d, d * 0.08, 0);
    st.targetControlsPos = c.clone();
    st.targetCamPos = c.clone().add(offset);
    st.requestRender();
  };

  return (
    <div className="relative flex-1 w-full h-full overflow-hidden bg-[#0e1319] select-none">
      {/* Isolated WebGL canvas mount — zero React siblings inside */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {contextLost && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#0e1319]/90 p-6">
          <div className="max-w-sm border border-[#253040] bg-[#131922] p-5 text-center rounded-md">
            <AlertTriangle className="mx-auto mb-2 h-6 w-6 text-[#f59e0b]" />
            <p className="text-sm text-[#e6edf5]">
              {lang === 'ar'
                ? 'تم فقد سياق الرسومات ثلاثية الأبعاد مؤقتاً — يمكنك المتابعة عبر تبويب التفريد 2D.'
                : 'WebGL context was temporarily lost — you can continue in the 2D Flat Pattern view.'}
            </p>
          </div>
        </div>
      )}

      {/* Minimal Top-Start Info Overlay (unboxed typography, zero pill clutter) */}
      <div className="pointer-events-none absolute top-4 start-4 z-10 max-w-md space-y-1">
        <div className="flex flex-wrap items-center gap-x-2 text-xs text-[#8b9bb0]">
          <span className="font-semibold text-[#e6edf5] ltr-num">{config.jobId}</span>
          <span aria-hidden="true">·</span>
          <span className="ltr-num">
            {result.bom.totalSegments}E / {result.bom.totalPieces}G
          </span>
          <span aria-hidden="true">·</span>
          <span className="ltr-num">
            Dn {result.bom.effectiveNeutralDiaMm.toFixed(1)} {t.mm}
          </span>
          <span aria-hidden="true">·</span>
          <span className="ltr-num">
            CLR {result.bom.effectiveClrMm.toFixed(0)} {t.mm} ({result.bom.effectiveRdRatio.toFixed(2)}D)
          </span>
        </div>

        {selectedGore && (
          <div className="pointer-events-auto flex items-center gap-3 pt-1">
            <span className="font-mono text-xs text-[#e59824] ltr-num">
              {selectedGore.partCode}
            </span>
            <span className="text-xs text-[#8b9bb0] ltr-num">
              {selectedGore.includedAngleDeg.toFixed(1)}° · C={selectedGore.circumferenceMm.toFixed(1)} {t.mm}
            </span>
            <button
              onClick={() => onOpen2D(selectedGore.uid)}
              className="text-xs font-medium text-[#38bdf8] hover:text-[#7dd3fc] underline underline-offset-4 transition-colors cursor-pointer"
            >
              {lang === 'ar' ? 'فتح التفريد 2D' : 'Open 2D Pattern'}
            </button>
          </div>
        )}
      </div>

      {/* Warning banner if transition/reducer requires Inventor/SolidWorks verification */}
      {result.bom.requiresCadVerification && (
        <div className="absolute top-4 end-4 z-10 max-w-xs border border-[#f59e0b]/50 bg-[#1c1810]/95 px-3 py-2 rounded-md">
          <div className="flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 text-[#f59e0b] shrink-0 mt-0.5" />
            <p className="text-xs leading-relaxed text-[#fde68a]">
              {t.reducerWarningBanner}
            </p>
          </div>
        </div>
      )}

      {/* Collapsible Unified Bottom Control Dock (Zero backdrop-blur over WebGL) */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-10 flex flex-col items-center w-[min(900px,95vw)] pointer-events-none">
        <button
          onClick={() => setDockOpen((v) => !v)}
          className="pointer-events-auto mb-1.5 flex items-center gap-1.5 px-3 py-1 rounded-md border border-[#253040] bg-[#131922]/95 text-[11px] font-medium text-[#cbd5e1] hover:text-white hover:border-[#38495f] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {dockOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
          <span>{dockOpen ? t.hideControls : t.showControls}</span>
        </button>

        {dockOpen && (
          <div className="pointer-events-auto w-full border border-[#253040] bg-[#131922]/95 rounded-md px-3 py-2.5 flex flex-wrap items-center justify-between gap-3">
            {/* Camera presets */}
            <div className="flex items-center gap-1 bg-[#0b0f14] p-0.5 rounded-md border border-[#253040]">
              {(['iso', 'front', 'top', 'side', 'fit'] as CamPreset[]).map((cam) => (
                <button
                  key={cam}
                  onClick={() => moveCamera(cam)}
                  className="px-2.5 py-1 text-[11px] font-medium text-[#cbd5e1] hover:bg-[#1a222d] hover:text-white rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1"
                >
                  {cam === 'fit' ? <Maximize2 className="h-3 w-3" /> : null}
                  {cam === 'iso'
                    ? t.camIso
                    : cam === 'front'
                      ? t.camFront
                      : cam === 'top'
                        ? t.camTop
                        : cam === 'side'
                          ? t.camSide
                          : t.camFit}
                </button>
              ))}
            </div>

            {/* Exploded slider */}
            <div className="flex items-center gap-2.5 min-w-[175px]">
              <label className="text-[11px] text-[#8b9bb0] whitespace-nowrap shrink-0">
                {t.exploded}
              </label>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={exploded}
                onChange={(e) => setExploded(Number(e.target.value))}
                className="w-24 accent-[#e59824] cursor-pointer"
              />
              <span className="font-mono text-[11px] text-[#cbd5e1] w-8 text-end ltr-num">
                {Math.round(exploded * 100)}%
              </span>
            </div>

            {/* Visual toggles */}
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setWireframe((v) => !v)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1 ${
                  wireframe
                    ? 'border-[#e59824] bg-[#e59824]/15 text-[#fcd34d]'
                    : 'border-[#253040] bg-[#1a222d] text-[#cbd5e1] hover:text-white'
                }`}
              >
                <Layers className="h-3 w-3" />
                {t.wireframe}
              </button>
              <button
                onClick={() => setShowCenterline((v) => !v)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1 ${
                  showCenterline
                    ? 'border-[#e59824] bg-[#e59824]/15 text-[#fcd34d]'
                    : 'border-[#253040] bg-[#1a222d] text-[#cbd5e1] hover:text-white'
                }`}
              >
                <Crosshair className="h-3 w-3" />
                {t.showCenterline}
              </button>
              <button
                onClick={() => setShowFlanges((v) => !v)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1 ${
                  showFlanges
                    ? 'border-[#e59824] bg-[#e59824]/15 text-[#fcd34d]'
                    : 'border-[#253040] bg-[#1a222d] text-[#cbd5e1] hover:text-white'
                }`}
              >
                <Eye className="h-3 w-3" />
                {t.showFlanges}
              </button>
              <button
                onClick={() => {
                  setExploded(0);
                  moveCamera('iso');
                }}
                title={t.resetView}
                className="p-1.5 rounded border border-[#253040] bg-[#1a222d] text-[#8b9bb0] hover:text-white transition-colors cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

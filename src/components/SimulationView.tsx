import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  Flame,
  Maximize2,
  Pause,
  Play,
  RotateCcw,
  Wrench,
} from 'lucide-react';
import { MATERIAL_SPECS } from '../data/materials';
import type { Translations } from '../data/i18n';
import {
  buildRigidGoreShell,
  buildRollingMachine,
  buildRollingSheetGeometry,
  buildWeldBeadMesh,
  buildWeldTorch,
  createSimMetalTexture,
  type RollingMachineRig,
} from '../engine/simSceneBuilders';
import type { ComputedElbowResult, GoreResult, JobConfig, Language, Point3D } from '../types/duct';

type SimMode = 'rolling' | 'bend_weld';
type CamPreset = 'iso' | 'front' | 'top' | 'side' | 'fit';

interface SimulationViewProps {
  config: JobConfig;
  result: ComputedElbowResult;
  lang: Language;
  t: Translations;
  selectedGoreUid: string | null;
  onSelectGore: (uid: string) => void;
}

const STRIP_KEY = '__connected_strip__';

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

function disposeObjectTree(obj: THREE.Object3D) {
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh | THREE.Line | THREE.Points;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        const std = m as THREE.MeshStandardMaterial;
        if (std.map) std.map.dispose();
        m.dispose();
      }
    }
  });
}

interface SeamPath {
  points: Point3D[];
  lengthMm: number;
  center: Point3D;
  kind: 'longitudinal' | 'miter';
}

function polylineLength(pts: Point3D[]): number {
  let len = 0;
  for (let i = 1; i < pts.length; i++) {
    len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y, pts[i].z - pts[i - 1].z);
  }
  return len;
}

function samplePolylineAt(pts: Point3D[], dist: number): { point: Point3D; partial: Point3D[] } {
  if (pts.length === 0) return { point: { x: 0, y: 0, z: 0 }, partial: [] };
  if (pts.length === 1 || dist <= 0) return { point: pts[0], partial: [pts[0]] };
  const partial: Point3D[] = [pts[0]];
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const seg = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    if (acc + seg >= dist && seg > 1e-6) {
      const f = (dist - acc) / seg;
      const p = {
        x: a.x + (b.x - a.x) * f,
        y: a.y + (b.y - a.y) * f,
        z: a.z + (b.z - a.z) * f,
      };
      partial.push(p);
      return { point: p, partial };
    }
    acc += seg;
    partial.push(b);
  }
  return { point: pts[pts.length - 1], partial };
}

function buildGoreBasisMatrix(gore: GoreResult): THREE.Matrix4 {
  const startC = gore.geometry3D.origin;
  const endRing = gore.geometry3D.outerRingEnd;
  const endC = endRing.reduce(
    (acc, p) => ({ x: acc.x + p.x / endRing.length, y: acc.y + p.y / endRing.length, z: acc.z + p.z / endRing.length }),
    { x: 0, y: 0, z: 0 },
  );
  const zAxis = new THREE.Vector3(endC.x - startC.x, endC.y - startC.y, endC.z - startC.z);
  if (zAxis.lengthSq() < 1e-4) {
    zAxis.set(gore.geometry3D.tangentIn.x, gore.geometry3D.tangentIn.y, gore.geometry3D.tangentIn.z);
  }
  zAxis.normalize();

  const xAxis = new THREE.Vector3(
    gore.geometry3D.normalBend.x,
    gore.geometry3D.normalBend.y,
    gore.geometry3D.normalBend.z,
  );
  // Gram-Schmidt orthogonalize xAxis against zAxis
  xAxis.addScaledVector(zAxis, -xAxis.dot(zAxis));
  if (xAxis.lengthSq() < 1e-4) {
    const up = Math.abs(zAxis.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    xAxis.crossVectors(up, zAxis);
  }
  xAxis.normalize();
  const yAxis = new THREE.Vector3().crossVectors(zAxis, xAxis).normalize();
  return new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis);
}

interface RollingPieceEntry {
  gore: GoreResult;
  mesh: THREE.Mesh;
  leftLine: THREE.Line;
  rightLine: THREE.Line;
  zOffset: number;
}

interface BendWeldEntry {
  gore: GoreResult;
  rigidMesh: THREE.Mesh;
  formGroup: THREE.Group;
  formMesh: THREE.Mesh;
  midCenter: THREE.Vector3;
  explodeDir: THREE.Vector3;
  basisMatrix: THREE.Matrix4;
  lastFormKey: number;
}

interface SceneController {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  floorGroup: THREE.Group;
  keyLight: THREE.DirectionalLight;
  rootGroup: THREE.Group;
  isSoftwareGl: boolean;
  // Rolling mode state
  rollRig: RollingMachineRig | null;
  rollEntries: RollingPieceEntry[];
  rollTabBars: THREE.Mesh[];
  lastRollKey: number;
  // Bend & weld mode state
  bwEntries: BendWeldEntry[];
  seams: SeamPath[];
  totalSeamLen: number;
  torch: { group: THREE.Group; arcCore: THREE.Mesh; arcLight: THREE.PointLight } | null;
  completedBeads: Array<THREE.Mesh | null>;
  activeBeadGroup: THREE.Group | null;
  tackDots: THREE.Mesh[];
  sparkPoints: THREE.Points | null;
  sparkPositions: Float32Array;
  sparkVelocities: Float32Array;
  sparkAges: Float32Array;
  lastActiveSeamIdx: number;
  lastWeldKey: number;
  // Shared metal material & texture
  metalMat: THREE.MeshStandardMaterial | null;
  metalTex: THREE.CanvasTexture | null;
  // Bounds / camera targets
  boundsRadius: number;
  boundsCenter: THREE.Vector3;
  targetCamPos: THREE.Vector3 | null;
  targetControlsPos: THREE.Vector3 | null;
  // Live playback values mirrored from React state
  progress: number;
  playing: boolean;
  speed: number;
  mode: SimMode;
}

export function SimulationView({
  config,
  result,
  lang,
  t,
  selectedGoreUid,
  onSelectGore,
}: SimulationViewProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const ctrlRef = useRef<SceneController | null>(null);
  const applyProgressRef = useRef<((p: number) => void) | null>(null);
  const kickLoopRef = useRef<(() => void) | null>(null);
  const moveCameraRef = useRef<((preset: CamPreset) => void) | null>(null);

  const [mode, setMode] = useState<SimMode>('rolling');
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState<number>(1);
  const [progress, setProgress] = useState(0);
  const [pieceKey, setPieceKey] = useState<string>(
    config.dxf.connectWithTabs ? STRIP_KEY : selectedGoreUid || result.gores[0]?.uid || STRIP_KEY,
  );

  const progressRef = useRef(0);
  const playingRef = useRef(true);
  const speedRef = useRef(1);
  const modeRef = useRef<SimMode>('rolling');

  // Keep pieceKey valid when gores list changes
  useEffect(() => {
    if (pieceKey === STRIP_KEY) return;
    if (!result.gores.some((g) => g.uid === pieceKey)) {
      if (selectedGoreUid && result.gores.some((g) => g.uid === selectedGoreUid)) {
        setPieceKey(selectedGoreUid);
      } else if (result.gores[0]) {
        setPieceKey(result.gores[0].uid);
      } else {
        setPieceKey(STRIP_KEY);
      }
    }
  }, [pieceKey, result.gores, selectedGoreUid]);

  // Sync mode/playing/speed refs to Three.js controller
  useEffect(() => {
    playingRef.current = playing;
    if (ctrlRef.current) ctrlRef.current.playing = playing;
    if (playing) kickLoopRef.current?.();
  }, [playing]);

  useEffect(() => {
    speedRef.current = speed;
    if (ctrlRef.current) ctrlRef.current.speed = speed;
  }, [speed]);

  useEffect(() => {
    modeRef.current = mode;
    if (ctrlRef.current) ctrlRef.current.mode = mode;
  }, [mode]);

  // Compute seams & metadata for badges
  const seamStats = useMemo(() => {
    let totalLen = 0;
    const gores = result.gores;
    for (let i = 0; i < gores.length; i++) {
      const g = gores[i];
      if (g.geometry3D.outerRingStart.length > 0 && g.geometry3D.outerRingEnd.length > 0) {
        const a = g.geometry3D.outerRingStart[0];
        const b = g.geometry3D.outerRingEnd[0];
        totalLen += Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
      }
      if (i < gores.length - 1) {
        const ring = g.geometry3D.outerRingEnd;
        totalLen += polylineLength([...ring, ring[0]]);
      }
    }
    return { totalWeldM: totalLen / 1000 };
  }, [result.gores]);

  const activeRollGore = useMemo(() => {
    if (pieceKey === STRIP_KEY) return result.gores[0] ?? null;
    return result.gores.find((g) => g.uid === pieceKey) ?? result.gores[0] ?? null;
  }, [pieceKey, result.gores]);

  const estRollPasses = useMemo(() => {
    const thk = config.material.thicknessMm;
    if (config.crossSection.shape === 'rectangular') return 4;
    if (thk >= 6) return 6;
    if (thk >= 3) return 4;
    if (thk >= 1.5) return 3;
    return 2;
  }, [config.crossSection.shape, config.material.thicknessMm]);

  const dOverT = useMemo(() => {
    const d = activeRollGore?.neutralDiameterMm ?? config.crossSection.diameterMm;
    return d / Math.max(0.2, config.material.thicknessMm);
  }, [activeRollGore, config.crossSection.diameterMm, config.material.thicknessMm]);

  // Stage label & badge dot color
  const stageInfo = useMemo(() => {
    if (mode === 'rolling') {
      if (progress < 0.06) return { label: t.simStageFlat, dot: 'bg-[#38bdf8]' };
      if (progress < 0.96) return { label: t.simStageRolling, dot: 'bg-[#e59824]' };
      return { label: t.simStageClosed, dot: 'bg-[#22c55e]' };
    }
    if (progress < 0.38) return { label: t.simStageBending, dot: 'bg-[#38bdf8]' };
    if (progress < 0.62) return { label: t.simStageFitup, dot: 'bg-[#f59e0b]' };
    if (progress < 0.98) return { label: t.simStageWelding, dot: 'bg-[#fb7185]' };
    return { label: t.simStageDone, dot: 'bg-[#22c55e]' };
  }, [mode, progress, t]);

  // Initialize persistent Three.js renderer / studio lighting / controls
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const isSoftwareGl = detectSoftwareGl();

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#141b24');

    const width = Math.max(100, mount.clientWidth);
    const height = Math.max(100, mount.clientHeight);
    const camera = new THREE.PerspectiveCamera(36, width / height, 2, 30000);
    camera.position.set(1100, 760, 1250);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2.5));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.3;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    mount.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 1.35;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 80;
    controls.maxDistance = 18000;

    // 4-point CAD studio lighting rig (matches Viewport3D — zero fog!)
    const hemi = new THREE.HemisphereLight('#e9f2ff', '#4b5b70', 1.45);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#fff8ee', 2.35);
    keyLight.position.set(1600, 2200, 1600);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.normalBias = 0.05;
    keyLight.shadow.camera.left = -2200;
    keyLight.shadow.camera.right = 2200;
    keyLight.shadow.camera.top = 2200;
    keyLight.shadow.camera.bottom = -2200;
    keyLight.shadow.camera.near = 100;
    keyLight.shadow.camera.far = 10000;
    scene.add(keyLight);
    scene.add(keyLight.target);

    const fillLight = new THREE.DirectionalLight('#cfe2ff', 1.25);
    fillLight.position.set(-1400, 1000, 1500);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight('#9ad0ff', 1.15);
    rimLight.position.set(-1200, 1200, -1500);
    scene.add(rimLight);

    // Subtle ground grid
    const floorGroup = new THREE.Group();
    const grid = new THREE.GridHelper(3800, 38, '#3a4d66', '#222e3f');
    grid.position.y = -2;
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
    scene.add(floorGroup);

    const rootGroup = new THREE.Group();
    scene.add(rootGroup);

    const ctrl: SceneController = {
      scene,
      camera,
      controls,
      floorGroup,
      keyLight,
      rootGroup,
      isSoftwareGl,
      rollRig: null,
      rollEntries: [],
      rollTabBars: [],
      lastRollKey: -1,
      bwEntries: [],
      seams: [],
      totalSeamLen: 0,
      torch: null,
      completedBeads: [],
      activeBeadGroup: null,
      tackDots: [],
      sparkPoints: null,
      sparkPositions: new Float32Array(0),
      sparkVelocities: new Float32Array(0),
      sparkAges: new Float32Array(0),
      lastActiveSeamIdx: -1,
      lastWeldKey: -1,
      metalMat: null,
      metalTex: null,
      boundsRadius: 600,
      boundsCenter: new THREE.Vector3(0, 200, 0),
      targetCamPos: null,
      targetControlsPos: null,
      progress: progressRef.current,
      playing: playingRef.current,
      speed: speedRef.current,
      mode: modeRef.current,
    };
    ctrlRef.current = ctrl;

    let frameId = 0;
    let disposed = false;
    let renderBusy = false;
    let renderDirty = false;
    let lastTime = performance.now();
    let lastReactSync = 0;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      gl.flush();
      if (!sync) {
        frameId = window.setTimeout(cb, 70);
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
          frameId = window.setTimeout(cb, 70);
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
      frameId = requestAnimationFrame((now) => {
        if (disposed) return;
        renderDirty = false;
        const dt = Math.min(0.08, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;

        let keepGoing = false;

        // Advance simulation timeline when playing
        if (ctrl.playing) {
          const durationSec = ctrl.mode === 'rolling' ? 9.5 : 15.0;
          let nextP = ctrl.progress + (dt * ctrl.speed) / durationSec;
          if (nextP >= 1) {
            nextP = 1;
            ctrl.playing = false;
            playingRef.current = false;
            setPlaying(false);
          }
          ctrl.progress = nextP;
          progressRef.current = nextP;
          applyProgressRef.current?.(nextP);
          if (now - lastReactSync > 55 || nextP >= 1) {
            lastReactSync = now;
            setProgress(nextP);
          }
          if (ctrl.playing) keepGoing = true;
        }

        // Smooth spark update during welding phase
        if (ctrl.mode === 'bend_weld' && ctrl.sparkPoints && ctrl.torch?.group.visible) {
          const posAttr = ctrl.sparkPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
          const tip = ctrl.torch.group.position;
          const count = ctrl.sparkAges.length;
          for (let i = 0; i < count; i++) {
            ctrl.sparkAges[i] += dt * (ctrl.playing ? 1.8 : 0.4);
            if (ctrl.sparkAges[i] >= 1) {
              ctrl.sparkAges[i] = Math.random() * 0.25;
              ctrl.sparkPositions[i * 3] = tip.x;
              ctrl.sparkPositions[i * 3 + 1] = tip.y;
              ctrl.sparkPositions[i * 3 + 2] = tip.z;
              ctrl.sparkVelocities[i * 3] = (Math.random() - 0.5) * 320;
              ctrl.sparkVelocities[i * 3 + 1] = 80 + Math.random() * 240;
              ctrl.sparkVelocities[i * 3 + 2] = (Math.random() - 0.5) * 320;
            } else {
              ctrl.sparkPositions[i * 3] += ctrl.sparkVelocities[i * 3] * dt;
              ctrl.sparkPositions[i * 3 + 1] += ctrl.sparkVelocities[i * 3 + 1] * dt;
              ctrl.sparkPositions[i * 3 + 2] += ctrl.sparkVelocities[i * 3 + 2] * dt;
              ctrl.sparkVelocities[i * 3 + 1] -= 520 * dt;
            }
          }
          posAttr.needsUpdate = true;
          if (ctrl.playing) keepGoing = true;
        }

        // Smooth camera preset damping
        if (ctrl.targetCamPos && ctrl.targetControlsPos) {
          const alpha = isSoftwareGl ? 0.45 : 0.16;
          camera.position.lerp(ctrl.targetCamPos, alpha);
          controls.target.lerp(ctrl.targetControlsPos, alpha);
          if (
            camera.position.distanceTo(ctrl.targetCamPos) < 2 &&
            controls.target.distanceTo(ctrl.targetControlsPos) < 2
          ) {
            camera.position.copy(ctrl.targetCamPos);
            controls.target.copy(ctrl.targetControlsPos);
            ctrl.targetCamPos = null;
            ctrl.targetControlsPos = null;
          } else {
            keepGoing = true;
          }
        }

        controls.update();
        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (renderDirty || keepGoing) {
            requestRender();
          }
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };

    kickLoopRef.current = requestRender;

    controls.addEventListener('start', () => {
      ctrl.targetCamPos = null;
      ctrl.targetControlsPos = null;
    });
    controls.addEventListener('change', requestRender);

    moveCameraRef.current = (preset: CamPreset) => {
      const box = new THREE.Box3().setFromObject(ctrl.rootGroup);
      const center = new THREE.Vector3();
      const sphere = new THREE.Sphere();
      if (!box.isEmpty()) {
        box.getCenter(center);
        box.getBoundingSphere(sphere);
      } else {
        center.copy(ctrl.boundsCenter);
        sphere.radius = ctrl.boundsRadius;
      }
      const r = Math.max(220, sphere.radius);
      const dist = r * 2.45;
      controls.maxDistance = Math.max(18000, r * 12);

      if (preset === 'iso' || preset === 'fit') {
        ctrl.targetCamPos = new THREE.Vector3(center.x + dist * 0.72, center.y + dist * 0.56, center.z + dist * 0.76);
      } else if (preset === 'front') {
        ctrl.targetCamPos = new THREE.Vector3(center.x, center.y + r * 0.12, center.z + dist * 1.05);
      } else if (preset === 'side') {
        ctrl.targetCamPos = new THREE.Vector3(center.x + dist * 1.05, center.y + r * 0.12, center.z);
      } else if (preset === 'top') {
        ctrl.targetCamPos = new THREE.Vector3(center.x + 1, center.y + dist * 1.15, center.z + 1);
      }
      ctrl.targetControlsPos = center.clone();
      requestRender();
    };

    const ro = new ResizeObserver(() => {
      if (disposed || !mount) return;
      const w = Math.max(100, mount.clientWidth);
      const h = Math.max(100, mount.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    ro.observe(mount);

    return () => {
      disposed = true;
      ro.disconnect();
      window.clearTimeout(frameId);
      cancelAnimationFrame(frameId);
      controls.dispose();
      disposeObjectTree(rootGroup);
      pmrem.dispose();
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
      ctrlRef.current = null;
    };
  }, []);

  // Build active mode scene whenever mode, geometry, material, or selected rolling piece changes
  useEffect(() => {
    const ctrl = ctrlRef.current;
    if (!ctrl) return;

    // Clean previous mode meshes cleanly
    while (ctrl.rootGroup.children.length > 0) {
      const ch = ctrl.rootGroup.children[0];
      ctrl.rootGroup.remove(ch);
      disposeObjectTree(ch);
    }
    if (ctrl.metalTex) {
      ctrl.metalTex.dispose();
      ctrl.metalTex = null;
    }
    if (ctrl.metalMat) {
      ctrl.metalMat.dispose();
      ctrl.metalMat = null;
    }
    ctrl.rollRig = null;
    ctrl.rollEntries = [];
    ctrl.rollTabBars = [];
    ctrl.lastRollKey = -1;
    ctrl.bwEntries = [];
    ctrl.seams = [];
    ctrl.totalSeamLen = 0;
    ctrl.torch = null;
    ctrl.completedBeads = [];
    ctrl.activeBeadGroup = null;
    ctrl.tackDots = [];
    ctrl.sparkPoints = null;
    ctrl.lastActiveSeamIdx = -1;
    ctrl.lastWeldKey = -1;

    const spec = MATERIAL_SPECS[config.material.materialId];
    const tex = createSimMetalTexture(spec.baseColorHex, config.material.materialId === 'galvanized');
    const metalMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: tex,
      metalness: Math.min(0.86, spec.metalness * 0.92),
      roughness: Math.max(0.28, spec.roughness),
      envMapIntensity: 1.35,
      side: THREE.DoubleSide,
    });
    ctrl.metalTex = tex;
    ctrl.metalMat = metalMat;

    const shape = config.crossSection.shape;
    const rectW = config.crossSection.rectWidthMm;
    const rectH = config.crossSection.rectHeightMm;
    const thk = config.material.thicknessMm;
    const elMinor = config.crossSection.ellipseMinorMm;
    const elMajor = config.crossSection.ellipseMajorMm;

    if (mode === 'rolling') {
      const targetGores =
        pieceKey === STRIP_KEY
          ? result.gores
          : [result.gores.find((g) => g.uid === pieceKey) ?? result.gores[0]].filter(Boolean);
      if (targetGores.length === 0) return;

      const gapMm = pieceKey === STRIP_KEY ? Math.max(2, config.dxf.tabGapMm ?? 4) : 0;
      const totalZ =
        targetGores.reduce((sum, g) => sum + Math.max(40, g.flatHeightMaxMm), 0) +
        gapMm * Math.max(0, targetGores.length - 1);
      const maxDia = Math.max(...targetGores.map((g) => Math.max(g.neutralDiameterMm, rectW, rectH, elMajor)));

      const rig = buildRollingMachine(totalZ, maxDia, thk);
      ctrl.rootGroup.add(rig.group);
      ctrl.rollRig = rig;

      // Lay pieces sequentially along Z centered at 0
      let zCursor = -totalZ * 0.5;
      const tabMat = new THREE.MeshStandardMaterial({
        color: '#e59824',
        emissive: '#a16207',
        emissiveIntensity: 0.45,
        metalness: 0.55,
        roughness: 0.4,
      });

      for (let i = 0; i < targetGores.length; i++) {
        const g = targetGores[i];
        const h = Math.max(40, g.flatHeightMaxMm);
        const zCenter = zCursor + h * 0.5;

        const initGeo = buildRollingSheetGeometry(g, shape, rectW, rectH, 0, thk, elMinor, elMajor);
        const mesh = new THREE.Mesh(initGeo.geometry, metalMat);
        mesh.position.set(0, rig.workpieceY, zCenter);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        ctrl.rootGroup.add(mesh);

        const edgeMatL = new THREE.LineBasicMaterial({ color: '#38bdf8' });
        const edgeMatR = new THREE.LineBasicMaterial({ color: '#38bdf8' });
        const leftLine = new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(initGeo.leftEdge.map((p) => new THREE.Vector3(p.x, p.y, p.z))),
          edgeMatL,
        );
        const rightLine = new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(initGeo.rightEdge.map((p) => new THREE.Vector3(p.x, p.y, p.z))),
          edgeMatR,
        );
        leftLine.position.copy(mesh.position);
        rightLine.position.copy(mesh.position);
        ctrl.rootGroup.add(leftLine);
        ctrl.rootGroup.add(rightLine);

        ctrl.rollEntries.push({ gore: g, mesh, leftLine, rightLine, zOffset: zCenter });

        // Connecting tab bridge between adjacent pieces in 1-piece strip mode
        if (pieceKey === STRIP_KEY && i < targetGores.length - 1) {
          const tabW = config.dxf.tabFullLine ? Math.min(g.circumferenceMm * 0.6, maxDia * 0.9) : Math.max(12, config.dxf.tabWidthMm ?? 5);
          const tabGeo = new THREE.BoxGeometry(tabW, Math.max(3, thk * 1.4), gapMm + 8);
          const tabMesh = new THREE.Mesh(tabGeo, tabMat);
          tabMesh.position.set(0, rig.workpieceY, zCursor + h + gapMm * 0.5);
          ctrl.rootGroup.add(tabMesh);
          ctrl.rollTabBars.push(tabMesh);
        }

        zCursor += h + gapMm;
      }

      ctrl.floorGroup.position.y = -2;
    } else {
      // Bending & Welding 3-phase mode
      const gores = result.gores;
      if (gores.length === 0) return;

      // Compute overall assembly centroid so explode vectors fan radially outward
      const allBox = new THREE.Box3();
      for (const g of gores) {
        const geo = buildRigidGoreShell(g);
        geo.computeBoundingBox();
        if (geo.boundingBox) allBox.union(geo.boundingBox);
        geo.dispose();
      }
      const assemblyCenter = new THREE.Vector3();
      const assemblySphere = new THREE.Sphere();
      allBox.getCenter(assemblyCenter);
      allBox.getBoundingSphere(assemblySphere);
      const maxSpan = Math.max(240, assemblySphere.radius);

      for (let i = 0; i < gores.length; i++) {
        const g = gores[i];
        const rigidGeo = buildRigidGoreShell(g);
        const rigidMesh = new THREE.Mesh(rigidGeo, metalMat);
        rigidMesh.castShadow = true;
        rigidMesh.receiveShadow = true;
        rigidMesh.visible = false;
        ctrl.rootGroup.add(rigidMesh);

        const mid = new THREE.Vector3(g.geometry3D.midCenter.x, g.geometry3D.midCenter.y, g.geometry3D.midCenter.z);
        const dir = mid.clone().sub(assemblyCenter);
        if (dir.lengthSq() < 1e-2) {
          dir.set(i - (gores.length - 1) * 0.5, 0.3, 0);
        }
        dir.normalize();
        // Push each piece gently upward as well so staging stays above floor
        dir.y = Math.max(dir.y, -0.15);
        dir.normalize();

        const basisMatrix = buildGoreBasisMatrix(g);
        const formGroup = new THREE.Group();
        formGroup.setRotationFromMatrix(basisMatrix);

        const formInit = buildRollingSheetGeometry(g, shape, rectW, rectH, 0, thk, elMinor, elMajor);
        const formMesh = new THREE.Mesh(formInit.geometry, metalMat);
        formMesh.position.set(0, -g.neutralDiameterMm * 0.5, 0);
        formMesh.castShadow = true;
        formMesh.receiveShadow = true;
        formGroup.add(formMesh);
        ctrl.rootGroup.add(formGroup);

        ctrl.bwEntries.push({
          gore: g,
          rigidMesh,
          formGroup,
          formMesh,
          midCenter: mid,
          explodeDir: dir.multiplyScalar(maxSpan * 0.65),
          basisMatrix,
          lastFormKey: 0,
        });
      }

      // Build exact real seam paths for Phase 3 welding
      const seams: SeamPath[] = [];
      let totalSeamLen = 0;
      for (let i = 0; i < gores.length; i++) {
        const g = gores[i];
        const rs = g.geometry3D.outerRingStart;
        const re = g.geometry3D.outerRingEnd;
        if (rs.length > 0 && re.length > 0) {
          const pts = [rs[0], re[0]];
          const len = polylineLength(pts);
          if (len > 1) {
            seams.push({ points: pts, lengthMm: len, center: g.geometry3D.midCenter, kind: 'longitudinal' });
            totalSeamLen += len;
          }
        }
        if (i < gores.length - 1 && re.length > 2) {
          const pts = [...re, re[0]];
          const len = polylineLength(pts);
          if (len > 1) {
            seams.push({ points: pts, lengthMm: len, center: g.geometry3D.midCenter, kind: 'miter' });
            totalSeamLen += len;
          }
        }
      }
      ctrl.seams = seams;
      ctrl.totalSeamLen = Math.max(1, totalSeamLen);

      // Tack-weld amber spheres displayed briefly upon fit-up completion
      const tackGeo = new THREE.SphereGeometry(Math.max(4, thk * 2.2), 12, 12);
      const tackMat = new THREE.MeshBasicMaterial({ color: '#fbbf24' });
      for (let i = 0; i < gores.length - 1; i++) {
        const ring = gores[i].geometry3D.outerRingEnd;
        const step = Math.max(1, Math.floor(ring.length / 4));
        for (let k = 0; k < ring.length; k += step) {
          const dot = new THREE.Mesh(tackGeo, tackMat);
          dot.position.set(ring[k].x, ring[k].y, ring[k].z);
          dot.visible = false;
          ctrl.rootGroup.add(dot);
          ctrl.tackDots.push(dot);
        }
      }

      // Prebuild cooled completed bead meshes (toggled visible per seam)
      const beadRadius = Math.max(2.2, thk * 0.9);
      const isLaser = config.material.weldType === 'LASER';
      ctrl.completedBeads = seams.map((s) => {
        const m = buildWeldBeadMesh(
          s.points,
          isLaser ? beadRadius * 0.65 : beadRadius,
          isLaser ? '#cbd5e1' : '#94a3b8',
          isLaser ? '#0ea5e9' : '#b45309',
          0.18,
        );
        if (m) {
          m.visible = false;
          ctrl.rootGroup.add(m);
        }
        return m;
      });

      const activeBeadGroup = new THREE.Group();
      ctrl.rootGroup.add(activeBeadGroup);
      ctrl.activeBeadGroup = activeBeadGroup;

      // Welding torch head
      const torch = buildWeldTorch(isLaser);
      torch.group.visible = false;
      ctrl.rootGroup.add(torch.group);
      ctrl.torch = torch;

      // Spark particle pool
      const sparkCount = 48;
      const sparkPos = new Float32Array(sparkCount * 3);
      const sparkVel = new Float32Array(sparkCount * 3);
      const sparkAge = new Float32Array(sparkCount);
      for (let i = 0; i < sparkCount; i++) sparkAge[i] = Math.random();
      const sparkGeo = new THREE.BufferGeometry();
      sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
      const sparkMat = new THREE.PointsMaterial({
        color: isLaser ? '#7dd3fc' : '#ffcf6b',
        size: isLaser ? 9 : 12,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const sparkPoints = new THREE.Points(sparkGeo, sparkMat);
      sparkPoints.visible = false;
      ctrl.rootGroup.add(sparkPoints);
      ctrl.sparkPoints = sparkPoints;
      ctrl.sparkPositions = sparkPos;
      ctrl.sparkVelocities = sparkVel;
      ctrl.sparkAges = sparkAge;
    }

    // Apply current timeline progress immediately
    applyProgressRef.current?.(progressRef.current);

    // Frame camera cleanly onto the newly built scene
    const box = new THREE.Box3().setFromObject(ctrl.rootGroup);
    if (!box.isEmpty()) {
      const center = new THREE.Vector3();
      const sphere = new THREE.Sphere();
      box.getCenter(center);
      box.getBoundingSphere(sphere);
      ctrl.boundsCenter.copy(center);
      ctrl.boundsRadius = Math.max(220, sphere.radius);
      const shExt = Math.max(1800, sphere.radius * 2.5);
      ctrl.keyLight.target.position.copy(center);
      ctrl.keyLight.position.set(center.x + shExt * 0.9, center.y + shExt * 1.25, center.z + shExt * 0.85);
      ctrl.keyLight.shadow.camera.left = -shExt;
      ctrl.keyLight.shadow.camera.right = shExt;
      ctrl.keyLight.shadow.camera.top = shExt;
      ctrl.keyLight.shadow.camera.bottom = -shExt;
      ctrl.keyLight.shadow.camera.far = shExt * 5;
      ctrl.keyLight.shadow.camera.updateProjectionMatrix();
      if (mode === 'bend_weld') {
        ctrl.floorGroup.position.y = box.min.y - 12;
      }
      const dist = ctrl.boundsRadius * 2.4;
      ctrl.camera.position.set(center.x + dist * 0.72, center.y + dist * 0.56, center.z + dist * 0.76);
      ctrl.controls.target.copy(center);
      ctrl.controls.maxDistance = Math.max(18000, sphere.radius * 12);
      ctrl.controls.update();
    }

    kickLoopRef.current?.();
  }, [
    mode,
    pieceKey,
    result,
    config.crossSection.shape,
    config.crossSection.rectWidthMm,
    config.crossSection.rectHeightMm,
    config.crossSection.ellipseMajorMm,
    config.crossSection.ellipseMinorMm,
    config.material.materialId,
    config.material.thicknessMm,
    config.material.weldType,
    config.dxf.tabGapMm,
    config.dxf.tabWidthMm,
    config.dxf.tabFullLine,
  ]);

  // Define progress evaluator inside a ref so both animation loop & slider scrub share exact math
  useEffect(() => {
    const shape = config.crossSection.shape;
    const rectW = config.crossSection.rectWidthMm;
    const rectH = config.crossSection.rectHeightMm;
    const thk = config.material.thicknessMm;
    const elMinor = config.crossSection.ellipseMinorMm;
    const elMajor = config.crossSection.ellipseMajorMm;
    const isLaser = config.material.weldType === 'LASER';

    applyProgressRef.current = (rawP: number) => {
      const ctrl = ctrlRef.current;
      if (!ctrl) return;
      const p = Math.max(0, Math.min(1, rawP));

      if (ctrl.mode === 'rolling' && ctrl.rollRig) {
        const rig = ctrl.rollRig;
        const pKey = Math.round(p * 240);

        // Animate upper roll downward pressure + synchronized roller spin
        const press = Math.min(1, p * 1.45);
        const topRad = rig.rollRadius * 1.06;
        const closedClearance = Math.max(2, thk) + (shape === 'rectangular' ? rectH * 0.35 : 0);
        const openLift = rig.rollRadius * 1.15;
        rig.upperRollGroup.position.y =
          rig.workpieceY + topRad + closedClearance * 0.25 + openLift * (1 - press);

        const spin = p * Math.PI * 5.2;
        rig.lowerRollFront.rotation.z = -spin;
        rig.lowerRollRear.rotation.z = -spin;
        rig.upperRoll.rotation.z = spin * 0.94;

        // Seam status color shifts cyan -> amber -> emerald on closure
        const seamHex = p >= 0.97 ? 0x22c55e : p > 0.6 ? 0xf59e0b : 0x38bdf8;

        if (pKey !== ctrl.lastRollKey) {
          ctrl.lastRollKey = pKey;
          for (const entry of ctrl.rollEntries) {
            const next = buildRollingSheetGeometry(
              entry.gore,
              shape,
              rectW,
              rectH,
              p,
              thk,
              elMinor,
              elMajor,
            );
            const oldGeo = entry.mesh.geometry;
            entry.mesh.geometry = next.geometry;
            oldGeo.dispose();

            const oldL = entry.leftLine.geometry;
            entry.leftLine.geometry = new THREE.BufferGeometry().setFromPoints(
              next.leftEdge.map((pt) => new THREE.Vector3(pt.x, pt.y, pt.z)),
            );
            oldL.dispose();
            (entry.leftLine.material as THREE.LineBasicMaterial).color.setHex(seamHex);

            const oldR = entry.rightLine.geometry;
            entry.rightLine.geometry = new THREE.BufferGeometry().setFromPoints(
              next.rightEdge.map((pt) => new THREE.Vector3(pt.x, pt.y, pt.z)),
            );
            oldR.dispose();
            (entry.rightLine.material as THREE.LineBasicMaterial).color.setHex(seamHex);
          }

          // Connecting tab bars follow sheet bottom y = workpieceY seamlessly
          for (const tab of ctrl.rollTabBars) {
            tab.position.y = rig.workpieceY;
            tab.visible = true;
          }
        }
      } else if (ctrl.mode === 'bend_weld') {
        const bendPhase = Math.max(0, Math.min(1, p / 0.38));
        const fitPhase = Math.max(0, Math.min(1, (p - 0.38) / 0.24));
        const weldPhase = Math.max(0, Math.min(1, (p - 0.62) / 0.38));
        const easeFit = 1 - Math.pow(1 - fitPhase, 3);
        const formKey = Math.round(bendPhase * 120);

        for (const entry of ctrl.bwEntries) {
          if (p < 0.38) {
            entry.formGroup.visible = true;
            entry.rigidMesh.visible = false;
            entry.formGroup.position.copy(entry.midCenter).add(entry.explodeDir);

            if (formKey !== entry.lastFormKey) {
              entry.lastFormKey = formKey;
              const next = buildRollingSheetGeometry(
                entry.gore,
                shape,
                rectW,
                rectH,
                bendPhase,
                thk,
                elMinor,
                elMajor,
              );
              const old = entry.formMesh.geometry;
              entry.formMesh.geometry = next.geometry;
              old.dispose();
            }
          } else {
            entry.formGroup.visible = false;
            entry.rigidMesh.visible = true;
            const remain = 1 - easeFit;
            entry.rigidMesh.position.copy(entry.explodeDir).multiplyScalar(remain);
          }
        }

        // Tack weld flashes once fit-up is nearly locked
        const showTacks = p >= 0.56 && p < 0.94;
        for (const dot of ctrl.tackDots) {
          dot.visible = showTacks;
        }

        // Keep floor grid comfortably beneath lowest piece at any phase
        const liveBox = new THREE.Box3();
        for (const entry of ctrl.bwEntries) {
          const obj = entry.rigidMesh.visible ? entry.rigidMesh : entry.formGroup;
          liveBox.expandByObject(obj);
        }
        if (!liveBox.isEmpty()) {
          ctrl.floorGroup.position.y = liveBox.min.y - 12;
        }

        // Phase 3: Welding torch travel + molten/cooled weld beads + sparks
        if (ctrl.torch && ctrl.activeBeadGroup && ctrl.sparkPoints) {
          if (p >= 0.62 && ctrl.seams.length > 0) {
            const targetDist = weldPhase * ctrl.totalSeamLen;
            let acc = 0;
            let activeIdx = ctrl.seams.length - 1;
            let localDist = ctrl.seams[activeIdx].lengthMm;

            for (let i = 0; i < ctrl.seams.length; i++) {
              const sLen = ctrl.seams[i].lengthMm;
              if (acc + sLen >= targetDist) {
                activeIdx = i;
                localDist = targetDist - acc;
                break;
              }
              acc += sLen;
            }

            // Toggle completed beads cleanly
            for (let i = 0; i < ctrl.completedBeads.length; i++) {
              const bead = ctrl.completedBeads[i];
              if (bead) bead.visible = i < activeIdx || (p >= 0.995 && i <= activeIdx);
            }

            const seam = ctrl.seams[activeIdx];
            const sampled = samplePolylineAt(seam.points, localDist);

            // Rebuild molten bead tube only when weld progress moves noticeably
            const weldKey = Math.round(weldPhase * 220) + activeIdx * 1000;
            if (weldKey !== ctrl.lastWeldKey) {
              ctrl.lastWeldKey = weldKey;
              ctrl.lastActiveSeamIdx = activeIdx;
              while (ctrl.activeBeadGroup.children.length > 0) {
                const c = ctrl.activeBeadGroup.children[0];
                ctrl.activeBeadGroup.remove(c);
                disposeObjectTree(c);
              }
              const beadR = Math.max(2.6, thk * (isLaser ? 0.68 : 1.05));
              const activeMesh = buildWeldBeadMesh(
                sampled.partial,
                beadR,
                isLaser ? '#bae6fd' : '#fdba74',
                isLaser ? '#38bdf8' : '#ff6b1a',
                2.2,
              );
              if (activeMesh) ctrl.activeBeadGroup.add(activeMesh);
            }

            const isWeldingLive = p < 0.995;
            ctrl.torch.group.visible = isWeldingLive;
            ctrl.sparkPoints.visible = isWeldingLive;

            if (isWeldingLive) {
              const tip = new THREE.Vector3(sampled.point.x, sampled.point.y, sampled.point.z);
              const outDir = tip.clone().sub(new THREE.Vector3(seam.center.x, seam.center.y, seam.center.z));
              if (outDir.lengthSq() < 1e-2) outDir.set(0, 1, 0);
              outDir.normalize();
              ctrl.torch.group.position.copy(tip);
              ctrl.torch.group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), outDir);

              const flicker = 0.85 + 0.3 * Math.sin(rawP * 420);
              ctrl.torch.arcLight.intensity = (isLaser ? 4.5 : 5.5) * flicker;
              ctrl.torch.arcCore.scale.setScalar(0.88 + 0.25 * flicker);
            } else {
              ctrl.torch.arcLight.intensity = 0;
            }
          } else {
            ctrl.torch.group.visible = false;
            ctrl.torch.arcLight.intensity = 0;
            ctrl.sparkPoints.visible = false;
            for (const bead of ctrl.completedBeads) {
              if (bead) bead.visible = false;
            }
            while (ctrl.activeBeadGroup.children.length > 0) {
              const c = ctrl.activeBeadGroup.children[0];
              ctrl.activeBeadGroup.remove(c);
              disposeObjectTree(c);
            }
            ctrl.lastWeldKey = -1;
          }
        }
      }
    };
  }, [
    config.crossSection.shape,
    config.crossSection.rectWidthMm,
    config.crossSection.rectHeightMm,
    config.crossSection.ellipseMajorMm,
    config.crossSection.ellipseMinorMm,
    config.material.thicknessMm,
    config.material.weldType,
  ]);

  const handleScrub = (nextVal: number) => {
    const p = Math.max(0, Math.min(1, nextVal));
    progressRef.current = p;
    setProgress(p);
    if (ctrlRef.current) {
      ctrlRef.current.progress = p;
    }
    applyProgressRef.current?.(p);
    kickLoopRef.current?.();
  };

  const handleReset = () => {
    handleScrub(0);
    setPlaying(true);
  };

  const handleSwitchMode = (nextMode: SimMode) => {
    setMode(nextMode);
    progressRef.current = 0;
    setProgress(0);
    if (ctrlRef.current) {
      ctrlRef.current.mode = nextMode;
      ctrlRef.current.progress = 0;
    }
    setPlaying(true);
  };

  const handleTogglePlay = () => {
    if (!playing && progress >= 0.995) {
      handleScrub(0);
      setPlaying(true);
    } else {
      setPlaying((v) => !v);
    }
  };

  const handleSelectPiece = (val: string) => {
    setPieceKey(val);
    if (val !== STRIP_KEY) {
      onSelectGore(val);
    }
    handleScrub(0);
    setPlaying(true);
  };

  const pct = Math.round(progress * 100);
  const bendAngleDisplay = Math.round(progress * (config.crossSection.shape === 'rectangular' ? 90 : 360));

  return (
    <div className="relative flex-1 min-h-0 flex flex-col bg-[#141b24] select-none overflow-hidden">
      {/* Compact top mode & engineering telemetry bar */}
      <div className="shrink-0 px-4 py-2 border-b border-[#253040] bg-[#10161e] flex flex-wrap items-center justify-between gap-3">
        {/* Simulation Mode Switcher */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => handleSwitchMode('rolling')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
              mode === 'rolling'
                ? 'border-[#e59824] bg-[#e59824]/15 text-[#f6c473]'
                : 'border-[#253040] bg-[#131922] text-[#8b9bb0] hover:text-[#e6edf5] hover:border-[#324155]'
            }`}
          >
            <Wrench className="h-3.5 w-3.5" />
            <span>{t.simModeRolling}</span>
          </button>

          <button
            onClick={() => handleSwitchMode('bend_weld')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
              mode === 'bend_weld'
                ? 'border-[#e59824] bg-[#e59824]/15 text-[#f6c473]'
                : 'border-[#253040] bg-[#131922] text-[#8b9bb0] hover:text-[#e6edf5] hover:border-[#324155]'
            }`}
          >
            <Flame className="h-3.5 w-3.5" />
            <span>{t.simModeBendWeld}</span>
          </button>
        </div>

        {/* Piece selector (in rolling mode) & compact live stage metrics */}
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#cbd5e1]">
          {mode === 'rolling' && (
            <label className="flex items-center gap-1.5">
              <span className="text-[#8b9bb0]">{t.simPieceLabel}:</span>
              <select
                value={pieceKey}
                onChange={(e) => handleSelectPiece(e.target.value)}
                className="px-2 py-1 rounded border border-[#253040] bg-[#0b0f14] text-[#e6edf5] text-[11px] font-mono outline-none focus:border-[#e59824]"
              >
                <option value={STRIP_KEY}>{t.simOnePieceStrip}</option>
                {result.gores.map((g) => (
                  <option key={g.uid} value={g.uid}>
                    {g.partCode}
                  </option>
                ))}
              </select>
            </label>
          )}

          <div className="flex items-center gap-1.5 font-mono ltr-num">
            <span className={`inline-block h-2 w-2 rounded-full ${stageInfo.dot}`} />
            <span className="font-sans text-[#e6edf5]">{stageInfo.label}</span>
          </div>

          <span className="text-[#324155]">·</span>

          {mode === 'rolling' ? (
            <div className="flex items-center gap-2 font-mono ltr-num text-[#8b9bb0]">
              <span>D/t {dOverT.toFixed(0)}</span>
              <span>·</span>
              <span>
                {t.simRollPasses}: <strong className="text-[#e6edf5]">{estRollPasses}</strong>
              </span>
              <span>·</span>
              <span>
                {t.simBendAngle}: <strong className="text-[#f6c473]">{bendAngleDisplay}°</strong>
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-2 font-mono ltr-num text-[#8b9bb0]">
              <span className="text-[#38bdf8]">{config.material.weldType === 'LASER' ? 'LASER' : 'MIG/CO₂'}</span>
              <span>·</span>
              <span>
                {t.simWeldLength}: <strong className="text-[#f6c473]">{seamStats.totalWeldM.toFixed(2)} m</strong>
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Three.js Canvas Mount */}
      <div className="relative flex-1 min-h-0">
        <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

        {/* Subtle bottom-left explanatory caption */}
        <div className="pointer-events-none absolute top-3 start-3 max-w-md px-2.5 py-1.5 rounded bg-[#0e1319]/80 border border-[#253040]/80 text-[11px] text-[#cbd5e1] backdrop-blur-sm">
          {mode === 'rolling' ? t.simRollNoteOnePiece : t.simBendNote}
        </div>
      </div>

      {/* Bottom Simulation Playback & Camera Dock */}
      <div className="shrink-0 px-4 py-2.5 border-t border-[#253040] bg-[#10161e] flex flex-col gap-2">
        {/* Progress timeline with clickable phase markers */}
        <div className="flex items-center gap-3">
          <span className="text-[11px] font-mono text-[#e59824] w-10 text-center ltr-num">{pct}%</span>
          <div className="flex-1 flex flex-col gap-1">
            <input
              type="range"
              min={0}
              max={1000}
              value={Math.round(progress * 1000)}
              onChange={(e) => {
                setPlaying(false);
                handleScrub(Number(e.target.value) / 1000);
              }}
              aria-label={t.simProgress}
              className="w-full h-1.5 accent-[#e59824] cursor-pointer"
            />
            {mode === 'rolling' ? (
              <div className="flex items-center justify-between text-[10px] text-[#8b9bb0]">
                <button
                  onClick={() => handleScrub(0)}
                  className="hover:text-[#e6edf5] cursor-pointer"
                >
                  {lang === 'ar' ? 'مسطح 0%' : 'Flat 0%'}
                </button>
                <button
                  onClick={() => handleScrub(0.5)}
                  className="hover:text-[#e6edf5] cursor-pointer"
                >
                  {lang === 'ar' ? 'درفلة 50%' : 'Rolling 50%'}
                </button>
                <button
                  onClick={() => handleScrub(1)}
                  className="hover:text-[#e6edf5] cursor-pointer"
                >
                  {lang === 'ar' ? 'إغلاق 100%' : 'Closed 100%'}
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-between text-[10px] text-[#8b9bb0]">
                <button
                  onClick={() => handleScrub(0.18)}
                  className="hover:text-[#e6edf5] cursor-pointer"
                >
                  {lang === 'ar' ? '1 · الثني (0–38%)' : '1 · Bending (0–38%)'}
                </button>
                <button
                  onClick={() => handleScrub(0.5)}
                  className="hover:text-[#e6edf5] cursor-pointer"
                >
                  {lang === 'ar' ? '2 · التجميع (38–62%)' : '2 · Fit-up (38–62%)'}
                </button>
                <button
                  onClick={() => handleScrub(0.8)}
                  className="hover:text-[#e6edf5] cursor-pointer"
                >
                  {lang === 'ar' ? '3 · اللحام (62–100%)' : '3 · Welding (62–100%)'}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Transport controls & Camera presets */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              onClick={handleTogglePlay}
              className="flex items-center gap-1.5 px-3 py-1 rounded bg-[#e59824] hover:bg-[#f0a93b] text-[#0b0f14] text-xs font-semibold transition-colors cursor-pointer"
            >
              {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              <span>{playing ? t.simPause : t.simPlay}</span>
            </button>

            <button
              onClick={handleReset}
              className="flex items-center gap-1 px-2.5 py-1 rounded border border-[#253040] bg-[#131922] hover:border-[#324155] text-[#cbd5e1] text-xs transition-colors cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{t.simReset}</span>
            </button>

            <div className="flex items-center gap-1 ms-1">
              <span className="text-[11px] text-[#8b9bb0] me-0.5">{t.simSpeed}:</span>
              {[0.5, 1, 2].map((spd) => (
                <button
                  key={spd}
                  onClick={() => setSpeed(spd)}
                  className={`px-2 py-0.5 rounded text-[11px] font-mono border transition-colors cursor-pointer ltr-num ${
                    speed === spd
                      ? 'border-[#e59824] bg-[#e59824]/15 text-[#f6c473]'
                      : 'border-[#253040] bg-[#131922] text-[#8b9bb0] hover:text-[#e6edf5]'
                  }`}
                >
                  {spd}×
                </button>
              ))}
            </div>
          </div>

          {/* Camera preset strip */}
          <div className="flex items-center gap-1.5 text-[11px]">
            {([
              ['iso', t.camIso],
              ['front', t.camFront],
              ['top', t.camTop],
              ['side', t.camSide],
            ] as Array<[CamPreset, string]>).map(([id, label]) => (
              <button
                key={id}
                onClick={() => moveCameraRef.current?.(id)}
                className="px-2 py-1 rounded border border-[#253040] bg-[#131922] hover:border-[#324155] text-[#cbd5e1] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
              >
                {label}
              </button>
            ))}
            <button
              onClick={() => moveCameraRef.current?.('fit')}
              className="flex items-center gap-1 px-2 py-1 rounded border border-[#253040] bg-[#131922] hover:border-[#324155] text-[#cbd5e1] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              <Maximize2 className="h-3 w-3" />
              <span>{t.camFit}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

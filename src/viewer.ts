import { subscribeLanguage, uiText } from "./i18n.ts";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { Point2, Point3 } from "./design.ts";
import type { CellPose } from "./simulation.ts";
import type { Edge, Triangle } from "./lattice.ts";
import { BASE_DEPTH, BOUNDARY, FACES, MOUNTAINS, VALLEYS } from "./waterbomb.ts";
import type { BlockMorphology, BlockSide } from "./solidDesign.ts";
import { sectionMesh, type PartRole, type SolidPart } from "./solidMesh.ts";
import { DURATION_STAGE, EASE_EXPO, prefersReducedMotion, tweenCamera, type OrbitControlsLike } from "./motion/gsapSetup.ts";

export type CameraView = "oblique" | "top" | "side" | "heel";

export interface RenderSheet {
  points: Point3[];
  faces: Triangle[];
  faceCells: string[];
  selectedFaces: number[];
  focus: Point3[];
  boundary: Edge[];
  mountain: Edge[];
  valley: Edge[];
  shared: Edge[];
  outside: Edge[];
  plate: { center: Point2; length: number; width: number };
  version: object;
}

export type SolidPresentation = "assembly" | "section" | "exploded";

export interface ForceOverlaySpec {
  enabled: boolean;
  gaitProgress: number;   // 0..1
  loadN: number;
  apPropulsionN: number;
  mlStabilityN: number;
  effectiveNu: number;
  zoneTint?: boolean;
}

export interface RenderSolid {
  parts: SolidPart[];
  presentation: SolidPresentation;
  cut?: { y:number; side:BlockSide };
  restParts?: SolidPart[];
  trace: Point3[];
  point: Point3 | null;
  direction?: {from:Point3;to:Point3};
  fixture?: { center:Point2; length:number; width:number; bottom:number; top:number };
  gapSegment?: [Point3, Point3] | null;
  stressMap?: Record<string, number> | null;
  morphologyMap?: Record<string, BlockMorphology> | null;
  forceOverlay?: ForceOverlaySpec | null;
}

const MORPHOLOGY_COLORS: Record<BlockMorphology, string> = {
  waterbomb: "#A8B6C8",
  slash: "#D4A373",
  auxetic: "#5EC4E8",
  dense: "#8195C9",
  solid: "#D6DCE5",
};

interface VectorArrow3D {
  group: THREE.Group;
  set: (origin: THREE.Vector3, dir: THREE.Vector3, length: number, colorHex?: string) => void;
  dispose: () => void;
}

function makeVectorArrow(initialColor: string, shaftRadius = 1.05, headRadius = 2.85, headLength = 7.2): VectorArrow3D {
  const group = new THREE.Group();
  const up = new THREE.Vector3(0, 1, 0);
  const unitDir = new THREE.Vector3();
  const shaftMat = new THREE.MeshBasicMaterial({
    color: initialColor,
    depthTest: false,
    toneMapped: false,
  });
  const haloMat = new THREE.MeshBasicMaterial({
    color: initialColor,
    transparent: true,
    opacity: 0.24,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const shaftGeo = new THREE.CylinderGeometry(shaftRadius, shaftRadius, 1, 12);
  const haloGeo = new THREE.CylinderGeometry(shaftRadius * 2.1, shaftRadius * 2.1, 1, 12);
  const headGeo = new THREE.ConeGeometry(headRadius, headLength, 14);
  const shaft = new THREE.Mesh(shaftGeo, shaftMat);
  const halo = new THREE.Mesh(haloGeo, haloMat);
  const head = new THREE.Mesh(headGeo, shaftMat);
  shaft.renderOrder = 12;
  head.renderOrder = 13;
  halo.renderOrder = 11;
  group.add(halo, shaft, head);

  const set = (origin: THREE.Vector3, dir: THREE.Vector3, length: number, colorHex?: string) => {
    if (colorHex) {
      shaftMat.color.set(colorHex);
      haloMat.color.set(colorHex);
    }
    const len = Math.max(headLength + 1.5, length);
    const shaftLen = Math.max(1.5, len - headLength);
    unitDir.copy(dir).normalize();
    group.position.copy(origin);
    group.quaternion.setFromUnitVectors(up, unitDir);
    shaft.scale.set(1, shaftLen, 1);
    shaft.position.set(0, shaftLen * 0.5, 0);
    halo.scale.set(1, shaftLen, 1);
    halo.position.set(0, shaftLen * 0.5, 0);
    head.position.set(0, shaftLen + headLength * 0.5, 0);
  };

  const dispose = () => {
    shaftGeo.dispose();
    haloGeo.dispose();
    headGeo.dispose();
    shaftMat.dispose();
    haloMat.dispose();
  };

  return { group, set, dispose };
}

const EXPLODED_HEIGHT: Record<PartRole,number> = { rubber:0, lower:12, block:32, end:32, spine:32, upper:58 };

function isOrigamiPart(part: SolidPart): boolean {
  const role = part.role as string;
  return role === "origami" || part.id.startsWith("heel-origami") || part.id.startsWith("ORIGAMI_");
}

const STRESS_STOPS: readonly { t: number; color: THREE.Color }[] = [
  { t: 0.0, color: new THREE.Color("#1E3A5F") },
  { t: 0.35, color: new THREE.Color("#38BDF8") },
  { t: 0.70, color: new THREE.Color("#F59E0B") },
  { t: 1.0, color: new THREE.Color("#EF4444") },
];

function applyStressColor(value: number, target: THREE.Color) {
  const t = Math.max(0, Math.min(1, value));
  for (let i = 0; i < STRESS_STOPS.length - 1; i++) {
    const a = STRESS_STOPS[i];
    const b = STRESS_STOPS[i + 1];
    if (t <= b.t || i === STRESS_STOPS.length - 2) {
      const span = Math.max(1e-6, b.t - a.t);
      const u = Math.max(0, Math.min(1, (t - a.t) / span));
      target.copy(a.color).lerp(b.color, u);
      return;
    }
  }
}

export interface SceneFrame {
  solid?: RenderSolid;
  sheet?: RenderSheet;
  outline: Point2[];
  poses: CellPose[];
  inspect: boolean;
  platen: number | null;
  selected: string | null;
  highlighted: string[];
  highlightKind: "contact" | "fold";
}

export interface Ruler {
  pixels: number;
  millimetres: number;
  axes: { x: number; y: number; name: string }[];
}

const EDGES = [...BOUNDARY, ...MOUNTAINS, ...VALLEYS];
const PRESETS: Record<CameraView, [number, number, number]> = {
  oblique: [-.58, -.82, .84],
  top: [0, -.0001, 1],
  side: [0, -1, 0],
  heel: [-1, -.36, .34],
};
const positionAttribute = (vertices: number) =>
  new THREE.BufferAttribute(new Float32Array(vertices * 3), 3).setUsage(THREE.DynamicDrawUsage);
const vector = (p: Point3) => new THREE.Vector3(...p);

function setSegments(lines: THREE.LineSegments, edges: ReadonlyArray<readonly [number, number]>, points: Point3[]) {
  const attribute = lines.geometry.getAttribute("position") as THREE.BufferAttribute;
  edges.forEach(([a, b], index) => {
    attribute.setXYZ(index * 2, ...points[a]);
    attribute.setXYZ(index * 2 + 1, ...points[b]);
  });
  attribute.needsUpdate = true;
  lines.geometry.computeBoundingSphere();
}

function shadowTexture(outline: Point2[], length: number, width: number) {
  const canvas = document.createElement("canvas");
  const resolution = 3;
  const margin = 22;
  canvas.width = Math.ceil((length + 2 * margin) * resolution);
  canvas.height = Math.ceil((width + 2 * margin) * resolution);
  const context = canvas.getContext("2d")!;
  context.beginPath();
  outline.forEach(([x, y], index) => {
    const u = (x + margin) * resolution;
    const v = canvas.height / 2 - y * resolution;
    if (index === 0) context.moveTo(u, v);
    else context.lineTo(u, v);
  });
  context.closePath();
  context.filter = "blur(28px)";
  context.fillStyle = "rgba(0, 0, 0, .72)";
  context.fill();
  context.filter = "blur(10px)";
  context.fillStyle = "rgba(0, 0, 0, .54)";
  context.fill();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return { texture, width: canvas.width / resolution, height: canvas.height / resolution };
}

function makeFloorRing(radius: number, color: string, opacity: number) {
  const segments = 96;
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < segments; i++) {
    const theta = (i / segments) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(theta) * radius, Math.sin(theta) * radius, 0));
  }
  const geometry = new THREE.BufferGeometry().setFromPoints(pts);
  const material = new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
  const loop = new THREE.LineLoop(geometry, material);
  loop.renderOrder = 1;
  return loop;
}

export function createViewer(host: HTMLDivElement, onPick: (id: string, open: boolean) => void, onMeasure: (ruler: Ruler) => void) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
  renderer.localClippingEnabled = true;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  const describe = () => renderer.domElement.setAttribute("aria-label", uiText("可旋转的三维鞋底模型"));
  describe();
  const releaseDescription = subscribeLanguage(describe);
  renderer.domElement.dataset.testid = "model-canvas";
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#04060A");
  const camera = new THREE.OrthographicCamera(-160, 160, 120, -120, .1, 2800);
  camera.up.set(0, 0, 1);
  camera.position.set(-150, -400, 360);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.minZoom = .45;
  controls.maxZoom = 5;
  controls.zoomSpeed = .85;
  controls.panSpeed = .95;
  controls.rotateSpeed = .72;
  const controlsAdapter: OrbitControlsLike = {
    target: controls.target,
    update: () => controls.update(),
    addEventListener: (type, listener) => controls.addEventListener(type as "start", listener),
    removeEventListener: (type, listener) => controls.removeEventListener(type as "start", listener),
  };

  // Multi-angle Aerospace Studio Lighting (luminous & readable from oblique, top, side, heel, section & exploded views)
  const ambient = new THREE.HemisphereLight(0xf1f5f9, 0x334155, 1.35);
  scene.add(ambient);

  const key = new THREE.DirectionalLight(0xffffff, 1.45);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -.00018;
  key.shadow.normalBias = .32;
  key.shadow.camera.near = 15;
  key.shadow.camera.far = 570;
  scene.add(key, key.target);

  // Dedicated lateral side-fill light (directly illuminates side view & lateral midsole ribs)
  const sideFill = new THREE.DirectionalLight(0xf8fafc, 1.15);
  sideFill.position.set(0, -320, 120);
  scene.add(sideFill, sideFill.target);

  // Dedicated medial back-fill light (directly illuminates medial wall & exploded inner cavities)
  const backFill = new THREE.DirectionalLight(0xe2e8f0, 0.95);
  backFill.position.set(0, 320, 110);
  scene.add(backFill, backFill.target);

  // Crisp aerospace silhouette rim light
  const rim = new THREE.DirectionalLight(0xf1f5f9, 1.25);
  rim.position.set(160, 145, 115);
  scene.add(rim, rim.target);

  // Camera-attached headlamp fill (synced to camera.position each frame so NO viewing angle falls into shadow)
  const headlamp = new THREE.DirectionalLight(0xe2e8f0, 0.75);
  scene.add(headlamp, headlamp.target);

  // Stealth aerospace studio floor + dark-graphite architectural grids + crisp silver hairline circles
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(2600, 2600),
    new THREE.MeshStandardMaterial({ color: "#06090F", roughness: .92, metalness: .06 }),
  );
  floor.receiveShadow = true;
  floor.position.z = -BASE_DEPTH - .045;
  scene.add(floor);

  const grid = new THREE.GridHelper(1000, 80, "#2A313D", "#151A22");
  const gridMaterial = grid.material as THREE.LineBasicMaterial;
  gridMaterial.transparent = true;
  gridMaterial.opacity = .40;
  gridMaterial.depthWrite = false;
  grid.rotation.x = Math.PI / 2;
  grid.position.z = -BASE_DEPTH + .015;
  scene.add(grid);

  const smallGrid = new THREE.GridHelper(260, 52, "#343C4A", "#191E28");
  const smallGridMaterial = smallGrid.material as THREE.LineBasicMaterial;
  smallGridMaterial.transparent = true;
  smallGridMaterial.opacity = .46;
  smallGridMaterial.depthWrite = false;
  smallGrid.rotation.copy(grid.rotation);
  smallGrid.position.copy(grid.position);
  scene.add(smallGrid);

  const floorRings = new THREE.Group();
  const outerRing = makeFloorRing(1, "#CBD5E1", .16);
  const innerRing = makeFloorRing(.68, "#94A3B8", .09);
  floorRings.add(outerRing, innerRing);
  floorRings.position.z = -BASE_DEPTH + .022;
  scene.add(floorRings);

  // Dark stealth carbon sole base plate + clean silver-white perimeter contour
  const plateMaterials = [
    new THREE.MeshStandardMaterial({ color: "#0E1117", roughness: .56, metalness: .24 }),
    new THREE.MeshStandardMaterial({ color: "#07090D", roughness: .72, metalness: .18 }),
  ];
  const edgeMaterial = new THREE.LineBasicMaterial({ color: "#E2E8F0", transparent: true, opacity: .88 });
  const board = new THREE.Mesh(new THREE.BufferGeometry(), plateMaterials);
  board.castShadow = true;
  board.receiveShadow = true;
  const boardEdge = new THREE.LineLoop(new THREE.BufferGeometry(), edgeMaterial);
  boardEdge.renderOrder = 3;
  const boardShadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false }));
  boardShadow.position.z = -BASE_DEPTH - .020;
  scene.add(board, boardEdge, boardShadow);

  // Legacy modular Waterbomb dark stealth-titanium materials
  const material = {
    normal: new THREE.MeshStandardMaterial({ color: "#2A303B", roughness: .46, metalness: .3, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 }),
    selected: new THREE.MeshStandardMaterial({ color: "#FFFFFF", emissive: "#94A3B8", emissiveIntensity: .22,
      roughness: .36, metalness: .22, side: THREE.DoubleSide }),
    foldLimit: new THREE.MeshStandardMaterial({ color: "#F59E0B", emissive: "#B45309", emissiveIntensity: .28,
      roughness: .42, metalness: .18, side: THREE.DoubleSide }),
    contact: new THREE.MeshStandardMaterial({ color: "#EF4444", emissive: "#B91C1C", emissiveIntensity: .4,
      roughness: .38, metalness: .18, side: THREE.DoubleSide }),
    boundary: new THREE.LineBasicMaterial({ color: "#CBD5E1", transparent: true, opacity: .68 }),
    mountain: new THREE.LineBasicMaterial({ color: "#F59E0B", transparent: true, opacity: .98 }),
    valley: new THREE.LineBasicMaterial({ color: "#38BDF8", transparent: true, opacity: .96 }),
  };

  // Translucent silver-white aerospace glass platen / fixture plates
  const platen = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({
    color: "#E2E8F0", roughness: .22, metalness: .16, transparent: true, opacity: .1, depthWrite: false, side: THREE.FrontSide,
  }));
  const platenEdge = new THREE.LineSegments(new THREE.EdgesGeometry(platen.geometry),
    new THREE.LineBasicMaterial({ color: "#E2E8F0", transparent: true, opacity: .64, depthWrite: false }));
  platen.add(platenEdge);
  platen.renderOrder = 5;
  platenEdge.renderOrder = 6;
  scene.add(platen);

  // Connected Origami Sketch (折纸草图) razor-sharp stealth titanium facets & telemetry creases
  const sheetMaterial = new THREE.MeshStandardMaterial({
    color: "#1E232C", roughness: .44, metalness: .3, side: THREE.DoubleSide, flatShading: true,
    polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2,
  });
  const surface = new THREE.Mesh(new THREE.BufferGeometry(), sheetMaterial);
  surface.castShadow = surface.receiveShadow = true;
  const selection = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({
    color: "#E2E8F0", emissive: "#64748B", emissiveIntensity: .26, roughness: .36, metalness: .24,
    side: THREE.DoubleSide, flatShading: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -3,
  }));
  const sheetLine = (color: string, opacity: number) => {
    const line = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({
      color, transparent: true, opacity, depthWrite: false,
    }));
    line.renderOrder = 4;
    return line;
  };
  const boundary = sheetLine("#E2E8F0", .82);
  const ridges = sheetLine("#64748B", .32);
  const mountain = sheetLine("#F59E0B", .98);
  const valley = sheetLine("#38BDF8", .96);
  const seam = sheetLine("#E2E8F0", .96);
  const overhang = sheetLine("#EF4444", 1);
  overhang.renderOrder = 7;
  scene.add(surface, selection, boundary, ridges, mountain, valley, seam, overhang);

  // High-contrast 5-layer Aerospace Architectural Material Hierarchy (razor-sharp readability from every angle)
  const solidSpecs: Record<PartRole | "selected" | "hit" | "origami", {
    color: string; roughness: number; metalness: number; flatShading?: boolean; emissive?: string; emissiveIntensity?: number;
  }> = {
    rubber: { color: "#4B5563", roughness: .78, metalness: .08 },
    lower: { color: "#8FA0B5", roughness: .50, metalness: .15 },
    spine: { color: "#5D6B7E", roughness: .54, metalness: .18 },
    end: { color: "#75859B", roughness: .52, metalness: .16 },
    upper: { color: "#CBD5E1", roughness: .48, metalness: .12 },
    block: { color: "#A8B6C8", roughness: .40, metalness: .20, flatShading: true },
    origami: { color: "#67E8F9", emissive: "#0284C7", emissiveIntensity: .24, roughness: .30, metalness: .38, flatShading: true },
    selected: { color: "#FFFFFF", emissive: "#CBD5E1", emissiveIntensity: .24, roughness: .30, metalness: .14, flatShading: true },
    hit: { color: "#EF4444", emissive: "#DC2626", emissiveIntensity: .42, roughness: .34, metalness: .18, flatShading: true },
  };
  const solidMaterials = Object.fromEntries(Object.entries(solidSpecs).map(([role, spec]) => [
    role,
    new THREE.MeshStandardMaterial({
      color: spec.color,
      roughness: spec.roughness,
      metalness: spec.metalness,
      emissive: spec.emissive ?? "#000000",
      emissiveIntensity: spec.emissiveIntensity ?? 0,
      clipShadows: true,
      flatShading: Boolean(spec.flatShading),
    }),
  ])) as Record<keyof typeof solidSpecs, THREE.MeshStandardMaterial>;

  // Restrained Aerospace Functional Morphology Materials (waterbomb / slash / auxetic / dense / solid)
  const morphologyMaterials: Record<BlockMorphology, THREE.MeshStandardMaterial> = {
    waterbomb: new THREE.MeshStandardMaterial({ color: MORPHOLOGY_COLORS.waterbomb, roughness: .40, metalness: .20, clipShadows: true, flatShading: true }),
    slash: new THREE.MeshStandardMaterial({ color: MORPHOLOGY_COLORS.slash, roughness: .40, metalness: .18, clipShadows: true, flatShading: true }),
    auxetic: new THREE.MeshStandardMaterial({ color: MORPHOLOGY_COLORS.auxetic, roughness: .38, metalness: .18, clipShadows: true, flatShading: true }),
    dense: new THREE.MeshStandardMaterial({ color: MORPHOLOGY_COLORS.dense, roughness: .42, metalness: .18, clipShadows: true, flatShading: true }),
    solid: new THREE.MeshStandardMaterial({ color: MORPHOLOGY_COLORS.solid, roughness: .50, metalness: .08, clipShadows: true, flatShading: true }),
  };

  // Crisp EdgesGeometry(geo, 24) architectural feature outlines per layer
  const solidEdgeMaterials: Record<PartRole | "selected" | "seeThrough", THREE.LineBasicMaterial> = {
    upper: new THREE.LineBasicMaterial({ color: "#64748B", transparent: true, opacity: .52 }),
    lower: new THREE.LineBasicMaterial({ color: "#475569", transparent: true, opacity: .58 }),
    rubber: new THREE.LineBasicMaterial({ color: "#94A3B8", transparent: true, opacity: .72 }),
    end: new THREE.LineBasicMaterial({ color: "#94A3B8", transparent: true, opacity: .45 }),
    spine: new THREE.LineBasicMaterial({ color: "#94A3B8", transparent: true, opacity: .48 }),
    block: new THREE.LineBasicMaterial({ color: "#E2E8F0", transparent: true, opacity: .36 }),
    selected: new THREE.LineBasicMaterial({ color: "#38BDF8", transparent: true, opacity: .92, toneMapped: false }),
    seeThrough: new THREE.LineBasicMaterial({ color: "#94A3B8", transparent: true, opacity: .20 }),
  };

  const stressMaterials = new Map<string, THREE.MeshStandardMaterial>();
  const stressColorScratch = new THREE.Color();

  const topCarrier = solidMaterials.upper.clone();
  topCarrier.color.set("#94A3B8");
  topCarrier.transparent = true;
  topCarrier.opacity = .22;
  topCarrier.depthWrite = false;

  const solidObjects = new Map<string,THREE.Mesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>>();
  const cutObjects = new Map<string,THREE.Mesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>>();
  const cutPlane = new THREE.Plane(new THREE.Vector3(0,1,0),0);
  const capMaterial = new THREE.MeshStandardMaterial({
    color: "#F59E0B", emissive: "#92400E", emissiveIntensity: .28, roughness: .52, metalness: .16,
    side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
  });
  const rubberCap = capMaterial.clone();
  rubberCap.color.set("#4B5563");
  rubberCap.emissive.set("#000000");
  rubberCap.emissiveIntensity = 0;

  // High-contrast glowing amber/red contact markers & load ring
  const trace = new THREE.LineLoop(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({
    color: "#F59E0B", transparent: true, opacity: .98, depthTest: true,
  }));
  trace.renderOrder = 6;

  const marker = new THREE.Group();
  const markerCore = new THREE.Mesh(
    new THREE.SphereGeometry(1.7, 18, 14),
    new THREE.MeshBasicMaterial({ color: "#EF4444", toneMapped: false }),
  );
  const markerHalo = new THREE.Mesh(
    new THREE.SphereGeometry(3.5, 18, 14),
    new THREE.MeshBasicMaterial({ color: "#F59E0B", transparent: true, opacity: .38, depthWrite: false, toneMapped: false }),
  );
  markerCore.renderOrder = 8;
  markerHalo.renderOrder = 7;
  marker.add(markerCore, markerHalo);

  const directionArrow = new THREE.ArrowHelper(new THREE.Vector3(1,0,0), new THREE.Vector3(), 15, "#FFFFFF", 4.2, 3.1);
  [directionArrow.line.material, directionArrow.cone.material].flat().forEach(m => { m.depthTest = false; });
  directionArrow.line.renderOrder = 7;
  directionArrow.cone.renderOrder = 7;

  // Razor-sharp glowing cyan/emerald 3D GapLine segment + endpoint spheres
  const gapGroup = new THREE.Group();
  gapGroup.visible = false;
  const gapLineGeo = new THREE.BufferGeometry();
  gapLineGeo.setAttribute("position", positionAttribute(2));
  const gapLine = new THREE.Line(
    gapLineGeo,
    new THREE.LineBasicMaterial({ color: "#2DD4BF", depthTest: false, toneMapped: false }),
  );
  gapLine.renderOrder = 10;
  const gapRod = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.24, 1, 10),
    new THREE.MeshBasicMaterial({ color: "#38BDF8", transparent: true, opacity: .92, depthTest: false, toneMapped: false }),
  );
  gapRod.renderOrder = 9;
  const gapDotGeo = new THREE.SphereGeometry(0.75, 14, 12);
  const gapDotMat = new THREE.MeshBasicMaterial({ color: "#2DD4BF", depthTest: false, toneMapped: false });
  const gapHaloGeo = new THREE.SphereGeometry(1.45, 14, 12);
  const gapHaloMat = new THREE.MeshBasicMaterial({
    color: "#38BDF8", transparent: true, opacity: .34, depthTest: false, depthWrite: false, toneMapped: false,
  });
  const gapEndA = new THREE.Mesh(gapDotGeo, gapDotMat);
  const gapEndB = new THREE.Mesh(gapDotGeo, gapDotMat);
  const gapHaloA = new THREE.Mesh(gapHaloGeo, gapHaloMat);
  const gapHaloB = new THREE.Mesh(gapHaloGeo, gapHaloMat);
  gapEndA.renderOrder = gapEndB.renderOrder = 11;
  gapHaloA.renderOrder = gapHaloB.renderOrder = 10;
  gapGroup.add(gapRod, gapLine, gapHaloA, gapHaloB, gapEndA, gapEndB);
  const gapUpAxis = new THREE.Vector3(0, 1, 0);
  const gapVecA = new THREE.Vector3();
  const gapVecB = new THREE.Vector3();
  const gapDir = new THREE.Vector3();

  // 3D Intuitive Biomechanics Force Vector Overlay (Load, A-P Propulsion, M-L Sway, Auxetic Pinch)
  const forceGroup = new THREE.Group();
  forceGroup.visible = false;
  const loadArrow = makeVectorArrow("#F59E0B", 1.25, 3.3, 8.2);
  const apArrow = makeVectorArrow("#10B981", 1.15, 3.0, 7.6);
  const mlArrow = makeVectorArrow("#EF4444", 1.0, 2.7, 6.8);
  const auxArrowA = makeVectorArrow("#38BDF8", 0.85, 2.35, 5.8);
  const auxArrowB = makeVectorArrow("#38BDF8", 0.85, 2.35, 5.8);
  const loadRingGeo = new THREE.RingGeometry(10.5, 13.0, 40);
  const loadRingMat = new THREE.MeshBasicMaterial({
    color: "#F59E0B",
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const loadRing = new THREE.Mesh(loadRingGeo, loadRingMat);
  loadRing.renderOrder = 10;
  forceGroup.add(loadArrow.group, apArrow.group, mlArrow.group, auxArrowA.group, auxArrowB.group, loadRing);
  const forceVecOrigin = new THREE.Vector3();
  const forceVecDir = new THREE.Vector3();

  const restOutline=new THREE.LineSegments(new THREE.BufferGeometry(),new THREE.LineBasicMaterial({
    color:0xffad42,depthTest:false,depthWrite:false,transparent:true,opacity:0.86,
  }));
  restOutline.renderOrder=20;
  scene.add(restOutline);
  let previousRest:SolidPart[]|undefined, previousCutY:number|undefined;
  scene.add(trace, marker, directionArrow, gapGroup, forceGroup);

  const lowerFixture = new THREE.Mesh(platen.geometry, platen.material);
  lowerFixture.add(new THREE.LineSegments(platenEdge.geometry, platenEdge.material));
  scene.add(lowerFixture);

  let lastSheet: RenderSheet["version"] | null = null;
  let lastSelection: number[] | null = null;

  function positions(geometry: THREE.BufferGeometry, values: Point3[]) {
    let attr = geometry.getAttribute("position") as THREE.BufferAttribute | undefined;
    if (!attr || attr.count !== values.length) {
      attr = positionAttribute(values.length);
      geometry.setAttribute("position",attr);
    }
    values.forEach((point,i)=>attr.setXYZ(i,...point));
    attr.needsUpdate = true;
    geometry.computeBoundingSphere();
  }

  function renderSolids(frame: SceneFrame) {
    const solid = frame.solid;
    const section = solid?.cut;
    if (section) {
      const direction = section.side === "medial" ? -1 : 1;
      cutPlane.normal.set(0,direction,0);
      cutPlane.constant = -direction * section.y;
    }
    const syncClipping = (mat: THREE.Material) => {
      const active = Boolean(mat.clippingPlanes?.length);
      if (active !== Boolean(section)) {
        mat.clippingPlanes = section ? [cutPlane] : [];
        mat.needsUpdate = true;
      }
    };
    Object.values(solidMaterials).forEach(syncClipping);
    Object.values(morphologyMaterials).forEach(syncClipping);
    Object.values(solidEdgeMaterials).forEach(syncClipping);
    stressMaterials.forEach(syncClipping);
    const keep = new Set(solid?.parts.map(part=>part.id) ?? []);
    const discard = (map: typeof solidObjects, predicate: (id:string)=>boolean) => {
      for (const [id,mesh] of map) {
        if (!predicate(id)) continue;
        mesh.removeFromParent();
        mesh.geometry.dispose();
        const edgeChild = mesh.userData.edgeMesh as THREE.LineSegments | undefined;
        if (edgeChild) edgeChild.geometry.dispose();
        map.delete(id);
      }
    };
    discard(solidObjects,id=>!keep.has(id));
    discard(cutObjects,id=>!section || !keep.has(id));
    for (const [id, mat] of stressMaterials) {
      if (!keep.has(id)) {
        mat.dispose();
        stressMaterials.delete(id);
      }
    }
    const stressMap = solid?.stressMap ?? null;
    const zoneTintEnabled = solid?.forceOverlay?.zoneTint !== false;
    if (solid) for (const part of solid.parts) {
      const origami = isOrigamiPart(part);
      const partMorph = (solid.morphologyMap?.[part.id] ?? (part as SolidPart & { morphology?: BlockMorphology }).morphology) as BlockMorphology | undefined;
      let object = solidObjects.get(part.id);
      if (!object) {
        const defaultMat = origami ? solidMaterials.origami : (solidMaterials[part.role] ?? solidMaterials.block);
        object = new THREE.Mesh(new THREE.BufferGeometry(), defaultMat);
        object.name=part.id;
        object.userData.pickable=part.role==="block" || origami;
        object.castShadow=object.receiveShadow=true;
        const edgeMat = solidEdgeMaterials[part.role] ?? solidEdgeMaterials.block;
        const edgeMesh = new THREE.LineSegments(new THREE.BufferGeometry(), edgeMat);
        edgeMesh.renderOrder = 2;
        object.add(edgeMesh);
        object.userData.edgeMesh = edgeMesh;
        solidObjects.set(part.id,object);
        scene.add(object);
      }
      const isHit = frame.highlighted.includes(part.id);
      const isSelected = frame.selected===part.id && !frame.inspect;
      const seeThrough = part.role==="upper" && Boolean(solid.direction);
      const rawStress = stressMap && (part.role === "block" || origami)
        ? (stressMap[part.id] ?? (origami ? stressMap["L-H1"] : undefined))
        : undefined;
      if (seeThrough) {
        object.material = topCarrier;
      } else if (isHit) {
        object.material = solidMaterials.hit;
      } else if (rawStress !== undefined) {
        let sMat = stressMaterials.get(part.id);
        if (!sMat) {
          sMat = new THREE.MeshStandardMaterial({
            color: "#1E3A5F",
            roughness: 0.34,
            metalness: 0.22,
            flatShading: true,
            clipShadows: true,
            clippingPlanes: section ? [cutPlane] : [],
          });
          stressMaterials.set(part.id, sMat);
        }
        applyStressColor(rawStress, stressColorScratch);
        sMat.color.copy(stressColorScratch);
        sMat.emissive.copy(stressColorScratch);
        sMat.emissiveIntensity = (isSelected ? 0.42 : 0.14) + Math.max(0, Math.min(1, rawStress)) * 0.28;
        object.material = sMat;
      } else if (isSelected) {
        object.material = solidMaterials.selected;
      } else if (origami) {
        object.material = solidMaterials.origami;
      } else if (part.role === "block" && zoneTintEnabled && partMorph && morphologyMaterials[partMorph]) {
        object.material = morphologyMaterials[partMorph];
      } else {
        object.material = solidMaterials[part.role] ?? solidMaterials.block;
      }
      const edgeMesh = object.userData.edgeMesh as THREE.LineSegments | undefined;
      if (edgeMesh) {
        edgeMesh.material = isSelected
          ? solidEdgeMaterials.selected
          : seeThrough
            ? solidEdgeMaterials.seeThrough
            : (solidEdgeMaterials[part.role] ?? solidEdgeMaterials.block);
      }
      object.castShadow=!seeThrough;
      const explodedOffset = solid.presentation==="exploded" ? (EXPLODED_HEIGHT[part.role] ?? 32) : 0;
      object.position.z=explodedOffset;
      if (object.userData.part!==part) {
        const count=part.faces.length*3;
        const previous=object.geometry.getIndex();
        const oldPositions=object.geometry.getAttribute("position");
        if ((previous && previous.count!==count) || (oldPositions && oldPositions.count!==part.points.length)) {
          object.geometry.dispose();
          object.geometry=new THREE.BufferGeometry();
        }
        positions(object.geometry,part.points);
        const current=object.geometry.getIndex();
        const faces=part.faces.flatMap(face=>[...face]);
        if (current) {
          current.array.set(faces);
          current.needsUpdate=true;
        } else object.geometry.setIndex(faces);
        object.geometry.computeVertexNormals();
        if (edgeMesh) {
          edgeMesh.geometry.dispose();
          edgeMesh.geometry = new THREE.EdgesGeometry(object.geometry, 24);
        }
        object.userData.part=part;
      }

      if (!section) continue;
      const cut = sectionMesh(part,section.y);
      let cap = cutObjects.get(part.id);
      if (!cap) {
        cap = new THREE.Mesh(new THREE.BufferGeometry(),part.role==="rubber"?rubberCap:capMaterial);
        cap.receiveShadow=true;
        cap.name=part.id;
        cap.userData.pickable=part.role==="block";
        cutObjects.set(part.id,cap);
        scene.add(cap);
      }
      cap.visible=cut.faces.length>0;
      if (!cap.visible) continue;
      positions(cap.geometry,cut.points);
      cap.geometry.setIndex(cut.faces.flatMap(face=>[...face]));
      cap.geometry.computeVertexNormals();
    }
    restOutline.visible=!!section && !!solid?.restParts;
    if(section && solid?.restParts && (previousRest!==solid.restParts || previousCutY!==section.y)){
      const segments:Point3[]=[];
      for(const part of solid.restParts){
        const {points,faces}=sectionMesh(part,section.y);
        const edges=new Map<string,[number,number]>();
        for(const face of faces)for(let i=0;i<3;i++){
          const a=face[i], b=face[(i+1)%3], id=Math.min(a,b)+"/"+Math.max(a,b);
          if(!edges.delete(id))edges.set(id,[a,b]);
        }
        for(const [a,b] of edges.values())segments.push(points[a],points[b]);
      }
      positions(restOutline.geometry,segments);
    }
    previousRest=solid?.restParts;previousCutY=section?.y;
    trace.visible=Boolean(solid?.trace.length);
    if (trace.visible) positions(trace.geometry,solid!.trace);
    marker.visible=Boolean(solid?.point);
    if (solid?.point) marker.position.set(...solid.point);
    directionArrow.visible=Boolean(solid?.direction);
    if (solid?.direction) {
      const {from,to}=solid.direction;
      const direction=vector(to).sub(vector(from));
      directionArrow.position.copy(vector(from));
      directionArrow.setLength(direction.length(),4.2,3.1);
      directionArrow.setDirection(direction.normalize());
    }
    const gapSeg = solid?.gapSegment ?? null;
    gapGroup.visible = Boolean(gapSeg);
    if (gapSeg) {
      const zShift = solid?.presentation === "exploded" ? 32 : 0;
      const [pA, pB] = gapSeg;
      gapVecA.set(pA[0], pA[1], pA[2] + zShift);
      gapVecB.set(pB[0], pB[1], pB[2] + zShift);
      const posAttr = gapLine.geometry.getAttribute("position") as THREE.BufferAttribute;
      posAttr.setXYZ(0, gapVecA.x, gapVecA.y, gapVecA.z);
      posAttr.setXYZ(1, gapVecB.x, gapVecB.y, gapVecB.z);
      posAttr.needsUpdate = true;
      gapLine.geometry.computeBoundingSphere();

      gapEndA.position.copy(gapVecA);
      gapHaloA.position.copy(gapVecA);
      gapEndB.position.copy(gapVecB);
      gapHaloB.position.copy(gapVecB);

      gapDir.subVectors(gapVecB, gapVecA);
      const dist = gapDir.length();
      gapRod.visible = dist > 1e-4;
      if (gapRod.visible) {
        gapRod.position.copy(gapVecA).addScaledVector(gapDir, 0.5);
        gapRod.scale.set(1, dist, 1);
        gapRod.quaternion.setFromUnitVectors(gapUpAxis, gapDir.normalize());
      }
    }

    // 3D Biomechanics Force Overlay (Downward Load, Forward A-P Propulsion, Lateral M-L Sway, Auxetic Inward/Outward)
    const fo = solid?.forceOverlay;
    forceGroup.visible = Boolean(solid && fo?.enabled && solid.parts.length > 0);
    if (forceGroup.visible && solid && fo) {
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, maxZ = -Infinity;
      const isExploded = solid.presentation === "exploded";
      for (const part of solid.parts) {
        const zOff = isExploded ? (EXPLODED_HEIGHT[part.role] ?? 32) : 0;
        for (const [x, y, z] of part.points) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
          if (z + zOff > maxZ) maxZ = z + zOff;
        }
      }
      const soleLen = Math.max(1, maxX - minX);
      const gaitT = Math.max(0, Math.min(1, fo.gaitProgress));
      // Dynamic stance X along sole: 0.15L (heel strike) -> 0.48L (midstance) -> 0.78L (toe-off)
      const stanceX = minX + soleLen * (0.15 + gaitT * 0.63);
      const stanceY = (minY + maxY) * 0.5 + (gaitT < 0.35 ? -10 : gaitT > 0.65 ? 4 : -4);

      // Estimate top surface Z near stanceX for crisp grounding
      let topZ = maxZ;
      const upperPart = solid.parts.find(p => p.role === "upper") ?? solid.parts[0];
      if (upperPart) {
        const zOff = isExploded ? (EXPLODED_HEIGHT[upperPart.role] ?? 32) : 0;
        let localMaxZ = -Infinity;
        for (const [x, , z] of upperPart.points) {
          if (Math.abs(x - stanceX) < 18 && z + zOff > localMaxZ) localMaxZ = z + zOff;
        }
        if (localMaxZ > -Infinity) topZ = localMaxZ;
      }

      // 1. Downward Load Arrow (Amber #F59E0B) + impact ring on upper carrier
      const loadLen = Math.max(14, Math.min(54, 16 + (Math.max(0, fo.loadN) / 1200) * 36));
      forceVecOrigin.set(stanceX, stanceY, topZ + loadLen + 4);
      forceVecDir.set(0, 0, -1);
      loadArrow.set(forceVecOrigin, forceVecDir, loadLen, "#F59E0B");
      loadRing.position.set(stanceX, stanceY, topZ + 1.4);

      // 2. Forward A-P Propulsion Arrow (Emerald #10B981)
      const apMag = Math.abs(fo.apPropulsionN);
      const apLen = Math.max(12, Math.min(64, 12 + (apMag / 220) * 46));
      forceVecOrigin.set(stanceX, stanceY, topZ + 7);
      forceVecDir.set(fo.apPropulsionN >= 0 ? 1 : -1, 0, 0);
      apArrow.set(forceVecOrigin, forceVecDir, apLen, "#10B981");

      // 3. Lateral M-L Stability Sway Arrow (Red #EF4444 high sway -> Amber #F59E0B moderate -> Teal #2DD4BF stable)
      const mlMag = Math.abs(fo.mlStabilityN);
      const mlLen = Math.max(10, Math.min(48, 10 + (mlMag / 140) * 34));
      const mlColor = mlMag > 55 ? "#EF4444" : mlMag > 35 ? "#F59E0B" : "#2DD4BF";
      forceVecOrigin.set(stanceX, stanceY, topZ + 7);
      forceVecDir.set(0, -1, 0);
      mlArrow.set(forceVecOrigin, forceVecDir, mlLen, mlColor);

      // 4. Auxetic Inward/Outward Pair Arrows on Lateral Heel (L-H1)
      const heelBlock = solid.parts.find(p => p.id === "L-H1") ?? solid.parts.find(p => p.id.startsWith("L-H")) ?? solid.parts[0];
      let hxMin = minX + soleLen * 0.10, hxMax = minX + soleLen * 0.22;
      let hyMin = minY + 4, hyMax = minY + 22, hzMid = topZ * 0.45;
      if (heelBlock && heelBlock.points.length > 0) {
        const zOff = isExploded ? (EXPLODED_HEIGHT[heelBlock.role] ?? 32) : 0;
        hxMin = Infinity; hxMax = -Infinity; hyMin = Infinity; hyMax = -Infinity;
        let hzMin = Infinity, hzMax = -Infinity;
        for (const [x, y, z] of heelBlock.points) {
          if (x < hxMin) hxMin = x;
          if (x > hxMax) hxMax = x;
          if (y < hyMin) hyMin = y;
          if (y > hyMax) hyMax = y;
          if (z + zOff < hzMin) hzMin = z + zOff;
          if (z + zOff > hzMax) hzMax = z + zOff;
        }
        hzMid = (hzMin + hzMax) * 0.5;
      }
      const heelMidX = (hxMin + hxMax) * 0.5;
      const isAuxetic = fo.effectiveNu < 0;
      const auxColor = isAuxetic ? "#38BDF8" : "#FB923C";
      const auxLen = Math.max(10, Math.min(22, 11 + Math.abs(fo.effectiveNu) * 18));
      const gapOut = 4.5;
      if (isAuxetic) {
        // Negative Poisson ratio: BOTH arrows point INWARD toward lateral heel waist!
        forceVecOrigin.set(heelMidX, hyMin - auxLen - gapOut, hzMid);
        forceVecDir.set(0, 1, 0);
        auxArrowA.set(forceVecOrigin, forceVecDir, auxLen, auxColor);

        forceVecOrigin.set(heelMidX, hyMax + auxLen + gapOut, hzMid);
        forceVecDir.set(0, -1, 0);
        auxArrowB.set(forceVecOrigin, forceVecDir, auxLen, auxColor);
      } else {
        // Conventional positive Poisson ratio: BOTH arrows point OUTWARD (lateral bulge)!
        forceVecOrigin.set(heelMidX, hyMin - gapOut, hzMid);
        forceVecDir.set(0, -1, 0);
        auxArrowA.set(forceVecOrigin, forceVecDir, auxLen, auxColor);

        forceVecOrigin.set(heelMidX, hyMax + gapOut, hzMid);
        forceVecDir.set(0, 1, 0);
        auxArrowB.set(forceVecOrigin, forceVecDir, auxLen, auxColor);
      }
    }
  }

  function sheetLines(target: THREE.LineSegments, edges: Edge[], points: Point3[]) {
    target.visible = edges.length > 0;
    if (edges.length) positions(target.geometry,edges.flatMap(([a,b])=>[points[a],points[b]]));
  }

  function renderSheet(frame: RenderSheet | undefined) {
    surface.visible = selection.visible = Boolean(frame);
    if (!frame) {
      [boundary,ridges,mountain,valley,seam,overhang].forEach(line=>line.visible=false);
      return;
    }
    if (lastSheet !== frame.version) {
      surface.geometry.dispose();
      surface.geometry = new THREE.BufferGeometry();
      surface.geometry.setIndex(frame.faces.flatMap(face => [...face]));
      lastSheet = frame.version;
    }
    positions(surface.geometry,frame.points);
    if (lastSelection !== frame.selectedFaces) {
      selection.geometry.dispose();
      selection.geometry = new THREE.BufferGeometry();
      lastSelection = frame.selectedFaces;
    }
    selection.visible = frame.selectedFaces.length > 0;
    if (selection.visible) {
      positions(selection.geometry,frame.selectedFaces.flatMap(i=>frame.faces[i].map(p=>frame.points[p])));
    }
    const inspectMode = Boolean(lastFrame?.inspect);
    (mountain.material as THREE.LineBasicMaterial).opacity = inspectMode ? .96 : .78;
    (valley.material as THREE.LineBasicMaterial).opacity = inspectMode ? .96 : .76;
    sheetLines(boundary,frame.boundary,frame.points);
    sheetLines(ridges,[],frame.points);
    sheetLines(mountain,frame.mountain,frame.points);
    sheetLines(valley,frame.valley,frame.points);
    sheetLines(seam,frame.shared,frame.points);
    sheetLines(overhang,frame.outside,frame.points);
  }

  const objects = new Map<string, {
    mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    edges: THREE.LineSegments;
    mountains: THREE.LineSegments;
    valleys: THREE.LineSegments;
  }>();
  const lines = (count: number, lineMaterial: THREE.LineBasicMaterial) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", positionAttribute(count * 2));
    return new THREE.LineSegments(geometry, lineMaterial);
  };

  let width = 0, height = 0;
  let lastFrame: SceneFrame | null = null;
  let lastOutline: Point2[] | null = null;
  let view: CameraView = "oblique";
  let resetKey = "";
  let renderRequest = 0;
  let hasFramed = false;
  let activeCameraTween: ReturnType<typeof tweenCamera> | null = null;

  const draw = () => {
    if (renderRequest || !width || !height) return;
    renderRequest = requestAnimationFrame(() => {
      renderRequest = 0;
      headlamp.position.copy(camera.position);
      headlamp.target.position.copy(controls.target);
      headlamp.target.updateMatrixWorld();
      renderer.render(scene, camera);
    });
  };

  const measure = () => {
    if (!width) return;
    const pixelsPerMm = width * camera.zoom / (camera.right - camera.left);
    const distances = [1, 2, 5, 10, 25, 50, 100, 200];
    const millimetres = distances.reduce((best, value) =>
      Math.abs(value * pixelsPerMm - 92) < Math.abs(best * pixelsPerMm - 92) ? value : best);
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    onMeasure({
      millimetres, pixels: millimetres * pixelsPerMm,
      axes: ["X", "Y", "Z"].map((name, i) => ({
        name, x: right.getComponent(i), y: up.getComponent(i),
      })),
    });
  };
  const onChange = () => {
    measure();
    draw();
  };
  controls.addEventListener("change", onChange);

  function frameCamera(animate = false) {
    if (!lastFrame || !width || !height) return;
    const { outline, poses, sheet, solid, inspect, platen: pressHeight } = lastFrame;
    const visible = sheet ? (inspect && sheet.focus.length ? sheet.focus : sheet.points) : null;
    const points = solid ? solid.parts.flatMap(part => part.points.map(([x,y,z]) =>
      new THREE.Vector3(x,y,z+(solid.presentation==="exploded"?(EXPLODED_HEIGHT[part.role] ?? 32):0)))) :
      visible ? visible.map(vector) : poses.flatMap(pose => pose.vertices.map(vector));
    if (!inspect && !solid) {
      points.push(...outline.map(([x, y]) => new THREE.Vector3(x, y, -BASE_DEPTH)));
      if (pressHeight !== null) {
        const length = Math.max(...outline.map(p => p[0]));
        const halfWidth = Math.max(...outline.map(p => Math.abs(p[1])));
        for (const x of [-6, length + 6]) {
          for (const y of [-halfWidth - 6, halfWidth + 6]) points.push(new THREE.Vector3(x, y, pressHeight + 1.6));
        }
      }
    }
    const center = new THREE.Box3().setFromPoints(points).getCenter(new THREE.Vector3());
    if (solid?.fixture) {
      const { center: fc, length, width: fw, top, bottom } = solid.fixture;
      for (const x of [-length/2,length/2]) for (const y of [-fw/2,fw/2]) {
        points.push(new THREE.Vector3(fc[0]+x,fc[1]+y,top+1.2));
        points.push(new THREE.Vector3(fc[0]+x,fc[1]+y,bottom-1.2));
      }
    }
    const direction = new THREE.Vector3(...PRESETS[view]).normalize();
    if (solid && view==="oblique") direction.set(-.60,-1,solid.presentation==="exploded"?.43:.47).normalize();
    if (solid && inspect && view==="oblique") direction.set(-.48,-1,.48).normalize();
    if (!solid && inspect && view === "oblique") direction.set(-.9, -1, .92).normalize();
    if (solid?.cut && view==="side") direction.set(0,solid.cut.side==="medial"?1:-1,0);

    // Compute projected bounding extents without mutating live camera state
    const tempPos = center.clone().addScaledVector(direction, 460);
    const lookMatrix = new THREE.Matrix4().lookAt(tempPos, center, camera.up);
    const right = new THREE.Vector3().setFromMatrixColumn(lookMatrix, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(lookMatrix, 1);

    let left=Infinity, rightEdge=-Infinity, bottom=Infinity, top=-Infinity;
    const relative = new THREE.Vector3();
    for (const point of points) {
      relative.copy(point).sub(center);
      const u=relative.dot(right), v=relative.dot(up);
      left=Math.min(left,u); rightEdge=Math.max(rightEdge,u);
      bottom=Math.min(bottom,v); top=Math.max(top,v);
    }
    center.addScaledVector(right, (left + rightEdge) / 2).addScaledVector(up, (bottom + top) / 2);
    const aspect = width / height;
    const span = Math.max(top - bottom, (rightEdge - left) / aspect) *
      (solid ? (inspect ? 1.48 : 1.15) : inspect ? 1.48 : 1.17);
    const nextLeft = -span * aspect / 2;
    const nextRight = span * aspect / 2;
    const nextTop = span / 2;
    const nextBottom = -span / 2;
    const nextPos = center.clone().addScaledVector(direction, 460);

    activeCameraTween?.kill();
    activeCameraTween = null;

    const shouldAnimate = animate && hasFramed && !prefersReducedMotion();
    hasFramed = true;

    const syncCamera = () => {
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld(true);
      measure();
      draw();
    };

    if (!shouldAnimate) {
      camera.left = nextLeft;
      camera.right = nextRight;
      camera.top = nextTop;
      camera.bottom = nextBottom;
      camera.zoom = 1;
      tweenCamera({
        camera,
        controls: controlsAdapter,
        position: nextPos,
        target: center,
        duration: 0,
        onUpdate: syncCamera,
      });
      return;
    }

    const flightDuration = DURATION_STAGE * 0.85;
    const tl = tweenCamera({
      camera,
      controls: controlsAdapter,
      position: nextPos,
      target: center,
      duration: flightDuration,
      ease: EASE_EXPO,
      onUpdate: syncCamera,
      onComplete: () => {
        activeCameraTween = null;
      },
    });
    tl.to(
      camera,
      {
        left: nextLeft,
        right: nextRight,
        top: nextTop,
        bottom: nextBottom,
        zoom: 1,
        duration: flightDuration,
        ease: EASE_EXPO,
        overwrite: "auto",
      },
      0,
    );
    activeCameraTween = tl;
  }

  const resize = new ResizeObserver(() => {
    width = host.clientWidth;
    height = host.clientHeight;
    if (width && height) {
      renderer.setSize(width, height, false);
      frameCamera(false);
      draw();
    }
  });
  resize.observe(host);

  let origin: [number, number] | null = null;
  const canvas = renderer.domElement;
  const pointerDown = (event: PointerEvent) => {
    origin = event.button === 0 ? [event.clientX, event.clientY] : null;
  };
  const ray = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const pick = (event: MouseEvent, open = false) => {
    if (lastFrame?.inspect && !lastFrame.sheet && !lastFrame.solid) return;
    const rect = canvas.getBoundingClientRect();
    pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1);
    ray.setFromCamera(pointer, camera);
    if (lastFrame?.solid) {
      const members=[...solidObjects.values(),...cutObjects.values()].filter(mesh=>
        mesh.visible && !(lastFrame?.solid?.direction && mesh.material===topCarrier));
      const hit=ray.intersectObjects(members,false).find(item=> !lastFrame?.solid?.cut || cutPlane.distanceToPoint(item.point)>=-.001);
      if (hit?.object.userData.pickable) onPick(hit.object.name,open);
      return;
    }
    if (lastFrame?.sheet) {
      const hit = ray.intersectObject(surface,false)[0];
      const id = hit?.faceIndex == null ? undefined : lastFrame.sheet.faceCells[hit.faceIndex];
      if (id) onPick(id,open);
      return;
    }
    const hit = ray.intersectObjects([...objects.values()].map(item => item.mesh), false)[0];
    if (hit) onPick(hit.object.name, open);
  };
  const pointerUp = (event: PointerEvent) => {
    if (origin && Math.hypot(event.clientX - origin[0], event.clientY - origin[1]) < 5) pick(event);
    origin = null;
  };
  const doubleClick = (event: MouseEvent) => pick(event, true);
  canvas.addEventListener("pointerdown", pointerDown);
  canvas.addEventListener("pointerup", pointerUp);
  canvas.addEventListener("dblclick", doubleClick);

  function update(frame: SceneFrame, nextView: CameraView, nextReset: string) {
    lastFrame = frame;
    board.visible = boardEdge.visible = !frame.inspect && !frame.solid;
    boardShadow.visible = !frame.inspect;
    smallGrid.visible = frame.inspect;
    grid.visible = !frame.inspect;
    const stageZ = !frame.solid ? -BASE_DEPTH : frame.solid.fixture ? frame.solid.fixture.bottom-1.2
      : frame.inspect ? frame.solid.parts[0].points.reduce((min,p)=>Math.min(min,p[2]),Infinity) : 0;
    floor.position.z = stageZ - .05;
    grid.position.z = smallGrid.position.z = stageZ + .015;
    boardShadow.position.z = stageZ - .02;

    if (frame.outline !== lastOutline) {
      const shape = new THREE.Shape(frame.outline.map(p => new THREE.Vector2(...p)));
      shape.closePath();
      board.geometry.dispose();
      board.geometry = new THREE.ExtrudeGeometry(shape, { depth: BASE_DEPTH, bevelEnabled: false }).translate(0, 0, -BASE_DEPTH);
      boardEdge.geometry.dispose();
      boardEdge.geometry = new THREE.BufferGeometry().setFromPoints(frame.outline.map(([x, y]) => new THREE.Vector3(x, y, .05)));
      const deckLength = Math.max(...frame.outline.map(p => p[0]));
      const deckWidth = 2 * Math.max(...frame.outline.map(p => Math.abs(p[1])));
      const mask = shadowTexture(frame.outline, deckLength, deckWidth);
      boardShadow.material.map?.dispose();
      boardShadow.material.map = mask.texture;
      boardShadow.material.needsUpdate = true;
      boardShadow.scale.set(mask.width, mask.height, 1);
      boardShadow.position.set(deckLength / 2, 0, stageZ - .020);
      lastOutline = frame.outline;
    }

    renderSheet(frame.sheet);
    renderSolids(frame);
    const ids = new Set(frame.poses.map(pose => pose.cell.id));
    for (const [id, object] of objects) {
      if (ids.has(id)) continue;
      object.mesh.removeFromParent();
      object.mesh.traverse(child => {
        if (child instanceof THREE.Mesh || child instanceof THREE.LineSegments) child.geometry.dispose();
      });
      objects.delete(id);
    }

    for (const pose of frame.poses) {
      const { id } = pose.cell;
      let object = objects.get(id);
      if (!object) {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", positionAttribute(FACES.length * 3));
        const mesh = new THREE.Mesh(geometry, material.normal);
        mesh.name = id;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        object = {
          mesh,
          edges: lines(EDGES.length, material.boundary),
          mountains: lines(MOUNTAINS.length, material.mountain),
          valleys: lines(VALLEYS.length, material.valley),
        };
        mesh.add(object.edges, object.mountains, object.valleys);
        scene.add(mesh);
        objects.set(id, object);
      }
      const position = object.mesh.geometry.getAttribute("position") as THREE.BufferAttribute;
      FACES.flat().forEach((index, i) => position.setXYZ(i, ...pose.vertices[index]));
      position.needsUpdate = true;
      object.mesh.geometry.computeVertexNormals();
      object.mesh.geometry.computeBoundingSphere();
      const limitMaterial = frame.highlightKind === "fold" ? material.foldLimit : material.contact;
      object.mesh.material = frame.highlighted.includes(id) ? limitMaterial
        : frame.selected === id && !frame.inspect ? material.selected : material.normal;
      setSegments(object.edges, EDGES, pose.vertices);
      if (frame.inspect) {
        setSegments(object.mountains, MOUNTAINS, pose.vertices);
        setSegments(object.valleys, VALLEYS, pose.vertices);
        object.edges.renderOrder = 1;
        object.mountains.renderOrder = object.valleys.renderOrder = 2;
      }
      object.mountains.visible = object.valleys.visible = frame.inspect;
    }

    const length = Math.max(...frame.outline.map(p => p[0]));
    const halfWidth = Math.max(...frame.outline.map(p => Math.abs(p[1])));
    platen.visible = frame.platen !== null;
    if (frame.platen !== null) {
      const footprint = frame.sheet?.plate;
      platen.scale.set(footprint?.length ?? length + 12, footprint?.width ?? 2 * halfWidth + 12, 1.6);
      const [x, y] = footprint?.center ?? [length / 2, 0];
      platen.position.set(x, y, frame.platen + .8);
    }
    lowerFixture.visible = Boolean(frame.solid?.fixture);
    if (frame.solid?.fixture) {
      const { center:[x,y], length: fl, width: fw, bottom, top }=frame.solid.fixture;
      platen.visible=true;
      platen.scale.set(fl,fw,1.2);
      platen.position.set(x,y,top+.60);
      lowerFixture.scale.copy(platen.scale);
      lowerFixture.position.set(x,y,bottom-.60);
    }

    const focus = frame.inspect ? frame.sheet?.focus[0] ?? frame.solid?.parts[0].points[0] : undefined;
    const lightCenterX = focus?.[0] ?? (frame.inspect ? 0 : length / 2);
    const lightCenterY = focus?.[1] ?? 0;

    // Position subtle studio engineering floor rings around active center
    const ringRadius = frame.inspect ? 34 : length * .64;
    floorRings.position.set(lightCenterX, lightCenterY, stageZ + .022);
    floorRings.scale.set(ringRadius, ringRadius, 1);

    ambient.intensity = frame.solid ? 1.35 : frame.sheet ? 1.18 : 1.24;
    key.intensity = frame.solid ? 1.45 : frame.sheet ? 2.65 : 2.55;
    sideFill.intensity = frame.solid ? 1.15 : 0.72;
    backFill.intensity = frame.solid ? 0.95 : 0.55;
    rim.intensity = frame.solid ? 1.25 : frame.sheet ? 1.55 : 1.60;
    headlamp.intensity = frame.solid ? 0.75 : 0.45;

    key.target.position.set(lightCenterX, lightCenterY, 0);
    key.position.set(lightCenterX - 96, lightCenterY + (frame.solid ? -88 : frame.sheet ? 98 : -118), 220);
    sideFill.target.position.set(lightCenterX, lightCenterY, 12);
    sideFill.position.set(lightCenterX, lightCenterY - 320, 120);
    backFill.target.position.set(lightCenterX, lightCenterY, 12);
    backFill.position.set(lightCenterX, lightCenterY + 320, 110);
    rim.target.position.set(lightCenterX, lightCenterY, 0);
    rim.position.set(lightCenterX + 130, lightCenterY + 115, 118);

    const lightSpan = frame.inspect ? 40 : length * .66;
    key.shadow.camera.left = key.shadow.camera.bottom = -lightSpan;
    key.shadow.camera.right = key.shadow.camera.top = lightSpan;
    key.shadow.normalBias = frame.solid ? .56 : .32;
    key.shadow.camera.updateProjectionMatrix();
    renderer.shadowMap.needsUpdate = true;

    if (view !== nextView || resetKey !== nextReset) {
      view = nextView;
      resetKey = nextReset;
      frameCamera(hasFramed);
    }
    draw();
  }

  function dispose() {
    releaseDescription();
    activeCameraTween?.kill();
    activeCameraTween = null;
    resize.disconnect();
    cancelAnimationFrame(renderRequest);
    controls.dispose();
    canvas.removeEventListener("pointerdown", pointerDown);
    canvas.removeEventListener("pointerup", pointerUp);
    canvas.removeEventListener("dblclick", doubleClick);
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>([
      ...Object.values(material),
      ...Object.values(solidMaterials),
      ...Object.values(morphologyMaterials),
      ...Object.values(solidEdgeMaterials),
      ...stressMaterials.values(),
      capMaterial, rubberCap, topCarrier, loadRingMat,
      outerRing.material as THREE.Material, innerRing.material as THREE.Material,
    ]);
    stressMaterials.clear();
    loadArrow.dispose();
    apArrow.dispose();
    mlArrow.dispose();
    auxArrowA.dispose();
    auxArrowB.dispose();
    scene.traverse(object => {
      if (
        object instanceof THREE.Mesh ||
        object instanceof THREE.Line ||
        object instanceof THREE.LineSegments ||
        object instanceof THREE.LineLoop
      ) {
        geometries.add(object.geometry);
        const assigned = Array.isArray(object.material) ? object.material : [object.material];
        assigned.forEach(m => materials.add(m));
      }
    });
    geometries.forEach(geometry => geometry.dispose());
    materials.forEach(m => m.dispose());
    boardShadow.material.map?.dispose();
    key.shadow.map?.dispose();
    directionArrow.dispose();
    renderer.dispose();
    canvas.remove();
  }
  return { update, dispose };
}

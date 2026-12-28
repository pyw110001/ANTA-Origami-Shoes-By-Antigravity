import { bakeKnit, tangentFrame } from "./exportSurface.ts";
import {studyFor} from "../study/registry.ts";
import { sideFrame, type Crop } from "../study/registration.ts";
import { subscribeLanguage, uiText } from "../i18n.ts";
import { foldZones, foldRegion, editionName, zoneAt, type FoldZone } from "./foldColors.ts";
import {bindFoldMaterial, bakeFoldColors} from "./foldMaterial.ts";
import {hasRevision, tailorUpper} from "./upperRevision.ts";
import {sectionLines} from "./sectionLines.ts";
import {
  AmbientLight, Box3, BufferAttribute, BufferGeometry, CanvasTexture, CatmullRomCurve3, Color,
  ConeGeometry, DataTexture, DirectionalLight, DoubleSide, FrontSide, EdgesGeometry, Group, LineBasicMaterial,
  LineSegments, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial,
  NeutralToneMapping, NoColorSpace, OrthographicCamera, Plane, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Quaternion,
  Raycaster, Scene, SRGBColorSpace, TorusGeometry, TubeGeometry, Vector2, Vector3, WebGLRenderer,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import type { AtsslResult } from "../mechanics/atsslSolver.ts";
import {
  DURATION_MED, EASE_OUT, gsap, prefersReducedMotion, tweenCamera,
  type CmfRevealStage, type OrbitControlsLike, type StudioLighting,
} from "../motion/gsapSetup.ts";
import { disposeAssetScene } from "./cmfAsset.ts";
import { traceFocus, type CmfFaceRange } from "./cmfFocus.ts";
import {
  type CmfVariant, FINISHES, MATERIALS, VARIANT_IDS, defaultPatternRecipe,
  isKnitMaterial, shoeFold, variantTitle, designName,
  type BridgeFacetAccentOptions, type CmfAssignment, type CmfLayer,
  type CmfPatternRecipe, type CmfProject, type CmfView, type VariantId,
} from "./cmfProject.ts";
import {
  applyMidsoleCmfShader, applyShoeCmfShader, getPbrTextureSet, normalStrengthForMaterial,
  syncMidsoleShaderUniforms, syncUpperShaderUniforms,
  type MidsoleShaderUniforms, type ShoeBoundsMetrics, type UpperShaderUniforms,
} from "./upperPatterns.ts";
import {
  partitionBridgeFacets, type BridgeFacetPartition,
} from "./proceduralBridge.ts";

const STACK_AT = 610;

interface LightingSpec {
  backdrop: string;
  ambientColor: number;
  ambientIntensity: number;
  keyColor: number;
  keyIntensity: number;
  keyPos: readonly [number, number, number];
  fillColor: number;
  fillIntensity: number;
  fillPos: readonly [number, number, number];
  rimColor: number;
  rimIntensity: number;
  rimPos: readonly [number, number, number];
  kickerColor: number;
  kickerIntensity: number;
  kickerPos: readonly [number, number, number];
  envIntensity: number;
  exposure: number;
}

const LIGHTING_PRESETS: Record<StudioLighting, LightingSpec> = {
  "dark-rim": {
    backdrop: "#050608",
    ambientColor: 0xd2dbe8,
    ambientIntensity: 0.22,
    keyColor: 0xfffdf9,
    keyIntensity: 1.58,
    keyPos: [-0.42, 0.82, 0.54],
    fillColor: 0xc8d8ec,
    fillIntensity: 0.50,
    fillPos: [0.56, 0.28, 0.36],
    rimColor: 0xeaf4ff,
    rimIntensity: 1.92,
    rimPos: [0.20, 0.58, -0.82],
    kickerColor: 0xd0e4f7,
    kickerIntensity: 0.72,
    kickerPos: [-0.62, 0.24, -0.58],
    envIntensity: 0.62,
    exposure: 1.04,
  },
  raking: {
    backdrop:"#34373c",ambientColor:0xdde4f1,ambientIntensity:0.18,
    keyColor:0xfff2e0,keyIntensity:2.7,keyPos:[-1,0.2,0.16],
    fillColor:0xd4e6ff,fillIntensity:0.38,fillPos:[0.68,0.35,0.3],
    rimColor:0xe5f5ff,rimIntensity:1.8,rimPos:[0.66,0.33,-1],
    kickerColor:0xffffff,kickerIntensity:0.64,kickerPos:[-0.2,0.56,-0.23],
    envIntensity:0.41,exposure:1.08,
  },
  office: {
    backdrop: "#e9e8e6",
    ambientColor: 0xeef2f7,
    ambientIntensity: 0.34,
    keyColor: 0xffffff,
    keyIntensity: 1.38,
    keyPos: [-0.18, 0.92, 0.34],
    fillColor: 0xe6ecf5,
    fillIntensity: 0.72,
    fillPos: [0.44, 0.52, -0.32],
    rimColor: 0xf1f5f9,
    rimIntensity: 0.62,
    rimPos: [0.12, 0.62, -0.68],
    kickerColor: 0xdbe2ec,
    kickerIntensity: 0.16,
    kickerPos: [-0.45, 0.22, -0.45],
    envIntensity: 0.64,
    exposure: 1.06,
  },
  daylight: {
    backdrop: "#e5e0d6",
    ambientColor: 0xe8eef5,
    ambientIntensity: 0.34,
    keyColor: 0xfffef8,
    keyIntensity: 1.76,
    keyPos: [-0.45, 0.85, 0.48],
    fillColor: 0xd8e3f0,
    fillIntensity: 0.68,
    fillPos: [0.48, 0.42, -0.38],
    rimColor: 0xf8fafc,
    rimIntensity: 0.86,
    rimPos: [0.22, 0.52, -0.72],
    kickerColor: 0xe2e8f0,
    kickerIntensity: 0.20,
    kickerPos: [-0.48, 0.2, -0.45],
    envIntensity: 0.74,
    exposure: 1.1,
  },
};

function contactShadow(length: number, width: number) {
  const surface = document.createElement("canvas");
  surface.width = surface.height = 256;
  const ctx = surface.getContext("2d")!;
  const gradient = ctx.createRadialGradient(128, 128, 10, 128, 128, 126);
  gradient.addColorStop(0, "rgba(0, 0, 0, 0.63)");
  gradient.addColorStop(0.48, "rgba(4, 5, 8, 0.26)");
  gradient.addColorStop(0.78, "rgba(30, 24, 18, 0.055)");
  gradient.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 256, 256);

  const texture = new CanvasTexture(surface);
  texture.colorSpace = SRGBColorSpace;
  const plane = new Mesh(
    new PlaneGeometry(length * 1.16, width * 1.35),
    new MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false }),
  );
  plane.rotation.x = -Math.PI / 2;
  plane.position.y = -0.0006;
  return plane;
}

function obsidianFloorDisc(length: number, width: number) {
  const surface = document.createElement("canvas");
  surface.width = surface.height = 512;
  const ctx = surface.getContext("2d")!;
  const cx = 256;
  const cy = 256;

  // Soft satin obsidian floor sheen pool that grounds both dark graphite & pale sand shoes
  const pool = ctx.createRadialGradient(cx, cy, 18, cx, cy, 248);
  pool.addColorStop(0, "rgba(162, 184, 210, 0.11)");
  pool.addColorStop(0.32, "rgba(122, 144, 172, 0.068)");
  pool.addColorStop(0.62, "rgba(68, 84, 108, 0.028)");
  pool.addColorStop(0.84, "rgba(26, 34, 46, 0.008)");
  pool.addColorStop(1, "rgba(5, 6, 8, 0)");
  ctx.fillStyle = pool;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle architectural plinth ring on the dark studio floor
  ctx.beginPath();
  ctx.arc(cx, cy, 176, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(196, 216, 238, 0.055)";
  ctx.lineWidth = 1.25;
  ctx.stroke();

  const texture = new CanvasTexture(surface);
  texture.colorSpace = SRGBColorSpace;
  const diameter = Math.max(length * 2.15, width * 2.75);
  const material = new MeshBasicMaterial({
    map: texture,
    transparent: true,
    opacity: 1,
    depthWrite: false,
    toneMapped: false,
  });
  const disc = new Mesh(new PlaneGeometry(diameter, diameter), material);
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = -0.0014;
  disc.renderOrder = -1;
  return { mesh: disc, material };
}

interface Tile {
  x: number;
  y: number;
  width: number;
  height: number;
}

function tiles(width: number, height: number, stacked: boolean, count: number): Tile[] {
  const extent = stacked ? height : width;
  return Array.from({ length: count }, (_, index) => {
    const start = Math.floor(index * extent / count);
    const end = Math.floor((index + 1) * extent / count);
    return stacked
      ? { x: 0, y: height - end, width, height: end - start }
      : { x: start, y: 0, width: end - start, height };
  });
}

function solidClaySpec(region: string): { color: string; emissive: string; emissiveIntensity: number; roughness: number } {
  if (region === "midsole.folds" || region === "midsole.heel") {
    return { color: "#7dd3fc", emissive: "#0c2438", emissiveIntensity: 0.14, roughness: 0.58 };
  }
  if (region === "midsole.bridge") {
    return { color: "#8c96a4", emissive: "#000000", emissiveIntensity: 0, roughness: 0.70 };
  }
  if (region === "midsole.window") {
    return { color: "#343b46", emissive: "#000000", emissiveIntensity: 0, roughness: 0.84 };
  }
  if (region === "outsole.rubber") {
    return { color: "#1c2026", emissive: "#000000", emissiveIntensity: 0, roughness: 0.88 };
  }
  return { color: "#646b75", emissive: "#000000", emissiveIntensity: 0, roughness: 0.76 };
}

function sketchEdgeSpec(region: string): { color: string; opacity: number } {
  if (region === "midsole.folds" || region === "midsole.heel") {
    return { color: "#38bdf8", opacity: 0.92 };
  }
  if (region === "midsole.bridge" || region === "midsole.window") {
    return { color: "#f1f5f9", opacity: 0.74 };
  }
  if (region === "outsole.rubber") {
    return { color: "#64748b", opacity: 0.34 };
  }
  return { color: "#e2e8f0", opacity: 0.58 };
}

export interface TechPackExportOptions {
  notes?:string[];
  atssl?: AtsslResult | null;
  proceduralLabel?: string;
  bridgeAccent?: BridgeFacetAccentOptions;
  dustShield?: boolean;
  forceFlow?: boolean;
}

function buildInflatedWindowGeometry(sourceGeo: BufferGeometry, offsetMeters = 0.00045): BufferGeometry {
  const geo = sourceGeo.index ? sourceGeo.toNonIndexed() : sourceGeo.clone();
  if (!geo.getAttribute("normal")) {
    geo.computeVertexNormals();
  }
  const pos = geo.getAttribute("position");
  const norm = geo.getAttribute("normal");
  if (pos && norm) {
    const arr = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      arr[i * 3] = pos.getX(i) + norm.getX(i) * offsetMeters;
      arr[i * 3 + 1] = pos.getY(i) + norm.getY(i) * offsetMeters;
      arr[i * 3 + 2] = pos.getZ(i) + norm.getZ(i) * offsetMeters;
    }
    geo.setAttribute("position", new BufferAttribute(arr, 3));
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
  }
  return geo;
}

function createForceFlowGroup(shoeBounds: Box3): { group: Group; dispose: () => void } {
  const group = new Group();
  group.name = "cmf_force_flow_overlay";
  group.userData.cmfHelper = true;

  const size = shoeBounds.getSize(new Vector3());
  const min = shoeBounds.min;
  const max = shoeBounds.max;
  const len = Math.max(0.2, size.x);
  const midY = min.y + Math.min(size.y * 0.24, 0.028);
  const heelY = min.y + Math.min(size.y * 0.36, 0.044);
  const lowY = min.y + Math.min(size.y * 0.14, 0.015);
  const toeY = min.y + Math.min(size.y * 0.26, 0.030);
  const zLat = max.z + 0.0085;
  const zMed = min.z - 0.0085;

  const geometries: BufferGeometry[] = [];
  const materials: MeshBasicMaterial[] = [];

  const up = new Vector3(0, 1, 0);
  const segments: { color: string; points: (z: number) => Vector3[] }[] = [
    // 1. Heel Strike (落地柔 — Ice Cyan)
    {
      color: "#38bdf8",
      points: (z: number) => [
        new Vector3(min.x + len * 0.02, heelY + 0.012, z),
        new Vector3(min.x + len * 0.12, heelY - 0.004, z),
        new Vector3(min.x + len * 0.24, lowY + 0.004, z),
        new Vector3(min.x + len * 0.34, lowY + 0.002, z),
      ],
    },
    // 2. Midfoot Arch Transfer (过渡稳 — Titanium White)
    {
      color: "#f8fafc",
      points: (z: number) => [
        new Vector3(min.x + len * 0.35, lowY + 0.002, z),
        new Vector3(min.x + len * 0.47, midY + 0.003, z),
        new Vector3(min.x + len * 0.58, midY + 0.001, z),
        new Vector3(min.x + len * 0.67, lowY + 0.005, z),
      ],
    },
    // 3. Forefoot Toe-Off (蹬伸顺 — Aerospace Emerald)
    {
      color: "#34d399",
      points: (z: number) => [
        new Vector3(min.x + len * 0.68, lowY + 0.005, z),
        new Vector3(min.x + len * 0.79, lowY + 0.006, z),
        new Vector3(min.x + len * 0.90, toeY - 0.003, z),
        new Vector3(min.x + len * 0.99, toeY + 0.011, z),
      ],
    },
  ];

  const coneGeo = new ConeGeometry(0.0038, 0.011, 10);
  const ringGeo = new TorusGeometry(0.0034, 0.0008, 8, 18);
  geometries.push(coneGeo, ringGeo);

  for (const zSide of [zLat, zMed]) {
    for (const seg of segments) {
      const mat = new MeshBasicMaterial({
        color: seg.color,
        transparent: true,
        opacity: 0.92,
        toneMapped: false,
      });
      materials.push(mat);

      const pts = seg.points(zSide);
      const curve = new CatmullRomCurve3(pts);
      const tubeGeo = new TubeGeometry(curve, 32, 0.00145, 8, false);
      geometries.push(tubeGeo);

      const tubeMesh = new Mesh(tubeGeo, mat);
      tubeMesh.renderOrder = 5;
      group.add(tubeMesh);

      const tipPos = curve.getPoint(1);
      const tangent = curve.getTangent(1).normalize();
      const arrow = new Mesh(coneGeo, mat);
      arrow.position.copy(tipPos);
      arrow.quaternion.copy(new Quaternion().setFromUnitVectors(up, tangent));
      arrow.renderOrder = 5;
      group.add(arrow);

      const startRing = new Mesh(ringGeo, mat);
      startRing.position.copy(curve.getPoint(0));
      startRing.rotation.y = Math.PI / 2;
      startRing.renderOrder = 5;
      group.add(startRing);
    }
  }

  return {
    group,
    dispose: () => {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
    },
  };
}

function dataTextureToCanvas(
  texture: DataTexture,
  images: Map<object, HTMLCanvasElement>,
  packRoughness = false,
): CanvasTexture | null {
  const img = texture.image as
    | { data?: Uint8Array | Uint8ClampedArray; width?: number; height?: number }
    | undefined;
  if (!img?.data || !img.width || !img.height || typeof document === "undefined") return null;
  // The exporter caches by image identity. Share the pixels across panels,
  // while keeping UV transforms independent for each material.
  let canvas = images.get(img.data);
  if (!canvas) {
    canvas = document.createElement("canvas");
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    const clamped = new Uint8ClampedArray(img.data);
    if (packRoughness) {
      // glTF roughness is G. An opaque white B preserves scalar metalness.
      for (let i = 0; i < clamped.length; i += 4) {
        clamped[i] = 0;
        clamped[i + 2] = 255;
      }
    }
    ctx.putImageData(new ImageData(clamped, img.width, img.height), 0, 0);
    images.set(img.data, canvas);
  }
  const out = new CanvasTexture(canvas);
  out.channel = texture.channel;
  out.flipY = texture.flipY;
  out.offset.copy(texture.offset);
  out.center.copy(texture.center);
  out.wrapS = texture.wrapS;
  out.wrapT = texture.wrapT;
  out.repeat.copy(texture.repeat);
  out.rotation = texture.rotation;
  out.colorSpace = texture.colorSpace;
  out.needsUpdate = true;
  return out;
}

type ViewerModels =
  | { kind: "cmf"; scene: Group; onBlank?:()=>void; onPick: (variant: VariantId, region: string, zone?:FoldZone) => void }
  | {
      kind: "forms";
      entries: readonly { scene: Group; label: string; revision: string; manifest?:CmfProject['asset']['manifest']; recipe?:CmfVariant }[];
      onPick?:(index:number, region:string,x:number,y:number,node:string,face?:number)=>void;
      anchors?:{region:string;node:HTMLElement;ranges:CmfFaceRange[]}[];
      assignments: Record<string, CmfAssignment>;
      patternRecipe?: CmfPatternRecipe;
    }
  | {
      kind: "preview";
      scene: Group;
      detail: boolean;
      ranges: readonly CmfFaceRange[];
      variant: VariantId;
      highlighted: boolean;
    };

export type StudyLayers={
 mode:"whole"|"sole"|"array"|"unit"|"exploded";
 separation?:number;
 zone?:string;
 poster?:boolean;
 probe?:string;
 registration?:Crop;
};
export function createCmfViewer(host: HTMLDivElement, models: ViewerModels, initial: CmfProject) {
  const preview = models.kind === "preview" ? models : null;
  const inspecting=!!host.closest(".sa-investigate");
  const inline = inspecting||!!host.closest(".sa-triplet,.sa-editor,.slide6,.sa-print-capture");
  let layers: StudyLayers={mode:"whole"};
  const paper=!!host.closest(".sa-print-capture");
  const renderer = new WebGLRenderer({ antialias: true, alpha: inline });
  let focus: ReturnType<typeof traceFocus> | null = null;
  try {
    focus = preview?.ranges.length ? traceFocus(preview.scene, preview.ranges) : null;
  } catch (error) {
    renderer.dispose();
    renderer.forceContextLoss();
    throw error;
  }
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = LIGHTING_PRESETS["dark-rim"].exposure;
  const previewLabel = preview
      ? (preview.detail ? "GH 局部实体，高亮追踪部位" : "整鞋 CMF 预览")
      : models.kind === "forms"
        ? "折纸鞋履同步预览"
        : initial.asset.manifest.assembly
          ? "同步旋转的两套整鞋预览"
          : "同步旋转的两套鞋底预览";
  renderer.domElement.setAttribute("aria-label", uiText(previewLabel));
  host.append(renderer.domElement);

  const foldMaterials = models.kind === "forms" || Boolean(shoeFold(initial.asset.manifest));
  const scene = new Scene();
  let currentLighting: StudioLighting = "dark-rim";
  const initialSpec = LIGHTING_PRESETS[currentLighting];
  scene.background = new Color(initialSpec.backdrop);
  const room = new RoomEnvironment();
  const pmrem = new PMREMGenerator(renderer);
  const environment = pmrem.fromScene(room, 0.03);
  scene.environment = environment.texture;
  scene.environmentIntensity = foldMaterials ? initialSpec.envIntensity : initialSpec.envIntensity + 0.06;
  pmrem.dispose();
  room.dispose();

  const ambient = new AmbientLight(initialSpec.ambientColor, initialSpec.ambientIntensity);
  const key = new DirectionalLight(initialSpec.keyColor, initialSpec.keyIntensity);
  key.position.set(...initialSpec.keyPos);
  const fill = new DirectionalLight(initialSpec.fillColor, initialSpec.fillIntensity);
  fill.position.set(...initialSpec.fillPos);
  const rim = new DirectionalLight(initialSpec.rimColor, initialSpec.rimIntensity);
  rim.position.set(...initialSpec.rimPos);
  const kicker = new DirectionalLight(initialSpec.kickerColor, initialSpec.kickerIntensity);
  kicker.position.set(...initialSpec.kickerPos);
  scene.add(ambient, key, fill, rim, kicker);

  const sources = models.kind === "forms"
    ? models.entries.map(entry => entry.scene)
    : models.kind === "preview"
      ? [models.scene]
      : VARIANT_IDS.map(() => models.scene);
  const count = sources.length;
  const bounds = sources.reduce((box, source) => box.union(new Box3().setFromObject(source)), new Box3());
  const span = bounds.getSize(new Vector3());
  const midpoint = bounds.getCenter(new Vector3());
  const offset = new Vector3(-midpoint.x, -bounds.min.y, -midpoint.z);
  const fitBounds = (
    preview?.detail && focus
      ? focus.bounds.clone().expandByVector(new Vector3(0.008, 0.010, 0.002))
      : bounds.clone()
  ).translate(offset);

  const highlightMaterial = focus ? new MeshBasicMaterial({
    color: "#38bdf8",
    opacity: preview?.detail ? 0.54 : 0.44,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    toneMapped: false,
  }) : null;

  let previewVariant = preview?.variant ?? "A";
  let previewHighlighted = preview?.highlighted ?? false;
  let activeFocusParts: ReadonlySet<string> | null = null;
  let revealStage: CmfRevealStage = preview?.detail ? "solid" : "cmf";
  let accents:(BridgeFacetAccentOptions|undefined)[]=[];
  let shields:boolean[] = [];
  let forceFlowEnabled = false;
  let bridgePartition: BridgeFacetPartition | null = null;

  const highlights: { mesh: Mesh; part?: string }[] = [];
  const floorDisc = obsidianFloorDisc(span.x, span.z);
  const shadow = contactShadow(span.x, span.z);
  scene.add(floorDisc.mesh, shadow);

  interface SketchEdgeOverlay {
    lines: LineSegments;
    geometry: EdgesGeometry;
    material: LineBasicMaterial;
    targetOpacity: number;
  }

  interface RenderPart {
    region: string;
    layer: CmfLayer;
    mesh: Mesh;
    original:BufferGeometry;
    refined?:boolean;
    colorBands?:ReturnType<typeof bindFoldMaterial>;
    material: MeshPhysicalMaterial;
    baseMap: DataTexture | null;
    baseNormalMap: DataTexture | null;
    baseRoughnessMap: DataTexture | null;
    baseNormalScale: number;
    baseSheen: number;
    upperUniforms: UpperShaderUniforms | null;
    midsoleUniforms: MidsoleShaderUniforms | null;
    sketchEdge: SketchEdgeOverlay | null;
    contour?:LineSegments<BufferGeometry,LineBasicMaterial>;
  }

  interface DustShieldOverlay {
    mesh: Mesh;
    edges: LineSegments;
    geometry: BufferGeometry;
    edgeGeometry: EdgesGeometry;
    material: MeshPhysicalMaterial;
    edgeMaterial: LineBasicMaterial;
  }

  interface FrameState {
    root: Group;
    parts: RenderPart[];
    bridgeHostMesh: Mesh | null;
    bridgeAccentMesh: Mesh | null;
    dustShields: DustShieldOverlay[];
    forceFlow: { group: Group; dispose: () => void } | null;
  }

  const tailored = new Map<BufferGeometry,BufferGeometry>();
  const frameManifest=(i:number)=>models.kind==="forms"?models.entries[i].manifest??initial.asset.manifest:initial.asset.manifest;
  function buildFrameState(source: Group,index:number): FrameState {
    const parts: RenderPart[] = [];
    const root = source.clone(true);
    root.position.add(offset);
    root.updateMatrixWorld(true);
    const frameBox = new Box3().setFromObject(root);
    const shoeMetrics: ShoeBoundsMetrics = {
      min: frameBox.min.clone(),
      size: frameBox.getSize(new Vector3()),
    };
    let bridgeMesh: Mesh | null = null;
    let fallbackFoldMesh: Mesh | null = null;

    const isStudy=!!studyFor(frameManifest(index));
    root.traverse(node => {
      if (!(node instanceof Mesh)) return;
      const region = String(node.userData.cmfRegion);
      const layer = (node.userData.cmfLayer as CmfLayer | undefined) ?? "base";
      if (preview?.detail && region.startsWith("upper.")) {
        node.visible = false;
        return;
      }
      const mask = node.material instanceof MeshStandardMaterial ? node.material.map : null;
      const material = new MeshPhysicalMaterial({ metalness: 0, envMapIntensity: 0.88 });
      if(isStudy){
        material.vertexColors=node.geometry.hasAttribute("color");
        material.side=DoubleSide;
        material.forceSinglePass=true;
        if(node.name==='cmf_midsole_window'){
          material.envMapIntensity=.24;
          material.specularIntensity=.16;
        }
      }
      let upperUniforms: UpperShaderUniforms | null = null;
      let midsoleUniforms: MidsoleShaderUniforms | null = null;

      if (layer === "film" || layer === "print") {
        material.map = mask;
        material.polygonOffset = true;
        material.polygonOffsetFactor = layer === "print" ? -2 : -1;
        material.polygonOffsetUnits = layer === "print" ? -2 : -1;
      }
      if (layer === "film") {
        material.transparent = true;
        material.depthWrite = false;
        material.clearcoat = 0.58;
        node.renderOrder = 2;
      }
      if (layer === "print" && mask) {
        material.alphaTest = 0.25;
        material.alphaToCoverage = true;
        material.bumpMap = mask.clone();
        material.bumpMap.colorSpace = NoColorSpace;
        material.bumpMap.needsUpdate = true;
        node.renderOrder = 3;
      }
      if (layer === "base") {
        if (
          region === "upper.vamp" || region === "upper.lateral" ||
          region === "upper.medial" || region === "upper.heel" || region === "upper.tongue"
        ) {
          upperUniforms = applyShoeCmfShader(material, shoeMetrics, region === "upper.tongue",isStudy);
        } else if (region.startsWith("midsole.")) {
          midsoleUniforms = applyMidsoleCmfShader(material, shoeMetrics, region);
        }
      }
      node.material = material;
      parts.push({
        region,
        layer,
        mesh: node,
        original:node.geometry,
        colorBands:region===foldRegion && layer==='base' ? bindFoldMaterial(material,foldZones(frameManifest(index)),node.geometry) : undefined,
        material,
        baseMap: null,
        baseNormalMap: null,
        baseRoughnessMap: null,
        baseNormalScale: 0.6,
        baseSheen: 0,
        upperUniforms,
        midsoleUniforms,
        sketchEdge: null,
      });

      if (layer === "base") {
        if (node.name === "cmf_midsole_bridge" || region === "midsole.bridge") {
          bridgeMesh = node;
        } else if (!fallbackFoldMesh && (node.name === "cmf_midsole_folds" || region === "midsole.folds")) {
          fallbackFoldMesh = node;
        }
      }
    });
    for (const overlay of focus?.overlays ?? []) {
      const overlayMeta = overlay as { node: string; geometry: typeof overlay.geometry; part?: string };
      const mesh = new Mesh(overlayMeta.geometry, highlightMaterial!);
      mesh.renderOrder = 4;
      mesh.visible = previewHighlighted;
      root.getObjectByName(overlayMeta.node)?.add(mesh);
      highlights.push({ mesh, part: overlayMeta.part });
    }
    scene.add(root);
    return {
      root,
      parts,
      bridgeHostMesh: bridgeMesh ?? fallbackFoldMesh,
      bridgeAccentMesh: null,
      dustShields: [],
      forceFlow: null,
    };
  }

  function disposeFrameState(frame: FrameState) {
    if (frame.bridgeAccentMesh) {
      frame.bridgeAccentMesh.removeFromParent();
      frame.bridgeAccentMesh.geometry.dispose();
      (frame.bridgeAccentMesh.material as MeshPhysicalMaterial).dispose();
      frame.bridgeAccentMesh = null;
    }
    for (const shield of frame.dustShields) {
      shield.mesh.removeFromParent();
      shield.geometry.dispose();
      shield.edgeGeometry.dispose();
      shield.material.dispose();
      shield.edgeMaterial.dispose();
    }
    frame.dustShields.length = 0;
    if (frame.forceFlow) {
      frame.forceFlow.group.removeFromParent();
      frame.forceFlow.dispose();
      frame.forceFlow = null;
    }
    for (const part of frame.parts) {
      if (part.layer === "base") {
        part.baseNormalMap?.dispose();
        part.baseRoughnessMap?.dispose();
        part.baseMap?.dispose();
      } else {
        part.material.bumpMap?.dispose();
      }
      if (part.sketchEdge) {
        part.sketchEdge.geometry.dispose();
        part.sketchEdge.material.dispose();
      }
      part.contour?.geometry.dispose();part.contour?.material.dispose();
      part.material.dispose();
    }
    frame.root.removeFromParent();
  }

  const frames: FrameState[] = sources.map(buildFrameState);
  scene.updateMatrixWorld(true);

  const camera = new PerspectiveCamera(inline?19:34, 1, 0.0005, Math.max(5, span.length() * 25));
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = false;
  controls.enablePan = false;
  controls.minDistance = span.length() * 0.26;
  controls.maxDistance = span.length() * 9;
  controls.maxPolarAngle = Math.PI - 0.001;
  controls.rotateSpeed = 0.82;
  const controlsAdapter: OrbitControlsLike = {
    target: controls.target,
    update: () => controls.update(),
    addEventListener: (type, listener) => {
      if (type === "start") controls.addEventListener("start", listener);
    },
    removeEventListener: (type, listener) => {
      if (type === "start") controls.removeEventListener("start", listener);
    },
  };
  const ray = new Raycaster();

  let size = { width: 1, height: 1 };
  let stacked = false;
  let previousView: CmfView | undefined;
  let lastProject = initial;
  let disposed = false;

  let cameraTimeline: gsap.core.Timeline | null = null;
  let lightingTimeline: gsap.core.Timeline | null = null;
  let revealTimeline: gsap.core.Timeline | null = null;

  let solo:VariantId|null=null;
  const anchors=models.kind==="forms"?models.anchors?.map(({region,node,ranges},i)=>{
    if(ranges.length){
       const focus=traceFocus(frames[i].root,ranges);
       const point=focus.bounds.getCenter(new Vector3());
       point.z=studyFor(frameManifest(i))?focus.bounds.min.z:focus.bounds.max.z;
       focus.overlays.forEach(o=>o.geometry.dispose());
       return {node,point};
    }
    const mesh=frames[i]?.parts.find(p=>p.layer==="base"&&p.region===region)?.mesh;
    const point=mesh?new Box3().setFromObject(mesh).getCenter(new Vector3()):new Vector3();
    point.z=span.z*(studyFor(frameManifest(i))?-.36:.36);
    return {point,node}
  }):undefined;
  function setSolo(v:VariantId|null){
    if(solo===v)return;
    const pose=capturePose();solo=v;restorePose(pose);
  }
  let split:number|null=null;
  let differenceOnly=false;
  const probePin=inspecting?host.querySelector<HTMLDivElement>(".study-probe"):null;
  const sectionCamera=new OrthographicCamera(-1,1,1,-1,0.0001,6);
  // Draw ranges are stateful. Isolating a zone must not crop the same
  // geometry in the editor, a comparison pane, or a later export.
  let isolated:BufferGeometry|undefined;
  const unitBounds=new Box3();
  const negativeSide=frameManifest(0).orientation.lateral==="-Z";
  const cutPlane=new Plane(new Vector3(0,0,negativeSide?1:-1),0.020+(negativeSide?-offset.z:offset.z));
  function layout(w:number,h:number,stack:boolean) {
    return split===null&&!solo?tiles(w,h,stack,count):frames.map(()=>({x:0,y:0,width:w,height:h}));
  }
  function recipeAt(project:CmfProject,i:number):CmfVariant {
    if(models.kind==="forms")return models.entries[i].recipe??{...project.variants.A,assignments:models.assignments};
    return project.variants[preview?previewVariant:VARIANT_IDS[i]];
  }
  function updateDifferences(){
    for(const f of frames)for(const p of f.parts){
      const variants=frames.map((_,i)=>recipeAt(lastProject,i));
      const values=frames.map((_,i)=>{
        const a=paletteForFrame(lastProject,i)[p.region];
        const {midsoleGradientStrength,midsoleGradientColor,...upper}=patternRecipeForFrame(lastProject,i);
        return JSON.stringify([p.region.startsWith('upper.')?variants[i].detailEdition:null,a?.color,a?.material,a?.finish,a?.repeatMm,a?.knit,a?.film,a?.print,a?.process,
          p.region.startsWith("upper.")?upper:p.region.startsWith("midsole.")?[midsoleGradientColor,midsoleGradientStrength]:null,
          p.region==="midsole.bridge"&&accents[i]?.enabled?accents[i]:null,
          p.region.startsWith("midsole.")&&!!shields[i]]);
      });
      p.material.visible=!differenceOnly||new Set(values).size>1;
      if(p.colorBands){
        const onlyColors=differenceOnly && variants.every(r=>{
          const {color:_,...common}=r.assignments[foldRegion];
          const {color:__,...base}=variants[0].assignments[foldRegion];
          return JSON.stringify(common)===JSON.stringify(base)&&r.patternRecipe.midsoleGradientColor===variants[0].patternRecipe.midsoleGradientColor&&r.patternRecipe.midsoleGradientStrength===variants[0].patternRecipe.midsoleGradientStrength;
        }) && new Set(shields).size<=1;
        p.colorBands(variants[frames.indexOf(f)],onlyColors?variants:undefined);
        if(differenceOnly && new Set(variants.map(v=>JSON.stringify(v.foldColors))).size>1)p.material.visible=true;
      }
      if(p.contour)p.contour.visible=previousView==="section"&&p.material.visible;
    }
  }
  function setComparison(value:number|null,only:boolean){
    const change=(split===null)!==(value===null);
    const pose=change?capturePose():undefined;
    split=value;differenceOnly=only;updateDifferences();
    if(pose)restorePose(pose);else render();
  }
  let paused=false, muted=false;
  // Suppress renders emitted by OrbitControls while explicitly setting poses.
  function syncControls(){
    const previous=muted;
    muted=true;
    try { controls.update() } finally { muted=previous }
  }
  function batch(setup:()=>void){
    const previous=muted;
    muted=true;
    try { setup() } finally { muted=previous }
    render();
  }
  function render(width = size.width, height = size.height, stack = stacked) {
    if (paused || muted || disposed || width < 2 || height < 2) return;
    const background=scene.background;
    if(inline && width===size.width && height===size.height)scene.background=paper?new Color(0xffffff):null;
    renderer.setScissorTest(true);
    const section=previousView==="section";
    renderer.clippingPlanes=section?[cutPlane]:[];
    shadow.visible=!section&&!differenceOnly&&(!inspecting||(layers.mode==="whole"&&!layers.poster&&!layers.registration));
    const orthographic=section||(inspecting&&previousView==="lateral");
    floorDisc.mesh.visible=!inline&&!section&&!differenceOnly&&floorDisc.material.opacity>0.005;
    layout(width,height,stack).forEach((tile, index) => {
      if(solo&&VARIANT_IDS[index]!==solo)return;
      frames.forEach(({ root }, i) => { root.visible = i === index; });
      camera.aspect = tile.width / tile.height;
      camera.updateProjectionMatrix();
      renderer.setViewport(tile.x, tile.y, tile.width, tile.height);
      if(split===null)renderer.setScissor(tile.x,tile.y,tile.width,tile.height);
      else {
        const x=Math.round(tile.width*split/100);
        renderer.setScissor(index===0?0:x,0,index===0?x:tile.width-x,tile.height);
      }
      if(orthographic){
        const h=camera.position.distanceTo(controls.target)*Math.tan(camera.fov*Math.PI/360)/camera.zoom;
        Object.assign(sectionCamera,{left:-h*camera.aspect,right:h*camera.aspect,top:h,bottom:-h});
        sectionCamera.position.copy(camera.position);
        sectionCamera.quaternion.copy(camera.quaternion);
        if(layers.poster)sectionCamera.rotateZ(-.467);
        if(inspecting && layers.registration){
          // Lock this comparison to the P.25 side elevation. Registration
          // changes only the camera. The asset and its scale stay untouched.
          const frame = sideFrame(layers.registration);
          const x = frame.x + offset.x;
          const y = frame.y + offset.y;
          Object.assign(sectionCamera, {
            left: -frame.halfWidth,
            right: frame.halfWidth,
            top: frame.halfHeight,
            bottom: -frame.halfHeight,
          });
          sectionCamera.position.set(x, y, -1);
          sectionCamera.lookAt(x, y, 0);
        }
        sectionCamera.updateProjectionMatrix();
      }
      renderer.render(scene,orthographic?sectionCamera:camera);
      // The pin follows the measured section, including orbit, zoom and
      // orthographic changes. It is a screen overlay, not part of the GLB.
      if(probePin&&index===0){
        const sample=layers.probe?studyFor(frameManifest(index))?.probes.find(p=>p.id===layers.probe):undefined;
        probePin.hidden=true;
        if(sample) {
          const toScreen=(y:number)=>{
            const v=new Vector3(sample.x,y,sample.z).multiplyScalar(.001)
              .applyMatrix4(frames[index].root.matrixWorld).project(orthographic?sectionCamera:camera);
            return [tile.x+(v.x+1)*tile.width/2,height-tile.y-(v.y+1)*tile.height/2];
          };
          const [x1,y1]=toScreen(sample.top),[x2,y2]=toScreen(sample.bottom);
          const x=(x1+x2)/2,y=(y1+y2)/2;
          probePin.style.left=x+"px";probePin.style.top=y+"px";
          probePin.style.setProperty("--line",Math.hypot(x1-x2,y1-y2)+"px");
          probePin.style.setProperty("--turn",Math.atan2(x1-x2,y2-y1)+"rad");
          probePin.dataset.code=sample.id;
          probePin.hidden=x<3||x>width-3||y<5||y>height-5;
        }
      }
      const anchor=anchors?.[index];
      if(anchor){
        const pos=anchor.point.clone().project(orthographic?sectionCamera:camera);
        anchor.node.hidden=Math.abs(pos.x)>.94||Math.abs(pos.y)>.90;
        anchor.node.style.left=(tile.x+(pos.x+1)*tile.width/2)+"px";
        anchor.node.style.top=(height-tile.y-(pos.y+1)*tile.height/2)+"px";
      }
    });
    renderer.setScissorTest(false);
    scene.background=background;
  }

  function cameraDistance(direction: Vector3, target: Vector3, panel: Tile) {
    const right = new Vector3().crossVectors(new Vector3(0, 1, 0), direction).normalize();
    const up = new Vector3().crossVectors(direction, right);
    const halfX = Math.tan(camera.fov * Math.PI / 360) * panel.width / panel.height;
    const halfY = Math.tan(camera.fov * Math.PI / 360);
    let distance = 0;
    for (const x of [fitBounds.min.x, fitBounds.max.x]) {
      for (const y of [fitBounds.min.y, fitBounds.max.y]) {
        for (const z of [fitBounds.min.z, fitBounds.max.z]) {
          const corner = new Vector3(x, y, z).sub(target);
          const fit = Math.max(Math.abs(corner.dot(right)) / halfX, Math.abs(corner.dot(up)) / halfY);
          distance = Math.max(distance, corner.dot(direction) + fit);
        }
      }
    }
    return distance * (inline ? (models.kind==='forms'&&count>1 ? 1.034 : 1.02) : 1.16);
  }

  function computeCameraPose(view: CmfView): { position: Vector3; target: Vector3 } {
    const leftFacing=inspecting||negativeSide;
    const direction = inline ? (host.closest(".sa-home") ? new Vector3(.54,.235,-1) : new Vector3(.32,.27,1)) : new Vector3(.24,.34,1);
    const target = new Vector3(0, span.y * 0.46, 0);
    if(leftFacing)direction.set(.29,.136,-1);
    if (view === "lateral") direction.set(0, models.kind === "forms" ? 0 : 0.08, 1);
    if (view === "medial") direction.set(0, 0.1, -1);
    if (view === "top") direction.set(0, 1, 0.001);
    if (view === "bottom") direction.set(0, -1, 0.001);
    if (view==="section") direction.set(0,0,1);
    if (view==="rear") direction.set(-0.81,0.34,1);
    if(view==="midfoot"){direction.set(-.12,.16,1);target.set(-span.x*.077,span.y*.23,0)}
    if (view==="fore") {direction.set(0.26,0.23,1);target.set(span.x*0.23,span.y*0.27,0)}
    if (view === "detail") {
      direction.set(-0.35,0.08,1);
      target.x = -span.x * 0.30;
      target.y = span.y * 0.30;
    }
    if (view === "upperDetail") {
      direction.set(0.3, 0.68, 1);
      target.set(span.x * 0.24, span.y * 0.52, span.z * 0.13);
    }
    if(leftFacing && view!=="oblique"){ direction.z*=-1;target.z*=-1; }
    if (preview?.detail) {
      fitBounds.getCenter(target);
      direction.set(-0.075, 0.13, 1);
    }
    if(inspecting && (layers.mode==="sole"||layers.mode==="array") && (view==="lateral"||view==="oblique"))target.y=span.y*.218;
    if(inspecting&&layers.poster)direction.set(.068,.094,-1);
    if(inspecting && layers.mode==="exploded")target.y=span.y*.54;
    direction.normalize();
    const panel = layout(Math.max(2,size.width),Math.max(2,size.height),stacked)[0];
    const zoom = preview?.detail ? 0.94 : view === "midfoot" ? .40 : view === "detail" ? 0.39 : view === "fore" ? 0.36 : view === "upperDetail" ? 0.38 : preview?0.90:
      view === "oblique" && host.closest(".sa-home") ? (leftFacing?.91:.89) : 1;
    if(inspecting&&layers.mode==="unit"&&!unitBounds.isEmpty()){
      unitBounds.getCenter(target);
      const d=unitBounds.getSize(new Vector3());
      const distance=Math.max(d.z*.56,Math.max(d.x*panel.height/panel.width,d.y)*.74 / Math.tan(camera.fov*Math.PI/360));
      return {position:target.clone().addScaledVector(direction,distance),target};
    }
    const flatStudy=inspecting&&(layers.mode==="array"||layers.mode==="sole")&&view==="lateral";
    const distance = flatStudy?
        Math.max(span.x*.547/panel.width*panel.height,span.y*.25)/Math.tan(camera.fov*Math.PI/360):
        cameraDistance(direction, target, panel) * zoom;
    const fit=inspecting&&layers.poster?Math.max(distance,.103/Math.tan(camera.fov*Math.PI/360)):distance;
    const position = target.clone().addScaledVector(direction, fit);
    return { position, target };
  }

  function capturePose(){
    const delta=camera.position.clone().sub(controls.target);
    const dir=delta.clone().normalize();
    const ratio=delta.length()/cameraDistance(dir,controls.target,layout(size.width,size.height,stacked)[0]);
    return {view:previousView,dir:dir.toArray(),target:controls.target.toArray(),ratio:ratio/(preview?0.9:1)};
  }
  function restorePose(pose?:ReturnType<typeof capturePose>){
    if(!pose||pose.view!==previousView||!(pose.ratio>0)||!Number.isFinite(pose.ratio))return;
    cameraTimeline?.kill(); cameraTimeline=null;
    const dir=new Vector3().fromArray(pose.dir);
    controls.target.fromArray(pose.target);
    const distance=cameraDistance(dir,controls.target,layout(size.width,size.height,stacked)[0]);
    camera.position.copy(controls.target).addScaledVector(dir,distance*pose.ratio*(preview?0.9:1));
    camera.lookAt(controls.target);syncControls();render();
  }
  function setView(view: CmfView, options?: { instant?: boolean }) {
    const section=view==="section";
    if(section!==(previousView==="section")){
      for(const frame of frames){
        frame.root.updateMatrixWorld(true);
        for(const part of frame.parts){
          if(part.layer!=="base")continue;
          part.material.side=section||part.material.forceSinglePass?DoubleSide:FrontSide;
          part.material.needsUpdate=true;
          if(section&&!part.contour){
            const plane=cutPlane.clone().applyMatrix4(part.mesh.matrixWorld.clone().invert());
            const lines=new LineSegments(sectionLines(part.mesh.geometry,plane),new LineBasicMaterial({
              color:0xffac4a,depthTest:false,depthWrite:false,transparent:true,toneMapped:false,
            }));
            lines.renderOrder=10;
            // Move a fraction of a millimetre into the kept half to avoid clipping the section itself.
            lines.position.copy(plane.normal).multiplyScalar(1e-6);
            part.mesh.add(lines);part.contour=lines;
          }
          if(part.contour)part.contour.visible=section&&part.material.visible;
        }
      }
    }
    controls.enableRotate=!section;
    previousView = view;
    const { position, target } = computeCameraPose(view);
    const instant = Boolean(options?.instant) || prefersReducedMotion();
    cameraTimeline?.kill();
    cameraTimeline = null;
    if (instant) {
      controls.target.copy(target);
      camera.position.copy(position);
      camera.lookAt(controls.target);
      syncControls();
      render();
      return;
    }
    cameraTimeline = tweenCamera({
      camera,
      controls: controlsAdapter,
      position,
      target,
      duration: DURATION_MED * 1.15,
      ease: EASE_OUT,
      onUpdate: () => render(),
      onComplete: () => {
        cameraTimeline = null;
        render();
      },
    });
  }

  function setLighting(preset: StudioLighting, options?: { instant?: boolean }) {
    currentLighting = preset;
    const spec:LightingSpec = inspecting && layers.poster ? {
      ...LIGHTING_PRESETS["dark-rim"],
      // P.28 only. Cooler bounce picks out the returns without altering CMF.
      keyColor:0xe7fdff,keyPos:[.14,.86,-.49],keyIntensity:2.26,
      fillColor:0x449ee8,fillPos:[-.8,-.28,-.5],fillIntensity:1.12,
      rimColor:0xcbf8ff,rimPos:[-.43,.73,.37],rimIntensity:1.77,
      kickerColor:0x67ccff,kickerPos:[.32,.07,-.82],kickerIntensity:.52,
      envIntensity:.36,ambientIntensity:.16,exposure:1.07,
    } : LIGHTING_PRESETS[preset];
    const targetBg = new Color(spec.backdrop);
    const targetAmbient = new Color(spec.ambientColor);
    const targetKey = new Color(spec.keyColor);
    const targetFill = new Color(spec.fillColor);
    const targetRim = new Color(spec.rimColor);
    const targetKicker = new Color(spec.kickerColor);
    const targetEnv = foldMaterials ? spec.envIntensity : spec.envIntensity + 0.06;
    const targetFloorOpacity = !inline && preset === "dark-rim" ? 1 : 0;

    lightingTimeline?.kill();
    lightingTimeline = null;

    if (options?.instant || prefersReducedMotion()) {
      (scene.background as Color).copy(targetBg);
      ambient.color.copy(targetAmbient);
      ambient.intensity = spec.ambientIntensity;
      key.color.copy(targetKey);
      key.intensity = spec.keyIntensity;
      key.position.set(...spec.keyPos);
      fill.color.copy(targetFill);
      fill.intensity = spec.fillIntensity;
      fill.position.set(...spec.fillPos);
      rim.color.copy(targetRim);
      rim.intensity = spec.rimIntensity;
      rim.position.set(...spec.rimPos);
      kicker.color.copy(targetKicker);
      kicker.intensity = spec.kickerIntensity;
      kicker.position.set(...spec.kickerPos);
      scene.environmentIntensity = targetEnv;
      renderer.toneMappingExposure = spec.exposure;
      floorDisc.material.opacity = targetFloorOpacity;
      render();
      return;
    }

    const bg = scene.background as Color;
    lightingTimeline = gsap.timeline({
      defaults: { duration: DURATION_MED * 0.85, ease: EASE_OUT },
      onUpdate: () => render(),
      onComplete: () => {
        lightingTimeline = null;
        render();
      },
    });
    lightingTimeline
      .to(bg, { r: targetBg.r, g: targetBg.g, b: targetBg.b }, 0)
      .to(ambient.color, { r: targetAmbient.r, g: targetAmbient.g, b: targetAmbient.b }, 0)
      .to(ambient, { intensity: spec.ambientIntensity }, 0)
      .to(key.color, { r: targetKey.r, g: targetKey.g, b: targetKey.b }, 0)
      .to(key, { intensity: spec.keyIntensity }, 0)
      .to(key.position, { x: spec.keyPos[0], y: spec.keyPos[1], z: spec.keyPos[2] }, 0)
      .to(fill.color, { r: targetFill.r, g: targetFill.g, b: targetFill.b }, 0)
      .to(fill, { intensity: spec.fillIntensity }, 0)
      .to(fill.position, { x: spec.fillPos[0], y: spec.fillPos[1], z: spec.fillPos[2] }, 0)
      .to(rim.color, { r: targetRim.r, g: targetRim.g, b: targetRim.b }, 0)
      .to(rim, { intensity: spec.rimIntensity }, 0)
      .to(rim.position, { x: spec.rimPos[0], y: spec.rimPos[1], z: spec.rimPos[2] }, 0)
      .to(kicker.color, { r: targetKicker.r, g: targetKicker.g, b: targetKicker.b }, 0)
      .to(kicker, { intensity: spec.kickerIntensity }, 0)
      .to(kicker.position, { x: spec.kickerPos[0], y: spec.kickerPos[1], z: spec.kickerPos[2] }, 0)
      .to(scene, { environmentIntensity: targetEnv }, 0)
      .to(renderer, { toneMappingExposure: spec.exposure }, 0)
      .to(floorDisc.material, { opacity: targetFloorOpacity }, 0);
  }

  function ensureSketchEdge(part: RenderPart): SketchEdgeOverlay {
    if (part.sketchEdge) return part.sketchEdge;
    const edgeSpec = sketchEdgeSpec(part.region);
    const geometry = new EdgesGeometry(part.mesh.geometry, 24);
    const material = new LineBasicMaterial({
      color: edgeSpec.color,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      toneMapped: false,
    });
    const lines = new LineSegments(geometry, material);
    lines.renderOrder = 3;
    lines.visible = false;
    part.mesh.add(lines);
    part.sketchEdge = { lines, geometry, material, targetOpacity: edgeSpec.opacity };
    return part.sketchEdge;
  }

  function syncBaseTextures(part: RenderPart, assignment: CmfAssignment) {
    const { material } = part;
    const textureKey=assignment.material+(part.refined?"-studio":"");
    if (material.userData.materialPreset !== textureKey) {
      part.baseNormalMap?.dispose();
      part.baseRoughnessMap?.dispose();
      part.baseMap?.dispose();
      const pbr = getPbrTextureSet(assignment.material,part.refined);
      part.baseMap = pbr.albedo;
      part.baseNormalMap = pbr.normalMap;
      part.baseRoughnessMap = pbr.roughnessMap;
      material.userData.materialPreset = textureKey;
    }
    // Use the existing maps, scaling the weave to each panel. No new texture reads.
    const weaveScale=part.refined ? (part.region==="upper.vamp"?.84:part.region==="upper.lateral"||part.region==="upper.medial"?.78:part.region==="upper.heel"?1.05:part.region.startsWith("midsole.")?1.24:1):1;
    const repeat = 1000 * weaveScale / assignment.repeatMm;
    const radians = (assignment.knit?.directionDeg ?? 0) * Math.PI / 180;
    for (const texture of [part.baseMap, part.baseNormalMap, part.baseRoughnessMap]) {
      if (!texture) continue;
      texture.repeat.setScalar(repeat);
      texture.rotation = radians;
    }
    part.baseNormalScale = normalStrengthForMaterial(assignment.material, assignment.knit?.relief ?? 1, foldMaterials);
    if(part.refined)part.baseNormalScale*=assignment.material==="foam"?.74:1.22;
    part.baseSheen = isKnitMaterial(assignment.material) ? (foldMaterials ? (part.refined?.21:.34) : 0.58) : 0;
  }

  function syncPartShaders(part: RenderPart, recipe: CmfPatternRecipe, enabled: boolean) {
    if (part.upperUniforms) syncUpperShaderUniforms(part.upperUniforms, recipe, enabled);
    if (part.midsoleUniforms) syncMidsoleShaderUniforms(part.midsoleUniforms, recipe, enabled);
  }

  function applyMaterial(part: RenderPart, assignment: CmfAssignment, recipe: CmfPatternRecipe) {
    const { material } = part;
    const finish = FINISHES[assignment.finish];
    const isFrosted = assignment.finish === "frosted";
    const wasTransmissive = material.transmission > 0;
    syncBaseTextures(part, assignment);
    syncPartShaders(part, recipe, true);

    material.color.set(assignment.color);
    material.emissive.set(0x000000);
    material.emissiveIntensity = 0;
    material.roughness = isFrosted ? 0.30 : finish.roughness;
    material.clearcoat = isFrosted ? 0.18 : finish.clearcoat;
    material.clearcoatRoughness = Math.max(0.15, finish.roughness * 0.75);
    material.sheen = part.baseSheen;
    material.sheenColor.set(assignment.color);
    material.sheenRoughness = 0.76;
    material.wireframe = false;
    material.opacity = 1;
    material.transparent = false;
    material.depthWrite = true;
    material.polygonOffset = false;

    if (isFrosted) {
      material.transmission = 0.56;
      material.ior = 1.48;
      material.thickness = 0.008;
      material.attenuationDistance = 0.035;
      material.attenuationColor.set(assignment.color);
    } else {
      material.transmission = 0;
      material.thickness = 0;
    }

    const mapsChanged =
      material.map !== part.baseMap ||
      material.normalMap !== part.baseNormalMap ||
      material.roughnessMap !== part.baseRoughnessMap ||
      material.bumpMap !== null;
    material.map = part.baseMap;
    material.normalMap = part.baseNormalMap;
    material.roughnessMap = part.baseRoughnessMap;
    material.normalScale.set(part.baseNormalScale, part.baseNormalScale);
    material.bumpMap = null;
    material.bumpScale = 0;
    if (mapsChanged || wasTransmissive !== isFrosted) {
      material.needsUpdate = true;
    }
  }

  function applyProcess(part: RenderPart, assignment: CmfAssignment) {
    const { mesh, material, layer } = part;
    if (layer === "film") {
      const film = assignment.film;
      mesh.visible = Boolean(film?.enabled && film.strength > 0);
      if (!film) return;
      material.color.set(film.tint);
      material.opacity = film.strength;
      material.roughness = part.refined ? .75-film.gloss*.47 : 0.86 - film.gloss * 0.68;
      material.clearcoat=part.refined?.32:.58;
      material.clearcoatRoughness = 0.72 - film.gloss * 0.61;
    } else {
      const print = assignment.print;
      mesh.visible = Boolean(print?.enabled);
      if (!print) return;
      material.color.set(print.color);
      if(part.region==="upper.heel"&&!part.material.forceSinglePass) material.color.lerp(new Color(assignment.color),part.refined?.73:.52);
      material.roughness = 0.86 - print.gloss * 0.71;
      material.bumpScale = (part.refined ? .000055 : foldMaterials ? 0.00042 : 0.0032) * print.relief;
      material.specularIntensity = foldMaterials ? 0.28 + print.gloss * 0.45 : 0.48 + print.gloss * 0.52;
    }
  }

  function paletteForFrame(project: CmfProject, frameIndex: number): Record<string, CmfAssignment> {
    if (models.kind === "forms") return models.entries[frameIndex].recipe?.assignments??models.assignments;
    return project.variants[preview ? previewVariant : VARIANT_IDS[frameIndex]].assignments;
  }

  function patternRecipeForFrame(project: CmfProject, frameIndex: number): CmfPatternRecipe {
    if (models.kind === "forms") return models.entries[frameIndex].recipe?.patternRecipe??models.patternRecipe ?? defaultPatternRecipe("A");
    const vid = preview ? previewVariant : VARIANT_IDS[frameIndex];
    return project.variants[vid].patternRecipe ?? defaultPatternRecipe(vid);
  }

  function setRevealStage(stage: CmfRevealStage, options?: { instant?: boolean }) {
    revealStage = stage;
    revealTimeline?.kill();
    revealTimeline = null;

    const instant = Boolean(options?.instant) || prefersReducedMotion();
    const duration = instant ? 0 : DURATION_MED * 0.9;

    const tl = instant ? null : gsap.timeline({
      defaults: { duration, ease: EASE_OUT },
      onUpdate: () => render(),
      onComplete: () => {
        revealTimeline = null;
        render();
      },
    });
    if (tl) revealTimeline = tl;

    frames.forEach(({ parts }, frameIndex) => {
      const palette = paletteForFrame(lastProject, frameIndex);
      const patternRecipe = patternRecipeForFrame(lastProject, frameIndex);
      for (const part of parts) {
        const assignment = palette[part.region];
        const isUpper = part.region.startsWith("upper.");

        if (part.layer !== "base") {
          if (stage === "cmf" && !preview?.detail) {
            applyProcess(part, assignment);
            if (tl && part.mesh.visible) {
              const targetOpacity = part.layer === "film" ? (assignment.film?.strength ?? 0.25) : 1;
              if (part.layer === "film") {
                part.material.opacity = 0;
                tl.to(part.material, { opacity: targetOpacity }, 0);
              }
            }
          } else {
            part.mesh.visible = false;
          }
          continue;
        }

        const { material } = part;
        syncBaseTextures(part, assignment);

        if (stage === "sketch") {
          syncPartShaders(part, patternRecipe, false);
          const isFold = part.region === "midsole.folds" || part.region === "midsole.heel";
          const targetColor = new Color(isUpper ? "#9cabb6" : isFold ? "#0e1520" : "#090c12");
          const targetEmissive = new Color(isUpper ? "#94a3b8" : isFold ? "#1e3a5f" : "#0a101a");
          const targetEmissiveIntensity = isUpper ? 0.16 : isFold ? 0.22 : 0.10;
          const targetOpacity = isUpper ? 0.08 : 0.24;

          const hadMaps =
            material.map !== null ||
            material.normalMap !== null ||
            material.roughnessMap !== null ||
            material.bumpMap !== null ||
            material.transmission > 0;
          material.map = null;
          material.normalMap = null;
          material.roughnessMap = null;
          material.bumpMap = null;
          material.bumpScale = 0;
          material.sheen = 0;
          material.transmission = 0;
          material.thickness = 0;
          material.wireframe = isUpper;
          material.transparent = true;
          material.depthWrite = false;
          material.polygonOffset = !isUpper;
          material.polygonOffsetFactor = !isUpper ? 1 : 0;
          material.polygonOffsetUnits = !isUpper ? 1 : 0;
          if (hadMaps || !material.transparent) material.needsUpdate = true;

          const edge = !isUpper ? ensureSketchEdge(part) : null;
          if (edge) edge.lines.visible = true;

          if (instant || !tl) {
            material.color.copy(targetColor);
            material.emissive.copy(targetEmissive);
            material.emissiveIntensity = targetEmissiveIntensity;
            material.opacity = targetOpacity;
            material.roughness = 0.68;
            material.clearcoat = 0;
            if (edge) edge.material.opacity = edge.targetOpacity;
          } else {
            tl.to(material.color, { r: targetColor.r, g: targetColor.g, b: targetColor.b }, 0)
              .to(material.emissive, { r: targetEmissive.r, g: targetEmissive.g, b: targetEmissive.b }, 0)
              .to(material, {
                emissiveIntensity: targetEmissiveIntensity,
                opacity: targetOpacity,
                roughness: 0.68,
                clearcoat: 0,
              }, 0);
            if (edge) {
              tl.to(edge.material, { opacity: edge.targetOpacity }, 0);
            }
          }
          continue;
        }

        if (stage === "solid") {
          syncPartShaders(part, patternRecipe, false);
          const clay = solidClaySpec(part.region);
          const targetColor = new Color(isUpper ? "#9cabb6" : clay.color);
          const targetEmissive = new Color(isUpper ? "#000000" : clay.emissive);
          const targetEmissiveIntensity = isUpper ? 0 : clay.emissiveIntensity;
          const targetOpacity = isUpper ? 0.30 : 1;
          const targetRoughness = isUpper ? 0.38 : clay.roughness;
          const targetClearcoat = isUpper ? 0.10 : 0.05;

          const hadMaps =
            material.map !== null ||
            material.normalMap !== null ||
            material.roughnessMap !== null ||
            material.bumpMap !== null ||
            material.transmission > 0;
          material.map = null;
          material.normalMap = null;
          material.roughnessMap = null;
          material.bumpMap = null;
          material.bumpScale = 0;
          material.sheen = 0;
          material.transmission = 0;
          material.thickness = 0;
          material.wireframe = false;
          material.polygonOffset = false;
          if (isUpper) {
            material.transparent = true;
            material.depthWrite = false;
          } else if (instant || material.opacity >= 0.99) {
            material.transparent = false;
            material.depthWrite = true;
          } else {
            material.transparent = true;
            material.depthWrite = false;
          }
          if (hadMaps) material.needsUpdate = true;

          const edge = part.sketchEdge;
          if (instant || !tl) {
            material.color.copy(targetColor);
            material.emissive.copy(targetEmissive);
            material.emissiveIntensity = targetEmissiveIntensity;
            material.opacity = targetOpacity;
            material.roughness = targetRoughness;
            material.clearcoat = targetClearcoat;
            if (edge) {
              edge.material.opacity = 0;
              edge.lines.visible = false;
            }
          } else {
            tl.to(material.color, { r: targetColor.r, g: targetColor.g, b: targetColor.b }, 0)
              .to(material.emissive, { r: targetEmissive.r, g: targetEmissive.g, b: targetEmissive.b }, 0)
              .to(material, {
                emissiveIntensity: targetEmissiveIntensity,
                opacity: targetOpacity,
                roughness: targetRoughness,
                clearcoat: targetClearcoat,
                onComplete: () => {
                  if (!isUpper && revealStage === "solid") {
                    material.transparent = false;
                    material.depthWrite = true;
                    material.needsUpdate = true;
                  }
                },
              }, 0);
            if (edge) {
              tl.to(edge.material, {
                opacity: 0,
                onComplete: () => {
                  if (revealStage !== "sketch") edge.lines.visible = false;
                },
              }, 0);
            }
          }
          continue;
        }

        // stage === "cmf"
        const finish = FINISHES[assignment.finish];
        const isFrosted = assignment.finish === "frosted";
        const targetColor = new Color(assignment.color);
        const targetRoughness = isFrosted ? 0.30 : finish.roughness;
        const targetClearcoat = isFrosted ? 0.18 : finish.clearcoat;
        const targetTransmission = isFrosted ? 0.56 : 0;
        const edge = part.sketchEdge;

        if (instant || !tl) {
          applyMaterial(part, assignment, patternRecipe);
          if (edge) {
            edge.material.opacity = 0;
            edge.lines.visible = false;
          }
        } else {
          syncPartShaders(part, patternRecipe, true);
          const mapsNeedRestore =
            material.map !== part.baseMap ||
            material.normalMap !== part.baseNormalMap ||
            material.roughnessMap !== part.baseRoughnessMap ||
            material.bumpMap !== null;
          const wasTransmissive = material.transmission > 0;
          material.wireframe = false;
          material.polygonOffset = false;
          material.map = part.baseMap;
          material.normalMap = part.baseNormalMap;
          material.roughnessMap = part.baseRoughnessMap;
          material.normalScale.set(part.baseNormalScale, part.baseNormalScale);
          material.bumpMap = null;
          material.bumpScale = 0;
          material.sheenColor.set(assignment.color);
          material.sheenRoughness = 0.76;
          material.clearcoatRoughness = Math.max(0.15, finish.roughness * 0.75);
          if (isFrosted) {
            material.ior = 1.48;
            material.thickness = 0.008;
            material.attenuationDistance = 0.035;
            material.attenuationColor.set(assignment.color);
          }
          if (material.opacity < 0.99) {
            material.transparent = true;
            material.depthWrite = false;
          }
          if (mapsNeedRestore || wasTransmissive !== isFrosted) {
            material.needsUpdate = true;
          }
          tl.to(material.color, { r: targetColor.r, g: targetColor.g, b: targetColor.b }, 0)
            .to(material.emissive, { r: 0, g: 0, b: 0 }, 0)
            .to(material, {
              emissiveIntensity: 0,
              opacity: 1,
              roughness: targetRoughness,
              clearcoat: targetClearcoat,
              sheen: part.baseSheen,
              transmission: targetTransmission,
              onComplete: () => {
                if (revealStage === "cmf") {
                  material.transparent = false;
                  material.depthWrite = true;
                  if (!isFrosted) material.thickness = 0;
                  material.needsUpdate = true;
                }
              },
            }, 0);
          if (edge) {
            tl.to(edge.material, {
              opacity: 0,
              onComplete: () => {
                if (revealStage !== "sketch") edge.lines.visible = false;
              },
            }, 0);
          }
        }
      }
    });

    if (instant) render();
    syncTechOverlaysVisibility();
  }

  function ensureBridgePartition(): BridgeFacetPartition | null {
    if (bridgePartition) return bridgePartition;
    const hostMesh = frames[0]?.bridgeHostMesh;
    if (!hostMesh) return null;
    bridgePartition = partitionBridgeFacets(hostMesh.geometry, 18);
    return bridgePartition;
  }

  function syncTechOverlaysVisibility() {
    const showOverlays = revealStage !== "sketch";
    for (const frame of frames) {
      if (frame.bridgeAccentMesh) {
        frame.bridgeAccentMesh.visible = showOverlays;
      }
      for (const shield of frame.dustShields) {
        shield.mesh.visible = !!shields[frames.indexOf(frame)] && showOverlays;
      }
      if (frame.forceFlow) {
        frame.forceFlow.group.visible = forceFlowEnabled;
      }
    }
  }

  function setBridgeFacetAccent(first?:BridgeFacetAccentOptions,...others:(BridgeFacetAccentOptions|undefined)[]) {
    accents=others.length?[first,...others]:frames.map(()=>first);
    for (const [i,frame] of frames.entries()) {
      const options=accents[i];
      const partition=options?.enabled&&frame.bridgeHostMesh?(models.kind==="forms"?partitionBridgeFacets(frame.bridgeHostMesh.geometry,18):ensureBridgePartition()):null;
      if (frame.bridgeAccentMesh) {
        frame.bridgeAccentMesh.removeFromParent();
        frame.bridgeAccentMesh.geometry.dispose();
        (frame.bridgeAccentMesh.material as MeshPhysicalMaterial).dispose();
        frame.bridgeAccentMesh = null;
      }
      if (options?.enabled && partition && partition.clusterCount > 0 && frame.bridgeHostMesh) {
        const mesh = partition.createFacetMesh(options.facetIndex, options.color);
        mesh.userData.cmfOverlay = "bridge-facet";
        mesh.visible = revealStage !== "sketch";
        frame.bridgeHostMesh.add(mesh);
        frame.bridgeAccentMesh = mesh;
      }
    }
    if(differenceOnly)updateDifferences();render();
  }

  function getBridgeFacetCount(): number {
    return ensureBridgePartition()?.clusterCount ?? 0;
  }

  function setDustShield(...values:boolean[]) {
    shields=values;
    for (const [i,frame] of frames.entries()) {
      const enabled=!!values[i];
      if (enabled && frame.dustShields.length === 0) {
        for (const part of frame.parts) {
          if (part.layer !== "base" || part.region !== "midsole.window" || part.mesh.name==="cmf_midsole_inlay") continue;
          const geometry = buildInflatedWindowGeometry(part.mesh.geometry, 0.00045);
          const material = new MeshPhysicalMaterial({
            color: "#d4e3df",
            transmission: 0.62,
            roughness: 0.22,
            metalness: 0,
            ior: 1.48,
            thickness: 0.008,
            transparent: true,
            opacity: 0.72,
            clearcoat: 0.24,
            clearcoatRoughness: 0.2,
            attenuationDistance: 0.032,
            attenuationColor: new Color("#bed6d0"),
            side: DoubleSide,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -1,
            polygonOffsetUnits: -1,
          });
          const shieldMesh = new Mesh(geometry, material);
          shieldMesh.name = "cmf_dust_shield_tpu";
          shieldMesh.renderOrder = 3;
          shieldMesh.userData.cmfOverlay = "dust-shield";

          const edgeGeometry = new EdgesGeometry(geometry, 32);
          const edgeMaterial = new LineBasicMaterial({
            color: "#94d2bd",
            transparent: true,
            opacity: 0.34,
            depthWrite: false,
            toneMapped: false,
          });
          const edges = new LineSegments(edgeGeometry, edgeMaterial);
          edges.renderOrder = 4;
          edges.userData.cmfHelper = true;
          shieldMesh.add(edges);

          part.mesh.add(shieldMesh);
          frame.dustShields.push({ mesh: shieldMesh, edges, geometry, edgeGeometry, material, edgeMaterial });
        }
      }
      for (const shield of frame.dustShields) {
        shield.mesh.visible = enabled && revealStage !== "sketch";
      }
    }
    render();
  }

  function setForceFlow(enabled: boolean) {
    forceFlowEnabled = enabled;
    for (const frame of frames) {
      if (enabled && !frame.forceFlow) {
        const localBox = new Box3().setFromObject(frame.root).translate(frame.root.position.clone().negate());
        frame.forceFlow = createForceFlowGroup(localBox);
        frame.root.add(frame.forceFlow.group);
      }
      if (frame.forceFlow) {
        frame.forceFlow.group.visible = enabled;
      }
    }
    render();
  }

  async function exportBakedGlb(variant: VariantId = "A"): Promise<Blob> {
    const frameIndex = models.kind === "cmf" ? VARIANT_IDS.indexOf(variant) : 0;
    const sourceFrame = frames[Math.max(0, Math.min(frames.length - 1, frameIndex))];
    if (!sourceFrame) throw new Error("没有可导出的 3D 鞋体场景。");

    const exportRoot = new Group();
    exportRoot.name = "SUPER_A_CMF_BAKED";
    const recipe = recipeAt(lastProject, frameIndex);
    const m = frameManifest(frameIndex);
    const study = studyFor(m);
    exportRoot.userData = {
      sourceSha: m.sha256,
      revision: m.revision,
      upper: recipe.detailEdition ?? "original",
      recipe: recipe.name,
      foldColors: recipe.foldColors,
      ...(study
        ? {
            paper: study.paper,
            sourceHash: study.sourceHash,
            soleSha256: study.soleSha256,
            referencePages: study.referencePages,
            lineage: study.lineage,
            pattern: recipe.patternRecipe,
          }
        : {}),
    };
    const bakedGeometry: BufferGeometry[] = [];
    const images = new Map<object, HTMLCanvasElement>();
    const roughImages = new Map<object, HTMLCanvasElement>();
    const tempTextures: CanvasTexture[] = [];
    const tempMaterials: MeshPhysicalMaterial[] = [];

    try {
      sourceFrame.root.updateMatrixWorld(true);
      sourceFrame.root.traverse((node) => {
        if (!(node instanceof Mesh)) return;
        if (!node.visible || node.userData.cmfHelper) return;
        // Skip non-mesh helper children (e.g. force-flow overlay meshes)
        let ancestor = node.parent;
        while (ancestor) {
          if (ancestor.userData?.cmfHelper) return;
          ancestor = ancestor.parent;
        }

        const clone = new Mesh(node.geometry);
        clone.name = node.name || "cmf_mesh";
        node.matrixWorld.decompose(clone.position, clone.quaternion, clone.scale);

        const srcMat = node.material;
        if (srcMat instanceof MeshPhysicalMaterial) {
          const bakedMat = srcMat.clone();
          tempMaterials.push(bakedMat);
          if (bakedMat.emissive.getHex() === 0) bakedMat.emissiveIntensity = 1;
          if (!bakedMat.bumpMap) bakedMat.bumpScale = 1;
          for (const slot of ["map", "bumpMap", "normalMap", "roughnessMap"] as const) {
            const texture = bakedMat[slot];
            if (!(texture instanceof DataTexture)) continue;
            const pack = slot === "roughnessMap" && !bakedMat.metalnessMap;
            const map = dataTextureToCanvas(texture, pack ? roughImages : images, pack);
            if (map) tempTextures.push(map);
            bakedMat[slot] = map;
            if (pack) bakedMat.metalnessMap = map;
          }
          if (node.name === "cmf_midsole_folds" && recipe.foldColors && foldZones(m).length) {
            clone.geometry = bakeFoldColors(node.geometry, foldZones(m), recipe);
            bakedGeometry.push(clone.geometry);
            bakedMat.vertexColors = true;
            bakedMat.color.set(0xffffff);
          }
          const panel = sourceFrame.parts.find((p) => p.mesh === node);
          if (study && panel) {
            clone.userData = { cmfRegion: panel.region, cmfLayer: panel.layer };
          }
          if (bakedMat.normalMap || (study && panel?.upperUniforms)) {
            if (clone.geometry === node.geometry) {
              clone.geometry = node.geometry.clone();
              bakedGeometry.push(clone.geometry);
            }
            if (bakedMat.normalMap) tangentFrame(clone.geometry);
            if (study && panel?.upperUniforms) {
              bakeKnit(renderer, clone.geometry, node.matrixWorld, bakedMat.color, panel.upperUniforms);
              bakedMat.vertexColors = true;
            }
          }
          clone.material = bakedMat;
        } else {
          clone.material = Array.isArray(srcMat) ? srcMat[0] : srcMat;
        }
        exportRoot.add(clone);
      });

      const exporter = new GLTFExporter();
      const buffer = await exporter.parseAsync(exportRoot, { binary: true });
      if (!(buffer instanceof ArrayBuffer)) {
        throw new Error("GLTFExporter 未返回二进制 GLB 数据。");
      }
      return new Blob([buffer], { type: "model/gltf-binary" });
    } finally {
      for (const g of bakedGeometry) g.dispose();
      for (const t of tempTextures) t.dispose();
      for (const m of tempMaterials) m.dispose();
    }
  }

  function syncHighlights() {
    for (const entry of highlights) {
      entry.mesh.visible = previewHighlighted && (!activeFocusParts || !entry.part || activeFocusParts.has(entry.part));
    }
  }

  function update(project: CmfProject) {
    lastProject = project;
    frames.forEach(({ parts }, index) => {
      const variant=recipeAt(project,index);
      const palette = paletteForFrame(project, index);
      const patternRecipe = patternRecipeForFrame(project, index);
      for (const part of parts) {
        if (preview?.detail && revealStage === "solid") {
          syncPartShaders(part, patternRecipe, false);
          const clay = solidClaySpec(part.region);
          part.material.color.set(clay.color);
          part.material.emissive.set(clay.emissive);
          part.material.emissiveIntensity = clay.emissiveIntensity;
          part.material.roughness = clay.roughness;
          continue;
        }
        const assignment = palette[part.region];
        if (!assignment) continue;
        part.colorBands?.(variant);
        const builtIn=!!studyFor(frameManifest(index));
        const detailed=builtIn||variant.detailEdition==="studio-1";
        if(part.refined!==detailed){
          part.refined=detailed;
          if(!builtIn&&hasRevision(part.mesh.name)){
            let geom=part.original;
            if(detailed){
              if(!foldZones(frameManifest(index)).length)throw Error("鞋面展示版本不匹配");
              if(!tailored.has(geom))tailored.set(geom,tailorUpper(part.mesh.name,geom));
              geom=tailored.get(geom)!;
            }
            part.mesh.geometry=geom;
            if(part.contour){
              part.contour.geometry.dispose();
              part.contour.geometry=sectionLines(geom,cutPlane.clone().applyMatrix4(part.mesh.matrixWorld.clone().invert()));
            }
          }
        }
        if (part.layer === "base") {
          if (revealStage === "cmf") {
            applyMaterial(part, assignment, patternRecipe);
          } else {
            syncBaseTextures(part, assignment);
            syncPartShaders(part, patternRecipe, false);
          }
        } else if (revealStage === "cmf") {
          applyProcess(part, assignment);
        } else {
          part.mesh.visible = false;
        }
      }
    });
    if(differenceOnly)updateDifferences();
    if (previousView !== project.view) {
      const firstFrame = previousView === undefined;
      setView(project.view, { instant: firstFrame });
      return;
    }
    render();
  }

  let pointer: { x: number; y: number } | null = null;
  function start(event: PointerEvent) {
    pointer = event.isPrimary && event.button === 0 ? { x: event.clientX, y: event.clientY } : null;
  }
  let hint:HTMLDivElement|undefined;
  const stopLocale=subscribeLanguage(()=>{
    renderer.domElement.setAttribute("aria-label",uiText(previewLabel));
    if(hint?.dataset.label)hint.textContent=uiText(hint.dataset.label);
  });
  let outline:LineSegments<EdgesGeometry,LineBasicMaterial>|undefined;
  const rangeOutlines:LineSegments<EdgesGeometry,LineBasicMaterial>[]=[];
  function focusPart(region:string,v:VariantId,zone?:FoldZone){
    const mesh=frames[VARIANT_IDS.indexOf(v)]?.parts.find(p=>p.layer==="base"&&p.region===region)?.mesh;
    if(!mesh||previousView==="section")return;
    const b=new Box3().setFromObject(mesh);
    if(zone){
      const position=mesh.geometry.getAttribute("position"),pt=new Vector3();
      b.makeEmpty();
      for(let i=zone.first*3;i<(zone.first+zone.count)*3;i++)b.expandByPoint(pt.fromBufferAttribute(position,i).applyMatrix4(mesh.matrixWorld));
    }
    const target=b.getCenter(new Vector3());
    const high=/lace|tongue|vamp/.test(region);
    const dir=new Vector3(region.includes("heel")?-.48:high?.65:.2,high?3.2:.17,(region.includes("medial")?-1:1)*(negativeSide?-1:1)).normalize();
    if(high)target.y=b.max.y;
    else target.z=dir.z>0?b.max.z:b.min.z;
    const distance=high?span.length()*.86:Math.max(span.length()*.37,Math.min(span.length()*.81,b.getSize(new Vector3()).length()*1.65));
    cameraTimeline?.kill();cameraTimeline=null;
    controls.target.copy(target);camera.position.copy(target).addScaledVector(dir,distance);
    camera.lookAt(target);syncControls();render();
  }
  function zoneEdges(mesh:Mesh,zones?:readonly FoldZone[]){
    if(!zones)return new EdgesGeometry(mesh.geometry,26);
    const geo=new BufferGeometry(),pos=mesh.geometry.attributes.position;
    const data=new Float32Array(zones.reduce((n,z)=>n+9*z.count,0));
    let cursor=0;
    for(const z of zones){
      data.set(pos.array.subarray(z.first*9,(z.first+z.count)*9),cursor);
      cursor+=z.count*9;
    }
    geo.setAttribute("position",new BufferAttribute(data,3));
    const edges=new EdgesGeometry(geo,22);
    geo.dispose();return edges;
  }
  function highlightRegion(v:VariantId,region:string,zones?:readonly FoldZone[]){
    clearHint();
    for(const part of frames[VARIANT_IDS.indexOf(v)]?.parts??[]){
      if(part.layer!=="base"||part.region!==region)continue;
      const edges=new LineSegments(zoneEdges(part.mesh,zones),new LineBasicMaterial({
        color:0x55dbd6,transparent:true,opacity:.94,depthWrite:false,toneMapped:false
      }));
      part.mesh.add(edges);
      rangeOutlines.push(edges);
    }
    hintTimer=window.setTimeout(clearHint,3500);
    render();
  }
  let hintTimer:number|undefined;
  function clearHint(){
    if(!hint&&!rangeOutlines.length)return;
    for(const edge of rangeOutlines.splice(0)){edge.removeFromParent();edge.geometry.dispose();edge.material.dispose()}
    clearTimeout(hintTimer);
    hint?.remove();hint=undefined;
    outline?.removeFromParent();outline?.geometry.dispose();outline?.material.dispose();outline=undefined;
    render();
  }
  function mark(hit:Mesh,id:string,x:number,y:number,zone?:FoldZone){
    clearHint();
    hint=document.createElement("div");
    hint.className="region-hint";
    hint.dataset.label=zone?.name??lastProject.asset.manifest.regions.find(r=>r.id===id)?.label??id;
    hint.textContent=uiText(hint.dataset.label);
    hint.style.left=x+"px"; hint.style.top=y+"px";
    if(x>size.width*.65)hint.classList.add("hint-left");
    if(y<95)hint.classList.add("hint-below");
    host.appendChild(hint);
    outline=new LineSegments(zoneEdges(hit,zone?[zone]:undefined),new LineBasicMaterial({
      color:0x55dbd6,transparent:true,opacity:0.78,depthWrite:false,toneMapped:false
    }));
    hit.add(outline);render();
    hintTimer=window.setTimeout(clearHint,1800);
  }
  controls.addEventListener("start",clearHint);
  function pick(event: PointerEvent) {
    if (models.kind === "preview" || !pointer || !event.isPrimary || Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) > 5) {
      pointer = null;
      return;
    }
    pointer = null;
    const rect = renderer.domElement.getBoundingClientRect();
    const x = event.clientX - rect.left, y = rect.bottom - event.clientY;
    const panels = layout(size.width,size.height,stacked);
    const index = solo?VARIANT_IDS.indexOf(solo):split!==null?(x<split*size.width/100?0:1):panels.findIndex(t=>x>=t.x&&y>=t.y&&x<t.x+t.width&&y<t.y+t.height);
    if(index<0)return;
    const variant=VARIANT_IDS[index];
    const tile = panels[index];
    camera.aspect = tile.width / tile.height;
    camera.updateProjectionMatrix();
    ray.setFromCamera(new Vector2(2 * (x - tile.x) / tile.width - 1, 2 * (y - tile.y) / tile.height - 1), previousView==="section"||(inspecting&&previousView==="lateral")?sectionCamera:camera);
    const hit = ray.intersectObject(frames[index].root, true).find(item =>
      item.object.visible && item.object.userData.cmfLayer==="base" && item.object instanceof Mesh && item.object.material.visible &&
      (previousView!=="section"||cutPlane.distanceToPoint(item.point)>=0));
    if(hit){
      const id=String(hit.object.userData.cmfRegion);
      if(models.kind==="forms"){models.onPick?.(index,id,hit.point.x/span.x,hit.point.y/span.y,hit.object.name,hit.faceIndex??undefined);return}
      const zone=zoneAt(frameManifest(index),hit.object.name,hit.faceIndex??undefined);
      models.onPick(variant,id,zone);
      if(revealStage==="cmf")mark(hit.object as Mesh,id,x,rect.height-y,zone);
    }else if(models.kind==="cmf")models.onBlank?.();
  }
  const redraw = () => render();
  renderer.domElement.addEventListener("pointerdown", start);
  renderer.domElement.addEventListener("pointerup", pick);
  controls.addEventListener("change", redraw);

  function resize() {
    if(paused)return;
    const width = Math.max(2, Math.floor(host.clientWidth));
    const height = Math.max(2, Math.floor(host.clientHeight));
    if (width === size.width && height === size.height) return;
    const previousPanel = layout(size.width,size.height,stacked)[0];
    const dir = camera.position.clone().sub(controls.target).normalize();
    const previousDistance = cameraDistance(dir, controls.target, previousPanel);
    size = { width, height };
    stacked = width <= STACK_AT && (models.kind!=="forms"||height>width*.92);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    if (!previousView) return;
    if(inspecting&&layers.mode==="unit"){ setView(previousView,{instant:true}); return; }
    const distance = cameraDistance(dir, controls.target, layout(width,height,stacked)[0]);
    const factor = distance / previousDistance;
    if (Number.isFinite(factor) && factor > 0) {
      camera.position.sub(controls.target).multiplyScalar(factor).add(controls.target);
      controls.update();
    }
    render();
  }

  const observer = new ResizeObserver(resize);
  function suspend(value:boolean) {
    if(paused===value)return;
    paused=value;
    for(const t of [lightingTimeline,cameraTimeline,revealTimeline])if(t)value?t.pause():t.resume();
    if(value) observer.disconnect();
    else {observer.observe(host);batch(resize)}
  }
  observer.observe(host);
  resize();
  update(initial);
  if (preview?.detail) {
    setRevealStage("solid", { instant: true });
  }

  function reportRows(project:CmfProject){
    const m=project.asset.manifest;
    const local=project.variants.A.foldColors||project.variants.B.foldColors;
    const zones=local?foldZones(m):[];
    return m.regions.flatMap(region=>region.id===foldRegion&&zones.length?
      zones.map(z=>({id:region.id,label:z.name,zone:z.id})):[{id:region.id,label:region.label,zone:""}]);
  }
  async function comparisonPng(): Promise<Blob> {
    const project = lastProject;
    const { manifest } = project.asset;
    const page = document.createElement("canvas");
    const forms = models.kind === "forms" ? models.entries : undefined;
    const rows=reportRows(project);
    page.width = forms ? 1920 : 1680;
    const margin = 44, sceneWidth = page.width - margin * 2, sceneHeight = forms ? 440 : 490, sceneTop = 156;
    const rowHeight = 44;
    page.height = sceneTop + sceneHeight + (forms ? 75 : 80 + rows.length * rowHeight);
    const ctx = page.getContext("2d");
    if (!ctx) throw new Error("无法生成对比图画布。");

    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, page.width, page.height);
    ctx.fillStyle = "#FFFFFF";
    ctx.font = '700 42px "Inter", "Microsoft YaHei", sans-serif';
    ctx.fillText(uiText(forms ? "SUPER A · 三款形态对照" : manifest.assembly ? "SUPER A · 整鞋 CMF 对比" : "折纸鞋底 · CMF 对比"), margin, 69);
    ctx.fillStyle = "#7B8494";
    ctx.font = '21px "Inter", "Microsoft YaHei", sans-serif';
    const { length, width, height } = manifest.dimensionsMm;
    const dimensions = [length, width, height].map(value => Number(value.toFixed(3))).join(" × ");
    const geometry = manifest.assembly
      ? manifest.assembly.upperRevision + "  /  " + manifest.assembly.soleRevision
      : manifest.revision;
    ctx.fillText(
      forms
        ? uiText("共用鞋面   /   280 × 105 mm   /   同步视角与棚拍光")
        : geometry + "   /   " + dimensions + " mm   /   " + uiText("同步视角与") + " " + currentLighting,
      margin,
      107,
    );

    const screenPosition = camera.position.clone();
    const direction = screenPosition.clone().sub(controls.target).normalize();
    const screenFit = cameraDistance(direction, controls.target, layout(size.width,size.height,stacked)[0]);
    const exportFit = cameraDistance(direction, controls.target, layout(sceneWidth,sceneHeight,false)[0]);
    camera.position.sub(controls.target).multiplyScalar(exportFit / screenFit).add(controls.target);
    renderer.setPixelRatio(1);
    renderer.setSize(sceneWidth, sceneHeight, false);
    try {
      render(sceneWidth, sceneHeight, false);
      ctx.drawImage(renderer.domElement, margin, sceneTop, sceneWidth, sceneHeight);
    } finally {
      camera.position.copy(screenPosition);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(size.width, size.height, false);
      render();
    }
    ctx.fillStyle = "rgba(255, 255, 255, 0.12)";
    for (let i = 1; i < count; i++) ctx.fillRect(margin + sceneWidth * i / count - 1, sceneTop, 2, sceneHeight);

    if (forms) {
      forms.forEach(({ label, revision }, index) => {
        const x = margin + sceneWidth * index / count + 17;
        ctx.fillStyle = "#F3F5F8";
        ctx.font = '700 26px "Inter", "Microsoft YaHei", sans-serif';
        ctx.fillText(uiText(label), x, sceneTop - 14);
        ctx.fillStyle = "#94A3B8";
        ctx.font = '20px "JetBrains Mono", "Microsoft YaHei", monospace';
        ctx.fillText(revision, x, sceneTop + sceneHeight + 35);
      });
    } else VARIANT_IDS.forEach((id, index) => {
      const x = margin + index * (sceneWidth / 2);
      ctx.fillStyle = index === 0 ? "#FFFFFF" : "#B8C0CC";
      ctx.font = '700 26px "Inter", "Microsoft YaHei", sans-serif';
      ctx.fillText(id + "  " + designName(variantTitle(project, id))+" · "+uiText("鞋面")+" "+uiText(editionName(project.variants[id])), x + 17, sceneTop - 14, sceneWidth / 2 - 35);
      rows.forEach((region, row) => {
        const r=project.variants[id],a=r.assignments[region.id];
        const entry={...a,color:r.foldColors?.[region.zone]??a.color};
        const y = sceneTop + sceneHeight + 36 + row * rowHeight;
        ctx.fillStyle = entry.color;
        ctx.fillRect(x + 17, y - 17, 28, 22);
        ctx.strokeStyle = "rgba(255, 255, 255, 0.25)";
        ctx.strokeRect(x + 17.5, y - 16.5, 27, 21);
        ctx.fillStyle = "#CBD5E1";
        ctx.font = '20px "Inter", "Microsoft YaHei", sans-serif';
        const film = entry.film?.enabled ? uiText("覆膜") : "";
        const print = entry.print?.enabled ? uiText("胶印") + " " + entry.print.color.toUpperCase() : "";
        const details = [uiText(region.label), entry.color.toUpperCase(), uiText(MATERIALS[entry.material].label),
          uiText(FINISHES[entry.finish].label), film, print, entry.sampleId,entry.recheck?uiText("待复核"):""].filter(Boolean).join("  ·  ");
        ctx.fillText(details, x + 58, y, sceneWidth / 2 - 76);
      });
    });
    return new Promise((resolve, reject) => page.toBlob(blob => {
      if (blob) resolve(blob);
      else reject(new Error("无法生成对比图。"));
    }, "image/png"));
  }

  async function techPackPng(options?: TechPackExportOptions): Promise<Blob> {
    const project = lastProject;
    const { manifest } = project.asset;
    const atssl = manifest.revision.startsWith("lab-") ? options?.atssl ?? null : null;
    const page = document.createElement("canvas");
    page.width = 1920;
    const margin = 44;
    const sceneTop = 148;
    const sceneWidth = page.width - margin * 2;
    const sceneHeight = 520;
    const atsslHeight = atssl ? 132 : 0;
    const bomCols = 2;
    const rows=reportRows(project);
    const bomRows = Math.ceil(rows.length / bomCols);
    const bomTop = sceneTop + sceneHeight + 48 + atsslHeight;
    page.height = bomTop + 62 + bomRows * 46 + 116;

    const ctx = page.getContext("2d");
    if (!ctx) throw new Error("无法生成 Tech-Pack 评审单画布。");

    // SpaceX Mission Dark Background
    ctx.fillStyle = "#030406";
    ctx.fillRect(0, 0, page.width, page.height);

    // Header Bar
    ctx.fillStyle = "#080a0f";
    ctx.fillRect(0, 0, page.width, 118);
    ctx.fillStyle = "rgba(255, 255, 255, 0.12)";
    ctx.fillRect(0, 117, page.width, 1);

    ctx.fillStyle = "#FFFFFF";
    ctx.font = '700 36px "Inter", "Microsoft YaHei", sans-serif';
    ctx.fillText(
      options?.proceduralLabel
        ? `${uiText("SUPER A · TECH-PACK 评审单")} · ${uiText(options.proceduralLabel)}`
        : uiText("SUPER A · TECH-PACK CMF 评审单"),
      margin,
      54,
    );

    const { length, width, height } = manifest.dimensionsMm;
    const dims = [length, width, height].map(v => Number(v.toFixed(1))).join(" × ");
    const flags = [
      options?.bridgeAccent?.enabled ? `${uiText("A桥点色")} #${(options.bridgeAccent.facetIndex + 1)} (${options.bridgeAccent.color.toUpperCase()})` : null,
      options?.dustShield ? uiText("TPU 覆膜候选 · 待验证") : null,
      options?.forceFlow ? uiText("3D 力流标注 ON") : null,
    ].filter(Boolean);
    ctx.fillStyle = "#8C96A8";
    ctx.font = '18px "JetBrains Mono", "Microsoft YaHei", monospace';
    ctx.fillText(
      `${manifest.revision}  /  ${dims} mm  /  LIGHT: ${currentLighting.toUpperCase()}${flags.length ? "  /  " + flags.join(" · ") : ""}`,
      margin,
      92,
    );

    // Render live 3D viewport
    const screenPosition = camera.position.clone();
    const direction = screenPosition.clone().sub(controls.target).normalize();
    const screenFit = cameraDistance(direction, controls.target, layout(size.width,size.height,stacked)[0]);
    const exportFit = cameraDistance(direction, controls.target, layout(sceneWidth,sceneHeight,false)[0]);
    camera.position.sub(controls.target).multiplyScalar(exportFit / screenFit).add(controls.target);
    renderer.setPixelRatio(1);
    renderer.setSize(sceneWidth, sceneHeight, false);
    try {
      render(sceneWidth, sceneHeight, false);
      ctx.drawImage(renderer.domElement, margin, sceneTop, sceneWidth, sceneHeight);
    } finally {
      camera.position.copy(screenPosition);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(size.width, size.height, false);
      render();
    }

    ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
    ctx.lineWidth = 1;
    ctx.strokeRect(margin + 0.5, sceneTop + 0.5, sceneWidth - 1, sceneHeight - 1);
    if (count > 1) {
      ctx.fillStyle = "rgba(255, 255, 255, 0.12)";
      for (let i = 1; i < count; i++) {
        ctx.fillRect(margin + (sceneWidth * i) / count - 1, sceneTop, 2, sceneHeight);
      }
    }
    if (models.kind === "cmf") {
      VARIANT_IDS.forEach((id, idx) => {
        const x = margin + idx * (sceneWidth / 2) + 16;
        ctx.fillStyle = idx === 0 ? "#FFFFFF" : "#A0AAB8";
        ctx.font = '700 22px "Inter", "Microsoft YaHei", sans-serif';
        ctx.fillText(`${id}  ${designName(variantTitle(project, id))} · ${uiText("鞋面")} ${uiText(editionName(project.variants[id]))}`, x, sceneTop - 10);
      });
    }

    // Optional ATSSL 5D Mechanics Telemetry Strip
    if (atssl) {
      const stripY = sceneTop + sceneHeight + 24;
      ctx.fillStyle = "#080b10";
      ctx.fillRect(margin, stripY, sceneWidth, 108);
      ctx.strokeStyle = "rgba(56, 189, 248, 0.32)";
      ctx.strokeRect(margin + 0.5, stripY + 0.5, sceneWidth - 1, 107);

      ctx.fillStyle = "#38BDF8";
      ctx.font = '700 16px "JetBrains Mono", "Microsoft YaHei", monospace';
      ctx.fillText(
        `${uiText("代理模型估算 · 非实测")}  ·  MATERIAL: ${atssl.materialId.toUpperCase()}  ·  TOPOLOGY: ${atssl.family.toUpperCase()}  ·  DFM: ${atssl.dfm.overall.toUpperCase()}`,
        margin + 20,
        stripY + 30,
      );

      const kpis = [
        { k: "DS I (100-200N)", v: `${atssl.ds1.toFixed(1)} N/mm` },
        { k: "DS II (500-750N)", v: `${atssl.ds2.toFixed(1)} N/mm` },
        { k: "ENERGY RETURN", v: `${atssl.energyReturnPct.toFixed(1)} %` },
        { k: "AP PROPULSION", v: `${atssl.apPropulsionN.toFixed(0)} N` },
        { k: "ML STABILITY", v: `${atssl.mlStabilityN.toFixed(0)} N` },
        { k: "POISSON ν", v: `${atssl.effectiveNu >= 0 ? "+" : ""}${atssl.effectiveNu.toFixed(2)}` },
        { k: "LOCK-UP TRAVEL", v: `${atssl.lockupTravelMm.toFixed(2)} mm` },
      ];
      const colW = (sceneWidth - 40) / kpis.length;
      kpis.forEach((item, idx) => {
        const kx = margin + 20 + idx * colW;
        ctx.fillStyle = "#7B8494";
        ctx.font = '600 13px "JetBrains Mono", sans-serif';
        ctx.fillText(item.k, kx, stripY + 58);
        ctx.fillStyle = "#F8FAFC";
        ctx.font = '700 22px "JetBrains Mono", sans-serif';
        ctx.fillText(item.v, kx, stripY + 88);
      });
    }

    // CMF BOM Specification Table (Variant A + B Swatches)
    ctx.fillStyle = "#FFFFFF";
    ctx.font = '700 20px "Inter", "Microsoft YaHei", sans-serif';
    ctx.fillText(`${uiText("CMF 分区用料与工艺规格")} (${manifest.regions.length} REGIONS)`, margin, bomTop + 22);
    ctx.fillStyle = "rgba(255, 255, 255, 0.10)";
    ctx.fillRect(margin, bomTop + 34, sceneWidth, 1);

    const colWidth = (sceneWidth - 28) / bomCols;
    rows.forEach((region, idx) => {
      const col = idx % bomCols;
      const row = Math.floor(idx / bomCols);
      const x = margin + col * (colWidth + 28);
      const y = bomTop + 68 + row * 46;
      const [a,b]=VARIANT_IDS.map(id=>{
        const r=project.variants[id], value=r.assignments[region.id];
        return {...value,color:r.foldColors?.[region.zone]??value.color};
      });

      ctx.fillStyle = "#0a0d13";
      ctx.fillRect(x, y - 24, colWidth, 38);
      ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
      ctx.strokeRect(x + 0.5, y - 23.5, colWidth - 1, 37);

      // Variant A swatch
      ctx.fillStyle = a.color;
      ctx.fillRect(x + 10, y - 16, 22, 22);
      ctx.strokeStyle = "rgba(255, 255, 255, 0.28)";
      ctx.strokeRect(x + 10.5, y - 15.5, 21, 21);

      // Variant B swatch
      ctx.fillStyle = b.color;
      ctx.fillRect(x + 38, y - 16, 22, 22);
      ctx.strokeStyle = "rgba(255, 255, 255, 0.28)";
      ctx.strokeRect(x + 38.5, y - 15.5, 21, 21);

      ctx.fillStyle = "#F1F5F9";
      ctx.font = '600 16px "Inter", "Microsoft YaHei", sans-serif';
      ctx.fillText(uiText(region.label), x + 72, y, 160);

      ctx.fillStyle = "#94A3B8";
      ctx.font = '15px "JetBrains Mono", "Microsoft YaHei", monospace';
      for(const [i,entry] of [a,b].entries()){
        const spec=[(i?"B  ":"A  ")+entry.color.toUpperCase(),uiText(MATERIALS[entry.material].label),
          uiText(FINISHES[entry.finish].label),entry.film?.enabled?uiText("覆膜"):"",entry.print?.enabled?uiText("胶印"):"",
          entry.materialCode,entry.process,entry.sampleId,entry.recheck?uiText("待复核"):""].filter(Boolean).join(" · ");
        ctx.fillText(spec,x+238,y-9+i*17,colWidth-250);
      }
    });

    ctx.fillStyle="#c8d1d8";ctx.font='17px "Microsoft YaHei", sans-serif';
    ctx.fillText("SHA-256  "+manifest.sha256+"   /   "+uiText(atssl?"实验中底 · 代理模型":"本几何无对应力学估算"),margin,page.height-85,sceneWidth);
    options?.notes?.forEach((line,i)=>ctx.fillText(line,margin,page.height-54+i*28,sceneWidth));
    return new Promise((resolve, reject) =>
      page.toBlob(blob => {
        if (blob) resolve(blob);
        else reject(new Error("无法生成 Tech-Pack 评审单。"));
      }, "image/png"),
    );
  }

  // The A/B report always captures complete recipes, independent of the comparison slider.
  function captureReport<T>(draw:()=>T):T{
    clearHint();
    const prevSolo=solo;setSolo(null);
    const prevSplit=split,prevDiff=differenceOnly,prevStage=revealStage;
    try{
      if(prevSplit!==null||prevDiff)setComparison(null,false);
      setRevealStage("cmf",{instant:true});
      return draw();
    }finally{
      // Both report functions copy the scene into a 2D canvas before awaiting PNG encoding.
      if(prevStage!=="cmf")setRevealStage(prevStage,{instant:true});
      if(prevSplit!==null||prevDiff)setComparison(prevSplit,prevDiff);
      setSolo(prevSolo);
    }
  }

  return {
    setComparison,capturePose,restorePose,setSolo,highlightRegion,clearHint,focusPart,suspend,batch,
    snapshotAt(view:CmfView){
      setView(view,{instant:true});
      return renderer.domElement.toDataURL("image/jpeg",.96);
    },
    snapshot(){
      render();
      return renderer.domElement.toDataURL("image/jpeg",.96);
    },
    candidateImage(variant:VariantId){
      if(models.kind==="forms" || size.width<2 || size.height<2)return;
      return captureReport(()=>{
        const canvas=document.createElement("canvas");
        const w=canvas.width=Math.min(540,size.width,Math.floor(size.height*2));
        const h=canvas.height=Math.floor(w/2);
        const ctx=canvas.getContext("2d");
        if(!ctx)return;
        const standard=new PerspectiveCamera(camera.fov,w/h,camera.near,camera.far);
        const target=new Vector3(0,span.y*.45,0),dir=new Vector3(.24,.31,1).normalize();
        const fit=cameraDistance(dir,target,{x:0,y:0,width:w,height:h});
        standard.position.copy(target).addScaledVector(dir,fit*.89);
        standard.lookAt(target);
        const index=preview?0:VARIANT_IDS.indexOf(variant);
        const pixelRatio=renderer.getPixelRatio();
        try{
          frames.forEach((f,i)=>{f.root.visible=i===index;
            for(const part of f.parts)if(part.contour)part.contour.visible=false;
          });
          shadow.visible=true;
          floorDisc.mesh.visible=floorDisc.material.opacity>0.005;
          renderer.clippingPlanes=[];
          renderer.setViewport(0,0,w,h);
          renderer.render(scene,standard);
          ctx.drawImage(renderer.domElement,0,renderer.domElement.height-h*pixelRatio,w*pixelRatio,h*pixelRatio,0,0,w,h);
          return canvas.toDataURL("image/jpeg",.88);
        }finally{
          for(const frame of frames)for(const part of frame.parts)if(part.contour)part.contour.visible=previousView==="section";
          render();
        }
      });
    },
    setStudy(next:StudyLayers){
      if(!inspecting) return;
      const unit=next.mode==="unit";
      const fit=layers.mode!==next.mode||layers.poster!==next.poster||unit&&layers.zone!==next.zone;
      unitBounds.makeEmpty();
      const relight=!!layers.poster!==!!next.poster;
      layers=next;
      if(relight)setLighting(currentLighting,{instant:true});
      const split=next.mode==="exploded"?next.separation??.7:0;
      controls.minDistance=unit?.018:span.length()*.26;
      camera.zoom=1/(1+split*.57+(next.poster?.038:0));
      frames.forEach((frame,i)=>{
        const recipe=recipeAt(lastProject,i);
        for(const part of frame.parts){
          const mesh=part.mesh;
          const upper=part.region.startsWith("upper.");
          const rail=part.region==="midsole.shell"||mesh.name==="cmf_midsole_inlay";
          const sole=part.region==="outsole.rubber";
          const hidden=unit ? part.region!==foldRegion : next.mode==="array"?(upper||rail||sole):next.mode==="sole"?upper:false;
          mesh.visible=!hidden&&(part.layer==="base"||!!recipe.assignments[part.region]?.[part.layer]?.enabled);
          if(!studyFor(frameManifest(i)))continue;
          const rest=mesh.userData.restPose??(mesh.userData.restPose=mesh.position.clone());
          const dy=upper?.048:sole?-.031:rail?((mesh.name==="cmf_midsole_lower_rail"||mesh.name==="cmf_midsole_inlay")?-.015:.014):0;
          mesh.position.copy(rest);mesh.position.y+=dy*split;
          if(part.colorBands){
            const zone=unit&&foldZones(frameManifest(i)).find(z=>z.id===next.zone);
            if(zone){
              isolated??=part.original.clone();
              mesh.geometry=isolated;
              isolated.setDrawRange(3*zone.first,3*zone.count);
              const pos=isolated.getAttribute("position"),v=new Vector3();
              mesh.updateWorldMatrix(true,false);
              for(let j=3*zone.first;j<3*(zone.first+zone.count);j++)
                unitBounds.expandByPoint(v.fromBufferAttribute(pos,j).applyMatrix4(mesh.matrixWorld));
            }else mesh.geometry=part.original;
          }
          if(part.colorBands)part.colorBands(!unit&&next.zone?{...recipe,foldColors:{[next.zone]:"#18b3a4"}}:recipe);
        }
      });
      if(fit && previousView)setView(previousView,{instant:true});else render();
    },
    setAssembly(fraction:number) {
      camera.zoom=1/(1+fraction*0.22);
      // Translate rigid components in world Y, accounting for the local axes in the source GLB.
      for(const f of frames)for(const part of f.parts){
        const mesh=part.mesh;
        const at=mesh.userData.restPose??(mesh.userData.restPose=mesh.position.clone());
        const dy=part.region.startsWith("upper.")?0.034:part.region==="outsole.rubber"?-0.016:part.region==="midsole.shell"?0.009:0;
        const inv=mesh.parent!.matrixWorld.clone().invert();
        mesh.position.copy(at).add(new Vector3(0,dy*fraction,0).applyMatrix4(inv).sub(new Vector3().applyMatrix4(inv)));
      }
      render();
    },
    update,
    setPreview: (variant: VariantId, highlighted: boolean) => {
      if (!preview) return;
      previewVariant = variant;
      previewHighlighted = highlighted;
      syncHighlights();
      update(lastProject);
    },
    setFocusParts: (parts: readonly string[] | null) => {
      activeFocusParts = parts && parts.length > 0 ? new Set(parts) : null;
      syncHighlights();
      render();
    },
    setRevealStage,
    setLighting,
    setView,
    resetView: () => { setView(lastProject.view); },
    setBridgeFacetAccent,
    getBridgeFacetCount,
    setDustShield,
    setForceFlow,
    exportBakedGlb,
    comparisonPng:()=>captureReport(comparisonPng),
    techPackPng:(options?:TechPackExportOptions)=>captureReport(()=>techPackPng(options)),
    dispose: () => {
      stopLocale();
      disposed = true;
      controls.removeEventListener("start",clearHint);clearHint();
      cameraTimeline?.kill();
      lightingTimeline?.kill();
      revealTimeline?.kill();
      observer.disconnect();
      controls.removeEventListener("change", redraw);
      controls.dispose();
      renderer.domElement.removeEventListener("pointerdown", start);
      renderer.domElement.removeEventListener("pointerup", pick);
      renderer.domElement.remove();
      isolated?.dispose();
      for (const frame of frames) {
        disposeFrameState(frame);
      }
      floorDisc.material.map?.dispose();
      floorDisc.material.dispose();
      floorDisc.mesh.geometry.dispose();
      for(const g of tailored.values())g.dispose();
      tailored.clear();
      shadow.material.map?.dispose();
      shadow.material.dispose();
      shadow.geometry.dispose();
      environment.dispose();
      for (const overlay of focus?.overlays ?? []) overlay.geometry.dispose();
      highlightMaterial?.dispose();
      new Set(sources).forEach(disposeAssetScene);
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}

export type CmfViewer = ReturnType<typeof createCmfViewer>;

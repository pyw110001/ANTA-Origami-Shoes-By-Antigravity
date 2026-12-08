import { clamp, RADIANS, REGION_CODE, type Point2, type Point3, type Region } from "./design.ts";
import { soleOutline } from "./layout.ts";
import type { Triangle } from "./lattice.ts";
import { blockZoneKey, CARRIER, LOAD_RADIUS, OUTSOLE, PAD, SIDE_NAME, solidRegion,
  type BlockMorphology, type BlockSettings, type BlockSide, type LoadCase, type SolidDesign } from "./solidDesign.ts";
import { MeshBuilder, meshBounds, type PartRole, type SolidPart } from "./solidMesh.ts";
import { insetOutline } from "./trim.ts";
import { bindMountedPart, carrierFacets, carrierPatch, facetsNear, fitMounts, seatAt, seatExtents,
  type CarrierFacet, type Mount } from "./solidMount.ts";

const SNAP = 1e6;
const LANE_DEPTH = 18;
const MIN_LANE_DEPTH = 12;
const END_GAP = 1.4;
const PAD_GAP = .8;
const REF_RIB_SPAN = 3.2 / Math.cos(22 * RADIANS);
export const LANE_BANDS: Record<BlockSide, readonly [number, number]> = { lateral: [1, 2], medial: [6, 7] };

interface Station { x: number; ys: number[] }

export interface Block {
  id: string;
  side: BlockSide;
  region: Region;
  morphology: BlockMorphology;
  center: Point2;
  anchor: Point2;
  mount: Mount;
  facets: CarrierFacet[];
  settings: BlockSettings;
  length: number;
  depth: number;
  xMin: number;
  xMax: number;
  leftEnd: number;
  rightStart: number;
  rows: Station[];
  flatBottom: number;
  flatTop: number;
  slashLeftTop?: readonly [number, number];
  slashRightBot?: readonly [number, number];
  denseCenter?: readonly [number, number];
}

export interface SolidModel {
  design: SolidDesign;
  outline: Point2[];
  rows: Station[];
  blocks: Block[];
  counts: Record<Region, number>;
  backEnd: number;
  frontEnd: number;
  spine: Point2[];
  lower: (x: number) => number;
  upper: (x: number) => number;
  rocker: (x: number) => number;
  yBounds: (x: number) => Station;
}

export interface SolidLoad {
  kind: LoadCase;
  block: Block;
  center: Point2;
}

export interface BlockPose {
  part: SolidPart;
  walls: readonly [Triangle[], Triangle[]];
  stop: Point3 | null;
}

interface Slice { lowY: Point3; highY: Point3 }

const snap = (x: number) => Math.round(x * SNAP) / SNAP;
const smooth = (value: number) => {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

function chord(outline: Point2[], x: number): Point2 | null {
  let min = Infinity, max = -Infinity;
  outline.forEach(([ax, ay], i) => {
    const [bx, by] = outline[(i + 1) % outline.length];
    if (x < Math.min(ax,bx) - 1e-8 || x > Math.max(ax,bx) + 1e-8) return;
    if (Math.abs(bx - ax) < 1e-8) {
      min = Math.min(min, ay, by);
      max = Math.max(max, ay, by);
      return;
    }
    const y = mix(ay, by, clamp((x - ax) / (bx - ax), 0, 1));
    min = Math.min(min, y);
    max = Math.max(max, y);
  });
  return min === Infinity ? null : [min,max];
}

function station(outline: Point2[], inset: Point2[], x: number): Station {
  const [lo, hi] = chord(outline, x)!;
  const clear = chord(inset, x);
  const mid = (lo + hi) / 2;
  const spine = Math.min(7, (hi - lo) * .13);
  const left = Math.min(mid - spine, clear?.[0] ?? mid - spine);
  const right = Math.max(mid + spine, clear?.[1] ?? mid + spine);
  const gap = Math.min(2, (hi - lo) * .035);
  const leftInner = clamp(Math.min(left + LANE_DEPTH, mid - spine - gap), left, mid - spine);
  const rightInner = clamp(Math.max(right - LANE_DEPTH, mid + spine + gap), mid + spine, right);
  return { x, ys: [lo, left, leftInner, mid - spine, mid, mid + spine, rightInner, right, hi] };
}

function makeBlockDrafts(design: SolidDesign, yBounds: (x: number) => Station) {
  const { length } = design.sole;
  const pitch = length * .8 / design.perSide;
  const counts = { heel: 0, midfoot: 0, forefoot: 0 };
  const drafts: Omit<Block, "rows" | "depth" | "flatBottom" | "flatTop" | "anchor" | "mount" | "facets">[] = [];
  for (const side of ["lateral", "medial"] as const) {
    const [bandA, bandB] = LANE_BANDS[side];
    const sideCounts = { heel: 0, midfoot: 0, forefoot: 0 };
    const offset = side === "lateral" ? -.16 : .16;
    for (let i = 0; i < design.perSide; i++) {
      const x = snap(length * .1 + (i + .5 + offset) * pitch);
      const region = solidRegion(x, length);
      const settings = design.regions[region];
      const id = (side === "lateral" ? "L" : "M") + "-" + REGION_CODE[region] + (++sideCounts[region]);
      const ys = yBounds(x).ys;
      const half = settings.opening / 2 + REF_RIB_SPAN;
      const wallSpan = settings.rib / Math.cos(settings.angle * RADIANS);
      const xMin = snap(x - half), xMax = snap(x + half);
      const leftEnd = snap(xMin + wallSpan), rightStart = snap(xMax - wallSpan);
      const previous = drafts[drafts.length - 1];
      if (previous?.side === side && previous.xMax + PAD_GAP > xMin) {
        throw new Error(previous.id + " 与 " + id + " 的连接台间距小于 0.8 mm。减小该区孔宽或每侧块数。");
      }
      if (xMin <= .018 * length || xMax >= .982 * length) {
        throw new Error(id + " 的连接台进入鞋头或后跟收边。减小该区孔宽。");
      }
      if (rightStart <= leftEnd || ys[bandB] - ys[bandA] < MIN_LANE_DEPTH) {
        throw new Error(SIDE_NAME[side] + " " + id + " 的窗口或横向安装空间不足。调整孔宽、肋厚或鞋宽。");
      }
      counts[region]++;
      const morphology: BlockMorphology = design.zoneMorphology
        ? design.zoneMorphology[blockZoneKey({ region, side })]
        : "waterbomb";
      const availWindow = rightStart - leftEnd;
      let slashLeftTop: readonly [number, number] | undefined;
      let slashRightBot: readonly [number, number] | undefined;
      let denseCenter: readonly [number, number] | undefined;
      if (morphology === "slash") {
        const maxSlant = Math.max(0.8, (availWindow - 1.4) / 2);
        const slant = snap(clamp(availWindow * 0.34, Math.min(1.8, maxSlant), Math.min(6.8, maxSlant)));
        slashLeftTop = [snap(xMin + slant), snap(leftEnd + slant)];
        slashRightBot = [snap(rightStart - slant), snap(xMax - slant)];
      } else if (morphology === "dense") {
        const midX = (leftEnd + rightStart) / 2;
        const halfRib = clamp(settings.rib * 0.56, 1.25, Math.min(2.3, availWindow * 0.22));
        denseCenter = [snap(midX - halfRib), snap(midX + halfRib)];
      }
      drafts.push({
        id, side, region, morphology, center: [x,(ys[bandA] + ys[bandB]) / 2], settings, length: xMax - xMin,
        xMin, xMax, leftEnd, rightStart, slashLeftTop, slashRightBot, denseCenter,
      });
    }
  }
  return { counts, drafts };
}

export function buildSolid(design: SolidDesign): SolidModel {
  const { length } = design.sole;
  const outline = soleOutline(design.sole);
  const inset = insetOutline(outline, design.sole.margin + .12);
  const yBounds = (x: number) => station(outline, inset, x);
  const { counts, drafts } = makeBlockDrafts(design, yBounds);
  const rocker = (x: number) => {
    const t = x / length;
    return 2.2 * (1 - smooth(t / .13)) + 8 * smooth((t - .83) / .17);
  };
  const lower = (x: number) => rocker(x) + OUTSOLE + CARRIER;
  const upper = (x: number) =>
    rocker(x) + mix(design.stack.heel, design.stack.forefoot, smooth((x / length - .27) / .37)) - CARRIER;

  const columnCount = Math.ceil(length / 4);
  const xs = new Set(Array.from({ length: columnCount + 1 }, (_, index) => snap(index * length / columnCount)));
  xs.add(length);
  [Math.max(...outline.map(p => p[1])), Math.min(...outline.map(p => p[1]))].forEach(y => {
    xs.add(snap(outline.find(p => p[1] === y)![0]));
  });
  drafts.flatMap(block => [
    block.xMin, block.leftEnd, block.rightStart, block.xMax,
    ...(block.slashLeftTop ?? []),
    ...(block.slashRightBot ?? []),
    ...(block.denseCenter ?? []),
  ]).forEach(x => xs.add(x));
  const buildRows = () => [...xs].filter(x => x >= 0 && x <= length).sort((a,b) => a-b).map(yBounds);
  const initialRows=buildRows();
  const band=(rows: Station[],a:number,b:number):Point2[]=>[
    ...rows.map(row=>[row.x,row.ys[a]] as Point2),
    ...rows.slice().reverse().map(row=>[row.x,row.ys[b]] as Point2),
  ];
  const slots=drafts.map(draft=>{
    const [a,b]=LANE_BANDS[draft.side];
    const own=initialRows.filter(row=>row.x>=draft.xMin && row.x<=draft.xMax);
    const minDepth=Math.min(...own.map(row=>row.ys[b]-row.ys[a]));
    if (minDepth < MIN_LANE_DEPTH - 1e-6) {
      throw new Error(SIDE_NAME[draft.side]+" "+draft.id+" 靠近轮廓，安装宽度仅 "+
        minDepth.toFixed(1)+" mm。减小留边或孔宽，或加宽鞋底。");
    }
    const ys=yBounds(draft.center[0]).ys;
    return {...draft,rows:own,depth:ys[b]-ys[a],anchor:draft.center,
      yaw:design.blockYaw?.[draft.id]??draft.settings.yaw??0,perimeter:band(own,a,b)};
  });
  const mounts=fitMounts(slots,inset,band(initialRows,3,5),length);
  const limits=[...slots.flatMap(slot=>[slot.xMin,slot.xMax]),
    ...[...mounts.values()].flatMap(mount=>mount.perimeter.map(p=>p[0]))];
  const backEnd=snap(Math.min(...limits)-END_GAP),frontEnd=snap(Math.max(...limits)+END_GAP);
  xs.add(backEnd);xs.add(frontEnd);
  // The carrier and mounted connection surfaces use the same quad diagonals.
  const rows=buildRows();
  const carrier=slots.some(slot=>slot.yaw!==0)?carrierFacets(rows):[];
  const spine=band(rows.filter(row=>row.x>=backEnd && row.x<=frontEnd),3,5);
  const blocks=slots.map((slot):Block=>{
    const {yaw,perimeter,...draft}=slot;
    const mount=mounts.get(slot.id)!;
    const facets=yaw===0?[]:facetsNear(carrier,mount.perimeter,2);
    const seat=yaw===0?{
      lo:Math.min(...draft.rows.map(({x})=>lower(x))),
      hi:Math.max(...draft.rows.map(({x})=>upper(x))),
      span:Math.max(...draft.rows.map(({x})=>upper(x)-lower(x))),
    }:seatExtents(carrierPatch(facets,lower,upper),mount.perimeter);
    const run=(seat.span-2*PAD)/2*Math.tan(draft.settings.angle*RADIANS);
    if (!Number.isFinite(seat.lo) || (draft.morphology!=="solid" && draft.rightStart-draft.leftEnd-2*run<.55)) {
      throw new Error(draft.id+" 的初始孔壁净距不足 0.55 mm。增大孔宽或减小肋厚、肋角。");
    }
    return {...draft,center:mount.center,mount,facets,flatBottom:seat.lo,flatTop:seat.hi};
  });
  return {design,outline,rows,blocks,counts,backEnd,frontEnd,spine,lower,upper,rocker,yBounds};
}

export function defaultBlock(model: SolidModel) {
  return model.blocks.find(block => block.side === "lateral" && block.region === "forefoot") ?? model.blocks[0];
}

export function makeSolidLoad(model: SolidModel, kind: LoadCase, selected: Block, station?: Point2): SolidLoad {
  const length = model.design.sole.length;
  const nearest = (x: number, candidates: Block[]) =>
    candidates.reduce((best, block) => Math.abs(block.center[0] - x) < Math.abs(best.center[0] - x) ? block : best);
  if (kind === "sample") return { kind, block: selected, center: selected.center };
  if (kind === "heel") {
    const lateral = model.blocks.filter(item => item.side === "lateral");
    const block = lateral.find(item => item.id === "L-H1")
      ?? lateral.find(item => item.region === "heel")
      ?? nearest(length * .18, lateral);
    return { kind, block, center: station??block.anchor };
  }
  if (kind === "forefoot") {
    const x = length * .76;
    const row = model.yBounds(x);
    const block = nearest(x, model.blocks.filter(item => item.side === "lateral"));
    return { kind, block, center: station??[x,row.ys[4]] };
  }
  return { kind, block: selected, center: [length * .5, model.yBounds(length * .5).ys[4]] };
}

export function imposedOffset(load: SolidLoad, travel: number, x: number, y: number) {
  if (load.kind === "uniform" || load.kind === "sample") return travel;
  return travel * (1 - smooth((Math.hypot(x - load.center[0], y - load.center[1]) - LOAD_RADIUS) / 15));
}

export function heightOnCarrier(model: SolidModel, load: SolidLoad, travel: number, x: number, y: number) {
  // Interpolate the actual triangles of the top carrier for overlays and the cut display.
  const i = Math.max(0, model.rows.findIndex(row => row.x >= x) - 1);
  const a = model.rows[i], b = model.rows[i + 1] ?? a;
  const u = clamp((x - a.x) / (b.x - a.x || 1), 0, 1);
  const span = a.ys.map((left, j) => mix(left, b.ys[j], u));
  const j = Math.max(0, span.findIndex(v => v >= y) - 1);
  const z = (row: Station, k: number) => model.upper(row.x) + CARRIER - imposedOffset(load,travel,row.x,row.ys[k]);
  const yl = mix(a.ys[j], b.ys[j + 1], u);
  if (y <= yl) {
    const cap = mix(a.ys[j],b.ys[j],u);
    const v = clamp((y - cap) / (b.ys[j + 1] - b.ys[j] || 1),0,u);
    return (1-u)*z(a,j) + (u-v)*z(b,j) + v*z(b,j+1);
  }
  const v = clamp((y - yl) / (a.ys[j + 1] - a.ys[j] || 1),0,1-u);
  return (1-u-v)*z(a,j) + u*z(b,j+1) + v*z(a,j+1);
}

function faceBetween(builder: MeshBuilder, a: Slice, b: Slice, c: Slice, d: Slice, side: "lowY" | "highY", flip: boolean) {
  builder.quad(a[side], b[side], c[side], d[side], flip);
}

function stitchAlignedLeg(
  builder: MeshBuilder,
  layers: Slice[][],
  end: (a: Slice, b: Slice, lowerX: boolean) => Triangle[],
) {
  const backFaces: Triangle[] = [];
  const frontFaces: Triangle[] = [];
  const len = layers[0].length;
  for (let k = 0; k < layers.length - 1; k++) {
    const low = layers[k], high = layers[k + 1];
    for (let j = 0; j < len - 1; j++) {
      faceBetween(builder, low[j], low[j + 1], high[j + 1], high[j], "lowY", false);
      faceBetween(builder, low[j], low[j + 1], high[j + 1], high[j], "highY", true);
    }
    backFaces.push(...end(low[0], high[0], true));
    frontFaces.push(...end(low[len - 1], high[len - 1], false));
  }
  return { backFaces, frontFaces };
}

function stitchDiagonalLeg(
  builder: MeshBuilder,
  botSlices: Slice[],
  midPair: readonly [Slice, Slice],
  topSlices: Slice[],
  end: (a: Slice, b: Slice, lowerX: boolean) => Triangle[],
) {
  const [m0, m1] = midPair;
  const p = botSlices.length - 1;
  const q = topSlices.length - 1;
  // lowY side wall (matches lowerPad->lowerHinge top edge L_k->L_{k+1} and upperHinge->upperPad bottom edge U_{k+1}->U_k)
  for (let k = 0; k < p; k++) builder.triangle(m0.lowY, botSlices[k].lowY, botSlices[k + 1].lowY);
  builder.triangle(m0.lowY, botSlices[p].lowY, m1.lowY);
  builder.triangle(m0.lowY, m1.lowY, topSlices[0].lowY);
  for (let k = 0; k < q; k++) builder.triangle(m1.lowY, topSlices[k + 1].lowY, topSlices[k].lowY);
  // highY side wall (exact reverse winding)
  for (let k = 0; k < p; k++) builder.triangle(m0.highY, botSlices[k + 1].highY, botSlices[k].highY);
  builder.triangle(m0.highY, m1.highY, botSlices[p].highY);
  builder.triangle(m0.highY, topSlices[0].highY, m1.highY);
  for (let k = 0; k < q; k++) builder.triangle(m1.highY, topSlices[k].highY, topSlices[k + 1].highY);
  // back & front end faces
  const backFaces = [...end(botSlices[0], m0, true), ...end(m0, topSlices[0], true)];
  const frontFaces = [...end(botSlices[p], m1, false), ...end(m1, topSlices[q], false)];
  return { backFaces, frontFaces };
}

function tagPartMorphology(part: SolidPart, morphology: BlockMorphology): SolidPart {
  return Object.assign(part, { morphology });
}

export function poseBlock(model: SolidModel, block: Block, load: SolidLoad, travel: number, sample = false, wallsOnly=false): BlockPose {
  const builder = new MeshBuilder();
  const [bandA, bandB] = LANE_BANDS[block.side];
  const walls: [Triangle[], Triangle[]] = [[], []];
  const lowerPad: Slice[] = [], lowerHinge: Slice[] = [], upperHinge: Slice[] = [], upperPad: Slice[] = [];
  const ysAt = (row: Station) => [row.ys[bandA],row.ys[bandB]] as const;
  const rotated=block.mount.yaw!==0;
  const morph = block.morphology ?? "waterbomb";
  const padH = morph === "auxetic" ? Math.max(PAD, 1.8) : morph === "dense" ? Math.max(PAD, 1.7) : PAD;
  const shift = (x:number,y:number) => imposedOffset(load,travel,x,y);
  const patch = rotated ? carrierPatch(block.facets,model.lower,(x,y)=>model.upper(x)-shift(x,y)) : [];
  const rest = rotated && travel!==0 ? carrierPatch(block.facets,model.lower,model.upper) : patch;
  const limits = (x:number,y:number,home=false) => rotated
    ? seatAt(home?rest:patch,...block.mount.xy(x,y))
    : [model.lower(x),model.upper(x)-(home?0:shift(x,y))];
  const makeSlice = (row: Station,height: (lo:number,hi:number)=>number):Slice=>{
    const on=(y:number):Point3=>{
      const [lo,hi]=limits(row.x,y);
      return [row.x,y,height(lo,hi)];
    };
    const [lo,hi]=ysAt(row);
    return {lowY:on(lo),highY:on(hi)};
  };
  let stop:Point3|null=null;
  for (const row of block.rows) {
    if (!stop) for (const y of ysAt(row)) {
      const [lo,hi]=limits(row.x,y);
      if (hi-lo<=2*padH+.02) stop=[...block.mount.xy(row.x,y),hi-padH];
    }
    lowerPad.push(makeSlice(row,lo=>rotated?0:sample?block.flatBottom:lo));
    lowerHinge.push(makeSlice(row,(lo,hi)=>rotated?padH/(hi-lo):lo+padH));
    upperHinge.push(makeSlice(row,(lo,hi)=>rotated?1-padH/(hi-lo):hi-padH));
    upperPad.push(makeSlice(row,(_,hi)=>rotated?1:sample?block.flatTop+hi-model.upper(row.x):hi));
  }

  const across = (a: Slice, b: Slice, lower: boolean) =>
    builder.quad(a.lowY,b.lowY,b.highY,a.highY,lower);
  const end = (a: Slice, b: Slice, lowerX: boolean) =>
    builder.quad(a.lowY,a.highY,b.highY,b.lowY,lowerX);

  const last = block.rows.length - 1;
  const idxLeft = block.rows.findIndex(row => row.x === block.leftEnd);
  const idxRight = block.rows.findIndex(row => row.x === block.rightStart);

  // Determine which hinge intervals are open (occupied by legs) on bottom vs top pads
  const slashLT = morph === "slash" && block.slashLeftTop
    ? [block.rows.findIndex(r => r.x === block.slashLeftTop![0]), block.rows.findIndex(r => r.x === block.slashLeftTop![1])] as const
    : null;
  const slashRB = morph === "slash" && block.slashRightBot
    ? [block.rows.findIndex(r => r.x === block.slashRightBot![0]), block.rows.findIndex(r => r.x === block.slashRightBot![1])] as const
    : null;
  const denseMid = morph === "dense" && block.denseCenter
    ? [block.rows.findIndex(r => r.x === block.denseCenter![0]), block.rows.findIndex(r => r.x === block.denseCenter![1])] as const
    : null;

  const capLowerHinge = (i: number): boolean => {
    if (morph === "solid") return false;
    if (morph === "slash" && slashRB) {
      return (i >= idxLeft && i < slashRB[0]) || i >= slashRB[1];
    }
    if (morph === "dense" && denseMid) {
      return (i >= idxLeft && i < denseMid[0]) || (i >= denseMid[1] && i < idxRight);
    }
    return block.rows[i].x >= block.leftEnd && block.rows[i + 1].x <= block.rightStart;
  };
  const capUpperHinge = (i: number): boolean => {
    if (morph === "solid") return false;
    if (morph === "slash" && slashLT) {
      return i < slashLT[0] || (i >= slashLT[1] && i < idxRight);
    }
    if (morph === "dense" && denseMid) {
      return (i >= idxLeft && i < denseMid[0]) || (i >= denseMid[1] && i < idxRight);
    }
    return block.rows[i].x >= block.leftEnd && block.rows[i + 1].x <= block.rightStart;
  };

  for (let i = 0; i < last; i++) {
    across(lowerPad[i], lowerPad[i+1], true);
    across(upperPad[i], upperPad[i+1], false);
    faceBetween(builder, lowerPad[i],lowerPad[i+1],lowerHinge[i+1],lowerHinge[i],"lowY",false);
    faceBetween(builder, lowerPad[i],lowerPad[i+1],lowerHinge[i+1],lowerHinge[i],"highY",true);
    faceBetween(builder, upperHinge[i],upperHinge[i+1],upperPad[i+1],upperPad[i],"lowY",false);
    faceBetween(builder, upperHinge[i],upperHinge[i+1],upperPad[i+1],upperPad[i],"highY",true);
    if (capLowerHinge(i)) across(lowerHinge[i],lowerHinge[i+1],false);
    if (capUpperHinge(i)) across(upperHinge[i],upperHinge[i+1],true);
  }

  end(lowerPad[0],lowerHinge[0],true);
  end(upperHinge[0],upperPad[0],true);
  end(lowerPad[last],lowerHinge[last],false);
  end(upperHinge[last],upperPad[last],false);

  if (morph === "solid") {
    // Full solid conformal supercritical foam block — subtle sculpted lateral flow groove, zero cavity
    const spanX = Math.max(1e-6, block.xMax - block.xMin);
    const midRib = block.rows.map((row, i): Slice => {
      const [loY, hiY] = ysAt(row);
      const midY = (loY + hiY) / 2;
      const [lo0, hi0] = limits(row.x, midY, true);
      const [lo, hi] = limits(row.x, midY);
      const comp = Math.max(0, (hi0 - lo0) - (hi - lo));
      const u = clamp((row.x - block.xMin) / spanX, 0, 1);
      const groove = Math.max(0, 1.15 * Math.sin(Math.PI * u) - comp * 0.10);
      return {
        lowY: [row.x, loY + (block.side === "lateral" ? groove : 0), (lowerHinge[i].lowY[2] + upperHinge[i].lowY[2]) / 2],
        highY: [row.x, hiY - (block.side === "medial" ? groove : 0), (lowerHinge[i].highY[2] + upperHinge[i].highY[2]) / 2],
      };
    });
    const { backFaces, frontFaces } = stitchAlignedLeg(builder, [lowerHinge, midRib, upperHinge], end);
    walls[0].push(...backFaces);
    walls[1].push(...frontFaces);
  } else if (morph === "slash" && slashLT && slashRB) {
    // 45° forward-leaning directional shear propulsion ribs (+X slant parallelogram window)
    const legs = [
      { botFrom: 0, botTo: idxLeft, topFrom: slashLT[0], topTo: slashLT[1], wallSlot: 0 as const },
      { botFrom: slashRB[0], botTo: slashRB[1], topFrom: idxRight, topTo: last, wallSlot: 1 as const },
    ];
    for (const leg of legs) {
      const botSlices = lowerHinge.slice(leg.botFrom, leg.botTo + 1);
      const topSlices = upperHinge.slice(leg.topFrom, leg.topTo + 1);
      const L0 = botSlices[0], Lp = botSlices[botSlices.length - 1];
      const U0 = topSlices[0], Uq = topSlices[topSlices.length - 1];
      const slant = U0.lowY[0] - L0.lowY[0];
      const neutralX = (L0.lowY[0] + Lp.lowY[0] + U0.lowY[0] + Uq.lowY[0]) / 4;
      const bows = ysAt(model.yBounds(neutralX)).map(y => {
        const [lo0, hi0] = limits(neutralX, y, true);
        const h0 = Math.max(1, hi0 - lo0 - 2 * padH);
        const [lo, hi] = limits(neutralX, y);
        const h = Math.max(0, hi - lo - 2 * padH);
        const diagHalf = Math.hypot(h0 / 2, slant / 2);
        const runNow = Math.sqrt(Math.max(0, diagHalf * diagHalf - (h / 2) ** 2));
        const maxBow = Math.max(0.1, slant * 0.40);
        return clamp(0.45 + Math.max(0, runNow - slant / 2), 0, maxBow);
      });
      const recess = leg.wallSlot === 0 ? 1.85 : 1.45;
      const makeMid = (bSlice: Slice, tSlice: Slice): Slice => ({
        lowY: [
          clamp((bSlice.lowY[0] + tSlice.lowY[0]) / 2 + bows[0], block.xMin + 0.15, block.xMax - 0.15),
          (bSlice.lowY[1] + tSlice.lowY[1]) / 2 + (block.side === "lateral" ? recess : 0),
          (bSlice.lowY[2] + tSlice.lowY[2]) / 2,
        ],
        highY: [
          clamp((bSlice.highY[0] + tSlice.highY[0]) / 2 + bows[1], block.xMin + 0.15, block.xMax - 0.15),
          (bSlice.highY[1] + tSlice.highY[1]) / 2 - (block.side === "medial" ? recess : 0),
          (bSlice.highY[2] + tSlice.highY[2]) / 2,
        ],
      });
      const m0 = makeMid(L0, U0);
      const m1 = makeMid(Lp, Uq);
      const { backFaces, frontFaces } = stitchDiagonalLeg(builder, botSlices, [m0, m1], topSlices, end);
      if (leg.wallSlot === 0) walls[0].push(...frontFaces);
      else walls[1].push(...backFaces);
    }
  } else if (morph === "auxetic") {
    // Re-entrant butterfly/bow-tie molded foam cell (ATSSL ⑫) with true negative Poisson's ratio inward waist pinch
    const halfWin = (block.rightStart - block.leftEnd) / 2;
    const reentrantAngle = Math.max(block.settings.angle + 11, 33);
    for (const sign of [1, -1] as const) {
      const [from, to] = sign === 1 ? [0, idxLeft] : [idxRight, last];
      const neutralX = (block.rows[from].x + block.rows[to].x) / 2;
      const sideMetrics = ysAt(model.yBounds(neutralX)).map(y => {
        const [lo0, hi0] = limits(neutralX, y, true);
        const h0 = Math.max(1, hi0 - lo0 - 2 * padH);
        const run0 = clamp((h0 / 2) * Math.tan(reentrantAngle * RADIANS), 1.8, Math.max(1.8, halfWin - 2.0));
        const link = Math.hypot(h0 / 2, run0);
        const [lo, hi] = limits(neutralX, y);
        const separation = Math.max(0, hi - lo - 2 * padH);
        const epsZ = clamp((h0 - separation) / h0, 0, 0.85);
        const waistX = sign * Math.sqrt(Math.max(0, link * link - (separation / 2) ** 2));
        return { waistX, epsZ };
      });
      const makeBand = (zFrac: number, xScale: number, yScale: number) =>
        block.rows.slice(from, to + 1).map((row, j): Slice => {
          const i = from + j;
          const [loY, hiY] = ysAt(row);
          const depthY = hiY - loY;
          const eps = (sideMetrics[0].epsZ + sideMetrics[1].epsZ) / 2;
          // True auxetic lateral contraction: both flanks pull INWARD toward block centerline under compression
          const outerPinch = clamp((2.9 + eps * 3.8) * yScale, 0, depthY * 0.34);
          const innerPinch = clamp((0.85 + eps * 2.1) * yScale, 0, depthY * 0.20);
          const lowShiftY = block.side === "lateral" ? outerPinch : innerPinch;
          const highShiftY = block.side === "medial" ? outerPinch : innerPinch;
          return {
            lowY: [
              row.x + sideMetrics[0].waistX * xScale,
              loY + lowShiftY,
              mix(lowerHinge[i].lowY[2], upperHinge[i].lowY[2], zFrac),
            ],
            highY: [
              row.x + sideMetrics[1].waistX * xScale,
              hiY - highShiftY,
              mix(lowerHinge[i].highY[2], upperHinge[i].highY[2], zFrac),
            ],
          };
        });
      const lowShoulder = makeBand(0.24, 0.42, 0.52);
      const waist = makeBand(0.50, 1.0, 1.0);
      const highShoulder = makeBand(0.76, 0.42, 0.52);
      const { backFaces, frontFaces } = stitchAlignedLeg(
        builder,
        [lowerHinge.slice(from, to + 1), lowShoulder, waist, highShoulder, upperHinge.slice(from, to + 1)],
        end,
      );
      if (sign === 1) walls[0].push(...frontFaces);
      else walls[1].push(...backFaces);
    }
  } else if (morph === "dense" && denseMid) {
    // Dual-pillar high-stability block with internal central vertical stiffening rib (HP4 twin compact windows)
    const stiffAngle = Math.min(block.settings.angle * 0.55, 13);
    // Outer twin pillars
    for (const sign of [1, -1] as const) {
      const [from, to] = sign === 1 ? [0, idxLeft] : [idxRight, last];
      const neutralX = (block.rows[from].x + block.rows[to].x) / 2;
      const offsets = ysAt(model.yBounds(neutralX)).map(y => {
        const [lo0, hi0] = limits(neutralX, y, true);
        const h0 = Math.max(1, hi0 - lo0 - 2 * padH);
        const run0 = (h0 / 2) * Math.tan(stiffAngle * RADIANS);
        const link = Math.hypot(h0 / 2, run0);
        const [a, b] = limits(neutralX, y);
        const separation = Math.max(0, b - a - 2 * padH);
        return sign * Math.sqrt(Math.max(0, link * link - (separation / 2) ** 2));
      });
      const knees = block.rows.slice(from, to + 1).map((row, j): Slice => {
        const i = from + j;
        const [loY, hiY] = ysAt(row);
        const recess = 1.15;
        return {
          lowY: [row.x + offsets[0], loY + (block.side === "lateral" ? recess : 0), (lowerHinge[i].lowY[2] + upperHinge[i].lowY[2]) / 2],
          highY: [row.x + offsets[1], hiY - (block.side === "medial" ? recess : 0), (lowerHinge[i].highY[2] + upperHinge[i].highY[2]) / 2],
        };
      });
      const { frontFaces } = stitchAlignedLeg(
        builder,
        [lowerHinge.slice(from, to + 1), knees, upperHinge.slice(from, to + 1)],
        end,
      );
      if (sign === 1) walls[0].push(...frontFaces);
    }
    // Central vertical stiffening rib splitting cavity into two reinforced windows
    const [midFrom, midTo] = denseMid;
    const centerMid = block.rows.slice(midFrom, midTo + 1).map((row, j): Slice => {
      const i = midFrom + j;
      const [loY, hiY] = ysAt(row);
      const midY = (loY + hiY) / 2;
      const [lo0, hi0] = limits(row.x, midY, true);
      const [lo, hi] = limits(row.x, midY);
      const comp = Math.max(0, (hi0 - lo0) - (hi - lo));
      const recess = Math.max(0.2, 0.9 - comp * 0.08);
      return {
        lowY: [row.x, loY + (block.side === "lateral" ? recess : 0), (lowerHinge[i].lowY[2] + upperHinge[i].lowY[2]) / 2],
        highY: [row.x, hiY - (block.side === "medial" ? recess : 0), (lowerHinge[i].highY[2] + upperHinge[i].highY[2]) / 2],
      };
    });
    const { backFaces: centerLeftFaces } = stitchAlignedLeg(
      builder,
      [lowerHinge.slice(midFrom, midTo + 1), centerMid, upperHinge.slice(midFrom, midTo + 1)],
      end,
    );
    walls[1].push(...centerLeftFaces);
  } else {
    // Classic conformal Waterbomb twin-rib V-knee block (100% preserved baseline)
    for (const sign of [1,-1] as const) {
      const [from,to] = sign === 1 ? [0,idxLeft] : [idxRight,last];
      const neutralX = (block.rows[from].x + block.rows[to].x) / 2;
      const offsets = ysAt(model.yBounds(neutralX)).map(y => {
        const [lo,hi]=limits(neutralX,y,true);
        const h=hi-lo-2*PAD;
        const run0=h/2*Math.tan(block.settings.angle*RADIANS);
        const link=Math.hypot(h/2,run0);
        const [a,b]=limits(neutralX,y);
        const separation=Math.max(0,b-a-2*PAD);
        return sign*Math.sqrt(Math.max(0,link*link-(separation/2)**2));
      });
      const knees = block.rows.slice(from,to+1).map((row, j) => {
        const i = from + j;
        const [lo,hi] = ysAt(row);
        // The two recessed outer knees give each thick fold a different facet at the side wall.
        const recess = sign === 1 ? 2.8 : 1.25;
        return {
          lowY: [row.x + offsets[0],lo + (block.side === "lateral" ? recess : 0),(lowerHinge[i].lowY[2] + upperHinge[i].lowY[2]) / 2],
          highY: [row.x + offsets[1],hi - (block.side === "medial" ? recess : 0),(lowerHinge[i].highY[2] + upperHinge[i].highY[2]) / 2],
        } satisfies Slice;
      });
      for (let i = from; i < to; i++) {
        const a = knees[i-from], b = knees[i-from+1];
        faceBetween(builder,lowerHinge[i],lowerHinge[i+1],b,a,"lowY",false);
        faceBetween(builder,lowerHinge[i],lowerHinge[i+1],b,a,"highY",true);
        faceBetween(builder,a,b,upperHinge[i+1],upperHinge[i],"lowY",false);
        faceBetween(builder,a,b,upperHinge[i+1],upperHinge[i],"highY",true);
      }
      for (const [index,flip] of [[from,true],[to,false]] as const) {
        const joint = knees[index-from];
        const faces = [...end(lowerHinge[index],joint,flip),...end(joint,upperHinge[index],flip)];
        if (sign === 1 && !flip) walls[0].push(...faces);
        if (sign === -1 && flip) walls[1].push(...faces);
      }
    }
  }

  const shape = tagPartMorphology(builder.closedPart(block.id,"block"), morph);
  if (!rotated) return {part:shape,walls,stop};
  const oriented={...shape,points:shape.points.map(([x,y,t]):Point3=>[...block.mount.xy(x,y),t])};
  const posed=bindMountedPart(oriented,walls,patch,sample?[block.flatBottom,block.flatTop-travel]:undefined,wallsOnly);
  return {part:tagPartMorphology(posed.part, morph),walls:posed.walls,stop};
}

type LayerPoint = (row: Station, channel: number, top: boolean) => Point3;

function loft(id: string, role: PartRole, rows: Station[], from: number, to: number, point: LayerPoint) {
  const builder = new MeshBuilder();
  const deck = rows.map(row => ({
    lower: row.ys.map((_, i) => point(row,i,false)),
    upper: row.ys.map((_, i) => point(row,i,true)),
  }));
  for (let i = 0; i < deck.length - 1; i++) {
    const a = deck[i], b = deck[i + 1];
    for (let j = from; j < to; j++) {
      builder.quad(a.lower[j],b.lower[j],b.lower[j+1],a.lower[j+1],true);
      builder.quad(a.upper[j],b.upper[j],b.upper[j+1],a.upper[j+1]);
    }
    builder.quad(a.lower[from],b.lower[from],b.upper[from],a.upper[from]);
    builder.quad(a.lower[to],b.lower[to],b.upper[to],a.upper[to],true);
  }
  const a = deck[0], b = deck[deck.length - 1];
  for (let j = from; j < to; j++) {
    builder.quad(a.lower[j],a.lower[j+1],a.upper[j+1],a.upper[j],true);
    builder.quad(b.lower[j],b.lower[j+1],b.upper[j+1],b.upper[j]);
  }
  return builder.closedPart(id,role);
}

export function solidAssembly(model: SolidModel, load: SolidLoad, travel: number) {
  if (load.kind === "sample") {
    const part = poseBlock(model,load.block,load,travel,true).part;
    return [part];
  }
  const { length } = model.design.sole;
  const rows = model.rows;
  const upper = (x: number,y: number) => model.upper(x) - imposedOffset(load,travel,x,y);
  const rubber = loft("OUTSOLE_RUBBER","rubber",rows,0,8,(row, i, top) => {
    const { x, ys } = row;
    if (top) return [x,ys[i],model.rocker(x) + OUTSOLE];
    return [mix(length / 2,x,.989),mix(ys[4],ys[i],.968),model.rocker(x)];
  });
  const lower = loft("LOWER_CARRIER","lower",rows,0,8,(row,i,top) =>
    [row.x,row.ys[i],model.lower(row.x) - (top ? 0 : CARRIER)]);
  const deck = loft("UPPER_CARRIER","upper",rows,0,8,(row,i,top) => {
    const y=row.ys[i], z=upper(row.x,y);
    return top ? [mix(length / 2,row.x,.991),mix(row.ys[4],y,.973),z+CARRIER] : [row.x,y,z];
  });
  const span = (a: number,b: number) => rows.filter(row => row.x >= a && row.x <= b);
  const support: LayerPoint = (row,i,top) =>
    [row.x,row.ys[i],top ? upper(row.x,row.ys[i]) : model.lower(row.x)];
  const spine = loft("CENTRAL_SUPPORT","spine",span(model.backEnd,model.frontEnd),3,5,support);
  const heel = loft("HEEL_TRANSITION","end",span(0,model.backEnd),0,8,support);
  const fore = loft("TOE_TRANSITION","end",span(model.frontEnd,length),0,8,support);
  return [rubber,lower,heel,spine,fore,...model.blocks.map(block => poseBlock(model,block,load,travel).part),deck];
}

export function sampleSolid(model: SolidModel, block: Block) {
  const part = poseBlock(model,block,makeSolidLoad(model,"sample",block),0,true).part;
  const { min } = meshBounds(part.points);
  return { ...part, points: part.points.map(([x,y,z]):Point3 => [x-min[0],y-min[1],z-min[2]]) };
}

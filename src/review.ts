import { studyFor } from "./study/registry.ts";
import {displayLabel, type Language} from "./i18n.ts";
import {
  applyPalettePreset,
  cmfMaterialsCsv,
  newCmfProject,
  readCmfProject,
  shoeFold,
  type CmfAsset,
  type CmfProject,
  type VariantId,
  type CmfVariant,
} from "./cmf/cmfProject.ts";
import { findTrace, locateJourney } from "./journey/journeyData.ts";
import type { BoundExperiment } from "./cmf/experiment.ts";
import type { StudioLighting } from "./motion/gsapSetup.ts";

export const chapters = ["需求洞察", "构型探索", "结构生成", "结构验证", "整鞋设计", "方案决策"];
export const criteria = [
  "通勤质感与协调",
  "折纸辨识度",
  "清洁与维护",
  "舒适与轻跑",
  "可制造性",
  "材料与成本",
];
export const weights = [25, 20, 20, 15, 10, 10];
export const decisions = ["待评审", "进入打样", "修改后复审", "保留研究"];
export const lightingNames: Record<StudioLighting, string> = {
  office: "中性白棚",
  daylight: "柔和日光",
  "dark-rim": "深色轮廓",
  raking: "侧向掠射",
};
export const survey = [
  ["低调、有质感，适合通勤", 27, "控制鞋面与中底的明度差，弱化大面积字标。"],
  ["折纸结构带来科技感", 24, "保留一处能够从侧面读懂的标志性折面。"],
  ["外观复杂，上下割裂", 17, "让鞋面织纹走向呼应中底的折线。"],
  ["技术收益不明确", 16, "用剖面解释结构目的，列出对应样件试验。"],
  ["积灰、卡石，难清理", 15, "对比贯通孔、封闭壁与覆膜样件的清洁表现。"],
] as const;
export const hypotheses = {
  waterbomb: [
    "柔性缓冲探索",
    "腰窗放宽后，首次触壁的位置和行程会怎样变化？",
    "同材料后跟压缩，记录力与位移曲线、首次接触及同步侧视影像。",
    "检查腰窗是否卡石，比较冲洗后的残留。",
  ],
  miura: [
    "动态过渡探索",
    "三段斜折带能否调节前掌弯折时的过渡？",
    "记录前掌弯折力矩与三处斜槽的闭合顺序。",
    "检查斜槽积泥与前掌纹理的连续性。",
  ],
  yoshimura: [
    "稳定承托探索",
    "封闭菱形壁与 A 字桥怎样响应偏心载荷？",
    "记录桥脚侧向位移及整底扭转响应。",
    "观察折面明暗秩序，检查桥喉的清洁可达性。",
  ],
};
export interface Review {
  reason: string;
  risks: string;
  notes: string;
  next: string;
  outcome: string;
  trials?: { slow: string; fast: string };
  evidence: string[];
  scores: (number | null)[];
  shield: boolean;
}
export const emptyReview = (): Review => ({
  reason: "",
  risks: "",
  notes: "",
  next: "",
  outcome: decisions[0],
  scores: criteria.map(() => null),
  evidence: criteria.map(() => ""),
  shield: false,
});
export interface Candidate {
  revision?: number;
  id: string;
  sha: string;
  variant: VariantId;
  region: string;
  recipe: CmfVariant;
  review: Review;
  snapshot?: string;
  lighting?: StudioLighting;
}
export interface Book {
  studio?: import("./portfolio.ts").Studio;
  drafts: Record<string, Review>;
  candidates: Candidate[];
  experiments: Record<string, BoundExperiment>;
}
export const emptyBook = (): Book => ({ drafts: {}, candidates: [], experiments: {} });
export function weighted(review: Review) {
  if (weights.some((_, i) => !review.evidence[i]?.trim() || review.scores[i] == null)) return null;
  return weights.reduce((sum, w, i) => sum + (w * review.scores[i]!) / 5, 0);
}
export function initialProject(asset: CmfAsset) {
  const p = newCmfProject(asset);
  p.view = "oblique";
  p.variants.A = applyPalettePreset(p.variants.A, "super-a-graphite", shoeFold(asset.manifest));
  return locateJourney(p, "cmf");
}
export function handoff(p: CmfProject, variant: VariantId, region: string, editing: boolean) {
  if (!findTrace(p.asset.manifest)) return p;
  const draft = locateJourney(p, "cmf", editing);
  return { ...draft, journey: { ...draft.journey!, variant, ...(editing ? { editorRegion: region } : {}) } };
}
export const draftKey = (p: CmfProject, v: VariantId) => p.asset.manifest.sha256 + "-" + v;
export function activeExperiment(p: CmfProject, b: Book) {
  const m = p.asset.manifest,
    data = b.experiments[m.sha256];
  return m.revision.startsWith("lab-") && data?.assetSha === m.sha256 ? data : undefined;
}
export function geometryTitle(p: CmfProject) {
  const m = p.asset.manifest,
    t = findTrace(m);
  const reconstruction=studyFor(m);
  if(reconstruction){
    if(reconstruction.family==="waterbomb")return reconstruction.wide ? "水雷折 · 原案外形重建 1.12×" : "水雷折 · 原案外形重建 1.00×";
    return reconstruction.family==="miura"?"三浦折 · 衍生设计":"吉村折 · 衍生设计";
  }
  return t?.fold === "waterbomb"
    ? "水雷折 " + (m.revision.endsWith("h112") ? "1.12×" : "1.00×")
    : t?.fold === "miura"
      ? "三浦折"
      : t?.fold === "yoshimura"
        ? "吉村折"
        : m.revision.startsWith("lab-")
          ? "实验中底 · " + m.source.variant
          : m.revision;
}
export function reviewCsv(p: CmfProject, b: Book, language:Language = "zh") {
  const exp = activeExperiment(p, b);
  return cmfMaterialsCsv(p, {
    language,
    headers: [
      "来源",
      "工况",
      "力学依据",
      "材料",
      "防尘膜",
      "决策",
      "验证计划",
      "意见",
      "证据与评分",
      "8 km/h 实样",
      "10 km/h 实样",
      "样板状态",
      "A 桥点色",
    ],
    values: (v, region) => {
      const a = p.variants[v].assignments[region],
        accent = p.variants[v].bridge;
      const r = b.drafts[draftKey(p, v)] ?? emptyReview();
      return [
        geometryTitle(p),
        exp?.load ?? "",
        exp?.atssl ? "代理模型估算" : "无对应估算",
        exp?.atssl?.materialId ?? "",
        r.shield ? "候选·待验证" : "未选",
        r.outcome,
        r.next,
        r.notes,
        criteria.map((name, i) => displayLabel(name, language) + " " + (r.scores[i] ?? displayLabel("待验证", language)) + " " + r.evidence[i]).join(" / "),
        r.trials?.slow ?? "",
        r.trials?.fast ?? "",
        a.recheck ? "待复核" : a.sampleId ? "已关联样板" : "虚拟预览",
        region === "midsole.bridge" && accent?.enabled ? accent.color + " / " + (accent.facetIndex + 1) : "",
      ];
    },
  });
}
export function checkedReview(raw: Review): Review {
  if (
    !raw ||
    (raw.trials && (typeof raw.trials.fast !== "string" || typeof raw.trials.slow !== "string")) ||
    !decisions.includes(raw.outcome) ||
    typeof raw.shield !== "boolean" ||
    ![raw.notes, raw.next, raw.risks, raw.reason].every((x) => typeof x === "string") ||
    !Array.isArray(raw.evidence) ||
    !Array.isArray(raw.scores) ||
    raw.scores.length !== 6 ||
    raw.evidence.length !== 6 ||
    criteria.some(
      (_, i) =>
        typeof raw.evidence[i] !== "string" ||
        (raw.scores[i] !== null && (!raw.evidence[i].trim() || ![1, 2, 3, 4, 5].includes(raw.scores[i]!))),
    )
  )
    throw Error("评审记录或证据不完整。");
  return raw;
}
export function checkBook(b: Book, library: Record<string, CmfProject>) {
  if (!b?.drafts || !b.experiments || !Array.isArray(b.candidates)) throw Error("缺少评审档案。");
  for (const [id, p] of Object.entries(library)) {
    if (id !== p.asset.manifest.sha256) throw Error("方案索引不符。");
    const t = findTrace(p.asset.manifest);
    if (p.journey && (p.journey.fold !== t?.fold || p.journey.feature !== t.feature.id))
      throw Error("构型与追踪记录不符。");
  }
  for (const [k, r] of Object.entries(b.drafts)) {
    if (!library[k.slice(0, -2)] || !/-[AB]$/.test(k)) throw Error("评审缺失对应装配。");
    checkedReview(r);
  }
  for (const [sha, p] of Object.entries(library)) {
    if (
      p.asset.manifest.revision.startsWith("lab-") !== !!activeExperiment(p, b) ||
      (b.experiments[sha] && !activeExperiment(p, b))
    )
      throw Error("中底与验证记录不匹配。");
  }
  for (const c of b.candidates) {
    const p = library[c.sha];
    if (
      !p ||
      typeof c.id !== "string" ||
      !["A", "B"].includes(c.variant) ||
      !Object.hasOwn(p.variants.A.assignments, c.region)
    )
      throw Error("候选几何缺失。");
    if (
      c.snapshot !== undefined &&
      (typeof c.snapshot !== "string" ||
        c.snapshot.length > 600000 ||
        !/^data:image\/jpeg;base64,[a-zA-Z0-9+/]+=*$/.test(c.snapshot))
    )
      throw Error("候选图像格式不符。");
    if (c.lighting !== undefined && !Object.hasOwn(lightingNames, c.lighting))
      throw Error("候选影棚设置无效。");
    checkedReview(c.review);
    c.recipe = readCmfProject({ ...p, variants: { ...p.variants, [c.variant]: c.recipe } }).variants[
      c.variant
    ];
  }
  return b;
}

// A changed recipe needs a new decision. Retain the discussion, not the previous evidence.
export function reviseBook(book: Book, prev: CmfProject, next: CmfProject): Book {
  if (prev.asset.manifest.sha256 !== next.asset.manifest.sha256 || prev.variants === next.variants)
    return book;
  const drafts = { ...book.drafts };
  const swapped = next.variants.A === prev.variants.B && next.variants.B === prev.variants.A;
  for (const v of ["A", "B"] as const) {
    const key = draftKey(prev, v);
    if (swapped) {
      drafts[key] = book.drafts[draftKey(prev, v === "A" ? "B" : "A")] ?? emptyReview();
      continue;
    }
    const old = drafts[key],
      a = prev.variants[v],
      b = next.variants[v];
    if (
      !old ||
      a === b ||
      JSON.stringify([a.assignments, a.patternRecipe, a.bridge, a.foldColors, a.detailEdition]) ===
        JSON.stringify([b.assignments, b.patternRecipe, b.bridge, b.foldColors, b.detailEdition])
    )
      continue;
    drafts[key] = {
      ...emptyReview(),
      reason: old.reason,
      risks: old.risks,
      notes: old.notes,
      next: old.next,
      shield: old.shield,
    };
  }
  return { ...book, drafts };
}

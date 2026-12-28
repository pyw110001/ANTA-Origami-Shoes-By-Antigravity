import {ocean} from "./study/appearance.ts";
import {studyFor,studyEdition} from "./study/registry.ts";
import {displayLabel, type Language} from "./i18n.ts";
import {
  newCmfProject,
  applyPalettePreset,
  cmfMaterialsCsv,
  shoeFold,
  type CmfProject,
  type CmfVariant,
  type VariantId,
  type TrialTask,
} from "./cmf/cmfProject.ts";
import { draftKey, emptyReview, type Book, type Candidate } from "./review.ts";

import {foldZones, studioEdition} from "./cmf/foldColors.ts";
export const dimensions = [
  "通勤质感与整体协调",
  "折纸辨识与品牌语言",
  "鞋面与中底的视觉统一",
  "色彩与材料表达",
  "设计差异化",
];
const weights = [30, 25, 20, 15, 10];
export const pageNames = [
  "折纸鞋履 CMF 提案",
  "设计任务与消费洞察",
  "鞋型选评",
  "折纸设计语言",
  "CMF 系列方向",
  "主推设计",
  "材料与工艺",
  "打样与后续",
];
export interface Notes {
  reason: string;
  pros: string;
  risk: string;
  feedback: string;
  scores: number[];
  basis: string[];
}
export function blankNotes(): Notes {
  return {
    reason: "",
    pros: "",
    risk: "",
    feedback: "",
    scores: weights.map(() => 0),
    basis: weights.map(() => ""),
  };
}
export interface Plan {
  ids: string[];
  primary?: string;
  alternate?: string;
  reason: string;
  pages: { key: number; title: string; copy: string; hidden: boolean }[];
  weights: number[];
}
export interface Studio {
  brief: { goal: string; people: string; words: string };
  plans: Record<string, Plan>;
  notes: Record<string, Notes>;
}
export const defaultBrief = {
        goal: "高端通勤 · 兼顾轻跑",
        people: "重视日常穿搭与轻运动的城市通勤者",
        words: "低调质感、折纸辨识、易于打理",
};
export function studio(book: Book): Studio {
  return (
    book.studio ?? {
      brief: {...defaultBrief},
      plans: {},
      notes: {},
    }
  );
}
export function plan(book: Book, sha: string): Plan {
  return (
    studio(book).plans[sha] ?? {
      ids: book.candidates
        .filter((c) => c.sha === sha)
        .slice(0, 3)
        .map((c) => c.id),
      reason: "",
      weights: [...weights],
      pages: pageNames.map((title, key) => ({ key, title, copy: "", hidden: false })),
    }
  );
}
export function withPlan(book: Book, sha: string, patch: Partial<Plan>): Book {
  const s = studio(book);
  return { ...book, studio: { ...s, plans: { ...s.plans, [sha]: { ...plan(book, sha), ...patch } } } };
}
export function ordered(book: Book, sha: string, delivery = false) {
  const { ids, primary, alternate } = plan(book, sha);
  const list = delivery
    ? Array.from(new Set([primary, alternate, ...ids]))
        .filter(Boolean)
        .slice(0, 3)
    : ids;
  return list
    .map((id) => book.candidates.find((c) => c.id === id && c.sha === sha))
    .filter((c): c is Candidate => !!c);
}
export function score(n: Notes, w = weights) {
  if (w.reduce((a, b) => a + b, 0) !== 100 || dimensions.some((_, i) => !n.basis[i]?.trim() || !n.scores[i]))
    return null;
  return w.reduce((s, v, i) => s + v * n.scores[i], 0) / 5;
}
export const templates = ["石墨通勤", "暖砂都市", "雾橄榄"];
export function template(p: CmfProject, i: number): CmfVariant {
  const base = applyPalettePreset(
    newCmfProject(p.asset).variants.A,
    (["super-a-graphite", "h2-infinity", "super-a-olive"] as const)[i],
  );
  const colors = [
    ["#353d40", "#4d5555", "#5b6966", "#697d75", "#282c2d"],
    ["#e1d7c7", "#c9bca9", "#ede6da", "#938875", "#83776a"],
    ["#848974", "#565f52", "#a4ad8d", "#d3b16c", "#363c34"],
  ][i];
  const assignments = Object.fromEntries(
    Object.entries(base.assignments).map(([id, a]) => {
      const color =
        colors[
          id === "midsole.bridge" || id === "upper.laces"
            ? 3
            : id === "outsole.rubber" || id === "upper.collar"
              ? 4
              : id === "midsole.folds" || id === "upper.heel"
                ? 2
                : id.startsWith("midsole")
                  ? 1
                  : 0
        ];
      return [
        id,
        {
          ...a,
          ...(i === 1 && a.film ? { film: { ...a.film, tint: "#c4b9a6", strength: 0.22 } } : {}),
          ...(i === 1 && a.print ? { print: { ...a.print, color: "#8d8576" } } : {}),
          color: i ? color : a.color,
          materialCode: "",
          sampleId: "",
          process: "",
          recheck: false,
          finish: id === "midsole.folds" ? (i === 1 ? "matte" : "satin") : a.finish,
        } as typeof a,
      ];
    }),
  );
  return {
    ...(foldZones(p.asset.manifest).length ? {detailEdition:studyFor(p.asset.manifest)?studyEdition:studioEdition}:{}),
    name: templates[i],
    series: "template-" + i,
    assignments,
    patternRecipe:
      i === 1
        ? {
            ...base.patternRecipe,
            secondaryColor: "#c7bea9",
            accentColor: "#938878",
            reflectiveColor: "#c8bcac",
            midsoleGradientColor: "#c3b397",
          }
        : base.patternRecipe,
  };
}
export function workingProject(p: CmfProject) {
  if (!shoeFold(p.asset.manifest)) return p;
  if(studyFor(p.asset.manifest))return {...p, variants:{A:ocean(p),B:template(p,0)}};
  return { ...p, variants: { A: template(p, 0), B: template(p, 1) } };
}
export function seed(book: Book, p: CmfProject): Book {
  const sha = p.asset.manifest.sha256;
  if (book.candidates.some((c) => c.sha === sha)) return book;
  const region =
    p.asset.manifest.regions.find((r) => r.id === "midsole.folds")?.id ?? p.asset.manifest.regions[0].id;
  const recipes = [p.variants.A, p.variants.B];
  if (shoeFold(p.asset.manifest)) recipes.push(template(p, studyFor(p.asset.manifest)?1:2));
  const items = recipes.map((recipe, i): Candidate => {
    const variant = i === 1 ? "B" : "A";
    return {
      sha,
      id: crypto.randomUUID(),
      revision: 1,
      region,
      variant,
      recipe: structuredClone(recipe),
      review: structuredClone(i === 2 ? emptyReview() : (book.drafts[draftKey(p, variant)] ?? emptyReview())),
    };
  });
  const next = { ...book, candidates: [...items, ...book.candidates] };
  return withPlan(next, sha, { ids: items.map((c) => c.id) });
}
export const seriesOf = (c: Candidate) => c.recipe.series ?? "slot-" + c.variant;
export function freeze(
  book: Book,
  p: CmfProject,
  v: VariantId,
  region: string,
  meta: Pick<Candidate, "snapshot" | "lighting"> = {},
): Book {
  const sha = p.asset.manifest.sha256,
    recipe = p.variants[v],
    review = book.drafts[draftKey(p, v)] ?? emptyReview();
  const family = book.candidates.filter(
    (c) => c.sha === sha && seriesOf(c) === (recipe.series ?? "slot-" + v),
  );
  const last = family[0];
  if (last && !meta.snapshot) {
    const signature = (r: CmfVariant, t: Candidate["review"]) =>
      JSON.stringify([
        r.name,
        r.assignments,
        r.patternRecipe,
        r.tasks,
        r.bridge,
        r.detailEdition,
        r.foldColors && Object.entries(r.foldColors).sort(),
        t.reason,
        t.risks,
        t.notes,
        t.next,
        t.outcome,
        t.scores,
        t.evidence,
        t.shield,
        t.trials,
      ]);
    if (family.some((c) => signature(c.recipe, c.review) === signature(recipe, review))) return book;
  }
  const c: Candidate = {
    ...meta,
    sha,
    id: crypto.randomUUID(),
    variant: v,
    region,
    recipe: structuredClone(recipe),
    review: structuredClone(review),
    revision: 1 + Math.max(0, ...family.map((c) => c.revision ?? 1)),
  };
  const prev = plan(book, sha),
    ids = [...prev.ids],
    pos = ids.findIndex((id) => family.some((c) => c.id === id));
  if (pos < 0) ids.unshift(c.id);
  else ids[pos] = c.id;
  return withPlan({ ...book, candidates: [c, ...book.candidates] }, sha, { ids: ids.slice(0, 3) });
}
export function removeVersion(book: Book, id: string) {
  const c = book.candidates.find((c) => c.id === id);
  if (!c) return book;
  const p = plan(book, c.sha);
  if (p.primary === id || p.alternate === id || book.candidates.filter((x) => x.sha === c.sha).length <= 1)
    return book;
  const ids = p.ids.filter((i) => i !== id);
  const s = studio(book),
    notes = { ...s.notes };
  delete notes[id];
  if (!ids.length) ids.push(book.candidates.find((x) => x.sha === c.sha && x.id !== id)!.id);
  return withPlan(
    { ...book, studio: { ...s, notes }, candidates: book.candidates.filter((x) => x.id !== id) },
    c.sha,
    { ids },
  );
}
export const blankTask = (): TrialTask => ({ status: "待确认", owner: "", date: "", sample: "", record: "" });
export function tasks(r: CmfVariant, shield: boolean) {
  const list = ["清洁与藏污", "局部透气", "耐久与弯折", "材料成本", "工艺可制造性", "力学表现"];
  if (shield) list.push("薄膜颜色与透明度", "折弯起皱", "边缘粘合耐久", "清洁前后外观", "覆膜区透气性");
  if (r.bridge?.enabled) list.push("桥脚点色与附着");
  if (Object.values(r.assignments).some((a) => a.film?.enabled)) list.push("热贴膜边缘与折痕");
  if (Object.values(r.assignments).some((a) => a.print?.enabled)) list.push("印刷耐折与色牢度");
  return list.map((label) => ({ label, ...(r.tasks?.[label] ?? blankTask()) }));
}
export function sampleState(a: CmfVariant["assignments"][string]) {
  return a.recheck ? "待复核" : a.sampleId ? "已关联样板" : "虚拟预览";
}
export function leadCsv(p: CmfProject, book: Book, language:Language = "zh") {
  const sha = p.asset.manifest.sha256,
    c = ordered(book, sha, true)[0];
  if (!c || c.id !== plan(book, sha).primary) throw Error("请先指定本鞋型的主推版本");
  const b = c.recipe.bridge;
  return cmfMaterialsCsv(
    { ...p, variants: { ...p.variants, [c.variant]: c.recipe } },
    {
      language,
      role: "主推",
      headers: ["候选编号", "配方版本", "样板状态", "A 桥点色", "防尘膜候选", "打样进度", "鞋面纹理配方"],
      values: (_, id) => [
        c.id,
        "v" + (c.revision ?? 1),
        sampleState(c.recipe.assignments[id]),
        id === "midsole.bridge" && b?.enabled ? b.color + " / " + (b.facetIndex + 1) : "",
        c.review.shield ? "启用" : "关闭",
        tasks(c.recipe, c.review.shield)
          .map((t) => [displayLabel(t.label, language), displayLabel(t.status, language), t.owner, t.sample, t.date, t.record].filter(Boolean).join(" "))
          .join(" / "),
        id.startsWith("upper.") ? JSON.stringify(c.recipe.patternRecipe) : "",
      ],
    },
    [c.variant],
  );
}
export function validateStudio(book: Book, lib: Record<string, CmfProject>) {
  const s = studio(book),
    ids = new Set(book.candidates.map((c) => c.id));
  const fail = () => {
    throw Error("候选、评价或提案版本不匹配。");
  };
  const str = (v: unknown) => typeof v === "string" && v.length <= 4000;
  if (
    ids.size !== book.candidates.length ||
    book.candidates.some(
      (c) =>
        !c.id ||
        Object.hasOwn(Object.prototype, c.id) ||
        (c.revision !== undefined && (!Number.isSafeInteger(c.revision) || c.revision < 1)),
    ) ||
    ![s.brief.goal, s.brief.words, s.brief.people].every(str)
  )
    fail();
  for (const [sha, p] of Object.entries(s.plans)) {
    if (
      !lib[sha] ||
      !p.ids.length ||
      p.ids.length > 3 ||
      new Set(p.ids).size !== p.ids.length ||
      (p.primary && p.primary === p.alternate) ||
      [...p.ids, p.primary, p.alternate].some(
        (id) => id !== undefined && !book.candidates.some((c) => c.sha === sha && c.id === id),
      ) ||
      !str(p.reason) ||
      p.pages.length !== 8 ||
      new Set(p.pages.map((x) => x.key)).size !== 8 ||
      p.pages.every((x) => x.hidden) ||
      p.pages.some(
        (x) =>
          !Number.isInteger(x.key) ||
          !pageNames[x.key] ||
          !str(x.title) ||
          !str(x.copy) ||
          typeof x.hidden !== "boolean",
      ) ||
      p.weights.length !== 5 ||
      p.weights.some((w) => !Number.isInteger(w) || w < 0 || w > 100)
    )
      fail();
  }
  for (const [id, n] of Object.entries(s.notes))
    if (
      !ids.has(id) ||
      n.scores.length !== 5 ||
      n.basis.length !== 5 ||
      ![n.reason, n.pros, n.risk, n.feedback, ...n.basis].every(str) ||
      n.scores.some((x) => !Number.isInteger(x) || x < 0 || x > 5)
    )
      fail();
}

import { uiText } from "./i18n.ts";
import { useRef, useEffect, useState } from "react";
import { Crosshair, RotateCcw, Sun } from "lucide-react";
import { StudioDock, type StudioDockItem } from "./ui/bits/index.ts";
import { loadCmfScene, disposeAssetScene } from "./cmf/cmfAsset.ts";
import { createCmfViewer, type CmfViewer, type StudyLayers } from "./cmf/cmfViewer.ts";
import { type CmfAsset, type CmfProject, type CmfVariant, type CmfView } from "./cmf/cmfProject.ts";
import { type FoldEntry, FOLD_ENTRIES } from "./cmf/cmfCatalog.ts";
import {featuresFor,rangesFor,ocean} from "./study/appearance.ts";
import {studyFor} from "./study/registry.ts";
import { type InteractiveFeatureItem } from "./journey/journeyData.ts";
import { lightingNames, initialProject, type Candidate } from "./review.ts";
import { template } from "./portfolio.ts";
import type { Flow } from "./WorkbenchShell.tsx";
export const strategies = {
  waterbomb: {
    aim: "科技通勤",
    focus: "后跟腰窗",
    words: "收拢 · 张力 · 层次",
    feature: "waist-window",
    view: "detail",
    reason: "腰窗与后跟收拢线形成明暗层次，适合突出折纸的结构感。",
    color: "拉开孔壁与外壁的明度，哑光主体搭配局部半透。",
    upper: "后跟织纹向腰窗收拢",
    risk: "核对腰窗积灰与覆膜边缘清洁。",
  },
  miura: {
    aim: "轻跑运动",
    focus: "前掌斜折带",
    words: "连续 · 方向 · 速度",
    feature: "slant-2",
    view: "fore",
    reason: "连续的前掌折带为鞋面提供明确的运动方向。",
    color: "顺折带渐变，以细纹理和局部光泽强调方向。",
    upper: "斜向针织与热贴膜呼应折带",
    risk: "检查斜槽积泥和弯折后的印刷完整性。",
  },
  yoshimura: {
    aim: "高端通勤",
    focus: "菱形切面与中足桥",
    words: "秩序 · 切面 · 稳定",
    feature: "a-bridge",
    view: "midfoot",
    reason: "有序的菱形切面适合同色系处理，中足桥提供克制的识别点。",
    color: "延续中底主色，以细磨砂和缎面区分折面，桥脚局部点色。",
    upper: "有序织纹配合简洁分割",
    risk: "检查桥脚转角的表面处理与清洁便利性。",
  },
} as const;
export function strategyFor(form:FoldEntry){
 const study=studyFor(form.asset.manifest),s=strategies[form.key];
 if(!study)return s;
 switch(form.key) {
  case "waterbomb":return {...s,focus:"前掌三窗与后跟单窗",feature:"w02",view:"fore" as const,reason:"前掌四个折心由大到小，三组窗口和后掌单窗分列 A 桥两端。",upper:"鞋面织纹沿分段承托层向前延伸"};
  case "miura":return {...s,focus:"双排连续斜折带",feature:"m04",reason:"两排平行四边形沿鞋长错移，前掌三组、后掌两组折带延续斜向节奏。"};
  case "yoshimura":return {...s,focus:"错排菱面与交替三角窗",feature:"y05",view:"fore" as const,reason:"错排三角面在横向折脊处相接，交替开窗保留菱面秩序。"};
 }
}
export const views = [
  ["oblique", "整鞋"],
  ["lateral", "外侧"],
  ["rear", "后斜"],
  ["detail", "后跟"],
  ["fore", "前掌"],
  ["midfoot", "中足"],
  ["upperDetail", "织纹"],
] as const;
export type Sheet = {
  asset: CmfAsset;
  recipe: CmfVariant;
  id: string;
  shield?: boolean;
  hot?: InteractiveFeatureItem;
};
const graphite = template(initialProject(FOLD_ENTRIES[0].asset), 0);
export function sameColor(forms: readonly FoldEntry[], hot = false,blue=!!studyFor(forms[0].asset.manifest)): Sheet[] {
  const shared=blue?ocean(forms[0]):studyFor(forms[0].asset.manifest)?template(initialProject(forms[0].asset),0):graphite;
  return forms.map((f) => {
    const feature = featuresFor(f.asset.manifest).find((x)=>x.id===strategyFor(f).feature);
    return { asset: f.asset, id: f.key, recipe: shared, hot: hot ? feature : undefined };
  });
}
export function sheet(p: CmfProject, c: Candidate): Sheet {
  return { asset: p.asset, id: c.id, recipe: c.recipe, shield: c.review.shield };
}
type PickRegion = (index: number, region: string, x: number, y: number, feature?: string) => void;
export async function studioView(
  host: HTMLDivElement,
  items: Sheet[],
  view: CmfView,
  lighting: Flow["lighting"],
  pick?: PickRegion,
  alive = () => true,
) {
  const assets = [...new Map(items.map((i) => [i.asset.manifest.sha256, i.asset])).values()];
  const results = await Promise.allSettled(assets.map(loadCmfScene));
  const scenes = results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
  let viewer: CmfViewer | undefined;
  try {
    if (!alive()) {
      scenes.forEach(disposeAssetScene);
      return;
    }
    for (const res of results) if (res.status === "rejected") throw res.reason;
    const entries = items.map((i) => ({
      scene: scenes[assets.findIndex((a) => a.manifest.sha256 === i.asset.manifest.sha256)],
      recipe: i.recipe,
      manifest: i.asset.manifest,
      label: i.recipe.name,
      revision: i.asset.manifest.revision,
    }));
    const anchors = items[0].hot
      ? items.map((i, k) => ({
          region: i.hot!.region,
          ranges: rangesFor(i.asset.manifest).filter((r) => i.hot!.parts.includes(r.part)),
          node: host.querySelectorAll<HTMLButtonElement>(".pin-dot")[k],
        }))
      : undefined;
    viewer = createCmfViewer(
      host,
      {
        kind: "forms",
        entries,
        anchors,
        onPick: (index, region, x, y, node, face) => {
          const manifest=items[index].asset.manifest;
          const part = rangesFor(manifest).find(
            (range) =>
              range.node === node &&
              face !== undefined &&
              face >= range.start &&
              face < range.start + range.count,
          )?.part;
          const f =
            part
              ? featuresFor(manifest).find(
                  (item) => item.region === region && item.parts.includes(part),
                )
              : undefined;
          pick?.(index, region, x, y, f?.id);
        },
        assignments: items[0].recipe.assignments,
      },
      { ...initialProject(items[0].asset), view },
    );
    viewer.setLighting(lighting, { instant: true });
    if (items.some((i) => i.recipe.bridge?.enabled))
      viewer.setBridgeFacetAccent(items[0].recipe.bridge, ...items.slice(1).map((i) => i.recipe.bridge));
    if (items.some((i) => i.shield)) viewer.setDustShield(...items.map((i) => !!i.shield));
    return viewer;
  } catch (e) {
    if (viewer) viewer.dispose();
    else scenes.forEach(disposeAssetScene);
    throw e;
  }
}
export function StudioStage({
  items,
  lighting,
  view,
  split = null,
  diff = false,
  pick,
  reset = 0,
  live = false,
  camera,
  suspended = false,
  study,
}: {
  items: Sheet[];
  lighting: Flow["lighting"];
  view: CmfView;
  split?: number | null;
  diff?: boolean;
  pick?: PickRegion;
  reset?: number;
  live?: boolean;
  camera?: Flow["camera"];
  suspended?: boolean;
  study?:StudyLayers;
}) {
  const host = useRef<HTMLDivElement>(null),
    viewer = useRef<CmfViewer | null>(null),
    latest = useRef({ pick, view, lighting, diff, split, suspended, study });
  latest.current = { pick, view, lighting, diff, split, suspended, study };
  const key = JSON.stringify(
    items.map((i) => [i.id, i.asset.manifest.sha256, i.hot?.region, live ? i.recipe : null, !!i.shield]),
  );
  const [error, setError] = useState(""),
    [ready, setReady] = useState("");
  const pose = useRef<ReturnType<CmfViewer["capturePose"]>>(undefined);
  useEffect(() => {
    let active = true;
    setError("");
    setReady("");
    const timer = window.setTimeout(
      () =>
        studioView(
          host.current!,
          items,
          view,
          lighting,
          (...args) => latest.current.pick?.(...args),
          () => active,
        )
          .then((v) => {
            if (!v) return;
            if (!active) {
              v.dispose();
              return;
            }
            const now = latest.current;
            viewer.current = v;
            v.suspend(now.suspended);
            if (
              now.view !== view ||
              now.lighting !== lighting ||
              now.split !== null ||
              now.diff ||
              pose.current
            )
              v.batch(() => {
                if (now.view !== view) v.setView(now.view, { instant: true });
                if (now.lighting !== lighting) v.setLighting(now.lighting, { instant: true });
                v.setComparison(now.split, now.diff);
                v.restorePose(pose.current);
              });
            if(now.study)v.setStudy(now.study);
            setReady(key);
          })
          .catch((e) => {
            if (active) setError(String(e));
          }),
      live ? 150 : 0,
    );
    return () => {
      clearTimeout(timer);
      active = false;
      if (viewer.current) {
        pose.current = viewer.current.capturePose();
        viewer.current.dispose();
        viewer.current = null;
      }
    };
  }, [key]);
  useEffect(() => {
    if(study)viewer.current?.setStudy(study);
  }, [study?.mode, study?.zone, study?.poster, study?.separation, study?.probe, study?.registration]);
  useEffect(() => {
    viewer.current?.suspend(suspended);
  }, [suspended]);
  useEffect(() => {
    const hostEl = host.current;
    if (!hostEl || !camera) return;
    const store = () => {
      if (viewer.current) camera.current = viewer.current.capturePose();
    };
    hostEl.addEventListener("pointerup", store);
    hostEl.addEventListener("wheel", store);
    return () => {
      hostEl.removeEventListener("pointerup", store);
      hostEl.removeEventListener("wheel", store);
    };
  }, [camera]);
  useEffect(() => {
    viewer.current?.setView(view);
  }, [view, reset]);
  useEffect(() => {
    viewer.current?.setLighting(lighting);
  }, [lighting]);
  useEffect(() => {
    viewer.current?.setComparison(split, diff);
  }, [split, diff]);
  return (
    <div ref={host} className="studio-canvas model-stage" data-ready={ready === key} data-light={lighting}>
      {study&&<div hidden aria-hidden="true" className="study-probe"/>}
      {items.map(
        (it, i) =>
          it.hot && (
            <button
              hidden
              type="button"
              key={it.id}
              className="pin-dot"
              aria-label={uiText("观察" + it.hot.label)}
              title={uiText(it.hot.label)}
              onClick={() => pick?.(i, it.hot!.region, 0, 0, it.hot!.id)}
            >
              <span className="pin-dot-plus" aria-hidden="true">
                +
              </span>
            </button>
          ),
      )}
      {uiText((ready !== key || error) && (
        <span className="loading-note" role="status">
          {uiText(error || "正在加载整鞋…")}
        </span>
      ))}
    </div>
  );
}
export function ViewControls({
  view,
  setView,
  flow,
  hot,
  onToggleHot,
  floating = false,
}: {
  view: CmfView;
  setView: (v: CmfView) => void;
  flow: Flow;
  hot?: boolean;
  onToggleHot?: () => void;
  floating?: boolean;
}) {
  const dockItems: StudioDockItem[] = [
    ...views.map(([v, t]) => ({
      id: v,
      label: t,
      active: v === view,
      onClick: () => setView(v),
    })),
    {
      id: "reset",
      label: "重置",
      title: "重置机位",
      icon: <RotateCcw size={13} />,
      dividerBefore: true,
      onClick: () => setView("oblique"),
    },
  ];
  return (
    <div className={floating ? "view-controls studio-dock-floating" : "view-controls studio-dock-inline"}>
      <div className="studio-dock-shell">
        <StudioDock
          items={dockItems}
          magnification={1.12}
          distance={84}
          className="studio-dock-inner"
          ariaLabel={uiText("视口机位")}
        />
        <span className="bit-dock-divider" aria-hidden="true" />
        <label className="dock-light-picker">
          <Sun size={14} aria-hidden="true" />
          <select
            aria-label={uiText("影棚灯光")}
            value={flow.lighting}
            onChange={(e) => flow.setLighting(e.target.value as Flow["lighting"])}
          >
            {Object.entries(lightingNames).map(([id, label]) => (
              <option value={id} key={id}>
                {uiText(label)}
              </option>
            ))}
          </select>
        </label>
        {onToggleHot && (
          <>
            <span className="bit-dock-divider" aria-hidden="true" />
            <button type="button" className="dock-toggle-pill" aria-pressed={!!hot} onClick={onToggleHot}>
              <Crosshair size={13} aria-hidden="true" />
              <span>{uiText("折纸热点")}</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
}
export function Swatches({ recipe }: { recipe: CmfVariant }) {
  return (
    <div className="swatch-line">
      {Array.from(
        new Set([
          ...Object.values(recipe.foldColors ?? {}),
          ...["upper.vamp", "midsole.shell", "midsole.folds", "midsole.bridge", "outsole.rubber"]
            .map((k) => recipe.assignments[k]?.color)
            .filter(Boolean),
          ...Object.values(recipe.assignments).map((a) => a.color),
        ]),
      )
        .slice(0, 5)
        .map((color) => (
          <i key={color} title={uiText(color)} style={{ backgroundColor: color }} />
        ))}
    </div>
  );
}

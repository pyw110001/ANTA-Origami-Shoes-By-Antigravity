import { uiText, getLanguage, setLanguage } from "./i18n.ts";
import { Menu } from "./StudioControls.tsx";
import { Play, AlignJustify, DraftingCompass } from "lucide-react";
import { mainRoutes, type Theme } from "./workflow.ts";
import { type Book, type Review, type Candidate } from "./review.ts";
import type { CmfProject, VariantId, CmfAsset, ShoeFold } from "./cmf/cmfProject.ts";
import type { StudioLighting } from "./motion/gsapSetup.ts";

const chapters = ["鞋型选评", "CMF 设计", "方案对比", "提案交付"];
export interface Flow {
  engineering:(asset?: CmfAsset, variant?: VariantId, zone?: string)=>void;
  origins:(family:ShoeFold,wide?:boolean)=>void;
  forceFlow: boolean;
  toggleForce: () => void;
  setBook: import("react").Dispatch<import("react").SetStateAction<Book>>;
  design: (
    asset: CmfAsset,
    feature: string,
    region: string,
    view: CmfProject["view"],
    reason?: string,
    wide?: boolean,
    pose?: Flow["camera"]["current"],
    variant?: VariantId,
  ) => void;
  camera: { current: ReturnType<import("./cmf/cmfViewer.ts").CmfViewer["capturePose"]> | undefined };
  feature: string;
  setFeature: (id: string) => void;
  chapter: number;
  go: (i: number) => void;
  theme: Theme;
  toggleTheme: () => void;
  presenting: boolean;
  present: () => void;
  exitPresentation: () => void;
  lighting: StudioLighting;
  setLighting: (v: StudioLighting) => void;
  variant: VariantId;
  region: string;
  pick: (v: VariantId, r: string) => void;
  review: Review;
  patch: (r: Partial<Review>) => void;
  save: () => void;
  book: Book;
  pin: (snapshot?: string) => void;
  restore: (c: Candidate) => void;
  restoreDraft: (p: CmfProject, reviews: Review[]) => void;
  remove: (id: string) => void;
  library: Record<string, CmfProject>;
  labAsset?: CmfAsset;
  wide: boolean;
  setWide: (v: boolean) => void;
  material: import("./mechanics/constitutive.ts").MidsoleMaterialId;
  setMaterial: (id: import("./mechanics/constitutive.ts").MidsoleMaterialId) => void;
}
import { useEffect, useRef, type ChangeEvent, type ReactNode } from "react";
import {
  Wrench,
  ArrowRight,
  ChevronDown,
  Moon,
  Sun,
  Presentation,
  BookOpen,
  Download,
  FileBox,
  FileImage,
  FileJson,
  FileSpreadsheet,
  FileUp,
  FolderOpen,
  RefreshCw,
  Save,
  ScanLine,
  X,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import researchEn from "../docs/waterbomb-research.en.md?raw";
import research from "../docs/waterbomb-research.md?raw";
import { MAX_PROJECT_BYTES } from "./cmf/cmfProject.ts";
import {
  DURATION_FAST,
  DURATION_MED,
  EASE_EXPO,
  EASE_OUT,
  Flip,
  gsap,
  prefersReducedMotion,
  useGSAP,
} from "./motion/gsapSetup.ts";
import { WORKBENCH_MODES, type DesignStage, type Mode } from "./project.ts";
import { MagneticButton } from "./ui/bits/index.ts";
export type { Mode } from "./project.ts";

export type WorkbenchStage = DesignStage | "journey" | "cmf";
export interface Notice {
  text: string;
  error?: boolean;
}

export interface WorkbenchBindings {
  flow: Flow;
  notice: Notice | null;
  setNotice: (notice: Notice | null) => void;
  onLoad: (source: string, name: string, current: () => boolean) => Promise<void>;
  stages: { active: WorkbenchStage | "legacy"; select: (stage: WorkbenchStage) => void; sync: () => void };
  onProjectSave: () => void;
}

interface ExportAction {
  format: "svg" | "fold" | "obj" | "stl" | "png" | "csv";
  label: string;
  run: () => void;
  disabled?: boolean;
}

const EXPORT_ICON = {
  svg: ScanLine,
  fold: FileJson,
  obj: FileBox,
  stl: FileBox,
  png: FileImage,
  csv: FileSpreadsheet,
};

// Persists Flip state across WorkbenchShell mounts when switching between stage workbenches.
let pendingStageFlipState: Flip.FlipState | null = null;
let pendingModeFlipState: Flip.FlipState | null = null;

function FoldMark() {
  return (
    <div className="fold-mark" aria-hidden="true">
      <svg viewBox="0 0 44 44">
        <path
          d="M5 31 13 14 22 21 39 8 30 35 21 25 5 31Z M5 31 22 21 30 35 M13 14 21 25 M22 21 39 8"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="square"
          strokeLinejoin="miter"
        />
      </svg>
    </div>
  );
}

export function LanguageButton() {
  const english = getLanguage() === "en";
  const label = english ? "Switch to Chinese" : "切换至英文";
  return (
    <button type="button" className="language-switch" aria-label={label} title={label}
      lang={english ? "zh-CN" : "en"} onClick={() => setLanguage(english ? "zh" : "en")}>
      {english ? "中文" : "EN"}
    </button>
  );
}

export function ThemeButton({ flow }: { flow: Flow }) {
  const label = flow.theme === "light" ? "切换到深色" : "切换到浅色";
  return (
    <button
      type="button"
      className="theme-button"
      title={uiText(label)}
      aria-label={uiText(label)}
      onClick={flow.toggleTheme}
    >
      {flow.theme === "light" ? <Moon size={17} /> : <Sun size={18} />}
    </button>
  );
}

export function WorkbenchShell({
  flow,
  mode,
  modes = WORKBENCH_MODES,
  onMode,
  onNavigate,
  onPresent,
  edition,
  footer,
  exports,
  onSave,
  notice,
  setNotice,
  onLoad,
  stages,
  children,
}: WorkbenchBindings & {
  mode: Mode | null;
  modes?: readonly (readonly [Mode, string])[];
  onMode?: (mode: Mode) => void;
  onNavigate?: () => void;
  onPresent?: () => void;
  edition: string;
  footer: string;
  exports: ExportAction[];
  onSave?: () => void;
  children: ReactNode;
}) {
  const shellRef = useRef<HTMLDivElement>(null);
  const stageTabsRef = useRef<HTMLDivElement>(null);
  const modeNavRef = useRef<HTMLElement>(null);
  const noticeRef = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const exportMenu = useRef<HTMLDetailsElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const readRequest = useRef(0);

  useEffect(() => {
    const outside = (event: PointerEvent) => {
      const details = exportMenu.current;
      if (details?.open && event.target instanceof Node && !details.contains(event.target)) {
        details.open = false;
      }
    };
    document.addEventListener("pointerdown", outside);
    return () => {
      document.removeEventListener("pointerdown", outside);
      readRequest.current++;
    };
  }, []);

  // Animate the active marker across primary stages.
  useGSAP(
    () => {
      const state = pendingStageFlipState;
      pendingStageFlipState = null;
      if (!state || prefersReducedMotion()) return;
      const pill = stageTabsRef.current?.querySelector<HTMLElement>(".stage-active-pill");
      if (!pill) return;
      Flip.from(state, {
        targets: pill,
        duration: DURATION_MED,
        ease: EASE_EXPO,
        simple: true,
        prune: true,
      });
    },
    { scope: shellRef, dependencies: [stages.active, flow.chapter] },
  );

  // GSAP Flip sliding indicator for inline sub-mode pills (排鞋底 / 看单元 / 做压缩 / 比方案)
  useGSAP(
    () => {
      const state = pendingModeFlipState;
      pendingModeFlipState = null;
      if (!state || prefersReducedMotion()) return;
      const pill = modeNavRef.current?.querySelector<HTMLElement>(".nav-active-pill");
      if (!pill) return;
      Flip.from(state, {
        targets: pill,
        duration: DURATION_FAST,
        ease: EASE_OUT,
        simple: true,
        prune: true,
      });
    },
    { scope: shellRef, dependencies: [mode] },
  );

  // Subtle toast entrance for status/error notices
  useGSAP(
    () => {
      const el = noticeRef.current;
      if (!notice || !el || prefersReducedMotion()) return;
      gsap.fromTo(
        el,
        { opacity: 0, y: 10 },
        { opacity: 1, y: 0, duration: DURATION_FAST, ease: EASE_OUT, clearProps: "transform,opacity" },
      );
    },
    { scope: shellRef, dependencies: [notice] },
  );

  function handleStageSelect(index: number) {
    if (!prefersReducedMotion()) {
      const activePill = stageTabsRef.current?.querySelector<HTMLElement>(".stage-active-pill");
      pendingStageFlipState = activePill ? Flip.getState(activePill) : null;
    } else {
      pendingStageFlipState = null;
    }
    onNavigate?.();
    flow.go(mainRoutes[index]);
    stageTabsRef.current
      ?.querySelectorAll("button")
      [index]?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  function handleModeSelect(nextMode: Mode) {
    if (nextMode === mode) return;
    if (!prefersReducedMotion()) {
      const activePill = modeNavRef.current?.querySelector<HTMLElement>(".nav-active-pill");
      pendingModeFlipState = activePill ? Flip.getState(activePill) : null;
    } else {
      pendingModeFlipState = null;
    }
    onMode?.(nextMode);
  }

  async function fileSelected(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    const request = ++readRequest.current;
    try {
      if (file.size > MAX_PROJECT_BYTES * 6) throw new Error("方案文件过大，请选择工作台存档 JSON。");
      const source = await file.text();
      if (request === readRequest.current)
        await onLoad(source, file.name, () => request === readRequest.current);
    } catch (error) {
      if (request === readRequest.current) {
        setNotice({ error: true, text: error instanceof Error ? error.message : "无法打开这个方案。" });
      }
    }
  }

  const canSync = stages.active === "crease" || stages.active === "solid";
  const syncTitle = "同步鞋底轮廓至" + (stages.active === "solid" ? "折纸草图" : "实体调校");

  const studio = mode === null && mainRoutes.includes(flow.chapter);
  if (flow.presenting && !studio) {
    return <main className="app-shell">{children}</main>;
  }

  return (
    <div ref={shellRef} className={studio ? "app-shell atelier" : "app-shell"} data-light={flow.lighting}>
      {studio ? (
        <header className="sa-head">
          <div className="sa-brand" aria-label="SUPER A" title={uiText(edition)}>
            SUPER
            <svg width="25" height="22" viewBox="0 0 27 23" fill="currentColor" aria-hidden>
              <path d="M0 22L14.8 .8H21L26.3 22H19.9L16.8 7.4L7 22Z" />
              <path d="M8.9 22L12.5 16.45H18.15L19.15 22Z" opacity=".6" />
            </svg>
          </div>
          <nav className="design-stage-tabs" ref={stageTabsRef} aria-label={uiText("设计阶段")}>
            {chapters.map((label, i) => (
              <button
                key={label}
                aria-pressed={flow.chapter === mainRoutes[i]}
                onClick={() => handleStageSelect(i)}
              >
                {uiText(label)}
              </button>
            ))}
          </nav>
          <div className="sa-actions">
            <button className="sa-drawing" onClick={()=>flow.engineering()}
              aria-label={getLanguage()==="zh"?"工程评审":"Engineering review"}
              title={getLanguage()==="zh"?"工程评审":"Engineering review"}>
              <DraftingCompass size={17}/><span>{getLanguage()==="zh"?"工程评审":"Drawings"}</span>
            </button>
            <button
              onClick={() => {
                onNavigate?.();
                onPresent?.();
                flow.present();
              }}
              aria-label={uiText("演示模式")}
            >
              <Play size={16} />
              <span>{uiText("演示")}</span>
            </button>
            <LanguageButton />
            <ThemeButton flow={flow} />
            <input
              hidden
              ref={fileInput}
              type="file"
              accept=".json,application/json"
              aria-label={uiText("选择方案 JSON")}
              onChange={fileSelected}
            />
            <Menu title={uiText("项目与工程工具")} align="edge" label={<AlignJustify size={22} />}>
              <button onClick={() => fileInput.current?.click()}>
                <FolderOpen size={16} />
                {uiText("打开方案")}
              </button>
              <button onClick={onSave}>
                <Save size={16} />
                {uiText("保存方案")}
              </button>
              {exports.map(({ format, label, run, disabled }) => (
                <button key={format} disabled={disabled} onClick={run}>
                  <Download size={16} />
                  {uiText(label)}
                </button>
              ))}
              <hr />
              <label className="eng-picker" data-active={!mainRoutes.includes(flow.chapter)} title={uiText("工程工具")}>
                <Wrench size={14} aria-hidden="true" />
                <span>{uiText("工程工具")}</span>
                <ChevronDown size={13} className="eng-chevron" aria-hidden="true" />
                <select
                  aria-label={uiText("工程工具")}
                  value=""
                  onChange={(e) => {
                    const v = e.target.value;
                    if (v === "force") {
                      flow.toggleForce();
                      flow.go(4);
                    } else if (v === "crease" || v === "solid") stages.select(v);
                    else if (v) flow.go(Number(v));
                  }}
                >
                  <option disabled value="">
                    {uiText("工程工具")}
                  </option>
                  <option value="1">{uiText("折痕与实体追踪")}</option>
                  <option value="2">{uiText("阵列与结构生成")}</option>
                  <option value="crease">{uiText("折纸参数编辑")}</option>
                  <option value="3">{uiText("结构验证资料")}</option>
                  <option value="solid">{uiText("实体与压缩实验")}</option>
                  <option value="force">{uiText(flow.forceFlow ? "关闭" : "打开")}{uiText("整鞋力流示意")}</option>
                  <option value="7">{uiText("六维评价与历史证据")}</option>
                </select>
              </label>

              <button onClick={() => dialog.current?.showModal()}>
                <BookOpen size={16} />
                {uiText("研究资料")}
              </button>
            </Menu>
          </div>
        </header>
      ) : (
        <header className={"app-header mission-header" + (mode === null ? " cmf-header" : "")}>
          <div className="header-left">
            <div className="brand" title={uiText(edition)}>
              <FoldMark />
              <h1>SUPER A</h1>
            </div>

            <span className="header-divider" aria-hidden="true" />

            <div ref={stageTabsRef} className="design-stage-tabs" role="group" aria-label={uiText("设计阶段")}>
              {chapters.map((label, index) => (
                <button
                  key={label}
                  type="button"
                  aria-pressed={flow.chapter === mainRoutes[index]}
                  onClick={() => handleStageSelect(index)}
                >
                  {flow.chapter === mainRoutes[index] && (
                    <span className="stage-active-pill" data-flip-id="workbench-stage-pill" />
                  )}
                  <span className="stage-tab-content">
                    <span className="stage-tab-index">0{index + 1}</span>
                    {uiText(label)}
                  </span>
                </button>
              ))}
            </div>
          </div>
          <div className="display-actions">
            <label className="eng-picker" data-active={!mainRoutes.includes(flow.chapter)} title={uiText("工程工具")}>
              <Wrench size={14} aria-hidden="true" />
              <span>{uiText("工程工具")}</span>
              <ChevronDown size={13} className="eng-chevron" aria-hidden="true" />
              <select
                aria-label={uiText("工程工具")}
                value=""
                onChange={(e) => {
                  const v = e.target.value;
                  if (v === "force") {
                    flow.toggleForce();
                    flow.go(4);
                  } else if (v === "crease" || v === "solid") stages.select(v);
                  else if (v) flow.go(Number(v));
                }}
              >
                <option disabled value="">
                  {uiText("工程工具")}
                </option>
                <option value="1">{uiText("折痕与实体追踪")}</option>
                <option value="2">{uiText("阵列与结构生成")}</option>
                <option value="crease">{uiText("折纸参数编辑")}</option>
                <option value="3">{uiText("结构验证资料")}</option>
                <option value="solid">{uiText("实体与压缩实验")}</option>
                <option value="force">{uiText(flow.forceFlow ? "关闭" : "打开")}{uiText("整鞋力流示意")}</option>
                <option value="7">{uiText("六维评价与历史证据")}</option>
              </select>
            </label>
            <MagneticButton
              variant="primary"
              className="present-button"
              aria-label={uiText("演示模式")}
              title={uiText("按提案顺序演示")}
              onClick={() => {
                onNavigate?.();
                onPresent?.();
                flow.present();
              }}
            >
              <Presentation size={15} aria-hidden="true" />
              <span>{uiText("演示")}</span>
            </MagneticButton>
            <LanguageButton />
            <ThemeButton flow={flow} />
          </div>
          <div className="header-right">
            {mode !== null && (
              <>
                <nav ref={modeNavRef} className="navigation" aria-label={uiText("工作台模式")}>
                  {modes.map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={mode === key}
                      onClick={() => handleModeSelect(key)}
                    >
                      {mode === key && (
                        <span
                          className="nav-active-pill"
                          data-flip-id="workbench-mode-pill"
                          aria-hidden="true"
                        />
                      )}
                      <span className="nav-tab-label">{uiText(label)}</span>
                    </button>
                  ))}
                </nav>
              </>
            )}

            <div className="file-actions">
              <input
                ref={fileInput}
                className="visually-hidden"
                type="file"
                accept=".json,application/json"
                aria-label={uiText("选择方案 JSON")}
                tabIndex={-1}
                onChange={fileSelected}
              />
              {canSync && (
                <button
                  type="button"
                  className="button file-button stage-sync"
                  title={uiText(syncTitle)}
                  aria-label={uiText(syncTitle)}
                  onClick={stages.sync}
                >
                  <RefreshCw size={12} />
                  <span>{uiText("同步鞋底轮廓")}</span>
                </button>
              )}
              <button
                type="button"
                className="button file-button research-button"
                title={uiText("研究资料")}
                aria-label={uiText("研究资料")}
                onClick={() => dialog.current?.showModal()}
              >
                <BookOpen size={13} />
                <span>{uiText("资料")}</span>
              </button>
              <button
                type="button"
                className="button file-button"
                title={uiText("打开方案")}
                aria-label={uiText("打开方案")}
                onClick={() => fileInput.current?.click()}
              >
                <FolderOpen size={13} />
                <span>{uiText("打开")}</span>
              </button>
              <button
                type="button"
                className="button file-button"
                title={uiText("保存方案")}
                aria-label={uiText("保存方案")}
                onClick={canSync ? flow.save : onSave}
                disabled={!onSave}
              >
                <Save size={13} />
                <span>{uiText("保存")}</span>
              </button>
              {exports.length > 0 && (
                <details
                  className="export-menu"
                  ref={exportMenu}
                  onKeyDown={(event) => {
                    if (event.key === "Escape" && exportMenu.current) exportMenu.current.open = false;
                  }}
                >
                  <summary className="button primary" aria-label={uiText("导出")}>
                    <span>{uiText("导出")}</span>
                    <ArrowRight size={13} />
                  </summary>
                  <div className="export-items">
                    {exports.map(({ format, label, run, disabled }) => {
                      const Icon = EXPORT_ICON[format];
                      return (
                        <button
                          key={format}
                          type="button"
                          disabled={disabled}
                          onClick={() => {
                            if (exportMenu.current) exportMenu.current.open = false;
                            run();
                          }}
                        >
                          <Icon size={14} />
                          {uiText(label)}
                        </button>
                      );
                    })}
                  </div>
                </details>
              )}
            </div>
          </div>
        </header>
      )}

      <main className={"workspace workspace-staged" + (mode === null ? " cmf-workspace" : "")}>
        {children}
      </main>

      <footer className="app-footer">
        <span className="footer-telemetry">
          <span className="footer-edition">{uiText(edition)}</span>
          <span className="footer-sep" aria-hidden="true">
            /
          </span>
          <span>{uiText(footer)}</span>
        </span>
        <span className="footer-axes">{uiText(mode === null ? "鞋头 +X · 外侧 +Z" : "MM / DEG")}</span>
      </footer>

      <dialog
        ref={dialog}
        className="research-dialog"
        aria-labelledby="research-title"
        onClick={(event) => {
          if (event.target === event.currentTarget) dialog.current?.close();
        }}
      >
        <div className="research-frame">
          <header>
            <h2 id="research-title">{uiText("研究资料")}</h2>
            <button
              type="button"
              className="button icon-button"
              aria-label={uiText("关闭研究资料")}
              onClick={() => dialog.current?.close()}
            >
              <X size={16} />
            </button>
          </header>
          <article className="research-content">
            <ReactMarkdown
              components={{
                a: ({ node: _node, ...props }) => <a {...props} target="_blank" rel="noreferrer" />,
              }}
            >
              {getLanguage() === "en" ? researchEn : research}
            </ReactMarkdown>
          </article>
        </div>
      </dialog>

      {notice && (
        <div
          ref={noticeRef}
          className={"notice" + (notice.error ? " notice-error" : "")}
          role={notice.error ? "alert" : "status"}
        >
          {notice.error ? (
            <FileUp size={15} />
          ) : notice.text.includes("导出") ? (
            <Download size={15} />
          ) : (
            <FileJson size={15} />
          )}
          <span>{uiText(notice.text)}</span>
          <button
            type="button"
            aria-label={uiText("关闭提示")}
            className="button icon-button"
            onClick={() => setNotice(null)}
          >
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  );
}

import { useEffect, useRef, type ChangeEvent, type ReactNode } from "react";
import {
  ArrowRight,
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
export type { Mode } from "./project.ts";

export type WorkbenchStage = DesignStage | "journey" | "cmf";
export interface Notice { text: string; error?: boolean }

export interface WorkbenchBindings {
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

const EXPORT_ICON = { svg: ScanLine, fold: FileJson, obj: FileBox, stl: FileBox, png: FileImage, csv: FileSpreadsheet };

interface StageTabDef {
  id: WorkbenchStage;
  num: string;
  label: string;
  fullTitle: string;
}

const STAGES: readonly StageTabDef[] = [
  { id: "journey", num: "01", label: "演进", fullTitle: "01 设计演进（草图 → 实体 → CMF）" },
  { id: "crease", num: "02", label: "草图", fullTitle: "02 折纸草图" },
  { id: "solid", num: "03", label: "实体", fullTitle: "03 实体调校" },
  { id: "cmf", num: "04", label: "CMF", fullTitle: "04 CMF 评审" },
] as const;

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

export function WorkbenchShell({
  mode,
  modes = WORKBENCH_MODES,
  onMode,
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

  // GSAP Flip sliding active indicator across the 01 -> 02 -> 03 -> 04 mission stage nav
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
    { scope: shellRef, dependencies: [stages.active] },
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

  function handleStageSelect(nextStage: WorkbenchStage) {
    if (nextStage === stages.active) return;
    if (!prefersReducedMotion()) {
      const activePill = stageTabsRef.current?.querySelector<HTMLElement>(".stage-active-pill");
      pendingStageFlipState = activePill ? Flip.getState(activePill) : null;
    } else {
      pendingStageFlipState = null;
    }
    stages.select(nextStage);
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
      if (file.size > MAX_PROJECT_BYTES) throw new Error("方案文件过大，请选择工作台存档 JSON。");
      const source = await file.text();
      if (request === readRequest.current) await onLoad(source, file.name, () => request === readRequest.current);
    } catch (error) {
      if (request === readRequest.current) {
        setNotice({ error: true, text: error instanceof Error ? error.message : "无法打开这个方案。" });
      }
    }
  }

  const canSync = stages.active === "crease" || stages.active === "solid";
  const syncTitle = "同步鞋形至" + (stages.active === "solid" ? "折纸草图" : "实体调校");

  return (
    <div ref={shellRef} className="app-shell">
      <header className={"app-header mission-header" + (mode === null ? " cmf-header" : "")}>
        <div className="header-left">
          <div className="brand" title={edition}>
            <FoldMark />
            <h1>SUPER A</h1>
          </div>

          <span className="header-divider" aria-hidden="true" />

          <div ref={stageTabsRef} className="design-stage-tabs" role="group" aria-label="设计阶段">
            {STAGES.map((stage, index) => {
              const active = stages.active === stage.id;
              return (
                <span key={stage.id} className="stage-step-item">
                  {index > 0 && (
                    <span className="stage-connector" aria-hidden="true">
                      ·
                    </span>
                  )}
                  <button
                    type="button"
                    aria-pressed={active}
                    title={stage.fullTitle}
                    aria-label={stage.fullTitle}
                    onClick={() => handleStageSelect(stage.id)}
                  >
                    {active && (
                      <span
                        className="stage-active-pill"
                        data-flip-id="workbench-stage-pill"
                        aria-hidden="true"
                      />
                    )}
                    <span className="stage-tab-content">
                      <span className="stage-tab-index">{stage.num}</span>
                      <span>{stage.label}</span>
                    </span>
                  </button>
                </span>
              );
            })}
          </div>
        </div>

        <div className="header-right">
          {mode !== null && (
            <>
              <nav ref={modeNavRef} className="navigation" aria-label="工作台模式">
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
                    <span className="nav-tab-label">{label}</span>
                  </button>
                ))}
              </nav>
              <span className="header-divider" aria-hidden="true" />
            </>
          )}

          <div className="file-actions">
            <input
              ref={fileInput}
              className="visually-hidden"
              type="file"
              accept=".json,application/json"
              aria-label="选择方案 JSON"
              tabIndex={-1}
              onChange={fileSelected}
            />
            {canSync && (
              <button
                type="button"
                className="button file-button stage-sync"
                title={syncTitle}
                aria-label={syncTitle}
                onClick={stages.sync}
              >
                <RefreshCw size={12} />
                <span>同步</span>
              </button>
            )}
            <button
              type="button"
              className="button file-button research-button"
              title="研究资料"
              aria-label="研究资料"
              onClick={() => dialog.current?.showModal()}
            >
              <BookOpen size={13} />
              <span>资料</span>
            </button>
            <button
              type="button"
              className="button file-button"
              title="打开方案"
              aria-label="打开方案"
              onClick={() => fileInput.current?.click()}
            >
              <FolderOpen size={13} />
              <span>打开</span>
            </button>
            <button
              type="button"
              className="button file-button"
              title="保存方案"
              aria-label="保存方案"
              onClick={onSave}
              disabled={!onSave}
            >
              <Save size={13} />
              <span>保存</span>
            </button>
            {exports.length > 0 && (
              <details
                className="export-menu"
                ref={exportMenu}
                onKeyDown={event => {
                  if (event.key === "Escape" && exportMenu.current) exportMenu.current.open = false;
                }}
              >
                <summary className="button primary" aria-label="导出">
                  <span>导出</span>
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
                        {label}
                      </button>
                    );
                  })}
                </div>
              </details>
            )}
          </div>
        </div>
      </header>

      <main className={"workspace workspace-staged" + (mode === null ? " cmf-workspace" : "")}>
        {children}
      </main>

      <footer className="app-footer">
        <span className="footer-telemetry">
          <span className="footer-edition">{edition}</span>
          <span className="footer-sep" aria-hidden="true">/</span>
          <span>{footer}</span>
        </span>
        <span className="footer-axes">{mode === null ? "鞋头 +X · 外侧 +Z" : "MM / DEG"}</span>
      </footer>

      <dialog
        ref={dialog}
        className="research-dialog"
        aria-labelledby="research-title"
        onClick={event => {
          if (event.target === event.currentTarget) dialog.current?.close();
        }}
      >
        <div className="research-frame">
          <header>
            <h2 id="research-title">研究资料</h2>
            <button
              type="button"
              className="button icon-button"
              aria-label="关闭研究资料"
              onClick={() => dialog.current?.close()}
            >
              <X size={16} />
            </button>
          </header>
          <article className="research-content">
            <ReactMarkdown
              components={{ a: ({ node: _node, ...props }) => <a {...props} target="_blank" rel="noreferrer" /> }}
            >
              {research}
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
          <span>{notice.text}</span>
          <button
            type="button"
            aria-label="关闭提示"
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

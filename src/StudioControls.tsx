import { uiText } from "./i18n.ts";
import { useEffect, useRef, type ReactNode } from "react";
import { Box, ChevronDown, Sun, X } from "lucide-react";
import { CMF_VIEWS, type CmfView } from "./cmf/cmfProject.ts";
import type { Flow } from "./WorkbenchShell.tsx";

export function Menu({
  label,
  children,
  align = "",
  title,
}: {
  label: ReactNode;
  children: ReactNode;
  align?: string;
  title: string;
}) {
  const box = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const outside = (e: Event) => {
      const el = box.current;
      if (el?.open && !el.contains(e.target as Node)) el.open = false;
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, []);
  return (
    <details
      className={"sa-menu " + align}
      ref={box}
      onKeyDown={(e) => {
        if (e.key === "Escape" && box.current?.open) {
          e.stopPropagation();
          box.current.open = false;
          box.current.querySelector("summary")?.focus();
        }
      }}
    >
      <summary aria-label={uiText(title)} title={uiText(title)}>
        {uiText(label)}
      </summary>
      <div
        className="sa-popup"
        onClick={(e) => {
          if ((e.target as Element).closest("button") && box.current) box.current.open = false;
        }}
      >
        {children}
      </div>
    </details>
  );
}
export function Drawer({
  title,
  children,
  close,
  side = "",
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  side?: string;
}) {
  const panel = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = panel.current!;
    const target = document.activeElement;
    d.showModal();
    return () => {
      d.close();
      if (target instanceof HTMLElement && target.isConnected) target.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog
      ref={panel}
      aria-label={uiText(title)}
      className={"sa-drawer " + side}
      onCancel={close}
      onClick={(e) => {
        if (e.target === panel.current) close();
      }}
    >
      <div className="sa-drawer-body">
        <div className="sa-drawer-title">
          <strong>{uiText(title)}</strong>
          <button aria-label={uiText("关闭" + title)} onClick={close}>
            <X size={19} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
export function Lens({
  flow,
  view,
  change,
  sync = false,
  focused = false,
  whole = true,
}: {
  flow: Flow;
  view: CmfView;
  change: (v: CmfView) => void;
  sync?: boolean;
  focused?: boolean;
  whole?: boolean;
}) {
  const lights = { office: "白棚", daylight: "日光", "dark-rim": "轮廓光", raking: "掠射光" };
  return (
    <div className="sa-lens">
      <Menu
        title={uiText("切换视角")}
        align="above"
        label={
          <>
            <Box size={18} />
            {uiText(focused
              ? "局部观察"
              : sync
                ? "同步视角"
                : view === "oblique"
                  ? "斜侧视角"
                  : CMF_VIEWS.find((x) => x.id === view)?.label)}
            <ChevronDown size={14} />
          </>
        }
      >
        {CMF_VIEWS.filter((v) => whole || v.id !== "upperDetail").map((v) => (
          <button key={v.id} aria-pressed={!focused && view === v.id} onClick={() => change(v.id)}>
            {uiText(v.label)}
          </button>
        ))}
      </Menu>
      <Menu
        title={uiText("影棚灯光")}
        align="above"
        label={
          <>
            <Sun size={19} />
            {uiText(lights[flow.lighting])}
            <ChevronDown size={14} />
          </>
        }
      >
        {Object.entries(lights).map(([k, l]) => (
          <button
            key={k}
            aria-pressed={flow.lighting === k}
            onClick={() => flow.setLighting(k as Flow["lighting"])}
          >
            {uiText(l)}
          </button>
        ))}
      </Menu>
    </div>
  );
}
export function QuickViews({ view, change }: { view: CmfView; change: (v: CmfView) => void }) {
  return (
    <div className="sa-views">
      {(["oblique", "detail", "midfoot", "fore"] as const).map((v, i) => (
        <button key={v} aria-pressed={view === v} onClick={() => change(v)}>
          {uiText(["整鞋", "后跟", "中足", "前掌"][i])}
        </button>
      ))}
    </div>
  );
}
export function FoldIcon({ index }: { index: number }) {
  const paths = [
    "M1 20 11 4 22 20 33 4 43 20Z M1 20 22 11 43 20 M11 4 22 11 33 4 M22 11V20",
    "M1 20 11 4 20 9 29 4 42 9 32 24 20 19 10 24Z M20 9 10 24 M29 4 20 19",
    "M1 12 11 2 21 12 31 2 41 12 31 22 21 12 11 22Z M1 12H41 M11 2V22 M31 2V22",
  ];
  return (
    <svg
      width="34"
      height="22"
      viewBox="0 0 44 26"
      stroke="currentColor"
      fill="none"
      strokeLinejoin="round"
      strokeWidth="1.7"
      aria-hidden
    >
      <path d={paths[index]} />
    </svg>
  );
}

// The four visible steps keep their historical route IDs in v2 archives.
// IDs 1, 2, 3 and 7 are available from the engineering menu only.
export const mainRoutes = [0, 4, 5, 6];
const chapterTools = [
  { chapter: 2, id: "crease", label: "编辑折纸参数", hint: "调整水雷折共边芯层的节距、折角与分区" },
  { chapter: 3, id: "solid", label: "进入仿真实验", hint: "对独立实验中底施加位移，查看接触与代理估算" },
  { chapter: 4, id: "cmf", label: "编辑 CMF", hint: "对比 A/B 配方，编辑分区材质和工艺" },
] as const;

type ChapterTool = (typeof chapterTools)[number];
export type Workspace = ChapterTool["id"] | "journey";

export function chapterTool(chapter: number) {
  return chapterTools.find((item) => item.chapter === chapter);
}

// Keep persisted chapter numbers stable. CMF now opens the editor directly.
// Older archives used lab for both appearance and navigation. Only recover the latter.
export function restoredWorkspace(chapter: number, editing: boolean): Workspace {
  if (chapter === 4) return "cmf";
  return (editing && chapterTool(chapter)?.id) || "journey";
}

export function chapterFor(tool: ChapterTool["id"]): number {
  return chapterTools.find((item) => item.id === tool)!.chapter;
}

export type Theme = "light" | "dark";
// 6.1 auto-saved light on mount, even when no preference was selected.
const themeKey = "super-a.appearance";
export function readTheme(): Theme {
  try {
    return localStorage.getItem(themeKey) === "light" ? "light" : "dark";
  } catch {
    return "dark";
  }
}

export function saveTheme(theme: Theme) {
  try {
    localStorage.setItem(themeKey, theme);
  } catch {
    // Some offline / private browser sessions do not provide localStorage.
  }
}

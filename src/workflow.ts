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

// Stage tabs always open the design narrative. Only explicit actions open an editor.
// Older archives used lab for both appearance and navigation. Only recover the latter.
export function restoredWorkspace(chapter: number, editing: boolean): Workspace {
  return (editing && chapterTool(chapter)?.id) || "journey";
}

export function chapterFor(tool: ChapterTool["id"]): number {
  return chapterTools.find((item) => item.id === tool)!.chapter;
}

export type Theme = "light" | "dark";
const themeKey = "super-a.theme";
export function readTheme(): Theme {
  try {
    return localStorage.getItem(themeKey) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

export function saveTheme(theme: Theme) {
  try {
    localStorage.setItem(themeKey, theme);
  } catch {
    // Some offline / private browser sessions do not provide localStorage.
  }
}

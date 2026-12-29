import { english } from "./locale.en.ts";

export type Language = "en" | "zh";
const pref = "super-a.language";
export function readLanguage(): Language {
  try {
    return localStorage.getItem(pref) === "zh" ? "zh" : "en";
  } catch {
    return "en";
  }
}
let current: Language = "en";
const listeners = new Set<() => void>();
export const getLanguage = () => current;
export function subscribeLanguage(handler: () => void) {
  listeners.add(handler);
  return () => {
    listeners.delete(handler);
  };
}
function applyLanguage(next: Language) {
  current = next;
  if (typeof document !== "undefined") {
    document.documentElement.lang = next === "en" ? "en" : "zh-CN";
    document.title = document.title.replace(/ · .* · v/, " · " + uiText("折纸鞋履 CMF 设计工作台") + " · v");
  }
  for (const handler of listeners) handler();
}
export function initLanguage() {
  const initial = typeof document !== "undefined" && document.documentElement.dataset.engineering==="zh" ? "zh" : readLanguage();
  applyLanguage(initial);
}
export function setLanguage(next: Language) {
  try {
    localStorage.setItem(pref, next);
  } catch {
    /* File URLs may disable storage. */
  }
  applyLanguage(next);
}

const han = /[\u3400-\u9fff]/;
const units = /[\u3400-\u9fff]+/g;
const lookup = (key: string) => (Object.hasOwn(english, key) ? english[key] : undefined);
const foldNames = /水雷折|吉村折|三浦折/;

// Only translate complete built-in labels. Unknown/user-authored text passes through unchanged.
export function displayLabel(source: string, language: Language = current): string {
  if (language === "zh" || (!han.test(source) && source !== "。")) return source;
  const key = source.trim().replace(/\s+/g, " ");
  const translated = lookup(key);
  if (translated != null) return source.replace(source.trim(), () => translated);
  const applied = key.match(/^方案 (A|B) 已套用「(.+)」\((.+)\)。$/);
  if (applied)
    return (
      "Applied " +
      displayLabel(applied[2], language) +
      " to " +
      applied[1] +
      " (" +
      displayLabel(applied[3], language) +
      ")."
    );
  const comparison = key.match(/^SUPER A (水雷折|三浦折|吉村折)整鞋对比$/);
  if (comparison) return "SUPER A " + lookup(comparison[1]) + " shoe comparison";
  const net = key.match(/^同一测点，基准净高 (.+) 毫米，放宽净高 (.+) 毫米$/);
  if (net) return "Same probe · original " + net[1] + " mm, wider " + net[2] + " mm";
  const zone = key.match(/^鞋底三区，当前为(.+)$/);
  if (zone) return "Active sole zone · " + displayLabel(zone[1], language);
  const detail = key.match(/^(.+?): (.+)$/);
  if (detail && lookup(detail[1])) return lookup(detail[1]) + " · " + displayLabel(detail[2], language);
  const version = key.match(/^(.+?)(\s*·\s*v\d+)$/);
  if (version && lookup(version[1])) return lookup(version[1]) + version[2];
  const choice = key.match(/^选择(水雷折|吉村折|三浦折)并查看设计特征$/);
  if (choice) return "Explore " + lookup(choice[1]) + " details";
  const page = key.match(/^第 (\d+) 页 (.*)$/);
  if (page) return "Page " + page[1] + " · " + (lookup(page[2]) ?? page[2]);
  for (const prefix of ["关闭", "已打开", "已恢复", "观察", "选择", "编辑", "选取", "应用", "导出"]) {
    if (key.startsWith(prefix) && key.length > prefix.length) {
      const rest = key.slice(prefix.length).trim();
      return (
        lookup(prefix)!.trim() +
        " " +
        (prefix === "已打开" || prefix === "已恢复" ? rest : displayLabel(rest, language))
      );
    }
  }
  if (key.startsWith("已套用「"))
    return "Applied “" + displayLabel(key.slice(4).replace(/」.*$/, ""), language) + "”";
  if (key.startsWith("同步鞋底轮廓至")) return "Sync sole outline to " + displayLabel(key.slice(7), language);
  if (key.includes("、"))
    return key
      .split("、")
      .map((v) => displayLabel(v, language))
      .join(", ");
  const spec = key.match(/^(.+?) — (.+)$/);
  if (spec) return displayLabel(spec[1], language) + " — " + displayLabel(spec[2], language);
  const segments = key.split(/(\s*[·/｜|→]\s*)/);
  if (segments.length > 1) {
    return segments.map((part, i) => (i % 2 ? part : displayLabel(part, language))).join("");
  }
  const label = key.match(/^(.+?)(权重|评分|依据|滑块)$/);
  if (label && lookup(label[1])) return lookup(label[1]) + " · " + lookup(label[2]);
  const title = key.match(/^(.+)\s+v(\d+)$/);
  if (title) return (lookup(title[1]) ?? title[1]) + " v" + title[2];
  if (foldNames.test(key) && key.endsWith("形态样板"))
    return "SUPER A " + lookup(key.match(foldNames)![0]) + " reference";
  return source.replace(units, (term, pos: number) => {
    const out = lookup(term);
    if (!out) return term;
    return (
      (pos && /[a-z0-9]/i.test(source[pos - 1]) ? " " : "") +
      out.trim() +
      (/[a-z0-9]/i.test(source[pos + term.length] ?? "") ? " " : "")
    );
  });
}

// JSX may pass numbers, empty children or components along with translated strings.
export function uiText<T>(value: T): T extends string ? string : T {
  return (typeof value === "string" ? displayLabel(value) : value) as T extends string ? string : T;
}
export function builtIn(value: string, defaults: readonly string[]) {
  return defaults.includes(value) ? uiText(value) : value;
}

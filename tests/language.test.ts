import { test } from "node:test";
import assert from "node:assert/strict";
import { readTheme, saveTheme } from "../src/workflow.ts";
import {
  builtIn,
  displayLabel,
  getLanguage,
  initLanguage,
  readLanguage,
  setLanguage,
  subscribeLanguage,
  uiText,
} from "../src/i18n.ts";
import { designName } from "../src/cmf/cmfProject.ts";

test("a fresh profile starts in English with a dark studio, including old auto-saved light profiles", (t) => {
  const profile = new Map([["super-a.theme", "light"]]);
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => profile.get(key) ?? null,
      setItem: (key: string, value: string) => profile.set(key, value),
    },
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else Reflect.deleteProperty(globalThis, "localStorage");
  });
  initLanguage();
  assert.equal(getLanguage(), "en");
  assert.equal(readTheme(), "dark");
  const seen: string[] = [];
  const off = subscribeLanguage(() => seen.push(getLanguage()));
  setLanguage("zh");
  assert.equal(readLanguage(), "zh");
  assert.equal(readTheme(), "dark");
  saveTheme("light");
  initLanguage();
  assert.equal(uiText("轮廓光"), "轮廓光");
  off();
  setLanguage("en");
  assert.equal(readTheme(), "light");
  assert.equal(profile.get("super-a.language"), "en");
  assert.deepEqual(seen, ["zh", "zh"]);
});
test("switching still works when file URLs cannot store settings", (t) => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    get: () => {
      throw Error("blocked");
    },
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else Reflect.deleteProperty(globalThis, "localStorage");
  });
  initLanguage();
  assert.equal(getLanguage(), "en");
  assert.equal(readTheme(), "dark");
  setLanguage("zh");
  assert.equal(uiText("水雷折"), "水雷折");
  setLanguage("en");
  assert.equal(uiText("水雷折"), "Waterbomb");
});
test("translate product labels without rewriting designer names and sample text", () => {
  assert.equal(displayLabel("石墨灰通勤", "en"), "Graphite Commute");
  assert.equal(displayLabel("轮廓光", "en"), "Rim light");
  assert.equal(displayLabel("水雷折", "zh"), "水雷折");
  assert.equal(displayLabel("选择水雷折并查看设计特征", "en"), "Explore Waterbomb details");
  const custom = "水雷折 · 客户样 09 / J-017";
  assert.equal(designName(custom, "en"), custom);
  assert.equal(builtIn(custom, ["石墨灰通勤"]), custom);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { mainRoutes, chapterTool, chapterFor, restoredWorkspace } from "../src/workflow.ts";

test("legacy editor identifiers still resolve to the same workspace", () => {
  const steps = [0, 1, 2, 3, 4, 5];
  const tools = steps.map(chapterTool);
  assert.deepEqual(
    tools.map((entry) => entry?.id),
    [undefined, undefined, "crease", "solid", "cmf", undefined],
  );
  for (const entry of tools) {
    if (entry) assert.equal(chapterFor(entry.id), entry.chapter);
  }
});

test("v1 archive editing flags can restore a local editor only in its own chapter", () => {
  const steps = [0, 1, 2, 3, 4, 5];
  assert.deepEqual(
    steps.map((step) => restoredWorkspace(step, true)),
    ["journey", "journey", "crease", "solid", "cmf", "journey"],
  );
  for (const step of steps) assert.equal(restoredWorkspace(step, false), step === 4 ? "cmf" : "journey");
});

test("four primary steps lead straight to CMF and leave engineering tools outside the proposal", () => {
  assert.deepEqual(mainRoutes, [0, 4, 5, 6]);
  assert.equal(restoredWorkspace(mainRoutes[1], false), "cmf");
  for (const engineering of [1, 2, 3, 7]) assert.ok(!mainRoutes.includes(engineering));
});

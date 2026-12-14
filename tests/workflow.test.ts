import { test } from "node:test";
import assert from "node:assert/strict";
import { chapterTool, chapterFor, restoredWorkspace } from "../src/workflow.ts";

test("only chapters 03 through 05 expose a dedicated editor and each returns to its own chapter", () => {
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
  for (const step of steps) assert.equal(restoredWorkspace(step, false), "journey");
});

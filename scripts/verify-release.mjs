import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { measure } from "./study/measure.mjs";
import { studyFor } from "../src/study/registry.ts";
import { join } from "node:path";

const { version } = JSON.parse(readFileSync("package.json", "utf8"));
import { studioEdition, foldZones } from "../src/cmf/foldColors.ts";
import { tailorUpper } from "../src/cmf/upperRevision.ts";
const offline = readFileSync("dist-offline/index.html", "utf8");
assert.deepEqual(readdirSync("dist-offline"), ["index.html"], "Offline output must be self-contained");
for (const html of [offline, readFileSync("dist/index.html", "utf8")]) {
  assert.ok(html.includes("v" + version + "</title>"), "Mismatched version in title");
}
assert.doesNotMatch(offline, /<script\b[^>]*\bsrc=|<link\b[^>]*rel="stylesheet"/i);
const online = readdirSync("dist/assets")
  .filter((x) => x.endsWith(".js"))
  .map((x) => readFileSync(join("dist/assets", x), "utf8"))
  .join("\n");
assert.equal(typeof tailorUpper, "function");
for (const code of [online, offline]) {
  for (const marker of [
    "super-a-engineering",
    "工程评审",
    "eg-paper",
    "PDFWorker",
    studioEdition,
    "super-a.language",
    "super-a.appearance",
    "Switch to Chinese",
    "vStudioFold",
    "cmf_upper_tongue_binding",
    "cmf_upper_laces",
    "折面着色范围",
  ]) {
    assert.ok(code.includes(marker), "Missing studio revision or coloring feature " + marker);
  }
}
const digest = (data) => createHash("sha256").update(data).digest("hex");
for (const key of ["waterbomb-02", "waterbomb-02-h112", "miura-01", "yoshimura-01"]) {
  const base = "super-a-" + key;
  const dir = "src/cmf/assets";
  const manifest = JSON.parse(readFileSync(join(dir, base + ".json"), "utf8"));
  const { file, sha256 } = manifest;
  const ranges = foldZones(manifest);
  assert.deepEqual(
    ranges.map((z) => z.count),
    key.startsWith("waterbomb") ? [256, 256, 120] : key === "miura-01" ? [1854, 1836, 1836] : [40, 40],
    "Unexpected fold layout " + base,
  );
  const source = readFileSync(join(dir, file));
  assert.equal(digest(source), sha256, "Source mismatch " + base);
  assert.ok(offline.includes(source.toString("base64")), "Missing inline GLB " + base);
  const built = readdirSync("dist/assets").filter(
    (name) => name.endsWith(".glb") && name.startsWith(base + "-"),
  );
  assert.ok(
    built.some((name) => digest(readFileSync(join("dist/assets", name))) === sha256),
    "Build mismatch " + base,
  );
  console.log(key, sha256);
}
const assets = "src/study/assets";
const source = JSON.parse(readFileSync(join(assets, "construction.json"), "utf8"));
assert.equal(source.records.length, 4);
for (const [path, expected] of Object.entries(source.sourceHashes)) {
  assert.equal(
    digest(readFileSync(path, "utf8").replaceAll("\r\n", "\n")),
    expected,
    "Rebuild required: " + path,
  );
}
assert.equal(digest(JSON.stringify(source.sourceHashes)), source.sourceHash);
for (const record of source.records) {
  const m = JSON.parse(readFileSync(join(assets, record.revision + ".json"), "utf8"));
  assert.equal(studyFor(m)?.sha256, record.sha256, "Unregistered geometry");
  assert.equal(record.sourceHash, source.sourceHash);
  const src = readFileSync(join(assets, m.file));
  assert.equal(digest(src), m.sha256);
  assert.ok(offline.includes(src.toString("base64")), "Offline missing " + m.file);
  assert.ok(
    readdirSync("dist/assets")
      .filter((n) => n.startsWith(record.revision + "-") && n.endsWith(".glb"))
      .some((n) => digest(readFileSync(join("dist/assets", n))) === record.sha256),
    "Web build missing " + m.file,
  );
  assert.deepEqual(measure(src, record.family), record.probes, "Apertures mismatch " + record.revision);
  assert.deepEqual(foldZones(m), record.zones);
  console.log(record.revision, record.sha256, record.probes.length + " probes");
}
for (const file of ["p24", "p25", "p26", "p28", "p29", "p30", "p47-w", "p47-y"]) {
  const bytes = readFileSync("src/study/reference/" + file + ".jpg");
  assert.ok(offline.includes(bytes.toString("base64")), "Offline reference " + file);
  assert.ok(
    readdirSync("dist/assets")
      .filter((n) => n.startsWith(file + "-") && n.endsWith(".jpg"))
      .some((n) => digest(readFileSync(join("dist/assets", n))) === digest(bytes)),
    "Web reference " + file,
  );
}
const reviewFont=readFileSync("src/engineering/fonts/ReviewSC.woff");
assert.ok(offline.includes(reviewFont.toString("base64")), "Missing offline engineering font");
assert.ok(readdirSync("dist/assets").some(name=>name.startsWith("ReviewSC-") &&
  digest(readFileSync(join("dist/assets",name)))===digest(reviewFont)), "Online PDF font mismatch");
assert.ok(offline.includes("SUPER A PDF"),"Missing local PDF renderer");
console.log("Verified online and single-file releases", version);

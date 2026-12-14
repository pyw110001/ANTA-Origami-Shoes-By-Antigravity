import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const { version } = JSON.parse(readFileSync("package.json", "utf8"));
const offline = readFileSync("dist-offline/index.html", "utf8");
assert.deepEqual(readdirSync("dist-offline"), ["index.html"], "Offline output must be self-contained");
for (const html of [offline, readFileSync("dist/index.html", "utf8")]) {
  assert.ok(html.includes("v" + version + "</title>"), "Mismatched version in title");
}
assert.doesNotMatch(offline, /<script\b[^>]*\bsrc=|<link\b[^>]*rel="stylesheet"/i);
const digest = (data) => createHash("sha256").update(data).digest("hex");
for (const key of ["waterbomb-02", "waterbomb-02-h112", "miura-01", "yoshimura-01"]) {
  const base = "super-a-" + key;
  const dir = "src/cmf/assets";
  const { file, sha256 } = JSON.parse(readFileSync(join(dir, base + ".json"), "utf8"));
  const source = readFileSync(join(dir, file));
  assert.equal(digest(source), sha256, "Source mismatch " + base);
  assert.ok(offline.includes(source.toString("base64")), "Missing inline GLB " + base);
  const built = readdirSync("dist/assets").filter((name) => name.endsWith(".glb") && name.startsWith(base + "-"));
  assert.ok(
    built.some((name) => digest(readFileSync(join("dist/assets", name))) === sha256),
    "Build mismatch " + base,
  );
  console.log(key, sha256);
}
console.log("Verified online and single-file releases", version);

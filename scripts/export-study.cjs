// Export the four Sea Mist assemblies through the same UI used by designers.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const path = require("node:path"),
  fs = require("node:fs"),
  { pathToFileURL } = require("node:url");
const assert = require("node:assert/strict");
const book = require("../src/study/assets/construction.json");
const destination = path.resolve("output/study/sea-mist");
const source = pathToFileURL(path.resolve(process.argv[2] || "dist-offline/index.html")).href;
fs.mkdirSync(destination, { recursive: true });
(async () => {
  const b = await chromium.launch({
    headless: true,
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: ["--enable-gpu", "--use-angle=d3d11"],
  });
  try {
    for (const r of book.records) {
      const p = await b.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
      const errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      p.on("console", (m) => {
        if (m.type() === "error") {
          errors.push(m.text());
          console.log(m.text().slice(-640));
        }
      });
      p.setDefaultTimeout(10000);
      await p.route(/^https?:/, (route) => route.abort());
      await p.addInitScript(() => localStorage.setItem("super-a.language", "zh"));
      await p.goto(source);
      const ready = () => p.locator('.studio-canvas[data-ready="true"] canvas').first().waitFor();
      const click = async (name) => p.getByRole("button", { name, exact: true }).first().click();
      const label = (name) => p.getByLabel(name, { exact: true }).first();
      await ready();
      if (r.wide) {
        await label("比较条件").click();
        await label("腰窗").selectOption("1");
        await p.keyboard.press("Escape");
        await ready();
      }
      const i = ["waterbomb", "miura", "yoshimura"].indexOf(r.family);
      if (i > 0) {
        await p.locator(".sa-names button").nth(i).click();
        await p.locator("dialog[open]").waitFor();
        await p.keyboard.press("Escape");
      }
      await p.locator(".sa-primary").first().click();
      await p.locator(".cmf-canvas canvas").waitFor();
      await p.waitForTimeout(820);
      await label("项目与工程工具").click();
      const [dl] = await Promise.all([
        p.waitForEvent("download", { timeout: 22000 }),
        click("导出烘焙 GLB (.glb)"),
      ]);
      const target = path.join(destination, r.revision + "-sea-mist.glb");
      await dl.saveAs(target);
      const bytes = fs.readFileSync(target);
      const doc = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString());
      const info = doc.nodes.find((n) => n.extras?.sourceSha)?.extras;
      assert.equal(info?.sourceSha, r.sha256);
      assert.equal(info?.soleSha256, r.soleSha256);
      assert.equal(info?.pattern?.pattern, "minimal-knit");
      assert.ok(doc.images.length >= 4);
      assert.ok(doc.nodes.some((n) => n.name === "cmf_upper_vamp" && n.extras?.cmfRegion === "upper.vamp"));
      assert.deepEqual(errors, []);
      console.log(
        r.revision,
        bytes.length,
        doc.meshes.length,
        "meshes",
        doc.images.length,
        "images",
        info.recipe,
      );
      await p.close();
    }
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});

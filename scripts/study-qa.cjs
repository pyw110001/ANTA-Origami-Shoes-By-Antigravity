const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const path = require("node:path"),
  fs = require("node:fs");
const { pathToFileURL } = require("node:url"),
  assert = require("node:assert/strict");
const file = path.resolve(process.argv[2] || "dist-offline/index.html");
const folder = path.resolve("output/playwright/study7");
const book = require("../src/study/assets/construction.json");
fs.mkdirSync(folder, { recursive: true });
(async () => {
  const b = await chromium.launch({
    headless: true,
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: ["--enable-gpu", "--use-angle=d3d11"],
  });
  try {
    const p = await b.newPage({ viewport: { width: 1280, height: 720 }, reducedMotion: "reduce" });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    p.setDefaultTimeout(7500);
    const dialog = p.locator(".sa-investigate"),
      q = (s) => dialog.locator(s).first();
    const delay = (ms = 420) => p.waitForTimeout(ms),
      save = async (name) => {
        await delay();
        await p.screenshot({ path: path.join(folder, name + ".jpg"), quality: 93 });
      };
    const go = async (i) => {
      await dialog.locator("nav button").nth(i).click();
      await delay(250);
    };
    const lang = () => p.locator(".language-switch").first().click();
    const open = async () => {
      await p.locator(".sa-origins:visible").first().click();
      await dialog.waitFor();
      await delay();
    };
    const move = async (s, v) =>
      q(s).evaluate((el, v) => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, String(v));
        el.dispatchEvent(new Event("input", { bubbles: true }));
      }, v);
    const rect = async (name) => {
      const bad = await dialog.evaluate((d) => {
        const limits = d.getBoundingClientRect(),
          out = [];
        for (const e of d.querySelectorAll(
          ".study-bar button,nav button,.study-actions button,.study-body,.study-options,.study-zones,.study-canvas,.study-paper, .study-body input",
        )) {
          const r = e.getBoundingClientRect();
          if (
            r.width > 0 &&
            (r.left < limits.left - 2 ||
              r.right > limits.right + 2 ||
              (e.closest(".study-actions,nav,.study-bar") && (r.bottom > innerHeight + 1 || r.top < -1)))
          )
            out.push([e.tagName, e.className, r.x, r.width, r.bottom]);
        }
        return out;
      });
      assert.deepEqual(bad, [], name + JSON.stringify(bad));
    };
    await p.route(/^https?:/, (route) => {
      errors.push(route.request().url());
      return route.abort();
    });
    await p.goto(pathToFileURL(file).href);
    await p.locator('.studio-canvas[data-ready="true"] canvas').first().waitFor();
    assert.equal(await p.locator("html").getAttribute("lang"), "en");
    await open();
    for (let i = 0; i < 4; i++) {
      if (i) await go(i);
      if (i === 2) await q(".study-position summary").click();
      await save("en-" + i);
      assert.doesNotMatch(await dialog.innerText(), /[\u3400-\u9fff]/);
      await rect("en-" + i);
    }
    await go(0);
    await dialog.getByText("Overlay P.25", { exact: true }).click();
    await q(".reg-shoe .studio-canvas[data-ready=true]").waitFor();
    assert.doesNotMatch(await dialog.innerText(), /[\u3400-\u9fff]/);
    await save("en-overlay");
    await p.keyboard.press("Escape");
    await lang();
    await open();
    for (const [i, rec] of book.records.filter((r) => !r.wide).entries()) {
      await go(0);
      await q(".study-family select").selectOption(rec.family);
      await q(".study-figure img").waitFor();
      await q(".study-figure").click();
      await q(".study-zoom img").waitFor();
      await q(".study-zoom button").click();
      if (!i) {
        await dialog.getByText("P.28", { exact: true }).first().click();
        await save("poster");
      }
      await dialog.getByText("侧图叠合", { exact: true }).click();
      await q(".reg-shoe .studio-canvas[data-ready=true]").waitFor();
      const reg = dialog.locator(".reg-notes tbody tr");
      assert.equal(await reg.count(), i === 0 ? 8 : 1);
      const ink = q(".reg-ink image");
      assert.equal(await ink.getAttribute("opacity"), "0.5");
      await move(".reg-mix input", 25);
      assert.equal(await ink.getAttribute("opacity"), "0.75");
      await dialog.getByRole("button", { name: "GLB 25%", exact: true }).click();
      assert.equal(await ink.getAttribute("opacity"), "0");
      await dialog.getByRole("button", { name: "各半", exact: true }).click();
      if (!i) {
        for (const [name, marker] of [
          ["前掌", "W03"],
          ["中足", "A"],
          ["后跟", "H1"],
        ]) {
          await dialog.getByRole("button", { name, exact: true }).first().click();
          await q(".reg-notes").getByRole("button", { name: marker, exact: true }).click();
          assert.ok((await q(".reg-notes small").innerText()).includes(marker));
          assert.equal(await dialog.locator(".reg-ink path").count(), 4);
          await save("overlay-" + marker);
        }
      }
      await rect("registered-" + i);
      await dialog.getByText("旧版 / 新版", { exact: true }).first().click();
      await move(".study-compare input", 32);
      await save(rec.family + "-compare");
      assert.equal(await q(".study-compare input").inputValue(), "32");
      await go(1);
      const before = await q(".study-metrics").innerText();
      await move(".study-scrub input", 9);
      await delay(200);
      assert.notEqual(await q(".study-metrics").innerText(), before);
      await q(".study-scrub button").click();
      await delay(300);
      await q(".study-scrub button").click();
      await save(rec.family + "-fold");
      await go(2);
      await dialog.getByText("单元对照", { exact: true }).first().click();
      const z = dialog.locator(".study-zones button");
      assert.equal(await z.count(), rec.zones.length);
      for (const zone of rec.zones) {
        await q(".study-zones").getByText(zone.id, { exact: true }).click();
        await delay(100);
        assert.ok((await q(".study-zone-readout").innerText()).includes(zone.id));
      }
      const zone = ["W03", "M04", "Y05"][i];
      await q(".study-zones").getByText(zone, { exact: true }).click();
      await save(rec.family + "-unit");
      await q(".study-position summary").click();
      assert.ok((await q(".study-position summary").innerText()).includes(zone));
      await rect("zone-" + zone);
      await save(rec.family + "-position");
      await q(".study-position button").click();
      await q(".study-data tr[data-active=true]").waitFor();
      assert.ok(
        (await q(".study-data tr[data-active=true]").innerText()).startsWith(["F1", "M04a", "Y05"][i]),
      );
      const rows = dialog.locator(".study-data tbody tr");
      assert.equal(await rows.count(), rec.probes.length);
      for (let j = 0; j < rec.probes.length; j++) {
        await rows.nth(j).click();
        await delay(70);
        assert.ok((await rows.nth(j).innerText()).includes(rec.probes[j].id));
        await q(".study-probe").waitFor();
      }
      if (!i) {
        await rows.first().click();
        await dialog.locator(".study-throat button").last().click();
        await delay();
        assert.ok((await rows.first().innerText()).includes("9.184"));
        await dialog.locator(".study-throat button").first().click();
        await delay();
        assert.match(await rows.first().innerText(), /8\.2/);
      }
      await save(rec.family + "-measures");
      console.log("verified", rec.family, rec.zones.length, rec.probes.length);
    }
    await q(".study-family select").selectOption("waterbomb");
    for (const [width, height] of [
      [1920, 1080],
      [1440, 900],
      [1280, 720],
      [900, 650],
      [390, 844],
    ]) {
      await p.setViewportSize({ width, height });
      for (let i = 0; i < 4; i++) {
        await go(i);
        await save(width + "-" + i);
        await rect(width + "-" + i);
        if (i === 0) {
          await dialog.getByText("侧图叠合", { exact: true }).click();
          await q(".reg-shoe .studio-canvas[data-ready=true]").waitFor();
          await save(width + "-overlay");
          await rect(width + "-registered");
          const [box, svg] = await Promise.all([
            q(".reg-shoe canvas").boundingBox(),
            q(".reg-ink").boundingBox(),
          ]);
          assert.ok(box && svg && box.height > 80 && Math.abs(box.width / box.height - 1278 / 632) < 0.02);
          for (const k of ["x", "y", "width", "height"])
            assert.ok(Math.abs(box[k] - svg[k]) < 1.5, "registration " + k);
          await dialog.getByText("原稿 + 重建", { exact: true }).click();
        }
      }
    }
    await p.setViewportSize({ width: 1440, height: 900 });
    await go(2);
    await q(".study-zones").getByText("W03", { exact: true }).click();
    await q(".study-actions .study-textlink").click();
    await dialog.waitFor({ state: "detached" });
    await p.locator(".cmf-canvas canvas").first().waitFor();
    await save("w03");
    console.log("Focus", (await p.locator("body").innerText()).slice(-340));
    await p.locator(".sa-scope").waitFor();
    assert.ok((await p.locator(".sa-scope").innerText()).includes("W03"));
    await p.getByRole("button", { name: "只改此处", exact: true }).click();
    const scope = p.getByLabel("折面着色范围", { exact: true }).first();
    assert.equal(await scope.inputValue(), "W03");
    await p.getByRole("button", { name: "应用 #c47b43", exact: true }).first().click();
    assert.equal(await p.getByLabel("局部颜色 HEX", { exact: true }).first().inputValue(), "#C47B43");
    await save("w03-local");
    assert.deepEqual(errors, []);
    console.log("All patterns, measurements and W03 pick passed", file);
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});

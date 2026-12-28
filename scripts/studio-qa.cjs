const fs = require("fs"),
  path = require("path"),
  { pathToFileURL } = require("url");
// Run from the project root. Playwright is an optional QA dependency.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const tag = process.argv[2] || "web";
if (!["web", "offline", "baseline", "performance", "fixed", "study-web", "study-offline"].includes(tag))
  throw new Error("Expected web, offline, study-web, study-offline, baseline, performance or fixed");
const rebuilt = tag.startsWith("study-");
fs.mkdirSync("output/playwright", { recursive: true });
const dir = process.cwd();
process.chdir("output/playwright");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    headless: true,
    args: [
      "--enable-gpu",
      "--use-angle=d3d11",
      "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding",
    ],
  });
  try {
    const dist = path.resolve(tag == "baseline" ? "baseline" : "../../dist");
    const benchMode = ["baseline", "performance", "fixed"].includes(tag);
    const page = await browser.newPage({
      viewport: benchMode ? { width: 1920, height: 1080 } : { width: 1280, height: 720 },
      deviceScaleFactor: 1,
      reducedMotion: "reduce",
    });
    page.on("pageerror", (e) => console.log("error", e.message.slice(0, 160)));
    page.setDefaultTimeout(20000);
    await page.route("**/*", async (route) => {
      const u = new URL(route.request().url());
      if (u.origin !== "http://127.0.0.1:48766") return route.abort();
      const file = path.resolve(
        dist,
        "." + (u.pathname === "/" ? "/index.html" : decodeURIComponent(u.pathname)),
      );
      if (!file.startsWith(dist + path.sep) || !fs.existsSync(file)) return route.abort();
      await route.fulfill({ path: file });
    });

    const assert = require("node:assert/strict");
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") {
        errors.push(m.text());
        console.log("ERR", m.text().slice(0, 250));
      }
    });
    const el = (s) => page.locator(s),
      btn = (t) => page.getByRole("button", { name: t, exact: true }),
      click = async (t) => btn(t).first().click(),
      wait = async (ms = 300) => page.waitForTimeout(ms),
      ss = async (n) => {
        await wait(270);
        await page.screenshot({ path: tag + "-" + n + ".jpg", quality: 93 });
      },
      a = (label) => page.getByLabel(label, { exact: true }).first(),
      nav = (i) => el(".design-stage-tabs button").nth(i).click();
    const open = async () => {
      if (tag.endsWith("offline")) {
        await page.unroute("**/*");
        await page.route(/^https?:/, (route) => route.abort());
        await page.goto(pathToFileURL(path.resolve("../../dist-offline/index.html")).href);
      } else await page.goto("http://127.0.0.1:48766/");
      await el(".studio-canvas canvas").first().waitFor();
      await wait(450);
    };
    const switchLanguage = async (lang, selector) => {
      const canvas = await el(selector).first().elementHandle();
      await el(".language-switch").first().click();
      assert.equal(await el("html").getAttribute("lang"), lang);
      assert.equal(await canvas.evaluate((node) => node.isConnected), true);
    };
    // The existing local-colour regression and benchmark use a Yoshimura in the white studio.
    const prepareYoshimura = async () => {
      const ready = '.studio-canvas[data-ready="true"] canvas';
      await el(ready).first().waitFor();
      assert.equal(await el("html").getAttribute("lang"), "en");
      assert.equal(await el(".stage-transition-host").first().getAttribute("data-theme"), "dark");
      assert.equal(await el(".atelier").getAttribute("data-light"), "dark-rim");
      assert.equal(await el(".sa-names button").first().getAttribute("aria-pressed"), "true");
      assert.equal((await el(".sa-primary").first().innerText()).trim(), "Choose Waterbomb");
      assert.ok((await el(".sa-top").innerText()).includes("Sea Mist"));
      if (!benchMode) await ss("english");
      await switchLanguage("zh-CN", ready);
      assert.equal(await el(".atelier").getAttribute("data-light"), "dark-rim");
      assert.equal((await el(".sa-primary").first().innerText()).trim(), "选定水雷折");
      if (!benchMode) await ss("chinese");
      await a("切换到浅色").click();
      if (!benchMode) {
        await page.reload();
        await el(ready).first().waitFor();
        assert.equal(await el("html").getAttribute("lang"), "zh-CN");
        assert.equal(await el(".stage-transition-host").first().getAttribute("data-theme"), "light");
        assert.equal(await el(".atelier").getAttribute("data-light"), "dark-rim");
      }
      await a("影棚灯光").click();
      await click("白棚");
      // Retain the full GH 6.1 regression against its original face/vertex counts.
      // study-web and study-offline exercise the new seven-series models.
      if (tag !== "performance" && !rebuilt) {
        await a("比较条件").click();
        await a("几何版本").selectOption("61");
        await page.keyboard.press("Escape");
        await el(ready).first().waitFor();
      }
      await el(".sa-names button").nth(2).click();
      await el("dialog[open]").waitFor();
      await page.keyboard.press("Escape");
      await el("dialog[open]").waitFor({ state: "detached" });
    };
    const dl = async (name, act) => {
      let [d] = await Promise.all([page.waitForEvent("download", { timeout: 18000 }), act()]);
      await d.saveAs(tag + "-" + name);
      return fs.readFileSync(tag + "-" + name);
    };
    if (benchMode && process.env.STUDIO_START_ONLY === "1") {
      // One navigation in one fresh browser profile. Exclude browser process startup.
      await page.addInitScript(() => {
        const ready = new MutationObserver(() => {
          if (!document.querySelector('.studio-canvas[data-ready="true"] canvas')) return;
          ready.disconnect();
          requestAnimationFrame(() => requestAnimationFrame(() => (window.studioReady = performance.now())));
        });
        ready.observe(document, {
          attributes: true,
          childList: true,
          subtree: true,
          attributeFilter: ["data-ready"],
        });
      });
      await open();
      await page.waitForFunction(() => window.studioReady > 0);
      assert.deepEqual(errors, []);
      const result = await page.evaluate(() => ({
        ms: Math.round(window.studioReady),
        browser: navigator.userAgent,
      }));
      fs.appendFileSync("start.jsonl", JSON.stringify({ tag, ...result }) + "\n");
      console.log(tag, result.ms);
      return;
    }
    if (benchMode) {
      await page.addInitScript(() => {
        const s = (window.stats = { draws: 0, tri: 0, contexts: 0, last: 0 });
        for (const fn of ["drawArrays", "drawElements"]) {
          const p = WebGL2RenderingContext.prototype,
            prev = p[fn];
          p[fn] = function (...args) {
            s.draws++;
            if (args[0] === 4) s.tri += args[fn === "drawArrays" ? 2 : 1] / 3;
            s.last = performance.now();
            return prev.apply(this, args);
          };
        }
        const get = HTMLCanvasElement.prototype.getContext,
          seen = new WeakSet();
        HTMLCanvasElement.prototype.getContext = function (...a) {
          const g = get.apply(this, a);
          if (a[0] === "webgl2" && g && !seen.has(g)) {
            s.contexts++;
            seen.add(g);
            let dbg = g.getExtension("WEBGL_debug_renderer_info");
            s.gpu = dbg && g.getParameter(dbg.UNMASKED_RENDERER_WEBGL);
          }
          return g;
        };
      });

      const results = {},
        rounds = Number(process.argv[3] || 5);
      const statsAt = async (c, name) => {
        const info = await c.evaluate((c) => ({
          size: [c.width, c.height],
          renderer: stats.gpu,
          version: navigator.userAgent,
          contexts: stats.contexts,
        }));
        if (!results[name]) await ss(name);
        const sample = await c.evaluate(
          async (c, { duration, rest }) => {
            const box = c.getBoundingClientRect(),
              p = (name, x, y) => {
                c.dispatchEvent(
                  new PointerEvent(name, {
                    clientX: x + box.x + box.width * 0.5,
                    clientY: y + box.y + box.height * 0.45,
                    buttons: name == "pointerup" ? 0 : 1,
                    button: name == "pointermove" ? -1 : 0,
                    bubbles: true,
                    isPrimary: true,
                    pointerType: "mouse",
                    pointerId: 1,
                  }),
                );
              };
            const raf = () => new Promise((a) => requestAnimationFrame(a));
            const gl = c.getContext("webgl2"),
              ext = gl.getExtension("EXT_disjoint_timer_query_webgl2");
            let timers = [],
              gpu = [];
            if (ext) gl.getParameter(ext.GPU_DISJOINT_EXT);
            let t0 = await raf(),
              prev = t0,
              t = t0;
            let dt = [],
              calls = [],
              cpu = [],
              tris = [];
            const old = c.setPointerCapture,
              rel = c.releasePointerCapture;
            c.setPointerCapture = () => {};
            c.releasePointerCapture = () => {};
            p("pointerdown", 0, 0);
            do {
              prev = t;
              t = await raf();
              dt.push(t - prev);
              stats.tri = stats.draws = 0;
              const query = ext && dt.length % 5 === 0 ? gl.createQuery() : null;
              if (query) gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
              let start = performance.now();
              p("pointermove", Math.sin((t - t0) / 625) * 150, Math.sin((t - t0) / 900) * 20);
              cpu.push(performance.now() - start);
              if (query) {
                gl.endQuery(ext.TIME_ELAPSED_EXT);
                timers.push(query);
              }
              calls.push(stats.draws);
              tris.push(Math.round(stats.tri));
            } while (t - t0 < duration);
            p("pointerup", 8, 0);
            c.setPointerCapture = old;
            c.releasePointerCapture = rel;
            const qt = (a, q = 0.5) =>
              Number(a.sort((a, b) => a - b)[Math.ceil(a.length * q) - 1].toFixed(2));
            const input =
              c.closest(".cmf-canvas") &&
              document.querySelector(".sa-palette input[type=color],.cmf-color input[type=color]");
            const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
            let color = [],
              paint = [],
              draws = [];
            await new Promise((r) => setTimeout(r, 300));
            if (ext) {
              if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) {
                for (const timer of timers)
                  if (gl.getQueryParameter(timer, gl.QUERY_RESULT_AVAILABLE)) {
                    const t = gl.getQueryParameter(timer, gl.QUERY_RESULT) / 1e6;
                    if (t > 0) gpu.push(t);
                  }
              }
              for (const timer of timers) gl.deleteQuery(timer);
            }
            const orig = input?.value;
            const contexts = stats.contexts;
            for (let i = 0; input && i < 20; i++) {
              await raf();
              const pre = performance.now();
              stats.draws = 0;
              set.call(input, i === 19 ? orig : i % 2 ? "#b37440" : "#536958");
              input.dispatchEvent(new Event("input", { bubbles: true }));
              for (let n = 0; n < 4 && stats.last < pre; n++) await raf();
              if (stats.last < pre) throw Error("Missing frame after input");
              color.push(stats.last - pre);
              draws.push(stats.draws);
              await raf();
              paint.push(performance.now() - pre);
            }
            let idle = stats.draws;
            await new Promise((r) => setTimeout(r, rest));
            idle = stats.draws - idle;
            return {
              frames: dt.length,
              p95: qt(dt, 0.95),
              cpu: qt(cpu, 0.95),
              draw: qt(calls),
              tris: qt(tris),
              gpuSamples: gpu.length,
              gpuP95: gpu.length ? qt(gpu, 0.95) : null,
              gpuMedian: gpu.length ? qt(gpu) : null,
              colorP95: input ? qt(color, 0.95) : null,
              nextRafP95: input ? qt(paint, 0.95) : null,
              drawColor: input ? qt(draws) : null,
              newContexts: stats.contexts - contexts,
              idle,
              heap: performance.memory?.usedJSHeapSize,
            };
          },
          { duration: Number(process.argv[4] || 15000), rest: Number(process.argv[5] || 10000) },
        );
        (results[name] ??= { info, rounds: [] }).rounds.push(sample);
        console.log(name, sample);
        fs.writeFileSync(tag + "-gpu.json", JSON.stringify(results, null, 2));
      };
      await open();
      if (tag !== "baseline") await prepareYoshimura();
      if (tag === "fixed") {
        await click("选定吉村折");
        const c = el(".cmf-canvas canvas");
        await c.waitFor();
        await wait(500);
        await a("选择部位").click();
        await click("桥脚过渡折面");
        for (let r = 0; r < rounds * 2; r++) {
          if (r) {
            await a("切换鞋型与显示方式").click();
            await el(".sa-title .sa-popup button").filter({ hasText: "鞋面 ·" }).click();
            await a("切换视角").click();
            await el(".sa-lens .sa-popup button").first().click();
          }
          await wait(700);
          await statsAt(c, r % 2 ? "original" : "refined");
        }
      } else {
        for (const [i, scene] of ["home", "design", "compare"].entries()) {
          if (i) await nav(i);
          const c = el(i === 1 ? ".cmf-canvas canvas" : ".studio-canvas canvas").first();
          await c.waitFor();
          await wait(850);
          if (i === 1 && tag !== "baseline") {
            await a("选择部位").click();
            await click("错排吉村菱面");
            await wait(3800);
          }
          if (i === 1 && tag === "baseline")
            await dl("legacy.json", () =>
              el('button[title="保存方案"],button[aria-label="保存方案"]').first().click(),
            );
          for (let r = 0; r < rounds; r++) await statsAt(c, scene);
        }
      }
    } else {
      await page.addInitScript(() => {
        window.print = () => {
          window.prints = (window.prints || 0) + 1;
        };
        const real = HTMLImageElement.prototype.decode;
        HTMLImageElement.prototype.decode = function () {
          if (window.simulate && this.closest(".print6")) {
            window.simulate = false;
            return Promise.reject(new Error("QA decode"));
          }
          return real.call(this);
        };
        const GL = WebGL2RenderingContext.prototype;
        for (const key of ["drawArrays", "drawElements"]) {
          const prev = GL[key];
          GL[key] = function (...args) {
            if (this.canvas?.closest?.("[inert]")) window.hiddenDraws = (window.hiddenDraws || 0) + 1;
            return prev.apply(this, args);
          };
        }
      });
      const menu = async () => a("项目与工程工具").click();
      const save = async () => {
        await menu();
        return JSON.parse(await dl("local.json", () => click("保存方案")));
      };
      const upload = async () => {
        await a("选择方案 JSON").setInputFiles(tag + "-local.json");
        await el(".sa-sheet canvas").waitFor();
        await wait(480);
      };
      const role = async (i, value) => el(".sa-role select").nth(i).selectOption(value);
      const clickPrint = async (label = "打印 / PDF") => {
        await click(label);
      };
      const printReady = async (n, label) => {
        await clickPrint(label);
        await page.waitForFunction((n) => window.prints === n, n, { timeout: 35000 });
        assert.equal(await el(".print6 .slide6").count(), 8);
        assert.ok(
          await el(".print6 img").evaluateAll(
            (imgs) => imgs.length >= 6 && imgs.every((i) => i.naturalWidth >= 1850 && i.naturalHeight >= 710),
          ),
        );
      };
      const cancel = async () => {
        await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
        await el(".print6").waitFor({ state: "detached" });
      };
      await page.addInitScript(() => {
        localStorage.setItem("super-a.theme", "light");
      });
      await open();
      await prepareYoshimura();
      await ss("select");
      await click("选定吉村折");
      await el(".cmf-canvas canvas").waitFor();
      await wait(420);
      await ss("whole");
      await nav(2);
      await el(".sa-comparison canvas").waitFor();
      await role(0, "primary");
      await role(1, "alternate");
      const v1 = await el(".sa-option>label select").first().inputValue();
      await nav(1);
      await el(".cmf-canvas canvas").waitFor();
      await wait(300);
      const origin = await el(".cmf-canvas canvas").boundingBox();
      if (rebuilt) await page.mouse.click(485, 463);
      else await page.mouse.click(487, 402);
      await wait(350);
      await el(".sa-scope").waitFor();
      console.log("direct pick ok");
      assert.deepEqual(await el(".cmf-canvas canvas").boundingBox(), origin);
      await a("折面着色范围").selectOption("Y01");
      await click("应用 #c47b43");
      assert.equal(await a("局部颜色 HEX").inputValue(), "#C47B43");
      await switchLanguage("en", ".cmf-canvas canvas");
      assert.equal(await a("Local color HEX").inputValue(), "#C47B43");
      await switchLanguage("zh-CN", ".cmf-canvas canvas");
      await click("撤销");
      assert.notEqual(await a("局部颜色 HEX").inputValue(), "#C47B43");
      await click("重做");
      assert.equal(await a("局部颜色 HEX").inputValue(), "#C47B43");
      await click("保存版本");
      await ss("local");
      await click("材质微距");
      await ss("micro");
      for (let r = 0; r < 3; r++) {
        await click("演示模式");
        await el(".show6-stage canvas").first().waitFor();
        for (const key of [2, 3, 4, 5]) {
          await a("提案页").selectOption({ index: key });
          await wait(130);
        }
        await el(".show6-stage canvas").first().waitFor();
        if (await a("演示方案").count()) await a("演示方案").selectOption({ index: 1 });
        await wait(400);
        if (!r) await ss("present");
        await page.keyboard.press("Escape");
        await el(".show6-stage").waitFor({ state: "detached" });
        assert.equal(await a("局部颜色 HEX").inputValue(), "#C47B43");
        assert.equal(await a("材质微距").getAttribute("aria-pressed"), "true");
      }
      assert.equal(await page.evaluate(() => window.hiddenDraws || 0), 0);
      await click("材质微距");
      await click("关闭编辑");
      await ss("colored");
      await menu();
      const file = await dl("colored.glb", () => click("导出烘焙 GLB (.glb)"));
      const data = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString());
      const geom = data.meshes[data.nodes.find((n) => n.name === "cmf_midsole_folds").mesh].primitives[0];
      const record =
        rebuilt &&
        require("../src/study/assets/construction.json").records.find((r) => r.family === "yoshimura");
      const vertices = rebuilt ? record.zones.reduce((n, z) => n + z.count * 3, 0) : 240;
      assert.equal(data.accessors[geom.attributes.COLOR_0].count, vertices);
      for (const shape of data.meshes)
        for (const prim of shape.primitives) {
          const mat = data.materials[prim.material];
          assert.ok(
            !mat.extensions?.KHR_materials_emissive_strength || mat.emissiveFactor?.some((c) => c !== 0),
          );
          if (mat.normalTexture)
            assert.equal(
              data.accessors[prim.attributes.TANGENT]?.count,
              data.accessors[prim.attributes.POSITION].count,
            );
        }
      if (rebuilt) {
        const knit = data.meshes[data.nodes.find((n) => n.name === "cmf_upper_lateral").mesh].primitives[0];
        const attr = data.accessors[knit.attributes.COLOR_0],
          v = data.bufferViews[attr.bufferView];
        const values = new Float32Array(
          file.buffer,
          file.byteOffset + 28 + file.readUInt32LE(12) + (v.byteOffset || 0) + (attr.byteOffset || 0),
          attr.count * 3,
        );
        assert.equal(attr.componentType, 5126);
        assert.equal(attr.type, "VEC3");
        assert.ok(values.every((x) => Number.isFinite(x) && x >= 0 && x <= 1));
        assert.ok(
          values.some((x, j) => j % 3 === 0 && values[j + 2] - x > 0.12),
          "Missing Sea Mist gradient",
        );
      }
      console.log("baked GLB", file.length, data.nodes.find((n) => n.extras?.upper)?.extras);

      // Re-open the downloaded file in Three's independent glTF loader, without any workbench shaders.
      const inspector = await browser.newPage();
      await inspector.route("**/*", async (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== "http://127.0.0.1:48768") return route.abort();
        if (url.pathname === "/")
          return route.fulfill({
            contentType: "text/html",
            body: '<script type="importmap">{"imports":{"three":"/build/three.module.js"}}</script>',
          });
        if (url.pathname === "/original.glb" && rebuilt)
          return route.fulfill({
            path: path.join(dir, "src/study/assets", record.revision + ".glb"),
            contentType: "model/gltf-binary",
          });
        if (url.pathname === "/sample.glb")
          return route.fulfill({ body: file, contentType: "model/gltf-binary" });
        const base = path.join(dir, "node_modules", "three");
        const target = path.resolve(base, "." + url.pathname);
        if (!target.startsWith(base + path.sep) || !fs.existsSync(target) || !target.endsWith(".js"))
          return route.abort();
        return route.fulfill({ path: target, contentType: "application/javascript" });
      });
      await inspector.goto("http://127.0.0.1:48768/");
      const restored = await inspector.evaluate(
        async (zones) => {
          const { GLTFLoader } = await import("/examples/jsm/loaders/GLTFLoader.js");
          const { Color } = await import("three");
          const { scene } = await new GLTFLoader().loadAsync("/sample.glb");
          const mesh = scene.getObjectByName("cmf_midsole_folds"),
            v = mesh.geometry.getAttribute("color");
          // The study carries baked occlusion. Compare each vertex in linear RGB
          // against the source mesh, including both boundaries of every zone.
          let samples = [0, 119, 120, 239];
          let base;
          if (zones) {
            const original = await new GLTFLoader().loadAsync("/original.glb");
            base = original.scene.getObjectByName("cmf_midsole_folds").geometry.getAttribute("color");
            const last = zones[0].count * 3;
            samples = [0, last - 1, last, v.count - 1];
            for (const z of zones) {
              const expected = new Color(z.id === "Y01" ? "#c47b43" : "#f5f8fa");
              for (let i = z.first * 3; i < (z.first + z.count) * 3; i++) {
                const read = new Color().fromBufferAttribute(v, i),
                  ao = new Color().fromBufferAttribute(base, i);
                const target = new Color().copy(expected).multiply(ao);
                if (["r", "g", "b"].some((k) => Math.abs(read[k] - target[k]) > 0.00001))
                  throw new Error(
                    "Baked mismatch " +
                      z.id +
                      " #" +
                      i +
                      " " +
                      read.getHexString() +
                      " vs " +
                      target.getHexString(),
                  );
              }
            }
          }
          return [
            v.count,
            ...samples.map((i) => {
              const color = new Color().fromBufferAttribute(v, i);
              if (base) color.multiplyScalar(1 / base.getX(i));
              return color.getHexString();
            }),
            scene.getObjectByName("cmf_upper_laces").geometry.getAttribute("position").count,
            mesh.visible,
          ];
        },
        rebuilt ? record.zones : null,
      );
      console.log("glTF reloaded", restored);
      assert.deepEqual(restored.slice(0, 3), [vertices, "c47b43", "c47b43"]);
      assert.equal(restored[3], restored[4]);
      assert.notEqual(restored[4], "c47b43");
      assert.equal(restored[5], rebuilt ? 2772 : 2780);
      assert.ok(restored[6]);
      await inspector.close();
      await menu();
      await dl("variants.png", () => click("A/B 对比图 PNG"));
      await nav(2);
      await el(".sa-comparison canvas").waitFor();
      const v2 = await el(".sa-option>label select").first().inputValue();
      assert.notEqual(v1, v2);
      await nav(3);
      await el(".sa-sheet canvas").waitFor();
      const csv1 = String(await dl("v1.csv", () => click("主推用料表")));
      assert.ok(csv1.includes(v1) && !csv1.includes("#c47b43"));
      assert.ok((await el(".sa-sheet footer").innerText()).includes(v1));
      console.log("v1 primary pin ok", v1);
      await printReady(1);
      await cancel();
      await nav(2);
      await el(".sa-comparison canvas").waitFor();
      await role(0, "primary");
      await ss("compare");
      await click("滑动分屏");
      await el(".sa-option>label select").nth(1).selectOption(v1);
      await click("只看差异");
      await el(".sa-comparison canvas").waitFor();
      await ss("diff");
      await nav(3);
      await el(".sa-sheet canvas").waitFor();
      await wait(180);
      const archive = await save();
      // Starting on Waterbomb seeds three independent colourways before the Yoshimura edits.
      const versions = archive.book.candidates;
      assert.equal(versions.filter((c) => c.sha === archive.currentSha).length, 4);
      const original = versions.filter((c) => c.sha !== archive.currentSha);
      assert.equal(original.length, 3);
      assert.ok(original.every((c) => c.revision === 1 && !c.recipe.foldColors?.Y01));
      assert.equal(archive.book.studio.plans[archive.currentSha].primary, v2);
      await nav(0);
      await el(".sa-home canvas").waitFor();
      await upload();
      assert.ok((await el(".sa-sheet footer").innerText()).includes(v2));
      await ss("cover");
      await el(".sa-pager button").nth(6).click();
      assert.ok((await el(".sa-sheet table").innerText()).toLowerCase().includes("#c47b43"));
      await ss("bom");
      const csv2 = String(await dl("primary.csv", () => click("主推用料表")));
      if (rebuilt) {
        assert.equal(archive.currentSha, record.sha256);
        for (const s of [record.sha256, record.sourceHash, record.paperSha, record.revision])
          assert.ok(csv2.includes(s), s);
      }
      assert.ok(csv2.includes(v2) && csv2.includes("Y01") && csv2.includes("#c47b43") && !csv2.includes(v1));
      await page.evaluate(() => (window.simulate = true));
      await clickPrint();
      await page.waitForFunction(
        () => window.simulate === false && !document.querySelector(".print6"),
        null,
        { timeout: 30000 },
      );
      await printReady(2);
      console.log(
        "v2 PDF images",
        await el(".print6 img").evaluateAll((imgs) => imgs.map((i) => [i.naturalWidth, i.naturalHeight])),
      );
      await page.pdf({
        path: tag + "-proposal.pdf",
        printBackground: true,
        preferCSSPageSize: true,
        displayHeaderFooter: false,
      });
      await cancel();
      await switchLanguage("en", ".sa-sheet table");
      const english = String(await dl("english.csv", () => click("Lead BOM")));
      assert.doesNotMatch(english, /[\u3400-\u9fff]/);
      assert.ok(english.includes(v2) && english.includes("Y01") && english.includes("#c47b43"));
      await printReady(3, "Print / PDF");
      const pageText = await el(".print6").textContent();
      assert.doesNotMatch(pageText, /[\u3400-\u9fff]/);
      await page.pdf({
        path: tag + "-english.pdf",
        printBackground: true,
        preferCSSPageSize: true,
        displayHeaderFooter: false,
      });
      await cancel();
      // Do not translate a designer's words, even if they contain translated product terms.
      await nav(2);
      await click("Review notes");
      const comment = el(".notes6 textarea").last();
      const feedback = "水雷折 · 客户样 09 / J-017";
      await comment.fill(feedback);
      await page.keyboard.press("Escape");
      await el("dialog[open]").waitFor({ state: "detached" });
      await switchLanguage("zh-CN", ".sa-comparison canvas");
      await click("评审意见");
      assert.equal(await comment.inputValue(), feedback);
      console.log("Bilingual PDF, CSV, re-open, canceled and retried ok", v2);
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});

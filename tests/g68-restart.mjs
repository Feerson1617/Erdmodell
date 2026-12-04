import {selectControl} from "./lesson-navigation.mjs";
import assert from "node:assert/strict";
import { chromium, _electron } from "playwright";
import { readFile, writeFile, mkdtemp, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { geometry } from "./g651-visual.mjs";
const native = process.argv.includes("--installed"),
  out = resolve(process.env.G65_OUT || "test-results/G65/HTML");
await mkdir(out, { recursive: true });
const profile = await mkdtemp(join(tmpdir(), "georisiko-neustart-"));
const file = pathToFileURL(
  resolve("artifacts/GeoRisiko-G6.9.2.1-Web-Test.html"),
).href;
const savedName = "G6.8.1 Wassersäule";
let first, restored, mask;
const geographicFavorites=[];
for (let i = 0; i < 2; i++) {
  const app = native
    ? await _electron.launch({
        executablePath: (
          await readFile("test-results/mac/executable-path.txt", "utf8")
        ).trim(),
        args: ["--georisiko-window-test", "--user-data-dir=" + profile],
      })
    : null;
  const ctx = app
    ? app.context()
    : await chromium.launchPersistentContext(profile, {
        headless: !process.env.G6_NATIVE_GPU,
        args: process.env.G6_NATIVE_GPU
          ? []
          : ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"],
        viewport: { width: 1366, height: 768 },
      });
  try {
    await ctx.route(/^https?:/, (route) => route.abort());
    const page = app ? await app.firstWindow() : ctx.pages()[0];
    if (!app) await page.goto(file);
    await page.waitForFunction(() => window.geoObservatory?.().ready);
    const followups = [
      ["maunaloa","Mauna Loa","Schnitt öffnen","Geländeschnitt"],
      ["zaozan","Zaōzan","Schnitt öffnen","Geländeschnitt"],
      ["globe-ulmen","Ulmener Maar","Ulmener Maar","Ulmener Maar"],
      ["globe-nyos","Nyos","Nyos-See","Nyos"],
    ];
    const settled = () => page.waitForFunction(()=>document.querySelector("#geo-crumb")?.dataset.settled==="true");
    for (const [id,label,action,destination] of followups) {
      if (!i) {
        await selectControl(page,"#geo-place",id);
        await settled();
      } else {
        await page.click("#saved-views");
        await page.getByRole("listbox").selectOption({label:"Prüfung "+id});
        await page.click("#view-apply");
        await settled();
      }
      const location=await page.locator("#geo-crumb").innerText();
      assert.ok(location.includes(label),id+" · "+location);
      await page.getByRole("button",{name:action,exact:true}).waitFor();
      await page.screenshot({path:join(out,"G691-"+(i?"Neustart-":"Speichern-")+id+".jpg"),quality:84});
      if (!i) {
        await page.click("#saved-views");
        await page.fill("#view-name","Prüfung "+id);
        await page.click("#view-save");
        assert.match(await page.locator(".classroom-views [role=status]").innerText(),/gespeichert/);
        await page.click("#view-close");
      } else {
        await page.getByRole("button",{name:action,exact:true}).click();
        await settled();
        const result=await page.locator("#geo-crumb").innerText()+" "+await page.locator("#geo-title").innerText();
        assert.ok(result.includes(destination),action+" → "+result);
        geographicFavorites.push({id,label,location,action,result});
        await page.click("#geo-back");
        await settled();
        await page.getByRole("button",{name:action,exact:true}).waitFor();
      }
    }
    if (!i) {
      await selectControl(page, "#geo-topic", "seismic-waterColumn");
      await page.waitForFunction(
        () => window.geoObservatory().observatory.lessonView === "waterColumn",
      );
      await page.locator("#geo-time").fill("0.71");
      first = await page.evaluate(
        () => window.geoObservatory().observatory.study,
      );
      await page.click("#saved-views");
      await page.fill("#view-name", savedName);
      await page.click("#view-save");
      await page.click("#view-close");
    } else {
      await page.click("#saved-views");
      await selectControl(page, "#saved-list", { label: savedName });
      await page.click("#view-apply");
      await page.waitForFunction(
        () =>
          window.geoObservatory().observatory.lessonView === "waterColumn" &&
          Math.abs(window.geoObservatory().observatory.study.time - 0.71) <
            0.001,
      );
      restored = await page.evaluate(
        () => window.geoObservatory().observatory.study,
      );
      assert.equal(restored.playing, first.playing);
      assert.ok(
        restored.eye.every((x, i) => Math.abs(x - first.eye[i]) < 0.01),
      );
      mask = await geometry(page);
    }
  } finally {
    if (app) await app.close();
    else await ctx.close();
  }
}
await writeFile(
  join(out, "Neustart.json"),
  JSON.stringify({ native, first, restored, mask,geographicFavorites }, null, 2),
);

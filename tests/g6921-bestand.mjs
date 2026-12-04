import { chromium } from "playwright";
import { PNG } from "pngjs";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import { mkdir, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { switchPresentation } from "./geographic-controls.mjs";

const out=resolve("test-results/G6921/HTML");
await mkdir(out,{recursive:true});
const browser=await chromium.launch({args:["--enable-unsafe-swiftshader","--use-angle=swiftshader"]});
const files=[process.argv[2], "artifacts/GeoRisiko-G6.9.2.1-Web-Test.html"];
const report={}, originals={}, favorites=[];
async function search(p,text,id){
  if(!await p.locator("#geo-explore").isVisible())await p.click("#geo-controls");
  await p.click("#geo-explore");await p.getByRole("searchbox").fill(text);
  await p.locator('[data-target="geo-topic/'+id+'"]').first().click();
}
const wait=p=>p.waitForFunction(()=>window.geoObservatory?.().ready&&!window.geoObservatory().flying&&document.querySelector("#geo-crumb")?.dataset.settled==="true");
async function save(p,name){
  await p.click("#saved-views");await p.fill("#view-name",name);await p.click("#view-save");await p.click("#view-close");
}
try{
  for(const [i,file] of files.entries()){
    const ctx=await browser.newContext({offline:true,viewport:{width:1280,height:800},reducedMotion:"reduce"});
    const p=await ctx.newPage();p.setDefaultTimeout(75000);await p.goto(pathToFileURL(resolve(file)).href);await wait(p);
    for(const mode of ["Arbeit","Praesentation"]){
      if(mode==="Praesentation")await switchPresentation(p);
      await search(p,"Heutige Erdplatten","plates");await wait(p);
      await p.waitForFunction(()=>window.geoObservatory().tectonics.mosaic);
      await p.waitForTimeout(1400);
      // Isolate the same rendered surface, including its type lines and relief, from HTML controls.
      const style=await p.addStyleTag({content:".view > :not(#earth){visibility:hidden!important}"});
      const raw=await p.locator("#earth").screenshot({path:join(out,mode+(i?"-G6921":"-G692")+"-Globus.png")});
      await style.evaluate(n=>n.remove());
      const image=PNG.sync.read(raw);
      if(!i){originals[mode]=image;continue;}
      const ref=originals[mode];assert.equal(ref.width,image.width);assert.equal(ref.height,image.height);
      let changed=0,absolute=0;
      for(let j=0;j<ref.data.length;j+=4){
        const difference=[0,1,2].map(c=>Math.abs(ref.data[j+c]-image.data[j+c]));
        if(Math.max(...difference)>3)changed++;
        absolute+=difference[0]+difference[1]+difference[2];
      }
      const pixels=ref.width*ref.height;
      report[mode]={bild:[ref.width,ref.height],pixel:pixels,unterschiedUeberDrei:changed,mittlereKanalabweichung:absolute/(3*pixels)};
      assert.ok(changed/pixels<.005,JSON.stringify(report[mode]));
    }
    await switchPresentation(p);await wait(p);
    if(!i){
      for(const [id,title] of [["plates","Heutige Erdplatten"],["past","Zeitreise der Kontinente"],["future","Zukunftsszenarien"]]){
        await search(p,title,id);await wait(p);await save(p,title);
      }
      favorites.push(...await p.evaluate(()=>JSON.parse(localStorage.getItem("georisiko.unterrichtsansichten.v1"))));
    }else{
      await p.evaluate(v=>localStorage.setItem("georisiko.unterrichtsansichten.v1",JSON.stringify(v)),favorites);
      report.favoriten=[];
      for(const [j,item] of favorites.entries()){
        await p.click("#saved-views");await p.selectOption("#saved-list","s"+j);await p.click("#view-apply");await p.locator("dialog.classroom-views").waitFor({state:"hidden"});await wait(p);
        const state=await p.evaluate(()=>{const d=window.geoObservatory();return {modus:d.mode,zeit:d.observatory.year??0,modell:d.observatory.scenario??"Heute"};});
        assert.equal(state.zeit,item.scene.time?.year??0);assert.equal(state.modell,item.scene.time?.scenario??"Heute");
        report.favoriten.push({name:item.name,...state});
      }
      for(const [title,id,expected] of [["Zeitreise der Kontinente","past","past"],["Zukunftsszenarien","future","aurica"],["Heutige Erdplatten","plates","Heute"]]){
        await search(p,title,id);await wait(p);
        assert.equal(await p.evaluate(()=>window.geoObservatory().observatory.scenario??"Heute"),expected);
      }
    }
    await ctx.close();
  }
}finally{await writeFile(join(out,"Bestandsvergleich.json"),JSON.stringify(report,null,2));await browser.close();}

import { chromium, _electron } from "playwright";
import { mkdir, readFile, writeFile, mkdtemp } from "node:fs/promises";
import { resolve, join } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
import { switchPresentation } from "./geographic-controls.mjs";

const native = process.argv.includes("--installed");
const film = process.argv.includes("--film");
const out = resolve("test-results/G6921",native ? "App" : "HTML");
await mkdir(out,{recursive:true});
const app = native && await _electron.launch({
  executablePath:(await readFile("test-results/mac/executable-path.txt","utf8")).trim(),
  args:["--georisiko-window-test","--user-data-dir="+await mkdtemp(join(tmpdir(),"geo-profile-"))]
});
const size = {width:1280,height:800};
const browser = !native && await chromium.launch({args:["--enable-unsafe-swiftshader","--use-angle=swiftshader","--window-size=1280,800"]});
const ctx = native ? app.context() : await browser.newContext({offline:true,viewport:size,screen:size,reducedMotion:"reduce"});
const page = native ? await app.firstWindow() : await ctx.newPage();
const issues = [], log = [];
page.on("pageerror",e=>issues.push(e.message));
page.on("console",m=>{if(m.type()==="error")issues.push(m.text());});
page.setDefaultTimeout(75000);
const settled = () => page.waitForFunction(()=>window.geoObservatory?.().ready && !window.geoObservatory().flying && document.querySelector("#geo-crumb")?.dataset.settled==="true");
async function openAtlas() {
  if(!await page.locator("#geo-explore").isVisible()) await page.click("#geo-controls");
  await page.click("#geo-explore");
  await page.getByRole("button",{name:"Kontinentaldrift und Plattentektonik",exact:true}).click();
  assert.equal(await page.locator('[data-target="geo-topic/past"],[data-target="geo-topic/future"]').count(),0);
  await page.getByRole("button",{name:"Erdplatten",exact:true}).click();
  await settled();
}
const waitTime = (year,scenario) => page.waitForFunction(([y,s])=>{
  const d=window.geoObservatory(),o=d.observatory;
  return y===0 ? d.mode==="plates" && !o.mode && !d.flying && d.ready :
    o.year===y && o.scenario===s && o.timeReady && !o.timeError && !d.flying;
},[year,scenario]);
let mode = "Arbeit";
async function shot(name) {
  const file=String(log.length+1).padStart(2,"0")+"-"+mode+"-"+name+".jpg";
  await page.screenshot({path:join(out,file),quality:92,timeout:60000});
  const state=await page.evaluate(()=>{
    const d=window.geoObservatory(),o=d.observatory;
    return {modell:d.mode,zeit:o.year??0,szenario:o.scenario??"Heute",titel:document.querySelector("#geo-title").textContent,zeitstrahl:document.querySelector("#plate-clock").textContent,kamera:[d.lat,d.lon,d.d,d.tilt,d.bearing]};
  });
  log.push({file,...state});console.log(file,JSON.stringify(state));
  await writeFile(join(out,"Bedienprotokoll.json"),JSON.stringify({log,issues},null,2));
}
async function play(dir) {
  const button = dir>0 ? "#plate-forward" : "#plate-reverse";
  const before=await page.evaluate(()=>window.geoObservatory().observatory.year);
  await page.click(button);
  await page.waitForFunction(([a,d])=>(window.geoObservatory().observatory.year-a)*d>=2,[before,dir]);
  if(film)await page.waitForTimeout(1800);
  await page.locator(button+'[data-active="true"]').click();
}
const frames=[], scratch=film&&await mkdtemp(join(tmpdir(),"geo-film-"));
let recording=false, pending;
async function capture(){
  const session=await ctx.newCDPSession(page);
  try{
    while(recording){
      const time=performance.now()/1000, file=String(frames.length).padStart(6,"0")+".jpg";
      const {cssVisualViewport:vp}=await session.send("Page.getLayoutMetrics");
      const {data}=await session.send("Page.captureScreenshot",{format:"jpeg",quality:75,fromSurface:true,
        captureBeyondViewport:false,clip:{x:0,y:0,width:vp.clientWidth,height:vp.clientHeight,scale:1}});
      await writeFile(join(scratch,file),Buffer.from(data,"base64"));
      frames.push({time,file});
      await page.waitForTimeout(100);
    }
  }finally{await session.detach();}
}
try {
  if(native) await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(1280,800));
  else await page.goto(pathToFileURL(resolve("artifacts/GeoRisiko-G6.9.2.1-Web-Test.html")).href);
  await settled();
  if(film){recording=true;pending=capture();void pending.catch(()=>{});}
  for(mode of ["Arbeit","Praesentation"]){
    if(mode==="Praesentation"){await switchPresentation(page);await page.locator("body.present").waitFor();}
    await openAtlas(); await waitTime(0); await shot("Heute");
    await page.selectOption("#plate-slice","-250");await waitTime(-250,"past");await shot("Pangaea");
    await play(1); await shot("Drift");
    for(const y of [-150,-50]){await page.selectOption("#plate-slice",String(y));await waitTime(y,"past");await shot("vor-"+(-y));}
    await play(-1);
    await page.click("#plate-today");await waitTime(0);await shot("Heute-zurueck");
    await page.selectOption("#plate-scenario","aurica");await waitTime(50,"aurica");await play(1);
    await page.selectOption("#plate-slice","250");await waitTime(250,"aurica");await shot("Aurica");
    await page.selectOption("#plate-scenario","amasia");await waitTime(200,"amasia");await shot("Amasia");
    assert.equal(await page.locator("#plate-age").getAttribute("max"),"200");
    await page.selectOption("#plate-scenario","novo");await waitTime(200,"novo");
    await page.selectOption("#plate-scenario","ultima");await waitTime(200,"ultima");
    await page.click("#plate-today");await waitTime(0);await shot("Heute-Ende");
  }
  assert.deepEqual(issues,[]);
} finally {
  recording=false;
  try {await pending;} finally {if(native)await app.close();else await browser.close();}
}
if(film){
  assert.ok(frames.length>20);
  const manifest=frames.map((f,i)=>"file '"+f.file+"'\nduration "+((frames[i+1]?.time??(f.time+.2))-f.time)).join("\n");
  await writeFile(join(scratch,"frames.txt"),manifest+"\nfile '"+frames.at(-1).file+"'\n");
  const ff=spawnSync("ffmpeg",["-loglevel","error","-y","-f","concat","-safe","0","-i",join(scratch,"frames.txt"),"-vf","fps=12,scale=960:600:force_original_aspect_ratio=decrease,pad=960:600:(ow-iw)/2:(oh-ih)/2,setsar=1","-c:v","libx264","-pix_fmt","yuv420p","-crf","23","-movflags","+faststart",join(out,"Bedienfilm.mp4")],{stdio:"inherit"});
  assert.equal(ff.status,0);
}

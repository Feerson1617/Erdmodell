import { chromium, _electron } from "playwright";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { screencast } from "./g5-abnahme.mjs";
import { switchPresentation } from "./geographic-controls.mjs";

const route=process.argv[2] || "C", native=process.argv.includes("--installed");
const out=resolve(process.env.G692_OUT || "test-results/G692",route);
await mkdir(out,{recursive:true});
const app=native?await _electron.launch({executablePath:(await readFile("test-results/mac/executable-path.txt","utf8")).trim(),
  args:["--georisiko-window-test","--user-data-dir="+join(out,"Profil")]}):null;
const browser=native?null:await chromium.launch({args:["--enable-unsafe-swiftshader","--use-angle=swiftshader"]});
const ctx=native?app.context():await browser.newContext({offline:true,viewport:{width:1280,height:800},
  reducedMotion:"reduce"});
const p=native?await app.firstWindow():await ctx.newPage(),log=[],issues=[];
p.setDefaultTimeout(45000);
p.on("pageerror",e=>issues.push(e.message));
let mode="Arbeit",seq=0;
const record=async(name)=>{
  const file=String(++seq).padStart(2,"0")+"-"+mode+"-"+name;
  await p.screenshot({path:join(out,file+".jpg"),quality:90,timeout:60000});
  const data=await p.evaluate(()=>{const d=window.geoObservatory(),o=d.observatory;
    return {heading:document.querySelector("#geo-title").textContent,orientation:document.querySelector("#geo-crumb").textContent,
      year:o.year,study:o.lessonView,phase:o.study?.time,process:o.studio?.models,mode:d.mode,terms:[...document.querySelectorAll(".seismic-label")].filter(n=>n.offsetWidth).map(n=>n.dataset.term)};});
  log.push({file,...data});console.log(file,JSON.stringify(data));await writeFile(join(out,"Bedienprotokoll.json"),JSON.stringify({log,issues},null,2));
};
const settled=()=>p.waitForFunction(()=>window.geoObservatory?.().ready&&!window.geoObservatory().flying&&document.querySelector("#geo-crumb")?.dataset.settled==="true",null,{timeout:85000});
const controls=async id=>{if(!await p.locator(id).isVisible() && await p.locator("body.present").count() && await p.locator("#geo-controls").getAttribute("aria-expanded")==="false") await p.click("#geo-controls");};
const closeTools=async()=>{if(await p.locator("body.present #geo-controls[aria-expanded=true]").isVisible())await p.click("#geo-controls");};
const target=async(id,title)=>{
  await controls("#geo-explore");await p.click("#geo-explore");await p.getByRole("searchbox").fill(title);await p.locator('[data-target="geo-topic/'+id+'"]').first().click();await settled();
};
const jump=async value=>{await controls("#geo-preset");await p.selectOption("#geo-preset",value);await settled();};
const study=id=>p.waitForFunction(id=>window.geoObservatory().observatory.lessonView===id&&window.geoObservatory().observatory.painted,id);
const processView=id=>p.waitForFunction(id=>window.geoObservatory().observatory.studio?.models.includes(id)&&window.geoObservatory().observatory.painted,id,{timeout:85000});
const info=async val=>{await controls("#geo-info");await p.selectOption("#geo-info",val);await closeTools();await p.waitForTimeout(300);};
const help=async()=>{await controls("#geo-help");await p.click("#geo-help");assert.ok(await p.locator("#content").innerText());await p.click("#closeDialog");await closeTools();};
const playPause=async()=>{await p.click("#geo-play");await p.waitForFunction(()=>document.querySelector("#geo-play")?.textContent==="Pause");await p.waitForTimeout(1800);await p.click("#geo-play");await p.waitForFunction(()=>document.querySelector("#geo-play")?.textContent==="Abspielen");};
const year=async age=>{await p.locator("#geo-dates").getByRole("button",{name:age?String(age):"Heute",exact:true}).click();
  await p.waitForFunction(a=>window.geoObservatory().observatory.year===-a&&window.geoObservatory().observatory.timeReady&&document.querySelector("#geo-clock")?.textContent===(a?"Vor "+a+" Millionen Jahren":"Heute"),age);};
async function timeRoute(){
  await target("past","Zeitreise der Kontinente");await info("explain");await help();
  await year(250);await record("250-Ma");await playPause();
  assert.ok(await p.evaluate(()=>window.geoObservatory().observatory.year)>-250);
  for(const a of [200,150,100,50,0]){await year(a);await record(a?a+"-Ma":"Heute");}
  await p.getByRole("button",{name:"Rückwärts abspielen"}).click();await p.waitForTimeout(1250);await p.click("#geo-play");
  assert.ok(await p.evaluate(()=>window.geoObservatory().observatory.year)<0);
  await p.click("#geo-reset");await year(250);
  if(mode==="Arbeit"){
    await p.click("#geo-tools");await p.selectOption("#g-track","701");await p.check("#g-trail");await p.check("#g-follow");await p.click("#g-evidence summary");await p.selectOption("#g-evidence-kind","fossil");
    await p.click("#geo-tools");await record("Fossilbelege");await target("past","Zeitreise der Kontinente");
  }
  await year(0);await p.mouse.move(650,260);await p.mouse.down();await p.mouse.move(720,289,{steps:10});await p.mouse.up();
  await jump("lesson:plates");await p.waitForFunction(()=>window.geoObservatory().mode==="plates");await record("Heutige-Platten");
}
async function boundaries(){
  await target("global","Arten der Plattengrenzen");await help();await record("Weltweite-Grenzen");
  for(const id of ["ridge","transform","collision","subduction"]){
    await jump("lesson:process-"+id);await processView(id);await playPause();await record(id);
  }
}
async function volcanism(){
  await target("process-subduction","Subduktion");await processView("subduction");await record("Subduktion");
  await jump("lesson:seismic-arcSection");await study("arcSection");await info("terms");
  if(mode==="Arbeit"){
    await jump("place:zaozan");await p.waitForFunction(()=>document.querySelector("#geo-crumb")?.textContent.includes("Zaōzan"));await record("Japan-auf-der-Erde");
    await jump("lesson:seismic-arcSection");await study("arcSection");
  }
  await help();await playPause();await record("Mantelkeil");
  await jump("stratoLand");await study("stratoLand");await record("Landschaft");
  await jump("stratoBurst");await study("stratoBurst");await info("observe");
  for(const [v,name] of [["0","Ruhe"],["0.22","Aufstieg"],["0.4","Eruptionsbeginn"],["0.62","Ausbruch"],["0.82","Ablagerung"],["0.97","Abklingen"]]){
    await p.selectOption("#geo-phase",v);await p.waitForFunction(v=>Math.abs(window.geoObservatory().observatory.study.time-Number(v))<.003,v);await record(name);
  }
  await p.selectOption("#geo-phase","0.62");await playPause();await controls("#geo-release");await p.click("#geo-release");
  await p.locator('.seismic-pick[data-term="Krater"]').click();await p.locator('.seismic-label[data-term="Krater"]').click();await p.click("#closeDialog");await record("Krater-Freigabe");
  await info("terms");await controls("#geo-section");await p.click("#geo-section");await study("stratoCut");await help();await record("Beschrifteter-Schnitt");
  await p.locator('.seismic-label[data-term="Magmareservoir"]').click();await p.click("#closeDialog");
  await jump("related:forms");await study("forms");await info("explain");await record("Vulkanformen");
}
try{
  if(native)await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(1280,800));
  if(!native)await p.goto(pathToFileURL(resolve("artifacts/GeoRisiko-G6.9.2-Web-Test.html")).href);
  await settled();
  const lesson=async()=>{
    for(mode of ["Arbeit","Praesentation"]){
      if(mode==="Praesentation"){await switchPresentation(p);await p.locator("body.present").waitFor();}
      if(route==="A")await timeRoute();else if(route==="B")await boundaries();else if(route==="C")await volcanism();else throw Error("Unbekannter Unterrichtsweg");
    }
  };
  if(native)await lesson();
  else await screencast(p,out,"Unterrichtsweg-"+route,lesson,{fixedFrame:true,resizeFilm:true});
  assert.deepEqual(issues,[]);
}finally{
  await writeFile(join(out,"Bedienprotokoll.json"),JSON.stringify({route,native,log,issues},null,2));
  if(native)await app.close();else {await ctx.close();await browser.close();}
}

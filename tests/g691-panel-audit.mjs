import {chromium} from "playwright";
import {appendFile,mkdir} from "node:fs/promises";
import {resolve,join} from "node:path";
import {pathToFileURL} from "node:url";
import {createHash} from "node:crypto";
import {selectControl,visibleRoutes} from "./lesson-navigation.mjs";

const shard=Number(process.argv[2]||0), count=Number(process.argv[3]||1);
const out=resolve("test-results/Funktionsaudit",String(shard));
await mkdir(out,{recursive:true});
const browser=await chromium.launch({args:["--enable-unsafe-swiftshader","--use-angle=swiftshader"]});
const page=await browser.newPage({offline:true,viewport:{width:1024,height:640},reducedMotion:"reduce"});
page.setDefaultTimeout(7500);
const write=row=>appendFile(join(out,"Werkzeuge.jsonl"),JSON.stringify(row)+"\n");
const frame=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
const snapshot=()=>page.evaluate(()=>({
  title:document.querySelector("#geo-title")?.innerText,location:document.querySelector("#geo-crumb")?.innerText,
  dialog:document.querySelector("dialog[open] h2")?.textContent,
  panel:document.querySelector("#sidebar")?.innerText?.slice(0,2000),
  modelTime:document.querySelector("#geo-time:not([hidden])")?.value
}));
const settled=()=>page.waitForFunction(()=>document.querySelector("#geo-crumb")?.dataset.settled==="true",null,{timeout:65000});
async function openTools(){
 const tools=page.locator("#geo-tools");
 if(!await tools.isVisible())return false;
 if(await tools.getAttribute("aria-expanded")!=="true")await tools.click();
 for(const entry of await page.locator("#sidebar details > summary").all())
   if(await entry.isVisible() && !await entry.evaluate(el=>el.parentElement.open)) await entry.click();
 return true;
}
async function options(){
 return page.locator("#sidebar :is(button,input,select):visible").evaluateAll(nodes=>nodes.filter(el=>!el.disabled).flatMap(el=>{
   const name=el.getAttribute("aria-label")||el.labels?.[0]?.firstChild?.textContent?.trim()||el.textContent.trim();
   // An index disambiguates the few contextual buttons without an HTML id.
   const descriptor={id:el.id,label:name,tag:el.tagName,index:nodes.indexOf(el)};
   if(el.tagName==="SELECT")return Array.from(el.options).filter(o=>o.value&&!o.disabled).map(o=>({...descriptor,kind:"select",value:o.value,choice:o.text}));
   if(el.type==="range")return [{...descriptor,kind:"range",value:(+el.min+.71*(+el.max-+el.min)).toString()}];
   if(el.tagName==="BUTTON" || ["checkbox","radio"].includes(el.type))return [{...descriptor,kind:"click"}];
   return [];
 }));
}
async function perform(action){
 const target=action.id?page.locator('[id='+JSON.stringify(action.id)+']'):page.locator("#sidebar :is(button,input,select):visible").nth(action.index);
 if(!await target.isVisible())throw Error("Ziel im protokollierten Kontext nicht sichtbar");
 if(!action.id && action.tag==="BUTTON" && (await target.innerText()).trim()!==action.label)
   throw Error("Kontextbezogene Schaltfläche beim erneuten Aufrufen verschoben");
 if(action.kind==="select")await target.selectOption(action.value);
 else if(action.kind==="range")await target.fill(action.value);
 else await target.click();
 await frame();
}
async function origin(key){
 const [kind,id]=key.split("/");
 if(await page.locator("#dialog[open]").isVisible())await page.click("#closeDialog");
 for(const dialog of await page.locator("dialog[open]").all()) {await page.keyboard.press("Escape");await dialog.waitFor({state:"hidden"});}
 await selectControl(page,"#"+kind,id);await settled();
 return openTools();
}
const imageDigest=async()=>createHash("sha256").update(await page.screenshot({type:"jpeg",quality:45})).digest("hex").slice(0,16);
const identify=a=>[a.id||a.label,a.kind,a.value].join("/");
try {
 await page.goto(pathToFileURL(resolve("artifacts/GeoRisiko-G6.9.1-Web-Test.html")).href);await settled();
 const catalogue=[...(await visibleRoutes(page)).values()];
 for(const [i,entry] of catalogue.entries()){
   if(i%count!==shard)continue;
   try {
     if(!await origin(entry.key)){await write({key:entry.key,label:entry.title,status:"kein Werkzeugmenü"});continue;}
     const start=await snapshot(), queue=(await options()).map(action=>({action,via:[]}));
     const known=new Set(queue.map(row=>identify(row.action)));
     await write({key:entry.key,label:entry.title,status:"Inventar",title:start.title,location:start.location,offered:queue.map(row=>row.action)});
     for(const {action,via} of queue){
       try {
         await origin(entry.key);
         for(const prior of via)await perform(prior);
         const before=await snapshot(), first=await imageDigest();
         await perform(action);
         const after=await snapshot(), last=await imageDigest();
         await write({key:entry.key,label:entry.title,via,action,status:"bedient",before,after,visibleImageChanged:first!==last});
         if(!after.dialog && after.title===start.title && await page.locator("#sidebar").isVisible()){
           for(const next of await options())if(!known.has(identify(next))){
             known.add(identify(next));queue.push({action:next,via:[...via,action]});
           }
         }
       }catch(error){await write({key:entry.key,label:entry.title,via,action,status:"nicht abschließend geprüft",error:String(error).slice(0,1200)});}
     }
   }catch(error){await write({key:entry.key,label:entry.title,status:"Einstieg offen",error:String(error).slice(0,1200)});}
 }
} finally {await browser.close();}

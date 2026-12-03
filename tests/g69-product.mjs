import {PNG} from "pngjs";
import {toolInventory} from "./g691-controls.mjs";
import assert from "node:assert/strict";
import {writeFile} from "node:fs/promises";
import {join} from "node:path";
import {geometry} from "./g651-visual.mjs";
import {selectControl,visibleRoutes} from "./lesson-navigation.mjs";
import {screencast} from "./g5-abnahme.mjs";

export async function geographicProduct(page,out,film){
  const views=[], terms=[], screens=[],movies=[], edges=[];
  const route=(key,v)=>selectControl(page,"#geo-"+key,v);
  let current="";
  const settled=async()=>{
    try{await page.waitForFunction(()=>!window.geoObservatory().flying && document.querySelector("#geo-crumb").dataset.settled==="true",null,{timeout:65000});}
    catch(error){throw new Error("Ansicht "+current+" lädt nicht vollständig: "+await page.evaluate(()=>JSON.stringify({mode:window.geoObservatory().observatory.mode,view:window.geoObservatory().observatory.lessonView,ready:window.geoObservatory().observatory.ready,flying:window.geoObservatory().flying,painted:window.geoObservatory().observatory.painted})),{cause:error});}
  };
  const capture=async name=>{
    await page.screenshot({path:join(out,"G69-"+name+".jpg"),quality:86,type:"jpeg",timeout:120000});
    screens.push(name);
  };
  await route("info","terms");
  await page.click("#geo-explore");
  await page.getByRole("button",{name:"Vulkanismus",exact:true}).click();
  assert.ok(await page.locator('[data-target="geo-place/maunaloa"]').isVisible());
  await capture("Themenwahl");await page.click("#closeDialog");
  for(const place of ["schleswig","sylt","denmark","country-de","alps","eifel","maunaloa","zaozan","himalaya","san","globe-nyos"]){
    if(place==="globe-nyos") await route("topic","nyos-event"); else await route("place",place);
    await settled();await capture(place);
    const pixels=await geometry(page,{enforce:false});
    assert.ok(pixels.paletteSize>=24,place+" · Farbverteilung der isolierten Landschaft: "+pixels.paletteSize);
  }
  const zoom=async()=>{
    await route("topic","globe");await settled();
    await route("place","sylt");await settled();
    const cv=await page.locator("#earth").boundingBox();
    await page.mouse.move(cv.x+cv.width/2,cv.y+cv.height/2);
    for(const delta of [-180,-180,-150,200,240,280,320,340,420,500,650,650,650,650]){
      await page.mouse.wheel(0,delta);await page.waitForTimeout(film?1200:140);
    }
    await page.waitForFunction(()=>window.geoObservatory().d>13000);
    for(const [id,cut] of [["maunaloa","maunaCut"],["zaozan","zaoCut"]]){
      await route("place",id);await settled();await page.click("#geo-section");
      await page.waitForFunction(id=>window.geoObservatory().observatory.lessonView===id,cut);await settled();
      await page.locator("#geo-time").fill("0.55");await capture(cut);
      await page.click("#geo-back");await settled();
      if(id==="maunaloa") {
        await page.mouse.move(cv.x+cv.width/2,cv.y+cv.height/2);
        let sawOcean=false;
        for(let step=0;step<6;step++){
          await page.mouse.wheel(0,350);await page.waitForTimeout(500);
          const location=await page.locator("#geo-crumb").innerText();
          assert.ok(!location.includes("Nordamerika"),"Pazifischer Bildausschnitt: "+location);
          if(location.includes("Pazifik") && !location.includes("Mauna Loa")) sawOcean=true;
        }
        assert.ok(sawOcean,"Beim Herauszoomen fehlt die Orientierung im Pazifik");
        await capture("Hawaii-im-Pazifik");
      }
    }
  };
  if(film)movies.push(await screencast(page,out,"G69-Zoom-und-Vulkanschnitt",zoom,{fixedFrame:true,resizeFilm:true}));else await zoom();
  await page.emulateMedia({reducedMotion:"reduce"});
  const visit=async(key,id)=>{
    current=key+"/"+id;console.log("Geografische Abnahme",current);await route(key,id);await settled();await page.waitForTimeout(130);
    const labels=await page.locator(".seismic-label,[data-object],.studio-object").evaluateAll(es=>es.map(e=>({name:e.dataset.term||e.getAttribute("aria-label")||e.textContent,detail:e.dataset.explanation||"",button:e.tagName==="BUTTON",visible:!!e.offsetWidth})));
    const tested=[];
    for(const button of await page.locator(id==="inside"?"#pins button:visible":"button.seismic-label:visible").all()){
      const title=await button.getAttribute("data-term") || (await button.innerText()).trim();
      assert.ok(title,current+" · Beschriftung ohne Namen");
      await button.click({timeout:6000});
      const heading=page.locator("#dialog[open] #dialogTitle");
      assert.equal(await heading.innerText({timeout:4000}),title);
      const detail=await page.locator("#content").innerText();
      const explanation=(await page.locator("#content p").allTextContents()).join(" ").trim();
      assert.ok(explanation && explanation!==title,current+" · fehlende Erklärung für "+title);
      if(id==="seismic-lakeCompare" && ["Ulmener Maar","Nyos"].includes(title))
        assert.match(explanation,/Wassertiefe.*\d+ m.*Maßstab/);
      tested.push({title,detail});
      await page.click("#closeDialog");
    }
    const variants=await page.locator("#geo-preset:visible option").evaluateAll(es=>es.filter(e=>e.value).map(e=>e.text));
    await page.click("#geo-help");
    const help=await page.locator("#content").innerText();
    assert.match(help,/Ziehen|Mausrad|Kartenpunkt|Achsen/);
    for(const text of variants) assert.ok(help.includes(text),current+" · Hilfe ohne "+text);
    views.push({id,help,title:await page.locator("#geo-title").textContent(),location:await page.locator("#geo-crumb").textContent()});
    if(["inside","seismic-forms","research","seismic-profiles","system"].includes(id))await capture("Hilfe-"+id);
    await page.click("#closeDialog");
    const tools=await toolInventory(page);
    terms.push({id,labels,tested,tools});
    // Inspecting all panels includes opening a GNSS station or selecting evidence.
    // Re-enter through the public chooser before testing the original lesson.
    if(tools.length){await route(key,id);await settled();}
  };
  const topics=[...(await visibleRoutes(page)).keys()].filter(k=>k.startsWith("geo-topic/")).map(k=>k.slice(10));
  for (const id of topics) {
    await visit("topic",id);
    if(id==="seismic-zaoCut") {
      assert.match(await page.locator("#geo-crumb").innerText(),/Japan.*Zaōzan/);
      assert.match(await page.locator("#geo-title").innerText(),/Zaōzan.*Geländeschnitt/);
      assert.ok(await page.getByRole("button",{name:"Schichtvulkan",exact:true}).isVisible());
      await capture("Japan-Schichtvulkan");
    }
    if(id==="future") {
      const shot=PNG.sync.read(await page.locator("#earth").screenshot());
      let land=0,samples=0;
      for(let y=Math.floor(shot.height*.3);y<shot.height*.67;y+=4)
        for(let x=Math.floor(shot.width*.31);x<shot.width*.69;x+=4){
          const i=4*(y*shot.width+x);
          if(shot.data[i]>105 && shot.data[i]>1.15*shot.data[i+2]) land++;
          samples++;
        }
      assert.ok(land/samples>.02,"Im gerenderten Zukunftsszenario sind keine Kontinentalflächen erkennbar");
      await capture("Zukunft-Kontinente");
    }
    if(id==="fossil") {
      if(await page.locator("#geo-tools").getAttribute("aria-expanded")==="true") await page.click("#geo-tools");
      for(const [name,region] of [["Paranábecken","Südamerika"],["Karoo-Becken","Afrika"]]){
        await page.getByRole("button",{name,exact:true}).click();
        assert.equal(await page.locator("#dialog[open] #dialogTitle").innerText(),name);
        const explanation=await page.locator("#content p").innerText();
        assert.ok(explanation.includes(region) && explanation.includes("Mesosaurus"),explanation);
        await page.click("#closeDialog");
      }
    }
    if(id==="inside" || id==="seismic-forms"){
      const label=page.locator(id==="inside"?"#pins button:visible":"button.seismic-label:visible").first();
      await label.click();await page.locator("#dialog[open]").waitFor();await capture("Begriff-"+id);await page.click("#closeDialog");
    }
    if (!id.startsWith("seismic-")) continue;
    const origin=await page.locator("#geo-title").innerText();
    const options=await page.locator("#geo-preset:visible option").evaluateAll(es=>es.filter(o=>o.value).map(o=>({value:o.value,label:o.text})));
    for (const {value,label} of options) {
      if(value.startsWith("compare:")) {
        await route("preset",value);
        assert.equal(await page.locator(".lake-evidence select").inputValue(),value.slice(8));
        edges.push({origin,label,value,result:await page.locator(".lake-evidence").innerText()});
        continue;
      }
      await route("preset",value);
      await settled();
      const result=await page.locator("#geo-title").innerText(),location=await page.locator("#geo-crumb").innerText();
      assert.ok(result && result!==origin,origin+" → "+label+" blieb in "+result);
      if(!value.includes(":")) assert.equal(result,label);
      edges.push({origin,label,value,result,location});
      await page.click("#geo-back");await settled();
      assert.equal(await page.locator("#geo-title").innerText(),origin);
    }
    await writeFile(join(out,"Navigationswege.json"),JSON.stringify(edges,null,2));
  }
  const sites=[];
  for(const entry of (await visibleRoutes(page)).values()) {
    if(!entry.key.startsWith("geo-place/"))continue;
    const id=entry.key.slice(10);current=entry.key;
    await route("place",id);await settled();
    const location=await page.locator("#geo-crumb").innerText(),title=await page.locator("#geo-title").innerText();
    if(id==="local-helgoland")assert.match(await page.locator("#modelnote").innerText(),/30 m Messraster/);
    const tools=await toolInventory(page);
    await page.click("#geo-help");
    const help=await page.locator("#content").innerText();
    assert.ok(help.includes(title) && help.includes(location),entry.title+" · "+help);
    await page.click("#closeDialog");
    sites.push({id,label:entry.title,location,title,tools,help});
  }
  await writeFile(join(out,"Ortsfunktionen.json"),JSON.stringify(sites,null,2));
  await route("topic","globe");await settled();
  await page.emulateMedia({reducedMotion:null});
  await writeFile(join(out,"G69.json"),JSON.stringify({views,terms,screens,movies},null,2));
}

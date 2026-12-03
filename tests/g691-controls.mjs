// Retain observations made through the public UI separately from model instrumentation.
import {appendFile} from "node:fs/promises";
import {join} from "node:path";

export async function recordClassroomActions(page,out) {
  const events=[];
  await page.exposeBinding("reportClassroomAction",(_,row)=>{events.push(row);});
  await page.evaluate(()=>{
    const text=node=>node?.textContent?.trim()||"";
    const context=()=>({
      title:text(document.querySelector("#geo-title:not([hidden])")),
      location:text(document.querySelector("#geo-crumb:not([hidden])")),
      information:document.querySelector("#geo-info")?.selectedOptions[0]?.text,
      presentation:document.body.classList.contains("present"),
      tools:document.querySelector("#geo-tools")?.getAttribute("aria-expanded")==="true",
      dialog:text(document.querySelector("dialog[open] h2")),
      time:document.querySelector("#geo-time:not([hidden])")?.value
    });
    let count=0;
    for(const type of ["click","change","input","toggle"]){
      document.addEventListener(type,event=>{
        const el=event.target.closest?.("button, select, input, summary, details, canvas");
        if(!el || !el.getClientRects().length || el.matches(":disabled") || el.closest("[hidden]"))return;
        if(el.matches("input") && type==="click")return;
        if(el.matches("select") && type!=="change")return;
        const id=++count,start=context();
        const name=el.getAttribute("aria-label") || el.getAttribute("title") || el.labels?.[0]?.firstChild?.textContent || (el.tagName==="SELECT"?el.selectedOptions[0]?.text:text(el)) || el.id || el.tagName;
        const value=el.matches("select")?el.selectedOptions[0]?.text:el.matches("input")?(el.type==="checkbox"?el.checked:el.value):undefined;
        // The two records distinguish the button press from the next rendered UI.
        window.reportClassroomAction({id,type,name,control:el.id,term:el.dataset.term,value,start});
        requestAnimationFrame(()=>requestAnimationFrame(()=>window.reportClassroomAction({id,after:context()})));
      },true);
    }
  });
  return async()=>{await appendFile(join(out,"Bedienhandlungen.jsonl"),events.map(e=>JSON.stringify(e)).join("\n")+"\n");};
}
export async function toolInventory(page) {
  const tools=page.locator("#geo-tools");
  if (!(await tools.isVisible())) return [];
  const wasOpen=(await tools.getAttribute("aria-expanded"))==="true";
  if(!wasOpen) await tools.click();
  const summaries=await page.locator("#sidebar details > summary").all();
  const expanded=[];
  for(const entry of summaries) {
    if(await entry.isVisible() && !await entry.evaluate(node=>node.parentElement.open)) {
      await entry.click();expanded.push(entry);
    }
  }
  const rows=await page.locator("#sidebar :is(button,input,select,summary):visible, #geo-step:visible").evaluateAll(nodes=>nodes.map(el=>({
    control:el.id || el.name || el.textContent.trim(),kind:el.type||el.tagName,
    label:el.getAttribute("aria-label") || el.labels?.[0]?.firstChild?.textContent?.trim() || el.textContent?.trim(),
    group:el.closest("details")?.querySelector("summary")?.textContent,
    enabled:!el.matches(":disabled"),
    options:el.tagName==="SELECT"?Array.from(el.options,o=>o.text):undefined
  })));
  for(const entry of expanded.reverse()) await entry.click();
  if(!wasOpen) await tools.click();
  return rows;
}

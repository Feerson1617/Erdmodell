import { studyIds, titleFor } from "../seismology/catalog";

export type MenuTarget = {kind: "topic"; id: string} | {kind: "place"; id: string};
type Route = MenuTarget & { title: string; group: string; keywords?: string; detail?: boolean };
const aliases: Record<string,string> = {
  "seismic-forms":"Schildvulkan Schichtvulkan Vulkanformen vergleichen",
  inside:"Erdkruste Erdmantel Erdkern Erdschalen Schalenmodell", past:"Kontinentalverschiebung",
  "seismic-inventory":"Gasvorrat Gasinventar Kohlendioxid historischer Gesamtvorrat CO2",
  "seismic-profiles":"historische Tiefenprofile Kohlendioxid Messdaten CO2",
  "seismic-mixing":"Meromixis meromiktischer See Tiefenwasser",
  "seismic-park":"Parkfield Spannungsaufbau Erdbebenherd San Andreas",
  "seismic-pipeCut":"kontrollierte Entgasung Entgasungsanlage Rohr",
  "seismic-dissolved":"Kohlendioxid gelöstes Gas CO2", "seismic-maar":"phreatomagmatisch Maarentstehung",
};
const normalize = (text: string) => text.normalize("NFKD").replace(/\p{M}/gu,"").toLowerCase().replaceAll("ß","ss");
const earth = "Die Erde", plates = "Kontinentaldrift und Plattentektonik";
const quake = "Erdbeben", volcano = "Vulkanismus", lakes = "Maare und vulkanische Seen", risks = "Naturrisiken und Schutz";
const examples: Record<string, string[]> = {
  [earth]: ["country-de","sylt","denmark","alps","schleswig","local-hooge","local-helgoland"],
  [plates]: ["tonga","peru","island","himalaya"], [quake]: ["san","himalaya","japan"],
  [volcano]: ["maunaloa","zaozan","hawaii","island","tonga","eifel"], [lakes]: ["eifel","ulmen","wittlich","country-cm"],
  [risks]: ["japan","san"],
};
function groupFor(id: string, original: string) {
  if (["globe","inside","layers","place"].includes(id)) return earth;
  if (original === "Vulkanismus" || ["volcano","seismic-vt"].includes(id)) return volcano;
  if (original === "Maare und Seen" || id.startsWith("nyos")) return lakes;
  if (original === "Erdbeben" || ["events","quake"].includes(id)) return quake;
  return ["sea","risk"].includes(id) ? risks : plates;
}
function element<K extends keyof HTMLElementTagNameMap>(tag: K, value: string) {
  const node = document.createElement(tag); node.textContent = value; return node;
}
function sheet(title: string) {
  const dialog = document.querySelector<HTMLDialogElement>("#dialog")!;
  const body = document.querySelector<HTMLElement>("#content")!;
  const heading = element("h2", title); heading.id = "dialogTitle";
  body.replaceChildren(heading); if (!dialog.open) dialog.showModal();
  return {dialog, body};
}
export function termInfo(name: string, detail: string) {
  const source=document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const {body} = sheet(name);
  body.append(element("p", detail));
  const dialog=body.closest("dialog")!;
  dialog.classList.add("term-reading");

  if(source && !dialog.contains(source)) {
    const rect=source.getBoundingClientRect();
    dialog.style.right=dialog.style.bottom="auto";
    dialog.style.left=Math.max(8,Math.min(innerWidth-dialog.offsetWidth-8,rect.left))+"px";
    dialog.style.top=(rect.bottom+dialog.offsetHeight<innerHeight-8 ? rect.bottom+6 : Math.max(8,rect.top-dialog.offsetHeight-6))+"px";
  }
  dialog.addEventListener("close",()=>{
    dialog.classList.remove("term-reading");
    dialog.style.removeProperty("top");dialog.style.removeProperty("left");
    dialog.style.removeProperty("right");dialog.style.removeProperty("bottom");
  },{once:true});
}
export function explorationMenu(host: HTMLElement, topics: HTMLSelectElement, places: HTMLSelectElement, visit: (target: MenuTarget) => void, help: () => string[]) {
  const open = element("button", "Was lernen wir heute?"); open.id = "geo-explore";
  const hint = element("button","?"); hint.id = "geo-help"; hint.setAttribute("aria-label","Hilfe zur aktuellen Ansicht");
  topics.hidden = places.hidden = true;
  host.append(open,hint);
  hint.onclick = () => {
    const {body} = sheet("Hilfe zur Ansicht");
    const sections = ["Was zeigt diese Ansicht?", "Was kann ich hier machen?", "Welche weiteren Darstellungen gibt es?"];
    help().forEach((value,i) => {if(value) body.append(element("h3",sections[i]),element("p",value));});
  };
  const routes: Route[] = [];
  for (const [source,kind] of [[topics,"topic"],[places,"place"]] as const) {
    for (const opt of source.options) if (opt.value) routes.push({
      kind, id:opt.value, title:opt.text,
      group: kind === "place" ? "Orte" : groupFor(opt.value,(opt.parentElement as HTMLOptGroupElement).label)
    });
  }
  for (const key of studyIds) {
    const id = "seismic-"+key;
    if (!routes.some(r=>r.id===id)) routes.push({kind:"topic", id, title:titleFor(key), group:"", detail:true});
  }
  for(const [id,title] of Object.entries({plates:"Erdplatten",past:"Zeitreise der Kontinente",future:"Zukunftsszenarien",global:"Arten der Plattengrenzen","process-subduction":"Subduktion"}).reverse()){
    const existing=routes.find(item=>item.kind==="topic"&&item.id===id);
    if(existing) {routes.splice(routes.indexOf(existing),1);routes.unshift({kind:"topic",id,title,keywords:[existing.title,id==="plates"?"Heutige Erdplatten Plattenatlas":id==="past"?"Pangäa Vergangenheit":id==="future"?"Aurica Novopangaea Amasia Pangaea Ultima":""].join(" "),group:plates,detail:id==="past"||id==="future"});}
  }
  routes.push(
    {kind:"topic",id:"wegener",title:"Wegeners Belege für die Kontinentaldrift",group:plates},
    {kind:"topic",id:"fossil",title:"Mesosaurus · Fossilfunde",keywords:"Fossilien Wegener",group:plates},
    {kind:"topic",id:"mechanics",title:"Lithosphäre und Asthenosphäre",group:earth},
    {kind:"place",id:"globe-ulmen",title:"Ulmener Maar auf der Erde",group:"Orte"},
    {kind:"place",id:"globe-nyos",title:"Nyos-See auf der Erde",group:"Orte"}
  );
  open.onclick = () => {
    const {dialog,body} = sheet(open.textContent!);
    const search = document.createElement("input");
    search.type="search";search.placeholder="Thema oder Ort suchen";search.setAttribute("aria-label",search.placeholder);
    const categories=element("div",""), results=element("div","");
    categories.className="geo-categories";results.className="geo-results";
    let group="";
    const render=()=>{
      const query=normalize(search.value.trim());
      const entries=routes.filter(r=>query ? normalize([r.title, r.keywords, aliases[r.id], r.kind==="topic" && r.id.startsWith("seismic-") ? titleFor(r.id.slice(8)) : ""].filter(Boolean).join(" ")).includes(query) :
        !r.detail && (r.group===group || (group===volcano && r.id==="seismic-maar") || (r.kind==="place" && examples[group]?.includes(r.id))));
      results.replaceChildren();
      for (const kind of ["topic","place"] as const) {
        const matches=entries.filter(r=>r.kind===kind);
        if (!matches.length) continue;
        results.append(element("h3",kind==="topic" ? "Modelle und Prozesse" : "Orte auf der Erde"));
        for(const r of matches){
          const b=element("button",r.title);
          b.dataset.target="geo-"+kind+"/"+r.id;
          b.onclick=()=>{dialog.close();visit(r);};
          results.append(b);
        }
      }
      if(query && !entries.length) results.append(element("p","Kein passendes Thema oder Ort gefunden."));
      for(const button of categories.querySelectorAll("button")) button.setAttribute("aria-pressed",String(!query && button.textContent===group));
    };
    for(const label of [earth,plates,quake,volcano,lakes,risks,"Orte"]){
      const b=element("button",label);b.onclick=()=>{group=label; search.value="";render();};categories.append(b);
    }
    search.oninput=render;body.append(search,categories,results);search.focus();
  };
}

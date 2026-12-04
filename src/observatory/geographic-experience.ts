import {FreeOrientation,viewpoints} from "./free-orientation";
import { explorationMenu, type MenuTarget } from "./exploration-menu";
import { towns } from "../seismology/ulmen-wittlich";
import {seismicLegend} from "../seismology/legend";
import { atlasViews,connections,familyOf,isView,titleFor } from "../seismology/catalog";
import {eruptionPhases} from "../seismology/stratovolcano";
import {presetOptions} from "../seismology";
import { BufferGeometry, LineSegments, LineBasicMaterial } from "three";
import germany from "./deutschland-grenze.json";
import { PlateTimeControls } from "./plate-time-controls";
import { modelTitle, timeCaption, mapLegend, atlasLegendRows } from "./presentation-context";
import { disclosure, restoreDisclosure, nextLabel, resetReveals } from "./reveal";
import { type Bounds, nyosSite, regions as landscapes } from "../regions";
import { angularDistance, position, R } from "../geo";
import { project } from "../annotations";
import type { World } from "../world";
import { classify } from "./boundaries";
import { reference } from "./regional";
import {
  places,
  regions,
  isContinent,
  referenceFor,
  wilsonPlaces,
  type ProcessPlace,
} from "./process-places";
import { processes, subducts, type ProcessId } from "./tectonic-process";
import type { Observatory } from "./panel";
import type { Observation } from "./observation";
import type { Step } from "../tectonics/atlas";

const lakeSites = {
  ulmen: { lat:50.2106, lon:6.9828, name:"Ulmener Maar", region:"Europa › Deutschland › Vulkaneifel" },
  nyos: { lat:6.43834, lon:10.298663, name:"Nyos-See", region:"Afrika › Kamerun" }
} as const;
type MapFocus = {
  vent?: "maunaloa" | "zaozan";
  lake?: keyof typeof lakeSites;
  place?: string;
  space?: string;
  overview?: boolean;
  country?: "Deutschland" | "Kamerun";
  boundary?: number;
};
type Location = {
  scene: ReturnType<Observatory["snapshot"]>;
  focus: MapFocus;
  mode: World["mode"];
  depth: string;
  reveals: ReturnType<typeof disclosure>;
  panel?: {open:boolean; details:string[]; scroll?:number};
  restoreBase?: (current: () => boolean) => Promise<void>;
};
const el = <E extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as E;
const text = (node: HTMLElement, value: string) => {
  if (node.textContent !== value) node.textContent = value;
};
const optional = (id: string) => document.getElementById(id) as HTMLButtonElement | null;
const option = (select: HTMLSelectElement | HTMLOptGroupElement, id: string, title: string) =>
  select.append(new Option(title, id));
const groups = (select: HTMLSelectElement, title: string) => {
  const group = document.createElement("optgroup");
  group.label = title;
  select.append(group);
  return group;
};

const plateLinks: Record<string,string> = {
  past:"Zeitreise der Kontinente", plates:"Heutige Erdplatten", global:"Arten der Plattengrenzen",
  "process-ridge":"Divergenz · Ozeanischer Rücken", "process-rift":"Divergenz · Grabenbruch",
  "process-transform":"Transformbewegung", "process-collision":"Konvergenz · Kontinentkollision",
  "process-subduction":"Subduktion", "seismic-arcSection":"Magmenbildung im Vulkanbogen"
};
const studySources:Record<string,string>={
      towns:"Amtliches Luftbild · Norden oben · Relief dreifach überhöht",
      wittlich:"Amtliches Luftbild und Oberflächenmodell",
      inventory:"Kusakabe et al. 2008 · Tabelle 4 · historisch",
      eifel:"Luftbild und Oberflächenhöhen · Relief vierfach überhöht",
      ulmen:"Amtliches Luftbild und Oberflächenmodell · Höhe 1,6-fach überhöht",
      aerial:"Amtliches Luftbild · Norden oben",landCompare:"Georeferenzierte Bildfelder · unterschiedliche Ausschnittbreiten",
      lakeCut:"Idealisierter Seeschnitt · Referenztiefe 38 m",lakeCompare:"Idealisierte Becken · gleicher Maßstab in Breite und Tiefe",
      profiles:"Kusakabe et al. 2008 · Tabelle 3",conductivity:"Kusakabe et al. 2008 · Tabelle 3",
      maar:"Idealisiertes Entwicklungsmodell · vier beispielhafte Impulse",dryMaar:"Qualitatives Entwicklungsmodell",lakeMaar:"Qualitatives Entwicklungsmodell",
      waterColumn:"Qualitatives gasreiches Beispiel · Farben ohne Messwerte",pipeCut:"Qualitativer technischer Schnitt",dissolved:"Analysefarbe · qualitativer Gasgehalt",
      unsaturated:"Qualitatives Gegenbeispiel · keine Ortsmessung",mixCompare:"Qualitative Wasserbewegung · identische Beckengeometrie",
      mixing:"Qualitatives Zirkulationsmodell",turnover:"Qualitatives Zirkulationsmodell",maunaCut:"Mauna Loa · DEM-Profil 72 km · Relief ×2 · Gang und Eruption schematisch",zaoCut:"Zaōzan · DEM-Profil 20 km · Relief ×2 · Gang und Eruption schematisch",forms:"DEM und Satellitenbild · Mauna Loa 72 km, Zaōzan 20 km · Relief ×2 · Untergrund idealisiert",contactDetail:"Schematischer Porenraum · stark vergrößert"
    };

export class GeographicExperience {
  private history: Location[] = [];
  private nationalBoundary = new LineSegments(
    new BufferGeometry().setFromPoints(
      germany.flatMap((ring) =>
        ring
          .slice(1)
          .flatMap(([lon, lat], i) => [position(ring[i][1], ring[i][0], 5), position(lat, lon, 5)]),
      ),
    ),
    new LineBasicMaterial({ color: 0xffe49c }),
  );

  private plateControls = new PlateTimeControls((year, direction, focus) => this.seekPlate(year, direction, focus), () => {
    if (this.obs.timeState) this.obs.timeState.playing = false;
  });
  private returnToAtlas?: () => void;
  private plateVisit = 0;
  private seekPlate(year: number, direction?: number, focus = true) {
    ++this.plateVisit;
    let t = this.obs.timeState;
    if (year === 0 && !direction) {
      if (t) {
        const restore = this.returnToAtlas;
        this.returnToAtlas = undefined;
        if (restore) restore(); else this.navigate("plates");
      }
      return;
    }
    if (direction && year === 0) year = direction;
    const opening = !t;
    if (!t) {
      if (this.world.mode !== "plates" || this.obs.mode) this.navigate("plates");
      const restore = this.baseHistory?.(), pose = {...(this.world.nav.flight?.to ?? this.world.nav.pose)};
      this.returnToAtlas = () => {
        const visitAtReturn = this.plateVisit;
        const previous = this.obs.timeState;
        const current = () => this.plateVisit === visitAtReturn && (this.obs.timeState === previous || (!this.obs.mode && this.world.mode === "plates"));
        if (restore) void restore(current).then(() => {
          if (current()) { this.world.nav.stop(); this.world.nav.pose={...pose}; this.world.nav.goal={...pose}; }
        });
        else { this.navigate("plates"); this.world.nav.fly(pose,true); }
      };
      this.obs.openTime(true);
      t = this.obs.timeState!;
    }
    const model = year < 0 ? "past" : this.plateControls.future;
    const changed = model !== t.scenario;
    t.scenario = model;
    if (changed) t.compare = false;
    t.gnss = "";
    t.setYear(year);
    if (direction) t.direction = direction;
    t.playing = direction !== undefined;
    if (focus && !direction) this.obs.focusTime();
    if (changed || opening) this.obs.draw();
  }
  private baseHistory?: () => (current: () => boolean) => Promise<void>;
  bindBaseHistory<T>(capture: () => T, restore: (value: T, current: () => boolean) => Promise<void>) {
    this.baseHistory = () => {
      const saved = capture();
      return (current) => restore(saved, current);
    };
  }
  private focus: MapFocus = {};
  private epoch = 0;
  private restoring = false;
  private awaiting = false;
  private goal?: { lat: number; lon: number; d: number };
  private matchesGoal() {
    const p = this.world.nav.pose,
      g = this.goal;
    return (
      !g ||
      (Math.abs(p.lat - g.lat) < 0.02 &&
        Math.abs(angularDistance(p.lon, g.lon)) < 0.02 &&
        Math.abs(p.d - g.d) < 1)
    );
  }
  private onLocalTerrain() {
    const { lat, lon, d } = this.world.nav.pose;
    const nyos = this.world.mode === "nyos";
    const bounds: Bounds | undefined = nyos ? this.world.nyos.meta?.bounds : this.world.region.bounds;
    if (!bounds) return Math.abs(lat - nyosSite.target.lat) < 0.1 && Math.abs(lon - nyosSite.target.lon) < 0.1;
    const [west, south, east, north] = bounds;
    return lat >= south && lat <= north && lon >= west && lon <= east &&
      (nyos ? this.world.nyos.localWeight > 0 : d < this.world.region.lod.fadeKm[1]);
  }
  private withinOverview() {
    const { lat, lon, d } = this.world.nav.pose;
    if(this.focus.lake){const site=lakeSites[this.focus.lake];return Math.abs(lat-site.lat)<5&&Math.abs(angularDistance(lon,site.lon))<6&&d<4200;}
    if (this.focus.country === "Kamerun") return lat >= 1 && lat <= 14 && lon >= 8 && lon <= 17 && d >= 400 && d <= 3800;
    if (this.focus.country)
      return lat >= 47 && lat <= 55.1 && lon >= 5.8 && lon <= 15.2 && d >= 400 && d <= 3800;
    const place = this.currentPlace(), region = this.focus.space ? regions[this.focus.space] : undefined;
    if (!place && !region) return true;
    const [centerLat, centerLon] = place ? [place.lat, place.lon] : region!;
    const arc = position(lat, lon).angleTo(position(centerLat, centerLon)) * 180 / Math.PI;
    return place ? arc < 7 && d < 7000 : arc < 32 && d < 15000;
  }
  get settled() {
    if (this.restoring || this.awaiting || this.flight || this.world.nav.flight || !this.obs.painted)
      return false;
    if (this.obs.mode === "map" && this.focus.overview && this.goal && !this.matchesGoal()) return false;
    if (this.obs.mode || !this.world.ready) return !!this.obs.mode;
    if (!this.world.worldDrawn) return false;
    if (this.world.mode === "place") return !this.onLocalTerrain() || (this.world.local.ready && this.world.local.group.visible);
    if (this.world.mode === "nyos") return this.world.nyos.ready;
    return true;
  }
  private invalidate() {
    this.epoch++;
    this.flight = undefined;
    this.goal = undefined;
    this.restoring = false;
    this.awaiting = false;
    this.drawer(false);
    this.signature = "";
    el("geo-crumb").textContent = "Ortswechsel …";
    el("geo-crumb").dataset.settled = "false";
    for (const id of ["geo-title", "geo-legend", "geo-clock", "geo-model-limit"]) el(id).hidden = true;
  }
  private flight?: () => void;
  private toolbar = document.createElement("footer");
  private lakePin=document.createElement("button");
  private pins = document.createElement("div");
  private markers: { id: string; button: HTMLButtonElement; place: ProcessPlace }[] = [];
  private root?: ChildNode | null;
  private signature = "";
  private pinKey = "";
  private lastTick = 0;
  private depth = "terms";
  private readonly freeOrientation=new FreeOrientation();
  private neutral = false;
  private presentation = false;
  private readonly presentationTools = document.createElement("section");
  private readonly presentationButton = document.createElement("button");
  private readonly advancedPlayback = document.createElement("div");
  private readonly secondary = document.createElement("div");
  private readonly locationControls = document.createElement("div");
  private readonly headerTools = document.querySelector<HTMLElement>(".headTools")!;
  private readonly headerToolPosition = document.createComment("header tools");
  private readonly locationPosition = document.createComment("location controls");
  private play?: HTMLButtonElement;
  private source?: HTMLInputElement;
  private step?: HTMLButtonElement;
  private reset?: HTMLButtonElement;
  constructor(
    private world: World,
    private obs: Observatory,
    private observation: Observation,
    private navigate: (mode: World["mode"],site?:string) => void,
  ) {
    this.nationalBoundary.name = "Deutschland · Staatsgrenze";
    this.nationalBoundary.visible = false;
    world.scene.add(this.nationalBoundary);
    document.body.classList.add("geo-experience");
    document.body.dataset.infoDepth = this.depth;
    const header = document.querySelector("header")!;
    const nav = document.createElement("div");
    nav.className = "geo-selector";
    nav.innerHTML =
      '<select id="geo-topic" aria-label="Thema oder Prozess"></select><select id="geo-place" aria-label="Raum oder Ort"></select><div class="geo-heading"><span id="geo-crumb" aria-live="polite"></span><strong id="geo-title"></strong></div>';
    header.insertBefore(nav, header.querySelector("nav"));
    this.locationControls.className = "geo-location-controls";
    nav.prepend(this.locationPosition, this.locationControls);
    this.locationControls.append(el("geo-topic"), el("geo-place"));
    this.headerTools.before(this.headerToolPosition);
    const topics = el<HTMLSelectElement>("geo-topic");
    option(topics, "", "Thema");
    const earth = groups(topics, "Erde und Platten");
    for (const [id, name] of Object.entries({
      globe: "Erde",
      global: "Globale Plattenprozesse",
      system: "Plattengrenzen, Erdbeben und Vulkane",
      inside: "Schalenschnitt",
      layers: "Innerer Aufbau",
      plates: "Plattenatlas",
      forces: "Plattenantrieb",
      research: "Forschungsatlas",
      past: "Kontinentaldrift",
      future: "Zukunftsszenarien",
    }))
      option(earth, id, name);
    const models = groups(topics, "Plattentektonik");
    for (const [id, name] of Object.entries(processes)) option(models, "process-" + id, name);
    const seismic = groups(topics, "Erdbeben");
    for(const [id,name] of Object.entries({distribution:"Globale Erdbebenverteilung",park:"Erdbebenentstehung",strike:"Bruchmechanismen",particles:"Seismische Wellen",rays:"Wellen im Erdinneren",moment:"Magnitude und Intensität",observed:"Japan · Erdbebenherde",vt:"Vulkanische Seismizität"}))
      option(seismic,"seismic-"+id,name);
    const volcanism=groups(topics,"Vulkanismus");
    for(const id of ["stratoBurst","stratoCut","arcSection","forms","stratoLand","zao","shield","cone","storage","degassing","contact"])option(volcanism,"seismic-"+id,id==="forms"?"Schild- und Schichtvulkan im Vergleich":titleFor(id));
    option(volcanism,"seismic-zaoCut","Japan · Schichtvulkan");
    const lakeTopics=groups(topics,"Maare und Seen");
    for(const id of ["maar","eifel","ulmen","mixCompare","mixing","dissolved","waterColumn","pipeCut","profiles","landCompare","lakeCompare"])option(lakeTopics,"seismic-"+id,titleFor(id));
    option(lakeTopics,"nyos-section","Nyos · Seeprofil");option(lakeTopics,"nyos-event","Nyos · limnische Eruption");option(lakeTopics,"nyos-pipe","Nyos · kontrollierte Entgasung");
    const hazard = groups(topics, "Naturgefahren und Orte");
    for (const [id, name] of Object.entries({
      events: "Erdbeben der Erde",
      quake: "Parkfield · Erdbeben",
      sea: "Tōhoku · Seebeben und Tsunami",
      volcano: "Hawaii · Vulkanismus",
      risk: "Schutzmaßnahmen",
      nyos: "Nyos-See",
      place: "Landschaften und Orte",
    }))
      option(hazard, id, name);
    topics.onchange = () => {
      const value = topics.value;
      topics.selectedIndex = 0;
      if (value) { this.closePresentationTools(); void this.topic(value); }
    };
    const list = el<HTMLSelectElement>("geo-place");
    option(list, "", "Ort");
    option(list, "*", "Alle Plattenprozesse");
    for (const space of Object.keys(regions)) {
      const group = groups(list, space);
      option(group, "space-" + space, space + " im Überblick");
      if (space === "Afrika") option(group, "country-cm", "Kamerun im Überblick");
      for (const [id, p] of Object.entries(places)) if (p.space === space) option(group, id, p.name);
    }
    const references=groups(list,"Landschaften auf der Erde");
    for(const [id,[name]] of Object.entries(viewpoints)) option(references,id,name);
    const germany = groups(list, "Europa › Deutschland");
    option(germany, "country-de", "Deutschland im Überblick");
    option(germany,"eifel","Vulkaneifel");option(germany,"ulmen","Ulmen · Ulmener Maar");
    option(germany,"towns","Ulmen und Wittlich");
    option(germany,"wittlich","Wittlich");
    for (const [id, p] of landscapes) option(germany, "local-" + id, p.name);
    list.onchange = () => {
      const value = list.value;
      list.selectedIndex = 0;
      if (value) { this.closePresentationTools(); void this.map(value); }
    };
    const visit = (target: MenuTarget) => {
      this.closePresentationTools();
      if (target.kind === "place") void this.map(target.id);
      else void this.topic(target.id);
    };
    explorationMenu(this.locationControls, topics, list, visit, () => {
      const observing = this.depth === "observe";
      const title = el("geo-title").textContent || modelTitle(this.obs,this.world);
      const id=this.obs.lessonView ?? "";
      const guidance: Record<string,string> = {
        maars:"Den Querschnitt verfolgen und einzelne Phasen der Maarbildung anhalten.",
        plumbing:"Oberfläche und idealisierten Untergrund miteinander vergleichen.",
        faults:"Die beiden Gesteinsblöcke vor und nach der Bewegung betrachten.",
        waves:"Die Ausbreitung der Welle mit der Bewegung an einem Ort vergleichen.",
        core:"Die berechneten Wellenwege vom Erdbebenherd durch die Erde verfolgen.",
        source:"Die Erdbebenquelle und die Erschütterung am jeweiligen Standort vergleichen.",
        section:"Die Lage der erfassten Erdbebenherde im Tiefenprofil betrachten.",
        magma:"Beobachten, an welcher Stelle des Modellkörpers sich das Signal verändert.",
        lakes:"Auf die dargestellten Tiefen und die Unterschiede zwischen den Schichten achten.",
        eifel:"Die Landschaft drehen und die Lage des Gewässers im Relief betrachten.",
      };
      const description = observing ? "Die Ansicht ist zur eigenständigen Beobachtung geöffnet." :
        [title, this.orient(), el("geo-model-limit").hidden ? "" : el("geo-model-limit").textContent].filter(Boolean).join(" · ");
      const actions = [];
      if (familyOf(id)==="stratovolcano") actions.push(id==="arcSection" ? "Vom Graben entlang der abtauchenden Platte zum Mantelkeil und zum Inselbogen blicken. Unter Darstellungen die Vulkanlandschaft öffnen." : "Eine Ausbruchsphase wählen oder abspielen. Schnitt und Außenansicht zeigen denselben Kegel. Unter Darstellungen zum Vulkanbogen oder zum Formenvergleich wechseln.");
      const available = (id: string) => {
        const node=el(id);
        return node.getClientRects().length > 0 && getComputedStyle(node).visibility === "visible";
      };
      if (!observing && !this.obs.study?.diagram && guidance[familyOf(id) ?? ""]) actions.push(guidance[familyOf(id)!]);
      if (this.obs.study?.diagram) actions.push("Achsen, Messzeitpunkte und Werte vergleichen.");
      else if(this.obs.atlasState?.flat) actions.push("Einen Kartenpunkt auswählen und die dort verfügbaren Daten öffnen.");
      else if(this.obs.study && !this.obs.study.controls.enableRotate) actions.push("Mit dem Mausrad den Kartenausschnitt vergrößern oder verkleinern.");
      else actions.push("Durch Ziehen den Blickwinkel ändern.");
      if (available("geo-play")) actions.push("Animation abspielen, pausieren und die Modellzeit verändern.");
      if (observing && available("geo-release")) actions.push("Mit Begriff freigeben einzelne Strukturen aufdecken.");
      if (this.world.mode === "inside" && !observing) actions.push("Schalen auswählen und ihre Eigenschaften betrachten.");
      if (this.obs.atlasState && !observing) actions.push("Unter Werkzeuge Kartenebenen wählen. Standorte und katalogisierte Erdbeben lassen sich räumlich vergleichen. Sie zeigen keine zeitgleichen Ausbrüche.");
      if (!this.obs.mode && this.world.mode==="globe") actions.push("Mit Mausrad oder zwei Fingern die Größe des Ausschnitts verändern.");
      if (!observing && available("geo-tools")) {
        const panel = el("sidebar");
        const descriptions = new Set<string>();
        for (const control of panel.querySelectorAll<HTMLElement>("button,summary,select,input")) {
          let visible=true;
          for(let node: HTMLElement|null=control;node && node!==panel;node=node.parentElement) {
            if(node.hidden || getComputedStyle(node).display==="none") { visible=false; break; }
          }
          if(!visible || control.matches(":disabled")) continue;
          const name=control.getAttribute("aria-label") || (control instanceof HTMLInputElement || control instanceof HTMLSelectElement
            ? control.labels?.[0]?.firstChild?.textContent : control.textContent);
          if(name?.trim()) descriptions.add(name.trim());
        }
        if(descriptions.size) actions.push("Unter Werkzeuge: "+Array.from(descriptions).join(", ")+".");
      }
      if(!observing && this.obs.timeState) actions.push(this.obs.timeState.model==="past" ?
        "Die Kontinentlagen sind Rekonstruktionen. Fossilfundregionen sind räumlich vereinfacht." :
        "Die künftige Lage der Kontinente hängt vom gewählten Szenario ab.");
      const variants = el<HTMLSelectElement>("geo-preset");
      const related = !observing && available("geo-preset") ? Array.from(variants.options).filter(o=>o.value).map(o=>o.text).join(", ") : "";
      const availableControls = ["geo-section","geo-return","geo-land","geo-back","geo-tools","geo-clear"].filter(key=>available(key) && !(observing && key==="geo-tools")).map(key => el(key).textContent);
      if (availableControls.length) actions.push("Erreichbare Schaltflächen: " + availableControls.join(", ") + ".");
      if (!el("geo-step").hidden && (this.presentation || !observing && available("geo-tools"))) actions.push(this.presentation ? "Einzelschritt unter Steuerung." : "Einzelschritt unter Werkzeuge.");
      return [description,actions.join(" "),related ? "Unter Darstellungen: "+related : "Weitere Themen und Orte über „Was lernen wir heute?“ öffnen."];
    });
    this.toolbar.id = "geo-dock";
    this.toolbar.innerHTML =
      '<button id="geo-back" hidden>Zurück</button><button id="geo-skip" hidden>Fahrt beenden</button><button id="geo-land" hidden>Regionales Relief</button><button id="geo-section" hidden>Schnitt öffnen</button><button id="geo-return" hidden>Auf der Erde zeigen</button><button id="geo-play" hidden>Abspielen</button><input id="geo-time" aria-label="Modellzeit" type="range" hidden><select id="geo-phase" aria-label="Ausbruchsphase" hidden></select><div id="geo-dates" aria-label="Zeitschnitte in Millionen Jahren vor heute" hidden></div><button id="geo-step" hidden>Schritt</button><button id="geo-reset" hidden>Zurücksetzen</button><select id="geo-preset" aria-label="Darstellungen" hidden></select><select id="geo-info" aria-label="Informationstiefe"><option value="observe">Beobachten</option><option value="neutral">Beobachten ohne Ort</option><option value="terms" selected>Fachbegriffe</option><option value="explain">Erklären</option></select><button id="geo-release" hidden>Begriff freigeben</button><button id="geo-clear" hidden>Freigabe löschen</button><button id="geo-tools" aria-expanded="false">Werkzeuge</button>';
    const phase=this.toolbar.querySelector<HTMLSelectElement>("#geo-phase")!;
    for(const [value,name] of eruptionPhases) phase.add(new Option(name,String(value)));
    phase.onchange=()=>this.setTime(Number(phase.value));
    const dates=this.toolbar.querySelector<HTMLElement>("#geo-dates")!;
    for(const age of [250,200,150,100,50,0]){
      const button=document.createElement("button");button.textContent=age===0?"Heute":String(age);
      button.title=age===0?"Heute":"Vor "+age+" Millionen Jahren";
      button.onclick=()=>this.setTime(-age);dates.append(button);
    }
    const reverse=document.createElement("button");reverse.textContent="←";reverse.title="Rückwärts abspielen";
    reverse.setAttribute("aria-label",reverse.title);reverse.onclick=()=>optional("g-reverse")?.click();dates.prepend(reverse);
    this.secondary.id = "geo-secondary";
    this.secondary.append(...[...this.toolbar.children].filter(node =>
      !["geo-play", "geo-time", "geo-reset","geo-dates","geo-phase"].includes(node.id)));
    this.toolbar.prepend(this.secondary);
    this.advancedPlayback.id = "geo-advanced-playback";
    this.advancedPlayback.append(this.secondary.querySelector("#geo-step")!);
    el("desk").append(this.advancedPlayback);
    this.presentationButton.id = "geo-controls";
    this.presentationButton.textContent = "Steuerung";
    this.presentationButton.setAttribute("aria-expanded", "false");
    this.presentationButton.setAttribute("aria-controls", "geo-presentation-tools");
    this.presentationButton.hidden = true;
    this.presentationButton.onclick = () => this.controlPresentation(this.presentationTools.hidden);
    this.toolbar.append(this.presentationButton);
    this.presentationTools.id = "geo-presentation-tools";
    this.presentationTools.setAttribute("aria-label", "Steuerung der Präsentation");
    this.presentationTools.hidden = true;
    el("app").append(this.toolbar, this.presentationTools);
    document.querySelector(".view")!.append(this.plateControls.element);
    this.pins.id = "geo-markers";
    this.lakePin.hidden=true;
    this.lakePin.onclick=()=>{if(this.focus.lake==="ulmen")void this.map("ulmen");else if(this.focus.lake==="nyos")void this.topic("nyos");};
    this.pins.append(this.lakePin);
    document.querySelector(".view")!.append(this.pins);
    const limit = document.createElement("div");
    limit.id = "geo-model-limit";
    limit.hidden = true;
    this.pins.after(limit);
    const legend = document.createElement("aside");
    legend.id = "geo-legend";
    legend.hidden = true;
    legend.setAttribute("aria-label", "Kartenlegende");
    const clock = document.createElement("span");
    clock.id = "geo-clock";
    clock.hidden = true;
    limit.after(legend, clock);
    for (const [id, place] of Object.entries(places)) {
      const button = document.createElement("button");
      button.dataset.place = id;
      button.hidden = true;
      button.innerHTML = "<i aria-hidden='true'></i><span></span>";
      button.lastElementChild!.textContent = place.name;
      button.onclick = () => void this.map(id);
      this.pins.append(button);
      this.markers.push({ id, place, button });
    }
    el("geo-back").onclick = () => {this.closePresentationTools();void this.back();};
    el("geo-skip").onclick = () => this.skip();
    el("geo-land").onclick = () => void this.relief();
    el("geo-section").onclick = () => {
      const p = this.currentPlace();
      if(["stratoBurst","stratoLand","stratoCut"].includes(this.obs.lessonView??"")) {this.closePresentationTools();void this.topic(this.obs.lessonView==="stratoCut"?"seismic-stratoBurst":"seismic-stratoCut",this.obs.study?.time);}
      else if(this.atVent()) void this.topic(this.atVent()==="maunaloa"?"seismic-maunaCut":"seismic-zaoCut");
      else if (p) this.openSection(p.model);
    };
    el("geo-return").onclick = () => {
      if (this.focus.boundary && this.history.at(-1)?.scene.map.research) {
        void this.back();
        return;
      }
      const s = obs.studioState;
      if (s) {
        const model = s.models[Math.max(0, s.focus)];
        const origin = this.currentPlace();
        void this.map(s.models.length > 1 && s.focus < 0 ? "*" : model === "wilson"
          ? wilsonPlaces[Math.min(8, Math.floor(s.time * 8 + 0.0001))]
          : origin && origin.model === model ? this.focus.place! : referenceFor[model]);
      } else if (obs.region?.spec) {
        const sp = obs.region.spec;
        const p = Object.entries(places).find(([, p]) =>
          sp.geology ? p.step === sp.geology.id : p.site && p.site === sp.site,
        );
        if (p) void this.map(p[0]);
        else {
          this.remember();
          this.focus = { boundary: sp.geology?.id };
          const epoch = this.epoch;
          this.awaiting = true;
          void obs.openMap("boundaries", true).then(() => {
            if (epoch !== this.epoch) return;
            this.awaiting = false;
            const dest = { lat: sp.lat, lon: sp.lon, d: 4500, tilt: 0, bearing: 0 };
            this.goal = dest;
            this.world.nav.fly(dest);
            if (sp.geology) obs.maps.selectStep(obs.maps.steps[sp.geology.id - 1]);
            obs.draw();
          });
        }
      } else void this.map("*");
    };
    el("geo-play").onclick = () => this.play?.click();
    el("geo-step").onclick = () => (this.step ? this.step.click() : this.scrub(true));
    el("geo-reset").onclick = () => (this.reset ? this.reset.click() : this.scrub(false));
    el<HTMLInputElement>("geo-time").oninput = () => this.setTime(+el<HTMLInputElement>("geo-time").value);
    el<HTMLSelectElement>("geo-info").onchange = (e) => this.setDepth((e.target as HTMLSelectElement).value);
    el("geo-release").onclick = () => {
      this.closePresentationTools();
      if (this.obs.studioState || this.obs.region || this.obs.study) document.body.toggleAttribute("data-choose-object");
      else nextLabel();
    };
    el("geo-clear").onclick = () => resetReveals();
    el<HTMLSelectElement>("geo-preset").onchange = (e) => {
      const select = e.target as HTMLSelectElement;
      const id = select.value, current = this.obs.lessonView;
      if (!id) return;
      if(id.startsWith("lesson:")){this.closePresentationTools();select.value="";void this.topic(id.slice(7));return;}
      if (id.startsWith("compare:")) {
        const field = document.querySelector<HTMLSelectElement>(".lake-evidence select");
        if (field) {
          field.value = id.slice(8);
          field.dispatchEvent(new Event("change"));
        }
        select.value = "";
        this.closePresentationTools();
        return;
      }
      if (id.startsWith("place:")) {
        select.value = "";
        this.closePresentationTools();
        void this.map(id.slice(6));
        return;
      }
      if (current) {
        const target = id.startsWith("related:") ? id.slice(8) : id;
        const gasExample = ["waterColumn","unsaturated"].includes(current) &&
          ["waterColumn","unsaturated"].includes(target);
        const sameEruption=["stratoBurst","stratoCut"].includes(current) && ["stratoBurst","stratoCut"].includes(target);
        const time = gasExample || sameEruption ? this.obs.study?.time : undefined;
        select.value = "";
        this.closePresentationTools();
        void this.topic(isView(target) ? "seismic-" + target : target, time);
        return;
      }
      if (this.world.mode === "nyos" && !this.obs.mode) {
        select.value = "";
        this.closePresentationTools();
        void this.topic(id);
        return;
      }
      const original = el<HTMLSelectElement>("studio-preset");
      if (original) {
        original.value = id;
        original.dispatchEvent(new Event("change"));
        this.closePresentationTools();
      }
    };
    el("geo-tools").onclick = () => {
      const opening = !document.body.classList.contains("geo-tools-open");
      this.closePresentationTools();
      this.drawer(opening);
    };
    obs.beforePanelNavigation=()=>{this.remember();this.focus={};};
    obs.visitStudy=(id,time)=>void this.topic("seismic-"+id,time);
    obs.visitModel = (id) => void this.topic("process-" + id);
    obs.visitPlace = (id) => void this.map(id);
    obs.visitBoundary = (step) => void this.boundary(step);
  }
  setPresentation(active: boolean) {
    if (active === this.presentation) return;
    this.presentation = active;
    this.drawer(false);
    this.signature = "";
    if (active) {
      this.secondary.append(el("geo-step"));
      this.presentationTools.append(this.locationControls, this.secondary, this.headerTools);
      this.presentationButton.hidden = false;
      this.presentationButton.focus();
    } else {
      this.controlPresentation(false);
      this.locationPosition.after(this.locationControls);
      this.advancedPlayback.append(el("geo-step"));
      this.toolbar.prepend(this.secondary);
      this.headerToolPosition.after(this.headerTools);
      this.presentationButton.hidden = true;
      el("present").focus();
    }
  }
  private controlPresentation(open: boolean) {
    this.presentationTools.hidden = !open;
    this.presentationButton.setAttribute("aria-expanded", String(open));
    if (open) {
      this.drawer(false);
      el("geo-explore").focus();
    } else if (this.presentationTools.contains(document.activeElement)) {
      this.presentationButton.focus();
    }
  }
  private closePresentationTools() {
    if (!this.presentationTools.hidden) this.controlPresentation(false);
  }
  escape() {
    if (!this.presentationTools.hidden) {
      this.controlPresentation(false);
      return true;
    }
    if (document.body.classList.contains("geo-tools-open")) {
      this.drawer(false);
      if (this.presentation) this.presentationButton.focus();
      return true;
    }
    return false;
  }
  private relatedStudy(){
    const study=this.obs.study,id=this.obs.lessonView;
    if(study&&id==="maar"&&study.time>=.19&&study.time<.55)return ["contactDetail","Kontakt vergrößern"];
    return id?connections[id]:undefined;
  }
  revealTool(id:string) {
    if(this.depth==="observe" || this.presentation) return false;
    const target=document.getElementById(id);
    if(!target) return false;
    this.drawer(true);
    target.scrollIntoView({block:"start"});
    return true;
  }
  private drawer(open: boolean) {
    document.body.classList.toggle("geo-tools-open", open);
    el("geo-tools").setAttribute("aria-expanded", String(open));
  }
  private setDepth(value: string) {
    this.neutral = value === "neutral";
    el("geo-crumb").hidden=this.neutral;
    if(this.neutral||value==="observe")el("geo-title").hidden=true;
    if (this.neutral) value = "observe";
    this.depth = value;
    this.observation.set(value === "observe");
    document.body.dataset.infoDepth = value;
    if (value === "observe") this.drawer(false);
    this.signature = "";
    this.pinKey = "";
    this.lastTick = -Infinity;
    this.update(performance.now());
  }
  beginRecall() {
    this.invalidate();
    this.restoring = true;
    const epoch = this.epoch;
    return () => this.epoch === epoch;
  }
  capture() {
    const panel={scroll:el("sidebar").scrollTop,open:document.body.classList.contains("geo-tools-open"),details:[...el("sidebar").querySelectorAll<HTMLDetailsElement>("details[open][id]")].map(node=>node.id)};
    return { panel, focus: { ...this.focus }, depth: this.neutral ? "neutral" : this.depth };
  }
  private restorePanel(panel?: Location["panel"]) {
    if (!panel?.open || this.presentation || this.depth==="observe") return;
    this.drawer(true);
    for(const node of el("sidebar").querySelectorAll<HTMLDetailsElement>("details[id]"))
      node.open=Array.isArray(panel.details) && panel.details.includes(node.id);
    if(Number.isFinite(panel.scroll)) el("sidebar").scrollTop=panel.scroll!;
  }
  restore(saved?: { focus?: MapFocus; depth?: string; panel?: Location["panel"] }) {
    this.invalidate();
    this.history = [];
    this.focus = {};
    if (saved?.focus) {
      const f = saved.focus;
      this.focus = {
        vent: f.vent === "maunaloa" || f.vent === "zaozan" ? f.vent : undefined,
        lake: f.lake === "ulmen" || f.lake === "nyos" ? f.lake : undefined,
        place: f.place && Object.hasOwn(places, f.place) ? f.place : undefined,
        space: f.space && Object.hasOwn(regions, f.space) ? f.space : undefined,
        overview: f.overview === true,
        country: f.country === "Deutschland" || f.country === "Kamerun" ? f.country : undefined,
        boundary:
          Number.isInteger(f.boundary) && f.boundary! > 0 && f.boundary! <= 5819 ? f.boundary : undefined,
      };
    }
    this.neutral = saved?.depth === "neutral";
    if (this.focus.overview && this.obs.mode === "map") {
      if (!this.withinOverview()) this.focus = {};
      this.obs.maps.boundaries.visible = !this.focus.country && !this.focus.lake;
    }
    this.depth = this.observation.active ? "observe" : saved?.depth === "explain" ? "explain" : "terms";
    document.body.dataset.infoDepth = this.depth;
    this.signature = this.pinKey = "";
    this.drawer(false);
    this.restorePanel(saved?.panel);
  }
  private remember() {
    if (!this.settled) {
      this.invalidate();
      return;
    }
    const scene = structuredClone(this.obs.snapshot());
    if (scene.study) scene.study.playing = false;
    if (scene.studio) scene.studio.playing = false;
    if (scene.time) scene.time.playing = false;
    if (scene.region) scene.region.settings.playing = false;
    this.history.push({
      scene,
      panel:this.capture().panel,
      focus: { ...this.focus },
      mode: this.world.mode,
      depth: this.neutral ? "neutral" : this.depth,
      reveals: disclosure(),
      restoreBase: scene.mode ? undefined : this.baseHistory?.(),
    });
    if (this.history.length > 24) this.history.shift();
    this.invalidate();
  }
  private currentPlace() {
    return this.focus.place ? places[this.focus.place] : undefined;
  }
  private skip() {
    const nav = this.world.nav;
    if (nav.flight) {
      const target = { ...nav.flight.to };
      nav.stop();
      nav.goal = { ...target };
      nav.pose = { ...target };
    }
    // Apply callbacks after the next rendered frame at the requested camera pose.
  }
  private async journey(id: string, after?: () => void) {
    const space = id.startsWith("space-") ? id.slice(6) : undefined,
      p = places[id];
    this.focus = { space: p?.space ?? space, place: p ? id : undefined, overview: true };
    const epoch = this.epoch;
    this.awaiting = true;
    await this.obs.openMap("boundaries", true);
    if (epoch !== this.epoch) return;
    this.awaiting = false;
    const coord = space ? regions[space] : undefined;
    const dest = {
      lat: p?.lat ?? coord?.[0] ?? 12,
      lon: p?.lon ?? coord?.[1] ?? -146,
      d: p ? 3400 : space ? 9400 : 16100,
      tilt: 0,
      bearing: 0,
    };
    this.goal = dest;
    this.world.nav.fly(dest, false, 700);
    this.flight = () => {
      if (this.epoch === epoch) after?.();
    };
    this.pinKey = "";
  }
  private async map(id: string) {
    if (!(Object.hasOwn(viewpoints,id) || Object.hasOwn(places,id) ||
      id.startsWith("space-") && Object.hasOwn(regions,id.slice(6)) ||
      id.startsWith("local-") && landscapes.has(id.slice(6)) ||
      ["*","country-cm","country-de","eifel","ulmen","towns","wittlich","globe-ulmen","globe-nyos"].includes(id)))
      throw new Error("Unbekanntes Ortsziel: " + id);
    this.remember();
    if(viewpoints[id]){
      const [,lat,lon,d]=viewpoints[id];
      this.navigate("globe");this.focus=(id==="maunaloa"||id==="zaozan")?{vent:id}:{};
      this.world.nav.fly({lat,lon,d,tilt:id==="maunaloa"||id==="zaozan"?43:0,bearing:0},false,1100);
      return;
    }
    if(id==="globe-ulmen"||id==="globe-nyos"){
      const lake=id==="globe-ulmen"?"ulmen":"nyos",epoch=this.epoch;
      this.focus={lake,overview:true};this.awaiting=true;
      await this.obs.openMap("boundaries",true);if(this.epoch!==epoch)return;
      this.awaiting=false;this.obs.maps.boundaries.visible=false;
      const site=lakeSites[lake],dest={lat:site.lat,lon:site.lon,d:1850,tilt:0,bearing:0};
      this.goal=dest;this.world.nav.fly(dest,false);this.flight=()=>{};return;
    }
    if(id==="eifel"||id==="ulmen"||id==="towns"||id==="wittlich"){
      const epoch=this.epoch;this.focus={country:"Deutschland",overview:true};this.awaiting=true;
      await this.obs.openMap("boundaries",true);if(epoch!==this.epoch)return;
      this.awaiting=false;
      const sites = {
        eifel: {lat:50.26,lon:7.02,d:560},
        ulmen: {...towns.maar,d:420},
        towns: {lat:(towns.ulmen.lat+towns.wittlich.lat)/2,lon:(towns.ulmen.lon+towns.wittlich.lon)/2,d:360},
        wittlich: {...towns.wittlich,d:300}
      };
      const dest={...sites[id],tilt:0,bearing:0};
      this.goal=dest;this.world.nav.fly(dest,false,750);
      this.flight=()=>{if(this.epoch===epoch)void this.topic("seismic-"+id,undefined,false);};return;
    }
    if (id === "country-de" || id === "country-cm") {
      const cameroon = id === "country-cm";
      this.focus = { country: cameroon ? "Kamerun" : "Deutschland", overview: true };
      const epoch = this.epoch;
      this.awaiting = true;
      await this.obs.openMap("boundaries", true);
      if (epoch !== this.epoch) return;
      this.awaiting = false;
      const dest = { lat: cameroon ? 6 : 51.1, lon: cameroon ? 12.5 : 10.3, d: 1600, tilt: 0, bearing: 0 };
      this.obs.maps.boundaries.visible = false;
      this.goal = dest;
      this.world.nav.fly(dest, false);
      this.flight = () => {};
      return;
    }
    if (id.startsWith("local-") && landscapes.has(id.slice(6))) {
      this.focus = {};
      this.navigate("place",id.slice(6));
      return;
    }
    await this.journey(id);
  }
  private openSection(id: ProcessId, save = true) {
    if (save) this.remember();
    this.focus.overview = false;
    this.goal = undefined;
    this.obs.openStudio({
      models: [id],
      playing: false,
      time: 0,
      view: "block",
      paths: subducts(id) || ["ridge", "hotspot", "wilson"].includes(id),
      vectors: true,
    });
  }
  private async relief() {
    const p = this.currentPlace();
    if (!p) return;
    this.remember();
    const epoch = this.epoch;
    this.focus.overview = false;
    if (p.site) await this.obs.openRegion(reference(p.site, "process"));
    else if (p.bathy && p.step) await this.obs.openBoundary(this.obs.maps.steps[p.step - 1], "process");
    if (this.epoch === epoch && this.obs.region) {
      this.obs.region.cameraView("overhead");
      this.obs.region.names = false;
      this.obs.draw();
    }
  }
  private async boundary(step: Step) {
    this.remember();
    const known = Object.entries(places).find(([, p]) => p.step === step[0]);
    this.focus = { place: known?.[0], space: known?.[1].space, boundary: step[0] };
    const type = classify(step);
    if (known) this.openSection(known[1].model, false);
    else if (["ridge", "rift", "transform", "oceanTransform"].includes(type))
      this.openSection(type as ProcessId, false);
    else await this.obs.openBoundary(step, "process");
  }
  private async topic(value: string, startTime?: number, recordHistory = true) {
    const baseModes = ["globe","inside","place","plates","nyos"] as const;
    const baseMode = baseModes.find(mode => mode === value);
    if (!baseMode && !["nyos-event","nyos-pipe","nyos-section","global","layers","forces","system","research","events",
      "past","future","quake","sea","volcano","risk","mechanics","wegener","fossil"].includes(value) &&
      !(value.startsWith("process-") && Object.hasOwn(processes,value.slice(8))) &&
      !(value.startsWith("seismic-") && isView(value.slice(8)))) throw new Error("Unbekanntes Themenziel: " + value);
    if (recordHistory) this.remember();
    const epoch = this.epoch;
    this.focus = {};
    if(value==="nyos-event"||value==="nyos-pipe"||value==="nyos-section"){
      this.navigate("nyos");
      const event=value==="nyos-event";
      const section=value==="nyos-section";
      const tab=document.querySelector<HTMLButtonElement>(section?"#nyos-section":event?"#nyos-event":"#nyos-protection");
      if(tab)tab.click();else this.world.showNyos(section?"section":event?"event":"protection");
      this.world.nyosLesson.dissolved=true;
      this.world.nyosLesson.air=event;
      return;
    }
    if(value.startsWith("seismic-")){
      this.awaiting=true;
      try{await this.obs.openStudy(value.slice(8),undefined,startTime);}finally{if(this.epoch===epoch)this.awaiting=false;}
      return;
    }
    if (value.startsWith("process-")) {
      const model = value.slice(8) as ProcessId;
      await this.journey(referenceFor[model], () => this.openSection(model, false));
      return;
    }
    if (value === "global") await this.journey("*");
    else if (value === "mechanics") this.obs.openStudio({ interior: true, division: "mechanics" });
    else if (value === "layers") this.obs.openStudio({ interior: true });
    else if (value === "forces") this.obs.openConcept("forces");
    else if (value === "system") await this.obs.openResearch({flat:false,layers:["bounds","quakes","volcano","trench"],magnitude:5.5,depth:750});
    else if (value === "research") {
      await this.obs.openResearch();
      if (epoch === this.epoch && !this.presentation) this.drawer(true);
    } else if (value === "wegener" || value === "fossil") {
      await this.obs.openEvidence(value === "fossil" ? "fossil" : "margin");
      if(epoch!==this.epoch) return;
      if (this.depth !== "observe") {
        this.drawer(true);
        const evidence=el<HTMLDetailsElement>("g-evidence");
        evidence.open = true;
        evidence.scrollIntoView({block:"start"});
      }
    } else if (value === "events") await this.obs.openMap();
    else if (value === "past" || value === "future") {
      if (value === "future") this.plateControls.future = "aurica";
      this.seekPlate(value === "past" ? -250 : 50);
    } else if (["quake", "sea", "volcano", "risk"].includes(value)) {
      const id = value === "sea" ? "japan" : value === "volcano" ? "hawaii" : "san";
      await this.obs.openRegion(
        reference(id, value === "volcano" ? "volcano" : value === "risk" ? "risk" : "earthquake"),
      );
      if (epoch === this.epoch && value === "sea" && this.obs.region) {
        this.obs.region.cameraView("water");
        this.obs.draw();
      }
    } else if (baseMode) this.navigate(baseMode);
  }
  private async back() {
    const item = this.history.pop();
    if (!item) return;
    this.invalidate();
    const epoch = this.epoch;
    this.restoring = true;
    this.drawer(false);
    this.focus = item.focus;
    if (!item.scene.mode) {
      if (item.restoreBase) await item.restoreBase(() => this.epoch === epoch);
      else this.navigate(item.mode);
    }
    if (epoch !== this.epoch) return;
    await this.obs.restore(item.scene);
    if (epoch !== this.epoch) return;
    this.restoring = false;
    this.setDepth(item.depth);
    if (this.depth === "observe") restoreDisclosure(item.reveals);
    this.restorePanel(item.panel);
    this.signature = "";
    this.pinKey = "";
  }
  private setTime(value: number) {
    if (this.source) {
      this.source.value = String(value);
      this.source.dispatchEvent(new Event("input"));
    } else if (this.world.mode === "nyos") {
      this.world.seekNyos(value);
    } else if (this.world.mosaic?.pair) {
      this.world.mosaic.playing = false;
      this.world.mosaic.progress = value;
      this.world.mosaic.pair.setTime(value);
    }
  }
  private scrub(step: boolean) {
    const bar = el<HTMLInputElement>("geo-time"),
      jump = this.source?.id === "g-year" ? 5 : 0.05;
    this.setTime(step ? Math.min(+bar.max, +bar.value + jump) : +bar.min);
  }
  private atVent() {
    if (this.obs.mode || this.world.mode !== "globe" || this.world.nav.flight) return;
    const p = this.world.nav.pose;
    return (["maunaloa","zaozan"] as const).find(id => {
      const [,lat,lon] = viewpoints[id];
      return p.d < 280 && Math.abs(p.lat-lat)<0.48 && Math.abs(angularDistance(p.lon,lon))<0.55;
    });
  }
  private orient() {
    const id=this.obs.lessonView;
    if(this.atVent()) return (this.atVent()==="maunaloa"?"Pazifik › Hawaii › Mauna Loa":"Asien › Japan › Zaōzan")+" · Regional";
    if(familyOf(id??"")==="stratovolcano")return "Asien › Japan › Inselbogen · idealisiertes Modell";
    if(id==="maunaCut")return "Pazifik › Hawaii › Mauna Loa · Geländeschnitt";
    if(id==="zaoCut")return "Asien › Japan › Zaōzan · Geländeschnitt";
    if(id==="forms")return "Hawaii › Mauna Loa · Japan › Zaōzan";
    if(id&&this.obs.study){
      if(["ulmen","aerial","lakeCut","eifel"].includes(id))return id==="eifel"?"Europa › Deutschland › Vulkaneifel · regionales Relief":"Europa › Deutschland › Vulkaneifel › Ulmener Maar";
      if(id==="towns")return "Europa › Deutschland › Eifel und Wittlicher Senke · Regional";
      if(id==="wittlich")return "Europa › Deutschland › Wittlicher Senke › Wittlich";
      if(["pipeCut","profiles","conductivity","inventory"].includes(id))return "Erde › Afrika › Kamerun › Nyos · Prozessdetail";
      if(id==="landCompare"||id==="lakeCompare")return "Deutschland · Ulmen ↔ Kamerun · Nyos";
      if(familyOf(id)==="section")return "Erde › Asien › Japan · regionales Tiefenprofil";
      if(id==="record")return "Erde › Japan → New Mexico · Stationsaufzeichnung";
      if(familyOf(id)==="core")return "Erde · globaler Schnitt";
      return "Erde · allgemeines Anschauungsmodell";
    }
    if(id&&atlasViews[id])return "Erde · Global · Erdbebenkatalog";
    const region = this.obs.region,
      s = this.obs.studioState;
    if (s && !s.interior && s.models.length > 1 && s.focus < 0)
      return "Erde · mehrere Raumbeispiele · idealisierte Schnitte";
    const selectedModel = s?.models[Math.max(0, s.focus)];
    if (this.focus.boundary && !this.currentPlace() && (!s || s.models.length === 1))
      return (
        "Erde · Grenzabschnitt PB2002 #" +
        this.focus.boundary +
        (s || region ? " · idealisierter Schnitt" : "")
      );

    const origin = this.currentPlace();
    const stored = s && s.models.length > 1 && origin?.model !== selectedModel ? undefined : origin;
    const p =
      (region &&
      stored &&
      !(
        (stored.step && stored.step === region.spec.geology?.id) ||
        (stored.site && stored.site === region.spec.site)
      )
        ? undefined
        : stored) ?? (s && !s.interior ? places[referenceFor[selectedModel!]] : undefined);
    const path = p
      ? "Erde › " + p.space + " › " + p.name
      : "Erde" + (this.focus.space ? " › " + this.focus.space : "");
    if (s && selectedModel === "wilson" && !s.interior) {
      const a = places[wilsonPlaces[Math.min(8, Math.floor(s.time * 8 + 0.0001))]];
      return "Erde › " + a.space + " › " + a.name + " · heutige Analogie";
    }
    if (s)
      return s.interior
        ? "Global · Struktur des Erdinneren"
        : path +
            (this.focus.boundary ? " · PB2002 #" + this.focus.boundary : "") +
            " · idealisierter Schnitt";
    if (region) {
      if (region.spec.theme === "forces" || region.spec.theme === "lithosphere")
        return "Erde · allgemeines Anschauungsmodell";
      const name = p ? path : "Erde › " + region.spec.name;
      return (
        name +
        " · " +
        (region.localActive
          ? "lokaler Ausschnitt"
          : p?.bathy || region.spec.site
            ? "regionales Relief"
            : "idealisierter Schnitt")
      );
    }
    if(this.obs.mode==="map"&&this.focus.lake){const site=lakeSites[this.focus.lake];return "Erde › "+site.region+" › "+site.name+" · Verortung";}
    if (this.obs.mode === "map" && this.world.mode === "globe" && this.focus.country && this.focus.overview)
      return this.focus.country === "Kamerun" ? "Erde › Afrika › Kamerun · National" : "Erde › Europa › Deutschland · National";
    if (this.focus.overview)
      return (
        path +
        " · " +
        (p
          ? "Regional"
          : this.focus.space
            ? isContinent(this.focus.space)
              ? "Kontinental"
              : "Großraum"
            : "Global")
      );
    if (this.obs.mode === "time")
      return (
        "Erde · Global · " + (this.obs.timeState?.model === "past" ? "Rekonstruktion" : "Zukunftsszenario")
      );
    if ((this.world.mode === "nyos" || this.world.mode === "place") && !this.onLocalTerrain())
      return "Erde · Globusansicht";
    if (this.world.mode === "nyos") return "Afrika › Kamerun › Nyos-See · Lokal";
    if (this.world.mode === "place") return "Erde › Deutschland › " + this.world.region.name + " · Lokal";
    const extent=this.freeOrientation.describe(this.world.nav.camera);
    return this.obs.atlasState ? extent+" · Forschungsatlas" : extent;
  }
  private drawMarkers() {
    const show = this.settled && this.focus.overview && this.obs.mode === "map" && !this.obs.atlasState,
      nav = this.world.nav,
      canvas = el("earth");
    const key = [
      show,
      this.focus.space,
      this.focus.lake,
      this.focus.country,
      this.depth,
      canvas.clientWidth,
      canvas.clientHeight,
      ...nav.camera.matrixWorld.elements,
    ].join("|");
    if (key === this.pinKey) return;
    this.pinKey = key;
    const site=this.focus.lake&&lakeSites[this.focus.lake];
    const lakePoint=site&&show?project(position(site.lat,site.lon,2),nav.camera,canvas.clientWidth,canvas.clientHeight):null;
    this.lakePin.hidden=!lakePoint;
    if(lakePoint&&site){
      text(this.lakePin,this.depth==="observe"?"Ort":site.name);
      this.lakePin.style.left=lakePoint.x+"px";this.lakePin.style.top=lakePoint.y+"px";
    }
    const used: { x: number; y: number }[] = [];
    for (const { place: p, id, button: b } of this.markers) {
      const point = position(p.lat, p.lon, 40),
        screen = show ? project(point, nav.camera, canvas.clientWidth, canvas.clientHeight) : null;
      const visible =
        !this.focus.country && !this.focus.lake &&
        screen &&
        point.dot(nav.camera.position) > R * R &&
        (!this.focus.space || this.focus.space === p.space) &&
        !used.some((q) => Math.abs(q.x - screen.x) < 110 && Math.abs(q.y - screen.y) < 38);
      b.hidden = !visible;
      if (!visible || !screen) continue;
      used.push(screen);
      b.style.left = screen.x + "px";
      b.style.top = screen.y + "px";
      const arrow = b.firstElementChild as HTMLElement,
        step = p.step && this.obs.maps.steps[p.step - 1];
      const named = this.depth !== "observe";
      text(
        b.lastElementChild as HTMLElement,
        named ? (nav.pose.d > 6500 ? processes[p.model] : p.name) : "Ort",
      );
      b.title = named ? p.name : "Ort";
      b.setAttribute("aria-label", b.title);
      if (step) {
        const az = (step[8] * Math.PI) / 180,
          target = position(
            p.lat + 0.1 * Math.cos(az),
            p.lon + (0.1 * Math.sin(az)) / Math.max(0.03, Math.cos((p.lat * Math.PI) / 180)),
            40,
          );
        const to = project(target, nav.camera, canvas.clientWidth, canvas.clientHeight);
        if (to) {
          arrow.style.transform = "rotate(" + Math.atan2(to.y - screen.y, to.x - screen.x) + "rad)";
        }
      }
      arrow.hidden = !step || this.depth === "observe";
      b.classList.toggle("selected", this.focus.place === id);
    }
  }
  update(now: number) {
    if (this.goal && !this.world.nav.flight && !this.matchesGoal() && !this.awaiting) {
      this.flight = undefined;
      this.goal = undefined;
      if (this.focus.country || this.focus.lake) this.obs.maps.boundaries.visible = true;
      this.focus = {};
    }
    if (!this.awaiting && !this.restoring && !this.flight && !this.world.nav.flight &&
        this.obs.mode === "map" && this.focus.overview && !this.withinOverview()) {
      if (this.focus.country || this.focus.lake) this.obs.maps.boundaries.visible = true;
      this.focus = {};
      this.goal = undefined;
    }
    if (this.flight && !this.world.nav.flight && this.world.worldDrawn && this.matchesGoal()) {
      const done = this.flight;
      this.flight = undefined;
      this.goal = undefined;
      done();
    }
    this.nationalBoundary.visible =
      this.settled && this.obs.mode === "map" && this.focus.country === "Deutschland" && !this.obs.atlasState;
    if (now - this.lastTick < 70) return;
    this.lastTick = now;
    if (this.observation.active !== (this.depth === "observe")) {
      this.neutral = false;
      this.depth = this.observation.active ? "observe" : "terms";
      document.body.dataset.infoDepth = this.depth;
    }
    this.drawMarkers();
    const side = el("sidebar"),
      r = this.obs.region;
    const state = [
      this.obs.subject,
      this.atVent(),
      this.relatedStudy()?.[0],
      this.depth,
      this.history.length,
      !!this.flight,
      !!this.world.nav.flight,
      this.focus.place,
      this.focus.space,
      this.focus.lake,
      this.focus.country,
      !!this.obs.atlasState,
      r?.ready,
      this.settled,
      r?.localStill,
      document.body.dataset.reveal,
    ].join("/");
    const staticModel = ["eifel", "ulmen", "aerial", "lakeCut", "lakeCompare","landCompare","profiles","conductivity","inventory","towns","wittlich"].includes(this.obs.lessonView ?? "");
    if (this.signature !== state || this.root !== side.firstChild) {
      this.signature = state;
      this.root = side.firstChild;
      const first = (ids: string[]) => ids.map(optional).find((b) => b && !b.disabled) ?? undefined;
      this.play = first(["g-play", "g-time-play", "nyos-play", "atlasPlay", "playProcess"]);
      this.source = first(["g-progress", "g-year"]) as unknown as HTMLInputElement | undefined;
      this.step = first(["g-step", "pair-step"]);
      this.reset = first(["g-reset", "nyos-reset"]);
      const seek = !staticModel && familyOf(this.obs.lessonView??"")!=="section" && (
        !!this.source || (!!this.play && (this.world.mode === "nyos" || !!this.world.mosaic?.pair)));
      const p = this.currentPlace(),
        s = this.obs.studioState;
      for (const [id, show] of Object.entries({
        play: !staticModel && !!this.play && familyOf(this.obs.lessonView??"")!=="section",
        step: !staticModel && (!!this.step || seek),
        time: seek,
        reset: !staticModel && (!!this.reset || seek) && familyOf(this.obs.lessonView??"")!=="section",
        back: this.history.length > 0,
        skip: !!this.world.nav.flight,
        land: !!p && (p.bathy || p.site) && this.focus.overview && this.settled,
        section: ["stratoBurst","stratoLand","stratoCut"].includes(this.obs.lessonView??"") || this.atVent() || !!p && !s && this.settled,
        return:
          (!!s && !s.interior) ||
          (!!r && r.spec.theme !== "forces" && r.spec.theme !== "lithosphere" && !this.currentPlace()),
        release:
          this.depth === "observe" &&
          (!!s || !!this.obs.study ||
            !!r ||
            this.world.mode === "inside" ||
            this.world.mode === "nyos" ||
            this.obs.mode === "time"),
        clear: this.depth === "observe" && document.body.classList.contains("show-some-labels"),
        tools: !side.hidden && this.depth !== "observe" && !(this.obs.study && (staticModel || familyOf(this.obs.lessonView ?? "")==="section")),
        preset: (this.world.mode==="nyos" && !this.obs.mode || !!el("studio-preset") || !!this.obs.lessonView) && this.depth !== "observe",
      }))
        el("geo-" + id).hidden = !show;
      const bar = el<HTMLInputElement>("geo-time");
      bar.min = this.source?.min || "0";
      bar.max = this.source?.max || "1";
      bar.step = this.source?.step || ".001";
      el<HTMLSelectElement>("geo-info").value =
        this.neutral && this.depth === "observe" ? "neutral" : this.depth;
      const src = el<HTMLSelectElement>("studio-preset"),
        preset = el<HTMLSelectElement>("geo-preset");
      if(this.obs.lessonView){
        presetOptions(preset,this.obs.lessonView,this.relatedStudy());
        if(this.obs.lessonView==="zaoCut") {
          const group=groups(preset,"Regionaler Zusammenhang");
          option(group,"related:cone","Vulkanbogen und Japangraben");
          option(group,"related:plume","Explosive Eruption im Vulkanbogen");
        }
        if(this.obs.lessonView==="lakeCompare"){
          const field=document.querySelector<HTMLSelectElement>(".lake-evidence select");
          if(field){
            const group=groups(preset,"Vergleich");
            Array.from(field.options).forEach(o=>option(group,"compare:"+o.value,o.textContent??""));
          }
        }
        if(this.obs.lessonView==="landCompare"){
          const group=groups(preset,"Orte auf der Erde");
          option(group,"place:globe-ulmen","Ulmen verorten");
          option(group,"place:globe-nyos","Nyos verorten");
        }
      }else if (src) {
        delete preset.dataset.seismic;
        delete preset.dataset.related;
        preset.replaceChildren(...Array.from(src.options, (o) => o.cloneNode(true)));
        preset.value = src.value;
      }
      const tectonic=this.obs.mode==="time" || this.world.mode==="plates"&&!this.obs.mode || this.focus.overview&&this.obs.mode==="map" || !!s&&!s.interior || this.atVent()==="zaozan" || this.obs.lessonView==="arcSection";
      if(tectonic){
        if(!src&&!this.obs.lessonView)preset.replaceChildren(new Option("Darstellungen",""));
        const group=groups(preset,"Plattentektonik");
        const current=this.obs.lessonView?"seismic-"+this.obs.lessonView
          :s?.models.length===1?"process-"+s.models[0]
          :this.obs.timeState?.scenario==="past"?"past"
          :this.world.mode==="plates"&&!this.obs.mode?"plates"
          :this.obs.mode==="map"&&this.focus.overview?"global":"";
        for(const [key,name] of Object.entries(plateLinks)) if(key!==current)option(group,"lesson:"+key,name);
        preset.hidden=this.depth==="observe";
      }
      if (this.obs.mode === "map" && this.focus.overview && !this.obs.atlasState)
        el("geo-tools").hidden = true;
    }
    text(el("geo-section"),this.obs.lessonView==="stratoCut"?"Außenansicht":"Schnitt öffnen");
    const timeline = this.obs.timeState;
    if (timeline && timeline.year === 0 && timeline.gnss) {
      void this.obs.openStationAtlas(timeline.gnss); return;
    }
    if (timeline && timeline.year === 0) { this.seekPlate(0); return; }
    this.plateControls.element.hidden = !(timeline || (!this.obs.mode && this.world.mode === "plates"));
    if (!this.plateControls.element.hidden) this.plateControls.update(timeline?.year ?? 0, timeline?.model ?? "past", timeline?.playing ?? false, timeline?.direction ?? 1, timeline?.compare ? timeline.second : undefined);
    if (!timeline && this.world.mode !== "plates") this.returnToAtlas = undefined;
    const historic=timeline?.model==="past";
    el("geo-dates").hidden=!historic;
    const phase=el<HTMLSelectElement>("geo-phase");
    phase.hidden=!["stratoLand","stratoCut","stratoBurst"].includes(this.obs.lessonView??"");
    if(!phase.hidden && phase.dataset.depth!==this.depth) {
      phase.dataset.depth=this.depth;
      Array.from(phase.options).forEach((opt,i)=>opt.text=this.depth==="observe"?"Phase "+(i+1):eruptionPhases[i][1]);
    }
    if(!phase.hidden)phase.value=String(eruptionPhases.filter(([v])=>v<=(this.obs.study?.time??0)+.001).at(-1)?.[0]??0);
    const ready = this.settled;
    const orientation = ready ? this.orient() : "Ortswechsel …";
    el("geo-crumb").dataset.settled = String(ready);
    text(el("geo-crumb"), this.depth === "observe" ? orientation.split(" · ")[0] : orientation);
    const anonymous = this.depth === "observe";
    el("geo-crumb").hidden = anonymous && this.neutral;
    const title = el("geo-title");
    title.hidden = !ready || anonymous;
    if(this.world.mode==="nyos"&&!this.obs.mode){
      const menu=el<HTMLSelectElement>("geo-preset");
      if(menu.dataset.seismic!=="nyosDetail"){menu.dataset.related="nyos:seismic-lakeCompare";menu.replaceChildren(...[["","Darstellungen"],["nyos-section","Seeprofil"],["seismic-waterColumn","Wassersäule vergrößern"],["nyos-event","Ereignis im Tal"],["nyos-pipe","Entgasung"],["seismic-pipeCut","Rohrschnitt"],["seismic-landCompare","Landschaften vergleichen"],["seismic-lakeCompare","Seen vergleichen"]].map(([id,name])=>new Option(name,id)));menu.dataset.seismic="nyosDetail";}
    }
    const globeOutsideSite = !this.obs.mode && (this.world.mode === "place" || this.world.mode === "nyos") && !this.onLocalTerrain();
    if (!title.hidden)
      text(
        title,
        this.atVent() ? viewpoints[this.atVent()!][0] : this.obs.lessonView ? titleFor(this.obs.lessonView) : this.focus.lake ? lakeSites[this.focus.lake].name+" auf der Erde" : this.focus.country === "Kamerun" ? "Kamerun in Zentralafrika" : this.nationalBoundary.visible ? "Deutschland in Mitteleuropa" : !this.obs.mode && this.world.mode==="globe" && !orientation.includes("Global") ? orientation.split(" · ")[0] : globeOutsideSite ? "Die Erde im Überblick" : modelTitle(this.obs, this.world),
      );
    for (const [id, value] of [
      ["geo-clock", !staticModel && (ready || !!this.obs.timeState?.displayedTime) && (!anonymous || historic) && !globeOutsideSite ? timeCaption(this.obs, this.world, this.depth==="explain") : ""],
      [
        "geo-legend",
        ready && !anonymous
          ? historic?"Hell · Kontinentalbereiche mit Schelf   |   Blau · Ozean   |   Gold · rekonstruierte Plattengrenzen":timeline && timeline.showBoundaries?"Türkis · modellierte Rücken   |   Orange · modellierte Subduktionsfronten":this.nationalBoundary.visible
            ? "Helle Linie · Staatsgrenze Deutschlands, generalisiert"
            : mapLegend(this.obs, this.world)
          : "",
      ],
    ]) {
      const field = el(id);
      field.hidden = !value;
      const atlas=this.obs.atlasState;
      if(value&&id==="geo-legend"&&this.obs.lessonView&&atlas&&atlas.layers.every(k=>["bounds","quakes","depth","magnitude","volcano","trench"].includes(k))&&(!atlas.base||atlas.base==="earth"))seismicLegend(field,atlas);
      else if(value && id==="geo-legend" && atlas) atlasLegendRows(field,value);
      else if(value){delete field.dataset.keys;text(field,value);}
    }
    const note = el("geo-model-limit");
    const id=this.obs.lessonView;
    const seismicLimit=id && this.obs.study ? (studySources[id] ?? (familyOf(id)==="stratovolcano"?"Japanischer Inselbogen · idealisierte Geometrie · beschleunigte Modellzeit":id==="record"?"Originalmessung · EarthScope / IU · keine Modellkurve":familyOf(id)==="section"?"ComCat · M ≥ 4,5 · 2019–2023 · Profilprojektion · Tiefe 1,33-fach überhöht":familyOf(id)==="core"?"IASP91 · berechnete Laufwege · Quelle in 15 km Tiefe":familyOf(id)==="magma"?"Möglicher Modellverlauf · Ursache und Eruptionszeitpunkt bleiben offen":"Anschauungsmodell · Bewegung didaktisch überhöht")):"";
    const limit = (historic ? "Kontinentalbereiche mit Schelf · keine damaligen Küstenlinien. Modellgrenzen im nächstliegenden 5-Mio.-Jahre-Zeitschnitt." : timeline ? "Mögliches Zukunftsszenario · Kontinentalblöcke mit Schelf. Nur im Modell angegebene Grenzen sind dargestellt." : "") || (id&&r?.ruptureAnalysis&&r.spec.theme==="earthquake" ? "Schematisches Ereignis · Versatz überhöht" : "") || seismicLimit ||
      (this.focus.overview && !this.focus.country && !this.focus.lake && this.obs.mode === "map" && !this.obs.atlasState
        ? "Heute gleichzeitig · Pfeile: relative Bewegungsrichtung nach PB2002 · unterschiedliche natürliche Geschwindigkeiten"
        : this.obs.atlasState?.layers.some((k) => k === "age" || k === "magnetic")
          ? "Ozeanbodenalter und Magnetik · globales 1°-Raster · räumliche Auflösung bleibt beim Zoomen gleich"
          : this.obs.studioState?.models.includes("hotspot")
            ? "Modellannahme · Lage und Tiefe der langlebigen Quelle sind nur indirekt erschlossen."
            : this.obs.studioState && this.obs.studioState.models.length > 1
              ? "Gemeinsame Modellphase · natürliche Prozessdauern unterscheiden sich."
              : "");
    note.hidden = !ready || !limit || this.depth === "observe";
    if (!note.hidden) text(note, limit);
    if (this.play) {
      const paused = !/Pause|Anhalten/.test(this.play.textContent || "");
      text(el("geo-play"), paused ? "Abspielen" : "Pause");
    }
    const bar = el<HTMLInputElement>("geo-time");
    if (!bar.hidden && bar !== document.activeElement) {
      const value =
        this.source?.value ??
        String(
          this.world.mode === "nyos" ? this.world.nyosLesson.progress : (this.world.mosaic?.progress ?? 0),
        );
      if (bar.value !== value) bar.value = value;
    }
  }
}

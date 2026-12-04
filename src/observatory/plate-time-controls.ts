import { scenarios, type Scenario } from "./time";

export type Future = Exclude<Scenario, "past">;
export class PlateTimeControls {
  readonly element = document.createElement("section");
  private range = document.createElement("input");
  private slice = document.createElement("select");
  private scenario = document.createElement("select");
  private forward = document.createElement("button");
  private reverse = document.createElement("button");
  private clock = document.createElement("output");
  private lastEnd = 0;
  future: Future = "aurica";

  constructor(seek: (year: number, direction?: number, focus?: boolean) => void, pause: () => void) {
    this.element.id = "plate-timeline";
    this.element.hidden = true;
    this.element.setAttribute("aria-label", "Zeitstrahl der Erdplatten");
    this.clock.id = "plate-clock";
    this.range.id = "plate-age";
    this.range.type = "range";
    this.range.min = "-250";
    this.range.step = "1";
    this.range.setAttribute("aria-label", "Modellzeit in Millionen Jahren relativ zu heute");
    this.range.oninput = () => seek(Number(this.range.value), undefined, false);
    this.slice.id = "plate-slice";
    this.slice.setAttribute("aria-label", "Zeitschnitt wählen");
    this.slice.onchange = () => seek(Number(this.slice.value));
    this.scenario.id = "plate-scenario";
    this.scenario.setAttribute("aria-label", "Mögliches Zukunftsszenario wählen");
    this.scenario.add(new Option("Zukunftsszenario …", ""));
    for (const [id, model] of Object.entries(scenarios)) {
      if (id !== "past") this.scenario.add(new Option(model.label, id));
    }
    this.scenario.onchange = () => {
      if (!this.scenario.value) return;
      this.future = this.scenario.value as Future;
      const current = Number(this.range.value);
      seek(Math.min(scenarios[this.future].end, current > 0 ? current : 50));
    };
    const today = document.createElement("button");
    today.textContent = "Heute";
    today.id = "plate-today";
    today.onclick = () => seek(0);
    for (const [button, direction] of [[this.reverse, -1], [this.forward, 1]] as const) {
      button.id = direction > 0 ? "plate-forward" : "plate-reverse";
      button.onclick = () => {
        if (button.dataset.active === "true") pause();
        else seek(Number(this.range.value), direction);
      };
    }
    this.element.append(this.clock, this.reverse, this.range, this.forward, today, this.slice, this.scenario);
  }
  update(year: number, model: Scenario, playing: boolean, direction: number, comparison?: Scenario) {
    if (model !== "past") this.future = model;
    const end = Math.min(scenarios[this.future].end, comparison ? scenarios[comparison].end : Infinity);
    if (end !== this.lastEnd) {
      this.range.max = String(end);
      this.slice.replaceChildren(new Option("Zeitschnitt …", ""));
      for (let y = -250; y <= end; y += 50) {
        this.slice.add(new Option(y === -250 ? "Pangäa · −250" : y === 0 ? "Heute" : (y > 0 ? "+" : "−") + Math.abs(y) + " Mio. J.", String(y)));
      }
      this.lastEnd = end;
    }
    this.range.value = String(Math.round(year));
    this.slice.value = Number.isInteger(year) && year % 50 === 0 ? String(year) : "";
    this.scenario.value = year > 0 ? this.future : "";
    const caption = year === 0 ? "Heute" : (year < 0 ? "Vor " : "In ") + Math.max(1,Math.round(Math.abs(year))) + " Mio. Jahren";
    this.clock.value = caption;
    this.range.setAttribute("aria-valuetext", caption);
    for (const [b, d] of [[this.reverse,-1],[this.forward,1]] as const) {
      const active = playing && direction === d;
      b.dataset.active = String(active);
      b.textContent = active ? "Ⅱ" : d > 0 ? "▷" : "◁";
      b.title = active ? "Pause" : d > 0 ? "Vorwärts abspielen" : "Rückwärts abspielen";
      b.setAttribute("aria-label", b.title);
      b.disabled = !active && (d < 0 ? year <= -250 : year >= end);
    }
  }
}

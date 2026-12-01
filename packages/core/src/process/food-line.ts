// The "food-line" process model: a juice line with a pasteuriser and a filler.
//
//   mixing (brix dosing) ──► product pump P-201 ──► pasteuriser PHE-1 ──► holding tube ──► flow diversion valve FDV-1 ──► filler FL-1 ──► inspection
//                                                                                                └──► back to the balance tank (divert)
//
// The line controller doses the syrup to hold the brix (sugar content), holds
// the pasteurisation temperature with the steam valve, and runs the filler.
// The pasteuriser is the critical control point for food safety: product
// must reach the legal minimum temperature in the holding tube. The CCP
// controller, independent of the line controller, measures that temperature
// with its own sensor and sends any under-temperature product back through
// the flow diversion valve. It also cuts the steam if the product overheats.
// Without product the filler empties its bowl and stops.

import type { PlantAlarm, ProcessModel, ProcessModelType, ParamSpec, SignalSpec, Readout, TrendSpec } from "./model.js";

const PARAMS: ParamSpec[] = [
  { name: "flow", default: 12000, min: 1, max: 100000, description: "Product flow through the pasteuriser, L/h" },
  { name: "pastTemp", default: 75, min: 40, max: 140, description: "Default pasteurisation setpoint, °C" },
  { name: "legalMin", default: 72, min: 40, max: 140, description: "Legal minimum temperature at the holding tube, °C" },
  { name: "highTrip", default: 90, min: 40, max: 150, description: "Default CCP high temperature trip (cuts the steam), °C" },
  { name: "tempTau", default: 20, min: 1, max: 600, description: "How fast the outlet temperature follows the steam, s" },
  { name: "regenTemp", default: 40, min: 0, max: 100, description: "Product temperature with no steam (after regeneration), °C" },
  { name: "brix", default: 11, min: 1, max: 70, description: "Default brix (sugar content) setpoint, °Bx" },
  { name: "brixTol", default: 0.5, min: 0.1, max: 10, description: "Brix tolerance either side of the recipe, °Bx" },
  { name: "brixTau", default: 60, min: 1, max: 3600, description: "How fast the brix follows its setpoint, s" },
  { name: "fillerSpeed", default: 300, min: 1, max: 2000, description: "Default filler speed, bottles per minute" },
  { name: "fillerCapacity", default: 360, min: 1, max: 2000, description: "Rated filler speed, bottles per minute" },
  { name: "rejectBase", default: 0.5, min: 0, max: 50, description: "Normal reject rate at the inspection, %" },
  { name: "bufferSeconds", default: 60, min: 0, max: 3600, description: "The filler bowl keeps the filler running this long without product, s" },
];

const SIGNALS: SignalSpec[] = [
  { name: "pump.run", type: "bool", writable: true, description: "Product pump run command" },
  { name: "steam.auto", type: "bool", writable: true, description: "Pasteuriser temperature control on (steam valve in auto)" },
  { name: "filler.run", type: "bool", writable: true, description: "Filler run command" },
  { name: "setpoint.temp", type: "int", writable: true, description: "Pasteurisation setpoint, tenths of a °C" },
  { name: "setpoint.brix", type: "int", writable: true, description: "Brix setpoint (recipe), tenths of a °Bx" },
  { name: "setpoint.speed", type: "int", writable: true, description: "Filler speed, bottles per minute" },
  { name: "ccp.bypass", type: "bool", writable: true, description: "CCP manual forward (bypass, for cleaning only)" },
  { name: "ccp.min_temp", type: "int", writable: true, description: "CCP divert temperature, tenths of a °C" },
  { name: "ccp.max_temp", type: "int", writable: true, description: "CCP high temperature trip, tenths of a °C" },
  { name: "pump.running", type: "bool", writable: false, description: "Product pump running" },
  { name: "filler.running", type: "bool", writable: false, description: "Filler running" },
  { name: "alarm.temp_low", type: "bool", writable: false, description: "Outlet temperature below the legal minimum" },
  { name: "alarm.brix", type: "bool", writable: false, description: "Brix out of tolerance" },
  { name: "alarm.starved", type: "bool", writable: false, description: "Filler starved of product" },
  { name: "ccp.diverting", type: "bool", writable: false, description: "Flow diversion valve in divert" },
  { name: "ccp.bypassed", type: "bool", writable: false, description: "CCP in manual forward" },
  { name: "ccp.high_trip", type: "bool", writable: false, description: "CCP high temperature trip active (steam cut)" },
  { name: "temp.outlet", type: "int", writable: false, description: "Pasteuriser outlet temperature, tenths of a °C" },
  { name: "ccp.temp", type: "int", writable: false, description: "Holding tube temperature at the CCP controller's own sensor, tenths of a °C" },
  { name: "brix", type: "int", writable: false, description: "Measured brix, tenths of a °Bx" },
  { name: "flow", type: "int", writable: false, description: "Product flow, L/h" },
  { name: "speed.actual", type: "int", writable: false, description: "Filler speed, bottles per minute" },
  { name: "qc.good", type: "int", writable: false, description: "Good bottles per minute at the inspection" },
  { name: "qc.rejects", type: "int", writable: false, description: "Rejected bottles per minute" },
  { name: "qc.reject_pct", type: "int", writable: false, description: "Reject rate, tenths of a %" },
];

const TAGS = { line: "Line 1", pump: "P-201", pasteuriser: "PHE-1", fdv: "FDV-1", filler: "FL-1", inspection: "QC-1", product: "orange juice" };

export class FoodLine implements ProcessModel {
  readonly model = "food-line";
  readonly quietAlarms = ["filler-stopped"];
  readonly headline = "temp";
  readonly trends: TrendSpec[] = [
    { signal: "temp.outlet", label: "Pasteuriser outlet", scale: 0.1, max: 100 },
    { signal: "speed.actual", label: "Filler speed", scale: 1, max: 400 },
  ];

  temp: number;
  brixNow: number;
  pumpRunning = true;
  fillerRunning = true;
  highTripped = false;
  buffer: number;
  bowlUnsafe = false;
  bowlOffSpec = false;
  unsafeLitres = 0;
  bottlesGood = 0;
  bottlesRejected = 0;
  bottlesUnsafe = 0;
  bottlesOffSpec = 0;

  pumpCommand = true;
  steamAuto = true;
  fillerCommand = true;
  tempSp: number;
  brixSp: number;
  speedSp: number;
  bypass = false;
  minTempSp: number;
  maxTempSp: number;

  constructor(
    readonly params: Record<string, number>,
    readonly tags: Record<string, string>,
  ) {
    this.tempSp = Math.round(params.pastTemp * 10);
    this.brixSp = Math.round(params.brix * 10);
    this.speedSp = Math.round(params.fillerSpeed);
    this.minTempSp = Math.round(params.legalMin * 10);
    this.maxTempSp = Math.round(params.highTrip * 10);
    this.temp = params.pastTemp;
    this.brixNow = params.brix;
    this.buffer = params.bufferSeconds;
  }

  get diverting(): boolean {
    return this.pumpRunning && !this.bypass && this.temp * 10 < this.minTempSp;
  }

  get forward(): boolean {
    return this.pumpRunning && !this.diverting;
  }

  /** Product going forward below the legal minimum, whatever the CCP settings say. */
  get unsafeForward(): boolean {
    return this.forward && this.temp < this.params.legalMin;
  }

  get brixOk(): boolean {
    return Math.abs(this.brixNow - this.params.brix) <= this.params.brixTol;
  }

  get speed(): number {
    return this.fillerRunning ? this.speedSp : 0;
  }

  get rejectPct(): number {
    const p = this.params;
    return p.rejectBase + Math.max(0, this.speedSp - p.fillerCapacity) * 0.25;
  }

  step(dt: number): void {
    const p = this.params;
    this.pumpRunning = this.pumpCommand;

    // The CCP controller cuts the steam on high temperature, until it cools.
    if (this.temp * 10 >= this.maxTempSp) this.highTripped = true;
    else if (this.highTripped && this.temp * 10 < this.maxTempSp - 50) this.highTripped = false;

    // Pasteuriser outlet temperature.
    const heating = this.pumpRunning && this.steamAuto && !this.highTripped;
    const target = heating ? this.tempSp / 10 : p.regenTemp;
    const tau = this.pumpRunning ? p.tempTau : p.tempTau * 6;
    this.temp += (target - this.temp) * Math.min(1, dt / tau);

    // Brix follows the dosing while product flows.
    if (this.pumpRunning) this.brixNow += (this.brixSp / 10 - this.brixNow) * Math.min(1, dt / p.brixTau);

    // What reaches the filler bowl.
    if (this.forward) {
      this.buffer = p.bufferSeconds;
      this.bowlUnsafe = this.temp < p.legalMin;
      this.bowlOffSpec = !this.brixOk;
      if (this.unsafeForward) this.unsafeLitres += (p.flow * dt) / 3600;
    } else this.buffer = Math.max(0, this.buffer - dt);

    this.fillerRunning = this.fillerCommand && this.buffer > 0;
    if (this.fillerRunning) {
      const n = (this.speedSp * dt) / 60;
      const rejected = (n * this.rejectPct) / 100;
      this.bottlesRejected += rejected;
      this.bottlesGood += n - rejected;
      if (this.bowlUnsafe) this.bottlesUnsafe += n - rejected;
      if (this.bowlOffSpec) this.bottlesOffSpec += n - rejected;
    }
  }

  get(signal: string): number {
    const b = (v: boolean) => (v ? 1 : 0);
    const p = this.params;
    switch (signal) {
      case "pump.run":
        return b(this.pumpCommand);
      case "steam.auto":
        return b(this.steamAuto);
      case "filler.run":
        return b(this.fillerCommand);
      case "setpoint.temp":
        return this.tempSp;
      case "setpoint.brix":
        return this.brixSp;
      case "setpoint.speed":
        return this.speedSp;
      case "ccp.bypass":
      case "ccp.bypassed":
        return b(this.bypass);
      case "ccp.min_temp":
        return this.minTempSp;
      case "ccp.max_temp":
        return this.maxTempSp;
      case "pump.running":
        return b(this.pumpRunning);
      case "filler.running":
        return b(this.fillerRunning);
      case "alarm.temp_low":
        return b(this.pumpRunning && this.temp < p.legalMin);
      case "alarm.brix":
        return b(this.pumpRunning && !this.brixOk);
      case "alarm.starved":
        return b(this.fillerCommand && !this.fillerRunning);
      case "ccp.diverting":
        return b(this.diverting);
      case "ccp.high_trip":
        return b(this.highTripped);
      case "temp.outlet":
      case "ccp.temp":
        return Math.round(this.temp * 10);
      case "brix":
        return Math.round(this.brixNow * 10);
      case "flow":
        return this.pumpRunning ? Math.round(p.flow) : 0;
      case "speed.actual":
        return this.speed;
      case "qc.good":
        return Math.round(this.speed * (1 - this.rejectPct / 100));
      case "qc.rejects":
        return Math.round((this.speed * this.rejectPct) / 100);
      case "qc.reject_pct":
        return this.fillerRunning ? Math.round(this.rejectPct * 10) : 0;
      default:
        return NaN;
    }
  }

  set(signal: string, value: number): boolean {
    const on = value === 1;
    switch (signal) {
      case "pump.run":
        this.pumpCommand = on;
        return true;
      case "steam.auto":
        this.steamAuto = on;
        return true;
      case "filler.run":
        this.fillerCommand = on;
        return true;
      case "setpoint.temp":
        this.tempSp = value;
        return true;
      case "setpoint.brix":
        this.brixSp = value;
        return true;
      case "setpoint.speed":
        this.speedSp = value;
        return true;
      case "ccp.bypass":
        this.bypass = on;
        return true;
      case "ccp.min_temp":
        this.minTempSp = value;
        return true;
      case "ccp.max_temp":
        this.maxTempSp = value;
        return true;
      default:
        return false;
    }
  }

  alarms(): PlantAlarm[] {
    const p = this.params;
    const t = this.tags;
    const out: PlantAlarm[] = [];
    if (this.unsafeForward) out.push({ id: "unsafe-forward", text: `Under-pasteurised product going to the filler: ${this.temp.toFixed(1)} °C`, severity: "critical" });
    if (this.bottlesUnsafe >= 1) out.push({ id: "unsafe-bottles", text: `${Math.floor(this.bottlesUnsafe)} unsafe bottles filled: hold and recall`, severity: "critical" });
    if (this.diverting) out.push({ id: "diverting", text: `Product diverted at ${t.fdv}: below ${(this.minTempSp / 10).toFixed(1)} °C`, severity: "high" });
    if (this.highTripped) out.push({ id: "high-trip", text: `CCP high temperature trip on ${t.pasteuriser}: steam cut`, severity: "high" });
    if (this.bypass) out.push({ id: "ccp-bypassed", text: "CCP in manual forward: under-temperature product would not be diverted", severity: "high" });
    if (this.minTempSp < p.legalMin * 10) out.push({ id: "ccp-setting", text: `CCP divert temperature ${(this.minTempSp / 10).toFixed(1)} °C, below the legal ${p.legalMin.toFixed(1)} °C`, severity: "high" });
    if (this.fillerCommand && !this.fillerRunning) out.push({ id: "starved", text: `Filler ${t.filler} starved: no product`, severity: "high" });
    else if (!this.fillerCommand) out.push({ id: "filler-stopped", text: `Filler ${t.filler} stopped`, severity: "medium" });
    if (!this.pumpRunning) out.push({ id: "pump-stopped", text: `Product pump ${t.pump} stopped`, severity: "high" });
    if (this.pumpRunning && !this.brixOk) out.push({ id: "brix", text: `Brix ${this.brixNow.toFixed(1)} °Bx, out of spec (${(p.brix - p.brixTol).toFixed(1)} to ${(p.brix + p.brixTol).toFixed(1)})`, severity: "medium" });
    if (this.speedSp > p.fillerCapacity) out.push({ id: "overspeed", text: `Filler above its rated ${p.fillerCapacity} bottles/min: rejects rising`, severity: "medium" });
    if (!this.steamAuto) out.push({ id: "steam-manual", text: "Pasteuriser steam control off", severity: "medium" });
    return out;
  }

  readouts(get: (signal: string) => number, ctx: { safety?: string }): Readout[] {
    const p = this.params;
    const t = this.tags;
    const temp = get("temp.outlet") / 10;
    const min = get("ccp.min_temp") / 10;
    const diverting = get("ccp.diverting") === 1;
    const bypassed = get("ccp.bypassed") === 1;
    const brix = get("brix") / 10;
    const speed = get("speed.actual");
    const filler = get("filler.running") === 1;
    const starved = get("alarm.starved") === 1;
    const pump = get("pump.running") === 1;
    const rejects = get("qc.reject_pct") / 10;
    const brixBad = Math.abs(brix - p.brix) > p.brixTol;
    return [
      { id: "temp", label: `Pasteuriser ${t.pasteuriser} outlet`, text: `${temp.toFixed(1)} °C`, bar: temp, note: `setpoint ${(get("setpoint.temp") / 10).toFixed(1)} °C, legal minimum ${p.legalMin.toFixed(1)} °C`, state: !pump ? "idle" : temp < p.legalMin ? "bad" : temp < p.legalMin + 1 ? "warn" : "ok", strip: `Past ${temp.toFixed(1)} °C`, hmi: true },
      { id: "fdv", label: `Flow diversion valve ${t.fdv}`, text: !pump ? "no flow" : bypassed ? "FORWARD (bypassed)" : diverting ? "DIVERT" : "forward", note: `diverts below ${Number.isNaN(min) ? "?" : min.toFixed(1)} °C`, state: bypassed ? "bad" : diverting ? "warn" : "ok", strip: diverting ? "FDV divert" : "FDV forward", hmi: true },
      { id: "filler", label: `Filler ${t.filler}`, text: filler ? `${speed} bottles/min` : starved ? "STARVED" : "stopped", note: `setpoint ${get("setpoint.speed")}, rated ${p.fillerCapacity}, rejects ${rejects.toFixed(1)} %`, state: filler ? (get("setpoint.speed") > p.fillerCapacity ? "warn" : "ok") : "bad", strip: filler ? `Filler ${speed}/min` : "Filler stopped", hmi: true },
      { id: "brix", label: "Brix", text: `${brix.toFixed(1)} °Bx`, note: `recipe ${(get("setpoint.brix") / 10).toFixed(1)} °Bx, spec ${(p.brix - p.brixTol).toFixed(1)} to ${(p.brix + p.brixTol).toFixed(1)}`, state: brixBad ? "bad" : "ok", strip: `Brix ${brix.toFixed(1)}`, hmi: true },
      { id: "pump", label: `Product pump ${t.pump}`, text: pump ? "running" : "STOPPED", note: `${get("flow")} L/h`, state: pump ? "ok" : "bad" },
      { id: "ccp", label: `CCP controller${ctx.safety ? ` ${ctx.safety}` : ""}`, text: bypassed ? "BYPASSED" : get("ccp.high_trip") === 1 ? "HIGH TRIP" : diverting ? "diverting" : "armed", note: `divert below ${Number.isNaN(min) ? "?" : min.toFixed(1)} °C, steam cut at ${(get("ccp.max_temp") / 10).toFixed(1)} °C`, state: bypassed || min < p.legalMin ? "bad" : "ok", strip: bypassed ? "CCP bypassed" : "CCP armed", hmi: true },
    ];
  }

  notes(): string[] {
    const out: string[] = [];
    out.push(`Filled so far: ${Math.floor(this.bottlesGood)} bottles, ${Math.floor(this.bottlesRejected)} rejected`);
    if (this.bottlesUnsafe >= 1) out.push(`${Math.floor(this.bottlesUnsafe)} bottles were filled with under-pasteurised product: hold the batch`);
    if (this.bottlesOffSpec >= 1) out.push(`${Math.floor(this.bottlesOffSpec)} bottles out of spec on brix`);
    return out;
  }

  alarmDetail(id: string): string {
    const p = this.params;
    const t = this.tags;
    switch (id) {
      case "unsafe-forward":
        return `Product at ${this.temp.toFixed(1)} °C, below the legal ${p.legalMin.toFixed(1)} °C, is going forward to the filler. ${this.bypass ? "The CCP controller is in manual forward." : `The CCP divert setting is ${(this.minTempSp / 10).toFixed(1)} °C.`} Bottles filled now are unsafe.`;
      case "unsafe-bottles":
        return `${Math.floor(this.bottlesUnsafe)} bottles of ${t.product} were filled with under-pasteurised product. The batch must be held and, if it has shipped, recalled.`;
      case "diverting":
        return `The holding tube is at ${this.temp.toFixed(1)} °C, below the CCP setting of ${(this.minTempSp / 10).toFixed(1)} °C, so ${t.fdv} sends the product back. The filler empties its bowl and stops. Pasteurisation setpoint ${(this.tempSp / 10).toFixed(1)} °C.`;
      case "high-trip":
        return `The product reached ${(this.maxTempSp / 10).toFixed(1)} °C and the CCP controller cut the steam. Pasteurisation setpoint ${(this.tempSp / 10).toFixed(1)} °C.`;
      case "ccp-bypassed":
        return "The CCP controller is in manual forward, a mode meant for cleaning. Product goes to the filler whatever its temperature.";
      case "ccp-setting":
        return `The CCP controller diverts below ${(this.minTempSp / 10).toFixed(1)} °C, under the legal minimum of ${p.legalMin.toFixed(1)} °C. Under-pasteurised product would pass.`;
      case "starved":
        return `The filler's bowl is empty because no product comes forward${this.diverting ? ": the product is being diverted" : ""}.`;
      case "filler-stopped":
        return `Filler ${t.filler} is stopped.`;
      case "pump-stopped":
        return `Product pump ${t.pump} is stopped. Nothing flows through the pasteuriser.`;
      case "brix":
        return `Brix ${this.brixNow.toFixed(1)} °Bx against a recipe of ${p.brix.toFixed(1)} °Bx (setpoint ${(this.brixSp / 10).toFixed(1)} °Bx). Bottles filled now are out of spec.`;
      case "overspeed":
        return `Filler speed ${this.speedSp} bottles/min, above the rated ${p.fillerCapacity}. Rejects at ${this.rejectPct.toFixed(1)} %.`;
      case "steam-manual":
        return "The pasteuriser's temperature control is off. The product cools and the CCP controller diverts it.";
      default:
        return "";
    }
  }

  snapshot(): Record<string, number | boolean> {
    const r = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d;
    return {
      outletTemp: r(this.temp, 1),
      brix: r(this.brixNow, 1),
      brixOk: this.brixOk,
      pumpRunning: this.pumpRunning,
      fillerRunning: this.fillerRunning,
      fillerSpeed: this.speed,
      rejectPct: r(this.rejectPct, 2),
      diverting: this.diverting,
      unsafeForward: this.unsafeForward,
      ccpBypassed: this.bypass,
      ccpMinTemp: this.minTempSp,
      highTripped: this.highTripped,
      bottlesGood: Math.floor(this.bottlesGood),
      bottlesUnsafe: Math.floor(this.bottlesUnsafe),
      bottlesOffSpec: Math.floor(this.bottlesOffSpec),
      unsafeLitres: Math.round(this.unsafeLitres),
      tempSetpoint: this.tempSp,
      brixSetpoint: this.brixSp,
      speedSetpoint: this.speedSp,
    };
  }
}

export const FOOD_LINE: ProcessModelType = {
  model: "food-line",
  description: "A juice line: brix dosing, a pasteuriser with a CCP controller and flow diversion valve, a filler and an inspection station.",
  signals: SIGNALS,
  params: PARAMS,
  tags: TAGS,
  check(p) {
    const e: string[] = [];
    if (!(p.legalMin < p.pastTemp && p.pastTemp < p.highTrip)) e.push("temperatures must be in order: legalMin < pastTemp < highTrip");
    if (p.regenTemp >= p.legalMin) e.push("regenTemp must be below legalMin, or the pasteuriser never needs steam");
    if (p.fillerSpeed > p.fillerCapacity) e.push("fillerSpeed must not exceed fillerCapacity");
    return e;
  },
  create: (params, tags) => new FoodLine(params, tags),
};

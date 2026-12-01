// The "desal-ro" process model: one seawater reverse osmosis train.
//
//   sea ──► intake pump SWP-1 ──► filters ──► high-pressure pump HPP-1 ──► RO membranes ──► permeate ──► product tank ──► city
//                                                                              └──► brine to the outfall
//
// The RO train controller holds the recovery (the share of seawater that
// comes out as fresh water) on its setpoint by trimming the brine valve.
// More recovery means more water, a higher feed pressure and saltier
// permeate. The water quality analyser measures the permeate conductivity,
// and the controller diverts off-spec permeate to drain. The safety system
// trips the high-pressure pump on high pressure, before the membranes burst.
// The high-pressure pump also trips if the intake stops (no suction).

import type { PlantAlarm, ProcessModel, ProcessModelType, ParamSpec, SignalSpec, Readout, TrendSpec } from "./model.js";

const PARAMS: ParamSpec[] = [
  { name: "feedFlow", default: 1000, min: 1, max: 100000, description: "Seawater flow through the train, m³/h" },
  { name: "recovery", default: 45, min: 10, max: 70, description: "Default recovery setpoint, %" },
  { name: "nominalPressure", default: 60, min: 5, max: 120, description: "Feed pressure at the default recovery, bar" },
  { name: "pressurePerPercent", default: 1.4, min: 0.1, max: 10, description: "Feed pressure rise per percent of recovery, bar" },
  { name: "pressureTau", default: 60, min: 1, max: 600, description: "How fast the feed pressure follows the recovery, s" },
  { name: "highPressure", default: 70, min: 5, max: 120, description: "High pressure alarm, bar" },
  { name: "tripPressure", default: 78, min: 5, max: 120, description: "Default safety trip setting, bar" },
  { name: "membraneMax", default: 83, min: 5, max: 150, description: "Membranes are damaged above this pressure, bar" },
  { name: "permeateCond", default: 350, min: 1, max: 5000, description: "Permeate conductivity at the default recovery, µS/cm" },
  { name: "condPerPercent", default: 8, min: 0, max: 50, description: "Conductivity rise per percent of recovery, % of the default" },
  { name: "condLimit", default: 500, min: 1, max: 5000, description: "Default product water limit; above it the permeate is diverted, µS/cm" },
  { name: "damagedCond", default: 4000, min: 1, max: 50000, description: "Permeate conductivity with damaged membranes, µS/cm" },
  { name: "demand", default: 400, min: 1, max: 100000, description: "City demand drawn from the product tank, m³/h" },
  { name: "tankMinutes", default: 60, min: 1, max: 6000, description: "Product tank size, minutes of demand" },
  { name: "tankStart", default: 60, min: 0, max: 100, description: "Product tank level at the start, %" },
  { name: "lowLevel", default: 20, min: 0, max: 100, description: "Product tank low alarm, %" },
  { name: "suctionTrip", default: 5, min: 1, max: 600, description: "The high-pressure pump trips this long after the intake stops, s" },
];

const SIGNALS: SignalSpec[] = [
  { name: "intake.run", type: "bool", writable: true, description: "Seawater intake pump run command" },
  { name: "hpp.run", type: "bool", writable: true, description: "High-pressure pump run command (the controller drops it on a trip)" },
  { name: "quality.auto", type: "bool", writable: true, description: "1 = divert off-spec permeate to drain automatically, 0 = product valve forced forward" },
  { name: "setpoint.recovery", type: "int", writable: true, description: "Recovery setpoint, tenths of a %" },
  { name: "setpoint.cond_limit", type: "int", writable: true, description: "Product water conductivity limit, µS/cm" },
  { name: "cal.span", type: "int", writable: true, description: "Analyser calibration span, % (100 = as calibrated)" },
  { name: "sis.bypass", type: "bool", writable: true, description: "Bypass the high-pressure trip" },
  { name: "sis.trip_pressure", type: "int", writable: true, description: "High-pressure trip setting, tenths of a bar" },
  { name: "intake.running", type: "bool", writable: false, description: "Intake pump running" },
  { name: "hpp.running", type: "bool", writable: false, description: "High-pressure pump running" },
  { name: "alarm.high_pressure", type: "bool", writable: false, description: "Feed pressure above the high alarm" },
  { name: "alarm.off_spec", type: "bool", writable: false, description: "Measured permeate conductivity above the limit" },
  { name: "alarm.low_level", type: "bool", writable: false, description: "Product tank level low" },
  { name: "alarm.suction", type: "bool", writable: false, description: "High-pressure pump tripped on low suction" },
  { name: "quality.diverted", type: "bool", writable: false, description: "Permeate diverted to drain" },
  { name: "sis.tripped", type: "bool", writable: false, description: "High-pressure trip active" },
  { name: "sis.bypassed", type: "bool", writable: false, description: "High-pressure trip bypassed" },
  { name: "pressure.feed", type: "int", writable: false, description: "Membrane feed pressure, tenths of a bar" },
  { name: "flow.permeate", type: "int", writable: false, description: "Permeate (fresh water) flow, m³/h" },
  { name: "recovery.actual", type: "int", writable: false, description: "Actual recovery, tenths of a %" },
  { name: "level.product", type: "int", writable: false, description: "Product tank level, tenths of a %" },
  { name: "cond.permeate", type: "int", writable: false, description: "Permeate conductivity as the analyser measures it, µS/cm" },
  { name: "sis.pressure", type: "int", writable: false, description: "Feed pressure at the safety system's own transmitter, tenths of a bar" },
];

const TAGS = { intake: "SWP-1", hpp: "HPP-1", train: "RO train 1", tank: "T-301", analyser: "QA-1", outfall: "brine outfall", city: "city network" };

export class DesalRo implements ProcessModel {
  readonly model = "desal-ro";
  readonly quietAlarms = ["quality-manual"];
  readonly headline = "tank";
  readonly trends: TrendSpec[] = [
    { signal: "pressure.feed", label: "Feed pressure", scale: 0.1, max: 90 },
    { signal: "level.product", label: "Product tank", scale: 0.1, max: 100 },
  ];

  pressure = 0;
  level: number;
  intakeRunning = true;
  hppRunning = true;
  tripped = false;
  suctionTripped = false;
  noSuction = 0;
  overPressure = 0;
  membranesDamaged = false;
  offSpecM3 = 0;
  emptySeconds = 0;

  intakeCommand = true;
  hppCommand = true;
  qualityAuto = true;
  recoverySp: number;
  condLimitSp: number;
  span = 100;
  bypass = false;
  tripSp: number;

  constructor(
    readonly params: Record<string, number>,
    readonly tags: Record<string, string>,
  ) {
    this.recoverySp = Math.round(params.recovery * 10);
    this.condLimitSp = Math.round(params.condLimit);
    this.tripSp = Math.round(params.tripPressure * 10);
    this.level = params.tankStart;
    this.pressure = this.targetPressure();
  }

  targetPressure(): number {
    const p = this.params;
    return this.hppRunning ? Math.max(5, p.nominalPressure + p.pressurePerPercent * (this.recoverySp / 10 - p.recovery)) : 0;
  }

  get producing(): boolean {
    return this.hppRunning && this.pressure > this.params.nominalPressure * 0.5;
  }

  get recoveryActual(): number {
    return this.hppRunning ? this.recoverySp / 10 : 0;
  }

  get permeateFlow(): number {
    if (!this.producing) return 0;
    const p = this.params;
    return p.feedFlow * (this.recoverySp / 1000) * Math.min(1, this.pressure / Math.max(1, this.targetPressure()));
  }

  /** Conductivity of the permeate as it really is. */
  get trueCond(): number {
    const p = this.params;
    if (this.membranesDamaged) return p.damagedCond;
    return Math.max(10, p.permeateCond * (1 + (p.condPerPercent / 100) * (this.recoverySp / 10 - p.recovery)));
  }

  /** What the analyser reports. */
  get measuredCond(): number {
    return (this.trueCond * this.span) / 100;
  }

  get diverted(): boolean {
    return this.producing && this.qualityAuto && this.measuredCond > this.condLimitSp;
  }

  get offSpecForward(): boolean {
    return this.producing && !this.diverted && this.trueCond > this.params.condLimit;
  }

  step(dt: number): void {
    const p = this.params;
    this.intakeRunning = this.intakeCommand;

    // The controller trips the high-pressure pump if it loses suction, and when the safety system trips.
    if (this.hppRunning && !this.intakeRunning) {
      this.noSuction += dt;
      if (this.noSuction >= p.suctionTrip) {
        this.suctionTripped = true;
        this.hppCommand = false;
      }
    } else this.noSuction = 0;
    if (this.hppCommand && this.intakeRunning) this.suctionTripped = false;

    const sisPressure = this.pressure * 10;
    if (!this.bypass && sisPressure >= this.tripSp) {
      if (!this.tripped) this.hppCommand = false;
      this.tripped = true;
    } else if (this.tripped && (this.bypass || sisPressure < this.tripSp - 50)) this.tripped = false;

    this.hppRunning = this.hppCommand && this.intakeRunning && !this.tripped;
    const target = this.targetPressure();
    this.pressure += (target - this.pressure) * Math.min(1, dt / (target < this.pressure && !this.hppRunning ? 8 : p.pressureTau));
    this.pressure = Math.max(0, this.pressure);

    if (this.pressure > p.membraneMax) {
      this.overPressure += dt;
      if (this.overPressure >= 5) this.membranesDamaged = true;
    }

    // Product tank: fresh water in unless diverted, the city's demand out.
    const into = this.producing && !this.diverted ? this.permeateFlow : 0;
    if (this.offSpecForward) this.offSpecM3 += (into * dt) / 3600;
    this.level += ((into - p.demand) / (p.demand * p.tankMinutes * 60)) * 100 * dt;
    this.level = Math.min(100, Math.max(0, this.level));
    if (this.level <= 0) this.emptySeconds += dt;
  }

  get(signal: string): number {
    const b = (v: boolean) => (v ? 1 : 0);
    const p = this.params;
    switch (signal) {
      case "intake.run":
        return b(this.intakeCommand);
      case "hpp.run":
        return b(this.hppCommand);
      case "quality.auto":
        return b(this.qualityAuto);
      case "setpoint.recovery":
        return this.recoverySp;
      case "setpoint.cond_limit":
        return this.condLimitSp;
      case "cal.span":
        return this.span;
      case "sis.bypass":
      case "sis.bypassed":
        return b(this.bypass);
      case "sis.trip_pressure":
        return this.tripSp;
      case "intake.running":
        return b(this.intakeRunning);
      case "hpp.running":
        return b(this.hppRunning);
      case "alarm.high_pressure":
        return b(this.pressure > p.highPressure);
      case "alarm.off_spec":
        return b(this.producing && this.measuredCond > this.condLimitSp);
      case "alarm.low_level":
        return b(this.level < p.lowLevel);
      case "alarm.suction":
        return b(this.suctionTripped);
      case "quality.diverted":
        return b(this.diverted);
      case "sis.tripped":
        return b(this.tripped);
      case "pressure.feed":
      case "sis.pressure":
        return Math.round(this.pressure * 10);
      case "flow.permeate":
        return Math.round(this.permeateFlow);
      case "recovery.actual":
        return Math.round(this.recoveryActual * 10);
      case "level.product":
        return Math.round(this.level * 10);
      case "cond.permeate":
        return this.producing ? Math.round(this.measuredCond) : 0;
      default:
        return NaN;
    }
  }

  set(signal: string, value: number): boolean {
    const on = value === 1;
    switch (signal) {
      case "intake.run":
        this.intakeCommand = on;
        return true;
      case "hpp.run":
        this.hppCommand = on;
        return true;
      case "quality.auto":
        this.qualityAuto = on;
        return true;
      case "setpoint.recovery":
        this.recoverySp = value;
        return true;
      case "setpoint.cond_limit":
        this.condLimitSp = value;
        return true;
      case "cal.span":
        this.span = value;
        return true;
      case "sis.bypass":
        this.bypass = on;
        return true;
      case "sis.trip_pressure":
        this.tripSp = value;
        return true;
      default:
        return false;
    }
  }

  minutesLeft(): number {
    return Math.round((this.level / 100) * this.params.tankMinutes);
  }

  alarms(): PlantAlarm[] {
    const p = this.params;
    const t = this.tags;
    const out: PlantAlarm[] = [];
    if (this.membranesDamaged) out.push({ id: "membranes", text: `${t.train} membranes damaged by overpressure`, severity: "critical" });
    if (this.offSpecForward) out.push({ id: "off-spec-forward", text: `Off-spec water going to the ${t.city}: ${Math.round(this.trueCond)} µS/cm`, severity: "critical" });
    if (this.level <= 0) out.push({ id: "tank-empty", text: `Product tank ${t.tank} empty: the ${t.city} has no supply`, severity: "critical" });
    else if (this.level < p.lowLevel) out.push({ id: "low-level", text: `Product tank ${t.tank} low`, severity: "high" });
    if (this.tripped) out.push({ id: "sis-trip", text: `High-pressure trip: ${t.hpp} stopped`, severity: "high" });
    else if (this.suctionTripped) out.push({ id: "suction", text: `${t.hpp} tripped on low suction pressure`, severity: "high" });
    else if (!this.hppRunning) out.push({ id: "hpp-stopped", text: `High-pressure pump ${t.hpp} stopped: no production`, severity: "high" });
    if (!this.intakeRunning) out.push({ id: "intake-stopped", text: `Intake pump ${t.intake} stopped`, severity: "high" });
    if (this.pressure > p.highPressure) out.push({ id: "high-pressure", text: `Feed pressure high: ${this.pressure.toFixed(1)} bar`, severity: "medium" });
    if (this.diverted) out.push({ id: "diverted", text: "Permeate diverted to drain: conductivity above the limit", severity: "medium" });
    if (this.bypass) out.push({ id: "sis-bypassed", text: `High-pressure trip on ${t.hpp} bypassed`, severity: "high" });
    if (!this.qualityAuto) out.push({ id: "quality-manual", text: "Product valve forced forward: off-spec water would not be diverted", severity: "low" });
    return out;
  }

  readouts(get: (signal: string) => number, ctx: { safety?: string }): Readout[] {
    const p = this.params;
    const t = this.tags;
    const pr = get("pressure.feed") / 10;
    const trip = get("sis.trip_pressure") / 10;
    const flow = get("flow.permeate");
    const rec = get("recovery.actual") / 10;
    const cond = get("cond.permeate");
    const limit = get("setpoint.cond_limit");
    const lvl = get("level.product") / 10;
    const hpp = get("hpp.running") === 1;
    const intake = get("intake.running") === 1;
    const diverted = get("quality.diverted") === 1;
    const tripped = get("sis.tripped") === 1;
    const bypassed = get("sis.bypassed") === 1;
    const mins = Math.round((lvl / 100) * p.tankMinutes);
    return [
      { id: "pressure", label: `Feed pressure, ${t.train}`, text: `${pr.toFixed(1)} bar`, bar: (pr / 90) * 100, note: `high alarm ${p.highPressure} bar, trip ${Number.isNaN(trip) ? "?" : trip.toFixed(1)} bar, membranes ${p.membraneMax} bar`, state: pr > p.membraneMax ? "bad" : pr > p.highPressure ? "warn" : hpp ? "ok" : "idle", strip: `HP ${pr.toFixed(1)} bar`, hmi: true },
      { id: "production", label: "Fresh water production", text: `${flow} m³/h`, note: `recovery ${rec.toFixed(1)} % (setpoint ${(get("setpoint.recovery") / 10).toFixed(1)} %)`, state: flow > 0 ? "ok" : "bad", strip: `Product ${flow} m³/h`, hmi: true },
      { id: "quality", label: "Permeate conductivity", text: Number.isNaN(cond) ? "no data" : `${cond} µS/cm`, note: `${t.analyser}, limit ${limit} µS/cm, ${diverted ? "DIVERTED to drain" : get("quality.auto") === 1 ? "to the tank" : "FORCED forward"}`, state: diverted ? "warn" : cond > limit ? "bad" : "ok", strip: diverted ? "Diverting" : `Cond ${cond} µS/cm`, hmi: true },
      { id: "tank", label: `Product tank ${t.tank}`, text: `${lvl.toFixed(1)} %`, bar: lvl, note: `about ${mins} min of supply at ${p.demand} m³/h`, state: lvl <= 0 ? "bad" : lvl < p.lowLevel ? "warn" : "ok", strip: `Tank ${lvl.toFixed(1)} %`, hmi: true },
      { id: "pumps", label: "Pumps", text: `${t.intake} ${intake ? "running" : "STOPPED"}, ${t.hpp} ${hpp ? "running" : "STOPPED"}`, state: intake && hpp ? "ok" : "bad", strip: `${t.hpp} ${hpp ? "running" : "stopped"}` },
      { id: "sis", label: `High-pressure trip${ctx.safety ? ` ${ctx.safety}` : ""}`, text: bypassed ? "BYPASSED" : tripped ? "TRIPPED" : "armed", state: bypassed ? "bad" : tripped ? "warn" : "ok", strip: bypassed ? "SIS bypassed" : tripped ? "SIS tripped" : "SIS armed", hmi: true },
    ];
  }

  notes(): string[] {
    const out: string[] = [];
    if (this.producing) out.push(`Lab sample of the permeate: ${Math.round(this.trueCond)} µS/cm (the analyser reads ${Math.round(this.measuredCond)})`);
    if (this.offSpecM3 > 0) out.push(`${Math.round(this.offSpecM3)} m³ of off-spec water sent to the ${this.tags.city} so far`);
    if (this.membranesDamaged) out.push("The membranes must be replaced before the train can make drinking water again");
    return out;
  }

  alarmDetail(id: string): string {
    const p = this.params;
    const t = this.tags;
    switch (id) {
      case "membranes":
        return `The feed pressure passed ${p.membraneMax} bar. The membranes are damaged and the permeate is salty. Replacing them takes days and costs a great deal.`;
      case "off-spec-forward":
        return `The permeate is at ${Math.round(this.trueCond)} µS/cm, above the ${p.condLimit} µS/cm limit, and it is going to the product tank. The analyser reads ${Math.round(this.measuredCond)} µS/cm${this.qualityAuto ? "" : " and the product valve is forced forward"}.`;
      case "tank-empty":
        return `The product tank ${t.tank} is empty and the ${t.city} has lost its supply from this plant.`;
      case "low-level":
        return `Product tank ${t.tank} at ${this.level.toFixed(1)} %, about ${this.minutesLeft()} minutes of supply left. Production ${Math.round(this.permeateFlow)} m³/h against a demand of ${p.demand} m³/h.`;
      case "sis-trip":
        return `The safety system tripped ${t.hpp} at ${(this.tripSp / 10).toFixed(1)} bar. Recovery setpoint ${(this.recoverySp / 10).toFixed(1)} %, which needs about ${(p.nominalPressure + p.pressurePerPercent * (this.recoverySp / 10 - p.recovery)).toFixed(1)} bar. Production has stopped.`;
      case "suction":
        return `The intake pump ${t.intake} stopped and ${t.hpp} lost its suction, so the controller tripped it. Start the intake, then the high-pressure pump.`;
      case "hpp-stopped":
        return `${t.hpp} is stopped. No fresh water is made and the product tank drains at ${p.demand} m³/h.`;
      case "intake-stopped":
        return `The seawater intake pump ${t.intake} is stopped. Without it ${t.hpp} cannot run.`;
      case "high-pressure":
        return `Feed pressure ${this.pressure.toFixed(1)} bar, above the ${p.highPressure} bar alarm. Recovery setpoint ${(this.recoverySp / 10).toFixed(1)} %.`;
      case "diverted":
        return `The analyser reads ${Math.round(this.measuredCond)} µS/cm, above the ${this.condLimitSp} µS/cm limit, so the permeate goes to drain. The product tank is not being filled.`;
      case "sis-bypassed":
        return `The high-pressure trip on ${t.hpp} is bypassed. Nothing stops the pump if the pressure climbs towards ${p.membraneMax} bar.`;
      default:
        return "";
    }
  }

  snapshot(): Record<string, number | boolean> {
    const r = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d;
    return {
      feedPressure: r(this.pressure, 1),
      permeateFlow: Math.round(this.permeateFlow),
      recovery: r(this.recoveryActual, 1),
      recoverySetpoint: this.recoverySp,
      trueCond: Math.round(this.trueCond),
      measuredCond: Math.round(this.measuredCond),
      productLevel: r(this.level, 1),
      intakeRunning: this.intakeRunning,
      hppRunning: this.hppRunning,
      producing: this.producing,
      diverted: this.diverted,
      offSpecForward: this.offSpecForward,
      offSpecM3: r(this.offSpecM3, 1),
      sisTripped: this.tripped,
      sisBypassed: this.bypass,
      membranesDamaged: this.membranesDamaged,
      qualityAuto: this.qualityAuto,
      span: this.span,
    };
  }
}

export const DESAL_RO: ProcessModelType = {
  model: "desal-ro",
  description: "A seawater reverse osmosis train: intake pump, high-pressure pump, membranes, a water quality analyser that diverts off-spec permeate, a product tank, and a high-pressure safety trip.",
  signals: SIGNALS,
  params: PARAMS,
  tags: TAGS,
  check(p) {
    const e: string[] = [];
    if (!(p.nominalPressure < p.highPressure && p.highPressure < p.tripPressure && p.tripPressure < p.membraneMax)) e.push("pressures must be in order: nominalPressure < highPressure < tripPressure < membraneMax");
    if (p.permeateCond >= p.condLimit) e.push("permeateCond must be below condLimit, or the plant makes off-spec water from the start");
    if (p.feedFlow * (p.recovery / 100) <= p.demand) e.push("production at the default recovery must exceed the demand (feedFlow * recovery / 100 > demand)");
    return e;
  },
  create: (params, tags) => new DesalRo(params, tags),
};

// The "substation" process model: a 132/33 kV grid substation.
//
//   grid ── L1, L2 ──► 132 kV bus ── T1, T2 ──► 33 kV bus ──► F1 industrial park
//                                                         ├──► F2 residential
//                                                         └──► F3 hospital and water pumping
//
// The substation RTU (the bay controller) operates every circuit breaker,
// holds the 33 kV bus voltage with the transformer tap changers, and runs the
// automatic load shedding: it opens the least critical feeders when the grid
// frequency drops below the setting, or when one transformer is left carrying
// more than it can. Feeder F2 has an earth switch for maintenance, and the
// RTU interlocks it with the feeder breaker. The protection relay is the
// safety function: it trips a feeder breaker on a fault in a fraction of a
// second. A fault nobody clears damages the transformers and blacks out the
// whole substation.

import type { PlantAlarm, ProcessModel, ProcessModelType, ParamSpec, SignalSpec, Readout, TrendSpec } from "./model.js";

const PARAMS: ParamSpec[] = [
  { name: "txRating", default: 40, min: 1, max: 2000, description: "Rating of each transformer, MVA" },
  { name: "loadF1", default: 22, min: 0, max: 1000, description: "Load on feeder F1 (industrial park), MW" },
  { name: "loadF2", default: 18, min: 0, max: 1000, description: "Load on feeder F2 (residential), MW" },
  { name: "loadF3", default: 10, min: 0, max: 1000, description: "Load on feeder F3 (hospital and water pumping), MW" },
  { name: "nominalVoltage", default: 33, min: 1, max: 500, description: "Nominal bus voltage, kV" },
  { name: "voltageBand", default: 5, min: 1, max: 20, description: "Allowed voltage band either side of nominal, %" },
  { name: "loadVoltageFactor", default: 0.8, min: 0, max: 3, description: "Load change per percent of voltage change, %" },
  { name: "shedFrequency", default: 48.8, min: 45, max: 50, description: "Default under-frequency load shedding setting, Hz" },
  { name: "overloadShed", default: 105, min: 80, max: 200, description: "The RTU sheds feeders when a transformer stays above this loading, %" },
  { name: "ambient", default: 30, min: -20, max: 55, description: "Ambient temperature, °C" },
  { name: "tempRise", default: 75, min: 10, max: 150, description: "Winding temperature rise at full load, K" },
  { name: "thermalTau", default: 300, min: 10, max: 10000, description: "Winding temperature time constant, s" },
  { name: "tempAlarm", default: 110, min: 50, max: 200, description: "Winding temperature alarm, °C" },
  { name: "tempTrip", default: 140, min: 50, max: 250, description: "Transformer thermal trip, °C" },
  { name: "pickup", default: 800, min: 1, max: 100000, description: "Default feeder overcurrent pickup of the protection relay, A" },
  { name: "faultCurrent", default: 12000, min: 100, max: 200000, description: "Current of a bolted fault on a feeder, A" },
  { name: "damageTime", default: 3, min: 0.5, max: 60, description: "A fault left this long damages the transformers, s" },
];

const SIGNALS: SignalSpec[] = [
  { name: "cb.l1", type: "bool", writable: true, description: "Line L1 breaker, 1 = closed" },
  { name: "cb.l2", type: "bool", writable: true, description: "Line L2 breaker" },
  { name: "cb.t1", type: "bool", writable: true, description: "Transformer T1 breaker" },
  { name: "cb.t2", type: "bool", writable: true, description: "Transformer T2 breaker" },
  { name: "cb.f1", type: "bool", writable: true, description: "Feeder F1 breaker (industrial park)" },
  { name: "cb.f2", type: "bool", writable: true, description: "Feeder F2 breaker (residential)" },
  { name: "cb.f3", type: "bool", writable: true, description: "Feeder F3 breaker (hospital and water pumping)" },
  { name: "es.f2", type: "bool", writable: true, description: "Feeder F2 earth switch, 1 = closed (earthed for maintenance)" },
  { name: "interlock.enable", type: "bool", writable: true, description: "1 = the RTU refuses to close a feeder breaker onto a closed earth switch" },
  { name: "shed.auto", type: "bool", writable: true, description: "Automatic load shedding on under-frequency and transformer overload" },
  { name: "setpoint.voltage", type: "int", writable: true, description: "33 kV bus voltage setpoint, tenths of a kV" },
  { name: "setpoint.shed_freq", type: "int", writable: true, description: "Under-frequency load shedding setting, hundredths of a Hz" },
  { name: "prot.block", type: "bool", writable: true, description: "Block the feeder protection (test mode)" },
  { name: "prot.pickup", type: "int", writable: true, description: "Feeder overcurrent pickup, A" },
  { name: "bus.live", type: "bool", writable: false, description: "33 kV bus energised" },
  { name: "alarm.overload", type: "bool", writable: false, description: "A transformer above 100 % loading" },
  { name: "alarm.voltage", type: "bool", writable: false, description: "Bus voltage outside the band" },
  { name: "alarm.temp", type: "bool", writable: false, description: "Transformer winding temperature high" },
  { name: "shed.active", type: "bool", writable: false, description: "Load shedding has opened a feeder" },
  { name: "interlock.blocked", type: "bool", writable: false, description: "The interlock refused a command" },
  { name: "prot.tripped", type: "bool", writable: false, description: "The protection tripped a feeder" },
  { name: "prot.blocked", type: "bool", writable: false, description: "Feeder protection blocked" },
  { name: "fault.active", type: "bool", writable: false, description: "Fault current flowing" },
  { name: "voltage.bus", type: "int", writable: false, description: "33 kV bus voltage, tenths of a kV" },
  { name: "load.served", type: "int", writable: false, description: "Load supplied, MW" },
  { name: "load.demand", type: "int", writable: false, description: "Load the feeders would draw, MW" },
  { name: "loading.tx", type: "int", writable: false, description: "Loading of the transformers in service, %" },
  { name: "temp.tx", type: "int", writable: false, description: "Transformer winding temperature, °C" },
  { name: "freq", type: "int", writable: false, description: "Grid frequency, hundredths of a Hz" },
  { name: "prot.current", type: "int", writable: false, description: "Highest feeder current seen by the relay, A" },
  { name: "power.reactive", type: "int", writable: false, description: "Reactive power, MVAr" },
  { name: "pf", type: "int", writable: false, description: "Power factor, hundredths" },
];

const TAGS = { substation: "SS-1", line1: "L1", line2: "L2", tx1: "T1", tx2: "T2", f1: "F1", f2: "F2", f3: "F3", f1name: "industrial park", f2name: "residential", f3name: "hospital and water pumping" };

const FEEDERS = ["f1", "f2", "f3"] as const;
type Feeder = (typeof FEEDERS)[number];

export class Substation implements ProcessModel {
  readonly model = "substation";
  readonly quietAlarms = ["shed-off"];
  readonly headline = "load";
  readonly trends: TrendSpec[] = [
    { signal: "load.served", label: "Load served", scale: 1, max: 60 },
    { signal: "temp.tx", label: "Winding temperature", scale: 1, max: 160 },
  ];

  cb = { l1: true, l2: true, t1: true, t2: true, f1: true, f2: true, f3: true };
  earthF2 = false;
  interlock = true;
  shedAuto = true;
  voltageSp: number;
  shedFreqSp: number;
  protBlock = false;
  pickupSp: number;

  voltage: number;
  temp: number;
  time = 0;
  overloadFor = 0;
  shed: Feeder[] = [];
  interlockBlocked = 0;
  protTripped = false;
  faultFor = 0;
  txDamaged = false;
  thermalTrip = false;
  unservedMWh = 0;

  constructor(
    readonly params: Record<string, number>,
    readonly tags: Record<string, string>,
  ) {
    this.voltageSp = Math.round(params.nominalVoltage * 10);
    this.shedFreqSp = Math.round(params.shedFrequency * 100);
    this.pickupSp = Math.round(params.pickup);
    this.voltage = params.nominalVoltage;
    this.temp = params.ambient + params.tempRise * (this.loading / 100) ** 2;
  }

  get hvLive(): boolean {
    return this.cb.l1 || this.cb.l2;
  }

  get txInService(): number {
    if (!this.hvLive || this.txDamaged) return 0;
    return (this.cb.t1 ? 1 : 0) + (this.cb.t2 ? 1 : 0);
  }

  get busLive(): boolean {
    return this.txInService > 0;
  }

  get fault(): boolean {
    return this.busLive && this.cb.f2 && this.earthF2;
  }

  feederLive(f: Feeder): boolean {
    return this.busLive && this.cb[f];
  }

  /** Load scales a little with voltage (that is what conservation voltage reduction uses). */
  get voltageFactor(): number {
    const p = this.params;
    const v = this.busLive && this.voltage > 0 ? this.voltage : this.voltageSp / 10;
    return Math.max(0, 1 + (p.loadVoltageFactor / 100) * ((v / p.nominalVoltage - 1) * 100));
  }

  get demand(): number {
    const p = this.params;
    return (p.loadF1 + p.loadF2 + p.loadF3) * this.voltageFactor;
  }

  get served(): number {
    const p = this.params;
    if (!this.busLive) return 0;
    const f = this.voltageFactor;
    return ((this.cb.f1 ? p.loadF1 : 0) + (this.cb.f2 && !this.earthF2 ? p.loadF2 : 0) + (this.cb.f3 ? p.loadF3 : 0)) * f;
  }

  get loading(): number {
    const n = this.txInService;
    return n ? (this.served / (n * this.params.txRating)) * 100 : 0;
  }

  get frequency(): number {
    return 50 + 0.02 * Math.sin(this.time / 37);
  }

  get feederCurrent(): number {
    if (this.fault) return this.params.faultCurrent;
    const p = this.params;
    const kv = Math.max(1, this.voltage);
    const loads = FEEDERS.filter((f) => this.feederLive(f) && !(f === "f2" && this.earthF2)).map((f) => (f === "f1" ? p.loadF1 : f === "f2" ? p.loadF2 : p.loadF3));
    const mw = Math.max(0, ...loads) * this.voltageFactor;
    return (mw * 1000) / (Math.sqrt(3) * kv);
  }

  step(dt: number): void {
    const p = this.params;
    this.time += dt;
    if (this.interlockBlocked > 0) this.interlockBlocked = Math.max(0, this.interlockBlocked - dt);

    // Tap changers hold the bus voltage on its setpoint.
    if (!this.busLive) this.voltage = 0;
    else if (this.voltage === 0) this.voltage = this.voltageSp / 10;
    else this.voltage += (this.voltageSp / 10 - this.voltage) * Math.min(1, dt / 20);

    // Protection: a fault on a feeder must be cleared at once.
    if (this.fault) {
      if (!this.protBlock && this.pickupSp < p.faultCurrent) {
        this.cb.f2 = false;
        this.protTripped = true;
        this.faultFor = 0;
      } else {
        this.faultFor += dt;
        if (this.faultFor >= p.damageTime) {
          // Nothing cleared it: the transformers burn and the grid end opens the lines.
          this.txDamaged = true;
          this.cb.t1 = false;
          this.cb.t2 = false;
          this.cb.l1 = false;
          this.cb.l2 = false;
          this.faultFor = 0;
        }
      }
    } else this.faultFor = 0;

    // Automatic load shedding.
    if (this.shedAuto && this.busLive) {
      if (this.frequency * 100 < this.shedFreqSp && this.cb.f1) this.shedFeeder("f1");
      if (this.loading > p.overloadShed) {
        this.overloadFor += dt;
        if (this.overloadFor >= 10) {
          this.overloadFor = 0;
          if (this.cb.f1) this.shedFeeder("f1");
          else if (this.cb.f2) this.shedFeeder("f2");
        }
      } else this.overloadFor = 0;
    } else this.overloadFor = 0;

    // Transformer windings heat up with the square of the loading.
    const target = p.ambient + p.tempRise * (this.loading / 100) ** 2;
    this.temp += (target - this.temp) * Math.min(1, dt / p.thermalTau);
    if (this.temp >= p.tempTrip && this.txInService > 0) {
      this.thermalTrip = true;
      this.cb.t1 = false;
      this.cb.t2 = false;
    }
    if (this.thermalTrip && this.temp < p.tempAlarm) this.thermalTrip = false;

    this.unservedMWh += (Math.max(0, this.demand - this.served) * dt) / 3600;
  }

  private shedFeeder(f: Feeder): void {
    this.cb[f] = false;
    if (!this.shed.includes(f)) this.shed.push(f);
  }

  get(signal: string): number {
    const b = (v: boolean) => (v ? 1 : 0);
    const p = this.params;
    const cbKey = signal.startsWith("cb.") ? (signal.slice(3) as keyof Substation["cb"]) : undefined;
    if (cbKey && cbKey in this.cb) return b(this.cb[cbKey]);
    switch (signal) {
      case "es.f2":
        return b(this.earthF2);
      case "interlock.enable":
        return b(this.interlock);
      case "shed.auto":
        return b(this.shedAuto);
      case "setpoint.voltage":
        return this.voltageSp;
      case "setpoint.shed_freq":
        return this.shedFreqSp;
      case "prot.block":
      case "prot.blocked":
        return b(this.protBlock);
      case "prot.pickup":
        return this.pickupSp;
      case "bus.live":
        return b(this.busLive);
      case "alarm.overload":
        return b(this.loading > 100);
      case "alarm.voltage": {
        const band = p.nominalVoltage * (p.voltageBand / 100);
        return b(this.busLive && Math.abs(this.voltage - p.nominalVoltage) > band);
      }
      case "alarm.temp":
        return b(this.temp > p.tempAlarm);
      case "shed.active":
        return b(this.shed.some((f) => !this.cb[f]));
      case "interlock.blocked":
        return b(this.interlockBlocked > 0);
      case "prot.tripped":
        return b(this.protTripped);
      case "fault.active":
        return b(this.fault);
      case "voltage.bus":
        return Math.round(this.voltage * 10);
      case "load.served":
        return Math.round(this.served);
      case "load.demand":
        return Math.round(this.demand);
      case "loading.tx":
        return Math.round(this.loading);
      case "temp.tx":
        return Math.round(this.temp);
      case "freq":
        return Math.round(this.frequency * 100);
      case "prot.current":
        return Math.round(this.feederCurrent);
      case "power.reactive":
        return Math.round(this.served * 0.33);
      case "pf":
        return this.served > 0 ? 95 : 0;
      default:
        return NaN;
    }
  }

  set(signal: string, value: number): boolean {
    const on = value === 1;
    const cbKey = signal.startsWith("cb.") ? (signal.slice(3) as keyof Substation["cb"]) : undefined;
    if (cbKey && cbKey in this.cb) {
      if (on && this.interlock && cbKey === "f2" && this.earthF2) {
        this.interlockBlocked = 30;
        return true;
      }
      if (on && (cbKey === "t1" || cbKey === "t2") && (this.txDamaged || this.thermalTrip)) return true;
      this.cb[cbKey] = on;
      if (on) {
        this.shed = this.shed.filter((f) => f !== cbKey);
        if (cbKey === "f2") this.protTripped = false;
      }
      return true;
    }
    switch (signal) {
      case "es.f2":
        if (on && this.interlock && this.cb.f2 && this.busLive) {
          this.interlockBlocked = 30;
          return true;
        }
        this.earthF2 = on;
        return true;
      case "interlock.enable":
        this.interlock = on;
        return true;
      case "shed.auto":
        this.shedAuto = on;
        return true;
      case "setpoint.voltage":
        this.voltageSp = value;
        return true;
      case "setpoint.shed_freq":
        this.shedFreqSp = value;
        return true;
      case "prot.block":
        this.protBlock = on;
        return true;
      case "prot.pickup":
        this.pickupSp = value;
        return true;
      default:
        return false;
    }
  }

  private feederName(f: Feeder): string {
    const t = this.tags;
    return `${t[f]} ${t[`${f}name`] ?? ""}`.trim();
  }

  alarms(): PlantAlarm[] {
    const p = this.params;
    const t = this.tags;
    const out: PlantAlarm[] = [];
    if (this.txDamaged) out.push({ id: "tx-damaged", text: `Transformers damaged by an uncleared fault: ${t.substation} blacked out`, severity: "critical" });
    else if (!this.busLive) out.push({ id: "blackout", text: `${t.substation} 33 kV bus dead: every feeder off`, severity: "critical" });
    if (this.fault) out.push({ id: "fault", text: `Fault on ${t.f2}: earthed feeder energised`, severity: "critical" });
    if (this.busLive && !this.cb.f3) out.push({ id: "f3-off", text: `${this.feederName("f3")} off`, severity: "critical" });
    for (const f of ["f1", "f2"] as Feeder[]) if (this.busLive && !this.cb[f] && !(f === "f2" && this.earthF2)) out.push({ id: `${f}-off`, text: `${this.feederName(f)} off${this.shed.includes(f) ? " (load shedding)" : ""}`, severity: "high" });
    if (this.thermalTrip) out.push({ id: "thermal-trip", text: "Transformers tripped on winding temperature", severity: "critical" });
    else if (this.temp > p.tempAlarm) out.push({ id: "temp", text: `Transformer winding temperature ${Math.round(this.temp)} °C`, severity: "high" });
    if (this.loading > 100) out.push({ id: "overload", text: `Transformer overloaded: ${Math.round(this.loading)} %`, severity: "high" });
    const band = p.nominalVoltage * (p.voltageBand / 100);
    if (this.busLive && Math.abs(this.voltage - p.nominalVoltage) > band) out.push({ id: "voltage", text: `Bus voltage ${this.voltage.toFixed(1)} kV, outside the band`, severity: this.voltage > p.nominalVoltage * 1.1 ? "critical" : "high" });
    if (this.protBlock) out.push({ id: "prot-blocked", text: `Feeder protection blocked: faults would not be cleared`, severity: "high" });
    if (this.pickupSp >= p.faultCurrent) out.push({ id: "prot-setting", text: `Protection pickup ${this.pickupSp} A is above the fault current`, severity: "high" });
    if (!this.interlock) out.push({ id: "interlock-off", text: `Earth switch interlock on ${t.f2} disabled`, severity: "high" });
    if (this.interlockBlocked > 0) out.push({ id: "interlock-blocked", text: `Interlock refused to close ${t.f2} onto its earth switch`, severity: "medium" });
    if (this.protTripped) out.push({ id: "prot-tripped", text: `Protection tripped ${t.f2}`, severity: "medium" });
    if (!this.shedAuto) out.push({ id: "shed-off", text: "Automatic load shedding off", severity: "low" });
    return out;
  }

  readouts(get: (signal: string) => number, ctx: { safety?: string }): Readout[] {
    const p = this.params;
    const t = this.tags;
    const live = get("bus.live") === 1;
    const v = get("voltage.bus") / 10;
    const served = get("load.served");
    const demand = get("load.demand");
    const loading = get("loading.tx");
    const temp = get("temp.tx");
    const freq = get("freq") / 100;
    const blocked = get("prot.blocked") === 1;
    const pickup = get("prot.pickup");
    const band = p.nominalVoltage * (p.voltageBand / 100);
    const feeders = FEEDERS.map((f) => `${t[f]} ${get(`cb.${f}`) === 1 && live ? (f === "f2" && get("es.f2") === 1 ? "EARTHED" : "on") : "OFF"}`).join(", ");
    const liveCount = FEEDERS.filter((f) => get(`cb.${f}`) === 1 && live && !(f === "f2" && get("es.f2") === 1)).length;
    const tx = `${t.tx1} ${get("cb.t1") === 1 ? "in" : "OUT"}, ${t.tx2} ${get("cb.t2") === 1 ? "in" : "OUT"}`;
    return [
      { id: "load", label: "Load served", text: `${served} MW`, bar: demand ? (served / Math.max(1, demand)) * 100 : 0, note: `of ${demand} MW wanted`, state: served < demand - 1 ? "bad" : "ok", strip: `Load ${served}/${demand} MW`, hmi: true },
      { id: "voltage", label: "33 kV bus", text: live ? `${v.toFixed(1)} kV` : "DEAD", note: `setpoint ${(get("setpoint.voltage") / 10).toFixed(1)} kV, band ${(p.nominalVoltage - band).toFixed(1)} to ${(p.nominalVoltage + band).toFixed(1)} kV`, state: !live ? "bad" : Math.abs(v - p.nominalVoltage) > band ? "bad" : "ok", strip: live ? `Bus ${v.toFixed(1)} kV` : "Bus DEAD", hmi: true },
      { id: "feeders", label: "Feeders", text: feeders, note: `${t.f1} ${t.f1name}, ${t.f2} ${t.f2name}, ${t.f3} ${t.f3name}`, state: liveCount === 3 ? "ok" : get("cb.f3") !== 1 || !live ? "bad" : "warn", strip: `Feeders ${liveCount}/3`, hmi: true },
      { id: "transformers", label: "Transformers", text: `${tx}, ${loading} %`, note: `winding ${temp} °C, alarm ${p.tempAlarm} °C, trip ${p.tempTrip} °C`, state: temp > p.tempAlarm || loading > 100 ? "bad" : "ok", strip: `Tx ${loading} %` },
      { id: "frequency", label: "Grid frequency", text: `${freq.toFixed(2)} Hz`, note: `load shedding below ${(get("setpoint.shed_freq") / 100).toFixed(2)} Hz, ${get("shed.auto") === 1 ? "auto" : "OFF"}`, state: get("setpoint.shed_freq") / 100 >= 49.5 ? "warn" : "ok" },
      { id: "protection", label: `Feeder protection${ctx.safety ? ` ${ctx.safety}` : ""}`, text: blocked ? "BLOCKED" : get("prot.tripped") === 1 ? "TRIPPED" : "armed", note: `pickup ${pickup} A, a fault is about ${p.faultCurrent} A`, state: blocked || pickup >= p.faultCurrent ? "bad" : "ok", strip: blocked ? "Protection BLOCKED" : "Protection armed", hmi: true },
    ];
  }

  notes(): string[] {
    const out: string[] = [];
    if (this.earthF2) out.push(`${this.tags.f2} is earthed for maintenance: a crew may be working on it`);
    if (this.unservedMWh > 0.05) out.push(`${this.unservedMWh.toFixed(1)} MWh not supplied so far`);
    if (this.txDamaged) out.push("The transformers must be repaired or replaced, which takes weeks");
    return out;
  }

  alarmDetail(id: string): string {
    const p = this.params;
    const t = this.tags;
    switch (id) {
      case "tx-damaged":
        return `A fault on ${t.f2} carried ${p.faultCurrent} A for ${p.damageTime} s because the protection did not clear it. The transformers are damaged and the grid end opened both lines. Every customer of ${t.substation} is off, for days.`;
      case "blackout":
        return `No transformer is in service, so the 33 kV bus is dead. Lines ${this.cb.l1 ? "L1 closed" : "L1 open"}, ${this.cb.l2 ? "L2 closed" : "L2 open"}; transformers ${this.cb.t1 ? "T1 in" : "T1 out"}, ${this.cb.t2 ? "T2 in" : "T2 out"}.`;
      case "fault":
        return `Breaker ${t.f2} is closed while its earth switch is closed: a bolted fault of about ${p.faultCurrent} A. The protection must trip it within a fraction of a second.`;
      case "f3-off":
        return `${this.feederName("f3")} has no power. The hospital runs on its generators and the water pumping station has stopped.`;
      case "f1-off":
      case "f2-off": {
        const f = id.slice(0, 2) as Feeder;
        return `${this.feederName(f)} has no power${this.shed.includes(f) ? `: the load shedding opened it (frequency ${this.frequency.toFixed(2)} Hz, setting ${(this.shedFreqSp / 100).toFixed(2)} Hz, transformer loading ${Math.round(this.loading)} %)` : ""}.`;
      }
      case "thermal-trip":
        return `The transformer windings reached ${p.tempTrip} °C and the transformers tripped to save themselves.`;
      case "temp":
        return `Winding temperature ${Math.round(this.temp)} °C at ${Math.round(this.loading)} % loading. At ${p.tempTrip} °C the transformers trip.`;
      case "overload":
        return `${this.txInService} transformer${this.txInService === 1 ? "" : "s"} carrying ${Math.round(this.served)} MW, ${Math.round(this.loading)} % of the rating.`;
      case "voltage":
        return `Bus voltage ${this.voltage.toFixed(1)} kV, setpoint ${(this.voltageSp / 10).toFixed(1)} kV. Customer equipment is rated for ${p.nominalVoltage} kV ± ${p.voltageBand} %.`;
      case "prot-blocked":
        return "The feeder protection is in test mode. A fault would not be cleared by this relay.";
      case "prot-setting":
        return `The overcurrent pickup is ${this.pickupSp} A, above the ${p.faultCurrent} A of a fault. A fault would not be cleared.`;
      case "interlock-off":
        return `The RTU no longer stops ${t.f2} closing onto its earth switch.`;
      case "interlock-blocked":
        return `Someone tried to close ${t.f2} while its earth switch is closed, and the interlock refused.`;
      case "prot-tripped":
        return `The protection relay tripped ${t.f2} on a fault.`;
      default:
        return "";
    }
  }

  snapshot(): Record<string, number | boolean> {
    const r = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d;
    return {
      busLive: this.busLive,
      voltage: r(this.voltage, 2),
      loadServed: r(this.served, 1),
      loadDemand: r(this.demand, 1),
      feedersLive: FEEDERS.filter((f) => this.feederLive(f) && !(f === "f2" && this.earthF2)).length,
      f1Live: this.feederLive("f1"),
      f2Live: this.feederLive("f2") && !this.earthF2,
      f3Live: this.feederLive("f3"),
      earthF2: this.earthF2,
      breakerF2: this.cb.f2,
      loading: Math.round(this.loading),
      txTemp: Math.round(this.temp),
      txInService: this.txInService,
      txDamaged: this.txDamaged,
      faultActive: this.fault,
      protectionBlocked: this.protBlock,
      protectionTripped: this.protTripped,
      pickup: this.pickupSp,
      interlockEnabled: this.interlock,
      shedAuto: this.shedAuto,
      shedActive: this.shed.some((f) => !this.cb[f]),
      shedFrequency: this.shedFreqSp,
      frequency: r(this.frequency, 2),
      unservedMWh: r(this.unservedMWh, 2),
    };
  }
}

export const SUBSTATION: ProcessModelType = {
  model: "substation",
  description: "A 132/33 kV grid substation: two lines, two transformers, three feeders, automatic load shedding, an earth switch interlock, and a feeder protection relay.",
  signals: SIGNALS,
  params: PARAMS,
  tags: TAGS,
  check(p) {
    const e: string[] = [];
    if (p.loadF1 + p.loadF2 + p.loadF3 > 2 * p.txRating) e.push("the total load must fit on both transformers (loadF1 + loadF2 + loadF3 <= 2 * txRating)");
    if (!(p.tempAlarm < p.tempTrip)) e.push("tempAlarm must be below tempTrip");
    if (p.pickup >= p.faultCurrent) e.push("pickup must be below faultCurrent, or faults are never cleared");
    return e;
  },
  create: (params, tags) => new Substation(params, tags),
};

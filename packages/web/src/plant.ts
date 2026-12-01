// The plant views: a one-line status strip, and a full panel with a process
// picture, trends, the plant's data flows, the design checks and alerts.
// Values come from the process model's readouts, so every plant fits; each
// built-in process also gets a picture of its own.

import { WaterTank, GasCompressor, DcCooling, MetroLine, DesalRo, Substation, FoodLine, type Sim } from "@zonesim/core";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export function statusStrip(sim: Sim): string {
  const flows = sim.requiredFlows();
  const ok = flows.filter((f) => f.ok).length;
  const alarms = sim.plant.alarms().filter((a) => a.severity !== "low");
  const open = sim.alerts.filter((a) => !a.acked).length;
  const pill = (cls: string, text: string, title = "") => `<span class="pill ${cls}"${title ? ` title="${esc(title)}"` : ""}>${esc(text)}</span>`;
  const parts = sim.readouts().filter((r) => r.strip).map((r) => pill(r.state, r.strip!, `${r.label}: ${r.text}${r.note ? ` (${r.note})` : ""}`));
  const sb = sim.site.standby;
  if (sb && sim.takeover) parts.unshift(pill("warn", `${sb.backupName} in control`, `The ${sb.centre} is lost. ${sb.backup} has taken over. Type takeover end to bring the ${sb.centre} back.`));
  if (sim.site.hmi) parts.push(pill(sim.hmiOnline ? "ok" : "bad", sim.hmiOnline ? "HMI online" : "HMI comm fail"));
  parts.push(
    pill(ok === flows.length ? "ok" : "bad", `Flows ${ok}/${flows.length}`, flows.filter((f) => !f.ok).map((f) => f.flow.title).join("\n")),
    pill(alarms.length ? "bad" : "ok", alarms.length ? `${alarms.length} alarm${alarms.length === 1 ? "" : "s"}` : "No alarms", alarms.map((a) => a.text).join("\n")),
    pill(open ? "warn" : "ok", `${open} open alert${open === 1 ? "" : "s"}`),
  );
  return `<div class="strip">${parts.join("")}</div>`;
}

const pumpIcon = (x: number, y: number, on: boolean, name: string) =>
  `<g class="pump ${on ? "on" : "off"}"><circle cx="${x}" cy="${y}" r="14"/><path d="M${x - 6} ${y - 8} L${x + 9} ${y} L${x - 6} ${y + 8} Z"/><text x="${x}" y="${y + 29}" text-anchor="middle" class="label">${esc(name)}</text></g>`;

const shield = (x: number, y: number, state: string, name: string, text: string) =>
  `<g transform="translate(${x},${y})" class="shield ${state}"><path d="M0 0 L22 6 V22 C22 34 12 42 0 46 C-12 42 -22 34 -22 22 V6 Z"/><text x="0" y="62" text-anchor="middle" class="label">${esc(name)}</text><text x="0" y="76" text-anchor="middle" class="label">${esc(text)}</text></g>`;

/** A valve as a bow tie: open when filled light, closed when dark. */
const valve = (x: number, y: number, open: boolean, label: string, vertical = false) => {
  const d = vertical ? `M${x - 8} ${y - 10} L${x + 8} ${y - 10} L${x - 8} ${y + 10} L${x + 8} ${y + 10} Z` : `M${x - 10} ${y - 8} L${x - 10} ${y + 8} L${x + 10} ${y - 8} L${x + 10} ${y + 8} Z`;
  return `<g class="valve ${open ? "open" : "closed"}"><path d="${d}"/><text x="${x}" y="${y - 14}" text-anchor="middle" class="label">${esc(label)}</text></g>`;
};

function waterMimic(sim: Sim, p: WaterTank): string {
  const t = p.tags;
  const sis = sim.safetyName ?? "SIS";
  const tx = 150;
  const ty = 30;
  const tw = 110;
  const th = 150;
  const fillH = (th * Math.min(p.level, 100)) / 100;
  const mark = (tenths: number, label: string, cls: string) => {
    const y = ty + th - (th * Math.min(Math.max(tenths, 0), 1000)) / 1000;
    return `<line x1="${tx + tw}" y1="${y}" x2="${tx + tw + 10}" y2="${y}" class="mark ${cls}"/><text x="${tx + tw + 14}" y="${y + 4}" class="mark-label ${cls}">${label} ${tenths / 10} %</text>`;
  };
  return `<svg class="mimic" viewBox="0 0 470 240" width="100%">
    <text x="10" y="40" class="label">${p.autoMode ? "AUTO" : "MANUAL"}</text>
    <text x="10" y="100" class="label">${esc(t.source ?? "source")}</text>
    <path d="M10 110 H56" class="pipe${p.pumpRunning ? " flow" : ""}"/>
    ${pumpIcon(70, 110, p.pumpRunning, t.pump ?? "pump")}
    <path d="M84 110 H${tx}" class="pipe${p.pumpRunning ? " flow" : ""}"/>
    ${pumpIcon(70, 168, p.dosingRunning, t.dosing ?? "dosing")}
    <path d="M84 168 H136 V160 H${tx}" class="pipe dose${p.dosingRunning ? " flow" : ""}"/>
    <rect x="${tx}" y="${ty}" width="${tw}" height="${th}" class="tank"/>
    <rect x="${tx + 1}" y="${ty + th - fillH}" width="${tw - 2}" height="${fillH}" class="water${p.overflowing ? " spill" : ""}"/>
    <text x="${tx + tw / 2}" y="${ty + th / 2}" text-anchor="middle" class="big">${p.level.toFixed(1)} %</text>
    <text x="${tx + tw / 2}" y="${ty - 8}" text-anchor="middle" class="label">${esc(t.tank ?? "tank")}</text>
    ${mark(p.tripSp, "trip", "trip")}${mark(p.stopSp, "stop", "sp")}${mark(p.startSp, "start", "sp")}
    <path d="M${tx + tw / 2} ${ty + th} V${ty + th + 20} H460" class="pipe flow"/>
    <text x="400" y="${ty + th + 14}" class="label">${esc(t.consumer ?? "consumers")}</text>
    ${shield(410, 40, p.bypassed ? "bad" : p.sisTrip ? "warn" : "ok", sis, p.bypassed ? "BYPASSED" : p.sisTrip ? "TRIPPED" : "armed")}
    <text x="10" y="234" class="label">Chlorine ${p.chlorine.toFixed(2)} mg/L, setpoint ${(p.chlorineSp / 100).toFixed(2)} mg/L, dosing ${p.dosingRunning ? "on" : "off"}</text>
  </svg>`;
}

function gasMimic(sim: Sim, g: GasCompressor): string {
  const t = g.tags;
  const p = g.params;
  const sis = sim.safetyName ?? "ESD";
  const flowing = g.flow > 0.001;
  const recycling = g.recycle > 0.5 && g.running;
  const kState = g.surging ? "bad" : g.running ? "on" : "off";
  const meter = sim.devices.size ? g.get("meter.flow") : 0;
  return `<svg class="mimic" viewBox="0 0 540 268" width="100%">
    <text x="10" y="20" class="label">${g.autoMode ? "AUTO" : "MANUAL"} speed, anti-surge ${g.antisurgeAuto ? "AUTO" : "MANUAL"}</text>
    <text x="10" y="118" class="label">${esc(t.source ?? "upstream")}</text>
    <path d="M10 130 H150" class="pipe gas${g.running ? " flow" : ""}"/>
    <text x="40" y="152" class="label">${p.suctionPressure.toFixed(1)} bar</text>
    <path d="M180 112 V60 H330 V112" class="pipe recycle${recycling ? " flow" : ""}"/>
    ${valve(255, 60, g.recycle > 0.5, `${t.recycle ?? "recycle"} ${g.recycle.toFixed(0)} %`)}
    <g class="machine ${kState}"><path d="M150 108 L210 116 L210 144 L150 152 Z"/><text x="180" y="172" text-anchor="middle" class="label">${esc(t.compressor ?? "compressor")}</text><text x="180" y="186" text-anchor="middle" class="label">${g.running ? `${(g.speed * 100).toFixed(0)} %` : g.vibrationTrip ? "VIB TRIP" : "stopped"}</text></g>
    ${g.surging ? `<text x="180" y="100" text-anchor="middle" class="alarm-text">SURGE</text>` : ""}
    <path d="M210 130 H300" class="pipe gas${g.running ? " flow" : ""}"/>
    <path d="M330 130 V112" class="pipe gas"/>
    <path d="M300 130 H380" class="pipe gas${flowing ? " flow" : ""}"/>
    <path d="M362 130 V96" class="pipe gas"/>
    <g class="psv ${g.venting ? "venting" : ""}"><path d="M354 96 L370 96 L362 84 Z"/><text x="362" y="78" text-anchor="middle" class="label">${esc(t.relief ?? "PSV")}</text>${g.venting ? `<path d="M362 70 C352 56 372 48 362 34" class="vent"/><text x="378" y="46" class="alarm-text">VENTING</text>` : ""}</g>
    ${valve(400, 130, !g.esdClosed, t.esd ?? "ESD valve")}
    <path d="M410 130 H535" class="pipe gas${flowing ? " flow" : ""}"/>
    <rect x="438" y="112" width="44" height="36" rx="4" class="box on"/><text x="460" y="134" text-anchor="middle" class="label">${esc(t.meter ?? "meter")}</text>
    <text x="460" y="166" text-anchor="middle" class="label">${meter} kSm³/h</text>
    <text x="535" y="104" text-anchor="end" class="label">${esc(t.consumer ?? "downstream")}</text>
    <text x="240" y="160" class="big small">${g.pd.toFixed(1)} bar</text>
    <text x="240" y="176" class="label">setpoint ${(g.dischargeSp / 10).toFixed(1)}, trip ${(g.tripSp / 10).toFixed(1)}, relief ${p.reliefPressure}</text>
    ${shield(505, 180, g.bypassed ? "bad" : g.sisTrip ? "warn" : "ok", sis, g.bypassed ? "BYPASSED" : g.sisTrip ? "TRIPPED" : "armed")}
    <text x="10" y="258" class="label">Station flow ${g.get("flow")} kSm³/h, surge margin ${Math.max(0, Math.round(g.margin))} %${g.surgeSeconds > 0 ? `, ${Math.round(g.surgeSeconds)} s of surge so far` : ""}</text>
  </svg>`;
}

function dcMimic(sim: Sim, d: DcCooling): string {
  const t = d.tags;
  const p = d.params;
  const fp = sim.safetyName ?? "fire panel";
  const hot = d.coldAisle > p.allowableMax ? "bad" : d.coldAisle > p.recommendedMax ? "warn" : "ok";
  const chiller = (y: number, name: string, run: boolean, en: boolean) =>
    `<g class="box ${run ? "on" : en ? "standby" : "off"}"><rect x="20" y="${y}" width="86" height="40" rx="4"/><text x="63" y="${y + 18}" text-anchor="middle" class="label">${esc(name)}</text><text x="63" y="${y + 32}" text-anchor="middle" class="label">${run ? "running" : en ? "standby" : "OFF"}</text></g>`;
  const racks = Array.from({ length: 5 }, (_, i) => `<rect x="${350 + i * 22}" y="70" width="16" height="70" rx="2" class="rack ${d.itShutdown || d.released ? "off" : ""}"/>`).join("");
  const water = d.pumpRunning;
  return `<svg class="mimic" viewBox="0 0 540 250" width="100%">
    <text x="10" y="18" class="label">${d.autoMode ? "AUTO, N+1" : "MANUAL"}</text>
    ${chiller(30, t.chiller1 ?? "CH-1", d.running1, d.enable1)}
    ${chiller(90, t.chiller2 ?? "CH-2", d.running2, d.enable2)}
    <path d="M106 50 H140 V75" class="pipe chw${water ? " flow" : ""}"/>
    <path d="M106 110 H140 V75" class="pipe chw${water ? " flow" : ""}"/>
    <path d="M140 75 H186" class="pipe chw${water ? " flow" : ""}"/>
    ${pumpIcon(200, 75, d.pumpRunning, t.pump ?? "pump")}
    <path d="M214 75 H250" class="pipe chw${water ? " flow" : ""}"/>
    <g class="box ${water && !d.released ? "on" : "off"}"><rect x="250" y="55" width="70" height="60" rx="4"/><text x="285" y="80" text-anchor="middle" class="label">${esc(t.crah ?? "CRAH")}</text><text x="285" y="96" text-anchor="middle" class="label">${(d.supplySp / 10).toFixed(1)} °C sp</text></g>
    <path d="M320 85 H340" class="pipe air${water && !d.released ? " flow" : ""}"/>
    <rect x="336" y="50" width="134" height="104" rx="6" class="hall ${hot}"/>
    ${racks}
    <text x="403" y="44" text-anchor="middle" class="label">${esc(t.hall ?? "data hall")}</text>
    <text x="403" y="172" text-anchor="middle" class="big small">${d.coldAisle.toFixed(1)} °C</text>
    <text x="403" y="188" text-anchor="middle" class="label">cold aisle, max ${p.recommendedMax} °C</text>
    <text x="150" y="140" class="label">Chilled water ${d.chws.toFixed(1)} °C</text>
    <text x="150" y="156" class="label">setpoint ${(d.chwSp / 10).toFixed(1)} °C</text>
    ${shield(500, 70, d.released || d.fireIsolated ? "bad" : "ok", fp, d.released ? "RELEASED" : d.fireIsolated ? "ISOLATED" : "armed")}
    <text x="10" y="240" class="label">IT load ${Math.round(d.load)} kW${d.itShutdown ? " (thermal shutdown)" : ""}, cooling ${d.coolingPower} kW, PUE ${d.pue.toFixed(2)}</text>
  </svg>`;
}

function metroMimic(sim: Sim, m: MetroLine): string {
  const t = m.tags;
  const p = m.params;
  const ets = sim.safetyName ?? "ETS";
  const live = m.energized;
  const tx0 = 170;
  const tx1 = 400;
  const hot = m.tunnelTemp > p.heatStress ? "bad" : m.tunnelTemp > p.hotAlarm ? "warn" : "ok";
  // Trains: moving ones loop the two tracks, stranded ones sit in the tunnel, held ones wait at the platforms.
  const trains: string[] = [];
  const train = (x: number, y: number, cls: string) => `<rect x="${x.toFixed(1)}" y="${y - 6}" width="34" height="12" rx="3" class="train ${cls}"/>`;
  const span = 460;
  if (m.moving > 0)
    for (let i = 0; i < m.moving; i++) {
      const eastbound = i % 2 === 0;
      const pos = (m.time * 9 + (i * span) / m.moving) % span;
      trains.push(train(eastbound ? 40 + pos : 500 - pos - 34, eastbound ? 120 : 150, "moving"));
    }
  else if (m.stranded > 0)
    for (let i = 0; i < m.stranded; i++) trains.push(train(tx0 + 14 + (i >> 1) * 90 + (i % 2) * 40, i % 2 === 0 ? 120 : 150, "stranded"));
  if (m.moving === 0 && m.inService > 0) {
    const atPlatforms = m.inService - m.stranded;
    for (let i = 0; i < atPlatforms; i++) trains.push(train(i % 2 === 0 ? 48 + (i >> 2) * 38 : 452 - (i >> 2) * 38, i % 2 === 0 ? 120 : 150, "held"));
  }
  const fan = (x: number, on: boolean, name: string) =>
    `<g class="fan ${on ? "on" : "off"}"><circle cx="${x}" cy="72" r="13"/><path d="M${x} 72 L${x - 8} 64 M${x} 72 L${x + 9} 66 M${x} 72 L${x - 1} 83"/><text x="${x}" y="98" text-anchor="middle" class="label">${esc(name)}</text></g>`;
  const breaker = m.feederClosed ? `<path d="M118 40 L138 40" class="switch closed"/>` : `<path d="M118 40 L134 28" class="switch open"/>`;
  return `<svg class="mimic" viewBox="0 0 540 250" width="100%">
    <g class="box ${m.rectRunning ? "on" : "off"}"><rect x="20" y="20" width="78" height="40" rx="4"/><text x="59" y="37" text-anchor="middle" class="label">${esc(t.substation ?? "TPSS")}</text><text x="59" y="52" text-anchor="middle" class="label">${esc(t.rectifier ?? "rectifier")} ${m.rectRunning ? "on" : "OFF"}</text></g>
    <path d="M98 40 H118" class="feed${live ? " live" : ""}"/>
    ${breaker}<circle cx="118" cy="40" r="3" class="node"/><circle cx="138" cy="40" r="3" class="node"/>
    <text x="128" y="20" text-anchor="middle" class="label">${esc(t.feeder ?? "CB")} ${m.feederClosed ? "closed" : m.tripped ? "TRIPPED" : "open"}</text>
    <path d="M138 40 H150 V126" class="feed${live ? " live" : ""}"/>
    <rect x="${tx0}" y="56" width="${tx1 - tx0}" height="104" rx="10" class="tunnel ${hot}"/>
    <text x="${(tx0 + tx1) / 2}" y="174" text-anchor="middle" class="label">${esc(t.tunnel ?? "tunnel")}  ${m.tunnelTemp.toFixed(1)} °C</text>
    <path d="M30 120 H510" class="rail${live ? " live" : ""}"/>
    <path d="M30 150 H510" class="rail${live ? " live" : ""}"/>
    <rect x="34" y="98" width="110" height="8" class="platform"/><rect x="396" y="98" width="110" height="8" class="platform"/>
    <text x="89" y="94" text-anchor="middle" class="label">Central</text><text x="451" y="94" text-anchor="middle" class="label">Quay</text>
    ${trains.join("")}
    ${fan(tx0 + 24, m.fan1, t.fan1 ?? "fan 1")}${fan(tx1 - 24, m.fan2, t.fan2 ?? "fan 2")}
    ${m.fireMode ? `<text x="${(tx0 + tx1) / 2}" y="76" text-anchor="middle" class="label alert">FIRE MODE</text>` : ""}
    ${m.crewOnTrack ? `<g class="crew${live ? " danger" : ""}"><circle cx="300" cy="134" r="5"/><text x="300" y="196" text-anchor="middle" class="label${live ? " alert" : ""}">${live ? "CREW ON A LIVE RAIL" : "work crew on the track"}</text></g>` : ""}
    ${shield(500, 20, m.bypass ? "bad" : m.etsTripped ? "warn" : "ok", ets, m.bypass ? "BYPASSED" : m.etsTripped ? "TRIPPED" : "armed")}
    <text x="10" y="222" class="label">${Math.round(m.voltage)} V, ${Math.round(m.current)} A (trips at ${m.overcurrentSp} A), ${m.moving} trains moving${m.stranded ? `, ${m.stranded} STRANDED` : ""}</text>
    <text x="10" y="240" class="label">Fans ${m.fireMode ? "in FIRE MODE" : m.ventAuto ? `auto, start at ${(m.fanStartSp / 10).toFixed(1)} °C` : "MANUAL"}${m.strandedSeconds > 0 ? `, trains stranded for ${Math.round(m.strandedSeconds)} s so far` : ""}</text>
  </svg>`;
}


function desalMimic(sim: Sim, d: DesalRo): string {
  const t = d.tags;
  const p = d.params;
  const sis = sim.safetyName ?? "SIS";
  const producing = d.producing;
  const diverted = d.diverted;
  const fill = (130 * d.level) / 100;
  const pState = d.pressure > p.membraneMax ? "bad" : d.pressure > p.highPressure ? "warn" : "";
  return `<svg class="mimic" viewBox="0 0 540 250" width="100%">
    <text x="8" y="96" class="label">sea</text>
    <path d="M8 104 H40" class="pipe${d.intakeRunning ? " flow" : ""}"/>
    ${pumpIcon(54, 104, d.intakeRunning, t.intake ?? "intake")}
    <path d="M68 104 H120" class="pipe${d.intakeRunning ? " flow" : ""}"/>
    ${pumpIcon(134, 104, d.hppRunning, t.hpp ?? "HPP")}
    <path d="M148 104 H180" class="pipe${d.hppRunning ? " flow" : ""}"/>
    <g class="box ${d.membranesDamaged ? "bad" : d.hppRunning ? "on" : "off"}"><rect x="180" y="80" width="120" height="48" rx="10"/><text x="240" y="100" text-anchor="middle" class="label">${esc(t.train ?? "RO train")}</text><text x="240" y="116" text-anchor="middle" class="label ${pState}">${d.pressure.toFixed(1)} bar</text></g>
    <path d="M300 96 H352" class="pipe${producing ? " flow" : ""}"/>
    ${valve(366, 96, !diverted, diverted ? "DIVERT" : "forward")}
    <path d="M376 96 H420" class="pipe${producing && !diverted ? " flow" : ""}"/>
    <path d="M366 106 V180" class="pipe${producing && diverted ? " flow" : ""}"/><text x="352" y="196" class="label">drain</text>
    <path d="M300 116 H316 V228 H8" class="pipe${d.hppRunning ? " flow" : ""}"/><text x="12" y="222" class="label">${esc(t.outfall ?? "brine")}</text>
    <rect x="420" y="40" width="70" height="130" class="tank"/>
    <rect x="421" y="${170 - fill}" width="68" height="${fill}" class="water"/>
    <text x="455" y="110" text-anchor="middle" class="big">${d.level.toFixed(0)} %</text>
    <text x="455" y="32" text-anchor="middle" class="label">${esc(t.tank ?? "tank")}</text>
    <path d="M455 170 V190 H534" class="pipe flow"/><text x="470" y="206" class="label">${esc(t.city ?? "city")}</text>
    ${shield(250, 140, d.bypass ? "bad" : d.tripped ? "warn" : "ok", sis, d.bypass ? "BYPASSED" : d.tripped ? "TRIPPED" : "armed")}
    <text x="8" y="244" class="label">${Math.round(d.permeateFlow)} m³/h at ${d.recoveryActual.toFixed(1)} % recovery, permeate ${Math.round(d.trueCond)} µS/cm (analyser ${Math.round(d.measuredCond)})${d.offSpecForward ? ", OFF-SPEC TO THE CITY" : ""}${d.membranesDamaged ? ", MEMBRANES DAMAGED" : ""}</text>
  </svg>`;
}

function substationMimic(sim: Sim, s: Substation): string {
  const t = s.tags;
  const prot = sim.safetyName ?? "PROT";
  const hv = s.hvLive;
  const lv = s.busLive;
  const br = (x: number, y: number, closed: boolean) => `<rect x="${x - 7}" y="${y - 7}" width="14" height="14" class="breaker${closed ? " closed" : ""}"/>`;
  const feeder = (f: "f1" | "f2" | "f3", x: number) => {
    const live = s.feederLive(f) && !(f === "f2" && s.earthF2);
    const name = t[`${f}name`] ?? "";
    return `<path d="M${x} 150 V164" class="feed${lv ? " live" : ""}"/>${br(x, 171, s.cb[f])}<path d="M${x} 178 V206" class="feed${live ? " live" : ""}"/>
      ${f === "f2" && s.earthF2 ? `<path d="M${x} 196 H${x + 16} V204 M${x + 10} 207 H${x + 22}" class="feed"/>` : ""}
      <text x="${x}" y="222" text-anchor="middle" class="label${live ? "" : " bad"}">${esc(t[f] ?? f)} ${live ? "on" : s.earthF2 && f === "f2" ? "earthed" : "OFF"}</text><text x="${x}" y="236" text-anchor="middle" class="label">${esc(name)}</text>`;
  };
  const tx = (x: number, inService: boolean) => `<g class="txsym ${inService ? "on" : "off"}"><circle cx="${x}" cy="104" r="9"/><circle cx="${x}" cy="116" r="9"/></g>`;
  return `<svg class="mimic" viewBox="0 0 540 250" width="100%">
    <text x="110" y="14" text-anchor="middle" class="label">grid ${esc(t.line1 ?? "L1")}</text><text x="330" y="14" text-anchor="middle" class="label">grid ${esc(t.line2 ?? "L2")}</text>
    <path d="M110 20 V34" class="feed live"/>${br(110, 41, s.cb.l1)}<path d="M110 48 V62" class="feed${s.cb.l1 ? " live" : ""}"/>
    <path d="M330 20 V34" class="feed live"/>${br(330, 41, s.cb.l2)}<path d="M330 48 V62" class="feed${s.cb.l2 ? " live" : ""}"/>
    <path d="M70 62 H380" class="busbar${hv ? " live" : ""}"/><text x="386" y="66" class="label">132 kV</text>
    <path d="M160 62 V74" class="feed${hv ? " live" : ""}"/>${br(160, 81, s.cb.t1)}${tx(160, hv && s.cb.t1 && !s.txDamaged)}<path d="M160 125 V150" class="feed${hv && s.cb.t1 ? " live" : ""}"/>
    <path d="M280 62 V74" class="feed${hv ? " live" : ""}"/>${br(280, 81, s.cb.t2)}${tx(280, hv && s.cb.t2 && !s.txDamaged)}<path d="M280 125 V150" class="feed${hv && s.cb.t2 ? " live" : ""}"/>
    <text x="174" y="114" class="label">${esc(t.tx1 ?? "T1")}</text><text x="294" y="114" class="label">${esc(t.tx2 ?? "T2")}</text>
    <path d="M50 150 H490" class="busbar${lv ? " live" : ""}"/><text x="494" y="154" class="label">33 kV</text>
    ${feeder("f1", 110)}${feeder("f2", 270)}${feeder("f3", 430)}
    ${shield(490, 20, s.protBlock ? "bad" : s.protTripped ? "warn" : "ok", prot, s.protBlock ? "BLOCKED" : s.fault ? "FAULT" : "armed")}
    <text x="8" y="100" class="label${s.temp > s.params.tempAlarm ? " bad" : ""}">${Math.round(s.loading)} %, ${Math.round(s.temp)} °C</text>
    <text x="8" y="248" class="label">${lv ? `${s.voltage.toFixed(1)} kV, ` : "BUS DEAD, "}${Math.round(s.served)} of ${Math.round(s.demand)} MW supplied, ${s.frequency.toFixed(2)} Hz${s.txDamaged ? ", TRANSFORMERS DAMAGED" : ""}</text>
  </svg>`;
}

function foodMimic(sim: Sim, f: FoodLine): string {
  const t = f.tags;
  const p = f.params;
  const ccp = sim.safetyName ?? "CCP";
  const div = f.diverting;
  const fwd = f.forward;
  const tState = !f.pumpRunning ? "" : f.temp < p.legalMin ? "bad" : f.temp < p.legalMin + 1 ? "warn" : "";
  return `<svg class="mimic" viewBox="0 0 540 270" width="100%">
    <rect x="8" y="70" width="56" height="70" class="tank"/>
    <rect x="9" y="96" width="54" height="43" class="water"/>
    <text x="36" y="62" text-anchor="middle" class="label">balance</text>
    <text x="36" y="122" text-anchor="middle" class="label${f.brixOk ? "" : " bad"}">${f.brixNow.toFixed(1)} °Bx</text>
    <path d="M64 104 H86" class="pipe${f.pumpRunning ? " flow" : ""}"/>
    ${pumpIcon(100, 104, f.pumpRunning, t.pump ?? "pump")}
    <path d="M114 104 H140" class="pipe${f.pumpRunning ? " flow" : ""}"/>
    <g class="box ${f.pumpRunning && f.steamAuto && !f.highTripped ? "on" : "off"}"><rect x="140" y="80" width="90" height="48" rx="4"/><text x="185" y="100" text-anchor="middle" class="label">${esc(t.pasteuriser ?? "pasteuriser")}</text><text x="185" y="116" text-anchor="middle" class="label ${tState}">${f.temp.toFixed(1)} °C</text></g>
    <path d="M230 104 H240 V90 H254 V118 H268 V90 H282 V104 H312" class="pipe${f.pumpRunning ? " flow" : ""}"/>
    ${valve(326, 104, !div, f.bypass ? "BYPASS" : div ? "DIVERT" : "forward")}
    <path d="M326 114 V226 H36 V140" class="pipe${f.pumpRunning && div ? " flow" : ""}"/>
    <path d="M336 104 H384" class="pipe${fwd ? " flow" : ""}"/>
    <g class="box ${f.fillerRunning ? "on" : "off"}"><circle cx="410" cy="104" r="26"/><text x="410" y="101" text-anchor="middle" class="label">${esc(t.filler ?? "filler")}</text><text x="410" y="116" text-anchor="middle" class="label${f.fillerRunning ? "" : " bad"}">${f.fillerRunning ? `${f.speed}/min` : "stopped"}</text></g>
    <path d="M436 104 H470" class="pipe${f.fillerRunning ? " flow" : ""}"/>
    <text x="474" y="100" class="label">${esc(t.inspection ?? "QC")}</text><text x="474" y="114" class="label">${f.rejectPct.toFixed(1)} % rej</text>
    ${shield(250, 140, f.bypass ? "bad" : div ? "warn" : "ok", ccp, f.bypass ? "BYPASSED" : div ? "diverting" : "armed")}
    <text x="8" y="248" class="label">${Math.floor(f.bottlesGood)} bottles filled${f.bottlesUnsafe >= 1 ? `, ${Math.floor(f.bottlesUnsafe)} UNSAFE` : ""}${f.bottlesOffSpec >= 1 ? `, ${Math.floor(f.bottlesOffSpec)} off spec` : ""}</text>
    <text x="8" y="264" class="label${f.unsafeForward ? " bad" : ""}">${f.unsafeForward ? "UNDER-PASTEURISED JUICE GOING TO THE FILLER" : div ? "juice diverted back to the balance tank" : `legal minimum ${p.legalMin.toFixed(1)} °C`}</text>
  </svg>`;
}

function picture(sim: Sim): string {
  const m = sim.plant;
  if (m instanceof WaterTank) return waterMimic(sim, m);
  if (m instanceof GasCompressor) return gasMimic(sim, m);
  if (m instanceof DcCooling) return dcMimic(sim, m);
  if (m instanceof MetroLine) return metroMimic(sim, m);
  if (m instanceof DesalRo) return desalMimic(sim, m);
  if (m instanceof Substation) return substationMimic(sim, m);
  if (m instanceof FoodLine) return foodMimic(sim, m);
  return "";
}

function spark(values: number[], max: number, cls: string): string {
  if (values.length < 2) return `<svg class="spark" viewBox="0 0 200 40" width="100%"><text x="4" y="24" class="label">collecting…</text></svg>`;
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * 200).toFixed(1)},${(38 - (Math.min(Math.max(v, 0), max) / max) * 36).toFixed(1)}`).join(" ");
  return `<svg class="spark" viewBox="0 0 200 40" width="100%" preserveAspectRatio="none"><polyline points="${pts}" class="${cls}"/></svg>`;
}

/** Flows the backup centre needs once it takes over, while the main centre still has control. */
function standbyHtml(sim: Sim): string {
  const sb = sim.site.standby;
  const list = sim.standbyFlows();
  if (!sb || !list.length) return "";
  return `<h3>Takeover flows (${list.filter((f) => f.ok).length}/${list.length} ready)</h3>
  <p class="meta">Needed once the ${esc(sb.backupName)} takes over. Until then it stays passive, so its rules can be switched off; ready means they would work once switched on.</p>
  <ul class="results">${list.map((f) => `<li class="${f.ok ? "ok" : "bad"}">${esc(f.flow.title)}${f.ok ? "" : `<span class="detail">${esc(f.reason)}</span>`}</li>`).join("")}</ul>`;
}

export function plantPanel(sim: Sim): string {
  const flows = sim.requiredFlows();
  const risks = sim.risks();
  const alarms = sim.plant.alarms();
  const trend = sim.trend.slice(-120);
  const open = sim.alerts.filter((a) => !a.acked).slice(-8).reverse();
  const minutes = Math.max(1, Math.round((trend.length * 5) / 60));
  const trends = sim.plant.trends
    .map((tr, i) => `<div><span class="meta">${esc(tr.label)}${i === 0 ? `, last ${minutes} min` : ""}</span>${spark(trend.map((x) => x.values[i] ?? 0), tr.max, i === 0 ? "lvl" : "cl")}</div>`)
    .join("");
  const readouts = sim.readouts();
  return `<h2>${esc(sim.site.name)}</h2>
  <h3>Process</h3>
  ${picture(sim)}
  <div class="trends">${trends}</div>
  <table class="readouts">${readouts.map((r) => `<tr><td>${esc(r.label)}</td><td class="st-${r.state}">${esc(r.text)}</td><td class="meta">${esc(r.note ?? "")}</td></tr>`).join("")}</table>
  ${alarms.length ? `<ul class="alarms">${alarms.map((a) => `<li class="sev-${a.severity}">${esc(a.text)}</li>`).join("")}</ul>` : `<p class="meta">No process alarms.</p>`}
  ${sim.site.standby && sim.takeover ? `<div class="notice warn">The ${esc(sim.site.standby.centre)} is lost and ${esc(sim.site.standby.backup)} at the ${esc(sim.site.standby.backupName)} has taken over. Flows through hosts at the ${esc(sim.site.standby.centre)} are paused. Type <code>takeover end</code> to bring it back.</div>` : ""}
  <h3>Plant data flows (${flows.filter((f) => f.ok).length}/${flows.length})</h3>
  <ul class="results">${flows.map((f) => `<li class="${f.ok ? "ok" : "bad"}">${esc(f.flow.title)}${f.ok ? "" : `<span class="detail">${esc(f.reason)}</span>`}</li>`).join("")}</ul>
  ${standbyHtml(sim)}
  <h3>Security checks (${risks.filter((r) => r.ok).length}/${risks.length})</h3>
  <ul class="results">${risks.map((r) => `<li class="${r.ok ? "ok" : "bad"}">${esc(r.title)}<span class="detail">${esc(r.detail)}</span></li>`).join("")}</ul>
  <h3>Open alerts</h3>
  ${open.length ? `<ul class="alert-list">${open.map((a) => `<li class="sev-${a.severity}"><code>${esc(a.id)}</code> ${esc(a.title)}${a.src ? ` <span class="meta">from ${esc(a.src)}</span>` : ""}</li>`).join("")}</ul><p class="meta">Details in the terminal: <code>alerts show ID</code></p>` : `<p class="meta">No open alerts.</p>`}`;
}

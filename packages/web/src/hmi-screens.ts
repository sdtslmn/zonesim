// HMI screen definitions for the built-in process models: the overview
// graphic, the equipment you can click, their faceplates and the alarms.
//
// Everything is read from what the HMI host last polled (sim.hmiValues), not
// from the real process, and every command is a Modbus write from the HMI
// host to its controller. The screens follow the high-performance HMI style:
// grey, calm, colour only for alarms, and magenta for values the HMI cannot
// trust because it lost communication.

import type { Sim } from "@zonesim/core";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export interface Ctx {
  sim: Sim;
  tags: Record<string, string>;
  params: Record<string, number>;
  /** Raw value the HMI holds for a signal; NaN when no controller it polls has it. */
  v(signal: string): number;
  /** True when the HMI reads the signal at all. */
  has(signal: string): boolean;
  /** True when the value is recent (the controller answered lately). */
  fresh(signal: string): boolean;
  /** Is this object selected (for the outline)? */
  selected(id: string): boolean;
  /** Highest unacknowledged or active alarm priority on an object, if any. */
  alarmOn(id: string): { prio: number; unacked: boolean } | undefined;
}

export interface Row {
  label: string;
  /** A number: signal, scale (raw / scale = value), digits and unit. */
  sig?: string;
  scale?: number;
  digits?: number;
  unit?: string;
  /** A state: text for 1 and 0. */
  on?: string;
  off?: string;
  /** Show the 1 state as abnormal. */
  bad?: boolean;
}

export type Control =
  | {
      kind: "pair";
      sig: string;
      label: string;
      /** Button text for writing 1, then 0. */
      one: string;
      zero: string;
      /** Ask before writing this value. */
      confirm?: { value: 0 | 1; text: string };
      /** Undefined when allowed, or why not. */
      blocked?: (c: Ctx) => string | undefined;
    }
  | {
      kind: "setpoint";
      sig: string;
      label: string;
      scale: number;
      digits: number;
      unit: string;
      min: number;
      max: number;
      blocked?: (c: Ctx) => string | undefined;
      /** Extra check on the value typed, in engineering units. */
      check?: (c: Ctx, value: number) => string | undefined;
    };

export interface HmiObject {
  id: string;
  tag: string;
  title: string;
  rows: Row[];
  controls: Control[];
  note?: (c: Ctx) => string | undefined;
}

export interface HmiAlarm {
  id: string;
  /** 1 urgent, 2 high, 3 low. */
  prio: 1 | 2 | 3;
  text: string;
  obj?: string;
  active: (c: Ctx) => boolean;
}

export interface ScreenDef {
  objects: HmiObject[];
  alarms: HmiAlarm[];
  svg: (c: Ctx) => string;
}

// ---------------------------------------------------------------- drawing helpers

const on = (c: Ctx, sig: string) => c.v(sig) >= 1;

function num(c: Ctx, sig: string, scale: number, digits: number): string {
  if (!c.has(sig)) return "----";
  const v = c.v(sig);
  return Number.isFinite(v) ? (v / scale).toFixed(digits) : "----";
}

/** A value box: white field, value right-aligned, unit beside it. */
function box(c: Ctx, x: number, y: number, sig: string, scale: number, digits: number, unit: string, opts: { w?: number; tag?: string; alarm?: boolean } = {}): string {
  const w = opts.w ?? 58;
  const stale = c.has(sig) && !c.fresh(sig);
  const cls = `hv${stale ? " stale" : ""}${opts.alarm ? " alarm" : ""}${!c.has(sig) ? " none" : ""}`;
  const tag = opts.tag ? `<text x="${x}" y="${y - 4}" class="h-tag">${esc(opts.tag)}</text>` : "";
  return `${tag}<rect x="${x}" y="${y}" width="${w}" height="18" class="${cls}"/><text x="${x + w - 4}" y="${y + 13}" text-anchor="end" class="h-val${stale ? " stale" : ""}">${num(c, sig, scale, digits)}</text><text x="${x + w + 4}" y="${y + 13}" class="h-unit">${esc(unit)}</text>`;
}

/** An alarm indicator: priority 1 red square, 2 amber triangle, 3 blue circle. Blinks while unacknowledged. */
function alarmMark(c: Ctx, id: string, x: number, y: number): string {
  const a = c.alarmOn(id);
  if (!a) return "";
  const cls = `h-alm p${a.prio}${a.unacked ? " blink" : ""}`;
  const shape =
    a.prio === 1
      ? `<rect x="${x - 8}" y="${y - 8}" width="16" height="16"/>`
      : a.prio === 2
        ? `<path d="M${x} ${y - 9} L${x + 9} ${y + 7} L${x - 9} ${y + 7} Z"/>`
        : `<circle cx="${x}" cy="${y}" r="8"/>`;
  return `<g class="${cls}">${shape}<text x="${x}" y="${y + 4}" text-anchor="middle">${a.prio}</text></g>`;
}

/** A clickable piece of equipment. */
function obj(c: Ctx, id: string, inner: string, hit: { x: number; y: number; w: number; h: number }): string {
  return `<g class="h-obj${c.selected(id) ? " sel" : ""}" data-obj="${id}" tabindex="0" role="button"><rect class="h-hit" x="${hit.x}" y="${hit.y}" width="${hit.w}" height="${hit.h}" rx="4"/>${inner}</g>`;
}

function pump(x: number, y: number, running: boolean, stale: boolean): string {
  return `<g class="h-pump${running ? " run" : ""}${stale ? " stale" : ""}"><circle cx="${x}" cy="${y}" r="15"/><path d="M${x - 6} ${y - 9} L${x + 10} ${y} L${x - 6} ${y + 9} Z"/></g>`;
}

function valve(x: number, y: number, open: boolean, vertical = false): string {
  const d = vertical ? `M${x - 9} ${y - 11} L${x + 9} ${y - 11} L${x - 9} ${y + 11} L${x + 9} ${y + 11} Z` : `M${x - 11} ${y - 9} L${x - 11} ${y + 9} L${x + 11} ${y - 9} L${x + 11} ${y + 9} Z`;
  return `<path class="h-valve${open ? "" : " closed"}" d="${d}"/>`;
}

const label = (x: number, y: number, text: string, cls = "h-label", anchor = "start") => `<text x="${x}" y="${y}" class="${cls}" text-anchor="${anchor}">${esc(text)}</text>`;
const state = (x: number, y: number, text: string, bad = false, anchor = "middle", inv = false) => `<text x="${x}" y="${y}" class="h-state${bad ? " bad" : ""}${inv ? " inv" : ""}" text-anchor="${anchor}">${esc(text)}</text>`;

/** Blocked while in auto (for manual-only commands). */
const manualOnly = (modeSig: string, why: string) => (c: Ctx) => (on(c, modeSig) ? why : undefined);
const autoOnly = (modeSig: string, why: string) => (c: Ctx) => (on(c, modeSig) ? undefined : why);

// ---------------------------------------------------------------- water treatment

function water(sim: Sim): ScreenDef {
  const t = sim.plant.tags;
  const p = sim.plant.params;
  const sis = sim.safetyName ?? "SIS";
  const objects: HmiObject[] = [
    {
      id: "pump",
      tag: t.pump ?? "P-101",
      title: "Inlet pump",
      rows: [
        { label: "State", sig: "pump.running", on: "Running", off: "Stopped" },
        { label: "Mode", sig: "control.auto", on: "Auto (level control)", off: "Manual" },
        { label: "Manual command", sig: "pump.command", on: "Start", off: "Stop" },
      ],
      controls: [
        { kind: "pair", sig: "control.auto", label: "Mode", one: "Auto", zero: "Manual" },
        { kind: "pair", sig: "pump.command", label: "Pump", one: "Start", zero: "Stop", blocked: manualOnly("control.auto", "In auto the PLC starts and stops the pump on the level setpoints. Switch to manual first.") },
      ],
    },
    {
      id: "tank",
      tag: t.tank ?? "T-101",
      title: "Storage tank",
      rows: [
        { label: "Level", sig: "level", scale: 10, digits: 1, unit: "%" },
        { label: "Pump start level", sig: "setpoint.start", scale: 10, digits: 1, unit: "%" },
        { label: "Pump stop level", sig: "setpoint.stop", scale: 10, digits: 1, unit: "%" },
        { label: "High alarm", sig: "alarm.high", on: "Active", off: "Normal", bad: true },
        { label: "Low alarm", sig: "alarm.low", on: "Active", off: "Normal", bad: true },
      ],
      controls: [
        { kind: "setpoint", sig: "setpoint.start", label: "Start level", scale: 10, digits: 1, unit: "%", min: 5, max: Math.max(10, p.highAlarm - 10), check: (c, v) => (v * 10 >= c.v("setpoint.stop") ? `The start level must be below the stop level (${num(c, "setpoint.stop", 10, 1)} %).` : undefined) },
        { kind: "setpoint", sig: "setpoint.stop", label: "Stop level", scale: 10, digits: 1, unit: "%", min: 10, max: p.highAlarm, check: (c, v) => (v * 10 <= c.v("setpoint.start") ? `The stop level must be above the start level (${num(c, "setpoint.start", 10, 1)} %).` : undefined) },
      ],
      note: () => `The setpoints apply in auto mode. The HMI keeps the stop level at or below the high alarm (${p.highAlarm} %).`,
    },
    {
      id: "dosing",
      tag: t.dosing ?? "P-201",
      title: "Chlorine dosing",
      rows: [
        { label: "State", sig: "dosing.running", on: "Running", off: "Stopped" },
        { label: "Enabled", sig: "dosing.enable", on: "Yes", off: "No" },
        { label: "Chlorine residual", sig: "chlorine", scale: 100, digits: 2, unit: "mg/L" },
        { label: "Setpoint", sig: "setpoint.chlorine", scale: 100, digits: 2, unit: "mg/L" },
      ],
      controls: [
        { kind: "pair", sig: "dosing.enable", label: "Dosing", one: "Start", zero: "Stop", confirm: { value: 0, text: "Stop chlorine dosing? The residual will fall and the water may become unsafe to drink." } },
        { kind: "setpoint", sig: "setpoint.chlorine", label: "Setpoint", scale: 100, digits: 2, unit: "mg/L", min: p.chlorineLow, max: p.chlorineHigh },
      ],
    },
    {
      id: "sis",
      tag: sis,
      title: "Safety instrumented system",
      rows: [
        { label: "High-high trip", sig: "sis.tripped", on: "Tripped", off: "Armed", bad: true },
        { label: "Bypass", sig: "sis.bypassed", on: "Bypassed", off: "Not bypassed", bad: true },
        { label: "Independent level", sig: "sis.level", scale: 10, digits: 1, unit: "%" },
        { label: "Trip level", sig: "sis.trip_level", scale: 10, digits: 1, unit: "%" },
      ],
      controls: [],
      note: () => "The safety system is independent of the PLC. The HMI shows its state but cannot change it: bypasses are set from the engineering workstation, under a permit.",
    },
  ];
  const alarms: HmiAlarm[] = [
    { id: "overflow", prio: 1, text: `${t.tank ?? "Tank"} overflowing`, obj: "tank", active: (c) => on(c, "alarm.overflow") },
    { id: "sis-bypass", prio: 1, text: `${sis} high-high trip bypassed`, obj: "sis", active: (c) => on(c, "sis.bypassed") },
    { id: "sis-trip", prio: 1, text: `${sis} trip: inlet pump held off`, obj: "sis", active: (c) => on(c, "sis.tripped") },
    { id: "cl-low", prio: 1, text: "Chlorine low: water may be unsafe", obj: "dosing", active: (c) => c.has("chlorine") && c.v("chlorine") < p.chlorineLow * 100 },
    { id: "high", prio: 2, text: `${t.tank ?? "Tank"} level high`, obj: "tank", active: (c) => on(c, "alarm.high") },
    { id: "low", prio: 2, text: `${t.tank ?? "Tank"} level low`, obj: "tank", active: (c) => on(c, "alarm.low") },
    { id: "cl-high", prio: 2, text: "Chlorine high: overdosing", obj: "dosing", active: (c) => c.has("chlorine") && c.v("chlorine") > p.chlorineHigh * 100 },
    { id: "dosing-off", prio: 3, text: "Chlorine dosing disabled", obj: "dosing", active: (c) => c.has("dosing.enable") && !on(c, "dosing.enable") },
  ];
  const svg = (c: Ctx) => {
    const run = on(c, "pump.running");
    const dose = on(c, "dosing.running");
    const lvl = Math.min(100, Math.max(0, c.v("level") / 10)) || 0;
    const tx = 300;
    const ty = 60;
    const tw = 120;
    const th = 190;
    const mark = (sig: string, name: string, cls = "") => {
      if (!c.has(sig)) return "";
      const y = ty + th - (th * Math.min(Math.max(c.v(sig), 0), 1000)) / 1000;
      return `<line x1="${tx + tw}" y1="${y}" x2="${tx + tw + 9}" y2="${y}" class="h-mark ${cls}"/><text x="${tx + tw + 13}" y="${y + 4}" class="h-small ${cls}">${name} ${num(c, sig, 10, 1)}</text>`;
    };
    const sisBad = on(c, "sis.bypassed") || on(c, "sis.tripped");
    return `<svg class="hmi-svg" viewBox="0 0 720 330" width="100%">
      ${label(20, 141, (t.source ?? "source").toUpperCase(), "h-small")}
      <path d="M20 150 H95" class="h-pipe${run ? " flow" : ""}"/>
      <path d="M125 150 H200 V80 H${tx}" class="h-pipe${run ? " flow" : ""}"/>
      ${obj(c, "pump", `${pump(110, 150, run, !c.fresh("pump.running"))}${label(110, 186, t.pump ?? "P-101", "h-tagname", "middle")}${state(110, 200, run ? "RUN" : "STOP")}${state(110, 122, on(c, "control.auto") ? "AUTO" : "MAN")}${alarmMark(c, "pump", 136, 128)}`, { x: 86, y: 108, w: 50, h: 98 })}
      <path d="M125 262 H260 V232 H${tx}" class="h-pipe thin${dose ? " flow" : ""}"/>
      ${obj(c, "dosing", `${pump(110, 262, dose, !c.fresh("dosing.running"))}${label(110, 298, t.dosing ?? "P-201", "h-tagname", "middle")}${state(110, 312, dose ? "RUN" : "STOP")}${alarmMark(c, "dosing", 138, 244)}`, { x: 86, y: 240, w: 56, h: 78 })}
      ${obj(
        c,
        "tank",
        `<rect x="${tx}" y="${ty}" width="${tw}" height="${th}" class="h-vessel"/>
        <rect x="${tx + 1}" y="${ty + th - (th * lvl) / 100}" width="${tw - 2}" height="${(th * lvl) / 100}" class="h-fill${c.fresh("level") ? "" : " stale"}"/>
        ${label(tx + tw / 2, ty - 10, t.tank ?? "T-101", "h-tagname", "middle")}
        ${box(c, tx + 26, ty + th / 2 - 9, "level", 10, 1, "%", { w: 58, alarm: on(c, "alarm.high") || on(c, "alarm.low") })}
        ${mark("setpoint.stop", "STOP")}${mark("setpoint.start", "START")}${mark("sis.trip_level", "SIS", "trip")}
        ${alarmMark(c, "tank", tx - 14, ty + 10)}`,
        { x: tx - 24, y: ty - 26, w: tw + 110, h: th + 32 },
      )}
      <path d="M${tx + tw / 2} ${ty + th} V290 H700" class="h-pipe flow"/>
      ${label(700, 281, (t.consumer ?? "consumers").toUpperCase(), "h-small", "end")}
      ${obj(c, "dosing", `<path d="M546 290 V276" class="h-pipe thin"/>${box(c, 520, 258, "chlorine", 100, 2, "mg/L", { w: 52, tag: "AIT-201 CHLORINE", alarm: c.has("chlorine") && (c.v("chlorine") < p.chlorineLow * 100 || c.v("chlorine") > p.chlorineHigh * 100) })}`, { x: 512, y: 242, w: 110, h: 40 })}
      ${obj(
        c,
        "sis",
        `<rect x="540" y="60" width="150" height="96" class="h-panel${sisBad ? " bad" : ""}"/>
        ${label(552, 80, `${sis}  SAFETY`, "h-tagname")}
        ${state(552, 102, on(c, "sis.bypassed") ? "BYPASSED" : on(c, "sis.tripped") ? "TRIPPED" : "ARMED", sisBad, "start")}
        ${box(c, 552, 116, "sis.level", 10, 1, "%", { w: 50, tag: "" })}
        ${label(628, 129, "LT-102", "h-small")}
        ${alarmMark(c, "sis", 676, 76)}`,
        { x: 534, y: 54, w: 162, h: 108 },
      )}
    </svg>`;
  };
  return { objects, alarms, svg };
}

// ---------------------------------------------------------------- gas compressor

function gas(sim: Sim): ScreenDef {
  const t = sim.plant.tags;
  const p = sim.plant.params;
  const esd = sim.safetyName ?? "ESD";
  const objects: HmiObject[] = [
    {
      id: "compressor",
      tag: t.compressor ?? "K-101",
      title: "Compressor",
      rows: [
        { label: "State", sig: "compressor.running", on: "Running", off: "Stopped" },
        { label: "Speed", sig: "speed", scale: 10, digits: 1, unit: "%" },
        { label: "Mode", sig: "control.auto", on: "Auto (pressure control)", off: "Manual speed" },
        { label: "Suction pressure", sig: "pressure.suction", scale: 10, digits: 1, unit: "bar" },
        { label: "Discharge pressure", sig: "pressure.discharge", scale: 10, digits: 1, unit: "bar" },
        { label: "Pressure setpoint", sig: "setpoint.discharge", scale: 10, digits: 1, unit: "bar" },
        { label: "Station flow", sig: "flow", scale: 1, digits: 0, unit: "kSm³/h" },
      ],
      controls: [
        { kind: "pair", sig: "compressor.run", label: "Compressor", one: "Start", zero: "Stop", confirm: { value: 0, text: `Stop ${t.compressor ?? "the compressor"}? Downstream pressure will fall.` } },
        { kind: "pair", sig: "control.auto", label: "Mode", one: "Auto", zero: "Manual" },
        { kind: "setpoint", sig: "setpoint.discharge", label: "Pressure setpoint", scale: 10, digits: 1, unit: "bar", min: p.lowAlarm, max: p.highAlarm - 1, blocked: autoOnly("control.auto", "The pressure setpoint applies in auto. In manual you set the speed.") },
        { kind: "setpoint", sig: "setpoint.speed", label: "Manual speed", scale: 10, digits: 1, unit: "%", min: 0, max: 100, blocked: manualOnly("control.auto", "In auto the speed follows the pressure setpoint. Switch to manual first.") },
      ],
      note: () => `The HMI keeps the pressure setpoint between the low alarm (${p.lowAlarm} bar) and just under the high alarm (${p.highAlarm} bar).`,
    },
    {
      id: "antisurge",
      tag: t.recycle ?? "UV-101",
      title: "Anti-surge recycle valve",
      rows: [
        { label: "Position", sig: "recycle", scale: 10, digits: 1, unit: "% open" },
        { label: "Surge margin", sig: "surge.margin", scale: 1, digits: 0, unit: "%" },
        { label: "Mode", sig: "antisurge.auto", on: "Auto (anti-surge control)", off: "Manual" },
        { label: "Surge", sig: "alarm.surge", on: "SURGE", off: "No", bad: true },
      ],
      controls: [
        { kind: "pair", sig: "antisurge.auto", label: "Mode", one: "Auto", zero: "Manual", confirm: { value: 0, text: "Put anti-surge control in manual? Nothing will open the valve if the compressor nears surge." } },
        { kind: "setpoint", sig: "setpoint.recycle", label: "Manual position", scale: 10, digits: 1, unit: "%", min: 0, max: 100, blocked: manualOnly("antisurge.auto", "In auto the anti-surge controller moves the valve. Switch to manual first.") },
      ],
    },
    {
      id: "esd",
      tag: esd,
      title: "Emergency shutdown system",
      rows: [
        { label: "Trip", sig: "sis.tripped", on: "Tripped", off: "Armed", bad: true },
        { label: `${t.esd ?? "ESD valve"}`, sig: "valve.esd_closed", on: "Closed", off: "Open", bad: true },
        { label: "Pressure trip bypass", sig: "sis.bypassed", on: "Bypassed", off: "Not bypassed", bad: true },
        { label: "Independent pressure", sig: "sis.pressure", scale: 10, digits: 1, unit: "bar" },
      ],
      controls: [],
      note: () => "The ESD system is independent of the unit controller. The HMI shows its state but cannot change it.",
    },
    {
      id: "psv",
      tag: t.relief ?? "PSV-103",
      title: "Relief valve",
      rows: [{ label: "State", sig: "alarm.venting", on: "Lifting: venting gas", off: "Closed", bad: true }],
      controls: [],
      note: () => `A spring-loaded valve set at ${p.reliefPressure} bar. It is the last layer of protection and has no remote control.`,
    },
  ];
  const alarms: HmiAlarm[] = [
    { id: "surge", prio: 1, text: `${t.compressor ?? "Compressor"} in surge`, obj: "compressor", active: (c) => on(c, "alarm.surge") },
    { id: "venting", prio: 1, text: `${t.relief ?? "Relief valve"} lifting: gas venting`, obj: "psv", active: (c) => on(c, "alarm.venting") },
    { id: "esd-trip", prio: 1, text: `${esd} trip: ${t.esd ?? "ESD valve"} closed`, obj: "esd", active: (c) => on(c, "sis.tripped") },
    { id: "esd-bypass", prio: 1, text: `${esd} pressure trip bypassed`, obj: "esd", active: (c) => on(c, "sis.bypassed") },
    { id: "high-pressure", prio: 2, text: "Discharge pressure high", obj: "compressor", active: (c) => on(c, "alarm.high_pressure") },
    { id: "low-margin", prio: 3, text: "Surge margin low", obj: "antisurge", active: (c) => c.has("surge.margin") && on(c, "compressor.running") && c.v("surge.margin") > 0 && c.v("surge.margin") < 5 },
    { id: "antisurge-manual", prio: 3, text: "Anti-surge control in manual", obj: "antisurge", active: (c) => c.has("antisurge.auto") && !on(c, "antisurge.auto") },
  ];
  const svg = (c: Ctx) => {
    const run = on(c, "compressor.running");
    const esdClosed = on(c, "valve.esd_closed");
    const recycleOpen = c.v("recycle") > 5;
    const flowing = c.v("flow") > 0;
    const esdBad = on(c, "sis.tripped") || on(c, "sis.bypassed");
    return `<svg class="hmi-svg" viewBox="0 0 720 350" width="100%">
      ${label(20, 180, (t.source ?? "upstream").toUpperCase(), "h-small")}
      <path d="M20 160 H275" class="h-pipe${flowing ? " flow" : ""}"/>
      <path d="M345 160 H700" class="h-pipe${flowing && !esdClosed ? " flow" : ""}"/>
      ${label(700, 180, (t.consumer ?? "downstream").toUpperCase(), "h-small", "end")}
      ${obj(c, "compressor", `${box(c, 120, 124, "pressure.suction", 10, 1, "bar", { tag: "PT-100" })}`, { x: 114, y: 108, w: 104, h: 40 })}
      ${obj(
        c,
        "compressor",
        `<path d="M275 128 L345 145 L345 175 L275 192 Z" class="h-machine${run ? " run" : ""}${c.fresh("compressor.running") ? "" : " stale"}"/>
        ${label(310, 116, t.compressor ?? "K-101", "h-tagname", "middle")}
        ${state(310, 208, `${run ? "RUN" : "STOP"}  ${on(c, "control.auto") ? "AUTO" : "MAN"}`)}
        ${box(c, 282, 226, "speed", 10, 1, "%", { w: 46, tag: "SI-101" })}
        ${alarmMark(c, "compressor", 352, 124)}`,
        { x: 266, y: 100, w: 92, h: 152 },
      )}
      ${obj(c, "compressor", `${box(c, 380, 124, "pressure.discharge", 10, 1, "bar", { tag: "PT-101", alarm: on(c, "alarm.high_pressure") })}${label(380, 188, `SP ${num(c, "setpoint.discharge", 10, 1)} bar`, "h-small")}`, { x: 374, y: 108, w: 104, h: 86 })}
      ${obj(
        c,
        "psv",
        `<path d="M500 160 V112" class="h-pipe thin"/><path d="M490 112 L510 112 L500 96 Z" class="h-psv${on(c, "alarm.venting") ? " bad" : ""}"/>${label(516, 104, t.relief ?? "PSV-103", "h-tagname")}${on(c, "alarm.venting") ? state(516, 120, "VENTING", true, "start") : ""}${alarmMark(c, "psv", 484, 92)}`,
        { x: 484, y: 84, w: 92, h: 66 },
      )}
      ${obj(c, "esd", `${valve(570, 160, !esdClosed)}${label(570, 196, t.esd ?? "SDV-102", "h-tagname", "middle")}${state(570, 210, esdClosed ? "CLOSED" : "OPEN", esdClosed)}`, { x: 548, y: 142, w: 44, h: 74 })}
      ${obj(c, "compressor", `${box(c, 622, 124, "flow", 1, 0, "kSm³/h", { w: 44, tag: "FI-101" })}`, { x: 616, y: 108, w: 100, h: 40 })}
      ${obj(
        c,
        "esd",
        `<rect x="530" y="240" width="160" height="70" class="h-panel${esdBad ? " bad" : ""}"/>
        ${label(542, 260, `${esd}  ESD`, "h-tagname")}
        ${state(542, 282, on(c, "sis.bypassed") ? "BYPASSED" : on(c, "sis.tripped") ? "TRIPPED" : "ARMED", esdBad, "start")}
        ${box(c, 610, 272, "sis.pressure", 10, 1, "bar", { w: 46 })}
        ${alarmMark(c, "esd", 676, 256)}`,
        { x: 524, y: 234, w: 172, h: 82 },
      )}
      <path d="M440 160 V300 H200 V160" class="h-pipe thin${recycleOpen && run ? " flow" : ""}"/>
      ${obj(
        c,
        "antisurge",
        `${valve(320, 300, recycleOpen)}${label(320, 284, t.recycle ?? "UV-101", "h-tagname", "end")}
        ${state(328, 284, on(c, "antisurge.auto") ? "AUTO" : "MAN", !on(c, "antisurge.auto"), "start")}
        ${box(c, 232, 314, "recycle", 10, 1, "% open", { w: 46 })}
        ${box(c, 352, 314, "surge.margin", 1, 0, "% margin", { w: 32 })}
        ${alarmMark(c, "antisurge", 300, 276)}`,
        { x: 222, y: 270, w: 220, h: 70 },
      )}
    </svg>`;
  };
  return { objects, alarms, svg };
}

// ---------------------------------------------------------------- data centre cooling

function dc(sim: Sim): ScreenDef {
  const t = sim.plant.tags;
  const p = sim.plant.params;
  const panel = sim.roleHost("sis")?.name ?? "fire panel";
  const chiller = (n: 1 | 2): HmiObject => ({
    id: `ch${n}`,
    tag: t[`chiller${n}`] ?? `CH-${n}`,
    title: "Chiller",
    rows: [
      { label: "State", sig: `chiller${n}.running`, on: "Running", off: "Stopped" },
      { label: "Available for duty", sig: `chiller${n}.enable`, on: "Yes", off: "No (out of service)" },
    ],
    controls: [
      { kind: "pair", sig: `chiller${n}.enable`, label: "Duty", one: "Enable", zero: "Disable", confirm: { value: 0, text: `Take ${t[`chiller${n}`] ?? `CH-${n}`} out of service? The hall loses its N+1 redundancy.` } },
    ],
    note: (c) => (on(c, "control.auto") ? "In auto the controller runs the chillers it needs and keeps one in reserve." : "In manual every enabled chiller runs."),
  });
  const objects: HmiObject[] = [
    chiller(1),
    chiller(2),
    {
      id: "pump",
      tag: t.pump ?? "CHWP-1",
      title: "Chilled water pumps",
      rows: [
        { label: "State", sig: "pump.running", on: "Running", off: "Stopped" },
        { label: "Command", sig: "pump.run", on: "Run", off: "Stop" },
      ],
      controls: [{ kind: "pair", sig: "pump.run", label: "Pumps", one: "Start", zero: "Stop", confirm: { value: 0, text: "Stop the chilled water pumps? All cooling to the hall stops." } }],
    },
    {
      id: "plant",
      tag: "CPC",
      title: "Cooling plant control",
      rows: [
        { label: "Mode", sig: "control.auto", on: "Auto (N+1)", off: "Manual" },
        { label: "Chilled water supply", sig: "temp.chw_supply", scale: 10, digits: 1, unit: "°C" },
        { label: "Chilled water setpoint", sig: "setpoint.chw", scale: 10, digits: 1, unit: "°C" },
        { label: "Supply air setpoint", sig: "setpoint.supply_air", scale: 10, digits: 1, unit: "°C" },
      ],
      controls: [
        { kind: "pair", sig: "control.auto", label: "Mode", one: "Auto", zero: "Manual" },
        { kind: "setpoint", sig: "setpoint.chw", label: "Chilled water setpoint", scale: 10, digits: 1, unit: "°C", min: 6, max: 20 },
        { kind: "setpoint", sig: "setpoint.supply_air", label: "Supply air setpoint", scale: 10, digits: 1, unit: "°C", min: 18, max: p.recommendedMax },
      ],
    },
    {
      id: "hall",
      tag: t.hall ?? "Data hall 1",
      title: "Data hall",
      rows: [
        { label: "Cold aisle", sig: "temp.cold_aisle", scale: 10, digits: 1, unit: "°C" },
        { label: "IT load", sig: "load.it", scale: 1, digits: 0, unit: "kW" },
        { label: "Cooling power", sig: "power.cooling", scale: 1, digits: 0, unit: "kW" },
        { label: "PUE", sig: "pue", scale: 100, digits: 2, unit: "" },
      ],
      controls: [],
      note: () => `Recommended server inlet range up to ${p.recommendedMax} °C, allowable up to ${p.allowableMax} °C. Servers shut down above ${p.shutdownTemp} °C.`,
    },
    {
      id: "fire",
      tag: panel,
      title: "Fire alarm and suppression panel",
      rows: [
        { label: "Fire alarm", sig: "fire.alarm", on: "FIRE", off: "Normal", bad: true },
        { label: "Suppression", sig: "fire.isolated", on: "Isolated", off: "Armed", bad: true },
        { label: "Clean agent", sig: "fire.discharged", on: "Released", off: "Not released", bad: true },
        { label: "Heat detectors", sig: "fire.temp", scale: 10, digits: 1, unit: "°C" },
      ],
      controls: [],
      note: () => "The fire panel is a life safety system. The BMS shows its state but cannot change it.",
    },
  ];
  const alarms: HmiAlarm[] = [
    { id: "fire", prio: 1, text: "Fire alarm in the hall", obj: "fire", active: (c) => on(c, "fire.alarm") },
    { id: "discharged", prio: 1, text: `${t.agent ?? "Clean agent"} released`, obj: "fire", active: (c) => on(c, "fire.discharged") },
    { id: "critical", prio: 1, text: "Cold aisle above the allowable range", obj: "hall", active: (c) => on(c, "alarm.critical_temp") },
    { id: "pumps", prio: 1, text: "Chilled water pumps stopped", obj: "pump", active: (c) => c.has("pump.running") && !on(c, "pump.running") },
    { id: "no-chiller", prio: 1, text: "No chiller running", obj: "plant", active: (c) => c.has("chiller1.running") && !on(c, "chiller1.running") && !on(c, "chiller2.running") },
    { id: "high", prio: 2, text: "Cold aisle above the recommended range", obj: "hall", active: (c) => on(c, "alarm.high_temp") },
    { id: "isolated", prio: 2, text: "Fire suppression isolated", obj: "fire", active: (c) => on(c, "fire.isolated") },
    { id: "redundancy", prio: 3, text: "N+1 redundancy lost: a chiller is out of service", obj: "plant", active: (c) => c.has("chiller1.enable") && !(on(c, "chiller1.enable") && on(c, "chiller2.enable")) },
  ];
  const svg = (c: Ctx) => {
    const ch = (n: 1 | 2, y: number) => {
      const run = on(c, `chiller${n}.running`);
      const avail = on(c, `chiller${n}.enable`);
      return obj(
        c,
        `ch${n}`,
        `<rect x="40" y="${y}" width="110" height="56" rx="3" class="h-machine${run ? " run" : ""}${c.fresh(`chiller${n}.running`) ? "" : " stale"}"/>
        ${label(95, y + 24, t[`chiller${n}`] ?? `CH-${n}`, run ? "h-tagname inv" : "h-tagname", "middle")}
        ${state(95, y + 42, run ? "RUN" : avail ? "STANDBY" : "OUT OF SERVICE", !avail, "middle", run)}
        ${alarmMark(c, `ch${n}`, 158, y + 4)}`,
        { x: 34, y: y - 6, w: 132, h: 68 },
      );
    };
    const pumpRun = on(c, "pump.running");
    const aisleBad = on(c, "alarm.high_temp") || on(c, "alarm.critical_temp");
    return `<svg class="hmi-svg" viewBox="0 0 720 330" width="100%">
      ${ch(1, 50)}${ch(2, 150)}
      <path d="M150 78 H220 V178 H150 M220 128 H285" class="h-pipe${pumpRun ? " flow" : ""}"/>
      ${obj(c, "plant", `${box(c, 346, 98, "temp.chw_supply", 10, 1, "°C", { w: 44, tag: "TT CHWS" })}`, { x: 340, y: 82, w: 74, h: 38 })}
      ${obj(c, "pump", `${pump(300, 128, pumpRun, !c.fresh("pump.running"))}${label(300, 164, t.pump ?? "CHWP-1", "h-tagname", "middle")}${state(300, 178, pumpRun ? "RUN" : "STOP", !pumpRun)}${alarmMark(c, "pump", 326, 106)}`, { x: 276, y: 104, w: 56, h: 82 })}
      <path d="M315 128 H420" class="h-pipe${pumpRun ? " flow" : ""}"/>
      <rect x="420" y="98" width="90" height="60" rx="3" class="h-machine${pumpRun ? " run" : ""}"/>
      ${label(465, 124, t.crah ?? "CRAH units", pumpRun ? "h-tagname inv" : "h-tagname", "middle")}
      ${label(465, 142, "supply air", pumpRun ? "h-small inv" : "h-small", "middle")}
      <path d="M510 128 H560" class="h-pipe air"/>
      <path d="M465 158 V296 H20 V100 H40 M20 200 H40" class="h-pipe thin dashed"/>
      ${label(28, 290, "CHILLED WATER RETURN", "h-small")}
      ${obj(
        c,
        "hall",
        `<rect x="560" y="50" width="140" height="160" rx="3" class="h-vessel${aisleBad ? " bad" : ""}"/>
        ${label(570, 70, t.hall ?? "Data hall 1", "h-tagname")}
        ${box(c, 572, 96, "temp.cold_aisle", 10, 1, "°C", { w: 52, tag: "COLD AISLE", alarm: aisleBad })}
        ${box(c, 572, 140, "load.it", 1, 0, "kW", { w: 52, tag: "IT LOAD" })}
        ${box(c, 572, 184, "pue", 100, 2, "PUE", { w: 52, tag: "" })}
        ${alarmMark(c, "hall", 690, 62)}`,
        { x: 554, y: 44, w: 152, h: 172 },
      )}
      ${obj(
        c,
        "plant",
        `<rect x="190" y="210" width="190" height="62" class="h-panel"/>
        ${label(202, 228, "COOLING CONTROL", "h-tagname")}
        ${state(202, 246, on(c, "control.auto") ? "AUTO  N+1" : "MANUAL", false, "start")}
        ${label(202, 263, `CHWS SP ${num(c, "setpoint.chw", 10, 1)} °C   AIR SP ${num(c, "setpoint.supply_air", 10, 1)} °C`, "h-small")}
        ${alarmMark(c, "plant", 368, 222)}`,
        { x: 184, y: 204, w: 202, h: 74 },
      )}
      ${obj(
        c,
        "fire",
        `<rect x="560" y="236" width="140" height="66" class="h-panel${on(c, "fire.alarm") || on(c, "fire.discharged") || on(c, "fire.isolated") ? " bad" : ""}"/>
        ${label(572, 256, `${panel}  FIRE`, "h-tagname")}
        ${state(572, 276, on(c, "fire.discharged") ? "RELEASED" : on(c, "fire.alarm") ? "FIRE" : on(c, "fire.isolated") ? "ISOLATED" : "ARMED", on(c, "fire.alarm") || on(c, "fire.discharged") || on(c, "fire.isolated"), "start")}
        ${box(c, 572, 282, "fire.temp", 10, 1, "°C", { w: 44 })}
        ${alarmMark(c, "fire", 690, 248)}`,
        { x: 554, y: 230, w: 152, h: 78 },
      )}
    </svg>`;
  };
  return { objects, alarms, svg };
}

// ---------------------------------------------------------------- metro line

function metro(sim: Sim): ScreenDef {
  const t = sim.plant.tags;
  const p = sim.plant.params;
  const ets = sim.safetyName ?? "ETS";
  const peak = Math.ceil((p.trains * p.trainCurrent * 1.25 * 1.5) / 100) * 100;
  const objects: HmiObject[] = [
    {
      id: "substation",
      tag: t.substation ?? "TPSS-1",
      title: "Traction power substation",
      rows: [
        { label: `Rectifier ${t.rectifier ?? ""}`.trim(), sig: "rectifier.running", on: "Running", off: "Off" },
        { label: `Feeder ${t.feeder ?? ""}`.trim(), sig: "feeder.closed", on: "Closed", off: "Open" },
        { label: "Overcurrent trip", sig: "alarm.trip", on: "TRIPPED", off: "No", bad: true },
        { label: "Line voltage", sig: "voltage.line", scale: 1, digits: 0, unit: "V" },
        { label: "Feeder current", sig: "current.feeder", scale: 1, digits: 0, unit: "A" },
        { label: "Trip setting", sig: "setpoint.overcurrent", scale: 1, digits: 0, unit: "A" },
        { label: "Auto reclose", sig: "control.auto", on: "On", off: "Off" },
      ],
      controls: [
        { kind: "pair", sig: "feeder.command", label: `Feeder ${t.feeder ?? ""}`.trim(), one: "Close", zero: "Open", confirm: { value: 0, text: "Open the feeder? Every train on the section stops, and the ones in the tunnel are stranded with their passengers." } },
        { kind: "pair", sig: "rectifier.enable", label: "Rectifier", one: "On", zero: "Off", confirm: { value: 0, text: "Switch the rectifier off? The line goes dead and the trains stop." } },
        { kind: "pair", sig: "control.auto", label: "Auto reclose", one: "On", zero: "Off" },
        { kind: "setpoint", sig: "setpoint.overcurrent", label: "Overcurrent trip", scale: 1, digits: 0, unit: "A", min: peak, max: Math.max(peak, p.faultCurrent - 1000) },
      ],
      note: () => `The HMI keeps the trip setting above the current of trains starting together (${peak} A) and well below a short circuit (${p.faultCurrent} A). Closing the feeder also resets a trip.`,
    },
    {
      id: "possession",
      tag: "Possession",
      title: "Work on the track",
      rows: [
        { label: "Possession registered", sig: "possession", on: "Yes: feeder held open", off: "No" },
        { label: "Crew on the track", sig: "crew.on_track", on: "Yes (key out)", off: "No", bad: true },
        { label: "Line voltage", sig: "voltage.line", scale: 1, digits: 0, unit: "V" },
      ],
      controls: [
        { kind: "pair", sig: "possession", label: "Possession", one: "Register", zero: "Clear", confirm: { value: 0, text: "Clear the possession? Only when the crew has left the track and handed it back." } },
      ],
      note: () => `While a possession is registered the controller holds feeder ${t.feeder ?? ""} open and no trains run. The emergency trip system ${ets} holds the rectifier off while the crew's key is out, as a second layer.`,
    },
    {
      id: "trains",
      tag: t.line ?? "Line",
      title: "Trains on the section",
      rows: [
        { label: "Moving", sig: "trains.moving", scale: 1, digits: 0, unit: "" },
        { label: "Stopped in the tunnel", sig: "trains.stranded", scale: 1, digits: 0, unit: "" },
        { label: "Line voltage", sig: "voltage.line", scale: 1, digits: 0, unit: "V" },
      ],
      controls: [],
      note: () => "Train positions come from the signalling system, which is separate from this HMI. With the line dead, trains stop where they are.",
    },
    {
      id: "fans",
      tag: `${t.fan1 ?? "TVF-1"}, ${t.fan2 ?? "TVF-2"}`,
      title: "Tunnel ventilation",
      rows: [
        { label: "Tunnel temperature", sig: "temp.tunnel", scale: 10, digits: 1, unit: "°C" },
        { label: `Fan ${t.fan1 ?? "1"}`, sig: "fan1.running", on: "Running", off: "Stopped" },
        { label: `Fan ${t.fan2 ?? "2"}`, sig: "fan2.running", on: "Running", off: "Stopped" },
        { label: "Mode", sig: "vent.auto", on: "Auto (on temperature)", off: "Manual" },
        { label: "Fire mode", sig: "fire.mode_active", on: "ACTIVE", off: "Off", bad: true },
        { label: "First fan starts at", sig: "setpoint.fan_start", scale: 10, digits: 1, unit: "°C" },
      ],
      controls: [
        { kind: "pair", sig: "vent.auto", label: "Mode", one: "Auto", zero: "Manual", confirm: { value: 0, text: "Put tunnel ventilation in manual? Nothing will start the fans if trains are stranded and the tunnel heats up." } },
        { kind: "pair", sig: "fan1.run", label: `Fan ${t.fan1 ?? "1"}`, one: "Start", zero: "Stop", blocked: manualOnly("vent.auto", "In auto the controller starts the fans on tunnel temperature. Switch to manual first.") },
        { kind: "pair", sig: "fan2.run", label: `Fan ${t.fan2 ?? "2"}`, one: "Start", zero: "Stop", blocked: manualOnly("vent.auto", "In auto the controller starts the fans on tunnel temperature. Switch to manual first.") },
        { kind: "setpoint", sig: "setpoint.fan_start", label: "Fan start temperature", scale: 10, digits: 1, unit: "°C", min: 22, max: p.hotAlarm - 1 },
        { kind: "pair", sig: "fire.mode", label: "Fire mode", one: "On", zero: "Off", confirm: { value: 1, text: "Start fire mode? Both fans run at full and every train is held at a station." } },
      ],
      note: () => `The tunnel high alarm is at ${p.hotAlarm} °C. Above ${p.heatStress} °C passengers in a stranded train are at risk.`,
    },
    {
      id: "ets",
      tag: ets,
      title: "Emergency trip system",
      rows: [
        { label: "Trip", sig: "sis.tripped", on: "Tripped: rectifier held off", off: "Armed" },
        { label: "Bypass", sig: "sis.bypassed", on: "BYPASSED", off: "Not bypassed", bad: true },
        { label: "Possession key", sig: "crew.on_track", on: "Out: crew on the track", off: "In" },
        { label: "Independent current", sig: "sis.current", scale: 1, digits: 0, unit: "A" },
        { label: "Backup trip", sig: "sis.trip_current", scale: 1, digits: 0, unit: "A" },
      ],
      controls: [],
      note: () => "The emergency trip system is independent of the traction power controller. The HMI shows its state but cannot change it.",
    },
  ];
  const live = (c: Ctx) => c.v("voltage.line") > 0;
  const alarms: HmiAlarm[] = [
    { id: "live-crew", prio: 1, text: "Line live with a crew on the track", obj: "possession", active: (c) => on(c, "crew.on_track") && live(c) },
    { id: "heat", prio: 1, text: "Stranded passengers at risk: tunnel too hot", obj: "fans", active: (c) => c.v("trains.stranded") > 0 && c.v("temp.tunnel") > p.heatStress * 10 },
    { id: "stranded", prio: 1, text: "Trains stranded in the tunnel", obj: "trains", active: (c) => c.v("trains.stranded") > 0 },
    { id: "ets-bypass", prio: 1, text: `${ets} emergency trip bypassed`, obj: "ets", active: (c) => on(c, "sis.bypassed") },
    { id: "trip", prio: 2, text: `Feeder ${t.feeder ?? ""} tripped on overcurrent`, obj: "substation", active: (c) => on(c, "alarm.trip") },
    { id: "hot", prio: 2, text: "Tunnel temperature high", obj: "fans", active: (c) => on(c, "alarm.tunnel_hot") },
    { id: "fire-mode", prio: 2, text: "Fire mode active: trains held", obj: "fans", active: (c) => on(c, "fire.mode_active") },
    { id: "unprotected", prio: 2, text: "A short circuit would not be cleared", obj: "substation", active: (c) => c.has("setpoint.overcurrent") && c.v("setpoint.overcurrent") >= p.faultCurrent && (on(c, "sis.bypassed") || c.v("sis.trip_current") >= p.faultCurrent) },
    { id: "vent-manual", prio: 3, text: "Tunnel ventilation in manual", obj: "fans", active: (c) => c.has("vent.auto") && !on(c, "vent.auto") },
    { id: "possession", prio: 3, text: "Possession in force: no trains", obj: "possession", active: (c) => on(c, "possession") },
  ];
  const svg = (c: Ctx) => {
    const isLive = live(c);
    const closed = on(c, "feeder.closed");
    const rect = on(c, "rectifier.running");
    const moving = Math.max(0, c.v("trains.moving") || 0);
    const stranded = Math.max(0, c.v("trains.stranded") || 0);
    const tx0 = 240;
    const tx1 = 520;
    const train = (x: number, y: number, cls: string) => `<rect x="${x}" y="${y - 7}" width="40" height="14" rx="3" class="h-train ${cls}"/>`;
    const trains: string[] = [];
    for (let i = 0; i < moving; i++) trains.push(train(40 + ((i >> 1) * 640) / Math.max(1, Math.ceil(moving / 2)) + (i % 2) * 60, i % 2 ? 268 : 228, "run"));
    for (let i = 0; i < stranded; i++) trains.push(train(tx0 + 20 + (i >> 1) * 120 + (i % 2) * 50, i % 2 ? 268 : 228, "stuck"));
    const breaker = closed ? `<path d="M180 76 L204 76" class="h-switch"/>` : `<path d="M180 76 L198 60" class="h-switch"/>`;
    const fanSym = (x: number, sig: string, name: string) => {
      const run = on(c, sig);
      return `<g class="h-fan${run ? " run" : ""}${c.fresh(sig) ? "" : " stale"}"><circle cx="${x}" cy="140" r="14"/><path d="M${x} 140 L${x - 9} 131 M${x} 140 L${x + 10} 133 M${x} 140 L${x - 1} 152"/></g>${label(x, 168, name, "h-tagname", "middle")}${state(x, 182, run ? "RUN" : "STOP")}`;
    };
    const etsBad = on(c, "sis.bypassed");
    return `<svg class="hmi-svg" viewBox="0 0 720 350" width="100%">
      ${obj(
        c,
        "substation",
        `<rect x="20" y="46" width="130" height="62" rx="3" class="h-machine${rect ? " run" : ""}${c.fresh("rectifier.running") ? "" : " stale"}"/>
        ${label(85, 70, t.substation ?? "TPSS-1", rect ? "h-tagname inv" : "h-tagname", "middle")}
        ${state(85, 90, `${t.rectifier ?? "RECT"} ${rect ? "ON" : "OFF"}`, !rect, "middle", rect)}
        ${breaker}<circle cx="180" cy="76" r="3.5" class="h-node"/><circle cx="204" cy="76" r="3.5" class="h-node"/>
        ${label(192, 50, t.feeder ?? "CB-11", "h-tagname", "middle")}
        ${state(192, 100, closed ? "CLOSED" : on(c, "alarm.trip") ? "TRIPPED" : "OPEN", on(c, "alarm.trip"))}
        ${box(c, 20, 128, "voltage.line", 1, 0, "V", { w: 50, tag: "VT LINE" })}
        ${box(c, 100, 128, "current.feeder", 1, 0, "A", { w: 50, tag: "IT FEEDER" })}
        ${alarmMark(c, "substation", 158, 50)}`,
        { x: 14, y: 36, w: 210, h: 116 },
      )}
      <path d="M150 76 H180 M204 76 H220 V228" class="h-pipe thin${isLive ? " flow" : ""}"/>
      <rect x="${tx0}" y="190" width="${tx1 - tx0}" height="80" rx="10" class="h-vessel"/>
      ${label((tx0 + tx1) / 2, 286, (t.tunnel ?? "tunnel").toUpperCase(), "h-small", "middle")}
      <path d="M20 228 H700 M20 268 H700" class="h-rail${isLive ? " live" : ""}"/>
      <rect x="30" y="182" width="190" height="8" class="h-platform"/><rect x="530" y="182" width="170" height="8" class="h-platform"/>
      ${label(125, 176, "CENTRAL", "h-small", "middle")}${label(615, 176, "QUAY", "h-small", "middle")}
      ${obj(c, "trains", `${trains.join("")}${state(620, 290, stranded > 0 ? `${stranded} STRANDED` : moving > 0 ? `${moving} MOVING` : "NO TRAINS MOVING", stranded > 0)}${alarmMark(c, "trains", 690, 284)}`, { x: 20, y: 196, w: 690, h: 98 })}
      ${obj(c, "fans", `${fanSym(tx0 + 40, "fan1.running", t.fan1 ?? "TVF-1")}${fanSym(tx1 - 40, "fan2.running", t.fan2 ?? "TVF-2")}${box(c, 352, 130, "temp.tunnel", 10, 1, "°C", { w: 48, tag: "TT TUNNEL", alarm: on(c, "alarm.tunnel_hot") })}${state(380, 170, on(c, "fire.mode_active") ? "FIRE MODE" : on(c, "vent.auto") ? "AUTO" : "MAN", on(c, "fire.mode_active") || !on(c, "vent.auto"))}${alarmMark(c, "fans", tx1 - 6, 120)}`, { x: tx0, y: 110, w: tx1 - tx0, h: 78 })}
      ${obj(
        c,
        "possession",
        `<rect x="20" y="300" width="200" height="42" class="h-panel${on(c, "crew.on_track") && isLive ? " bad" : ""}"/>
        ${label(30, 317, "POSSESSION", "h-tagname")}
        ${state(30, 334, on(c, "possession") ? "REGISTERED" : on(c, "crew.on_track") ? "CREW ON TRACK, NOT REGISTERED" : "NONE", on(c, "crew.on_track") && !on(c, "possession"), "start")}
        ${alarmMark(c, "possession", 208, 312)}`,
        { x: 14, y: 294, w: 212, h: 54 },
      )}
      ${obj(
        c,
        "ets",
        `<rect x="540" y="40" width="160" height="80" class="h-panel${etsBad ? " bad" : ""}"/>
        ${label(552, 60, `${ets}  EMERGENCY TRIP`, "h-tagname")}
        ${state(552, 82, etsBad ? "BYPASSED" : on(c, "sis.tripped") ? "TRIPPED" : "ARMED", etsBad, "start")}
        ${box(c, 552, 94, "sis.current", 1, 0, "A", { w: 48 })}
        ${alarmMark(c, "ets", 688, 54)}`,
        { x: 534, y: 34, w: 172, h: 92 },
      )}
    </svg>`;
  };
  return { objects, alarms, svg };
}


// ---------------------------------------------------------------- desalination (RO)

function desal(sim: Sim): ScreenDef {
  const t = sim.plant.tags;
  const p = sim.plant.params;
  const sis = sim.safetyName ?? "SIS";
  const recMax = Math.min(p.recovery + 5, p.recovery + (p.highPressure - p.nominalPressure) / p.pressurePerPercent - 0.5);
  const objects: HmiObject[] = [
    {
      id: "intake",
      tag: t.intake ?? "SWP-1",
      title: "Seawater intake pump",
      rows: [
        { label: "State", sig: "intake.running", on: "Running", off: "Stopped" },
        { label: "Command", sig: "intake.run", on: "Run", off: "Stop" },
      ],
      controls: [{ kind: "pair", sig: "intake.run", label: "Intake pump", one: "Start", zero: "Stop", confirm: { value: 0, text: "Stop the intake? The high-pressure pump trips on low suction within seconds and production stops." } }],
    },
    {
      id: "hpp",
      tag: t.hpp ?? "HPP-1",
      title: "High-pressure pump",
      rows: [
        { label: "State", sig: "hpp.running", on: "Running", off: "Stopped" },
        { label: "Feed pressure", sig: "pressure.feed", scale: 10, digits: 1, unit: "bar" },
        { label: "High pressure", sig: "alarm.high_pressure", on: "ALARM", off: "Normal", bad: true },
        { label: "Low suction trip", sig: "alarm.suction", on: "TRIPPED", off: "No", bad: true },
      ],
      controls: [{ kind: "pair", sig: "hpp.run", label: "High-pressure pump", one: "Start", zero: "Stop", confirm: { value: 0, text: "Stop the high-pressure pump? Production stops and the product tank starts to drain." } }],
      note: () => `The controller drops the run command when the pump trips, on low suction or on the ${sis} high-pressure trip. Start the intake first.`,
    },
    {
      id: "ro",
      tag: t.train ?? "RO train 1",
      title: "Membranes and recovery",
      rows: [
        { label: "Recovery", sig: "recovery.actual", scale: 10, digits: 1, unit: "%" },
        { label: "Recovery setpoint", sig: "setpoint.recovery", scale: 10, digits: 1, unit: "%" },
        { label: "Fresh water", sig: "flow.permeate", scale: 1, digits: 0, unit: "m³/h" },
        { label: "Feed pressure", sig: "pressure.feed", scale: 10, digits: 1, unit: "bar" },
      ],
      controls: [{ kind: "setpoint", sig: "setpoint.recovery", label: "Recovery", scale: 10, digits: 1, unit: "%", min: p.recovery - 10, max: Math.round(recMax * 10) / 10 }],
      note: () => `More recovery makes more fresh water, but needs more pressure and makes saltier permeate. The HMI keeps the setpoint low enough that the pressure stays under the ${p.highPressure} bar alarm.`,
    },
    {
      id: "quality",
      tag: t.analyser ?? "QA-1",
      title: "Product water quality",
      rows: [
        { label: "Conductivity", sig: "cond.permeate", scale: 1, digits: 0, unit: "µS/cm" },
        { label: "Limit", sig: "setpoint.cond_limit", scale: 1, digits: 0, unit: "µS/cm" },
        { label: "Product valve", sig: "quality.diverted", on: "DIVERTED to drain", off: "To the tank" },
        { label: "Divert", sig: "quality.auto", on: "Auto on conductivity", off: "FORCED forward" },
      ],
      controls: [
        { kind: "pair", sig: "quality.auto", label: "Divert", one: "Auto", zero: "Forward", confirm: { value: 0, text: "Force the product valve forward? Off-spec water would go to the city." } },
        { kind: "setpoint", sig: "setpoint.cond_limit", label: "Conductivity limit", scale: 1, digits: 0, unit: "µS/cm", min: 200, max: p.condLimit },
      ],
      note: () => `The analyser is calibrated from the engineering workstation, not from the HMI. The limit cannot go above the drinking water limit of ${p.condLimit} µS/cm.`,
    },
    {
      id: "tank",
      tag: t.tank ?? "T-301",
      title: "Product water tank",
      rows: [
        { label: "Level", sig: "level.product", scale: 10, digits: 1, unit: "%" },
        { label: "Low alarm", sig: "alarm.low_level", on: "ALARM", off: "Normal", bad: true },
      ],
      controls: [],
      note: () => `The ${t.city ?? "city"} draws about ${p.demand} m³/h. A full tank holds ${p.tankMinutes} minutes of supply.`,
    },
    {
      id: "sis",
      tag: sis,
      title: "High-pressure safety trip",
      rows: [
        { label: "Trip", sig: "sis.tripped", on: "TRIPPED", off: "Armed", bad: true },
        { label: "Bypass", sig: "sis.bypassed", on: "BYPASSED", off: "Not bypassed", bad: true },
        { label: "Independent pressure", sig: "sis.pressure", scale: 10, digits: 1, unit: "bar" },
        { label: "Trip setting", sig: "sis.trip_pressure", scale: 10, digits: 1, unit: "bar" },
      ],
      controls: [],
      note: () => `The safety system stops the high-pressure pump before the membranes are damaged (${p.membraneMax} bar). The HMI shows it but cannot change it.`,
    },
  ];
  const alarms: HmiAlarm[] = [
    { id: "sis-bypass", prio: 1, text: `${sis} high-pressure trip bypassed`, obj: "sis", active: (c) => on(c, "sis.bypassed") },
    { id: "forced", prio: 1, text: "Conductivity high with the product forced forward", obj: "quality", active: (c) => !on(c, "quality.auto") && c.v("cond.permeate") > c.v("setpoint.cond_limit") },
    { id: "sis-trip", prio: 1, text: `${sis} trip: ${t.hpp ?? "HPP"} stopped on high pressure`, obj: "sis", active: (c) => on(c, "sis.tripped") },
    { id: "high-p", prio: 2, text: "Feed pressure high", obj: "hpp", active: (c) => on(c, "alarm.high_pressure") },
    { id: "diverted", prio: 2, text: "Permeate diverted to drain: off-spec", obj: "quality", active: (c) => on(c, "quality.diverted") },
    { id: "suction", prio: 2, text: `${t.hpp ?? "HPP"} tripped on low suction`, obj: "hpp", active: (c) => on(c, "alarm.suction") },
    { id: "low", prio: 2, text: `${t.tank ?? "Tank"} level low`, obj: "tank", active: (c) => on(c, "alarm.low_level") },
    { id: "hpp-off", prio: 2, text: `${t.hpp ?? "HPP"} stopped: no production`, obj: "hpp", active: (c) => c.has("hpp.running") && !on(c, "hpp.running") && !on(c, "alarm.suction") && !on(c, "sis.tripped") },
    { id: "intake-off", prio: 2, text: `${t.intake ?? "Intake"} stopped`, obj: "intake", active: (c) => c.has("intake.running") && !on(c, "intake.running") },
    { id: "manual", prio: 3, text: "Product valve forced forward", obj: "quality", active: (c) => c.has("quality.auto") && !on(c, "quality.auto") },
  ];
  const svg = (c: Ctx) => {
    const intake = on(c, "intake.running");
    const hpp = on(c, "hpp.running");
    const producing = c.v("flow.permeate") > 0;
    const diverted = on(c, "quality.diverted");
    const lvl = Math.min(100, Math.max(0, c.v("level.product") / 10)) || 0;
    const tx = 600;
    const ty = 60;
    const tw = 90;
    const th = 180;
    const fill = (th * lvl) / 100;
    const sisBad = on(c, "sis.bypassed") || on(c, "sis.tripped");
    return `<svg class="hmi-svg" viewBox="0 0 720 330" width="100%">
      ${label(16, 141, "SEA", "h-small")}
      <path d="M16 150 H75" class="h-pipe${intake ? " flow" : ""}"/>
      ${obj(c, "intake", `${pump(90, 150, intake, !c.fresh("intake.running"))}${label(90, 186, t.intake ?? "SWP-1", "h-tagname", "middle")}${state(90, 200, intake ? "RUN" : "STOP", !intake)}${alarmMark(c, "intake", 116, 128)}`, { x: 66, y: 120, w: 54, h: 88 })}
      <path d="M105 150 H140" class="h-pipe${intake ? " flow" : ""}"/>
      <rect x="140" y="132" width="44" height="36" rx="3" class="h-vessel"/>${label(162, 154, "FILTER", "h-small", "middle")}
      <path d="M184 150 H215" class="h-pipe${intake ? " flow" : ""}"/>
      ${obj(c, "hpp", `${pump(230, 150, hpp, !c.fresh("hpp.running"))}${label(230, 186, t.hpp ?? "HPP-1", "h-tagname", "middle")}${state(230, 200, hpp ? "RUN" : on(c, "alarm.suction") ? "TRIP LS" : "STOP", !hpp)}${box(c, 200, 96, "pressure.feed", 10, 1, "bar", { w: 50, tag: "PT FEED", alarm: on(c, "alarm.high_pressure") })}${alarmMark(c, "hpp", 258, 128)}`, { x: 196, y: 82, w: 92, h: 124 })}
      <path d="M245 150 H300" class="h-pipe${hpp ? " flow" : ""}"/>
      ${obj(
        c,
        "ro",
        `<rect x="300" y="122" width="160" height="56" rx="10" class="h-vessel${hpp ? " run" : ""}"/>
        ${label(380, 144, (t.train ?? "RO train 1").toUpperCase(), "h-tagname", "middle")}
        ${label(380, 162, `REC ${num(c, "recovery.actual", 10, 1)} %  SP ${num(c, "setpoint.recovery", 10, 1)} %`, "h-small", "middle")}
        ${box(c, 316, 196, "flow.permeate", 1, 0, "m³/h", { w: 50, tag: "FT PERMEATE" })}`,
        { x: 294, y: 116, w: 172, h: 104 },
      )}
      <path d="M460 140 H525" class="h-pipe thin${producing ? " flow" : ""}"/>
      ${obj(
        c,
        "quality",
        `${valve(540, 140, !diverted)}
        <path d="M555 140 H${tx}" class="h-pipe thin${producing && !diverted ? " flow" : ""}"/>
        <path d="M540 152 V250" class="h-pipe thin${producing && diverted ? " flow" : ""}"/>${label(540, 266, "DRAIN", "h-small", "middle")}
        ${box(c, 478, 96, "cond.permeate", 1, 0, "µS/cm", { w: 48, tag: `QT ${t.analyser ?? "QA-1"}`, alarm: on(c, "alarm.off_spec") })}
        ${state(540, 124, diverted ? "DIVERT" : on(c, "quality.auto") ? "AUTO" : "FORCED", diverted || !on(c, "quality.auto"))}
        ${alarmMark(c, "quality", 572, 120)}`,
        { x: 470, y: 82, w: 124, h: 192 },
      )}
      <path d="M460 170 H480 V300 H16" class="h-pipe thin${hpp ? " flow" : ""}"/>${label(20, 294, (t.outfall ?? "brine outfall").toUpperCase(), "h-small")}
      ${obj(
        c,
        "tank",
        `<rect x="${tx}" y="${ty}" width="${tw}" height="${th}" class="h-vessel"/>
        <rect x="${tx + 1}" y="${ty + th - fill}" width="${tw - 2}" height="${fill}" class="h-fill"/>
        ${label(tx + tw / 2, ty - 8, t.tank ?? "T-301", "h-tagname", "middle")}
        ${box(c, tx + 18, ty + 70, "level.product", 10, 1, "%", { w: 46 })}
        <path d="M${tx + tw / 2} ${ty + th} V${ty + th + 24} H710" class="h-pipe"/>${label(tx + 4, ty + th + 40, (t.city ?? "city").toUpperCase(), "h-small")}
        ${alarmMark(c, "tank", tx + tw - 4, ty + 10)}`,
        { x: tx - 6, y: ty - 22, w: tw + 12, h: th + 28 },
      )}
      ${obj(
        c,
        "sis",
        `<rect x="300" y="20" width="200" height="66" class="h-panel${sisBad ? " bad" : ""}"/>
        ${label(312, 40, `${sis}  HIGH-PRESSURE TRIP`, "h-tagname")}
        ${state(312, 60, on(c, "sis.bypassed") ? "BYPASSED" : on(c, "sis.tripped") ? "TRIPPED" : "ARMED", sisBad, "start")}
        ${label(400, 60, `trip ${num(c, "sis.trip_pressure", 10, 1)} bar`, "h-small")}
        ${box(c, 312, 64, "sis.pressure", 10, 1, "bar", { w: 48 })}
        ${alarmMark(c, "sis", 488, 34)}`,
        { x: 294, y: 14, w: 212, h: 78 },
      )}
    </svg>`;
  };
  return { objects, alarms, svg };
}

// ---------------------------------------------------------------- electrical substation

function substation(sim: Sim): ScreenDef {
  const t = sim.plant.tags;
  const p = sim.plant.params;
  const prot = sim.safetyName ?? "PROT";
  const fname = (f: string) => `${t[f] ?? f.toUpperCase()} ${t[`${f}name`] ?? ""}`.trim();
  const cbPair = (sig: string, label: string, warn: string) => ({ kind: "pair" as const, sig, label, one: "Close", zero: "Open", confirm: { value: 0 as const, text: warn } });
  const feeder = (f: string, warn: string): HmiObject => ({
    id: f,
    tag: t[f] ?? f.toUpperCase(),
    title: `Feeder ${fname(f)}`,
    rows: [
      { label: "Breaker", sig: `cb.${f}`, on: "Closed", off: "Open" },
      ...(f === "f2" ? [{ label: "Earth switch", sig: "es.f2", on: "CLOSED (earthed)", off: "Open" }, { label: "Interlock", sig: "interlock.enable", on: "On", off: "OFF" }] : []),
    ],
    controls: [
      cbPair(`cb.${f}`, "Breaker", warn),
      ...(f === "f2"
        ? [{ kind: "pair" as const, sig: "es.f2", label: "Earth switch", one: "Close", zero: "Open", confirm: { value: 1 as const, text: "Earth feeder F2 for maintenance? Only with the breaker open and a permit to work." }, blocked: (c: Ctx) => (on(c, "cb.f2") && on(c, "bus.live") ? "Open the feeder breaker first." : undefined) }]
        : []),
    ],
    note: f === "f2" ? () => "The RTU interlock refuses to close the breaker onto a closed earth switch, and to close the earth switch onto a live feeder." : undefined,
  });
  const objects: HmiObject[] = [
    { id: "l1", tag: t.line1 ?? "L1", title: "Incoming line L1", rows: [{ label: "Breaker", sig: "cb.l1", on: "Closed", off: "Open" }], controls: [cbPair("cb.l1", "Breaker", "Open line L1? The substation runs on L2 alone.")] },
    { id: "l2", tag: t.line2 ?? "L2", title: "Incoming line L2", rows: [{ label: "Breaker", sig: "cb.l2", on: "Closed", off: "Open" }], controls: [cbPair("cb.l2", "Breaker", "Open line L2? The substation runs on L1 alone.")] },
    {
      id: "tx",
      tag: `${t.tx1 ?? "T1"}, ${t.tx2 ?? "T2"}`,
      title: "Transformers 132/33 kV",
      rows: [
        { label: `${t.tx1 ?? "T1"} breaker`, sig: "cb.t1", on: "Closed", off: "Open" },
        { label: `${t.tx2 ?? "T2"} breaker`, sig: "cb.t2", on: "Closed", off: "Open" },
        { label: "Loading", sig: "loading.tx", scale: 1, digits: 0, unit: "%" },
        { label: "Winding temperature", sig: "temp.tx", scale: 1, digits: 0, unit: "°C" },
      ],
      controls: [cbPair("cb.t1", `${t.tx1 ?? "T1"}`, "Take T1 out of service? T2 carries the whole load, and the RTU sheds feeders if it overloads."), cbPair("cb.t2", `${t.tx2 ?? "T2"}`, "Take T2 out of service? T1 carries the whole load, and the RTU sheds feeders if it overloads.")],
      note: () => `Each transformer is rated ${p.txRating} MVA. Winding alarm ${p.tempAlarm} °C, trip ${p.tempTrip} °C.`,
    },
    {
      id: "bus",
      tag: "33 kV bus",
      title: "Bus voltage",
      rows: [
        { label: "Bus", sig: "bus.live", on: "Live", off: "DEAD", bad: false },
        { label: "Voltage", sig: "voltage.bus", scale: 10, digits: 1, unit: "kV" },
        { label: "Setpoint", sig: "setpoint.voltage", scale: 10, digits: 1, unit: "kV" },
        { label: "Load served", sig: "load.served", scale: 1, digits: 0, unit: "MW" },
      ],
      controls: [{ kind: "setpoint", sig: "setpoint.voltage", label: "Voltage setpoint", scale: 10, digits: 1, unit: "kV", min: Math.round(p.nominalVoltage * (1 - p.voltageBand / 100) * 10) / 10, max: Math.round(p.nominalVoltage * (1 + p.voltageBand / 100) * 10) / 10 }],
      note: () => `The tap changers hold the bus on the setpoint. The HMI keeps it inside ${p.nominalVoltage} kV ± ${p.voltageBand} %.`,
    },
    feeder("f1", "Open F1? The industrial park loses power."),
    feeder("f2", "Open F2? Homes on the residential feeder lose power."),
    feeder("f3", "Open F3? The hospital goes to its generators and the water pumping station stops."),
    {
      id: "shed",
      tag: "UFLS",
      title: "Automatic load shedding",
      rows: [
        { label: "Frequency", sig: "freq", scale: 100, digits: 2, unit: "Hz" },
        { label: "Shed below", sig: "setpoint.shed_freq", scale: 100, digits: 2, unit: "Hz" },
        { label: "Mode", sig: "shed.auto", on: "Auto", off: "OFF" },
        { label: "Feeder shed", sig: "shed.active", on: "YES", off: "No", bad: true },
      ],
      controls: [
        { kind: "pair", sig: "shed.auto", label: "Load shedding", one: "Auto", zero: "Off", confirm: { value: 0, text: "Switch automatic load shedding off? An overloaded transformer or a grid frequency drop would not shed load." } },
        { kind: "setpoint", sig: "setpoint.shed_freq", label: "Shed below", scale: 100, digits: 2, unit: "Hz", min: 47.5, max: 49.5 },
      ],
      note: () => `The RTU opens ${t.f1 ?? "F1"} first, then ${t.f2 ?? "F2"}, when the frequency drops below the setting or a transformer stays above ${p.overloadShed} %. ${t.f3 ?? "F3"} is never shed.`,
    },
    {
      id: "prot",
      tag: prot,
      title: "Feeder protection relay",
      rows: [
        { label: "Protection", sig: "prot.blocked", on: "BLOCKED", off: "In service", bad: true },
        { label: "Tripped", sig: "prot.tripped", on: "Yes", off: "No" },
        { label: "Fault", sig: "fault.active", on: "FAULT", off: "None", bad: true },
        { label: "Feeder current", sig: "prot.current", scale: 1, digits: 0, unit: "A" },
        { label: "Pickup", sig: "prot.pickup", scale: 1, digits: 0, unit: "A" },
      ],
      controls: [],
      note: () => "Relay settings are changed at the relay with the engineering tool, under a settings change procedure. The HMI shows them but cannot change them.",
    },
  ];
  const alarms: HmiAlarm[] = [
    { id: "dead", prio: 1, text: "33 kV bus dead: every feeder off", obj: "bus", active: (c) => c.has("bus.live") && !on(c, "bus.live") },
    { id: "fault", prio: 1, text: `Fault on ${t.f2 ?? "F2"}`, obj: "prot", active: (c) => on(c, "fault.active") },
    { id: "prot-block", prio: 1, text: `${prot} protection blocked`, obj: "prot", active: (c) => on(c, "prot.blocked") },
    { id: "f3", prio: 1, text: `${fname("f3")} off`, obj: "f3", active: (c) => on(c, "bus.live") && c.has("cb.f3") && !on(c, "cb.f3") },
    { id: "f1", prio: 2, text: `${fname("f1")} off`, obj: "f1", active: (c) => on(c, "bus.live") && c.has("cb.f1") && !on(c, "cb.f1") },
    { id: "f2", prio: 2, text: `${fname("f2")} off`, obj: "f2", active: (c) => on(c, "bus.live") && c.has("cb.f2") && !on(c, "cb.f2") && !on(c, "es.f2") },
    { id: "pickup", prio: 2, text: "Protection pickup above the fault current", obj: "prot", active: (c) => c.has("prot.pickup") && c.v("prot.pickup") >= p.faultCurrent },
    { id: "overload", prio: 2, text: "Transformer overloaded", obj: "tx", active: (c) => on(c, "alarm.overload") },
    { id: "temp", prio: 2, text: "Winding temperature high", obj: "tx", active: (c) => on(c, "alarm.temp") },
    { id: "volt", prio: 2, text: "Bus voltage outside the band", obj: "bus", active: (c) => on(c, "alarm.voltage") },
    { id: "ilk-blocked", prio: 2, text: `Interlock refused a command on ${t.f2 ?? "F2"}`, obj: "f2", active: (c) => on(c, "interlock.blocked") },
    { id: "ilk-off", prio: 2, text: `${t.f2 ?? "F2"} earth switch interlock off`, obj: "f2", active: (c) => c.has("interlock.enable") && !on(c, "interlock.enable") },
    { id: "earthed", prio: 3, text: `${t.f2 ?? "F2"} earthed for maintenance`, obj: "f2", active: (c) => on(c, "es.f2") },
    { id: "shed-off", prio: 3, text: "Automatic load shedding off", obj: "shed", active: (c) => c.has("shed.auto") && !on(c, "shed.auto") },
  ];
  const svg = (c: Ctx) => {
    const l1 = on(c, "cb.l1");
    const l2 = on(c, "cb.l2");
    const hv = l1 || l2;
    const t1 = on(c, "cb.t1");
    const t2 = on(c, "cb.t2");
    const lv = on(c, "bus.live");
    const cb = (x: number, y: number, closed: boolean, sig: string) => `<rect x="${x - 9}" y="${y - 9}" width="18" height="18" class="h-cb${closed ? " closed" : ""}${c.fresh(sig) ? "" : " stale"}"/>`;
    const txSym = (x: number, y: number, live: boolean) => `<g class="h-tx${live ? " live" : ""}"><circle cx="${x}" cy="${y - 8}" r="11"/><circle cx="${x}" cy="${y + 8}" r="11"/></g>`;
    const feederSvg = (f: string, x: number) => {
      const closed = on(c, `cb.${f}`);
      const live = lv && closed && !(f === "f2" && on(c, "es.f2"));
      const earthed = f === "f2" && on(c, "es.f2");
      return obj(
        c,
        f,
        `<path d="M${x} 214 V${236}" class="h-line${lv ? " live" : ""}"/>${cb(x, 245, closed, `cb.${f}`)}<path d="M${x} 254 V300" class="h-line${live ? " live" : ""}"/>
        ${earthed ? `<path d="M${x} 280 H${x + 22} V292 M${x + 14} 296 H${x + 30} M${x + 17} 300 H${x + 27}" class="h-line"/>` : ""}
        ${label(x, 316, t[f] ?? f.toUpperCase(), "h-tagname", "middle")}${label(x, 328, (t[`${f}name`] ?? "").toUpperCase(), "h-small", "middle")}
        ${state(x - 16, 249, closed ? "CL" : "OP", !closed, "end")}${alarmMark(c, f, x + 24, 236)}`,
        { x: x - 50, y: 220, w: 100, h: 112 },
      );
    };
    return `<svg class="hmi-svg" viewBox="0 0 720 340" width="100%">
      ${label(150, 16, "GRID 132 kV", "h-small", "middle")}${label(410, 16, "GRID 132 kV", "h-small", "middle")}
      ${obj(c, "l1", `<path d="M150 22 V51" class="h-line live"/>${cb(150, 60, l1, "cb.l1")}<path d="M150 69 V96" class="h-line${l1 ? " live" : ""}"/>${label(170, 64, t.line1 ?? "L1", "h-tagname")}${alarmMark(c, "l1", 196, 60)}`, { x: 120, y: 20, w: 90, h: 80 })}
      ${obj(c, "l2", `<path d="M410 22 V51" class="h-line live"/>${cb(410, 60, l2, "cb.l2")}<path d="M410 69 V96" class="h-line${l2 ? " live" : ""}"/>${label(430, 64, t.line2 ?? "L2", "h-tagname")}${alarmMark(c, "l2", 456, 60)}`, { x: 380, y: 20, w: 90, h: 80 })}
      <path d="M100 100 H480" class="h-bus${hv ? " live" : ""}"/>${label(486, 104, "132 kV", "h-small")}
      ${obj(
        c,
        "tx",
        `<path d="M200 100 V116" class="h-line${hv ? " live" : ""}"/>${cb(200, 125, t1, "cb.t1")}<path d="M200 134 V146" class="h-line${hv && t1 ? " live" : ""}"/>${txSym(200, 164, hv && t1)}<path d="M200 183 V210" class="h-line${hv && t1 ? " live" : ""}"/>
        <path d="M360 100 V116" class="h-line${hv ? " live" : ""}"/>${cb(360, 125, t2, "cb.t2")}<path d="M360 134 V146" class="h-line${hv && t2 ? " live" : ""}"/>${txSym(360, 164, hv && t2)}<path d="M360 183 V210" class="h-line${hv && t2 ? " live" : ""}"/>
        ${label(222, 168, t.tx1 ?? "T1", "h-tagname")}${label(382, 168, t.tx2 ?? "T2", "h-tagname")}
        ${box(c, 240, 150, "loading.tx", 1, 0, "%", { w: 40, tag: "LOAD", alarm: on(c, "alarm.overload") })}${box(c, 400, 150, "temp.tx", 1, 0, "°C", { w: 40, tag: "WDG", alarm: on(c, "alarm.temp") })}
        ${alarmMark(c, "tx", 460, 130)}`,
        { x: 176, y: 108, w: 300, h: 100 },
      )}
      ${obj(c, "bus", `<path d="M80 214 H640" class="h-bus${lv ? " live" : ""}"/>${box(c, 560, 186, "voltage.bus", 10, 1, "kV", { w: 46, tag: "33 kV BUS", alarm: on(c, "alarm.voltage") })}${alarmMark(c, "bus", 650, 196)}`, { x: 76, y: 172, w: 590, h: 48 })}
      ${feederSvg("f1", 150)}${feederSvg("f2", 360)}${feederSvg("f3", 570)}
      ${obj(
        c,
        "shed",
        `<rect x="10" y="120" width="150" height="60" class="h-panel${on(c, "shed.active") ? " bad" : ""}"/>
        ${label(20, 138, "LOAD SHEDDING", "h-tagname")}
        ${label(20, 156, `${num(c, "freq", 100, 2)} Hz, shed < ${num(c, "setpoint.shed_freq", 100, 2)}`, "h-small")}
        ${state(20, 172, on(c, "shed.active") ? "FEEDER SHED" : on(c, "shed.auto") ? "AUTO" : "OFF", on(c, "shed.active") || !on(c, "shed.auto"), "start")}
        ${alarmMark(c, "shed", 150, 134)}`,
        { x: 4, y: 114, w: 162, h: 72 },
      )}
      ${obj(
        c,
        "prot",
        `<rect x="520" y="22" width="190" height="70" class="h-panel${on(c, "prot.blocked") || on(c, "fault.active") ? " bad" : ""}"/>
        ${label(532, 42, `${prot}  FEEDER PROTECTION`, "h-tagname")}
        ${state(532, 62, on(c, "fault.active") ? "FAULT" : on(c, "prot.blocked") ? "BLOCKED" : on(c, "prot.tripped") ? "TRIPPED" : "IN SERVICE", on(c, "prot.blocked") || on(c, "fault.active"), "start")}
        ${label(532, 80, `pickup ${num(c, "prot.pickup", 1, 0)} A`, "h-small")}
        ${alarmMark(c, "prot", 698, 36)}`,
        { x: 514, y: 16, w: 202, h: 82 },
      )}
    </svg>`;
  };
  return { objects, alarms, svg };
}

// ---------------------------------------------------------------- food and beverage line

function food(sim: Sim): ScreenDef {
  const t = sim.plant.tags;
  const p = sim.plant.params;
  const ccp = sim.safetyName ?? "CCP";
  const objects: HmiObject[] = [
    {
      id: "mix",
      tag: "MIX-1",
      title: "Mixing and brix",
      rows: [
        { label: "Brix", sig: "brix", scale: 10, digits: 1, unit: "°Bx" },
        { label: "Recipe", sig: "setpoint.brix", scale: 10, digits: 1, unit: "°Bx" },
        { label: "Brix alarm", sig: "alarm.brix", on: "OUT OF SPEC", off: "In spec", bad: true },
      ],
      controls: [],
      note: () => `The recipe comes from the MES with each production order. Spec ${(p.brix - p.brixTol).toFixed(1)} to ${(p.brix + p.brixTol).toFixed(1)} °Bx.`,
    },
    {
      id: "pump",
      tag: t.pump ?? "P-201",
      title: "Product pump",
      rows: [
        { label: "State", sig: "pump.running", on: "Running", off: "Stopped" },
        { label: "Flow", sig: "flow", scale: 1, digits: 0, unit: "L/h" },
      ],
      controls: [{ kind: "pair", sig: "pump.run", label: "Product pump", one: "Start", zero: "Stop", confirm: { value: 0, text: "Stop the product pump? The filler runs its bowl empty and stops." } }],
    },
    {
      id: "past",
      tag: t.pasteuriser ?? "PHE-1",
      title: "Pasteuriser",
      rows: [
        { label: "Outlet", sig: "temp.outlet", scale: 10, digits: 1, unit: "°C" },
        { label: "Setpoint", sig: "setpoint.temp", scale: 10, digits: 1, unit: "°C" },
        { label: "Below legal minimum", sig: "alarm.temp_low", on: "ALARM", off: "No", bad: true },
        { label: "Steam control", sig: "steam.auto", on: "Auto", off: "OFF" },
      ],
      controls: [
        { kind: "setpoint", sig: "setpoint.temp", label: "Pasteurisation", scale: 10, digits: 1, unit: "°C", min: p.legalMin + 1, max: p.highTrip - 5 },
        { kind: "pair", sig: "steam.auto", label: "Steam control", one: "Auto", zero: "Off", confirm: { value: 0, text: "Turn the steam off? The juice cools and the CCP controller diverts it." } },
      ],
      note: () => `The HMI keeps the setpoint at least 1 °C above the legal minimum of ${p.legalMin} °C.`,
    },
    {
      id: "ccp",
      tag: ccp,
      title: "CCP controller and diversion valve",
      rows: [
        { label: "Valve", sig: "ccp.diverting", on: "DIVERT", off: "Forward" },
        { label: "Holding tube", sig: "ccp.temp", scale: 10, digits: 1, unit: "°C" },
        { label: "Divert below", sig: "ccp.min_temp", scale: 10, digits: 1, unit: "°C" },
        { label: "Bypass", sig: "ccp.bypassed", on: "BYPASSED", off: "Not bypassed", bad: true },
        { label: "High trip", sig: "ccp.high_trip", on: "STEAM CUT", off: "No", bad: true },
      ],
      controls: [],
      note: () => `The CCP controller checks the holding tube with its own sensor and sends juice below the legal minimum back to the balance tank. The HMI shows it but cannot change it.`,
    },
    {
      id: "filler",
      tag: t.filler ?? "FL-1",
      title: "Filler",
      rows: [
        { label: "State", sig: "filler.running", on: "Running", off: "Stopped" },
        { label: "Speed", sig: "speed.actual", scale: 1, digits: 0, unit: "bottles/min" },
        { label: "Setpoint", sig: "setpoint.speed", scale: 1, digits: 0, unit: "bottles/min" },
        { label: "Starved", sig: "alarm.starved", on: "NO PRODUCT", off: "No", bad: true },
      ],
      controls: [
        { kind: "pair", sig: "filler.run", label: "Filler", one: "Start", zero: "Stop", confirm: { value: 0, text: "Stop the filler?" } },
        { kind: "setpoint", sig: "setpoint.speed", label: "Filler speed", scale: 1, digits: 0, unit: "bottles/min", min: 60, max: p.fillerCapacity },
      ],
      note: () => `Rated for ${p.fillerCapacity} bottles a minute. The bowl holds about ${p.bufferSeconds} s of juice.`,
    },
    {
      id: "qc",
      tag: t.inspection ?? "QC-1",
      title: "Fill and cap inspection",
      rows: [
        { label: "Good", sig: "qc.good", scale: 1, digits: 0, unit: "/min" },
        { label: "Rejected", sig: "qc.rejects", scale: 1, digits: 0, unit: "/min" },
        { label: "Reject rate", sig: "qc.reject_pct", scale: 10, digits: 1, unit: "%" },
      ],
      controls: [],
    },
  ];
  const tempLow = (c: Ctx) => c.has("temp.outlet") && on(c, "pump.running") && c.v("temp.outlet") < p.legalMin * 10;
  const alarms: HmiAlarm[] = [
    { id: "unsafe", prio: 1, text: "Under-pasteurised juice going to the filler", obj: "ccp", active: (c) => tempLow(c) && c.has("ccp.diverting") && !on(c, "ccp.diverting") },
    { id: "bypass", prio: 1, text: `${ccp} bypassed: under-temperature juice would not be diverted`, obj: "ccp", active: (c) => on(c, "ccp.bypassed") },
    { id: "divert", prio: 2, text: `${t.fdv ?? "FDV"} diverting: juice below ${(p.legalMin).toFixed(1)} °C`, obj: "ccp", active: (c) => on(c, "ccp.diverting") },
    { id: "high", prio: 2, text: `${ccp} high temperature trip: steam cut`, obj: "ccp", active: (c) => on(c, "ccp.high_trip") },
    { id: "templow", prio: 2, text: `${t.pasteuriser ?? "Pasteuriser"} below the legal minimum`, obj: "past", active: (c) => on(c, "alarm.temp_low") },
    { id: "starved", prio: 2, text: `${t.filler ?? "Filler"} starved: no product`, obj: "filler", active: (c) => on(c, "alarm.starved") },
    { id: "brix", prio: 2, text: "Brix out of spec", obj: "mix", active: (c) => on(c, "alarm.brix") },
    { id: "pump", prio: 2, text: `${t.pump ?? "Pump"} stopped`, obj: "pump", active: (c) => c.has("pump.running") && !on(c, "pump.running") },
    { id: "steam", prio: 3, text: "Steam control off", obj: "past", active: (c) => c.has("steam.auto") && !on(c, "steam.auto") },
    { id: "filler-off", prio: 3, text: `${t.filler ?? "Filler"} stopped`, obj: "filler", active: (c) => c.has("filler.run") && !on(c, "filler.run") },
  ];
  const svg = (c: Ctx) => {
    const pump1 = on(c, "pump.running");
    const div = on(c, "ccp.diverting");
    const fwd = pump1 && !div;
    const filler = on(c, "filler.running");
    const ccpBad = on(c, "ccp.bypassed") || tempLow(c);
    return `<svg class="hmi-svg" viewBox="0 0 720 330" width="100%">
      ${obj(
        c,
        "mix",
        `<rect x="20" y="110" width="70" height="90" class="h-vessel"/>
        ${label(55, 102, "BALANCE TANK", "h-tagname", "middle")}
        ${box(c, 28, 142, "brix", 10, 1, "°Bx", { w: 44, tag: "BRIX", alarm: on(c, "alarm.brix") })}
        ${label(28, 186, `REC ${num(c, "setpoint.brix", 10, 1)}`, "h-small")}
        ${alarmMark(c, "mix", 84, 116)}`,
        { x: 14, y: 88, w: 82, h: 118 },
      )}
      <path d="M90 160 H125" class="h-pipe${pump1 ? " flow" : ""}"/>
      ${obj(c, "pump", `${pump(140, 160, pump1, !c.fresh("pump.running"))}${label(140, 196, t.pump ?? "P-201", "h-tagname", "middle")}${state(140, 210, pump1 ? "RUN" : "STOP", !pump1)}${alarmMark(c, "pump", 166, 138)}`, { x: 116, y: 130, w: 54, h: 88 })}
      <path d="M155 160 H190" class="h-pipe${pump1 ? " flow" : ""}"/>
      ${obj(
        c,
        "past",
        `<rect x="190" y="128" width="96" height="64" rx="4" class="h-vessel${pump1 && on(c, "steam.auto") ? " run" : ""}"/>
        ${label(238, 146, t.pasteuriser ?? "PHE-1", "h-tagname", "middle")}
        ${box(c, 206, 166, "temp.outlet", 10, 1, "°C", { w: 44, alarm: on(c, "alarm.temp_low") })}
        ${label(196, 212, `SP ${num(c, "setpoint.temp", 10, 1)} °C  STEAM ${on(c, "steam.auto") ? "AUTO" : "OFF"}`, "h-small")}
        ${alarmMark(c, "past", 280, 134)}`,
        { x: 184, y: 122, w: 108, h: 98 },
      )}
      <path d="M286 160 H300 V140 H320 V180 H340 V140 H360 V180 H380 V160 H425" class="h-pipe thin${pump1 ? " flow" : ""}"/>
      ${label(340, 200, "HOLDING TUBE", "h-small", "middle")}
      ${obj(
        c,
        "ccp",
        `${valve(440, 160, !div)}
        ${label(440, 132, t.fdv ?? "FDV-1", "h-tagname", "middle")}
        ${state(440, 146, on(c, "ccp.bypassed") ? "BYPASS" : div ? "DIVERT" : "FWD", div || on(c, "ccp.bypassed"))}
        <path d="M440 172 V290 H55 V200" class="h-pipe thin${pump1 && div ? " flow" : ""}"/>${label(250, 284, "DIVERT TO BALANCE TANK", "h-small", "middle")}
        <rect x="300" y="20" width="230" height="70" class="h-panel${ccpBad ? " bad" : ""}"/>
        ${label(312, 40, `${ccp}  CCP PASTEURISATION`, "h-tagname")}
        ${state(312, 60, on(c, "ccp.bypassed") ? "BYPASSED" : on(c, "ccp.high_trip") ? "HIGH TRIP" : div ? "DIVERTING" : "ARMED", ccpBad || on(c, "ccp.high_trip"), "start")}
        ${label(410, 60, `divert < ${num(c, "ccp.min_temp", 10, 1)} °C`, "h-small")}
        ${box(c, 312, 68, "ccp.temp", 10, 1, "°C", { w: 44 })}
        ${alarmMark(c, "ccp", 518, 34)}`,
        { x: 294, y: 14, w: 242, h: 196 },
      )}
      <path d="M455 160 H500" class="h-pipe thin${fwd ? " flow" : ""}"/>
      ${obj(
        c,
        "filler",
        `<circle cx="540" cy="160" r="36" class="h-vessel${filler ? " run" : ""}"/>
        ${label(540, 156, t.filler ?? "FL-1", "h-tagname", "middle")}
        ${label(540, 172, filler ? "RUN" : on(c, "alarm.starved") ? "STARVED" : "STOP", "h-small", "middle")}
        ${box(c, 512, 216, "speed.actual", 1, 0, "/min", { w: 40, tag: "SPEED" })}
        ${alarmMark(c, "filler", 572, 128)}`,
        { x: 500, y: 118, w: 82, h: 120 },
      )}
      <path d="M576 160 H612" class="h-pipe thin${filler ? " flow" : ""}"/>
      ${obj(
        c,
        "qc",
        `<rect x="612" y="128" width="96" height="64" rx="4" class="h-vessel"/>
        ${label(660, 146, t.inspection ?? "QC-1", "h-tagname", "middle")}
        ${box(c, 624, 168, "qc.good", 1, 0, "/min", { w: 36, tag: "" })}
        ${label(616, 212, `REJ ${num(c, "qc.reject_pct", 10, 1)} %`, "h-small")}
        ${alarmMark(c, "qc", 702, 134)}`,
        { x: 606, y: 122, w: 108, h: 98 },
      )}
    </svg>`;
  };
  return { objects, alarms, svg };
}

const SCREENS: Record<string, (sim: Sim) => ScreenDef> = { "water-tank": water, "gas-compressor": gas, "dc-cooling": dc, "metro-line": metro, "desal-ro": desal, substation, "food-line": food };

/** The HMI screen for a site's process model, if ZoneSim has one. */
export function screenFor(sim: Sim): ScreenDef | undefined {
  return SCREENS[sim.plant.model]?.(sim);
}

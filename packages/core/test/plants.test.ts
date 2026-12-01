import { describe, expect, it } from "vitest";
import { Sim, MemoryFS, createShell, builtinSite, builtinSiteIds, loadSiteFile, resolveSiteId, type IO } from "../src/index.js";

function plant(site: string) {
  const sim = new Sim({ clock: () => 0, site: builtinSite(site) });
  const shell = createShell(sim, new MemoryFS());
  sim.settle(6);
  const run = async (cmd: string) => {
    let out = "";
    const io: IO = { stdout: (t) => (out += t), stderr: (t) => (out += t), sleep: async (ms) => sim.settle(ms / 1000) };
    await shell.exec(cmd, io);
    return out.replace(/\x1b\[[0-9;]*m/g, "");
  };
  const snap = () => sim.plant.snapshot();
  return { sim, run, snap };
}

describe("plant names", () => {
  it("resolves the old site ids to the new ones", () => {
    expect(resolveSiteId("riverside-water")).toBe("water-treatment-1");
    expect(resolveSiteId("gas-compressor-station")).toBe("gas-compressor-1");
    expect(resolveSiteId("data-centre-cooling")).toBe("data-centre-1");
    expect(resolveSiteId("metro-line")).toBe("metro-line-1");
    expect(resolveSiteId("substation-1")).toBe("substation-1");
    expect(builtinSite("riverside-water").id).toBe("water-treatment-1");
  });

  it("names every built-in plant by type and number", () => {
    const names = builtinSiteIds().map((id) => builtinSite(id).name);
    for (const n of names) expect(n).toMatch(/ \d+(, segmented)?$/);
    expect(names).toContain("Food and Beverage Line 1");
  });

  it("still loads a site that extends an old id", () => {
    const { site, errors } = loadSiteFile("schema: zonesim-site/1\nid: wtp2\nname: Water Treatment Plant 2\nextends: riverside-water\n");
    expect(errors).toEqual([]);
    expect(site?.process.model).toBe("water-tank");
    expect(site?.hosts.some((h) => h.name === "plc-1")).toBe(true);
  });
});

describe("Desalination Plant 1", () => {
  it("diverts salty water when the analyser sees it, and lets it through when the analyser is tampered with", async () => {
    const { run, snap } = plant("desalination-1");
    expect(snap().producing).toBe(true);
    await run("ssh ews-01 modbus write ro-plc hr 0 520");
    await run("ssh ews-01 modbus write qa-1 hr 0 50");
    await run("wait 120");
    expect(snap().offSpecForward).toBe(true);
  });

  it("damages the membranes when the high-pressure trip is bypassed", async () => {
    const { run, snap } = plant("desalination-1");
    await run("ssh ews-01 modbus write sis-1 coil 0 1");
    await run("ssh ews-01 modbus write ro-plc hr 0 640");
    await run("wait 300");
    expect(snap().membranesDamaged).toBe(true);
  });
});

describe("Electrical Substation 1", () => {
  it("lowers the load when the voltage is reduced", async () => {
    const { run, snap } = plant("substation-1");
    const before = snap().loadServed as number;
    await run("ssh hmi-01 modbus write rtu-1 hr 0 323");
    await run("wait 60");
    expect(snap().loadServed).toBeLessThan(before);
    expect(snap().feedersLive).toBe(3);
  });

  it("refuses to close a breaker onto an earthed feeder", async () => {
    const { run, snap } = plant("substation-1");
    await run("ssh hmi-01 modbus write rtu-1 coil 5 0");
    await run("ssh hmi-01 modbus write rtu-1 coil 7 1");
    await run("ssh hmi-01 modbus write rtu-1 coil 5 1");
    await run("wait 2");
    expect(snap().earthF2).toBe(true);
    expect(snap().breakerF2).toBe(false);
    expect(snap().txDamaged).toBe(false);
  });

  it("sheds the industrial park when the load shedding setting is raised above 50 Hz", async () => {
    const { run, snap } = plant("substation-1");
    await run("ssh corp-pc modbus write rtu-1 hr 1 5010");
    await run("wait 10");
    expect(snap().f1Live).toBe(false);
    expect(snap().f3Live).toBe(true);
  });
});

describe("Food and Beverage Line 1", () => {
  it("diverts under-temperature juice and starves the filler", async () => {
    const { run, snap } = plant("food-beverage-1");
    expect(snap().fillerRunning).toBe(true);
    await run("ssh corp-pc modbus write line-plc hr 0 700");
    await run("wait 120");
    expect(snap().diverting).toBe(true);
    expect(snap().fillerRunning).toBe(false);
    expect(snap().bottlesUnsafe).toBe(0);
  });

  it("fills unsafe bottles when the CCP controller is bypassed", async () => {
    const { run, snap } = plant("food-beverage-1");
    await run("ssh ews-01 modbus write ccp-1 coil 0 1");
    await run("ssh ews-01 modbus write line-plc hr 0 650");
    await run("wait 60");
    expect(snap().unsafeForward).toBe(true);
    expect(snap().bottlesUnsafe as number).toBeGreaterThan(0);
  });

  it("drifts out of spec when the recipe in the controller is changed", async () => {
    const { run, snap } = plant("food-beverage-1");
    await run("ssh corp-pc modbus write line-plc hr 1 125");
    await run("wait 180");
    expect(snap().brixOk).toBe(false);
    expect(snap().bottlesOffSpec as number).toBeGreaterThan(0);
    await run("ssh mes-01 modbus write line-plc hr 1 110");
    await run("wait 120");
    expect(snap().brixOk).toBe(true);
  });
});

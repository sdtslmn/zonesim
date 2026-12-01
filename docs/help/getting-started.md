# Getting started

ZoneSim is a training simulator for OT and ICS security. It runs a plant in
your browser, with controllers, a safety system, an HMI, a historian and an
office network, and a live process behind them. You segment it into zones
and conduits, filter Modbus, and handle alerts, and the labs check your work.

There are seven plants, each with its own labs. They are named by type and
number, so your own copy can be Water Treatment Plant 2 or Substation 4.

- **Water Treatment Plant 1**: a tank, pumps, chlorine dosing and a
  safety trip on high level.
- **Gas Compressor Station 1**: a gas pipeline compressor with anti-surge
  protection, an emergency shutdown system, a flow computer, and a control
  centre that runs it over a WAN.
- **Data Centre 1**: chillers, pumps and CRAH units cooling a data
  hall, a power meter, and the fire suppression panel.
- **Metro Line 1**: a traction power substation feeding the third
  rail, tunnel ventilation with a fire mode, and an emergency trip system
  that protects track crews, all run from an operations control centre
  (OCC) over the backbone, with a backup OCC that stays passive until the
  OCC is lost.
- **Desalination Plant 1**: seawater reverse osmosis, with a high-pressure
  pump, membranes, a safety trip, and an analyser that diverts salty water
  away from the city.
- **Electrical Substation 1**: two 132 kV lines and transformers feeding
  three 33 kV feeders, a protection relay, an earth switch interlock and
  under-frequency load shedding, run from a regional control centre.
- **Food and Beverage Line 1**: a juice line with a pasteuriser, a CCP
  controller that keeps under-pasteurised juice out of the bottles, a
  filler, and an MES that sends the recipes.

Nothing leaves your browser and nothing real is touched.

## The screen

- **Top bar**: the views. The **Map** of the network with live traffic, the
  **HMI** (the operator screen, see [The HMI screen](hmi.md)), the **Plant**
  view with the real process, data flows, design checks and alerts, and the
  **Monitor**, the SOC analyst's console (see [The OT monitor](monitor.md)).
  On the right, the plant switcher changes plant in one click or loads your
  own site. **Home** (or the ZoneSim name) takes you back to the start page.
- **Left**: the **Labs** list with a filter and a dot per lab that turns
  green when you finish it, the current lab, this **Help**, and the **Site**
  tab where you pick or load a plant.
- **Middle**: your **job**. Operator, network engineer, SOC analyst or
  attacker. Each job connects the terminal to the places that person works
  from and offers the commands they use most. Below it, the view you picked,
  with the strip that shows the plant at a glance. The panel button next to
  the view's name hides the left side.
- **Bottom**: the **terminal**. Drag its top edge to make it taller or
  shorter, change the font size with the minus and plus buttons, or fold it
  away with the arrow. ZoneSim remembers your layout. Under it, the status
  bar shows whether the plant is running, the lab and the plant time.

On a phone the panels stack, with a tab bar at the top.

## Your first five minutes

1. Open lab 1 of a plant on the left. Read the intro and the tasks.
2. Click in the terminal and type `hosts`. Press Enter.
3. Type `plant`, then `hmi`. You now know what is on the network and what
   the plant is doing.
4. Follow the tasks. When you think you are done, click **Check my work**
   or type `check`.
5. Stuck? **Hint** gives one hint at a time. **Solution** shows the
   commands.

## The console and the hosts

You start on the **console**, an out-of-band management station. Commands
there change the design (zones, conduits, firewall rules) and show you the
state of things, but they send no traffic on the plant network.

To act from a host, log in to it: `ssh hmi-01`. Commands on a host send real
(simulated) traffic, which the firewalls filter and the IDS watches. Type
`exit` to go back. You can also run one command on a host without logging
in: `ssh hmi-01 modbus read plc-1 hr 0 3`.

## Keyboard

| Key | What it does |
| --- | --- |
| Tab | complete a command, host or file name |
| Up, Down | earlier commands |
| Ctrl+C | cancel the line |
| Ctrl+L | clear the screen |
| Ctrl+A, Ctrl+E | start or end of the line |
| Ctrl+U, Ctrl+W | delete the line, or the last word |

## Progress

Finished labs are saved in this browser. Your own sites are saved here too.
Clearing the site data of this page removes both.

## Flat at the start

Every plant starts as found: one flat network, where the office PC can
reach the controllers. That is the problem the labs solve. To see what a
finished design looks like, pick **Water Treatment Plant 1, segmented** in the Site tab.
To look around another plant without a lab, click **Explore this plant** in
the Labs tab.

## Next

- [Commands](commands.md) lists everything you can type.
- [Concepts](concepts.md) explains zones, conduits, Purdue levels and SL-T.
- [Modbus](modbus.md) explains the protocol the plant runs on.
- [Use your own plant](customize.md) shows how to load your own site.

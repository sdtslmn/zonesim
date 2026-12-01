# Roadmap

ZoneSim is being reworked around jobs: the people who work on a plant. Each
release adds one of them.

## In 0.8

- Plants are named by type and number: Water Treatment Plant 1, Gas
  Compressor Station 1, Data Centre 1, Metro Line 1. Old site ids, links and
  `extends:` values still work
- Three new plants, each with 12 labs: Desalination Plant 1 (seawater
  reverse osmosis with a high-pressure trip and a water quality analyser),
  Electrical Substation 1 (132/33 kV with a protection relay, an earth
  switch interlock, under-frequency load shedding and a regional control
  centre) and Food and Beverage Line 1 (a juice line with a pasteuriser, a
  CCP controller for food safety, a filler and an MES)
- Each new plant has its own HMI screen and plant view (82 labs in all)

## In 0.7.1

- A brighter look: the views are icon tabs in the top bar, the Labs list
  has a filter, sections per plant and a dot per lab that turns green when
  it is done, and the job bar, the view and the terminal sit in cards
- The terminal has font size buttons, the left panel can be hidden, and a
  status bar shows whether the plant is running, the lab and the plant time

## In 0.7

- The SOC analyst job gets an OT monitoring console, the Monitor tab:
  a dashboard, alerts, an asset inventory, links and the packets themselves
- The IDS sensor learned a baseline while it was commissioned (the plant's
  polling and data flows). In protecting mode a new link or a new Modbus
  function code raises an anomaly alert; in learning mode everything it sees
  becomes normal
- Alerts are mapped to MITRE ATT&CK for ICS and say what to check first.
  Anomaly alerts can be learned as normal when they turn out to be planned
- The asset inventory knows a controller's vendor, model and firmware once
  the sensor has seen a device identification reply
- New terminal commands: `ids` (mode, links, baseline, learn) and `assets`

## In 0.6

- The metro now follows how metros are run: the PCS and TVCS SCADA, the
  historian, the engineering workstation and the DMZ sit at the OCC, and
  reach the controllers at the station over the backbone
- The backup OCC is passive: it sends nothing to the station until the OCC
  is lost. `takeover start` loses the OCC (its hosts stop, the BOCC runs the
  operator screen and polls), `takeover end` brings it back
- Site files can describe a passive backup centre (`standby`), and polls
  and flows that only apply after a takeover (`when: takeover`)
- Two new design checks: the backup stays passive, and it can take over.
  `fw disable` and `fw enable` keep a rule but switch it off or on, so the
  BOCC's rules can be built, tested and left off
- The IDS flags any write from the passive BOCC while the OCC has control
- Metro labs rewritten for the OCC, plus a new one: the OCC is evacuated,
  take over from the BOCC (12 metro labs, 46 in all)

## In 0.5

- A fourth plant, Metro Line 1: a traction power substation
  (rectifier, 750 V DC feeder breaker with overcurrent protection and auto
  reclose), trains that are stranded in the tunnel when the line goes dead,
  tunnel ventilation with a fire mode, and an emergency trip system that
  keeps the third rail dead while a crew works on the track
- The OCC and the backup OCC run the line over the metro WAN; the traction
  power maker supports it from the internet
- 11 metro labs, from a tour to an attack that strands trains, a lowered
  protection setting that keeps tripping the feeder, a live rail under a
  track crew, and a full zone and conduit design
- An HMI screen for the OCC, which runs both the traction power and the
  tunnel fans (the HMI now writes to every controller it is a
  normal writer for)

## In 0.4

- An HMI screen for each plant, in the high-performance HMI style: grey and
  calm, dark for running equipment, colour only for alarms, magenta for
  stale values
- Click equipment to open its faceplate: start and stop, auto and manual,
  setpoints with safe ranges, confirmations for commands that can hurt the
  plant. Safety systems are shown but read-only
- The HMI shows what the HMI host last read, and every command is a Modbus
  write from the HMI host through the firewall. When the network blocks it,
  the screen goes stale and commands get no response
- Alarms with priorities, acknowledgement and an alarm list; an events list
  of operator actions (`hmi actions` in the terminal)
- The Operator job opens the HMI

## In 0.3

- Jobs above the map: operator, network engineer, SOC analyst and attacker.
  Each job connects the terminal to the places that person works from
- A firewall and switches on every plant, with their own command lines:
  FortiOS on the firewall, Hirschmann HiOS or Cisco IOS on the switches (pick
  the brand of each switch in the Site tab)
- Zones are VLANs on the switches or firewall ports; conduit rules are
  firewall policies; Modbus function code filtering is an application control
  list. The console commands and the device commands change the same thing
- A switch port that is shut down, or not a member of its own VLAN, cuts its
  host off
- The firewall's traffic log and policy hit counters
- Site files describe the network: the firewall, the switches and which host
  is on which port, and the VLAN or firewall port of each zone

## Next, by job

- Labs rewritten per job, so a lab says who you are and where you work from
- Network engineer: more firewall brands

## In 0.2

- Bring your own plant: describe a site in a YAML file (host names, IP
  addresses, Purdue levels, Modbus maps, process parameters, data flows, IDS
  baseline), starting from the built-in plant with `extends` and `rename`
- Load sites in the browser from a file, a URL (`?site=`) or the built-in
  editor; they are saved in the browser
- Labs use roles and placeholders, so they run on custom sites; each lab is
  checked against the chosen site and falls back to its own site when it does
  not fit
- A JSON Schema for site files, for completion and checks in editors
- Two new plants, each with 11 labs: Gas Compressor Station 1 (gas
  pipeline: anti-surge, ESD, relief valve, fiscal flow computer, a control
  centre over a WAN) and Data Centre 1 (N+1 chillers, CRAH units, IT
  load and PUE, a fire suppression panel, a customer portal)
- A reference site, `water-treatment-1-segmented`: Water Treatment Plant 1 with the finished zone
  and conduit design
- New layout: Labs, Help and Site on the left, map and plant on the top
  right, and the terminal docked at the bottom (resizable, foldable); stacked
  panels on phones
- Help pages inside the app: getting started, commands, concepts, Modbus,
  using your own plant, FAQ
- The interactive terminal app is replaced by the browser app; the command
  line tool now checks site files and labs (`zonesim validate`)

## In 0.1

- A simulated water treatment plant: tank, inlet pump, chlorine dosing, a
  PLC and an independent safety system, with real consequences (overflow,
  unsafe water) when settings change
- Nine hosts across the Purdue levels, starting on a flat network
- Zones, conduits and firewall rules, including Modbus function code filtering
- Modbus TCP read, write and device identification, nmap-style scanning,
  ping, curl, rdp and ssh between hosts
- A passive IDS sensor (unauthorized writes, writes to the safety system,
  scans, reconnaissance, remote access from the internet)
- Plant data flows and a design review with eight security checks
- 12 labs, from a plant tour to a full zone and conduit design
- Browser app with a live network map and plant view, and a terminal app

## Later

ZoneSim stays a standalone project with no dependencies on other simulator
repos.

- More plants: a wastewater pumping station, an oil terminal, a pharmaceutical batch process
- The substation with DNP3 or IEC 61850 next to Modbus
- Metro: signalling interfaces, platform screen doors, and IEC 60870-5-104 for the traction power SCADA
- DNP3 next to Modbus, and a second site connected over a WAN
- More scenarios: ransomware spreading from the office, an insider on the
  engineering workstation, a rogue device in the control zone
- Write detection rules for the IDS and test them against recorded attacks
- A risk assessment lab that derives SL-T per zone (IEC 62443-3-2)
- PLC program change detection and backup
- A timed exam mode, and a classroom mode for trainers

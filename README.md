# ZoneSim

**An OT/ICS security training simulator.** Take a plant that sits on one
flat network, and secure it: group the hosts into IEC 62443 zones, connect
them with conduits and firewall rules, filter Modbus function codes, route
vendor access through a DMZ, and investigate the alerts when someone attacks
the plant. Pick a job (operator, network engineer, SOC analyst or attacker)
and work from where that person works: the HMI, the firewall and switches in
their own command lines (FortiOS, Hirschmann HiOS, Cisco IOS), the OT
monitoring console, or a foothold in the office. There are seven plants to
practise on (a water treatment plant, a gas compressor station, a data
centre, a metro line, a desalination plant, an electrical substation and a
juice filling line), 82 labs, and you can load your own site. It runs in
your browser, and nothing real is touched.

**Try it in your browser: [sdtslmn.github.io/zonesim](https://sdtslmn.github.io/zonesim/)**

![ZoneSim during a lab: the lab on the left, the network map with a dropped Modbus write on the top right, and the terminal docked at the bottom](docs/images/web-lab.png)

*Lab 7, with the function code filter in place: the historian's Modbus
write is dropped at the operations to control conduit. Every new session
starts from the flat network as found; the labs build this design step by
step. [Open this lab](https://sdtslmn.github.io/zonesim/?lab=i03), or see the
[finished design](https://sdtslmn.github.io/zonesim/?site=water-treatment-1-segmented).*

## What you can do

- **Look around a working plant.** Each plant runs a live process with real
  consequences. At Water Treatment Plant 1, turn off dosing and the water becomes unsafe,
  or bypass the safety system and the tank overflows. At the compressor
  station, close the anti-surge valve and the compressor surges and trips,
  or bypass the ESD and the relief valve vents gas. In the data centre, stop
  the chilled water pumps and the servers shut down within minutes. On the
  metro, open the feeder breaker and trains are stranded in the tunnel, or
  bypass the emergency trip and the third rail goes live with a crew on it.
  At the desalination plant, bypass the high-pressure trip and the membranes
  are destroyed; at the substation, block the protection relay and a fault
  on a feeder burns out both transformers; on the juice line, bypass the
  CCP controller and under-pasteurised juice goes into the bottles.
- **Watch it as a SOC analyst.** An OT monitoring console shows what the
  IDS sensor sees: an asset inventory with controller firmware, who talks to
  whom, the packets, and alerts mapped to MITRE ATT&CK for ICS with what to
  check first. The sensor compares traffic with a baseline it learned, so a
  new link or a new Modbus function code stands out. Learn planned changes,
  and see what happens when a sensor is left learning during an attack.
- **Take over from the backup centre.** The metro is run from an OCC, with a
  backup OCC that stays passive, its firewall rules built but switched off.
  Lose the OCC with `takeover start` and bring the line back from the BOCC.
- **Run it from the HMI.** Each plant has an operator screen in the
  high-performance HMI style. Click a pump, the compressor or a chiller to
  start, stop or change a setpoint. Every command is a Modbus write from the
  HMI host through the firewall, so when your design blocks the HMI, the
  operator sees it go stale.
- **Attack it from the inside.** Scan for controllers from the office PC, read
  the PLC's firmware, and write to it. Modbus has no login, so on a flat
  network that just works, and the IDS sees it.
- **Design zones and conduits.** Move hosts into zones, connect zones with
  conduits, and write least-privilege rules. Every conduit denies by default.
- **Configure the real devices.** Each plant has a firewall and switches you
  can log in to. Create VLANs and move ports on a Hirschmann or Cisco switch,
  and write policies and application control lists on a FortiGate. Zones are
  VLANs, conduit rules are firewall policies, and both views stay in step.
- **Filter Modbus.** Let the historian read with function codes 3 and 4 but
  never write, and keep the safety system read-only from the network.
- **Keep the plant running.** Each plant needs its data flows (HMI polling,
  historian collection, the control centre, customer dashboards, vendor
  support). Block one and the HMI goes blind or the reports stop, and the
  simulator tells you why.
- **Watch it happen.** The network map shows zones, conduits and every
  request as a dot: green when it gets through, red where a firewall stops it.
- **Get reviewed.** `report` checks your design against eight security
  checks, from "office cannot reach control" to "remote access goes through a
  jump host with MFA".
- **Bring your own plant.** Describe your site in a short YAML file and load
  it in the Site tab. The labs fill in your names, addresses, registers and
  setpoints.

## Labs

Every lab is checked automatically, with hints and a solution. Each plant
has its own set, from a tour to a full zone and conduit design.

| Water Treatment Plant 1 | Gas Compressor Station 1 | Data Centre 1 | Metro Line 1 |
|---|---|---|---|
| 1. Get to know the plant | 1. Get to know the compressor station | 1. Get to know the data hall | 1. Get to know the metro line |
| 2. Read the process over Modbus | 2. Read the pressures over Modbus | 2. Read temperatures and power over Modbus | 2. Read the traction power over Modbus |
| 3. Change a setpoint like an operator | 3. Lower the discharge pressure like an operator | 3. Raise the chilled water temperature to save energy | 3. Start the tunnel fans earlier in a heatwave |
| 4. Why a flat network is dangerous | 4. One write from the office trips the compressor | 4. Stopping the pumps from the office | 4. One write from the office stops every train |
| 5. Group the hosts into zones | 5. Group the station into zones | 5. Group the facility systems into zones | 5. Group the OCC and the station into zones |
| 6. Connect the zones with conduits | 6. Connect the zones with conduits | 6. Connect the zones with conduits | 6. Connect the zones with conduits |
| 7. Filter Modbus function codes | 7. Filter Modbus across the WAN | 7. Make monitoring read-only | 7. Keep the BOCC passive, and ready to take over |
| 8. Office reports through the DMZ | 8. Compressor maker support through a jump host | 8. Chiller vendor support through a jump host | 8. Traction power maker support through a jump host |
| 9. Vendor remote access through a jump host | 9. The gas bill does not add up | 9. The hall is running hot | 9. Trains keep stopping |
| 10. Investigate an unauthorized write | 10. Someone bypassed the pressure trip | 10. Someone isolated the fire suppression | 10. The track is live with a crew on it |
| 11. Someone bypassed the safety system | 11. Segment the whole station from scratch | 11. Segment the whole facility from scratch | 11. The OCC is evacuated, take over from the BOCC |
| 12. Segment the whole plant from scratch | | | 12. Segment the whole line from scratch |

| Desalination Plant 1 | Electrical Substation 1 | Food and Beverage Line 1 |
|---|---|---|
| 1. Get to know the desalination plant | 1. Get to know the substation | 1. Get to know the juice line |
| 2. Read the RO train over Modbus | 2. Read the substation over Modbus | 2. Read the line over Modbus |
| 3. Raise production for the summer peak | 3. Lower the voltage to cut peak demand | 3. Speed up the filler for a big order |
| 4. Stopping the city's water from the office | 4. Switching off the hospital from the office | 4. Stopping the line from the office |
| 5. Group the plant into zones | 5. Group the substation into zones | 5. Group the line into zones |
| 6. Connect the zones with conduits | 6. Connect the zones with conduits | 6. Connect the zones with conduits |
| 7. Make the historian and the HMI read-only where they should be | 7. Nobody blocks the protection from the network | 7. Nobody bypasses the CCP from the network |
| 8. Plant builder support through a jump host | 8. Protection vendor support through a jump host | 8. Filler maker support through a jump host |
| 9. The plant keeps tripping | 9. The industrial park keeps losing power | 9. Thousands of bottles out of spec |
| 10. The pressure is climbing and the trip is bypassed | 10. Someone tried to close onto an earthed feeder | 10. Under-pasteurised juice in the bottles |
| 11. The analyser says the water is fine | 11. Lock down the control centre link | 11. Lock down the MES link |
| 12. Segment the whole plant from scratch | 12. Segment the whole substation from scratch | 12. Segment the whole line from scratch |

Link straight to a lab with `?lab=`, for example
[?lab=i03](https://sdtslmn.github.io/zonesim/?lab=i03) (Water Treatment Plant 1),
[?lab=g09](https://sdtslmn.github.io/zonesim/?lab=g09) (compressor station),
[?lab=d10](https://sdtslmn.github.io/zonesim/?lab=d10) (data centre),
[?lab=m10](https://sdtslmn.github.io/zonesim/?lab=m10) (metro),
[?lab=r10](https://sdtslmn.github.io/zonesim/?lab=r10) (desalination),
[?lab=e10](https://sdtslmn.github.io/zonesim/?lab=e10) (substation) or
[?lab=f10](https://sdtslmn.github.io/zonesim/?lab=f10) (juice line).

## The plants

| Plant | Process | Controllers | Also on the network |
|---|---|---|---|
| [Water Treatment Plant 1](sites/water-treatment-1.yaml) | A tank filled by a pump, chlorine dosing, a high-level safety trip | plc-1, sis-1 | office PC, historian and its DMZ copy, jump host, vendor laptop |
| [Gas Compressor Station 1](sites/gas-compressor-1.yaml) | Pipeline compressor with discharge pressure control, anti-surge recycle, ESD trip, relief valve | ucp-1, esd-1, flow computer fc-1 | the pipeline control centre over a WAN, the compressor maker over the internet |
| [Data Centre 1](sites/data-centre-1.yaml) | N+1 chillers, chilled water pumps, CRAH units, IT load and PUE | cpc-1, fire panel fp-1, power meter pm-1 | BMS, DCIM, a customer portal for colocation tenants, the chiller vendor |
| [Metro Line 1](sites/metro-line-1.yaml) | Traction power (rectifier, 750 V DC feeder with overcurrent protection), trains, tunnel ventilation with fire mode | traction power tps-1, tunnel ventilation tvc-1, emergency trip system ets-1 | SCADA, historian and engineering at the OCC over the backbone, a passive backup OCC, the traction power maker over the internet |
| [Desalination Plant 1](sites/desalination-1.yaml) | Seawater reverse osmosis: intake, high-pressure pump, membranes, recovery control, a conductivity analyser that diverts off-spec water, a product tank | ro-plc, high-pressure trip sis-1, analyser qa-1 | historian and report server, the water authority reading production reports, the plant builder over the internet |
| [Electrical Substation 1](sites/substation-1.yaml) | 132/33 kV: two lines, two transformers with thermal limits, three feeders, an earth switch interlock, under-frequency load shedding, voltage control | RTU rtu-1, protection relay prot-1, power quality meter pqm-1 | the regional control centre over the utility WAN, historian, the protection vendor over the internet |
| [Food and Beverage Line 1](sites/food-beverage-1.yaml) | A juice line: brix dosing, a pasteuriser, the flow diversion valve, a filler and an inspection station | line-plc, CCP controller ccp-1, inspection qc-1 | an MES with recipes and batch records, the filler maker over the internet |

Plants are named by type and number, so your own copy can be Water
Treatment Plant 2 or Substation 4. Every plant starts on one flat network,
with every data flow working and most security checks failing. Water Treatment Plant 1 also comes as
[water-treatment-1-segmented](sites/water-treatment-1-segmented.yaml), the same plant with the
finished design, to compare with yours. The plants, devices, vendors and
register maps are fictional.

![Gas Compressor Station 1 in lab G4: two Modbus writes from the office PC closed the anti-surge valve and the compressor is in surge](docs/images/web-gas.png)

![Data Centre 1 in lab D4: the chilled water pumps were stopped from the office PC and the cold aisle is above the recommended 27 °C](docs/images/web-dc.png)

![Metro Line 1 after one Modbus write from the office PC opened the feeder breaker: four trains stranded in the tunnel, shown on the OCC SCADA's HMI](docs/images/web-metro.png)

![Desalination Plant 1 in lab R10: the high-pressure trip is bypassed and the recovery setpoint raised, so the feed pressure is climbing towards the membrane limit](docs/images/web-desal.png)

![Electrical Substation 1 in lab E4: one Modbus write from the office PC opened feeder F3 to the hospital and the water pumping station, shown on the substation HMI](docs/images/web-substation.png)

![Food and Beverage Line 1 in lab F10: the CCP controller is bypassed and the pasteuriser runs below the legal minimum, so under-pasteurised juice is going into the bottles](docs/images/web-food.png)

For example, Water Treatment Plant 1's hosts:

| Host | IP | Purdue level | Role |
|---|---|---|---|
| vendor-laptop | 203.0.113.50 | 5 Internet | Remote vendor support (`vendor`) |
| corp-pc | 10.10.40.21 | 4 Enterprise | Office workstation (`office`) |
| hist-dmz | 10.10.35.10 | 3.5 DMZ | Historian copy for office reports (`report-server`) |
| jump-01 | 10.10.35.20 | 3.5 DMZ | Remote access jump host (`jump`) |
| historian | 10.10.30.10 | 3 Operations | Process historian (`historian`) |
| hmi-01 | 10.10.20.10 | 2 Supervisory | Operator HMI (`hmi`) |
| ews-01 | 10.10.20.30 | 2 Supervisory | Engineering workstation (`ews`) |
| plc-1 | 10.10.10.10 | 1 Control | Tank and dosing PLC, Modbus TCP (`plc`) |
| sis-1 | 10.10.10.20 | 1 Control | Safety instrumented system, Modbus TCP (`sis`) |

## Use your own plant

Start from the [template](sites/templates/my-site.yaml), change what you
need, and load it in the **Site** tab. Anything you leave out comes from the
site you extend (here Water Treatment Plant 1; the other plants work the same way):

```yaml
schema: zonesim-site/1
id: my-water-plant
name: Water Treatment Plant 2
extends: water-treatment-1
rename: { plc-1: tank-plc, hmi-01: scada-hmi }
hosts:
  - { name: tank-plc, ip: 192.168.10.10 }
  - { name: scada-hmi, ip: 192.168.20.10 }
process:
  params: { stopLevel: 75 }
```

Labs find hosts by role, so they keep working: lab 3 now asks you to set
tank-plc's stop level from scada-hmi, to 70 %. ZoneSim checks every lab
against your site and runs the ones that do not fit on Water Treatment Plant 1, with the
reason. Share a site with a link: `?site=https://.../my-site.yaml`.

The full guide is in [docs/help/customize.md](docs/help/customize.md), and
[schema/site.schema.json](schema/site.schema.json) gives completion in
editors such as VS Code.

![The Site tab after loading Water Treatment Plant 2, a copy of Water Treatment Plant 1 with its own names and addresses: all 12 of its labs run on it](docs/images/web-site.png)

## A taste of the console

```
console:~$ ssh corp-pc modbus write plc-1 coil 1 0
plc-1 (10.10.10.10:502) fc 5, write single coil: coil 1 (P201_ENABLE) = 0  OK

console:~$ zone create enterprise --sl 1
console:~$ zone add enterprise corp-pc
console:~$ conduit create ent-dmz enterprise dmz
console:~$ fw allow ent-dmz from corp-pc to hist-dmz https

console:~$ fw allow ops-control from historian to plc-1 modbus fc 3,4
console:~$ test historian plc-1 modbus fc 6
✘ blocked  historian → plc-1 modbus fc 6
  function code 6 is not allowed by conduit ops-control rule 1
```

The console is an out-of-band management station: it designs zones and reads
alerts, but sends no plant traffic. To act from a host, `ssh` to it. Type
`help` for every command, or open the **Help** tab.

The same design on the devices themselves:

```
console:~$ ssh sw-01
(Hirschmann SW-WTP1-01) > enable
(Hirschmann SW-WTP1-01) # vlan database
(Hirschmann SW-WTP1-01) (Vlan)# vlan add 20
(Hirschmann SW-WTP1-01) (Vlan)# name 20 control
...
console:~$ ssh fw-01
FGR60F-WTP1 # config firewall policy
FGR60F-WTP1 (policy) # edit 0
new entry '2' added
FGR60F-WTP1 (2) # set srcintf "operations"
FGR60F-WTP1 (2) # set dstintf "control"
FGR60F-WTP1 (2) # set service "MODBUS"
FGR60F-WTP1 (2) # set application-list "modbus-read"
```

![The network engineer job on the segmented Water Treatment Plant 1: the terminal is on the FortiGate, showing a policy with an application control list that lets only Modbus reads through](docs/images/web-devices.png)

See [Firewall and switches](docs/help/devices.md) for the commands. ZoneSim
imitates these command lines for practice and is not affiliated with
Fortinet, Belden (Hirschmann) or Cisco.

![The operator job at Gas Compressor Station 1: the HMI tab with the compressor faceplate open, showing its values, start and stop, auto and manual, and the pressure setpoint](docs/images/web-hmi.png)

![The SOC analyst job on the metro: the OT monitor's alert list after an office PC scanned the station and lowered the feeder's trip setting, with the unauthorized write open, its ATT&CK techniques and what to check](docs/images/web-monitor.png)

See [The OT monitor](docs/help/monitor.md) for how the sensor learns and what
each tab shows.

## The screen

The top bar has the views: the network map, the HMI, the plant view and the
OT monitor. The HMI shows what the operator sees; the plant view shows the
real process; the monitor shows what the IDS sensor sees. On its right, the
plant switcher changes plant in one click.

Labs, Help and Site are on the left, with a filter to find a lab and a dot
that turns green when you finish one. In the middle, pick your job: it sets
where the terminal is connected (the HMI, a switch, the firewall, the
console or a host in the office) and gives you the commands that job uses
most. The terminal is docked at the bottom: drag its edge to resize it,
change the font size, or fold it away. The status bar along the bottom shows
whether the plant is running, the lab you are in and the plant time. The
panel button hides the left side when you need room. On a phone the panels
stack behind a tab bar.

## Run it on your computer

You need Node.js 20.19 or newer.

```
git clone https://github.com/sdtslmn/zonesim.git
cd zonesim
npm install
npm run dev:web                      # the simulator on http://localhost:5173
npm run validate -- my-site.yaml     # check a site file, and which labs run on it
```

`npm test` runs the tests and `npm run validate-labs` checks that every lab is
solved by its own solution.

## How close to reality is it?

Close enough to learn the ideas, simple enough to stay readable:

- Hosts in a zone talk freely. Traffic between zones needs a conduit between
  exactly those two zones, and its rules are checked top-down with an
  implicit deny at the end. Each plant has one central firewall; real
  networks often route through several.
- The device command lines cover what zones, conduits and Modbus filtering
  need (VLANs, ports, policies, addresses, services, application control,
  the traffic log), not everything the real products do.
- Modbus TCP behaves like the real protocol for function codes 1 to 6, 15, 16
  and 43, including exceptions. Other protocols are modelled at the
  connection level only.
- The IDS uses simple rules (baseline writers, writes to the safety system,
  scans, device identification reads, remote access from the internet).
- Standards are referenced for orientation. ZoneSim is a training tool, not
  a compliance or assessment tool.

See [docs/roadmap.md](docs/roadmap.md) for what is coming next, and
[CONTRIBUTING.md](CONTRIBUTING.md) to add a lab.

## License

Apache License 2.0. See [LICENSE](LICENSE) and [NOTICE](NOTICE).

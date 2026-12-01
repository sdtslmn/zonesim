# Concepts

A short guide to the ideas the labs use. The references at the end of each
lab point to the standards.

## Purdue levels

The Purdue model sorts plant systems into levels, from the physical process
up to the business:

| Level | What lives there | In the built-in plant |
| --- | --- | --- |
| 5 | The internet, outside parties | vendor-laptop |
| 4 | Business and office IT | corp-pc |
| 3.5 | The DMZ between IT and OT | hist-dmz, jump-01 |
| 3 | Site operations | historian |
| 2 | Supervisory control | hmi-01, ews-01 |
| 1 | Controllers | plc-1, sis-1 |
| 0 | Sensors, pumps and valves | the tank and pumps |

The levels are a starting point for zones, not a rule. ZoneSim draws the
map in Purdue bands. The other plants follow the same pattern: at the
compressor station and the substation the control centre sits at level 3
across a WAN, in the data centre the DCIM is at level 3 and the BMS at
level 2, and on the juice line the MES takes the historian's place at
level 3.

## The processes

**Water treatment (Water Treatment Plant 1).** A pump fills a tank between two levels and
chlorine is dosed into the water. The safety system stops the pump on
high-high level, independent of the PLC.

**Gas compression (Gas Compressor Station 1).** The compressor speed holds the discharge
pressure. At low flow a centrifugal compressor can **surge**: gas flows
backwards through it in violent cycles that damage it in seconds. The
anti-surge controller prevents this by recycling gas through a valve. If the
pressure climbs too high, the ESD system trips the compressor and closes the
station valve; past that, a relief valve vents gas to atmosphere. The flow
computer measures the gas sold, so its meter factor is money.

**Data centre cooling (Data Centre 1).** Two chillers cool water, one running and
one spare (N+1). Pumps move the water to CRAH units that cool the air in the
cold aisle. ASHRAE recommends server inlet temperatures up to 27 °C and
allows up to 32 °C for common equipment; past about 35 °C servers shut
themselves down. The fire panel is life safety equipment: it can be isolated
for maintenance, and it releases a clean agent into the hall.

**Traction power (Metro Line 1).** A rectifier feeds 750 V DC to the third
rail through a feeder breaker with overcurrent protection. When the line
goes dead, trains stop where they are, sometimes in the tunnel. Tunnel fans
keep the air cool and switch to a fire mode. The emergency trip system cuts
the power when a crew is on the track.

**Seawater desalination (Desalination Plant 1).** A high-pressure pump
pushes seawater through reverse osmosis membranes. More recovery makes more
fresh water but needs more pressure and lets more salt through. A safety
trip stops the pump before the pressure damages the membranes, and an
analyser diverts water to drain when it is too salty to drink.

**Power distribution (Electrical Substation 1).** Two transformers step 132
kV down to 33 kV for three feeders. Overloaded transformers heat up and
trip. A protection relay clears a fault in a fraction of a second; an earth
switch interlock stops anyone closing a breaker onto a feeder where a crew
is working. When the grid frequency falls, load shedding drops a feeder to
save the rest of the system.

**Food processing (Food and Beverage Line 1).** Juice is dosed to a recipe
(the brix), pasteurised and bottled. The pasteuriser is a critical control
point in the food safety plan: every drop must reach the legal minimum
temperature. An independent CCP controller checks it with its own sensor
and sends anything colder back through the flow diversion valve.

## Zones and conduits

IEC 62443-3-2 asks you to group assets with similar security needs into
**zones**, and to control all traffic between zones through **conduits**.

In ZoneSim:

- Every host is in exactly one zone. Hosts in the same zone talk freely.
- Traffic between zones needs a conduit between them, plus a firewall rule
  on that conduit that allows it.
- A new conduit has no rules, so it denies everything. You add back only
  what the plant needs: deny by default, allow by exception.
- Rules are one way. Allowing the historian to read the PLC does not let the
  PLC open connections to the historian.

## Target security level (SL-T)

Each zone gets a target security level from 1 to 4, from the risk
assessment. Roughly: SL 1 protects against mistakes, SL 2 against simple
deliberate attacks, SL 3 against skilled attackers with moderate resources,
SL 4 against well-funded ones. Safety and control zones usually get 3.

## Required data flows

A plant only works if certain traffic gets through: the HMI must poll the
PLC, the historian must record values, office staff need their reports. Each
site lists these flows. `plant` and `report` show which ones work and why a
blocked one fails. A secure design that stops the plant is not a good
design.

## Security checks

`report` runs a design review. The checks look at the network, not at
names, so they work on your own site too:

- Office, DMZ and plant hosts are in separate zones
- The office cannot reach the control network
- The internet only reaches the DMZ
- The safety system sits in its own zone
- No host can write to the safety system
- The historian can only read the controllers
- Remote access goes through the jump host with MFA
- Allow rules name hosts and services (no "any")

A check that needs a role your site does not have (a jump host, say) is
left out.

## The IDS

A passive sensor sees all traffic and raises alerts for scans, Modbus writes
from hosts that do not normally write, any write to the safety system,
device identification reads, and remote logins from outside. It detects;
it does not block. Prevention is the job of zones and conduits.

## Deep packet inspection

Plain Modbus is all or nothing: a host that may read may also write.
Industrial firewalls can look inside Modbus and allow only some function
codes. `fw allow ... modbus fc 3,4` lets a host read registers but not
write them.

## DMZ and jump hosts

Between office IT and the plant sits a DMZ. Data leaves the plant through a
copy in the DMZ (the historian pushes, the office reads the copy), and
remote access ends in the DMZ on a jump host with multi-factor
authentication, with a separate session from there into the plant.

# Designer roadmap: EVS, VMC and VCF

The plan agreed with David on 1 Dec 2026 for the Amazon EVS Advanced Designer (`evs-sizing/`), the VMware Cloud on AWS
Advanced Designer (`vmc-sizing/`) and VCF Design Studio (`vcf-design-studio/`). Every decision below was made in that
conversation; read this before starting any of the steps. Update it when a step ships or a decision changes.

Working rules still apply (see `CLAUDE.md`): describe a change before making it, verify facts yourself, never change a
customer's number by accident (call out every intended change in the change log), one pull request per step, a test with
every change, and merge only when David says so.

## Order

| Step | What | Designers | Status |
|---|---|---|---|
| 0 | Plan written down, download file names, small items | EVS, VMC | Done 1 Dec (#62) |
| 1 | Average VM size default and blank boxes | EVS, VMC | Done 1 Dec |
| 2 | VCF fleet design card (shared component) | EVS (VCF later) | Done 1 Dec (#67 names, #68 card, #69 Auto, Place in and slots) |
| 3 | Sizing policies (shared engine) | EVS, VMC, VCF | Part 1 done 1 Dec: built-ins, library, import/export, global policy. Part 2 (EVS) done 1 Dec: policies per fleet, domain and cluster. Next: per-cluster vSAN override, VMC (SDDC, cluster) |
| 3b | Site placement: each RVTools site in its own fleet, domains and region | EVS | Done 2 Dec (first pass: Fleet 1 and New fleet; per-domain settings still follow environment numbers) |
| 4 | Deployment workbook (IP plan, DNS, routing) | EVS | Planned |
| 5 | Disaster recovery | EVS | Later; step 2 must leave room for it |
| 6 | VCF Design Studio on the shared pieces | VCF | After steps 2 and 3 |

Each step: its own pull request, tests (saved sizings keep their numbers), a browser check at desktop and phone width,
Excel, Word and PDF export checks, change logs and docs updated, screenshots to David before merging.

## Step 1: average VM size

- Host-based sizing's average VM defaults to **4 vCPU, 8 GiB RAM, 60 GiB storage** (storage was 200 GiB). VMC stays at 200 GiB storage,
  Broadcom VMware Cloud Sizer's default (David, 1 Dec).
- Fix: the three boxes show blank while the sliders sit mid-way. They must show their values on first load, with the sliders
  matching. A test checks the boxes are filled.
- Results: host-based sizings on the default VM can fit more VMs when storage is the limit. List before and after in both
  change logs. Saved sizings keep their own values.

## Step 2: VCF fleet design card

The Hosts card and the VCF fleet design card merge into one card that holds the whole design. The Advanced list under
Environments and clusters goes away; results become read-only.

**Fleet-wide defaults (top of the card), Auto wherever it applies, each Auto choice showing its reason:**
- Management domain: **Auto** (default), Dedicated management cluster, or Consolidated. Auto picks consolidated only for a
  fleet that is a single small management domain with no workload domains, dedicated otherwise. Set the threshold from
  Broadcom's guidance (look it up and cite it) and list every locked case that moves in the change log.
- Workload domain NSX Manager: **Auto** (default): dedicated, except shared when one instance has two or more workload
  domains under 16 hosts each and workload domains aren't federated (Federation needs dedicated). Or Dedicated, or Shared.
- NSX Edge pairs: **Auto** (1 pair, more when north-south Gbps needs it). Edge size Auto already exists. **Deferred** (1 Dec): needs a
  published per-pair throughput figure for NSX Edge VMs on EVS to be defensible; the pair count stays a number (default 1).
- NSX Federation (off by default): what it joins is **Auto** (whichever domain type has two or more locations; both if both;
  management domains if neither), or Management domains, Workload domains, Both.
- Hosts per EVS environment: default **32** (the EVS maximum), editable for a lower service quota or for growth room.
- Host type: a default, overridable per fleet, domain and cluster (the lowest level wins). Not Auto: the host type is
  usually part of the deal.
- Diskless management domain principal storage: **Auto** NFS v3 (the VCF Installer needs it), with the reason shown.
- Already Auto and staying so: deployment profile (Auto is the default), vSAN policy, Edge size, Global Manager size and
  standby, environment count, clusters per environment, management cluster hosts.

**Fleets and domains:**
- One block per fleet, with **+ Fleet**. Each fleet collapses to a one-line summary (for example "Fleet 1 · 72 hosts · 3
  environments · 32 / 32 / 8").
- Each EVS environment is one domain. A fleet's first environment is its management domain; the rest are its workload
  domains (an environment can still be set to an additional instance). A new fleet follows the same rule.
- Host-based sizing: enter hosts per fleet. Workload-based sizing: the workload decides the hosts. In both, environments are
  **filled to 32** by default; each fleet has a switch, **Fill to 32** (default) or **Even**.
- **+ Workload domain** rebalances the fleet's hosts evenly across its domains (72 hosts: 32 / 32 / 8, then with a fourth
  domain 18 / 18 / 18 / 18). After that, hosts per cluster can be tweaked by hand; a domain you edited keeps your values.
- Per domain: name, region, role, hosts, clusters (hosts and host type per cluster), management cluster choice, Edge pairs and
  size, external storage per cluster.
- Warnings: a tiny last domain (offer to rebalance); minimum hosts (3 on vSAN, 2 on external storage); an environment at
  exactly 32 has no room to grow (suggest another workload domain).
- **Undo** for the last change on the card (one click can rebalance a whole fleet).

**Names, not numbers:**
- Domains are named by fleet and domain: Fleet 1 · Management, Fleet 1 · WLD-01, Fleet 2 · Management, Fleet 1 · Instance 2
  management. Every name is editable and flows into the topology, network diagram, warnings, Excel, report and workbook.
- "EVS environment" becomes a small tag on each block, not the name.
- Clusters: mgmt-cl01, wld01-cl01, f2-mgmt-cl01 (unique across fleets).
- Messages and choices use names ("Fleet 1 · WLD-02 has no NSX Edge pair"; "Standby Global Manager: Fleet 2 · Management").
- Saved designs keep a hidden number per environment so older sizings load.

**Workload placement:** "Place in" can point at a domain or at that domain's own clusters ("Fleet 1 · WLD-01 · own clusters"),
which step 3 gives a policy. Placing in a whole fleet (any of its domains) isn't built: Auto already spreads over the environments.

**Room left for later steps (no rework):**
- An empty policy slot on every fleet, domain and cluster, and a place on each block where the policy will show (step 3).
- Every domain has a region and a role field that can later be a DR target; a record for unsized outside sites (on-premises,
  like Federation's "another site"); "Protect to" points at named domains (step 5).
- Build the card as a shared component: the EVS limits come from an EVS platform profile, so VCF Design Studio can use it
  with VCF limits (step 6).

**Results:** saved sizings load with identical numbers, proved on every locked case. The only intended change is the Auto
management domain choice on small single-environment sizings; list them.

**Decided against:** an "Other appliances" list (backup proxies, AD, monitoring): third-party products are out of scope.

## Step 2b: fleet card, second pass (agreed 1 Dec evening)

**Status (1 Dec, 19:30):** done: item 2 (f1- prefixes), 3 (Edge clusters f1-mgmt-ec-a, Tier-0 A/B in the network diagram; table names
f1-wld01-t0-a come with the network redraw), 6 (32 per environment), 7 (automatic re-layout), 8 (Edge size Auto or chosen), 9
(management load summary, Log Management fix) and the "EVS environment n · VPC n" headers (#76, #77). Next, in this order: item 1
(environment 1 holds Management + WLD-01 under Management only; saved designs keep their layout), 4 and 5 (simpler card, storage and
tiering moved in, role dropdowns and additional instance removed), 10 (Federation in the diagrams), 11 (network diagram redraw).

**11. Network diagram redraw** (done 1 Dec, evening, on David's second mock-up: an overview of every VPC on the Transit Gateway and a
routing detail per VPC, wide in the report and vertical in the panel's Network card with Overview and VPC detail tabs; SVG and PNG, no
draw.io yet in the EVS designer). The first mock-up, kept for reference: per VPC, no addresses or ASNs until the IP plan exists (step 4). VLANs as one
line (NSX uplink, Edge VTEP, RTEP when federated named). Per domain: Edge cluster, active and standby nodes, Tier-0 A (B, C), Tier-1,
a note that overlay segments are advertised as one summary route. Service access subnet: RS endpoint 1 and 2 as a redundant pair
(full mesh, persistent routes 1 to 5 min, BGP keepalive, no BFD) and the NAT gateway. BGP: every Edge node to both endpoints, the active
node's sessions solid, the standby's dotted, "n of 20 sessions used". "Routing out of VPC n": Route Server propagation, default route to
the NAT gateway, on-premises and other VPCs through the Transit Gateway, static routes for overlay summaries on the Transit Gateway.
Workload-domain VPCs compact (one row). Scaling: 1 to 3 Edge pairs drawn in full, 4 or more as one summary row with a bundled BGP line
(detail in a table); above about 8 VPCs, compact boxes two per row; fleets grouped; downloads and the report paginate; phone stacks.

**Fleet card pass (1 Dec, 20:20, David):** done. Storage and Memory tiering are cards below Host type (instead of item 5's storage in the
fleet card); External storage is one choice (None, All clusters, Chosen clusters); the deployment profile, Log Management and VCF
Automation are per fleet (`fleetProfile`, `fleetLog`, `fleetAuto`); memory tiering is ticked per cluster in the fleet card; the card's
notes are gone; host-based fleets grow and shrink at their tail (no "no room to grow" message). Item 9's one-line management load
summary was removed at David's request (the details stay under the results).

David's decisions, to build in small pull requests (each tested, browser-checked, merged):

1. **EVS environment rules.** One EVS environment holds one domain, up to 32 hosts (hard EVS limit) across all its clusters. The only
   exception: a fleet's first environment with **Management only** holds the management domain (management cluster, default 4 hosts)
   **and** a workload domain, WLD-01, in the rest of its hosts (for example 4 + 28). WLD-01 has its own vCenter and NSX Manager
   (run in the management domain) and its own Edge pair (on its first cluster). **Consolidated**: one domain, one cluster (mgmt +
   workloads), no second cluster. Later environments are WLD-02, WLD-03. AWS has no say in the VCF design inside an environment; the
   design only has to stay within EVS limits. Saved sizings keep their old layout (workload clusters in the management domain) so
   their numbers don't move; new designs use the new one. Every locked case that moves is listed in the change log.
2. **Names.** Every fleet is prefixed, fleet 1 too: f1-mgmt-cl01, f1-wld01, f1-wld01-cl01, f2-mgmt-cl01; "cl", not "c". Cluster
   numbers run on within an environment (environment 1: f1-mgmt-cl01, then f1-wld01-cl02). Each fleet numbers its own workload
   domains. Fleets can be named (done, #74). Headers say "EVS environment n · VPC n" (topology and card).
3. **Tier-0 and Edges (option C).** The network diagram labels each Tier-0 "Tier-0 A", "Tier-0 B" inside its domain; tables (report,
   Excel, workbook) use unique names f1-wld01-t0-a, Edge clusters f1-wld01-ec-a, Edge nodes f1-wld01-en01/en02. Topology Edge cards
   become "f1-mgmt-ec-a". Every domain gets 1 Edge pair by default.
4. **Card.** Remove the role dropdowns and "Environments 2 and up": + Fleet and + Workload domain decide roles. Drop "additional
   instance" from the card (saved designs with one still load and show it). Fleet settings collapse to one summary line (management,
   NSX Manager, Edges, Federation, hosts per environment, storage, tiering); one line per domain with a fill bar (n/32) and its
   clusters as editable host counts; rare settings (name, region, host type, storage, Edge overrides) behind a per-domain menu.
5. **Storage and NVMe tiering move into the fleet card**: defaults in fleet settings; per-cluster storage and tiering on each cluster
   line (overrides highlighted, reset); the Storage and Memory tiering cards go. Policies still lock tiering (Database production).
6. **32-host limit** per environment in host-based sizing (+ Cluster greys out when full; over-limit input trimmed with a note; a
   critical warning for saved designs over the limit).
7. **Automatic re-layout.** When Max hosts per cluster, Max hosts per environment, Management cluster hosts or Management only vs
   consolidated change, clusters re-split to the fewest that fit, spread evenly (32 at max 10: 8 / 8 / 8 / 8; 33: 9 / 8 / 8 / 8);
   an environment over its limit hands the rest to a new workload domain; below a minimum is raised with a note.
8. **Edges.** Edge size stays Auto or a chosen size; Auto = Large. Remove the North-south Gbps box and Edge services.
9. **Management load** on the profile card becomes one line per environment; the full appliance list moves to a collapsed section
   on the results side; report and Excel keep it. Log Management on HA Large shows "included in HA Large", not 0 vCPU · 0 GB.
10. **NSX Federation shown**: topology Global Manager cards (active/standby, which federation), "Federated · Local Manager" badges on
    member domains, a federation line per fleet; network diagram RTEP tunnels between federated VPCs through the Transit Gateway,
    Expansion 1 marked RTEP only where federated, Local Manager labels.

## Step 3: sizing policies

A policy is a named, **full** set of sizing values. Assigning one replaces every value below it (no partial policies).
Custom policies start as a copy, so no value is ever blank.

**Fields:** CPU ratio, CPU utilization, hyper-threading weight, CPU headroom, RAM ratio, memory fill, VM memory overhead,
host memory reserve, HA spares, admission control, max VMs per host, max hosts per cluster, growth, vSAN policy, memory
tiering (Off / Allowed / On), and the rest of today's Sizing policy card. Today's card becomes the **global policy**.

**Assignment:** global, then fleet, domain, cluster (VMC: global, SDDC, cluster). The lowest level wins. **One policy per
cluster**; every workload in a cluster is sized with that cluster's policy. Each block shows where its policy came from.
Policies are not assigned to workload groups; a workload reaches a policy's cluster through "Place in".

**Overrides and warnings:**
- Per-cluster **vSAN policy override** (the one exception to "the policy sets everything"). Options follow the host count
  (RAID-6 needs 6 hosts: not offered below that, a hard limit). Below the policy's protection, warn on the cluster
  ("Below policy"), in the checks, in the report as a design decision with a risk, and in Excel.
- If a policy's vSAN choice can't be met (for example RAID-6 on 4 hosts), fall back (RAID-5) and warn; never add hosts
  silently.
- N+0 can be chosen in a policy, with the same warning.
- Memory tiering follows the policy: Off greys out and clears the cluster's tiering box ("Off in the Database production
  policy"); Allowed lets you tick it per cluster; On ticks and locks it.
- A cluster on external storage greys out the vSAN policy (and memory tiering) fields.

**Built-in policies: EVS and VCF (one shared list).** Read-only and versioned; "Duplicate" makes an editable copy. Every
value shows its source with the date checked, or "vCloudOne choice".

| Policy | CPU | Memory | HA | vSAN ESA | Tiering | Basis |
|---|---|---|---|---|---|---|
| General purpose (default) | 4:1 | 1:1, 90% fill, 3% VM overhead | N+1 | Auto (RAID-5 2+1 at 3 to 5 hosts, RAID-6 4+2 at 6+) | Allowed | Today's defaults: nothing moves |
| Broadcom sizer method | 4:1 at 30% utilization, 25% hyper-threading, 15% headroom | 1.25:1, 100% fill | N+1 | Auto | Allowed | Broadcom VMware Cloud Sizer (as calibrated in the VMC designer) |
| VDI | 4.8:1 at full vCPU | 1:1 | N+1 (Broadcom's sizer uses none; N+0 allowed with a warning) | RAID-5 (FTT=1) | Allowed | Fitted to Broadcom's sizer VDI results (about 154 two-vCPU desktops per i4i host) |
| Database production | 1:1 physical cores, CPU kept to 80% busy | 1:1, sized as fully reserved | N+1 | RAID-6 (FTT=2) | Off | Broadcom: Architecting Microsoft SQL Server on VCF (vCPUs no more than physical cores, reserve memory, no overcommit); Oracle Databases on VMware best practices (no CPU overcommit for tier 1, reservation = SGA + PGA + OS). 80%: "some organizations" practice in the SQL guide; applied to both as a vCloudOne choice |
| Database non-production | 2:1 | 1:1 | N+1 | RAID-5 (FTT=1) | Allowed | SQL guide: 2:1 supported with testing; both guides allow more consolidation outside production |
| Conservative | 3:1, physical cores only | 1:1, 8% host reserve | N+1 | RAID-6 (FTT=2) | Allowed | The VMC designer's Conservative preset; 25% storage free space |

SQL Server and Oracle share Database production and non-production: their sizing guidance is the same. Their difference is
licensing, and **third-party licensing is out of scope**.

**Built-in policies: VMC (its own list, matching Broadcom's VMware Cloud Sizer workload types).**

| Policy | Values |
|---|---|
| General Purpose (default) | Broadcom's defaults: 4 vCPU per core, 30% CPU, 1.25 hyper-threading, 15% headroom, 1.25:1 memory, 100% memory utilization, N+1 (today's VMC default: nothing moves) |
| Databases - Oracle | Same as General Purpose, as in Broadcom's sizer |
| Databases - Microsoft SQL Server | Same as General Purpose |
| VDI - Full Clone, VDI - Instant Clone | The VDI policy fitted to Broadcom's VDI results |

Checked live in Broadcom's sizer (v5.7.1) on 1 Dec 2026: `/api/vmc-sizer/v5/defaults` gives one set of values for every
workload type; Oracle and SQL Server differ only in their I/O profile (Oracle sends 8 KB blocks at 80/20 where General
Purpose sends 4 KB at 70/30), and 1,000 and 3,000 two-vCPU VMs gave the same hosts for all three types (5 and 15 i4i). The
designers don't size on I/O, so the database types size like General Purpose and say so. If Broadcom changes them, update
the VMC list. Conservative is dropped from VMC so its list matches Broadcom's.

**Custom policies:** named by the user, saved in the design and in **one browser library shared by all three designers**.
Import and export one policy or the whole library as a file; a file from any designer imports into any other. Every policy
carries every field; a field a designer doesn't use shows as "not used in this designer", is ignored in sizing and is kept.
Built-in lists stay per designer: VMC never shows the EVS/VCF list, or the reverse, unless the user duplicates a built-in
(it arrives as a custom copy that shows where it came from).

**Versioning:** a design records the version of each built-in it used. When a built-in is updated, existing designs keep
their numbers and show "a newer version is available"; the user decides.

**Output:** the report and Excel list every policy, its values, sources and where it's applied.

**Status (1 Dec, end of session):** part 1 is live (#71): `assets/policies.js` (built-ins per designer, full values, versions,
sources, the shared browser library, import and export), the Policy picker on both Sizing policy cards, EVS memory tiering
following the policy, the report naming it. The design file has empty `policyFleet`, `policyEnv`, `policyCl` slots (step 2).

**Part 2, how to build it (next session):** the engine sizes every pool with one global `s`, so per-domain and per-cluster policies
need the planner to carry a policy per pool.
1. Resolve a pool's policy: a group placed in a domain (`sddc:N`) uses that domain's policy (`policyEnv[N]`, else its fleet's
   `policyFleet[f]`, else global); a group in a domain's own clusters (`own:N`) uses that cluster policy (`policyCl[N][group]`, else
   the domain's); Auto-spread workload keeps the global policy (say so on the card). Cluster-1 management load uses the domain policy.
2. `buildPools`: compute each pool's demand (cpuRatio, cpuUtil, memUtil, ramRatio, vmOverhead, htWeight, headroom) with its policy;
   pools with different policies never share a cluster (key includes the policy id).
3. `ctxOf` / `hostConfig`: a cfg per policy (memFill, memReserve, memOv, vsanOv, vsanSlack, compression, haSpare, protection), cached
   by policy id; `fillSddc` and `sizeCluster` use the pool's cfg.
4. `hostCapacity`: clusters are explicit; size each with its resolved policy (`policyCl[k][c]` by cluster number there).
5. UI: a Policy select on each fleet, domain and own-clusters row (built-ins and your policies, "Inherit" default), the per-cluster
   vSAN override (options limited by host count; "Below policy" badge and a report risk), tiering greyed per cluster.
6. Tests: goldens unchanged with no assignment; a Database production domain sizes its pinned group at 1:1; mixed policies never
   share a cluster; renumbering keeps assignments.

**Part 2 status (1 Dec, evening, EVS):** built as above, with David's decisions: a domain's (or fleet's) policy sizes the workload placed
in the domain and its Cluster-1, management included; auto-spread workload keeps the global; replicas use the target domain's policy;
host-based sizing sizes every cluster with its own (cluster, domain, fleet, global). Cluster policies: host-based by cluster number;
workload-based on Cluster-1 and on a group's own clusters (`policyCl[N]["g:<group>"]`), since the planner numbers the rest. An assigned
policy's RAID-6 never forces 6 hosts: below 6 the cluster uses RAID-5 2+1 and is flagged "Below policy" (the global RAID-6 choice keeps
its 6-host minimum so saved sizings don't move). Each assignment stores the policy's full values. Clusters compare policies by values,
so General purpose on a domain changes nothing. Still to do: the per-cluster vSAN override, version notices on assignments, and VMC.
Known limit: renaming a group drops its own-clusters assignment, and fleet numbers (like fleet names) aren't renumbered when a fleet
is removed.

**Where it lives:** the shared engine (so EVS, VMC and VCF Design Studio use one implementation), with per-designer
built-in lists in knowledge files.

**Results:** none move unless a policy is assigned.

## Step 4: deployment workbook (EVS only)

VMC is left out: Broadcom runs its network, and the designer already sizes its management CIDR. On EVS the customer builds
everything, so the workbook is for EVS.

- In the report as a full appendix at the end, and in Excel as a full workbook (a sheet per area).
- Per EVS environment: VPC range; the 10 VLAN subnets with addresses, gateways and MTUs; the service access subnet with the
  two Route Server endpoints and the NAT gateway; every host's name and its management, vMotion, vSAN and two TEP addresses;
  every appliance (vCenter, NSX Managers and VIP, VCF Operations and fleet management, Edge nodes, and when on: Log
  Management, VCF Automation, Global Managers and RTEPs, HCX) with name, address and subnet; DNS forward and reverse records,
  whose count grows with the add-ons; BGP (ASNs, peers), Transit Gateway attachments and static routes for overlay
  prefixes; NTP and DNS servers; prerequisites by owning team (for example Route 53 records before deployment).
- Inputs: one address range split automatically (for example 10.0.0.0/16) or a range per environment; DNS domain; naming
  prefix; ASNs; NTP and DNS servers. Until set, values are marked as examples.
- Before building, check AWS's EVS guide for exactly which DNS records and inputs AWS requires before creating an
  environment, and match the Broadcom Planning and Preparation Workbook where it applies.

## Step 3b: site placement (agreed 2 Dec)

Five RVTools files are often five sites, each with its own vCenter. Auto spreads every group over workload domains; site
placement lets one site run in the fleet management domain and give each other site workload domains of its own, in its
own region, spilling past the 32-host limit into more domains of that site.

Decisions:
1. **Place in** (each workload group) gains: *Fleet n · Management domain* (the fleet's first EVS environment; anything over
   the limit spills into more domains of this site in the same region), *Fleet n · Own workload domains* (as many domains as
   the site needs, up to 32 hosts each, shared with no other group) and *New fleet* (the site gets a fleet of its own: a
   management domain in its region, then its own domains). Auto stays the default. The existing "EVS environment n" choices
   stay for fine control.
2. Each site picks its **region** (default: the project's).
3. **Management** of a site's own domains is the customer's choice:
   - *Same instance*: WLDs whose vCenter and NSX Manager run in the fleet's management domain.
   - *Separate instance in this fleet*: its own management domain (4 hosts) in its region, joined to the fleet.
   - *Own fleet*: the same as New fleet.
   Auto default by geography: same geography as the fleet management site (Americas, Europe, Asia Pacific, Middle East and
   Africa; a data file, since AWS publishes no official inter-region latency) is same instance, another geography is separate
   instance. Same instance across geographies gets a warning and becomes a decision with a risk in the report.
4. Placement is stored by **fleet and domain**, not by environment number, so adding fleets or domains doesn't move a site.
   The engine lays the sites out (management site and same-instance sites after the fleet's first environment, then
   Auto workload, then separate instances, then new fleets) and adds domains until no site spills into another's.
5. Domains are named after the site (for example `f1-wld-vcenter02-01`); names can still be changed on the fleet card.
6. **DR** (step 5): each site gets a Purpose (Production now; "Recovery site for …" later). A recovery site needs its own
   instance or fleet, never management from the site it protects. Protect to will point at a site's domains.
7. Sources to cite in the designer: Broadcom's VCF 9.0 multi-region blueprints (Blueprint 4: VCF Fleet with Multiple Sites
   Across Multiple Regions; Blueprint 5). Confirmed so far: the VCF Operations collector needs 50 ms or less to vCenter and
   NSX Manager and up to 300 ms to VCF Operations (VCF 9.0 fleet latency diagram), so a remote region managed from the
   fleet site needs a collector there. Check the remaining limits before citing them.
8. VMC keeps "SDDC n (new)"; site placement is EVS only unless David asks.

## Step 5: disaster recovery (EVS, later)

Two patterns: on-premises to EVS, and EVS to EVS in another region. To research when started: what replicates and how
(VMware Live Recovery, vSphere Replication, HCX) and what EVS supports; target capacity by recovery policy (pilot light to
full failover, likely as DR policies); the cross-region network (Transit Gateway peering, Direct Connect); recovery groups
in the report. Step 2 leaves room (roles, outside sites, "Protect to" by name), so DR adds on without rework.

## Step 6: VCF Design Studio

Update VCF Design Studio (don't recreate it) to use the shared fleet card, policies and later the workbook, with a VCF
(on-premises) platform profile:

| | EVS profile | VCF profile |
|---|---|---|
| Limits | 32 hosts per environment, one AZ, 10 VLAN subnets | VCF and vSphere limits from the knowledge files |
| Hardware | Fixed EVS host types | Defined by the user (CPU, cores, clock, RAM, drives, NICs, arrays): Design Studio's Hardware step |
| Network | VPC, Route Server, Transit Gateway | VDS, VLANs, BGP to the customer's routers |
| Storage | vSAN ESA, FSx for NetApp ONTAP, Everpure | vSAN ESA or OSA, any array, stretched clusters and fault domains |

## Proposed, not yet decided

- Several saved designs in the browser and a side-by-side compare view (Option A next to Option B for one customer).
  Suggested after step 3. Ask David before building.

## Out of scope

Pricing and cost, third-party licensing (Windows, SQL Server, Oracle), third-party appliances, AWS VPC quotas beyond the EVS
service quotas already checked.

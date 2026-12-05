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
| 3b | Site placement: each RVTools site in its own fleet, domains and region | EVS | Done 2 Dec (#82; second pass: any fleet as a target, settings kept by site) |
| 4 | Deployment workbook (IP plan, DNS, routing) | EVS | Planned |
| 5 | Disaster recovery | EVS | Later; step 2 must leave room for it |
| 6 | VCF Design Studio (VCF 9.1) from the EVS components | VCF | Parts 1 to 3 built 2 Dec on branch vcf9-design-studio (page, cards, design file, operations, Hardware, Sizing policy, Fleet design; Storage, Licensing; Network, design document, workbook). IP and DNS plan built 2 Dec (sites, placement, planner), then aligned with the Planning and Preparation Workbook (VCF management network, MTUs, object names, filling the workbook). Identity and access, NSX, the full workbook fill and the VCF Installer spec built 2 Dec. Next: the AI-assist card |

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
7. Latency between regions is out of scope (David, 2 Dec): the designer doesn't size or check it. Texts say the customer
   checks it against VCF's requirements. Reference if asked: Broadcom's VCF 9.0 multi-region blueprints (Blueprint 4 and 5).
8. VMC keeps "SDDC n (new)"; site placement is EVS only unless David asks.

## Step 5: disaster recovery (EVS, later)

Two patterns: on-premises to EVS, and EVS to EVS in another region. To research when started: what replicates and how
(VMware Live Recovery, vSphere Replication, HCX) and what EVS supports; target capacity by recovery policy (pilot light to
full failover, likely as DR policies); the cross-region network (Transit Gateway peering, Direct Connect); recovery groups
in the report. Step 2 leaves room (roles, outside sites, "Protect to" by name), so DR adds on without rework.

## Step 6: VCF Design Studio (VCF 9.1), plan agreed 2 Dec 2026

Changed on 2 Dec (David): instead of updating the guided app, build a new designer from the EVS Advanced Designer's components,
without the EVS boundaries. The guided app (`/vcf-design-studio/`, `/vcf-design-studio-ai/`) and `/vcf-sizing/` stay as they are.
Once this one is solid, David ports it to the AI edition.

- **Where:** branch `vcf9-design-studio`, page `/vcf9-design-studio/`, unlinked and noindex. Named "VCF Design Studio" on the page.
  (Not `/vcf-design-studio/`: the AI edition loads its app from there.)
- **One design path, from hardware.** No workload input and no VMs-to-hosts sizing. The user picks host types, lays out fleets,
  domains and clusters by host count, and the page shows what that design holds (cores, memory, storage after HA and the storage
  policy, VMs at an average size), its limits, licensing and network.
- **Boundaries:** Broadcom's VCF 9.1 design guidance and configuration maximums, kept in the knowledge files
  (`engine/knowledge/*.json`), each value with its source and the date it was checked. No EVS limits (32 hosts, one AZ, fixed host
  types, VPC).
- **Hardware:** four templates, S, M, L and M without local storage, each editable, and users can add their own host types.
  Ethernet per host type: 2 × 10, 2 × 25, 4 × 25, 2 × 100 or 4 × 100 GbE; vSAN ESA needs 25 GbE or faster.
- **Storage, every option:** vSAN ESA, vSAN OSA, and external storage (called "External storage" or a name the user types) by
  protocol: NFS v3, NFS v4.1, VMFS on FC, iSCSI, NVMe/TCP, NVMe/FC. Principal or supplemental; protocols VCF can't deploy
  greenfield are marked as converge (management) or import (workload). Stretched clusters with a witness, and fault domains.
  External storage per cluster is ticked on each cluster, as in EVS.
- **Licensing:** VCF cores at 16 per CPU minimum; vSAN raw TiB against the included 1 TiB per VCF core, and any extra vSAN TiB
  needed (Broadcom KB 313548).
- **Network diagram:** leaf/spine, a pair of top-of-rack switches per rack, hosts by rack with their uplinks, on the page and in
  the report.
- **Cards are modules.** Each card (Project, Hardware, Fleet design, Storage, Licensing, Network, Report, later Identity & access,
  NSX, IP plan) is one entry in a card list: its part of the design file, its form, its checks, its report section and its Excel
  sheet. Adding or removing a card is adding or removing that entry. No placeholders on the page.
- **Design file:** one versioned JSON (`formatVersion` from the start), each card owning its section.
- **Reuse:** the EVS fleet card, sizing policies, storage card, memory tiering, report, Word, PDF and Excel come over as modules in
  the new page. EVS itself isn't changed in this step, so its numbers can't move; pieces move to shared files once both settle.

Pull requests, each with tests, light and dark and phone checks, and screenshots before merging:
1. Page, card list, design file, Hardware and Fleet design with capacity and limits.
2. Storage (all options, stretched, fault domains) and Licensing.
3. Network diagram (leaf/spine), report and exports.

Decided 2 Dec, later: the network card's topology is a choice: single rack, leaf/spine with Layer 3 at the leaf (default for more than
one rack), leaf/spine with Layer 2 to the spine, or three-tier; dedicated NSX Edge racks and stretched across two sites are add-ons that
change the drawing. vSAN ESA networking: Broadcom's minimum is 10 Gbps aggregated (vSAN 8.0 U3 and later) and it highly recommends 25
GbE or faster (KB 317674), so 10 GbE is a warning, not blocked. Every change to a design is an operation (`vcf9/src/ops.ts`), so the
AI-assist card David plans in front of the designer builds a design the same way a user does; the engine decides every number.

Part 1 (2 Dec): `vcf9/src` (TypeScript, built into `vcf9-design-studio/app/`) on the tested VCF engine in `engine/src`. Cards:
Project, Hardware (S, M, L, M without local storage; editable; copy; default), Sizing policy (global policy and its values, the
average VM), VCF fleet design (fleets, instances, management and workload domains, clusters; names by level; policy per fleet,
domain and cluster). Panels: results, clusters with management appliances, checks. Undo, autosave in the browser, design files.

Part 2 (2 Dec): Storage card (external storage systems by name and protocol, usable TiB and data reduction, with a capacity check);
per cluster in Fleet design: principal storage (vSAN ESA, vSAN OSA or a system), stretched across two sites (witness listed) or vSAN
fault domains, and a supplemental datastore with its share of VM storage and the TiB it holds. vSAN OSA and fault domains were added to
the shared engine (`engine/src/cluster.ts`) without changing any existing result (golden tests); OSA policies and fault-domain rules
are in `engine/knowledge/designer.json` with sources. Licensing panel: VCF cores (16 per CPU minimum), vSAN included (1 TiB per core)
and to add, by fleet and host type (KB 313548). Raw vSAN TiB counts capacity devices; OSA cache devices aren't counted (the KB doesn't
say), and the panel points to Broadcom's License Counting tool.

Part 3 (2 Dec): Network card (topology: Auto, single rack, leaf/spine with Layer 3 at the leaf, leaf/spine with VLANs across racks
(Layer 2 or BGP-EVPN), three-tier; hosts per rack; sites; dedicated NSX Edge racks) and a "Runs NSX Edges" tick per cluster.
`vcf9/src/network.ts` places hosts in racks (a fault domain gets racks of its own, a stretched cluster splits over two sites, Edge
clusters go to Edge racks) and draws it: the page in theme colours at the panel's width, downloads and the report in print colours.
Checks come from Broadcom's VCF 9.1 Physical Data Center Network Design (knowledge: `physicalNetwork` in designer.json). Correction
to the plan: VCF 9.1 describes Layer 2 campus, Layer 3 leaf/spine and BGP-EVPN fabrics without naming one as recommended (the 5.2
guide did). Design output: one content model (`vcf9/src/report.ts`) rendered as Word and PDF by the guided app's exporters
(`studio/src/export`, now also built into this app), and an Excel workbook; SVG and PNG of the network.

### Step 6, part 4: IP, VLAN and DNS plan (agreed and built 2 Dec)

- **Sites** are defined in the Network card (name, address block, VLAN range; a DNS code only when the naming pattern has
  {location}; witness sites for vSAN witnesses). Fleets, instances, domains and clusters pick a site, each using its parent's unless
  set; a stretched cluster picks a second site. A workload domain can be at another site than its management domain (100 ms, VCF 9.1).
- **Networks** (`vcf9/src/ipplan.ts`): VM management per instance (with its management domain, shared across sites when stretched);
  per cluster and site (per rack with Layer 3 at the leaf): ESX management, vMotion, vSAN, host TEP, IP storage; per Edge cluster:
  Edge TEP and two uplinks (/28, ToR A and B). Stretched clusters' host networks are unique per site (VCF 9.1 stretched cluster
  model). Each domain gets one aligned chunk of its site's block; subnets sized for twice today's addresses, /29 at least.
- **VLANs**: per site from its range, VM management first, then a block of ten per cluster in a fixed order; the same IDs in every
  rack by default (unique per rack as an option); typed or kept VLANs anchor their cluster's block.
- **Addresses**: .1 gateway, .2 and .3 the top-of-rack pair; appliances (the VCF 9.1 FQDN and IP list) and Edge node management on VM
  management, one per ESX host, pools for vMotion, vSAN and TEPs. **Names** from a pattern with {customer} {env} {component}
  {location} {n}, a separator, digits and editable short names; checks for duplicates, length and .local.
- **BGP**: per Edge cluster a Tier-0, an NSX ASN and a top-of-rack ASN (per rack with Layer 3), peers on the uplinks, BFD; editable.
- **Modes**: Plan it for me, or I'll enter it; typed values always stay; "Keep these values" fixes planned ones (a change of racks or
  sites says when kept values no longer match). **Skip for now**: the design document marks the section To be defined and the
  workbook keeps every row (Prerequisites, Networks and VLANs, IP assignments, DNS records with PTR, BGP) with blank values.

### Step 6, part 5: aligned with Broadcom's Planning and Preparation Workbook 9.1.1 (built 2 Dec)

Compared against the official workbook (David's copy; never committed, the repo is public). Changes:
- **VCF management network** per instance, as the workbook lays out (its own network, or on VM management): VCF Operations, the
  fleet and instance management services, Identity Broker, License Server, VCF services runtime and VCF Automation, with the
  management services range (30, at least 12) and the VCF Automation range (5). Record list: `designer.json` `ipRecords`.
- **MTU** per network (`designer.json` `mtu`: 1500 management, 9000 vMotion, vSAN, IP storage, TEPs and uplinks); a host or Edge
  TEP below 1700 is a must-fix. Typed MTUs stay.
- **Edge uplinks** as in the workbook: gateway .1, Edges .2 and .3, the top-of-rack peer .10; a blank BGP password column in the
  outputs (passwords are never stored).
- **Naming tokens** {domain} (m01, w01), {rack} (r01) and {node} (a, b, c), a fleet code for fleet-wide components, and a
  "Use Broadcom's naming" preset (sfo-m01-vc01, sfo-m01-nsx01a, flt-ops01a, sfo-m01-r01-esx01). Names stay unique with any pattern.
  A domain's names carry its own site's code.
- **Object names** (`vcf9/src/objects.ts`, from an object prefix, default {customer}{location}{domain}): domain, datacenter, cluster,
  datastores, distributed switches (a second one for storage with four NICs), port groups, Edge clusters, Tier-0 gateways, vSAN
  witnesses. In the panel, the design document and an Excel sheet; Tier-0 names in BGP come from them.
- **Fill my Planning and Preparation Workbook** (Design output, `vcf9/src/ppw.ts`): the user picks their copy; values go into the
  cells the workbook's defined names (`input_*`, `*_chosen`) point at, so a new release with moved cells still works. Fills the
  first instance's management domain and its Edge cluster, and the first workload domain and its Edge cluster (about 200 cells);
  formula cells and passwords are left alone; Excel recalculates on open. Reads and rewrites the zip in the browser
  (`studio/src/export/zipedit.ts`). A test runs against a local copy when `PPW_XLSX` names one.

### Step 6, part 6: Identity and access (built 2 Dec)

`vcf9/src/identity.ts`, card `vcf9/src/cards/identity.ts`, knowledge `engine/knowledge/identity.json` (VCF 9.1 TechDocs). The Identity
Broker mode (instance by default, Broadcom's recommendation for production; embedded flagged as lab use and drops the broker's own
address from the IP plan), the identity provider and how users and groups reach VCF, a directory's connection (domain controllers,
LDAPS and port, search attribute, base, bind user, group and user DNs; never a password), the role matrix (group, scope: every
fleet, a fleet, an instance or a domain; access) with a starter set, and break-glass accounts (who, where, rotation). Checks in the
design's checks; a section in the design document; Identity and access and Roles sheets; the directory fills the workbook's Deploy
Fleet Management Day-N authentication cells (the workbook covers AD and OpenLDAP only).

### Step 6, part 7: NSX (built 2 Dec)

`vcf9/src/nsx.ts`, card `vcf9/src/cards/nsx.ts`, knowledge `engine/knowledge/nsx.json` (VCF 9.1 workload connectivity design).
Per domain: connectivity (centralized through an Edge cluster, the default where there is one; distributed without Edges; not planned
until chosen otherwise), transit gateway mode (active/standby by default where VCF Automation runs), VPC external and private transit
gateway blocks. Per Edge cluster: nodes (2 to 8), size (large by default where VCF Automation runs, RCMD-CFG-022; medium otherwise),
Tier-0 (active/active, RCMD-CFG-001; active/standby stops at two nodes). **Changed results:** Edge VMs now count against their
cluster's management load (two medium Edges: 8 vCPU, 16 GB), so an Edge cluster holds slightly fewer VMs than before. The IP plan
sizes Edge addresses, TEP pools and uplinks per Edge cluster, and adds the transit gateway's external /24 for distributed domains.
Outputs: a design document section, NSX sheets, object names for the IP blocks, and the workbook's connectivity, Edge and VPC cells.

### Step 6, part 8: the workbook fill, finished (built 2 Dec)

`vcf9/src/ppw.ts` now also fills a stretched cluster's second site (AZ2: networks in the workbook's network, mask and gateway layout,
hosts, new network pool and TEP pool) and its vSAN witness (name, address, DNS and NTP, the witness site's network), for the
management and the chosen workload domain; hosts in more racks with Layer 3 at the leaf go to the Additional Racks sheet (workload
domains, racks 2 to 8). Design output has a choice of which workload domain the workload domain sheets hold (`plan.ppwWld`). The
management domain's extra racks are reported, since the workbook's Additional Racks sheet covers workload domains only.

### Step 6, part 9: VCF Installer spec (built 2 Dec)

`vcf9/src/installer.ts`: Design output, "VCF Installer spec (JSON)". The first instance's management domain in the shape of the VCF
Installer API 9.1.1 SddcSpec: sddcId and instance name, hosts (host names; the installer adds the DNS domain), vCenter, datacenter
and cluster, the principal datastore, distributed switches with their networks and uplinks, network specs (management, VM
management, the VCF management network as FLEET_MANAGEMENT, vMotion and vSAN with their ranges, NFS) with the workbook's port group
names, NSX (managers, VIP, host TEP VLAN and pool, VPC connectivity when distributed), DNS and NTP, SDDC Manager, VCF Operations and
its collector, the management services (VSP: platform, instance and fleet names, the address range), Identity Broker (instance
mode), License Server, VCF Automation and the management components' network. No passwords: the ESX root passwords are added before
use and the installer generates the appliance passwords it can. The installer's spec validation has the last word.

### Step 6, part 10: racks follow the design (built 2 Dec, from David's review)

`vcf9/src/network.ts`: clusters are placed in the design's order (fleet, instance, domain, cluster), each VCF instance starts on racks
of its own (fleets and instances never share a rack), and a cluster stays in one rack whenever it fits one; only a cluster bigger
than a rack spans racks, over the fewest it can. An Edge cluster shares racks unless dedicated Edge racks are chosen, and keeps its
domain's colour with an Edge tag. The drawing names each fleet and instance above its racks. The Hardware card no longer highlights
the default host type (the Default label marks it). Sizing is unchanged; rack placement, and with it per-rack subnets and the rack
part of ESX names, can change in multi-rack designs.

### Step 6, part 11: sites first, a fabric per site, rack picks, fleet colours (built 2 Dec, from David's review)

- **Sites card** (`vcf9/src/cards/sites.ts`) right above Fleet design: name, address block, VLAN range, DNS code, witness site, and
  optional DNS and NTP servers (else the plan's) and first ToR ASN (else the plan's plus 100 per site after the first). The IP plan,
  BGP, the workbook fill and the installer spec use each site's own. The Network card keeps topology, hosts per rack, Edge racks.
- **A fabric per site** (`vcf9/src/network.ts`): each site its own box with its own spines (Auto: one rack is just its ToR pair,
  more racks get leaf/spine; a picked topology applies everywhere), racks and fleet and instance headings; the sites joined by an
  inter-site line to the data center network / WAN.
- **Remote workload domains**: racks at the other site are headed "managed from Site A"; Fleet design tags the domain "remote
  site"; the note says its workloads keep running if the managing site is down but can't be managed, and suggests an instance at
  the remote site or a stretched management cluster.
- **Rack picks per cluster** (`ClusterD.rack`, `rack2` for a stretched cluster's second site): Auto, a rack of its own, or a rack
  number. Picked clusters are placed first; a pick that doesn't fit carries on into the next rack, with a note; a rack shared
  across fleets or instances by choice is allowed and noted; an empty rack is noted. Auto never adds to a shared rack.
- **Fleet colours** (`FLEET_COLORS` in design.ts): a stripe on each rack and a bar on each heading, a swatch in Fleet design, and
  the legend; cluster boxes keep their role colours. With one fleet, no fleet colours.
- Auto placement now fills the first rack of the same instance with room for the whole cluster (not only the last one).

### Step 6, part 12: NSX Manager sharing, Sites and network, subnet sizes (built 2 Dec, from David's review)

- **NSX Manager per workload domain** (`nsxCfg.mgr`, `nsxMgrOf` in `vcf9/src/nsx.ts`): Auto shares the management domain's
  (VCF 9.1: a workload domain can join the management domain's NSX Manager, or another workload domain's, and share its Edge
  clusters); "own" adds three appliances, sized for the domain and those that join it; another workload domain's id joins its own.
  The engine passes `nsx: "shared" | "dedicated" | "join:<id>"` to the shared fleet engine. **Results change**: saved designs on Auto
  used the old rule (a workload domain had its own NSX Manager unless two or more small ones), so they now count fewer NSX Manager
  appliances. A note on every shared NSX Manager: its upgrades and patches affect every domain on it.
- **Connectivity** (`nsxCfg.conn`: centralized, distributed or `via:<domain id>`): its own Edges, or the Edges of any domain on the same
  NSX Manager. Auto: its own, then the NSX Manager's own domain's, then the others'; a workload domain with no north/south path is a
  warning, and Edges in a workload domain are always a choice (Fleet design), never Auto.
- **Management Edges by default**: a new design's management domain, and each added instance's, runs NSX Edges on its first cluster.
  Saved designs keep what they had.
- **Outputs**: the document and the NSX connectivity sheet name each domain's NSX Manager and whose Edges it uses; the workbook fill sets
  "Join existing NSX Manager instance" for a joining workload domain, leaves its NSX fields and (with someone else's Edges) its Edge
  section empty, with notes. Shared Edges add no Edge networks or BGP rows.
- **Sites and network**: the Network card's settings (topology, hosts per rack, dedicated Edge racks, one ToR ASN per rack) moved to
  the top of the Sites card; the Network card is gone. The first NSX ASN and each Tier-0's NSX and ToR ASNs moved to the NSX card;
  the IP and DNS plan shows BGP read-only. Data is where it was (`d.network`, `plan.asn`, `plan.bgp`), so nothing changes.
- **Host networks per domain**: ESX management, vMotion, vSAN, host TEP and IP storage are one set per domain at each site, shared by its
  clusters (a cluster's hosts are always on one network). With Layer 3 at the leaf, one set per rack, and racks a cluster spans share
  one, with a warning that its VLANs must reach each of them. A stretched cluster's stay unique per site (VCF stretched cluster
  model). Edge TEP and uplinks stay per Edge cluster. The workbook's Additional Racks sheet is no longer filled. Saved typed or kept
  values move from the cluster's network to its domain's on load (the first cluster's wins; others are reported as no longer matching).
- **Subnet sizes**: room for twice today's addresses, kept between the smallest (/27) and largest (/22) sizes, both settable in the IP
  and DNS plan (`plan.sizes`); never smaller than today's need, with a warning when that's above the largest. Uplinks stay /28 and the
  distributed transit gateway /24. Broadcom gives no prefix per network (VCF-NET-RCMD-IPA-001 only asks for room to grow); the
  largest cluster (96 hosts, vSphere 9.0 configuration maximums) fits a /23. **Results change**: planned subnets get bigger and
  move; typed values stay. The VLAN block is now per domain (its first Edge cluster's networks in the same block).
- **Drawing**: each rack's ToR pair has two lines to its first cluster only.

### Step 6, part 13: rack units, per-site fabric, racks as fault domains (built 2 Dec, from David's review)

- **Per site** (Sites and network, `SiteD`): topology (Auto: one rack single, more leaf/spine Layer 3), rack size (42U), units kept for
  the ToR pair, out-of-band switch and patch panel (4U), optional power per rack (kW), hosts per rack (Auto: what fits). Dedicated
  Edge racks and one ToR ASN per rack stay design-wide. A saved design's design-wide topology and hosts per rack (16) move to each
  site on load, so its racks don't move.
- **Host heights** (`HostTypeD.u`, `hostU`): S 1U, M 2U, L 2U, M without local storage 1U (NVMe fits 1U chassis such as Dell's R660;
  2U leaves bays and cooling for vSAN); optional power per host (W) for the rack's power budget. Racks fill by rack units (and power
  when set): 38U holds 19 2U or 38 1U hosts.
- **Racks as fault domains** (`SiteD.fdRacks`, `vcf9/src/racks.ts`): on (Auto) for new designs and new sites, off for sites saved
  before. Each cluster at the site that isn't stretched, pinned or given fault domains of its own spreads evenly over the same racks
  (rack 1 is fault domain 1 of every cluster). Auto takes what the site's vSAN clusters need with one fault domain to spare: 4 for
  RAID-1 or RAID-5 2+1, 7 for RAID-5 4+1 or RAID-6 (`faultDomains` in designer.json); a number (2 to 16) or Off can be picked. A
  cluster with at least as many hosts as racks gets that many vSAN fault domains in sizing; one with fewer has a host per rack and none.
  **Results change** for new designs: 4 racks instead of 1 for 4 + 4 hosts (same protection and capacity); larger clusters keep one
  fault domain's capacity free to rebuild (less usable than one host's), and an ESA Auto cluster of 6 or more hosts sizes as RAID-6.
- **Networks**: a cluster over fault-domain racks keeps a set of host networks in each rack (Broadcom's Additional Racks; the workbook
  fill uses it again); other clusters keep one set across racks.
- **Drawing**: the management domain at the top left (first in each rack), a dashed box around each set of fault-domain racks named
  for its clusters, and each rack's units in use and fault domain ("4 of 38U · FD 1"); a set starts a new row rather than break.
- **Outputs**: the document's network section has a table per site (topology, racks, rack size, power, hosts per rack, fault-domain
  racks) and rack units per rack; the Racks sheet adds topology, units and units per host.

### Step 6, part 14: Fleet design as a tree, names per instance (built 2 Dec, from David's review)

- **Tree**: Fleet design folds as fleet, instance (when the fleet has several), domain and cluster, indented under a guide line; each
  header folds its node, "Fold all" and "Open all" sit in the card's header, and the open state survives redraws. A domain with
  three or more clusters starts with them folded. Clusters have a stripe and outline in their domain's colour, a tinted header bar
  (name, hosts, limit, VMs, Edge cluster) and space between them.
- **Labels**: a workload domain in a fleet with several instances is tagged "Managed by" its management domain; `domLabel` names
  domains with their fleet and instance (when there are several) in the checks, the NSX card, the cluster table and the document.
- **Names** (David's convention): fleet, instance, domain and cluster each counted from 01 in its parent: fl1-i1-mgmt-cl01,
  fl1-i1-wld01-cl01, fl1-i2-wld01-cl01, fl2-i1-wld01-cl02. Workload domains are numbered per instance (WLD-01 in each). The DNS and
  object token {domain} adds the instance after the first (i2-m01, i2-w01), so names don't repeat across instances; the first
  instance keeps Broadcom's m01, w01. Names only: no numbers change. Names typed by the user stay.

### Step 6, part 15: external storage per site, IP and Fibre Channel (built 2 Dec, from David's review)

- **Card order**: Project, Hardware, Sizing policy, Sites and network, Storage, Fleet design, Identity, NSX, IP plan: each card after
  what it depends on (a storage system has a site).
- **A site per storage system** (`ArrayD.site`, `arraySite`): its usable TiB serves clusters at that site. New systems go to the first
  site; saved ones take the site of the first cluster that uses them. Fleet design lists the systems at a cluster's site (one picked
  at another site stays, marked "at Site A", and is a must-fix); a stretched cluster's supplemental datastore at one site gets a note.
  "Copy to another site" makes the same system at the next site. The Storage card shows TiB needed, of usable, and left or short.
- **IP storage** (NFS, iSCSI, NVMe/TCP): its data interfaces (`ports`, 4 until set) take addresses in each IP storage network it
  serves, before the hosts' pool, and the network is sized for them; drawn on the site's Ethernet fabric.
- **Fibre Channel** (VMFS on FC, NVMe/FC): no IP networks; host types get FC HBA ports (2 until set); the drawing's SAN A / B box
  counts ports per fabric (hosts' HBAs and the system's ports, half on each).
- **Document**: the storage table adds site and connection; prerequisites list what the storage team prepares per protocol (exports,
  port binding, NVMe/TCP tagging, zoning with WWPNs, LUN presentation, VMFS up to 64 TB).
- The drawing shows each system at its own site only.

### Step 6, part 16: performance (built 3 Dec, from David's review)

Measured on a large design (2 sites, 2 fleets, 11 domains, 25 clusters) with the CPU slowed 4×: a dropdown change went from 1,035 ms to
about 70 ms, typing a number from 302 to about 55 ms, an edit inside the open Networks table from 211 to about 95 ms (at full speed:
192 ms to about 20 ms for a dropdown). How:
- **Once per change**: the rack layout and IP plan are memoized per change (they were worked out three times); each cluster's fit
  (a search over VM counts) is remembered across changes; number formatters are made once.
- **IP plan hot spots**: the same-VLAN-per-rack lookup is a Map (it compared every network with every other), the free-subnet search
  jumps past taken ranges, cluster lookups are indexed.
- **Drawing**: cards and panels are patched in place (`patch.ts`), so unchanged ones aren't touched and fields keep focus; off-screen
  ones are drawn when they come near (and in idle time); folded sections (`fold`) build their content only when opened; long tables
  (`vbody`: IP plan networks, addresses, object names) hold only the rows near the screen; `content-visibility` lets the browser skip
  off-screen layout. The first load draws the top cards first.
- **Not done, on purpose**: a background worker (the calculations now take a few milliseconds) and bundling (a cold load with every
  module preloaded was no faster; the time is the browser parsing and laying out, and the site is served compressed).
- Side effects: Ctrl+F in the big IP plan tables finds only the rows on screen (the Excel and document have them all); results panels
  update a frame after the card being edited.
- A performance test fails the build if a change to the large design (worked out and drawn as text) takes over 400 ms on CI.

### Step 6, part 17: VCF Design Studio Pro, rack kits, add-ons as modules (built 3 Dec, on branch vcf-design-studio-pro)

- **Pro desktop app** at `/vcf-design-studio-pro/` (unlinked, noindex): VCF Operations console look (Clarity City font, OFL), light
  theme by default and dark; header, side menu of the sections, one section's form at a time (collapsible, resizable), summary strip,
  tabs (Physical, Logical, Clusters, Licensing, IP and DNS plan, Checks, Design output) and a zoom and pan canvas with an overview
  map, full screen and SVG/PNG downloads. Same design (saved in the browser), engine, cards and outputs as the classic page
  (`vcf9/src/app.ts` holds what both share). Desktop only: no phone layout.
- **Semantic zoom**: each diagram has detail layers that appear from a zoom level (or stay on with "Detail"); the layout doesn't move
  as they appear and deep layers are drawn only for what's on screen. Logical: overview, appliances (110%), names and addresses
  (170%). Physical: rack elevations with every component at its height; servers' names, addresses and switch ports (140%); each
  server's connections and each rack's networks (240%). Clicking a domain, cluster or server opens it in Fleet design.
- **Registries**, so things are added without touching the core: themes (token files), tabs, diagrams and their layers, the side
  menu (cards plus an icon), the engine adapter (local now, a server later), rack components (`components.json` + faces) and add-ons
  (`engine/src/addons/`).
- **Rack kit per site** (Sites and network): what each rack holds besides servers. Default: ToR pair, out-of-band management switch,
  patch panel = 4U, as before. Sites saved with "units kept" keep the same units. **Intended change:** with a power budget per rack,
  the kit's power (832 W by default: Dell S5248F-ON typical, N3248TE-ON maximum, as examples) now comes off it before servers.
- **Add-ons as modules**: VCF Operations for Networks, HCX, Live Recovery, Avi, DSM, vDefend SSP and Supervisor moved out of
  `engine/src/fleet.ts`; golden tests identical.
- Measured on the large design (144 hosts, 25 clusters, 2 sites) with the CPU slowed 4×: a change redraws in about 150 ms on the
  Physical tab and 125 ms on Logical; zooming into the detail layers redraws in about 200 ms (most of it the browser laying out the
  SVG; drawing it as text takes 1 to 5 ms). The overview map draws after the change, in a quiet moment.
- Later: draw.io export of the Pro diagrams (reuse the classic exporter), Clarity-style tables and banners, the add-on settings as
  their own Pro section.

### Step 6, part 18: Pro storage, IP grid, Export (built 4 Dec, on branch vcf-design-studio-pro)

- **External datastores** replace the "supplemental datastore": several per cluster, each on a storage system at the cluster's
  site, sized in TiB. Storage systems show effective capacity (usable × data reduction), what's taken and what's left. Saved
  percentage designs open with the TiB they come to (VM counts unchanged; only the storage-only headroom figure on clusters not
  limited by storage reads lower).
- **FC switch pair** (Brocade G720 class: 1U, 155 W typical) added on top of the ToRs in every rack at a site whose clusters use
  Fibre Channel storage. **Intended change:** those racks give 2U and 310 W to it.
- **Storage cabling** on the Pro Physical diagram: IP systems to ToR A and B; FC systems to SAN A and B, which drop to every rack's
  FC switches; each cluster block carries its storage tag.
- **IP and DNS plan as a full-width grid** in its tab (out of the left menu): paste from Excel, filters, Enter moves down, typed
  addresses for single components, the gateway follows the subnet in both modes, every value checked on its cell.
- **Export menu** in the Pro header replaces the Design output tab. No double-click zoom.

### Step 6, part 19: stretched clusters, the witness and site failure (built 4 Dec, on branch vcf-design-studio-pro)

- **Witness at** per stretched cluster (Fleet design). Auto: a witness site when the design has one; else a third site with a VCF
  instance, where the appliance runs on that instance's management cluster (a separate VCF instance can serve as the witness site,
  VCF design guide); else none, a Required check. Picked by hand: any site. Flagged (Required): the witness at one of the cluster's
  own sites, or on a cluster stretched to one of them (vSAN Stretched Cluster Guide). `vcf9/src/witness.ts` decides; the engine
  takes it as the `witness` add-on (`engine/src/addons/witness.ts`).
- **Intended change:** a witness on a third site's management cluster adds its vCPU and RAM there (Medium 4 vCPU / 16 GB, Large
  4 / 32 GB, VCF 9.1; no disk size is stated, so none is counted). Nothing else moves; witness sites add nothing.
- **If a site is down:** each stretched cluster shows the hosts at each site against what the whole cluster needs, and the spare
  (OK, no spare: a Recommended check, too few: Required). VCF sizing already keeps the whole load in each site, so this only
  fires when the sizing policy keeps no HA spare or management alone doesn't fit.
- **IP plan:** a witness at a third site with hosts is on that instance's VM management network; at a witness site, on that
  site's witness network (the first witness site keeps the key `witness`). The workbook fill takes the witness's own network
  and site servers.
- Pro Physical: a Witness chip on the cluster that runs one, and each witness site drawn with its appliances. HLD: where each
  witness is, and a site-failure table.

### Step 6, part 20: the Logical diagram as a VCF blueprint (built 4 Dec, on branch vcf-design-studio-pro)

- Sites are columns (a witness site last); the fleet's VCF Automation and VCF Operations run across the sites it covers; each VCF
  instance is a box over its sites, with its domains and clusters inside. A site with several workload domains gets more width,
  one workload domain per slot (up to four across).
- Every component deployed is drawn in the cluster that runs it, by product family: the management vCenter and NSX Manager, SDDC
  Manager, VCF management services, VCF Operations, fleet management, VCF Automation, Identity Broker, License Server, the
  collector, logs, each workload domain's vCenter (and its own NSX Manager), NSX Edges, add-ons and witnesses; then the VMs that
  fit. Checked against the VCF 9.1.2 bill of materials (24 Nov 2026): the VCF Operations orchestrator is an optional appliance (one
  or three nodes) outside the fleet sizing models, so it isn't drawn or sized yet.
- Stretched clusters span their two sites: site affinity, failover capacity with vSphere HA, the "if a site is down" figures and the
  witness (at a witness site, joined by a line; at a third site with a VCF instance, a component in its management cluster).
- Storage per site (synchronous between the sites of a stretched cluster), virtual networking per instance, the physical network per
  site (Layer 3, or Layer 2 and 3 where a cluster is stretched). Zoom: sizes at 110%, names and addresses at 170%.
- Domain names no longer repeat the instance ("Instance 2 management", not "Instance 2 · Instance 2 management").
- Later: Live Recovery replication between sites once the designer has DR (step 5 of the roadmap); the VCF Operations orchestrator
  as an add-on.

### Step 6, part 21: more diagrams, click-through, storage fixes (built 4 Dec, on branch vcf-design-studio-pro)

- **Network, Storage and Identity tabs** on the Pro page, laid out like VCF reference designs (our own drawing): management
  networks per instance and the witness network; north/south per domain (centralized: Edge cluster, Tier-0, BGP to ToR A and B,
  the transit gateway; distributed: the transit gateway on its external VLAN); host networking per cluster (switches and port
  groups). Storage per site with each system's effective capacity, what's taken and left. Identity: the sign-in path through the
  Identity Broker to vCenter, NSX Manager, VCF Operations and VCF Automation, the role matrix and break-glass (never a password).
- **Click-through:** a component opens just its rows in the IP and DNS plan (Show all to clear); a network opens its row in
  Networks, a Tier-0 the BGP list, a storage system its card in Storage, the identity parts Identity and access.
- **Hosts without local drives:** external storage only (vSAN refused; moving a cluster to such hosts clears vSAN and says so).
- **FC switches** only in racks holding a cluster on Fibre Channel storage (intended change: other racks get 2U and 310 W back),
  asked first when a cluster turns to FC; declining is a Required check. FC storage cables straight to FC switch A and B.

- **Host networks** (4 Dec, later): each site says plainly whether host networks are a set per rack (Layer 3 at the leaf) or the
  same VLANs and subnets in every rack (Layer 2 or BGP-EVPN); a cluster at a Layer 3 site can keep one set across its racks, fault
  domains included ("Same networks across its racks"), with the check that its VLANs must reach each rack. Object names say what
  each object is for; component short names and environments are named in full with hover notes.

### Step 6, part 22: disaster recovery (built 4 Dec, on branch vcf-design-studio-pro)

- **Disaster recovery** in the side menu below Fleet design: a list of protections. Each sends a workload domain's (or one
  cluster's) VMs to a recovery cluster in another VCF instance; fan-out (a domain to several clusters) and fan-in (several to one
  cluster) both work, and each VM goes to one recovery cluster (a cluster in two protections that each take all its VMs is flagged).
  Method: vSphere Replication, vSAN snapshots and replication, or array replication; warm standby or pilot light; VMs (all by
  default), RPO and RTO.
- **Checks:** the recovery cluster in the same VCF instance (Required); both at one site (Recommended); vSphere Replication RPO
  outside 5 minutes to 24 hours; vSAN replication to a cluster not on vSAN ESA; array replication without storage systems or on
  NFS 4.1. Each recovery cluster's room is checked with everything landing on it: warm standby in full, pilot light as replicas
  with the hosts to add at failover.
- **Intended change, only for designs with protections:** VCF Protection and Recovery 9.1 appliances on the management cluster
  that runs each protected and recovery vCenter: 8 vCPU, 24 GB, about 800 GB each, plus a scale-out appliance (4 vCPU, 8 GB, about
  110 GB) per further site pair or 5,000 VMs, up to 10 per vCenter (Protection and Recovery 9.1 system requirements and operational
  limits, `engine/knowledge/addons.json` `protectionRecovery`). Replicas on a recovery cluster that isn't on vSAN count against its
  storage system. Designs without protections don't move.
- **IP plan:** each appliance on the VM management network with its vCenter; vSphere Replication on a host network of its own
  (default; or on ESX management), per domain and site like the other host networks, with its port group.
- **Outputs:** a Disaster recovery tab (sites, appliances, protected and recovery clusters, numbered arrows), a band on the Logical
  diagram, an HLD section with the diagram and tables, a workbook sheet, and the licensing note (Advanced Cyber Compliance add-on).
- Not changed: the classic VCF sizing pages' VMware Live Recovery add-on still sizes the 9.0 appliances (Site Recovery and vSphere
  Replication); moving it to the 9.1 combined appliance changes customers' numbers, so it waits for David.

- **Fixes and additions (4 Dec, evening):** the Logical diagram's DR band covers only the sites its protections join; DR arrows run
  straight when they can, and fan-in arrows spread down the recovery cluster. Component boxes on the Logical and Network diagrams list
  every node's DNS name when zoomed in (no addresses; those are on hover), so they're a little taller. "Port group" reads "distributed
  port group" everywhere (names keep the workbook's `-pg-`). External storage records its controllers (active/active or ALUA), with
  multipathing in the HLD. Each cluster's distributed switch can be shared in its domain (VCF 9.1.1, greenfield; flagged as such, and
  Required when the NICs differ) and use a LAG (Recommended against); the HLD notes Enhanced Datapath Standard for Edge clusters.

### Step 6, part 23: review fixes (built 4 Dec, on branch vcf-design-studio-pro)

- Names across fleets: a fleet after the first adds its number to the domain token (`f2-m01`, `f2-i2-w01`), so object and DNS names
  stay unique when two fleets share a site. Fleet 1's names don't change.
- **Intended change:** Auto storage policy over fault domains (vSAN ESA) keeps a fault domain spare: RAID-6 only from 7 fault domains,
  RAID-5 below, labelled "(Auto, a fault domain spare)". A 6-host cluster over 6 fault-domain racks moves from RAID-6 4+2 to RAID-5
  4+1: more usable capacity, one failure tolerated instead of two, and no warning on a default design.
- VMs that fit leaves out the room warm standby recovery clusters keep ("N more kept for recovery"); the fleet sizing model still
  counts those VMs.
- A storage system without capacity reads "capacity not entered" in the diagrams.
- DNS names can be typed per component in Addresses and DNS names (a host name gets the DNS domain; a full name stays), pasted from
  Excel with the addresses; repeated names are flagged. With no DNS domain the column says Host name, and Checks notes it.

### Step 6, part 24: NSX Federation (built 4 Dec, on branch vcf-design-studio-pro)

- In its own card, NSX Federation (below NSX in the menu; it moved out of the NSX card on 4 Dec): federations, each joining NSX Managers in different VCF instances (management domains' or workload domains' own;
  workload domains sharing an NSX Manager are one location). Add one: Auto joins every management domain's NSX Manager, the Global
  Manager in the first instance, the standby in the second.
- **Intended change, only for designs with a federation:** three Global Manager nodes (NSX Manager appliances in the Global Manager
  role, sized medium, large or extra large) on the management cluster of the active instance, and three more on the standby's.
- IP plan: each Global Manager cluster's address and nodes on its instance's VM management network (VCF-NSX-GM-RCMD-CFG-001, 003,
  005); an RTEP network on each Edge cluster at a federated location, apart from its TEPs.
- Checks: two or more instances (Required), one federation per NSX Manager, active and standby in different instances, no standby
  (Recommended, VCF-NSX-GM-RCMD-CFG-008), an Edge cluster at each location, four hosts for anti-affinity
  (VCF-NSX-GM-RCMD-CFG-006); a note on 500 ms round trips, no NAT, separate TEP and RTEP VLANs, RTEP MTU, and VPCs staying local.
- Logical diagram: a Federation band and Global Manager components; Network diagram: Global Managers on VM management and each Edge
  cluster's RTEP; HLD paragraph and table; a workbook sheet. Sources: VCF 9.1 NSX Federation Requirements, Configure Edge Nodes for
  Stretched Networking, Features Supported in NSX Federation, and the 9.1 design's Global Manager models.

### Step 6, part 25: Migration with HCX (built 4 Dec, on branch vcf-design-studio-pro)

- A Migration (HCX) section below Disaster recovery: site pairs into the design, from an environment outside it (named) or from a
  domain in it, to a destination domain, each with a service mesh: Network Extension appliances (HA pairs by default) and its uplink on the management network (HCX Configuration 1) or a network of its own (Configuration 3).
- **Intended change, only for designs with a site pair:** VCF Operations HCX 9.x appliances (addons.json `hcxVcf9`, from the VCF 9.1
  HCX system requirements): an HCX Manager per vCenter (4 vCPU, 12 GB, 60 GB) on its management cluster; an Interconnect (8 vCPU, 6
  GB), and Network Extension appliances (8 vCPU, 3 GB each, HA counted) on the service mesh
  cluster, at both sides when the source is in the design. The classic pages' HCX add-on is unchanged.
- IP plan: the HCX Manager by name on VM management; each mesh appliance's management address there; the Interconnect's address on
  its cluster's vMotion network; with its own uplink, an HCX uplink network per instance.
- Checks: destination set, source and destination apart, Network Extension without HA, the outside
  source's appliances and license source, storage doubling during upgrades. Logical band and components, HLD section, workbook sheet.
- (4 Dec) WAN Optimization removed: it is no longer part of HCX (removed in HCX 4.11.3 and VCF 9.0, Broadcom KB 407101). **Intended
  change:** designs that had it lose its appliance (16 vCPU, 32 GB, 172 GB) and one mesh uplink address per side; a saved design
  loads without it and the status line says so.

### Step 6, part 26: review fixes, 4 Dec evening (on branch vcf-design-studio-pro)

- **Logical diagram:** laid out by instance, each filling its site columns from the top (a fleet at a site of its own starts at the
  top, not under the others). VCF Operations and VCF Automation bands span all of the fleet's instances (they manage the whole
  fleet), named "Fleet N · VCF Operations" with the instances they cover; instance boxes carry the fleet name. Cluster boxes show their sizing policy ("Sizing: General purpose", "(own
  policy)" when set on the cluster; the source on hover). A fourth zoom layer, Addresses (250%), adds each DNS name's address; the
  Network diagram's deepest layer is now "Gateways, BGP and addresses".
- **Physical diagram:** external storage in a column right of the racks. Each rack's FC switch pair drops onto an FC bus under the
  fabric bus; FC systems join it through an FC trunk, IP systems join the fabric. One line per system, labelled with its port count;
  hops where a line crosses another without joining. Zoom adds ports (fabric A and B, or ToR A and B) and datastores. A rack with
  FC clusters but no FC switches is named in red under the system. Racks sharing VLANs get one line, "Same VLANs and subnets in every
  rack (Layer 2 or BGP-EVPN)", that opens the site's networks in the IP and DNS plan; Layer 3 racks keep their lists.
- **Racks (intended change, no sizing change):** Auto shares a site's racks across instances and fleets, filling free units and
  power before opening a rack; fault-domain racks are shared too. "Racks of its own" (per instance or fleet, Fleet design) keeps
  the earlier layout; pinned clusters stay where picked. Rack headers list what each rack holds, in full on hover. Designs with
  several instances or fleets at a site get fewer racks, so their power, elevations and per-rack networks change.
- **Short names:** each field shows the first name it makes in the design, and a note where two components share a short name
  (Broadcom's convention: the NSX Manager cluster takes nsx01, its nodes nsx01a, b and c).
- **NSX Federation** has its own card and menu entry below NSX: shown with one instance (with how to add a second), a count in the
  menu (red with a Required problem); the Logical band opens it.
- **HCX:** WAN Optimization removed (see part 25).
- **Menu order:** NSX and NSX Federation right after Fleet design, then Identity and access, Disaster recovery, Migration (HCX).
- **Blank start (desktop app):** a new design (and New) has a site and the host types but no fleets; each diagram shows one prompt,
  "Start with your first fleet", and Create fleet adds a fleet with its management domain and cluster, whose diagram draws in once
  (not with reduced motion). The Checks tile waits for the first fleet. Saved designs and files open as they are; the one-page
  designer keeps its starting fleet.

### Step 6, part 27: the AI assistant in VCF Design Studio Pro (built 4 Dec, on branch vcf-design-studio-pro)

- In the Pro app itself (David: one address, not a separate AI page): "AI assistant" first in the left menu, and "Build it with the
  AI assistant" on the blank start. Off until a provider is set up.
- Providers shared with the AI edition, plus **Google Gemini** (AI Studio key, OpenAI-compatible endpoint; checked from vcloudone.com
  that it answers the browser; the guide says to use a billed key for customer work).
- Files, read in the browser and kept for the visit: RVTools exports (the engine's reader: VMs, vCPU, RAM, used and allocated TiB,
  today's hosts and cores; VM names never sent), the Planning and Preparation Workbook (its filled named input cells, never
  passwords), spreadsheets and CSV (sheets and first rows), text, JSON and Word (text), PDFs and images (sent only when ticked).
- Tools: get_design, list_files, read_file, hosts_for_workload (the engine's `hostsFor`), check_design, propose_changes (the form's
  operations on a draft; a batch is checked whole, "as"/"@name" name what it adds), discard_proposal, ask_user (the conversation
  waits; options shown as buttons). The proposal shows hosts, racks and VCF cores before and after, and what must be fixed; Apply runs
  the same operations (one Undo step).
- Customer facts only from the architect or a file, with the source named. Stand-in names for the customer and DNS domain by
  default; "What's sent" shows it.
- Golden test: the five sanitized RVTools exports, one data center each, five fault-domain racks at the main site, from a blank
  design, through a stand-in model; Apply gives exactly the preview and every workload cluster has the hosts the engine needs.
- Not yet: the decision register and HLD labels for AI-applied changes in Pro (Pro has no decision register yet).
- (4 Dec, later) Unanswered tool calls (a stopped question, a cut-off reply, history from another provider) are answered before
  every request. The assistant sets a site's fdRacks for "fault domains across N racks" (not each cluster's own), says when N is
  below what the protection needs, and knows NSX Federation needs an instance at each site.
- (4 Dec, later) **Racks fill without gaps (intended change: rack counts, power, elevations and per-rack networks; no sizing
  change).** Clusters with fault domains of their own share a set of that many fault-domain racks; a cluster's hosts spread
  evenly with its extra hosts in the roomiest racks; a new set opens only when the open ones are full, and racks nothing landed in
  are dropped. With racks as fault domains off, management clusters go first, then the biggest, and a cluster bigger than a rack
  fills whole racks and puts its remainder where it fits. David's five-site design: Omaha 22 racks to 11 (11 with fault domains
  off, from 19), UK 4 to 3.

## Proposed, not yet decided

- Several saved designs in the browser and a side-by-side compare view (Option A next to Option B for one customer).
  Suggested after step 3. Ask David before building.

## Out of scope

Pricing and cost, third-party licensing (Windows, SQL Server, Oracle), third-party appliances, AWS VPC quotas beyond the EVS
service quotas already checked.

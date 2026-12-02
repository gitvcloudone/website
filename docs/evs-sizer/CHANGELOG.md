# Change log: Amazon EVS Advanced Designer

Every change to the sizer (`evs-sizing/`), newest first. Each entry says whether **results** (host counts, environments, VMs
that fit) move. Dates are when the change went live on vcloudone.com.

How to add an entry: under the date, one line per change in plain language, grouped as **Added**, **Changed**, **Fixed** or
**Docs**, and a **Results** line. Give before and after numbers when results move.

## 2 Dec 2026: site placement, second pass

**Added**
- A site can add its **own workload domains to a fleet another site created** (Place in lists each fleet, for example "Fleet 2 ·
  Own workload domains"). Auto compares the site's geography with that fleet's.

**Changed**
- A domain's and a fleet's settings (name, sizing policies, NSX Edges, host types, cluster hosts, external storage, memory
  tiering) now follow the site they belong to, so they stay with it when domains are added or removed elsewhere.
- Without a project region, Auto says it needs one to compare geographies (it keeps the fleet's management domain).
- Latency between regions is left to the customer: warnings, tips and the report no longer quote figures.

**Results**: unchanged unless a group is placed by site.

## 2 Dec 2026: site placement

**Added**
- **Place in** has three choices for a group that is one site (usually one RVTools file): **Management domain** (the fleet's
  management domain, continuing into more domains of the site past 32 hosts), **Own workload domains** (as many domains as the
  site needs, shared with no other group) and **New fleet** (a fleet of its own). Each site picks its **Region**.
- Own workload domains are **Managed by** the fleet's management domain or a **separate instance** in the fleet (its own management
  domain in the site's region). Auto picks by geography: same as the fleet's is the fleet's management domain, another is a
  separate instance. A site in another geography managed from the fleet is a warning, and a risk in the report.
- A site's domains are named after it (for example f1-wld-vcenter-02-01). The VCF fleet design card says how it's laid out and
  shows each domain's region and role as set by its site.
- The report and Excel list each site: groups, placement, region, who manages it and its domains.

**Results**: unchanged unless a group is placed by site.

## 2 Dec 2026: newer RVTools exports replace older ones

**Fixed**
- Adding a newer RVTools export of a vCenter that was already loaded didn't change the sizing: every VM in the new file counted as a
  duplicate of the old one. The newer file now replaces the older one, and the file list says so ("replaces …, same vCenter").
- After a reload or Load settings, a newer export of the same vCenter was added beside the restored group, counting that workload twice.
  It now updates the restored group, keeping its settings (Place in, Protect to and the rest) and any values typed over.

**Results**: unchanged for every saved sizing. Re-uploading a newer export now sizes as that export on its own.

## 2 Dec 2026: external storage ticked per cluster, with its amount in TiB

**Changed**
- With external storage on Chosen clusters, each cluster in VCF fleet design has an External storage tick, off by default, like
  NVMe memory tiering. Ticking it shows the cluster's share, service and protocol (a first tick starts at 100%); unticking keeps
  them for later.
- Each ticked cluster shows the amount it puts on external storage in TiB (exact GiB on hover). A cluster on diskless hosts (r7i)
  is always ticked, shows no share percentage, only the amount, service and protocol.
- In the Storage card, the share slider for All clusters is hidden when every cluster is diskless.

**Results**: unchanged. Saved designs with a share on a cluster load with that cluster ticked.

## 2 Dec 2026: regions inherit from the project, then the fleet

**Added**
- Each fleet has a Region (Inherit from project by default). A region set on the project applies to every fleet, domain and cluster;
  a fleet's region applies to every domain in it; a domain can still pick its own. The domain's choice says what it inherits ("Inherit
  from fleet: Europe (Frankfurt)"). Clusters are in their domain's VPC, so always in its region. Only differences are stored, and a
  domain that had picked what its fleet now has goes back to inheriting.

**Results**: unchanged for saved designs (they have no fleet regions).
## 2 Dec 2026: external storage choices on diskless hosts (r7i)

**Fixed**
- With External storage on Chosen clusters, a cluster on diskless hosts (r7i) showed only "all (diskless)", so its service and
  protocol couldn't be chosen. It now shows its share as 100% (locked) with the same Service and Protocol choices as other clusters; a
  management domain's diskless Cluster-1 notes that the VCF Installer deploys it on NFS v3 (another protocol means the Converge
  workflow, as the checks say).
- With r7i as the host type, External storage None looked selected while every cluster used external storage. None is now disabled
  ("None (not with r7i)"), Service and Protocol stay in use, and a line under the choice says the hosts have no local disks.

**Results**: unchanged.

## 1 Dec 2026: network diagrams: overview and VPC detail

**Changed**
- The EVS network design card has two views. **Overview**: the Transit Gateway with Direct Connect / VPN, and every VPC as a row by
  fleet (domain, hosts, BGP sessions of 20 per Route Server endpoint, NAT gateway, NSX Federation), flagged red with no Edge pair and
  amber near the session limit, with the checks under it; a row opens its detail. **VPC detail** (pick a VPC): the Edge cluster
  (active and standby nodes, Tier-0, Tier-1, overlay summary; further Edge pairs as rows), both Route Server endpoints with every
  node's BGP sessions, the NAT gateway, the VPC and Transit Gateway route tables (the overlay summary a static route to add), and the
  10 VLAN subnets with the ones routing uses highlighted. SVG and PNG downloads of the view shown. Light and dark themes; on a phone the
  route tables stack.
- The report shows the overview (fleets either side of the Transit Gateway) and then one figure per VPC with its routing, drawn to stay
  readable on the page. The old single network drawing is gone.
## 1 Dec 2026: Max hosts per cluster and per environment re-lay out both ways

**Fixed**
- Host-based sizing: lowering Max hosts per cluster split clusters, but raising it never merged them back; typing a value also
  re-laid out on every keystroke, so typing 32 passed through 3 and left every cluster at 3 hosts. Now the layout follows the value
  once it's committed (Enter, Tab or the arrows), in both directions: every environment is re-split into the fewest clusters at the
  new limit, and a new Max hosts per environment re-lays out each fleet (fill or even), so raising it merges domains back.
- Max hosts per cluster can't go below vSAN's minimum (3 hosts; 2 on diskless hosts): a lower value is raised with a note. A domain
  that doesn't divide evenly gets one cluster a host over the limit rather than clusters below the minimum (28 at 3: eight 3s, one 4).
- The minimum-hosts check no longer says "single-AZ cluster in a stretched environment" (EVS has no stretched clusters).

**Results**: unchanged for saved sizings. Max hosts per cluster below 3 (never useful on vSAN) is now 3.
## 1 Dec 2026: click the topology to find it in VCF fleet design

**Added**
- On the page, a fleet's name, a domain, a cluster or an Edge cluster in the topology is a link: clicking it (or Tab and Enter)
  scrolls the left pane's VCF fleet design card to that fleet, domain, cluster row or the domain's Edge settings, opens a collapsed
  fleet, and flashes the item. It works from the enlarged view too (which closes). Clicking elsewhere still enlarges the diagram.
  Before, a cluster scrolled to its row in the results table. Report and download pictures stay plain.

**Results**: unchanged.

## 1 Dec 2026: fleet hosts lead each fleet; domain settings aligned

**Changed**
- Host-based sizing: each fleet starts with its hosts, in a highlighted band ("Hosts in Production A", a large box, Split beside it),
  with what they give spelled out ("→ 5 EVS environments · 28 / 28 / 28 / 28 / 28"). Before, the box sat at the end of the fleet's
  settings and named the fleet by number.

**Fixed**
- A domain's settings mixed labels beside and above their controls, so the controls sat at different heights. Every setting (Region,
  Sizing policy, Role, Edge pairs, Edge size) is now labelled above its control, and number boxes and selects share one height in the
  domain and cluster rows.

- Names by level in the fleet card: a fleet's name is larger, in the accent colour; a domain's name is bold in its role's colour
  (management blue, workload teal, as in the diagrams) with a stripe down its block; cluster names are smaller, in monospace.

**Results**: unchanged.

## 1 Dec 2026: cluster rows in the fleet card fit the card

**Fixed**
- With external storage set per cluster (Chosen clusters), the cluster table's five columns squeezed the cluster name to nothing
  and the headers overlapped. Each cluster is now its name line (hosts, limiter, groups, Below policy) and then its settings, each
  labelled (Host type, Sizing policy, External storage, Hosts, NVMe memory tiering), wrapping to the card's width; on a phone they
  stack.

**Results**: unchanged.

## 1 Dec 2026: Storage hint no longer names FSx for OpenZFS

**Fixed**
- The Storage card's hint said a diskless management domain's principal datastore could be FSx for OpenZFS. OpenZFS was dropped
  earlier (Dec 2026); the hint now says NFS v3 on FSx for NetApp ONTAP.

**Results**: unchanged.

## 1 Dec 2026: fleet card pass (storage and tiering moved up, profile per fleet, fewer notes, domains follow hosts)

**Changed**
- Card order: Sizing policy, Host type, Storage, Memory tiering, VCF fleet design. Storage and memory tiering depend on the host type,
  so they follow it. (The roadmap had storage moving into the fleet card; David chose its own card below Host type instead.)
- External storage is one choice: None (vSAN only), All clusters (a share of every cluster's workload storage), or Chosen clusters
  (set per cluster in VCF fleet design). It replaces the "Applies to" select and the "Use external storage on every cluster"
  checkbox; Service and Protocol grey out on None.
- The VCF deployment profile card is gone: each fleet has its own Deployment profile (Auto by default, its ⓘ explains the profiles),
  Log Management and VCF Automation, on the fleet's row in VCF fleet design. The diagram, report and Excel name each fleet's.
- Memory tiering is ticked per cluster in VCF fleet design (NVMe memory tiering on each cluster row) once it's turned on; the cluster
  picker in the Memory tiering card is gone. A cluster's sizing policy can turn it off (greyed) or on (ticked and locked); diskless
  r7i clusters have none.
- The fleet card loses its notes: the management load line, the Edges and fleet summary lines and the management cluster minimum
  (all still under the results, in the report and Excel, in the Edge size field ("Auto (Large)") or in the ⓘ tips).
- Host-based sizing: EVS environments and Clusters per environment are hidden (each fleet sets its own); the fields in each row line
  up. A fleet now grows and shrinks at its tail: more hosts fill its last domain to Max hosts per environment, then add workload
  domains; fewer come off the last domain first and an emptied domain goes; domains before it keep their clusters. A cluster typed
  past its environment's hosts grows the fleet the same way. The "at 32 hosts, no room to grow" message is gone (lower Max hosts per
  environment to leave room).

**Fixed**
- EVS environments showed a blank box when its count (from + Workload domain) was above 12; it lists every count up to 64.

**Results**: unchanged for saved designs (every locked case is identical): the design-wide profile, Log Management, VCF Automation and
external storage settings they saved apply to every fleet and map to the new choices as they sized. Host-based layouts change only
when hosts are added or removed: before, a fleet's host total re-laid out the whole fleet; now only its tail moves.

## 1 Dec 2026: sizing policies by fleet, domain and cluster

**Added**
- A Sizing policy select on each fleet, each domain and each cluster in the VCF fleet design card, "Inherit" by default. The lowest
  level wins: cluster, then domain, then fleet, then the global policy on the Sizing policy card. Any built-in or your own policy can be
  chosen; the design stores the policy's full values, so it sizes the same in any browser and later edits to the library don't move it.
- Workload-based sizing: a domain's or fleet's policy sizes the workload placed in that domain (Place in, own clusters, Protect to
  replicas) and the domain's Cluster-1, management included. Workload placed automatically keeps the global policy, and a cluster never
  mixes policies: Cluster-1 shares only with workload on the same values. Cluster policies go on Cluster-1 and on a group's own
  clusters (kept with the group, since the planner numbers clusters).
- Host-based sizing: every cluster has its own select; each cluster is sized with its cluster's, domain's or fleet's policy.
- An assigned policy's RAID-6 doesn't force 6 hosts: a smaller cluster uses RAID-5 2+1 and shows "Below policy" on the card, in the
  checks, the report and Excel. A policy with memory tiering off turns tiering off on its clusters (with a note); an N+0 policy warns.
- The report and Excel name each domain's policy (and clusters on their own), list every assigned policy with its values and where
  it applies, and add a Sizing policy column to the cluster tables.

**Results**: unchanged unless a policy is assigned (every locked case is identical). Assigning General purpose, the global values,
moves nothing.

## 1 Dec 2026: 32 hosts per EVS environment, automatic re-layout, VPC in the headers

**Changed**
- Host-based sizing keeps every EVS environment within Max hosts per environment (32 by default) across all its clusters: + Cluster
  shows only while there's room, and a cluster typed past it takes what's left (with a note). Before, one environment could be given
  more than 32 hosts.
- The layout follows the limits: lowering Max hosts per cluster re-splits a cluster into the fewest that fit, spread evenly (32 at
  10: 8 / 8 / 8 / 8); lowering Max hosts per environment re-splits the fleet; changing Management cluster hosts or Cluster-1 lays the
  first environment out again. A note lists what moved.
- Environment headers on the card and topology say "EVS environment n · VPC n".

**Results**: unchanged for layouts within the limits.

## 1 Dec 2026: names with fleet prefixes, Edge clusters, Tier-0 letters, Edge size

**Changed**
- Every fleet's names carry its prefix, fleet 1 too: f1-mgmt-cl01, f1-wld01-cl01, f2-mgmt-cl01.
- NSX Edge pairs are named as Edge clusters of their domain (f1-mgmt-ec-a, f1-wld01-ec-a) in the topology; the network diagram labels
  each Edge pair's gateway Tier-0 A, Tier-0 B.
- Edge size is Auto (Large, AWS's recommendation) or a size you choose; the North-south Gbps and Edge services fields are gone (a saved
  design that set them still sizes as before).
- The profile card shows the management load in one line per environment; every appliance is in a collapsed "Management load
  details" section under the results, and in the report and Excel.

**Fixed**
- Log Management on a profile whose workers are already Large (HA Large) showed "0 vCPU · 0 GB"; it now says the workers are already
  Large and only the replicas' disk is added.

**Results**: unchanged.

## 1 Dec 2026: fleet names, EVS environment numbers, colours by role

**Changed**
- Fleets can be named on the fleet design card ("Production"); unnamed ones stay Fleet 1, Fleet 2. The name leads every domain's name.
- Each domain says which EVS environment it is ("WLD-01 · EVS environment 2") on the card and in the topology; the network diagram,
  report and Excel give its VPC ("VPC 2").
- Colours mean roles in every fleet: management domain blue, workload domain teal, management cluster amber; fleet frames are
  neutral. Before, fleet 2's colour was the workload domain colour.

**Results**: unchanged.

## 1 Dec 2026: external storage, NetApp and Everpure

**Changed**
- External storage offers FSx for NetApp ONTAP and Everpure Cloud Dedicated, shown as **NetApp** and **Everpure** on the page (full names
  in the report and Excel). FSx for OpenZFS is no longer offered; a design saved on it loads on NetApp over NFS v3, the same capacity.

**Fixed**
- A design file without the old Advanced setting (written by hand or by another tool) kept its per-cluster settings only if it had
  others; now it always keeps them. Saves with Advanced off still drop them, as before.

**Results**: unchanged.

## 1 Dec 2026: sizing policies

**Added**
- The Sizing policy card has a **Policy** choice. Built-in (read-only, versioned, each value with its source or marked as a vCloudOne
  choice under "Where these values come from"): General purpose (today's defaults), Broadcom sizer method, VDI, Database production,
  Database non-production, Conservative. Choosing one sets every value; changing a value shows "edited".
- **Your policies**: Save as policy (a full set of values, named), Delete, Export and Import as a file. They're kept in this browser
  and shared with every vCloudOne designer (a policy saved here shows in the VMC designer too).
- Memory tiering follows the policy: Database production turns it off and greys it out.
- The report and Excel name the policy (for example "Database production policy, edited").
- The VDI desktops button is gone: VDI is a built-in policy.

**Results**: unchanged (a design starts on General purpose, which is today's defaults; a saved sizing loads with its own values and
shows the built-in they match, if any).

## 1 Dec 2026: Place in a domain's own clusters

**Added**
- Place in offers each domain's own clusters ("Fleet 1 · WLD-01 · own clusters"): the group runs in that EVS environment in clusters
  of its own, ready for a sizing policy of their own. Excel names Place in and Protect to by domain.
- Each domain shows its sizing policy (global for now); the design file has empty slots for policies by fleet, domain and cluster,
  and for outside sites (an on-premises source or DR site), which the next roadmap steps fill.

**Results**: unchanged.

## 1 Dec 2026: Auto defaults on the fleet design card

**Changed**
- **Management domain (Cluster-1): Auto** is the new default. A dedicated management cluster (Broadcom's standard architecture,
  recommended for production), except a fleet that is one small environment with no workload domains: consolidated (management and
  workloads share mgmt-cl01) when that needs at most 6 hosts and fewer than dedicated. Broadcom suggests the consolidated model for
  small environments and proofs of concept without a number; 6 hosts is a vCloudOne choice. The page says when Auto consolidates.
- **Workload domain NSX Manager: Auto** (new default): one per workload domain, except one shared NSX Manager when an instance has
  two or more workload domains under 16 hosts each and workload domains aren't federated.
- **NSX Federation, Federate: Auto** (new default): whichever domain type has two or more locations here (both if both).
- A diskless (r7i) management domain's principal storage uses **NFS v3** unless set per cluster (the VCF Installer deploys only onto
  NFS v3); other clusters keep the chosen protocol.

**Results** (hosts / licensed cores, before → now). Saved sizings keep their own choices (Management only, Dedicated, the protocol).

| Case | Before | Now | Why |
|---|---|---|---|
| vc04 | 8 / 384 | 4 / 192 | one small environment: consolidated |
| vc04, tight policy | 9 / 432 | 6 / 288 | one small environment: consolidated |
| every other locked case | | unchanged | |

## 1 Dec 2026: one VCF fleet design card

**Changed**
- The Hosts card and the Environments and clusters card merge into the **VCF fleet design** card, which holds the whole design:
  fleet-wide settings, then a block per fleet with every EVS environment (domain): its name (editable), region, role, NSX Edges,
  and its clusters (hosts, host type, external storage). The Advanced toggle is gone: these settings are always shown and used.
- Host-based sizing: enter **hosts per fleet**; they fill environments up to Max hosts per environment (72 hosts: 32 / 32 / 8,
  the management cluster inside the first) or split **Even** (24 / 24 / 24). **+ Workload domain** rebalances the fleet evenly
  (18 / 18 / 18 / 18); hosts per cluster can still be set by hand. **+ Fleet** adds a fleet with its own management domain.
- Workload-based sizing: **+ Workload domain** adds an environment to that fleet and the workload spreads over its environments;
  **+ Fleet** adds a fleet. **Remove** takes an environment out; settings of the ones after it move with them (including Place
  in and Protect to).
- Notes on the card: a domain under 3 hosts (with a one-click rebalance) and a domain at 32 hosts (no room to grow).
- **Undo** takes back the last change on the card.

**Results**: unchanged. A sizing saved with Advanced off drops its per-environment settings on load (they weren't used), so it
sizes as before.

## 1 Dec 2026: names instead of numbers

**Changed**
- Every EVS environment is named by its fleet and domain: Fleet 1 · Management, Fleet 1 · WLD-01, Fleet 1 · Instance 2 management,
  Fleet 2 · Management. Messages, the results table, topology, network diagram, management load, Excel and the report use the
  names; no "environment 3". Clusters follow the domain (mgmt-cl01, wld01-cl02), with an f2- prefix in fleet 2 and up so names
  are unique across fleets (fleet 2's clusters were named like fleet 1's before).
- Excel: the Environment number columns become Domain names.
- A domain can be renamed in the design file (`envName`); the fleet design card gets the field in the next step.

**Results**: unchanged (the locked cases' numbers are identical; only message wording changed).

## 1 Dec 2026: average VM size

**Changed**
- Host-based sizing's average VM is 4 vCPU, 8 GiB RAM and **60 GiB** storage by default (storage was 200 GiB).
- The Hosts card's note says 1 to 32 hosts per cluster and no stretched clusters on EVS (it said 1 to 16, from the VMC page).

**Fixed**
- The three average VM boxes were blank on a new host-based sizing (before any cluster was added); they now show their values
  and the sliders match.

**Results**: unchanged on the tested layouts (i4i.metal, i7i.metal-24xl and i7i.metal-48xl; 4, 8 and 4 + 8 hosts): CPU or
memory is the limit at 4 vCPU and 8 GiB, not storage. A sizing that keeps the default VM and is storage-bound fits more VMs.
Saved sizings keep their own VM size.

## 1 Dec 2026: download names

**Changed**
- Downloads are named after the designer: `EVS_Advanced_Designer_<customer>_<date>.xlsx`, `EVS_Advanced_Designer_report_…`
  and, for host-based sizing, `EVS_Advanced_Designer_host_based_…` (they were `EVS_sizing_…`).

**Docs**
- The plan for the designers is in [`docs/designer-roadmap.md`](../designer-roadmap.md).

**Results**: unchanged.

## 1 Dec 2026: renamed Amazon EVS Advanced Designer, NSX Federation

**Changed**
- Renamed **Amazon EVS Advanced Designer** (it was Amazon EVS Advanced Sizer): the page, reports, Excel, disclaimer, and the site's menus,
  footer and front page ("EVS Advanced Designer"). The address stays `/evs-sizing/`, and saved sizings load as before.

**Added**
- NSX Federation (VCF fleet design card, off by default). Broadcom federates domains of one type only, so **Federate** picks the management
  domains (default), the workload domains, or both as two federations, each with its own 3-node Global Manager cluster (Auto Medium, or
  Large). The active cluster runs in environment 1's management domain (management domains) or the first federated workload domain's
  owning management domain; the standby in another management domain (Auto: the next one, else another site not sized here), counted in
  that environment's Cluster-1. Workload domains on a shared NSX Manager are one location. Every Edge node in a federated location gets a
  remote tunnel endpoint (RTEP) on the environment's Expansion 1 VLAN subnet; environments outside the federation get none.
- The network diagram, VLAN tables, topology, report (design decision and an NSX Federation part of the network section with each
  federation's locations) and Excel (Network sheet) show the Global Managers, RTEPs and locations. Checks: 500 ms round trip, no NAT between
  RTEPs, RTEP MTU, an Edge pair in every location, one location here, workload domains sharing an NSX Manager, no workload domain to federate.

**Results**: unchanged unless NSX Federation is turned on (then +18 vCPU, 72 GB and 900 GB per Medium Global Manager cluster in the
management domain that runs it).

## 1 Dec 2026: fleet topology, reports and Excel

**Changed**
- Topology: one box per VCF fleet with a row per domain (each an EVS environment): Management, WLD-01 and so on, their vCenter and NSX
  Manager, clusters named mgmt-cl01, wld01-cl01 and so on, and a dashed card per NSX Edge pair.

**Added**
- Word and PDF reports (both sizing modes): VCF fleet design (topology, domains table, design decisions), external storage by service,
  EVS network design (diagram, VLAN subnets, addresses needed per environment), and every environment's management load.
- Excel: Fleet design and Network sheets; fleet, domain, cluster name and external storage columns; fleet design in the summary.

**Results**: unchanged.

## 1 Dec 2026: EVS network design

**Added**
- An EVS network design card in both sizing modes: per environment its VPC (one Availability Zone) with the 10 VLAN subnets and their MTUs,
  the service access subnet with the two VPC Route Server endpoints and the NAT gateway, every active/standby Edge pair and its Tier-0 peering
  with both endpoints, and the NSX overlay; every VPC attached to one Transit Gateway with Direct Connect or Site-to-Site VPN to on-premises.
  Workload-domain VPCs are dashed, in their fleet's colour. Downloads as SVG.
- A VLAN table per environment: what each subnet carries, its MTU (editable, applies to every environment), the addresses this sizing needs
  and the smallest subnet that holds them. AWS recommends /24 for all; /24 is the largest.
- Checks: MTU above 8500 (Transit Gateway and Direct Connect limit), overlay MTU under 1600 (Geneve), a VLAN that needs more than a /24.

**Results**: unchanged.

## 1 Dec 2026: external storage per cluster, every EVS protocol

**Added**
- External storage applies to every cluster (as before) or to each cluster on its own (set in Environments and clusters, Advanced: share of
  the cluster's workload storage, and its own service and protocol).
- Services and protocols EVS supports: FSx for NetApp ONTAP (NFS v3, NFS v4.1, iSCSI, NVMe/TCP), FSx for OpenZFS (NFS) and Everpure Cloud
  Dedicated (iSCSI, VMFS). Results, the storage panel and host-based notes give external TiB per service and protocol and per cluster.
- Checks: a diskless management domain whose principal datastore isn't NFS v3 (the VCF Installer deploys only onto NFS v3; other protocols
  need Broadcom's Converge workflow), NVMe/TCP's second-generation file system, Everpure and FSx for OpenZFS notes.

**Fixed**
- An r7i cluster in an environment of hosts with local NVMe now keeps all its storage external (it was sized on the environment's default host).

**Results**: unchanged for every locked case (global external storage sizes as before).

## 1 Dec 2026: VCF fleet design

**Added**
- **VCF fleet design card.** Environment 1 holds the first instance of fleet 1. Environments 2 and up are, by default, workload domains of the
  instance before them; each can instead be an additional instance in the same fleet or a new fleet (default and per environment, in Advanced).
  A workload-domain environment has no management cluster: its vCenter (sized by its hosts and VMs) and NSX Manager (dedicated 3-node by default,
  or one shared per instance) run in the owning instance's management domain.
- **Auto deployment profile** (the new default): each instance gets HA Small (up to 100 hosts and 1,000 VMs), HA Medium (up to 128 hosts and 4,000
  VMs) or HA Large, from the limits of each profile's vCenter and NSX Manager. A chosen profile is kept.
- **Log Management** (on by default): upsizes the VCF Management Services workers to Large and adds 500 GB per replica (3 on HA, 1 on Simple).
  **VCF Automation** (off by default): its nodes come out of the profile totals when off.
- **NSX Edges**: 1 to 10 active/standby pairs per environment (the VPC Route Server full-mesh limit), Auto (Large, AWS's recommendation; Extra
  Large above about 10 Gbps or for VPN with L7 at several Gbps) or a set size, per environment in Advanced. Every pair counts in Cluster-1.
- **HCX** add-on back on the page (Cloud Manager, Interconnect, Network Extension in each management domain).
- Topology: fleet managers, instances and workload domains are told apart (solid frame and fleet colour for management domains, dashed for
  workload domains, linked to their management domain); a tile counts fleets, instances and workload domains; a management load table per
  environment; checks for the fleet design, Edges and cross-VPC workload domains.
- A disclaimer on the page, in the report (cover and end) and in Excel.

**Fixed**
- r7i host card: 3.2 GHz all-core turbo (3.8 GHz maximum), not 3.8 GHz all-core.

**Results** at the new defaults on the locked cases (hosts / environments, before → now). Fewer hosts come from workload-domain environments
needing no management cluster; Edges (16 vCPU and 64 GB per environment) and the workload domains' vCenter and NSX Manager add some back.

| Case | Before | Now |
|---|---|---|
| vc01 | 19 / 1 | 19 / 1 |
| vc02 | 217 / 7 | 191 / 6 |
| vc03 | 48 / 2 | 44 / 2 |
| vc04 | 8 / 1 | 8 / 1 |
| vc05 | 72 / 3 | 62 / 2 |
| all five, i7i.metal-24xl | 352 / 11 | 304 / 10 |
| all five, i4i.metal | 256 / 8 | 224 / 7 |
| all five, i7i.metal-48xl | 174 / 6 | 148 / 5 |
| all five, shared management | 310 / 10 | 302 / 10 |
| all five, Simple profile | 341 / 11 | 303 / 10 |
| all five, 8 hosts per environment | 512 / 64 (incomplete) | flagged: environment 1's management cluster would have to run 42 workload domains |

Sizings saved before this change keep their numbers: they load with every environment an instance, the profile and VCF Automation as saved,
no Log Management and no Edges.

## Unreleased: the rebuild (branch `evs-rebuild`, 1 Dec 2026)

The page is rebuilt on the VMware Cloud on AWS Advanced Sizer's engine, with EVS limits. The page before the rebuild is kept
in `engine/baseline/evs-legacy.html`, and its results on five sanitized RVTools exports are locked in
`engine/fixtures/_rvtools/golden-evs/` (20 cases), so every difference below is measured, not estimated.

**Added**
- Everything the VMC sizer has: host-based sizing (hosts to VMs), per-group Peak CPU / Peak RAM, Place in and Protect to,
  Advanced settings (region per environment, host type and hosts per cluster), capacity breakdown, topology diagram,
  ranked recommendation across host types and storage, Word and PDF report.
- Host types can be mixed: any cluster can use any EVS host type.
- VCF licensed cores tile, in Excel and in the report (16 cores minimum per CPU).
- r7i hosts show as diskless on the host card and rank with FSx for NetApp ONTAP only.
- Checks for the EVS service quotas, diskless hosts, memory tiering on VCF 9.x, and why the sizing needs more than one environment.

**Changed (results): new defaults, VCF and industry best practice**

| Setting | Before | Now |
|---|---|---|
| CPU ratio | 3 vCPU per physical core | 4 vCPU per physical core (allocated vCPU, hyper-threads not counted) |
| Host memory | 8% reserve | 56.3 GiB per host for ESX and vSAN ESA, no extra reserve |
| vSAN ESA overhead | not counted | 23.1% of raw capacity (metadata and log-structured filesystem) |
| Free space | 25% slack | 10% operations reserve; the spare host's drives are the rebuild reserve |
| CPU performance | every host type 1.00 | i7i 1.23 (AWS's published figure), i4i and r7i 1.00 |
| Hosts per environment | 32, no hard limit in the field | 32, the EVS maximum |

**Results** at the new defaults on the 20 locked cases (hosts / environments, before → now):

| Case | Before | Now | VCF licensed cores |
|---|---|---|---|
| vc01 | 20 / 1 | 19 / 1 | 960 → 912 |
| vc02 | 232 / 8 | 217 / 7 | 11,136 → 10,416 |
| vc03 | 50 / 2 | 48 / 2 | 2,400 → 2,304 |
| vc04 | 8 / 1 | 8 / 1 | unchanged |
| vc05 | 72 / 3 | 72 / 3 | unchanged |
| all five, i7i.metal-24xl | 372 / 12 | 352 / 11 | 17,856 → 16,896 |
| all five, i4i.metal | 279 / 9 | 256 / 8 | 17,856 → 16,384 |
| all five, i7i.metal-48xl | 186 / 6 | 174 / 6 | 17,856 → 16,704 |
| all five, r7i.metal-24xl | 372 / 12 | 352 / 11 | 17,856 → 16,896 |
| all five, Simple profile | 352 / 11 | 341 / 11 | 16,896 → 16,368 |
| all five, shared management | 330 / 11 | 310 / 10 | 15,840 → 14,880 |
| all five, FSxN 60% | 372 / 12 | 352 / 11 | 17,856 → 16,896 |

Before, most of these cases were CPU-bound at 3:1. At 4:1, with i7i at 1.23, every case is memory-bound, so the CPU change is
what lowers the counts. The memory figure is close to the old one (56.3 GiB per host against 8% of an i7i.metal-24xl's 768 GiB,
61 GiB). The tiering case isn't listed: tiering is now picked per cluster, so it isn't the same design.

**Changed (results): saved sizings from before the rebuild**

A sizing copied from the old page (*Copy settings*) loads with the old method: its own policy values and every host type at
CPU performance 1.00. 15 of the 20 locked cases give the same hosts, environments, clusters and licensed cores. Five differ:

| Case | Before | Now | Why |
|---|---|---|---|
| vc02, 8-host clusters, 2 workload clusters | 384 hosts | 371 | The old "workload clusters per environment" was a minimum that grew; today's setting is a maximum, so an old value loads as Auto |
| vc03, same settings | 84 hosts | 78 | as above |
| vc04, same settings | 12 hosts, 3 clusters | 9 hosts, 2 clusters | as above: the old minimum of two workload clusters no longer applies |
| all five, shared management | 330 hosts / 11 environments | 320 / 10 | Environments are filled to 32 hosts instead of spreading the workload evenly over them |
| all five, 8 hosts per environment | 640 hosts | 512 | Both need more than 64 environments; the result is flagged incomplete in both |

**Changed**
- "Instances" are called EVS environments; management and add-on wording follows VCF 9 (fleet and instance).
- Memory tiering is picked per cluster (an old save that had tiering on tiers every cluster).
- Clusters per environment is a maximum (Auto fills each cluster to Max hosts per cluster).

**Docs**
- This folder: README, user guide, architecture and this change log.

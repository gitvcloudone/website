# User guide: VMware Cloud on AWS Advanced Designer

This guide walks through the sizer card by card. The left column holds the inputs; the right column shows the results and
updates as you type. On a phone the results follow the inputs, and wide tables scroll sideways inside their card.

<img src="images/40-phone.png" alt="The sizer on a phone" width="300">

- [1. Before you start](#1-before-you-start)
- [2. Project](#2-project)
- [3. Workload (workload-based sizing)](#3-workload-workload-based-sizing)
- [4. Average VM size and Hosts (host-based sizing)](#4-average-vm-size-and-hosts-host-based-sizing)
- [5. Sizing policy](#5-sizing-policy)
- [6. Host type](#6-host-type)
- [7. SDDC design and stretched clusters](#7-sddc-design-and-stretched-clusters)
- [8. Add-on services](#8-add-on-services)
- [9. Storage](#9-storage)
- [10. Memory tiering](#10-memory-tiering)
- [11. Reading the results](#11-reading-the-results)
- [12. Exports and reports](#12-exports-and-reports)
- [13. Saving, sharing and starting over](#13-saving-sharing-and-starting-over)
- [14. Common questions](#14-common-questions)

## 1. Before you start

**What you need**

- For workload-based sizing: one or more RVTools exports (`.xlsx` or `.xlsm`, made with *Export all to Excel*), or the totals
  you want to size (VMs, vCPU, vRAM, storage).
- For host-based sizing: the host type, how many hosts per cluster, and a typical VM size.

**Privacy.** Files are read in your browser with a copy of SheetJS served from this site. Nothing is uploaded, and there's no
server-side storage. The current sizing is kept in this browser's local storage so it's still there when you come back.

**Units.** RAM and storage are in binary units (GiB, TiB) unless a label says GB. Drive sizes are as published (decimal TB).

## 2. Project

![Project card](images/02-project.png)

| Field | What it does |
|---|---|
| Customer | Name used in the export file names and report title. |
| AWS region | Only regions where VMC is offered, grouped by geography. The region drives region-specific checks: whether i7i is offered there, whether stretched clusters are supported (not in US West (N. California)), and whether the region needs opting in. |
| Size by | **Workload** (VMs → hosts) or **Hosts** (hosts → VMs). The two modes share every other setting. |
| Notes | Free text carried into the Excel export and the report. |
| Start new sizing | Click twice to clear the workload, files and every setting. |

## 3. Workload (workload-based sizing)

![Workload card with one RVTools export](images/03-workload.png)

**Import RVTools.** Drop one or more exports on the box, or click it to choose files. Each file shows its vCenter, VM count and
status. Untick a file to leave it out; *Remove* drops it.

**Scope.** These apply to every file:

| Option | Default | Effect |
|---|---|---|
| Include powered-off VMs | On | Powered-off VMs are sized like running ones. |
| Count templates (storage only) | On | Templates add their storage but no CPU or RAM. |
| Group by | vCenter (file) | One workload group per vCenter, or one per vSphere cluster. |
| Exclude vCLS agent VMs | On | Drops vSphere Cluster Services agent VMs. |
| Exclude VMs whose name matches | Empty | Comma-separated patterns, `*` = any characters, not case-sensitive (`test-*`, `*-old`, `APP01`). The line below shows how many each pattern removed. |

Duplicate VMs across files (same VM UUID) are counted once. If a VM has no guest partition data, its used storage is estimated
from its group's used-to-allocated ratio.

**Workload groups.** Each group row shows VMs, vCPU, vRAM GiB, guest-used TiB, allocated TiB and templates. You can type over any
cell (it turns amber), untick a group, or add a manual group with your own totals. Under each group:

| Option | What it does |
|---|---|
| Place in | *Auto*, *Own clusters* (the group gets clusters to itself), or a specific SDDC. |
| Protect to | An SDDC that holds this group's VMware Live Recovery replicas. |
| Recovery | *Storage only* (replica storage in the target SDDC) or *Full failover* (also its CPU and RAM). |
| Peak CPU % / Peak RAM % | Size this group on measured peaks instead of the ratios: cores = vCPU × peak % ÷ 80%; RAM = vRAM × peak %. Use peaks from a monitoring tool, not the RVTools snapshot. |
| Always run stretched | Shown when stretched clusters are on: the group always gets stretched clusters, wherever it's placed. |

*RVTools snapshot* shows point-in-time CPU and memory use from the export for reference only; it doesn't change the sizing.
*Place by vCenter* sets *Place in* for every group from one vCenter (one SDDC per vCenter is a common migration layout).
*Current estate* summarises the source hosts from the vHost sheet.

## 4. Average VM size and Hosts (host-based sizing)

Choose **Hosts** under *Size by*. The Workload card is replaced by two cards.

![Project card in host-based mode](images/30-host-project.png)

**Average VM size.** vCPU, RAM and storage per VM, each with a box (any exact value) and a slider (common sizes). The defaults are
4 vCPU, 8 GiB and 200 GiB. The limits follow the host type: up to a host's physical cores, its RAM, and the most usable vSAN one
host gives in this design. A value above a limit is lowered to it, and the hint says so.

![Average VM size card](images/31-host-average-vm.png)

**Hosts.** Hosts per cluster in each SDDC, Cluster-1 first. Add clusters with *+ Cluster* (a new cluster starts with the last
cluster's hosts) and remove them with ×; add or remove SDDCs. Clusters hold 1–16 hosts; stretched clusters need an even number. A value outside the limits is corrected and the
result says what changed.

![Hosts card](images/32-host-hosts.png)

Everything else (sizing policy, SDDC design, add-ons, storage, tiering) works the same as in workload-based sizing, and the VMs
that fit are what's left after Cluster-1's management load and all overheads.

## 5. Sizing policy

![Sizing policy card](images/04-sizing-policy.png)

The defaults are the Broadcom VMware Cloud Sizer's method, checked against its reports, and every field can be changed. The line
under the fields names the set in use: *Broadcom VMware Cloud Sizer method*, *VDI sizing policy*, *This sizer's method before Dec
2026* (sizings saved before then), or *Custom sizing policy*.

| Field | Default | Meaning |
|---|---|---|
| CPU ratio (vCPU : physical core) | 4 | vCPU per physical core before hyper-threading and headroom. |
| CPU utilization (%) | 30 | Share of each vCPU that's busy: cores = vCPU × utilization ÷ CPU ratio. A group's Peak CPU % replaces it. |
| Target RAM ratio (vRAM : host RAM) | 1.25 | Memory overcommit. 1 = none. Not applied on memory-tiered clusters. |
| Memory utilization (%) | 100 | Share of vRAM to size on. A group's Peak RAM % replaces it. |
| Host memory reserve (%) | 0 | Host RAM held back before sizing. |
| Memory fill target (%) | 100 | How full usable RAM may get. |
| VM memory overhead (%) | 0 | Added to each VM's vRAM (Broadcom counts it in the host memory overhead). |
| Growth over contract term (%) | 0 | Added to vCPU, vRAM, storage and VM count. |
| Hyper-threading weight (%) | 25 | Extra CPU capacity credited for hyper-threads. |
| CPU headroom (%) | 15 | CPU capacity kept free. |
| Host memory overhead, ESA / OSA (GiB per host) | 56.3 / 78.9 | ESXi and vSAN memory on every host, the reserved one too. |
| HA admission control (hosts reserved) | 1 host | One host per cluster (per AZ when stretched) held back: its cores after headroom and all its memory. *None* relies on VMC's auto-remediation. |
| Max VMs per host | 200 | 0 = no limit. |
| SDDC appliance vCPU per core | 1 | The appliances are fully reserved. 0 = at the CPU ratio. |

Under Storage: **vSAN overhead, ESA / OSA (% of raw)**, 23.1 / 9.7, comes off raw capacity before the free-space reserve. The ESA
figure matches Broadcom's documented ESA overheads (about 10% metadata + 13% log-structured filesystem). **Mgmt storage per SDDC**
is 5.92 TiB, which consumes the 7.1 TiB Broadcom's sizer shows for the appliances.

With the defaults, each host gives cores × 1.25 × 0.85 × 4 = 4.25 vCPU per physical core, and each vCPU counts at 30%.

- **VDI desktops** sets the policy fitted to the Broadcom VMC Sizer's VDI results (all five measured cases exact): 4.8 vCPU per
  core at full vCPU (100%), no memory overcommit, 90% memory fill, no host reserved for HA.
- Sizings saved before Dec 2026 load with the values they were sized with, so their numbers don't change.
- **Reset to defaults** puts every policy field back.

## 6. Host type

![Host type card](images/05-host-type.png)

| Host | Cores | RAM | vSAN drives | Platform | CPU performance | Notes |
|---|---|---|---|---|---|---|
| i4i.metal | 64 | 1,024 GiB | 8 × 3.75 TB | 3rd-gen Xeon (Ice Lake), DDR4 | 1.00 (baseline) | Previous generation. |
| i7i.metal-24xl | 48 | 768 GiB | 6 × 3.75 TB | 5th-gen Xeon (Emerald Rapids), DDR5 | 1.23 | Default. Not offered in every region. |
| i7ie.metal-24xl | 48 | 768 GiB | 8 × 7.5 TB | 5th-gen Xeon (Emerald Rapids), DDR5 | 1.23 | Not offered on VMC yet: EC2 specification, estimate only (marked \*). |

All hosts in a cluster use one type. The results compare the same workload on every type (section 11).

**CPU performance** is set on each host card, for that host type only. It's how much work one core does compared with an i4i
core: 1.23 for i7i is AWS's figure ("23% improved compute performance" over I4i). The workload then runs at the CPU ratio × that
factor in vCPU per core: 4 × 1.23 = 4.92 on i7i. It applies to the workload only (groups sized on peak CPU % too); SDDC appliances,
CPU headroom and HA admission control stay in physical cores, and the large-VM check stays on threads. Set it to 1.00 to count
cores as the Broadcom VMware Cloud Sizer does; *reset* puts the published value back. DDR5 memory is faster but holds the same GiB,
so memory sizing doesn't change.

## 7. SDDC design and stretched clusters

![SDDC design card](images/06-sddc-design.png)

| Field | Default | Meaning |
|---|---|---|
| Advanced: set each SDDC and cluster | Off | Off: every SDDC is single AZ, in the project region, on the Host type card's host. On: lists every SDDC and cluster to set one by one, including stretched SDDCs (see *Advanced* below). |
| SDDC appliance size | Auto | Medium (34 vCPU, 116 GB) or Large (68 vCPU, 240 GB) vCenter, NSX Manager and Edge appliances. Auto picks Large above 30 hosts or 3,000 VMs. |
| SDDCs | Auto | Fewest SDDCs, or a fixed number to split the estate on purpose. |
| Cluster-1 | Management + workloads | Or *Management only*, with its own host count (*Management cluster hosts*, default 4). |
| Clusters per SDDC | Auto | Auto fills clusters to the maximum in order; a number spreads hosts evenly over that many clusters. |
| Max hosts per cluster | 16 | Lower it to keep clusters smaller. |

The grey box lists the appliance sizes, Cluster-1 minimums and the management CIDR ranges (/23, /20, /16) the result picks from.

**Advanced.** Tick *Advanced: set each SDDC and cluster* to list every SDDC and cluster of the sizing. Each setting starts at the
choice made above it and follows it until you change it in the list; changed settings are highlighted, and *Reset all* clears them.

- **Per SDDC:** its AWS region (*Project region* by default) and its type (stretched or single AZ). An SDDC in another region takes
  only the groups placed in it with *Place in* or *Protect to*: workload never moves to another region on its own. Each region's
  rules apply: where i7i isn't offered (Hong Kong) its clusters default to i4i; where stretched clusters aren't offered
  (N. California) it's single AZ; opt-in regions are noted. An SDDC in another region with nothing placed in it is flagged.
- **Per cluster:** its host type (*Default* = the Host type card's), whether it's stretched (in a stretched SDDC), and the hosts of a
  stretched cluster. Each cluster is sized on its own host, with that host's CPU performance; the workload after it re-sizes, so
  cluster and SDDC counts can change. The results show the mix ("247 × i7i.metal-24xl + 16 × i4i.metal").
- Choices follow cluster numbers: if a change renumbers the clusters, a choice stays on its number, and one for a cluster that no
  longer exists is kept and listed in the checks. Each row shows the workload it runs.
- **Hosts per cluster:** leave on Auto, or set it. A single-AZ cluster takes 2–16 hosts (up to *Max hosts per cluster*), a stretched
  cluster an even 2–16. The set number is the cluster's size; workload that doesn't fit moves to the next cluster, so clusters and
  SDDCs re-size. A number below VMC's minimum (3 for Cluster-1 with Large appliances or for a single-AZ cluster in a stretched SDDC)
  or below what Cluster-1's management load needs is raised, and the checks say so.
- Every SDDC is labelled with its region (the project region unless set here) in the results, diagram, report and Excel.
- In host-based sizing the list works the same way; host counts come from the layout, and each cluster's VMs are worked out on its
  own host type. Region, host mix and the region notes show as in workload sizing.
- Turning Advanced off sizes on the choices above again (every SDDC single AZ) and keeps the list's settings. The Recommendation card still compares every
  host type with all clusters on that type.

**Stretched clusters.** Turn on *Advanced* and set an SDDC's type to *Stretched*; every SDDC starts as single AZ. (Saved sizings
that used the old *Use stretched clusters* checkbox open with Advanced on and SDDC 1 stretched, so they size as before.) In a
stretched SDDC:

- Cluster-1 is always stretched. Tick other clusters to stretch them too.
- A stretched cluster holds the full workload in each AZ, up to 16 hosts (8 per AZ). Its host count can be left on Auto or set
  (an even number, 2–16).
- Unticked clusters run in one AZ and need 3–16 hosts.
- Stretched SDDCs use vSAN OSA; single-AZ SDDCs use vSAN ESA.
- Each row shows what stretching that cluster costs in hosts.

![Stretched cluster picks](images/20-sddc-design-stretched.png)

## 8. Add-on services

![Add-on services card](images/07-add-ons.png)

Add-on appliances run in Cluster-1 of every SDDC, and the table under the card shows the total management load.

| Add-on | Sizing |
|---|---|
| HCX | Cloud Manager (default, MON scale-up or large migration size), one Interconnect, and Network Extension appliances (HA doubles them). |
| VMware Live Recovery | SRM (light below 1,000 protected VMs, standard above), a vSphere Replication appliance, and one replication server per extra 400 VMs. Groups with *Protect to* set the protected VM count. |
| Distributed IDS/IPS | 2 GB of RAM per host. Its CPU use comes out of the headroom the CPU ratio leaves; lower the ratio for heavy inspection. |
| Multi-Edge SDDC | Extra Large NSX Edge pairs (8 vCPU, 32 GB each). Requires Large appliances. |

## 9. Storage

![Storage card](images/08-storage.png)

| Field | Default | Meaning |
|---|---|---|
| Size storage on | Guest used | A slider from guest used (space used inside the VMs) to allocated (provisioned disk size), in 5% steps. Workload-based sizing only. |
| Space efficiency ratio | 1.25 | vSAN compression. VMC i4i and i7i don't deduplicate. |
| Free-space reserve (%) | 20 | Raw vSAN kept free. Below 20%, clusters may pass 80% full, where Elastic DRS adds hosts. |
| Mgmt storage per SDDC (TiB) | 10.1 | vSAN used by the management appliances. |
| External NFS storage (FSx for NetApp ONTAP) | Off | Moves a share of workload storage (slider) off vSAN. Only helps when a design is limited by storage. |

The panel under the card shows the storage needed, the vSAN policy each cluster gets, and (when storage limits the design) the
FSxN share that would stop storage being the limit.

## 10. Memory tiering

![Memory tiering card with Cluster-2 picked](images/09-memory-tiering.png)

Memory tiering (NVMe used as a second memory tier) **isn't available on VMC yet**. The sizer estimates it with the on-premises
vSphere limits so you can see the effect.

| Field | Default | Meaning |
|---|---|---|
| Use memory tiering | Off | Turns it on; then pick the clusters to tier in each SDDC. |
| Tier devices per host | 1 NVMe drive | Or 2 drives, mirrored. The drives leave vSAN. |
| Tier ratio (% of DRAM) | 100 | Tier size, 25–400% of DRAM, at most 4 TB and one drive's capacity. |
| Workload active memory (% of vRAM) | 20 | Checked against the guidance to keep active memory under about 50% of DRAM. |

Tiered clusters don't overcommit memory: the RAM ratio applies to the other clusters only.

## 11. Reading the results

### Results (workload-based)

![Results card](images/11-results.png)

- **VMC hosts**: the total, with the host type.
- **Limited by**: what decides the host count of most workload clusters: CPU, RAM, Storage or the minimum hosts.
- **SDDCs, Clusters, Appliances**: the layout. *⚠ check* on SDDCs means the result goes past a value you set (hover for why).
- The bars show how many hosts CPU, RAM and storage each need on their own; the longest (highlighted) one is the limit.

### Results (host-based)

![Host-based results](images/33-host-results.png)

- **VMs that fit**: average VMs that fit on the hosts you set, after Cluster-1's management load and every overhead (the line
  under the tiles lists what was taken off). With growth set, it also shows how many fit today.
- **Limited by**: the resource that runs out first. The bars show how many VMs CPU, RAM and storage would each allow alone.

In host-based mode the capacity breakdown (next section) shows the limiting resource full or nearly full, and what's spare in
the other two:

![Host-based capacity breakdown](images/34-host-breakdown.png)

### Capacity breakdown

![Capacity breakdown](images/12-capacity-breakdown.png)

Where each resource goes, across all clusters. Each bar, left to right:

| Segment | CPU | RAM | Storage |
|---|---|---|---|
| Overheads (dark grey) | – | System overheads (host memory overhead on every host) | vSAN overheads |
| Headroom and slack (hatched) | CPU headroom | Host reserve and fill target | Slack (free-space reserve) |
| HA admission control (teal) | The reserved hosts' cores after headroom | The reserved hosts' memory | – |
| vSAN policy copies (grey) | – | – | Extra copies the vSAN policy keeps, including a stretched cluster's other-AZ mirror |
| SDDC appliances (orange) | SDDC appliances and add-ons | same | same |
| Workload (blue) | Your VMs | same | same |
| Free | Room left | same | same |

Each label gives the percentage and the amount (cores, GiB or TiB), and each resource shows its total. Units: CPU in cores
weighted for hyper-threading (cores × 1.25), RAM in host GiB, storage in raw vSAN TiB. Stretched clusters count CPU and RAM per AZ.

**Per cluster** repeats the bars for every cluster. The text under each bar is management + workload as a share of what's left
after headroom (and, for storage, the policy copies), e.g. *91% · 10,891 of 12,000 GiB*.

With memory tiering, the NVMe tier is outlined with a dashed line at the end of the RAM bar:

![Capacity breakdown with a tiered cluster](images/19-breakdown-tiered.png)

### Topology

![Topology diagram](images/13-topology.png)

One box per SDDC with its clusters, host counts, what runs there and small stacked bars for CPU, RAM and vSAN; the percentage under each bar is the same as in the Capacity breakdown's per-cluster table. Stretched
clusters show both AZs. Click a cluster to jump to its row in the table, or *Expand* to zoom and pan. *Download SVG* and
*Download PNG* save the diagram.

![Topology with a stretched Cluster-1](images/21-topology-stretched.png)

### SDDCs and clusters

![SDDCs and clusters table](images/14-sddcs-clusters.png)

Each SDDC (type, appliance size, management CIDR) and each cluster: hosts (per AZ when stretched), cores, RAM, vSAN usable,
what limits it, and its vSAN policy. The line under each cluster shows its load and the groups it runs. In host-based mode the
table shows VMs per cluster and CPU, RAM and vSAN use:

![Host-based SDDCs and clusters](images/35-host-sddcs-clusters.png)

### Capacity and utilisation

![Capacity and utilisation](images/15-capacity-utilisation.png)

Total demand (with management, growth and DR replicas), physical cores, vCPU per core, RAM demand against physical RAM, vSAN
used against usable, and FSxN capacity.

### Large VMs

Shown when some VMs need more than one host gives: more vCPU than a host's threads or more RAM than it can give one VM (won't
fit), or more vCPU than physical cores (relies on hyper-threads).

### Same workload on each host type, and the Recommendation

![Same workload on each host type](images/16-host-types.png)

![Recommendation](images/17-recommendation.png)

The recommendation sizes every host type with vSAN only and with FSxN, each with its CPU performance, and ranks them newest
platform first (among the host types the chosen region offers), then fewest hosts. A previous-generation host with more cores and
memory per host isn't the better design just because it needs fewer hosts, so i7i is recommended wherever the region offers it and
i4i is listed as the alternative; where i7i isn't offered (Hong Kong), i4i is recommended and the table says why. Host types not
yet on VMC are listed but never recommended. VMC is priced per host and prices aren't public, so compare the options on price.

### Checks

![Checks](images/18-checks.png)

Warnings (amber or red) and notes (grey): VMC limits, choices that couldn't be honoured and why, stretched-cluster SLA notes,
region-specific checks, and what the sizing assumes.

## 12. Exports and reports

At the bottom of the results:

| Button | Output |
|---|---|
| Export to Excel | Workload-based: *Summary*, *SDDCs & clusters*, *Workload*, *Management load*, *Large VMs* (when any), *Host comparison*, *Recommendation*, *Inputs*. Host-based: *Summary*, *SDDCs & clusters*, *Inputs*. |
| Report (Word) | A `.docx` report: executive summary, workload, sizing assumptions, recommended configuration with the topology diagram, resource demand and the deciding factor with the "limited by" chart, the capacity breakdown chart (totals and per cluster) with Broadcom-style *Total resources and usage* tables (consumed: workloads and SDDC appliances; reserved: headroom, HA admission control, system overheads, slack, vSAN overheads; free; total, for cores, memory and storage), options compared, management and add-ons, checks and sources. The host-based report is shorter but has the same three pictures. Pictures are always in the light colours, whatever theme the page is in. |
| Report (PDF) | The same report, with the pictures as sharp vector graphics, in your browser's print dialog: choose *Save as PDF*. The topology is one figure per SDDC (a very large SDDC continues in a second figure), so no figure breaks across pages. |

Every page of the report has a header with the vCloudOne wordmark and "Created with VMware Cloud on AWS Advanced Designer on
vCloudOne.com", and a footer with the customer, the report name and "Page X of Y". In the PDF these need Chrome or Edge.

The diagram downloads (SVG, PNG) are on the Topology card.

## 13. Saving, sharing and starting over

![Settings card](images/10-settings.png)

- The sizing is saved in this browser as you work and restored when you return. RVTools groups come back as totals (the files
  themselves aren't kept).
- **Copy settings** copies the whole sizing as text (JSON) to send to someone or keep.
- **Load settings** takes that text back, including settings saved by older versions of the sizer.
- **Start new sizing** (here and in the Project card) clears everything after a second click.

## 14. Common questions

**Why doesn't my host count match the Broadcom VMC Sizer exactly?** The defaults use its published assumptions, but it doesn't
publish every formula (for example how it combines hyper-threading and headroom). Expect close, not identical, results, and use
the official sizer for a quote.

**Why does Cluster-1 have 16 hosts (8 | 8) when stretched?** With Cluster-1 set to *Management + workloads*, a stretched Cluster-1
is a workload cluster too and fills to the maximum. Set its hosts in the stretched-cluster list, or set Cluster-1 to
*Management only*.

**Why is one host per cluster reserved?** That's HA admission control, as in Broadcom's sizer: the cluster keeps a host's worth
of capacity free for a host failure. Set *HA admission control* to *None* to rely on VMC's auto-remediation instead (fewer hosts).

**Why did FSxN not reduce the host count?** FSxN only helps when storage is the limit. The recommendation marks such options
*no gain*.

**Is memory tiering real on VMC?** Not yet. Results with tiering are marked \* and are estimates.

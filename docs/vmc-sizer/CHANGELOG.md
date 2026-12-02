# Change log: VMware Cloud on AWS Advanced Designer

Every change to the sizer (`vmc-sizing/`), newest first. Each entry says whether **results** (host counts, VMs that fit) move.
Dates are when the change went live on vcloudone.com.

How to add an entry: under the date, one line per change in plain language, grouped as **Added**, **Changed**, **Fixed** or
**Docs**, and a **Results** line. Give before and after numbers when results move.

## 2 Dec 2026: newer RVTools exports replace older ones

**Fixed**
- Adding a newer RVTools export of a vCenter that was already loaded didn't change the sizing: every VM in the new file counted as a
  duplicate of the old one. The newer file now replaces the older one, and the file list says so ("replaces …, same vCenter").
- After a reload or Load settings, a newer export of the same vCenter was added beside the restored group, counting that workload twice.
  It now updates the restored group, keeping its settings (Place in, Protect to and the rest) and any values typed over.

**Results**: unchanged for every saved sizing. Re-uploading a newer export now sizes as that export on its own.

## 2 Dec 2026: stretched clusters

**Fixed**
- Setting an SDDC to Stretched could stretch every cluster. Until 29 Nov every new workload group had **Always run stretched** ticked,
  and designs saved back then kept those ticks, so each group took stretched clusters of its own. Ticks are now cleared when a design saved
  with stretching off is opened, and when stretching is first turned on (the tick is hidden while stretching is off). Workload starts on
  single-AZ clusters and you choose what runs stretched.

**Results**: unchanged for every saved design: a design saved with stretched clusters on keeps its ticks. A design open in the browser with
the old ticks sizes with only Cluster-1 stretched once Stretched is turned off and on again.

## 1 Dec 2026: sizing policies

**Added**
- The Sizing policy card has a **Policy** choice matching Broadcom VMware Cloud Sizer's workload types: General Purpose (the default,
  Broadcom's method), Databases - Oracle and Databases - Microsoft SQL Server (the same values, as in Broadcom's sizer, which differs only in
  I/O profile), VDI - Full Clone and VDI - Instant Clone (the VDI values fitted to Broadcom's results). The VDI desktops button is gone.
- **Your policies**: Save as policy, Delete, Export and Import; shared with the other vCloudOne designers in this browser.

**Results**: unchanged.

## 1 Dec 2026: average VM size

**Fixed**
- The three average VM boxes were blank on a new host-based sizing (before any cluster was added); they now show their values
  (4 vCPU, 8 GiB RAM, 200 GiB storage, Broadcom VMware Cloud Sizer's defaults) and the sliders match.

**Results**: unchanged. (For a few minutes on 1 Dec the default storage was 60 GiB; it's back to 200 GiB to match Broadcom.)

## 1 Dec 2026: download names

**Changed**
- Downloads are named after the designer: `VMC_Advanced_Designer_<customer>_<date>.xlsx`, `VMC_Advanced_Designer_report_…`
  and, for host-based sizing, `VMC_Advanced_Designer_host_based_…` (they were `VMC_sizing_…`).

**Results**: unchanged.

## 1 Dec 2026: renamed VMware Cloud on AWS Advanced Designer

**Changed**
- Renamed **VMware Cloud on AWS Advanced Designer** (it was VMware Cloud on AWS Advanced Sizer): the page, reports, Excel, disclaimer, and the
  site's menus, footer and front page ("VMC Advanced Designer"). The address stays `/vmc-sizing/`, and saved sizings load as before.

**Results**: unchanged.

## 1 Dec 2026

**Added**
- FSx for NetApp ONTAP applies to every cluster (as before) or to each cluster on its own: choose "Each cluster" under Storage and set each
  cluster's share in SDDCs and clusters, Advanced. The storage panel lists FSxN TiB per SDDC and cluster.
- A disclaimer on the page (linked from the header), in the Word and PDF reports (cover and end) and at the top of the Excel summary.

**Results**: unchanged. With FSxN on every cluster, every locked case gives the same numbers; clusters now also carry their FSxN share.

## 30 Nov 2026

**Changed (results)**
- Checked against Broadcom's VMware Cloud Sizer (v5.7.1) on 30 Nov 2026, run at its defaults with vSAN only: 17 workloads on i4i
  and i7i (i7i at Broadcom's 1.00) now give the same hosts and the same cluster split. Locked as a test.
- The 200 VMs per host cap counts every host, the HA admission-control host too, as Broadcom's sizer does: 3,000 small VMs need
  15 hosts with N+1 (was 16); 3,001 need 16. Only clusters the VM cap sizes move, by one host fewer.
- Clusters are balanced across each workload group, Cluster-1 included, larger first (16 + 5 -> 11 + 10; 16 + 14 + 14 -> 15 + 15 + 14).
  Host totals never go up. Sizings with the method from before Dec 2026 keep the old split.

**Results**: the VM cap: one host fewer per cluster it sizes (3,000 VMs of 1 vCPU / 1 GiB on i4i: 16 -> 15). Cluster splits change
in 9 of the 25 locked cases; their host, SDDC, cluster and core totals are all unchanged.

**Fixed**
- The host card's "workload N vCPU per core" (CPU ratio × performance) now follows the CPU ratio; it kept the value from
  when the cards were drawn. Display only: sizing always used the current ratio.

**Changed**
- Host-based average VM: the vCPU slider stops inside one socket (NUMA node) in even steps (1, 2, 4, 6, 8, 12 … 24 on i7i, 32 on i4i), then in 8s across both sockets; the box takes any number, and a note says when a VM spans both NUMA nodes. Results unchanged.
- Host-based Hosts card starts empty on a first visit and after *Start new*: only *+ Cluster* (the first cluster is 4 hosts) until there is a cluster; results and exports wait for one. The last cluster can be removed again. Saved sizings keep their layouts.
- Host-based Hosts card: the *Set n clusters × m hosts* row is gone; *+ Cluster* (copies the last cluster's hosts) and × do it.
- The vCPU-per-core figure in results, report and Excel is labelled *allocated vCPU per physical core* and shown next to the CPU
  policy as Broadcom's sizer states it (e.g. 4:1 on the 30% of vCPU in use, × 1.23 on i7i), with a note on why the allocated
  figure is higher. Labels only.
- *Sources and assumptions* is collapsed to its heading: click › to expand. The browser remembers if you leave it open, and the
  report always includes every source.
- *Use stretched clusters* is gone: stretched SDDCs are set in the Advanced list (SDDC type). With Advanced off every SDDC is
  single AZ. Saved sizings with stretched clusters on open with Advanced on and SDDC 1 stretched.
- Every SDDC names its region, the project region included: diagram (on screen and in reports), SDDC tables, figure captions,
  report and Excel. On a narrow diagram the region moves to the line under the SDDC name.
- Host-based sizing: SDDCs in another region record and show it; the hosts tile, report and Excel give the mix by host type and
  each cluster's host type; the checks include the Advanced notes (i4i where i7i isn't offered, no stretched clusters, opt-in,
  settings kept for clusters not in the layout); the Advanced list shows each cluster's layout host count instead of "Auto".
- Diagram: a cluster's own host type moves under its name when a tag (mgmt + wl, DR replica) takes the right side.

- Advanced: a single-AZ cluster's host count can be set (2–16), like a stretched cluster's. Workload past it moves to the next
  cluster; a count below a minimum is raised with a check. Counts for single-AZ and stretched clusters are kept apart, so an old
  stretched count on a cluster that's now single AZ stays unused.

**Results**: unchanged without set counts. Every locked case is identical, and saved sizings with stretched clusters size as before.

**Added**
- **Advanced: set each SDDC and cluster** (SDDC design). A list of every SDDC and cluster where each SDDC can get its own AWS region
  and type, and each cluster its own host type, stretching and (stretched) hosts. Every setting inherits the top-level choice
  (project region, Host type card, Use stretched clusters) until changed; changes are highlighted and *Reset all* clears them.
  Each cluster is sized on its own host type (cores, memory, drives, CPU performance, ESA/OSA overheads) and the rest re-sizes.
  An SDDC in another region takes only groups placed in it; its region's rules apply (i4i where i7i isn't offered, single AZ where
  stretched clusters aren't). Results, diagram, report and Excel show regions and host types; the results give the mix by type.
  The per-SDDC stretched picks moved here from under *Use stretched clusters*.

**Results**: unchanged without Advanced settings (all locked cases identical). Saved sizings with per-SDDC stretched picks open
with Advanced on, so they size as before.

**Added**
- **CPU performance per host type.** Each host card shows its CPU performance relative to i4i.metal (1.00): 1.23 for
  i7i.metal-24xl and i7ie.metal-24xl, AWS's "23% improved compute performance" over I4i. The workload runs at the CPU ratio ×
  that factor in vCPU per core (4.92 on i7i). It's set on the host card for that host type only, not in Sizing policy; 1.00
  counts cores as Broadcom's sizer does. SDDC appliances, headroom and HA admission control stay in physical cores.
- Host cards, the recommendation, the report and Excel show each host type's platform (5th-gen Xeon with DDR5 against
  3rd-gen with DDR4) and its CPU performance.

**Changed**
- **The recommendation picks the current platform generation**: i7i wherever the region offers it, with i4i listed as the
  previous-generation alternative to compare on price; i4i where i7i isn't offered. It used to rank by fewest hosts, which
  favoured i4i for having more cores and memory per host.

**Results**
- CPU-bound i7i sizings need fewer hosts (a CPU-heavy example: 66 → 54 hosts). None of the 25 locked test cases moves: they're
  memory- or storage-bound, and the one CPU-bound case stays at 3 hosts. The Broadcom calibration case is checked with i7i at
  1.00 and still matches Broadcom's report.
- **Reports: one topology figure per SDDC**, so a figure no longer breaks across pages in the PDF; an SDDC with more than 18
  clusters continues in a second figure ("SDDC 1 (continued)"), split between rows of clusters. Each figure is titled with the
  SDDC's hosts, clusters, appliance size, stretched or single AZ, management CIDR and DR replicas. The page's diagram and its
  SVG/PNG downloads stay one picture.
- **Checks for 2-host clusters** (Broadcom, *Entry-level Clusters on VMware Cloud on AWS* and *Feature Brief: Cluster Types and
  Sizes*): HCX on a 2-host Cluster-1 is supported best-effort only; VMware Live Recovery needs 64 MHz of CPU reservation free in
  the primary cluster before activation; Elastic DRS offers only the Baseline policy in 2-host SDDCs and stretched clusters under
  6 hosts.
- **Saved sizings on i7i get 1.23 too** when they load (changed the same day: they first loaded at 1.00). A saved CPU-bound
  sizing on i7i or i7ie can need fewer hosts than when it was saved; memory- and storage-bound ones don't move. A factor set
  by hand on a host card is kept.

**Changed**
- **The default sizing method is the Broadcom VMware Cloud Sizer's**, checked against its reports (v5.7.1). Every value is a
  field you can change. New fields: *CPU utilization* (30%: cores = vCPU × utilization ÷ vCPU per core), *Memory utilization*
  (100%), *Host memory overhead* per host by vSAN type (56.3 GiB ESA, 78.9 GiB OSA; replaces *vSAN memory per host*, 18 GiB),
  *vSAN overhead* as a % of raw before the free-space reserve (23.1% ESA, 9.7% OSA), *Max VMs per host* (200) and *SDDC
  appliance vCPU per core* (1: the appliances are fully reserved).
- **HA admission control reserves one host per cluster** (in each AZ when stretched), with all its memory, as Broadcom's sizer
  does. It replaces *Spare hosts per cluster (N+0)*; *None* keeps relying on VMC's auto-remediation.
- VM memory overhead is 0% (Broadcom counts it in the host memory overhead; it was 3%), and management storage per SDDC is
  5.92 TiB, which consumes the 7.1 TiB Broadcom shows (it was 10.1 TiB).
- Sources: the ESA storage overhead matches Broadcom's documented ESA capacity overheads (global metadata about 10% of raw +
  log-structured filesystem about 13%). The ESA memory overhead comes from Broadcom's sizer (169 GiB on 3 i7i hosts); its
  vSAN docs give only a 128 GB minimum per ESA host. The OSA figures come from Broadcom's sizer on i3en hosts (the same per host
  on 10, 11 and 14 hosts); no Broadcom run on i4i or i7i OSA (stretched) has been checked yet.
- The capacity breakdown uses Broadcom's lines: headroom and slack, system and vSAN overheads, HA admission control, SDDC
  appliances, workload and free. The Word and PDF reports list the new settings.
- *VDI desktops* refitted to Broadcom's VDI results under the new method: 4.8 vCPU per core at full vCPU, no memory
  overcommit, 90% memory fill, no HA host. All five measured cases match exactly (they were within one host).
- A *VMs per host* limit can now decide the host count ("Limited by: VMs per host").
- **Reports** follow Broadcom's layout where it helps compare: the summary starts with "Driven by CPU / MEMORY / STORAGE", gives
  the host's specs and says how many hosts HA admission control reserves; *Resource demand* shows what the sizing uses (cores
  after utilization, host memory, vSAN data) and the formula; *Capacity breakdown* adds *Total resources and usage* tables, in
  total and per cluster, with Broadcom's lines. On the calibration case they match Broadcom's report line by line.

**Results**
- **New sizings give different host counts.** The calibration case (137 VMs, 319 vCPU at 2:1, 752 GiB, 15.4 TiB on i7i) gives
  3 hosts, driven by CPU, with Broadcom's consumed figures (81.85 cores, 717 GiB, 25.59 TiB).
- Locked test cases (five sanitized RVTools exports), before → after:
  vCenter01 11 → 11 · vCenter02 136 → 136 · vCenter03 29 → 29 · vCenter04 2 → 3 · vCenter05 40 → 43 ·
  all five 215 → 217 · all five on i4i 162 → 160 · every SDDC stretched 432 → 488 · SDDC 1 stretched 223 → 234 ·
  with add-ons 216 → 218 · with FSxN 215 → 217 · with memory tiering 215 → 217. With 20% growth, 85% memory fill and 8 hosts
  per cluster: vCenter01 14 → 18 · vCenter02 176 → 213 · vCenter03 37 → 45 · vCenter04 3 → 4 · vCenter05 54 → 67 · all five
  280 → 341. With the conservative preset: vCenter01 15 → 15 · vCenter02 192 → 192 · vCenter03 41 → 41 · vCenter04 3 → 4 ·
  vCenter05 57 → 60 · all five 306 → 308. Most move from CPU-bound to memory-bound: the 30% CPU utilization lowers CPU,
  while the reserved HA host and the larger host memory overhead raise memory.
- **Saved sizings keep their numbers**: settings saved before this change load with the earlier values (100% utilization, 18 GiB,
  no vSAN overhead, no HA host, no VM limit, appliances at the CPU ratio, 3% VM overhead, 10.1 TiB), shown as *This sizer's method
  before Dec 2026*. A test runs every locked case with those values and gets the earlier results exactly.

## 29 Nov 2026

**Added**
- Report branding: every page of the Word and PDF reports has a header with the vCloudOne wordmark and "Created with VMware
  Cloud on AWS Advanced Sizer on vCloudOne.com" (a link to the sizer), and a footer with the customer, the report name and
  "Page X of Y". The cover names vCloudOne.com too. The PDF header and footer need Chrome or Edge; other browsers print the
  cover line only.

**Fixed**
- Browsers could keep an old copy of the report code for a while after an update, so a new report came out without its new
  parts (the charts). `report.js` now loads with a version tag that changes with the file.

**Added**
- The Word and PDF reports now include the topology diagram, the "limited by" chart and the capacity breakdown chart (totals
  and per cluster), in both workload-based and host-based reports, always in the light colours. New report section:
  *Capacity breakdown*.

**Changed**
- The percentage under each cluster's bars in the topology diagram is now the same number as the bar and the Capacity
  breakdown's per-cluster text: management + workload as a share of what's left after headroom, per AZ for stretched clusters.
  Before, it was use against total capacity across both AZs, so a stretched cluster could show "CPU 50%" under a full bar.

**Results**: unchanged (display and report only).

**Fixed**
- Dark mode: the cluster pickers in Memory tiering and the unselected *Size by* button (Workload or Hosts) had black text on
  the dark background, and the hint in the selected *Size by* button was faint. The shared sizer theme gives every button dark
  text in dark mode; these buttons now keep the normal text colour.
- Both themes: the management (orange) and vSAN policy (grey) chart colours, the limiting-resource bar and the NVMe tier
  outline now have at least 3:1 contrast against the bar track. The diagram uses the same colours. Light-mode grey text is a
  little darker (4.5:1 on the tiles), the diagram's AZ-a / AZ-b labels use the main text colour, and the dark-mode "selected"
  label is lighter.
- Greyed-out fields (add-on options while the add-on is off, host-based-only fields) are dimmed to 70% instead of 50%, so
  their labels stay readable.
- A test checks these colours and rules.

**Results**: unchanged (display only).

**Docs**
- Added this documentation: [overview](README.md), [user guide](user-guide.md) with screenshots, [architecture](architecture.md)
  and this change log.

**Added**
- **Capacity breakdown** card in both modes. It shows CPU, RAM and storage as stacked bars, with amounts and percentages. Left
  to right: reserved headroom, vSAN policy copies, management, workload and free. NVMe memory tier is outlined in the RAM bar,
  and a per-cluster section repeats the bars for each cluster. The diagram's cluster boxes use the same stacked bars.
- **Host-based sizing:** *Size by: Workload | Hosts*. Set the hosts per cluster and an average VM size (default 4 vCPU,
  8 GiB, 200 GiB) and get how many VMs fit, limited by CPU, RAM or storage. It uses the same cluster sizing as workload mode,
  and has its own results, diagram, Excel export and report.
- Host-based results say what the VMs that fit are net of: Cluster-1's management load, vSAN memory, VM memory overhead, CPU
  headroom, the vSAN policy and reserve, and spare hosts. Growth is applied to each VM ("n fit today"). i7ie is flagged as an
  estimate.
- **Regions:** pick the AWS region from the 24 regions where VMC is offered (Broadcom's region grid, updated 5 Aug 2026).
  Checks name the region's i7i, stretched-cluster and opt-in facts.
- Header shows the SDDC version the sizer follows (1.26v5) and that everything stays in the browser.
- **Spare hosts per cluster (N+#)**, N+0 by default (VMC's own model with auto-remediation).
- **VDI desktops** button in Sizing policy (4.6 vCPU per core, no memory overcommit, 10% memory overhead, 95% fill). It is
  fitted to the Broadcom VMC Sizer's VDI results: 1,000 / 2,000 / 3,000 / 4,000 two-vCPU desktops give 7 / 13 / 20 / 26 hosts
  here, against 7 / 13 / 19 / 26 there.
- **Stretched clusters picked per SDDC:** Cluster-1 is always stretched; tick other clusters to stretch them and optionally
  set their hosts. Each row shows what stretching that cluster costs in hosts.
- **Recommendation card:** every host type, with vSAN only and with FSxN, ranked by fewest hosts. Also added Word and PDF
  reports, and a Recommendation sheet in Excel.
- Storage basis slider, from guest used to allocated in 5% steps.
- *Start new sizing* in the Project card.

**Changed**
- Renamed to **VMware Cloud on AWS Advanced Sizer**.
- **Default sizing policy is now the Broadcom VMC Sizer's assumptions:** 4 vCPU per core, 25% hyper-threading weight, 15% CPU
  headroom, 18 GiB vSAN memory per host, RAM ratio 1.25, 20% free-space reserve and 1.25 storage efficiency. Settings saved
  before this keep the earlier values.
- With stretched clusters on, only SDDC 1 starts stretched; the other SDDCs start as single AZ.
- With *Management + workloads*, a stretched Cluster-1 is a workload cluster and fills to the maximum hosts per cluster (8 | 8),
  or to its set host count.
- Sizing policy moved before Host type. The host layout got its own Hosts card in host-based mode. *Reset to defaults*
  replaces the two preset buttons.
- Average VM card made compact, with sliders that step through common sizes.

**Fixed**
- Single-AZ SDDCs got only management (2 hosts) when stretched clusters were on. They now get their share of the workload.
- A stretched cluster's vSAN is checked again at its final size, because 6+ hosts add local RAID-1 and hold less.
- The header split into columns when the window was resized.
- Browsers kept an old region list. `regions.js` now loads with a version tag.

**Results**
- **New sizings with the default policy give different host counts** than before 29 Nov, because the defaults changed to the
  Broadcom VMC Sizer's assumptions. Saved settings load with their old values and keep their numbers. The locked test results
  were re-recorded for this change only.
- **Stretched Cluster-1 with Management + workloads** now fills to the maximum hosts per cluster. The locked case with every
  SDDC stretched went from 219 to 223 hosts across all five test exports.
- Every other change on this date left the locked results unchanged.

## 27 Nov 2026

**Changed**
- SheetJS (RVTools reading and Excel writing) is served from this site; the page loads no third-party scripts.

**Results**: unchanged.

## 24 Nov 2026

**Changed**
- Stretched clusters are chosen per SDDC: *Use stretched clusters* replaces the single deployment setting, and each SDDC is
  stretched (vSAN OSA) or single AZ (vSAN ESA). Settings saved with the old *Stretched* setting load with every SDDC stretched.
- New site look (light and dark theme, shared menu and footer).

**Results**: unchanged for single-AZ designs.

## Before 24 Nov 2026

The sizer was the *VMC Sizing* page. This change log starts with the 24 Nov 2026 changes; earlier history is in the git log.

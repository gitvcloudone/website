# User guide: Amazon EVS Advanced Sizer

The page is at <https://vcloudone.com/evs-sizing/>. It works like the [VMware Cloud on AWS sizer](../vmc-sizer/user-guide.md),
so that guide covers the shared cards in more detail. This guide covers what you see on the EVS page and what is different.

## 1. Start

1. **Project:** customer name, AWS Region (the 26 Regions that offer EVS; an opt-in Region shows a note) and notes.
2. **Size by:** *Workload* (VMs to hosts) or *Hosts* (hosts to VMs).
3. **Workload:** drop one or more RVTools exports, or add a manual group with VM, vCPU, vRAM and storage totals. Each group can
   take Peak CPU % and Peak RAM % from monitoring, be placed in a given environment (*Place in*) or be protected to another
   (*Protect to*, sized as vSphere Replication targets).

Files are read in the browser. Nothing is uploaded. The sizing is saved in the browser until you choose *Start new sizing*.

## 2. Sizing policy

The defaults follow VCF and industry best practice. The line under the card names the policy in use: *VCF best-practice policy*,
*VDI sizing policy*, *This sizer's method before Dec 2026* (an old saved sizing) or *Custom sizing policy*.

| Field | Default | What it does |
|---|---|---|
| CPU ratio | 4 | Allocated vCPU per physical core, hyper-threads not counted. Use 1 to 2 for critical databases. |
| CPU utilization | 100% | Share of each vCPU to size on. Lower it only with measured data. |
| Target RAM ratio | 1 | No memory overcommit. |
| Host memory overhead | 56.3 GiB | Host RAM taken by ESX and vSAN ESA on every host. |
| Memory fill target | 90% | How full host memory may get. |
| VM memory overhead | 3% | Per-VM overhead on top of vRAM. |
| Spare hosts per cluster | 1 (N+1) | Capacity held back for vSphere HA. On EVS you replace failed hosts yourself. |
| VCF management vCPU per core | 0 | 0 counts management at the workload ratio; 1 reserves a core per management vCPU. |

*VDI desktops* applies the VDI preset (4.8:1 at full vCPU, no memory overcommit, no HA host). *Reset to defaults* returns to
best practice.

## 3. Host type

Five EVS host types, each with its CPU performance factor (i7i 1.23 against i4i, from AWS; r7i 1.00 because AWS publishes no
compute figure for it). The factor can be changed on the card.

- **i4i.metal, i7i.metal-24xl, i7i.metal-48xl:** local NVMe drives, vSAN ESA.
- **r7i.metal-24xl, r7i.metal-48xl:** no local drives. VCF 9.x only, with external principal storage such as FSx for NetApp
  ONTAP. The sizer puts all storage, management included, on FSxN and says so in Checks.

## 4. VCF deployment profile

Simple, HA Small, HA Medium (default) or HA Large: the VCF Installer's default profiles. The first environment runs the VCF
fleet's management (VCF Operations, VCF Automation) and its own VCF instance; each additional environment runs its own instance
(vCenter, NSX, SDDC Manager). The card shows both loads. HA profiles need a 4-host management cluster; Simple fits 3 on vSAN.

## 5. Environments and clusters

| Field | Default | What it does |
|---|---|---|
| EVS environments | Auto | Fewest that fit, or a fixed number. |
| Max hosts per environment | 32 | The EVS maximum. Lower it to stay within an approved service quota. |
| Cluster-1 | Management only | Or shared with workloads. |
| Management cluster hosts | Auto | Empty sizes it to the profile and vSAN minimum, raised for its load. |
| Clusters per environment | Auto | Auto fills each cluster to Max hosts per cluster; a number is the most per environment. |
| Max hosts per cluster | 32 | Lower it for smaller failure domains. |

**Advanced** lists every environment and cluster: set an environment's Region, a cluster's host type (clusters can mix host
types) and a cluster's host count. Changed values are highlighted; *Reset all* clears them.

## 6. Storage and memory tiering

- **Size storage on:** guest used, allocated, or in between.
- **Space efficiency ratio** 1.25, **vSAN ESA overhead** 23.1% of raw, **operations reserve** 10%. The spare host's drives are
  the rebuild reserve, so they aren't counted as usable.
- **vSAN protection:** Auto (RAID-5 2+1 on 3 to 5 hosts, RAID-6 4+2 on 6 or more), or a fixed policy.
- **FSx for NetApp ONTAP:** move a share of workload storage to NFS datastores.
- **Memory tiering** (VCF 9.x): pick the clusters to tier in each environment.

## 7. Results

- **Tiles:** EVS hosts, what limits them, environments, clusters, VCF licensed cores (16 cores minimum per CPU).
- **Capacity breakdown:** where CPU, RAM and storage go, in total and per cluster.
- **Topology:** every environment and cluster; download as SVG or PNG.
- **Environments and clusters table**, **Capacity and utilisation**, **Same workload on each host type**.
- **Recommendation:** every host type with vSAN only and with FSxN (r7i with FSxN only), ranked newest platform first, then
  fewest hosts.
- **Checks:** service quotas to request, why there is more than one environment, diskless hosts, Region notes.
- **Exports:** Excel, and a Word or PDF report.

## 8. Settings

*Copy settings* puts the sizing on the clipboard; *Load settings* takes it back. A sizing copied from the page before December
2026 loads with that page's method, so its numbers hold; see the [change log](CHANGELOG.md) for the few that differ.

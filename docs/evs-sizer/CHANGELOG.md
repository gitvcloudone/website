# Change log: Amazon EVS Advanced Sizer

Every change to the sizer (`evs-sizing/`), newest first. Each entry says whether **results** (host counts, environments, VMs
that fit) move. Dates are when the change went live on vcloudone.com.

How to add an entry: under the date, one line per change in plain language, grouped as **Added**, **Changed**, **Fixed** or
**Docs**, and a **Results** line. Give before and after numbers when results move.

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

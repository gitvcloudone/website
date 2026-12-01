# Architecture: Amazon EVS Advanced Designer

How the EVS sizer is built and how to change it safely. It shares its design with the VMware Cloud on AWS sizer, so the
[VMC architecture](../vmc-sizer/architecture.md) explains the engine pipeline, per-host capacity, `sizeCluster`, host-based
sizing, the RVTools reader, the capacity breakdown and the exports. This document covers what is different on EVS.

## 1. Files

| File | What it holds |
|---|---|
| `evs-sizing/index.html` | The page: markup, styles, the sizing engine (one pure `<script>` block, no DOM) and the page code |
| `evs-sizing/regions.js` | `EVS_REGIONS` (26 Regions, opt-in flags), `EVS_REGIONS_VERIFIED`, `regionLabel` |
| `evs-sizing/report.js` | The ranked recommendation (`rankOptions`, `rankSummary`) and the Word/PDF report content |
| `engine/baseline/evs-legacy.html` | The page before the Dec 2026 rebuild, kept so its locked results stay reproducible |
| `engine/baseline/evs.mjs` | Loads both engines in a Node `vm` context; runs the test cases on the sanitized RVTools exports |
| `engine/fixtures/_rvtools/golden-evs/` | The old page's results (20 cases) |
| `engine/fixtures/_rvtools/golden-evs-new/` | The rebuilt page's results at its defaults (the same 20 cases) |

`regions.js` and `report.js` are loaded with a `?v=` tag: the first 8 hex digits of the file's SHA-1. After editing either file,
update the tag in `index.html` (a test checks it).

## 2. What differs from the VMC engine

| Area | EVS |
|---|---|
| Host types | `HOSTS`: i4i.metal, i7i.metal-24xl, i7i.metal-48xl (local NVMe), r7i.metal-24xl, r7i.metal-48xl (`diskless: true`, VCF 9.x) |
| Availability Zones | One per environment. `sddcStretched()` returns false and `advOf()` clears every stretched setting, whatever a saved sizing holds |
| Hosts per environment | `envMax(s)`: `hostsPerInstance`, at most `SDDC_MAX` (32) |
| Hosts per cluster | `SDDC_MAX_CLUSTER` (32) for set host counts and the host-based layout |
| Management | `PROFILES` (VCF 9.1 deployment profiles) with a `first` load (fleet and instance) and an `add` load (instance only). `planSddcs` gives environment 1 `appliance: "first"`, the rest `"add"`; `mgmtLoad(s, which)` returns that profile's figures |
| Cluster-1 minimum | `c1MinOf`: 4 for HA profiles, 3 for Simple on vSAN, 2 for Simple on diskless hosts; 6 with RAID-6 |
| Management cluster hosts | `mgmtHosts` 0 means Auto (the minimum, raised for the load); only a typed number marks the cluster as set |
| Diskless hosts | `hostConfig` gives 0 drives and no tiering; every datastore, management included, goes to FSxN (`fsxTiB`) |
| vSAN | ESA only. `policy(arch, stretched, n, s)` follows `s.protection` (auto, RAID-1, RAID-5, RAID-6); `spareStor` sizes storage on the hosts less the spare |
| Licensing | `licCores`: hosts × sockets × max(16, cores per socket), per environment and in total |
| Checks | `warnings()` covers service quotas (5 hosts per environment and 3 environments per account by default, EC2 vCPU quota), diskless hosts, tiering on VCF 9.x, under-4-host clusters, the Simple profile, no spare host, and why there is more than one environment |
| Messages | The engine block formats numbers with its own `fmtN`, because the page's `nf` isn't in scope when tests load the engine alone |

## 2b. VCF fleet design, storage and network (Dec 2026)

- **Roles:** `roleOf(s, k)` gives each environment "first" (first instance of a fleet), "add" (additional instance) or "wld" (workload
  domain); `ownerOf` is the management domain a workload domain belongs to, `fleetOf` its fleet. `fleetMark` writes `role`, `fleet`, `owner`.
- **Management load:** `mgmtLoad(s, which, k)` lists items: the profile (less `AUTOMATION` when VCF Automation is off, plus `LOGMGMT`),
  HCX, each owned workload domain's vCenter (`VC_SIZES`) and NSX Manager (`NSX_SIZES`), and the environment's Edges (`EDGE_SIZES`, `edgesOf`).
- **Passes:** workload domain appliances and the Auto profile depend on the plan, so `size()` plans again with `fleetHint` of the last plan
  until it settles (`hintMax` when two designs alternate). `hostCapacity` does the same.
- **External storage:** `extShareAt` (share per cluster: diskless 1, per-cluster `extCl`, or global) and `extSvcAt` (service, protocol);
  clusters carry `ext`, `extSvc`, `extProto`, `extTiB`; `extByOf` totals by service.
- **Network (page code):** `VLANS`, `vlanNeeds`, `cidrFit`, `networkWarnings`, `networkSvg`, `vlanTable`. Topology: `diagramSvg` with
  `domainNames` and `domainApps`. Report and Excel get `designData(r)`; `report.js` `designBlocks` builds the sections.
- **NSX Federation:** `fedOf(s, n)` returns one set per federation (`fedScope`: mgmt, wld or both), each with its locations from `fedLocations` (management domains, or workload domains with workload domains on a shared NSX Manager grouped as one), the active and standby environments and `rtep(k)`; `mgmtLoad` adds each Global Manager cluster (`GM_NODES`, `NSX_SIZES`) to its environment (the plan's environment count comes from `s._fleet.n`); `fleetMark` sets `x.rtep`, and `vlanNeeds` puts the RTEPs on Expansion 1 only there (`vlanName`, `vlanUse`). A test checks that no federation joins a management domain with a workload domain.
- **Saved sizings:** before settings v3 they load with `PRE_FLEET` (every environment an instance, no Log Management, no Edges).

## 3. Policy defaults and presets

`DEFAULTS` holds the best-practice policy. `CLASSIC` is the old page's method (3:1, 8% memory reserve, 25% slack, no ESA
overheads) and `PERF_NEUTRAL` sets every host type to 1.00. `VDI_POLICY` is the VDI preset. `assumptionSet()` names the policy
in use, and `POLICY_KEYS` (the keys of `CLASSIC`, plus growth and protection) are what *Reset to defaults* and the VDI preset set.

## 4. Settings format

*Copy settings* writes `{ v: 2, tool: "evs", settings, scope, groups }`. `applySettings` treats a save with no `tool` and `v` below 2
as the old page's (`v: 1`):

- its values on top of `DEFAULTS` and `CLASSIC`, every host type at 1.00 (`PERF_NEUTRAL`);
- `spares` becomes `haSpare`, `storageBasis` becomes `storPct`, `tierMirror` becomes `tierDrives: 2`;
- `wlClusters` (a minimum on the old page) loads as Auto, because today's setting is a maximum;
- tiering on tiers every cluster (the old page tiered every host).

`engine/baseline/evs.mjs` (`oldToNew`) applies the same mapping, so the tests check what *Load settings* does.

## 5. Tests

| Test file | What it checks |
|---|---|
| `engine/test/evs.test.ts` | The old page's engine still gives the 20 locked results |
| `engine/test/evs-new.test.ts` | The rebuilt page at its defaults gives the 20 locked results; the old settings on the new engine give the old numbers except the five listed in `CHANGED` (each with its reason); EVS rules (one AZ, 32 hosts, fleet in environment 1, licensing, diskless r7i, profile minimums, management cluster set only when typed); settings loading; `?v=` tags; no VMC wording, stretched rows or CIDR rows |
| `engine/test/security.test.ts`, `ai.test.ts` | No outside scripts; the page doesn't link to the unpublished AI edition of VCF Design Studio |

To record results after an intended change: `node engine/baseline/record.mjs`, then check `git diff` on the fixtures and list
every moved number in the [change log](CHANGELOG.md).

## 6. Making changes

- A new EVS Region: one line in `regions.js`, update `EVS_REGIONS_VERIFIED` and the `?v=` tag.
- A new host type: one entry in `HOSTS` (cores, sockets, RAM, drives, `perf` and its source, `platform`, `rank`, `vcf`, and
  `diskless` for hosts with no local drives). Add it to the Sources list.
- A new VCF release: the `PROFILES` figures and the Sources list.
- Anything that moves results: a change log entry with before and after numbers, and re-recorded fixtures.

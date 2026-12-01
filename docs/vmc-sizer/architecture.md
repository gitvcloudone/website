# Architecture: VMware Cloud on AWS Advanced Designer

How the sizer is built, how it sizes, and how to change it safely. For using it, see the [user guide](user-guide.md).

- [1. Overview](#1-overview)
- [2. Files](#2-files)
- [3. Runtime structure](#3-runtime-structure)
- [4. The sizing engine](#4-the-sizing-engine)
- [5. Host-based sizing](#5-host-based-sizing)
- [6. RVTools import](#6-rvtools-import)
- [7. Page state, settings format and migrations](#7-page-state-settings-format-and-migrations)
- [8. Results, capacity breakdown and diagram](#8-results-capacity-breakdown-and-diagram)
- [9. Exports](#9-exports)
- [10. Knowledge and data](#10-knowledge-and-data)
- [11. Tests](#11-tests)
- [12. Build, CI and release](#12-build-ci-and-release)
- [13. Making changes](#13-making-changes)

## 1. Overview

The sizer is a static page on vcloudone.com (GitHub Pages). There's no backend: the browser does the parsing, sizing and
exporting. Its design rules:

- **Client-side only.** RVTools files and settings never leave the browser. The only scripts are served from this site
  (SheetJS is vendored in `assets/vendor/`).
- **A pure engine.** The sizing functions take settings and workload groups and return a result object, with no DOM access, so
  Node tests run them unchanged.
- **Locked numbers.** Golden tests run real (sanitized) RVTools exports through the page's own engine and compare every output.
  A change that moves a customer's number fails CI until it's re-recorded on purpose.
- **Sources in the page.** Every assumption is listed under *Sources and assumptions* and copied into the report.

```mermaid
flowchart LR
  subgraph Browser
    RV[RVTools .xlsx] -->|SheetJS| P[parseRVTools]
    P --> B[buildGroups]
    M[Manual groups] --> G[(groups)]
    B --> G
    UI[Form inputs] --> S[(S: settings)]
    S --> E{{Engine: size / hostCapacity}}
    G --> E
    E --> R[(result r)]
    R --> V[Results cards, breakdown, diagram, checks]
    R --> X[Excel export]
    R --> W[report.js → Word / PDF]
    S --> L[(localStorage: vmcSizer.session)]
    G --> L
  end
```

## 2. Files

| File | What it holds |
|---|---|
| `vmc-sizing/index.html` | The page: markup and styles, then three inline scripts (engine, RVTools parsing, UI). |
| `vmc-sizing/regions.js` | VMC regions (data), the verified date and the SDDC version the sizer follows. Loaded with a `?v=` content hash. |
| `vmc-sizing/report.js` | ES module: the ranked recommendation (`rankOptions`, `rankSummary`) and the report content model (`vmcReport`, `hostReport`, `reportPage`). |
| `studio/src/export/docx.ts`, `html.ts` (built to `vcf-design-studio/app/…`) | VCF Design Studio's document exporters, reused for the Word and printable HTML report. |
| `assets/vendor/xlsx-0.20.3.full.min.js` | SheetJS, for reading RVTools and writing Excel. |
| `engine/baseline/vmc.mjs` | Test harness: loads the page's engine script into a Node `vm` context, and defines the golden cases. |
| `engine/test/vmc.test.ts` | Golden tests and the VMC feature tests. |
| `engine/fixtures/_rvtools/` | Five sanitized RVTools exports and the locked VMC outputs (`golden-vmc/`). |
| `MAINTAINING.md` | Which file to edit for regions, SDDC version and policy defaults. |
| `docs/vmc-sizer/` | This documentation and the [change log](CHANGELOG.md). |

## 3. Runtime structure

`index.html` has three inline `<script>` blocks, in order:

1. **Engine** (`// ===== VMware Cloud on AWS sizing engine (pure functions; no DOM) =====`): constants (`HOSTS`, `APPLIANCES`,
   `ADDON`, `DEFAULTS`, limits) and the sizing functions. Ends with `module.exports` when `module` exists.
2. **RVTools parsing** (pure): `parseRVTools`, `excludeRules`, `buildGroups`.
3. **UI** (`"use strict"`): the page state `S`, presets, form rendering, `recalc()`, results rendering, the diagram, exports,
   settings copy/load and the session.

`regions.js` loads before them; `report.js` is imported dynamically (the recommendation card appears once it has loaded); the
Word and PDF exporters are imported on demand from `/vcf-design-studio/app/`.

**The update loop.** Every input has `data-k="<setting>"`. One `input` listener writes the value into `S`, calls
`refreshForm()` (enables/disables dependent fields) and `recalc()`. `recalc()`:

1. Saves the session (debounced 400 ms).
2. Host-based mode: `recalcHosts()` → `hostCapacity(S)`. Workload mode: `size(S, groups)`.
3. Renders the results column from the result object `r` (kept in `last` for exports).

## 4. The sizing engine

### 4.1 Pipeline

`size(s, groups, opts)` runs:

1. **Host configuration** – `hostConfig(host, s, tiered, arch)` for vSAN ESA and OSA, plain and tiered.
2. **Demand pools** – `buildPools()` turns included groups into pools that may share clusters (by stretched need, *Place in*,
   *Own clusters*, DR replicas), applying growth, VM memory overhead, the ratios or peak values, and the storage basis.
3. **SDDC plan** – `planSddcs()` fills SDDCs one at a time with `fillSddc()`, which packs pools into clusters up to the cluster
   and SDDC limits, places the management load in Cluster-1, and handles stretched picks and set host counts. With *SDDCs* on
   Auto and more than one SDDC needed, a balanced plan over the same number of SDDCs is used when it costs no more than one extra
   host per SDDC.
4. **Cluster sizing** – each cluster goes through `sizeCluster()` (below).
5. **Totals and checks** – hosts, cores, demand, vSAN, the headline limiter (what limits the most workload hosts), `fitCheck()`
   for large VMs, and `warnings()`.

### 4.2 Per-host capacity

| Resource | Formula (per host) |
|---|---|
| CPU | `perHostCores = cores × (1 + htWeight) × (1 − cpuHeadroom)`; demand cores = vCPU × cpuUtil ÷ (cpuRatio × perf) (a group's Peak CPU % replaces cpuUtil and cpuRatio, not perf). perf = the host type's CPU performance relative to i4i (`HOSTS[].perf`, overridden per host type by `hostPerf`; saves before v9 load at 1.00). SDDC appliances and add-ons: vCPU ÷ mgmtCpuRatio (1 = fully reserved). |
| RAM | `memUsable = ((RAM − IDS/IPS 2 GiB) × (1 − memReserve) − memOv + tierGiB) × memFill`, memOv = memOvEsa or memOvOsa by vSAN architecture; demand = vRAM × (1 + vmOverhead) × memUtil ÷ ramRatio (tiered clusters: no ratio). |
| Storage | raw = capacity drives × drive TiB (OSA: drives − 2 cache); usable = raw × (1 − vsanOv) × (1 − slack) × compression ÷ policy factor *f*, vsanOv = vsanOvEsa or vsanOvOsa. |

The defaults are the Broadcom VMware Cloud Sizer's method (`DEFAULTS`, explained in `METHOD` in the engine): 30% CPU and 100%
memory utilization, 56.3 / 78.9 GiB host memory overhead (ESA / OSA), 23.1% / 9.7% vSAN overhead, one host reserved for HA
admission control, at most 200 VMs per host, appliances at 1 vCPU per core, 5.92 TiB management storage, no VM memory overhead.
They're checked against a Broadcom report (test *VMC method calibration*). The ESA overhead matches Broadcom's documented ESA
capacity overheads (about 10% metadata + 13% log-structured filesystem). `CLASSIC` holds the values that give this sizer's
results from before Dec 2026; settings saved before v8 load with them, and `golden-vmc-classic` locks those results.

Storage demand = (guest used + storPct × (allocated − guest used)) × growth + templates, less the FSxN share.

### 4.3 `sizeCluster(d, ctx, s, floor)`

```
cpuH    = ceil(d.cores / perHostCores)
ramH    = ceil((d.ram + spare × host RAM) / memUsable) − spare   (acFullHost: a reserved host holds back all its memory;
          classic: ceil(d.ram / memUsable))
vmH     = ceil(d.vms / maxVmsHost)        (when maxVmsHost > 0)
compute = max(cpuH, ramH, vmH, 1)
crTotal = compute + spare               (spare = haSpare, HA admission control; stretched: 2 × (compute + spare))
storH   = smallest n (step 2 when stretched) with n × usablePerHost(n) ≥ d.vsan
total   = max(crTotal, storH, floor), rounded up to even when stretched
then add hosts until storage fits at the final size (the policy changes with n)
limiter = CPU | RAM | VMs | Storage | Minimum
```

### 4.3a Advanced: region per SDDC, host type per cluster

`advOf(s)`: with `s.adv === false` the per-SDDC and per-cluster settings (`azSel`, `stSel`, `stHosts`, `hostSel`, `sddcRegion`) are
ignored and `stOn` is off (every SDDC single AZ). The page has no stretched checkbox: `stOn` is set by the SDDC type picks in the
Advanced list (`setAz`), and labels use `stNow()` (`stOn` with Advanced on). `advMark` / `advSum` / `advNotes` serve both
`size()` and `hostCapacity()` (region, host mix `bom`, `pickMiss`, notes). `sgHosts[sddc][cluster]` sets a single-AZ cluster's size (2–16, capped at
`maxCluster`) through the same `setAt` path as `stHosts` (stretched only). Labels name every SDDC's region with
`sddcRegName(x)` (page) and `regOf(x, S)` (report): `x.region` or the project region. `sddcRegion["k"]` puts SDDC k in another region: `eligAt` keeps unpinned workload out of it, a region without i7i gives
its clusters i4i (`defaultHostAt`), and a region without stretched clusters makes it single AZ. `hostSel["k"]["c"]` sets cluster
c's host type: `fillSddc` sizes that position with the host's own config (`cfg.at`), and workload cores are scaled by
`ctx.adj` = default host's CPU performance ÷ this host's. Results carry `x.region`, `c.hostId` and `res.bom` (hosts by type) only
when they differ from the top-level choices, so sizings without them are unchanged.

### 4.4 vSAN policy (VMC Managed Storage Policy)

| Cluster | Policy | Factor *f* |
|---|---|---|
| 2 hosts | RAID-1 (FTT=1), managed witness | 2 |
| 3–5 hosts, ESA | RAID-5 2+1 | 1.5 |
| 3–5 hosts, OSA | RAID-1 | 2 |
| 6+ hosts | RAID-6 4+2 (FTT=2) | 1.5 |
| Stretched, < 6 hosts | Dual site mirroring | 2 |
| Stretched, 6+ hosts | Dual site mirroring + RAID-1 | 4 |

### 4.5 Rules and limits

- Single-AZ SDDCs use vSAN ESA; stretched SDDCs use OSA, including their single-AZ clusters (`archFor`).
- In a stretched SDDC, Cluster-1 is stretched; other clusters are stretched when picked (`stSel`) or when their groups must run
  stretched. Single-AZ clusters there need 3+ hosts (`minHostsFor`).
- Cluster-1 minimum: 2 hosts (Medium appliances), 3 (Large), 6 (Large, stretched).
- 2–16 hosts per cluster (`maxCluster`), 20 clusters per SDDC (`maxClusters`; 10 by default on VMC, 20 on request), 300 hosts
  per SDDC (`SDDC_MAX`).
- Large appliances when *Auto* and the SDDC passes 30 hosts or 3,000 VMs, or with Multi-Edge.
- Management CIDR (`cidrFor`): /23, /20 or /16 by host count; the next size up is recommended within 20% of a range's limit.
- HA admission control (`haSpare`, 1 by default) reserves hosts on top of compute, in each AZ when stretched.

### 4.6 Result object (workload mode)

Key fields of `size()`'s result: `hosts`, `n` (SDDCs), `clusters`, `cores`, `limiter`, `sddcs[]` (each with `clusters[]`, `mgmt`,
`appliance`, `stretched`, `arch`, `cidr`), `need` (hosts by CPU, RAM, storage), `D` (demand), `vsanDemand`, `vsanUsable`, `fsxTiB`,
`fit` (large VMs), `warnings`, `feasible`. Each cluster carries `d` (its demand), `total`, `cpuH`, `ramH`, `storH`, `limiter`,
`vsanUsable`, `prot`, `stretched`, `tier`, `role` (`shared`, `mgmt`, `work`) and the groups it runs.

## 5. Host-based sizing

`hostCapacity(s, opts)` reverses the question. For each cluster in `s.hbLayout` it finds, by doubling and then binary search,
the largest whole number of average VMs whose demand (plus Cluster-1's management load) still sizes to the set host count with
`sizeCluster()`, the same function as workload sizing. It does this for all three resources together and for each alone
(`by.cpu`, `by.ram`, `by.stor`), so the result names the limiting resource. Growth is applied to each VM; `vmsToday` repeats the
sizing without growth. A test checks the two modes agree: sizing the VMs that fit gives back the same hosts.

## 6. RVTools import

- Files are read with SheetJS (`vInfo`, `vHost`, `vDisk`, `vPartition`, `vCPU`, `vMemory`).
- `parseRVTools` finds columns by name (with fallbacks for older RVTools headers and MB/MiB units), joins disk capacity (vDisk)
  and guest use (vPartition) per VM, and reads the source hosts from vHost.
- `buildGroups` removes duplicates (VM UUID, else vCenter + name), applies exclusions (vCLS, name patterns) and the powered-off
  and template options, and groups by file or vSphere cluster. VMs without partition data get their group's used/allocated
  ratio. VMs of 24+ vCPU or 256+ GiB are kept for the large-VM check.

## 7. Page state, settings format and migrations

The UI keeps everything in `S` (settings, `DEFAULTS` plus `customer`, `region`, `notes`), `groups` (workload groups) and `scope`
(RVTools options). The settings JSON is:

```json
{ "v": 7, "tool": "vmc", "settings": { ... }, "scope": { ... }, "groups": [ { "name", "source", "include", "values", "opts", "meta" } ] }
```

It's what *Copy settings* produces, what the session stores (`localStorage` key `vmcSizer.session`), and what *Load settings*
reads. `applySettings()` migrates older saves:

| Saved before | Migration |
|---|---|
| v4 | One global memory-tiering switch or per-group tiering → tiering picks per cluster. |
| v5 | One *Deployment* setting → stretched clusters on, with every SDDC stretched. |
| v6 | The earlier conservative defaults (`CONSERVATIVE`) fill any policy value the save didn't set. |
| v7 | `azDefault: "all"` (every SDDC stretched when stretched clusters are on). |
| any | `storageBasis` → `storPct` (0 or 100); `tierMirror` → `tierDrives: 2`; unknown keys dropped; `sizeBy`, `avg`, `hbLayout`, `stSel`, `stHosts`, `azSel` sanitised. |

RVTools groups load back as manual totals (the files aren't stored).

## 8. Results, capacity breakdown and diagram

- `recalc()` (workload) and `recalcHosts()` (host-based) render the result cards from `r`.
- **Capacity breakdown** – `capBreak(cluster, mgmt, arch)` splits each cluster's CPU, RAM and raw storage into headroom, vSAN
  policy copies (storage), management, workload and free; `capBreakAll(r)` totals them and keeps the per-cluster list;
  `breakdownCard(r)` renders the bars, labels, legend, NVMe tier overlay and the per-cluster table. CPU and RAM are per AZ for
  stretched clusters. The segments always add up to the capacity (tested).
- **Diagram** – `diagramSvg()` builds one SVG (SDDCs, clusters, AZ split for stretched clusters, stacked bars) used in the card,
  the zoomable overlay, the SVG/PNG downloads and the report. The percentage under each bar is `capUse()`, the same as the
  breakdown's per-cluster text.
- **Chart pictures** – `breakdownSvg()` and `limitSvg()` draw the Capacity breakdown and the "limited by" bars as SVG for the report.
  Colours come from `chartColors()`: the page's theme variables, or `PRINT_COLORS` for print.
- **Checks** – `warnings()` in the engine, made region-specific by `regionWarnings()` in the UI.

## 9. Exports

| Export | Code |
|---|---|
| Excel | `exportXlsx()` (workload) and `exportHostXlsx()` (host-based), with SheetJS. |
| Word | `report.js` builds the content model (`vmcReport` / `hostReport`), with `diagram` blocks named `topology`, `limits` and `capacity`; `hldDocx()` from VCF Design Studio writes the `.docx`, embedding each picture as a PNG (`svgToPng`, 2× resolution). |
| PDF | The same model through `hldHtml()` with the pictures as inline SVG, and `reportPage()`, printed from a hidden iframe (the browser's *Save as PDF*). |
| Branding | `BRAND` in `report.js` (wordmark, credit, link, cover line) goes on the content model as `brand`. Word: a header part with a hyperlink, and "Page X of Y" in the footer (`hldDocx`, only when `brand` is set, so VCF Design Studio's documents are unchanged). PDF: `reportPage(…, { brand, footer })` writes CSS page margin boxes (`@top-left` etc.), which Chrome and Edge print. |
| Report pictures | `reportCharts(r)`: `diagramSvg`, `breakdownSvg` and `limitSvg` with `{ print: true }`, which uses `PRINT_COLORS` (the light theme) so a report made in dark mode looks the same. |
| Diagram | `downloadDiagram("svg" | "png")`. |

Files are saved with the browser download, or through the app's file API when the page runs inside one.

## 10. Knowledge and data

| Data | Where | Source |
|---|---|---|
| Host types | `HOSTS` in the engine | Broadcom VMC docs, i7i announcement (Apr 2026); i7ie from the EC2 specification |
| Appliances and add-ons | `APPLIANCES`, `ADDON` | Broadcom VMC and HCX/VLR docs |
| Default sizing policy | `DEFAULTS`, `BROADCOM_SIZER` | Broadcom VMC Sizer default assumptions |
| VDI preset | `VDI_POLICY` | Fitted to Broadcom VMC Sizer VDI results (measured 29 Nov 2026) |
| Regions | `regions.js` | Broadcom *AWS Region and Availability Zone Support* grid |
| SDDC version | `VMC_SDDC_VERSION` in `regions.js` | VMC release notes |

The full list with links is in the page's *Sources and assumptions* card and in every report.

## 11. Tests

Run `npm test` from the repo root (Node 23.6+); `npm run typecheck` for types.

- **Harness** (`engine/baseline/vmc.mjs`): extracts the engine script from `index.html` and runs it in a Node `vm` context, so
  tests use exactly the code the page runs.
- **Golden tests**: 25 cases (each of five sanitized exports, all together, and settings sets: default, conservative, tight,
  i4i, stretched variants, FSxN, tiering, add-ons) compared with `engine/fixtures/_rvtools/golden-vmc/`. Re-record with
  `npm run golden:record` only for an intended change, and call it out in the change log.
- **Feature tests** (`engine/test/vmc.test.ts`): the Broadcom calibration, the classic results, recommendation ranking, report sections, stretched rules, HA admission control, regions and the
  `?v=` tag, storage slider and migrations, VDI preset values, host-based agreement with workload sizing, capacity breakdown
  sums, page layout checks.
- Private RVTools exports can be added locally in `engine/test/private.local.json` (never committed).

## 12. Build, CI and release

- No build step for the page: what's in `vmc-sizing/` is what's served.
- **Engine tests** workflow (`.github/workflows/test.yml`) on every push and PR: `npm ci`, checks the vendored SheetJS against
  the official file, runs `npm test` and the type check. A failing test blocks the merge.
- Release: work on a branch from `main`, open a PR, wait for the tests, merge. GitHub Pages deploys `main`.
- After changing `regions.js` or `report.js`, update its `?v=` tag in `index.html` (first 8 characters of `sha1sum` of the file),
  so browsers fetch the new file. Tests check both tags.

## 13. Making changes

1. Change the engine only in the first script block, and keep it free of DOM access.
2. Run `npm test`. If goldens fail, decide whether the change is intended; if it is, re-record and say which numbers move.
3. Add a test that would have caught the bug, or that pins the new behaviour.
4. Check the page in a browser (both modes, stretched, a phone width).
5. Add an entry to the [change log](CHANGELOG.md): what changed, why, and whether results moved.
6. Update this document and the user guide if the behaviour or a screen changed.

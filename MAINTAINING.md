# Maintaining VCF Design Studio

Which file to edit for which kind of update. The page is `/vcf-design-studio/`; the old `/vcf-sizing/`
page stays as it is until the studio replaces it.

## Before and after any change

```bash
npm ci              # once, or after package.json changes
npm test            # golden, knowledge and studio tests
npm run typecheck
npm run build       # rebuilds vcf-design-studio/app/ (committed: the site has no build step)
```

CI runs the tests and the type check on every push. A test fails if `vcf-design-studio/app/` is out of
date with the source, so always run `npm run build` and commit its output with your change.

## Common updates

| You want to… | Edit | Then |
| --- | --- | --- |
| Change a built-in sizing policy (values, sources, a new policy) for the EVS, VMC or VCF designers | `assets/policies.js` (`EVS` and `VMC` lists; raise `version` when values change so saved designs offer the update), then the `?v=` tag on both designer pages | `engine/test/policies.test.ts` |
| Plan or check what comes next for the EVS, VMC and VCF designers | `docs/designer-roadmap.md` (decisions and order agreed 1 Dec 2026) | Update its status table when a step ships |
| Change a VCF limit, appliance size or licensing rule | `engine/knowledge/*.json` (the table, its `source` and `verified` date) | Run the tests. If a golden test fails, the numbers moved: check it's intended, then re-record (below) |
| Add or change a best-practice rule | `engine/knowledge/rules.json` (text, level, pillar, source, url, verified) **and** its check in `studio/src/rules.ts` (`CHECKS`, same id) | Add a test in `engine/test/studio.test.ts`. Set `"input": "customer"` if only the customer can supply what it checks |
| Add a server CPU or memory option | `engine/knowledge/hardware.json` | Tests |
| Change a default (CPU ratio, reserves, cluster settings) | `engine/knowledge/defaults.json` | Golden tests will flag every sizing that moves |
| Change identity, network, NSX or IP-plan guidance | `identity.json`, `network.json`, `nsx.json`, `ipplan.json` in `engine/knowledge/` | Tests |
| Turn a feature on or off, or make it Pro | `studio/src/flags.ts` (`FEATURES`: the tiers that get each feature) | Tests |
| Change the easy button (options, vSAN floor) | `studio/src/easy.ts` | Its options must meet every Required and Recommended rule (tested) |
| Change a guided step's screen | `studio/src/guided.ts`, fields in `studio/src/fields.ts`, step list in `studio/src/flow.ts` | Tests, then look at the page |
| Change the Expert view | `studio/src/expert.ts` | Same |
| VMC Advanced Designer (`vmc-sizing/`): new SDDC release | `VMC_SDDC_VERSION` in `vmc-sizing/regions.js` (version and release date), then check limits and host types against the release notes | Tests |
| VMC Advanced Designer (`vmc-sizing/`): add or change an AWS region (or which regions offer i7i, support stretched clusters or need opt-in) | `vmc-sizing/regions.js`: one line per region from Broadcom's region grid, and the verified date at the top; then update the `?v=` tag on `regions.js` in `vmc-sizing/index.html` (first 8 characters of its SHA-1, `sha1sum vmc-sizing/regions.js`) | Tests check every entry, the count and the tag |
| VMC Advanced Sizer preview (`vmc-adv-sizer/`): any change | The preview's own copies: `vmc-adv-sizer/index.html`, `regions.js`, `report.js` (update the `?v=` tags after editing the last two); notes and change log in `docs/vmc-adv-sizer/` | `engine/test/vmc-adv.test.ts` |
| VMC Advanced Designer (`vmc-sizing/`): change the report (`vmc-sizing/report.js`: sections, pictures, branding) | `vmc-sizing/report.js`; then update the `?v=` tag on both `import("./report.js?v=…")` lines in `vmc-sizing/index.html` (first 8 characters of `sha1sum vmc-sizing/report.js`), so browsers load the new file | A test checks the tag matches the file |
| VMC Advanced Designer (`vmc-sizing/`): change the sizing policy defaults or presets | `DEFAULTS` (engine script), `BROADCOM_SIZER` and `CONSERVATIVE` in `vmc-sizing/index.html`, plus the copies in `engine/baseline/vmc.mjs` | Golden tests flag every sizing that moves; re-record only if intended |
| Change what the design file holds | `engine/src/design/document.ts`, with a migration in `engine/src/design/migrations.ts` and a bumped format version | Add a fixture in `engine/fixtures/designs/`; old files must still open |
| Change what the design document (HLD) says | `studio/src/hld.ts`: one content model that the page preview, Word and PDF all render | Tests check every section is there with no blanks; open the Word file to look |
| Change the prerequisite checklist | `studio/src/prereqs.ts` (items by owning team, and when each counts as Done) | Tests |
| Change the diagrams | `studio/src/diagram.ts` (layout once, then SVG and draw.io) | Tests check boxes don't overlap; look at the SVG |
| Add or remove a download | `studio/src/export/index.ts` (`EXPORTERS`, each with its feature flag) | Its button appears on the Design output page by itself |
| Change the Word, Excel or HTML rendering | `studio/src/export/docx.ts`, `xlsx.ts`, `html.ts` (no libraries: they write the file formats directly) | Open the result in Word or Excel |
| Change the PDF layout | The print rules at the end of `vcf-design-studio/studio.css` (the PDF is the browser printing the HLD preview) | Print from the Design output page |
| Change which edition has a feature, or an edition's name | `studio/src/flags.ts` (`EDITIONS`, and `editions` on a feature) | Tests check classic has no AI |
| Change how the AI panels attach to the page | `studio/src/ai/page.ts` (loaded only on the AI-powered page) and `studio/src/slots.ts` (the places it fills) | Tests check the classic page's imports never reach `studio/src/ai/` |
| Change the installable app (name, icons, offline) | `manifest.webmanifest` in each page's folder, `vcf-design-studio/icons/`, and `sw.js` (keep the two copies identical; bump `CACHE` to clear old copies) | Tests check icon sizes and that the two service workers match |
| Change the AI-powered page itself | `vcf-design-studio-ai/index.html` (it loads the shared app and styles from `vcf-design-studio/`) | Look at both pages |
| Change what the AI copilot can do | `studio/src/ai/tools.ts` (`TOOLS`: each tool's description, input and what it returns) and its instructions in `studio/src/ai/copilot.ts` | AI tests use a stand-in API; no key needed |
| Change what the AI may set | `studio/src/ai/catalog.ts` (design choices only; customer facts stay out) | Tests check no customer fact is settable |
| Change what's swapped for stand-in names | `studio/src/ai/redact.ts` | Tests check nothing identifying is sent |
| Change how HLD sections are drafted | `studio/src/ai/writer.ts` (the brief per section and the writing rules) | Tests |
| Add an AI provider, or change one's setup guide, address, key format or models | `studio/src/ai/providers.ts` (`PROVIDERS`: one entry each, with its `guide`) | Tests render every guide and send through every provider with a stand-in API |
| Change the Claude models, the OpenAI-format translation, or add the hosted backend | `studio/src/ai/connector.ts` (`MODELS`; `toOpenAi`/`fromOpenAi`; `hostedConnector` takes the same request as the Claude Messages API) | Tests |
| Update the spreadsheet reader (SheetJS) | Put the new official file in `assets/vendor/` (named with its version), update the five pages' script tags, `SHEETJS` in `engine/test/security.test.ts`, the URL in `.github/workflows/test.yml`, and the `xlsx` devDependency to the same version | CI downloads the official file and fails unless it matches; the tests read every sample RVTools row back through a real .xlsx file. No page may load a script from another site |
| Change how AI drafts are checked | `unmatchedNumbers` / `hldNumbers` in `studio/src/hld.ts` (numbers a draft may quote; hosts and cores against the engine's figures) | Tests flag a wrong host count and pass names like wld01-cl01 |
| Add an output that lists clusters (a table, export, diagram, network or DNS row) | Use `sizedClusters(d, r)` from `studio/src/hostnet.ts`: every cluster the engine sized, including those sizing adds past a cluster's max (they copy that cluster's settings) | The "every output accounts for every cluster" test sizes large workloads and checks each output |
| Add or change a storage protocol (label, sizing kind, IP or FC, whether VCF can create clusters on it) | `engine/knowledge/storage.json` (`protocols`, with its source and date) | Tests: protocols, prerequisites and the VCF-deployable rule |
| Change storage systems or datastores on screen | `studio/src/storage.ts` (arrays, principal storage, datastores, capacity), Hardware step in `studio/src/expert.ts` (`storageSystemsHtml`, `datastoresHtml`) | Tests |
| Change the page layout or styles | `vcf-design-studio/index.html`, `vcf-design-studio/studio.css` | Look at it on desktop and phone width |

## VCF Design Studio (VCF 9.1, design from hardware): `vcf9/src`, page `/vcf9-design-studio/`

The newer designer, built from the Amazon EVS Advanced Designer's components (plan: `docs/designer-roadmap.md`, step 6). It shares the
VCF engine (`engine/src`) and knowledge files with the guided app and adds its own:

| To change | Edit |
|---|---|
| Host templates, Ethernet choices, vSAN network minimums, vSAN OSA policies, fault-domain rules | `engine/knowledge/designer.json` |
| What a design holds, names of fleets, domains and clusters | `vcf9/src/design.ts` (bump `FORMAT_VERSION` and add a step in `load()` in `ops.ts` when the shape changes) |
| What can change in a design, and its rules | `vcf9/src/ops.ts` (every change is an operation: cards, files and the AI assistant later all use them) |
| Capacity, management load, licensing, checks | `vcf9/src/engine.ts` (VCF math stays in `engine/src`) |
| Add, remove or reorder a card or results panel | `vcf9/src/cards/index.ts` (one entry each; a card is a file in `vcf9/src/cards/`) |
| Sites, the IP / VLAN / DNS plan, naming and BGP | `vcf9/src/ipplan.ts` (component list, reserved ranges and the default smallest and largest subnets: `engine/knowledge/ipplan.json`); card `vcf9/src/cards/ipplan.ts`; host networks are one set per domain and site (rack groups with Layer 3), `netsOfCluster` finds a cluster's |
| Components with a name and address, address ranges, default MTUs, the Broadcom naming preset | `engine/knowledge/designer.json` (`ipRecords`, `mtu`, `namingPresets`) |
| Identity and access (broker mode, identity provider, directory, roles, break-glass, their checks) | `vcf9/src/identity.ts`, card `vcf9/src/cards/identity.ts`; modes and providers in `engine/knowledge/identity.json` |
| NSX Manager per domain (shared, own, joined), connectivity (own Edges, another domain's, distributed), Edge clusters (nodes, size, Tier-0, ASNs), their checks | `vcf9/src/nsx.ts` (`nsxMgrOf`, `connOf`), card `vcf9/src/cards/nsx.ts`; the engine's NSX sets in `engine/src/fleet.ts`; rules in `engine/knowledge/nsx.json`; Edge VM sizes in `management.json` |
| The VCF Installer deployment spec (JSON) | `vcf9/src/installer.ts` (field names from Broadcom's VCF Installer API SddcSpec; check them against a new release) |
| Sites and network (per site: topology, rack size, rack kit, power, hosts per rack, racks as fault domains; address blocks, VLAN ranges, DNS, NTP, ToR ASN) | card `vcf9/src/cards/sites.ts`; `rackOf`, `hostU`, `siteServers`, `siteTorAsn` in `vcf9/src/design.ts`; fault-domain racks in `vcf9/src/racks.ts` (Auto's count: `evenRacks`, at least what the most demanding vSAN cluster needs, then the count that splits the most clusters evenly); rack defaults (42U, 4U kept) in `engine/knowledge/designer.json` (`physicalNetwork.rack`), host heights in `hostTemplates` |
| External storage per site, data interfaces, FC HBA ports, storage prerequisites | card `vcf9/src/cards/storage.ts`; `arraySite`, `arrayPorts` in `vcf9/src/design.ts`; IP storage addresses in `vcf9/src/ipplan.ts`; drawing in `vcf9/src/network.ts`; prerequisites `STORAGE_PREREQ` in `vcf9/src/report.ts` |
| Drawing speed: patching cards and panels in place, off-screen ones drawn when near, folded content and long-table windows, memoized layout and plan | `vcf9/src/patch.ts` (patcher), `draw`/`redrawOne`/`moveWindows` in `vcf9/src/main.ts`, `fold` and `vbody` in `vcf9/src/ui.ts`; memo in `layout` (network.ts), `plan` (ipplan.ts), `fit` (engine.ts); budget test "Performance" in `engine/test/vcf9.test.ts` |
| DNS and NTP servers: how they're typed, VCF's two-DNS-server limit, the two-of-each recommendation, each site's in the IP plan | `serverList` in `vcf9/src/ops.ts`; the limit and its source in `engine/knowledge/ipplan.json` (`servers`); checks in `planOf` (`vcf9/src/ipplan.ts`); the fields in `vcf9/src/cards/ipplan.ts` and `vcf9/src/cards/sites.ts`; test "DNS and NTP servers" in `engine/test/vcf9.test.ts` |
| Copyright and license notices (year, holder, wording) | `LICENSE` at the repository root; the banner in `studio/build.mjs` (every built file); the first line of each stylesheet; the notice on each VCF Design Studio page and in Pro's help (`vcf9/src/pro/main.ts`); test "Copyright" in `engine/test/pro.test.ts` |
| NVMe memory tiering (per cluster: off, 2 mirrored drives or 1, the tier's % of DRAM; its checks and outputs) | rules and sources in `engine/knowledge/designer.json` (`memoryTiering`, read as `MEMTIER`); fields in `ClusterD` (`vcf9/src/design.ts`) and `ops.ts` (`tierMode`, `tierDrives`, `tierPct`); sizing in `hostCfg` (`engine/src/cluster.ts`); checks in `tierChecks` (`vcf9/src/engine.ts`); the cells in `vcf9/src/cards/fleet.ts`; the design document's table in `tierBlock` (`vcf9/src/report.ts`); test "NVMe memory tiering" in `engine/test/vcf9.test.ts` |
| Pro shell redraws (menu, header buttons, tabs, diagram toolbar, summary strip) and dropdowns that must open on the first click | `patchInner` in `vcf9/src/patch.ts` (never `innerHTML` on those parts); an open dropdown list is held by the patcher (`listOpen`, `hold`) and the right side waits for it (`renderRight` in `vcf9/src/pro/main.ts`); test "dropdowns open on the first click" in `engine/test/pro.test.ts` |
| Rack placement, rack picks, per-site fabrics and the drawing, fleet colours | `vcf9/src/network.ts` (`layout`, `svg`); colours in `FLEET_COLORS` (`vcf9/src/design.ts`) |
| Object names (domain, datacenter, cluster, datastores, switches, port groups, Edge, Tier-0) | `vcf9/src/objects.ts` |
| Which design values go into Broadcom's Planning and Preparation Workbook | `vcf9/src/ppw.ts` (`ppwFields`: one `put` per workbook cell name; zip handling in `studio/src/export/zipedit.ts`). Check a new release locally: `PPW_XLSX=path/to/workbook.xlsx npm test` |
| Network topologies, MTU and latency rules | `engine/knowledge/designer.json` (`physicalNetwork`); racks, checks and the drawing in `vcf9/src/network.ts` |
| The design document and workbook | `vcf9/src/report.ts` (one model; Word and PDF from `studio/src/export`, print page in `vcf9/src/print.ts`) |
| Add or change a rack component (ToR, management switch, patch panel, firewall, PDU…): units, power, ports | `engine/knowledge/components.json` (`rackComponents`, with its source and date); the default kit is `defaultKit` there. Kit logic in `vcf9/src/components/catalog.ts` |
| How a rack component looks in the Pro rack elevations (its front panel at each zoom) | `vcf9/src/components/faces.ts` (`FACES`: one function per face; a component names its face in `components.json`); servers: `serverFace` |
| Add a VCF add-on, or change where an add-on's appliances go | A module in `engine/src/addons/` (hooks: first instance, each instance, each NSX Manager, each cluster, the fleet) and a line in `ADDONS` (`addons/index.ts`); sizes in `engine/knowledge/addons.json` or `management.json`; its settings in `Settings` (`engine/src/types.ts`) | Golden tests must stay identical unless the change is meant to move numbers |
| Change where a stretched cluster's vSAN witness goes (Auto order, what's flagged) | `vcf9/src/witness.ts` (placement); the checks in `evaluate` (`vcf9/src/engine.ts`); the appliance load in `engine/src/addons/witness.ts`; sizes in `engine/knowledge/management.json` (`witness`) | The witness test in `engine/test/vcf9.test.ts` |
| VCF Design Studio Pro (desktop app, `/vcf-design-studio-pro/`): the shell (header, side menu, form pane, tabs, canvas) | `vcf9/src/pro/main.ts`; page `vcf-design-studio-pro/index.html`, layout `vcf-design-studio-pro/pro.css`. It shares the engine, cards, panels and outputs (`vcf9/src/app.ts`) with the classic page |
| Pro: add a theme | A token file in `vcf-design-studio-pro/themes/` (copy `light.css`), its `<link>` in the page, a line in `THEMES` (`vcf9/src/pro/themes.ts`) |
| Pro: add a tab, or a diagram | `TABS` in `vcf9/src/pro/views.ts` (a diagram, or the panels a page shows); a diagram is a module with the `Diagram` shape (`vcf9/src/pro/diagrams/types.ts`) and a line in `DIAGRAMS` (`diagrams/index.ts`) |
| Pro: add detail that shows as you zoom in (semantic zoom) | The diagram's `layers` (each with the zoom it shows from) and `c.on(layer)` in its `draw`; keep the layout the same at every zoom and draw deep layers only where `visible()` |
| Pro: a side-menu icon or count | `ICON` and `COUNT` in `vcf9/src/pro/nav.ts` (new cards appear on their own); icons in `vcf9/src/pro/icons.ts` |
| Pro: the IP and DNS plan grid (filters, paste from Excel, Enter to move down) | `vcf9/src/pro/ipgrid.ts` (`ipGrid`, `gridRows`, `EDIT_COLS`); paste and keys in `vcf9/src/pro/main.ts` (`pasteGrid`); the cell checks are the plan's `issues` (`vcf9/src/ipplan.ts`) |
| Pro: the Export menu (outputs from the header) | `toggleExport` / `renderExport` in `vcf9/src/pro/main.ts`; each output is still made by `output()` in `vcf9/src/app.ts` |
| External datastores (TiB per cluster) and a storage system's effective capacity | Sizing in `vcf9/src/engine.ts` (`ext`, `arrays`); the form in `vcf9/src/cards/fleet.ts` (`storageCells`) and `cards/storage.ts`; operations in `vcf9/src/ops.ts` (`extOp`); older percentage designs convert in `convertOld` (`vcf9/src/app.ts`) |
| Host networks per rack or across racks | The site's Host networks (`hostNets` in `siteRacks`, `vcf9/src/ops.ts`: it sets the topology, l3 or l2); a cluster's `netShare` (`vcf9/src/design.ts`), honoured in `plan` (`vcf9/src/ipplan.ts`, the rack groups) | The host networks test in `engine/test/vcf9.test.ts` |
| Pro Network, Storage and Identity diagrams | `vcf9/src/pro/diagrams/netlogical.ts` (management networks, north/south, host networking), `storagemap.ts` (clusters, storage systems, capacity), `access.ts` (sign-in path, roles, break-glass); listed in `DIAGRAMS` | The "every network, storage system and sign-in component" test in `engine/test/pro.test.ts` |
| HCX site pairs and service meshes | `HcxD` (`vcf9/src/design.ts`); placement and checks in `vcf9/src/hcx.ts`; appliance load in `engine/src/addons/hcxVcf9.ts` (sizes in `addons.json` `hcxVcf9`); operations in `hcxSet` (`vcf9/src/ops.ts`); the card `vcf9/src/cards/hcx.ts`; addresses in `plan` (`vcf9/src/ipplan.ts`) | `engine/test/hcx.test.ts` |
| NSX Federation (locations, Global Managers, RTEPs, checks) | `FederationD` (`vcf9/src/design.ts`); rules and placement in `vcf9/src/federation.ts`; appliance load in `engine/src/addons/federation.ts` (NSX Manager sizes); operations in `federationSet` (`vcf9/src/ops.ts`); its own card and menu entry (`vcf9/src/cards/federation.ts`, below NSX); addresses and RTEP networks in `plan` (`vcf9/src/ipplan.ts`) | `engine/test/federation.test.ts` |
| Typed DNS names per component | `plan.hosts` (`vcf9/src/design.ts`); the `host` operation in `planUpdate` (`vcf9/src/ops.ts`); `hostOf` and the repeat check in `plan` (`vcf9/src/ipplan.ts`); the cell in `addrRow` (`vcf9/src/pro/ipgrid.ts`) | `engine/test/review.test.ts` |
| A cluster's distributed switches (own or shared in the domain, uplinks or LAG) | `vds` and `lag` on `ClusterD` (`vcf9/src/design.ts`); names in `objectNames` (`vcf9/src/objects.ts`); checks in `evaluate` (`vcf9/src/engine.ts`); the cells in `vdsCells` (`vcf9/src/cards/fleet.ts`) | The distributed switches test in `engine/test/pro.test.ts` |
| External storage controllers (active/active, ALUA) and multipathing in the HLD | `controllers` on `ArrayD` (`vcf9/src/design.ts`); the card `vcf9/src/cards/storage.ts`; `multipathing` in `vcf9/src/report.ts` | The controllers test in `engine/test/pro.test.ts` |
| Disaster recovery (protections, methods and their rules, Protection and Recovery appliances) | Types in `vcf9/src/design.ts` (`DrD`, `ProtectionD`); rules, names and appliance counts in `vcf9/src/dr.ts`; checks and room in `drEval` (`vcf9/src/engine.ts`); appliance load in `engine/src/addons/protection.ts`; sizes and limits in `engine/knowledge/addons.json` (`protectionRecovery`); the card `vcf9/src/cards/dr.ts`; operations in `vcf9/src/ops.ts` (`protectionSet`); the diagram `vcf9/src/pro/diagrams/dr.ts`; addresses and the replication network in `plan` (`vcf9/src/ipplan.ts`) | `engine/test/dr.test.ts` |
| FC switches: which racks get them, and the question asked first | `usesFc` and `FC_PAIR` (`vcf9/src/design.ts`); placement per rack in `layoutOf` (`vcf9/src/network.ts`, `Rack.fc`); the question in `vcf9/src/fcswitch.ts`, asked by `run` in both pages (`ask` in `vcf9/src/app.ts`) | The storage cabling test in `engine/test/pro.test.ts` |
| Pro diagrams: what a click opens | `data-jump` on the drawn element: `"fleet"` / `"nsx"` / `"storage"` with `data-el` open that form section; `"ip"` with `data-addr` (the address rows' keys, as JSON) and `data-label` opens just those rows in the IP and DNS plan (`grid.only`, `vcf9/src/pro/ipgrid.ts`; handled in `jump`, `vcf9/src/pro/main.ts`) | The "opens its own rows" test in `engine/test/pro.test.ts` |
| Racks shared across instances and fleets at a site (Auto), or racks of its own | `ownRacks` on `InstanceD` and `FleetD` (`vcf9/src/design.ts`, set in `vcf9/src/ops.ts`); `poolOf` and `Rack.pool` in `vcf9/src/network.ts` | The rack tests in `engine/test/vcf9.test.ts` |
| What a new design starts as (blank in the desktop app, a fleet with a workload domain on the one-page designer) | `blankDesign` and `newDesign` (`vcf9/src/design.ts`); the app picks with `setFresh` (`vcf9/src/app.ts`, called in `vcf9/src/pro/main.ts`); the empty prompt and draw-in in `renderView` (`vcf9/src/pro/main.ts`) and `.firstrun` / `.wow` in `vcf-design-studio-pro/pro.css` | The blank start test in `engine/test/pro.test.ts` |
| Pro AI assistant: what it can read, its tools, its instructions, its section | Files in `vcf9/src/ai/files.ts` (RVTools via the engine's reader, the Planning and Preparation Workbook by its named cells, tables, text, Word, PDF and images) and `vcf9/src/ai/sheet.ts` (SheetJS); tools in `vcf9/src/ai/tools.ts` (a new ability is a new tool; the ops guide is `OPS_GUIDE`, what it reads is `designView`, the choices `reference`, the IP plan `ipView`: a new part of the design, or a new field in `ops.ts`, goes into all that apply, and a test fails when an add kind is missing from the guide); instructions, the loop and stand-in names (`swapFor`: customer, DNS domain, sites, fleets, instances, named domains, identity details, DNS/NTP/directory server addresses) in `vcf9/src/ai/assistant.ts`; instance and domain labels everywhere come from `instDomName`/`domLabel` in `vcf9/src/design.ts`; the section's HTML in `vcf9/src/ai/panel.ts`, its events in `vcf9/src/pro/ai.ts`; engine host counts for a workload in `hostsFor` (`vcf9/src/engine.ts`). Providers are shared: `studio/src/ai/providers.ts`; Claude's prices (for the cost shown under each answer) are `PRICES` in `studio/src/ai/connector.ts`, with their source and date, and its prompt caching is `anthropicBody` there. Conversations must stay append-only for Claude's preserved thinking: the instructions and tools never change within a conversation, new context (the design now) goes in a new message, and anything that shortens or drops older messages drops the thinking after it (`dropThinking`); a refused conversation is resent once with `recover` (tests "Preserved thinking" in `engine/test/pro-ai.test.ts`) | `engine/test/pro-ai.test.ts` (stand-in model; the golden five-data-center case) |
| Pro Logical diagram: what a cluster shows (components and their family colour), site columns and slots, the bottom bands | `vcf9/src/pro/diagrams/logical.ts` (`chipsOf` for components, `famOf` and `FAM_PRINT` for colours; instances placed by a skyline per site slot; each fleet's Operations and Automation bands across all its instances' columns); the page colours are the `--fam-*` tokens in each theme (`vcf-design-studio-pro/themes/*.css`). A new add-on shows by itself (its appliances carry `cat: "addon"`) | The Logical diagram test in `engine/test/pro.test.ts` |
| FC switches added for Fibre Channel storage, and the storage cabling on the Pro Physical diagram | `usesFc` / `FC_PAIR` in `vcf9/src/design.ts`, `Rack.fc` in `vcf9/src/network.ts`; figures in `engine/knowledge/components.json` (`fcsw`); cabling in `vcf9/src/pro/diagrams/physical.ts` (the storage column right of the racks: FC bus and trunk, fabric trunk, one line per system) |
| Pro: run the engine somewhere else (a server) | `vcf9/src/pro/adapter.ts` (`EngineAdapter`: the app takes a result now or later) |
| Styles | `vcf9-design-studio/vcf9.css` (`designer.css` is the EVS designer's, copied) |

After any change: `npm run build` (writes `vcf9-design-studio/app/`, committed), `npm test`, `npm run typecheck`.

## Golden tests

`engine/golden/` holds locked outputs, recorded from the live VCF Sizing page's engine. The live page's
engine, the TypeScript engine and the browser build must all reproduce them. When you change sizing on
purpose, re-record with `npm run golden:record`, and say in the commit which numbers moved and why.

Unsanitized customer RVTools exports never go in the repo: list them in `engine/test/private.local.json` and their
outputs land in `engine/golden-private/` (both git-ignored).

Sanitized real exports (names, domains, users and addresses replaced) live in `engine/fixtures/_rvtools/`, with
their locked outputs in `engine/fixtures/_rvtools/golden/`. The golden tests read them through SheetJS, each file
alone and all together. The folder name starts with `_` so Jekyll leaves it off the published site; the repo
itself is public, so only add files that are fully sanitized. `npm run golden:record` re-records them too.

## Don't touch from here

The blog (`blog/`, see `blog/AGENTS.md`), and the EVS Advanced Designer (`evs-sizing/`) and VCF Sizing pages. VMC Advanced Designer is changed only on request (see the rows above).

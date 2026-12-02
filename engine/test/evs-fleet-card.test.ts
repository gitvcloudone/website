// Amazon EVS Advanced Designer, fleet card pass (1 Dec 2026, David): Storage and Memory tiering below Host type; External storage as
// one choice; deployment profile, Log Management and VCF Automation per fleet; the fleet card's notes gone and its fields aligned;
// memory tiering ticked per cluster; host-based fleets grow and shrink at their tail instead of saying "no room to grow".
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { loadEvsNew } from "../baseline/evs.mjs";

const page = readFileSync(new URL("../../evs-sizing/index.html", import.meta.url), "utf8");
const evs: any = loadEvsNew(page);
const S = (o: any = {}) => ({ ...JSON.parse(JSON.stringify(evs.DEFAULTS)), ...o });
const fnSrc = (name: string) => { const i = page.indexOf(`function ${name}(`); assert.ok(i > 0, name); let d = 0, j = page.indexOf("{", i);
  for (; j < page.length; j++) { if (page[j] === "{") d++; else if (page[j] === "}" && --d === 0) break; } return page.slice(i, j + 1); };

test("Fleet card pass: Storage, then Memory tiering, below Host type; the deployment profile card is gone", () => {
  const at = (h: string) => page.indexOf(`<h2>${h}`);
  assert.ok(at("Host type") > 0 && at("Host type") < at("Storage") && at("Storage") < at("Memory tiering") && at("Memory tiering") < at("VCF fleet design"));
  assert.equal(at("VCF deployment profile"), -1);
  assert.doesNotMatch(page, /id="profile" data-k="profile"|id="logMgmt"|id="vcfAutomation"/);
});

test("Fleet card pass: External storage is one choice (None, All clusters, Chosen clusters); saved designs map as they sized", () => {
  assert.match(page, /<select id="extMode"><option value="none">None \(vSAN only\)<\/option><option value="all">All clusters<\/option><option value="cluster">Chosen clusters \(set in VCF fleet design\)<\/option><\/select>/);
  assert.doesNotMatch(page, /id="extOn"|<select id="extScope"/, "the checkbox and the Applies to select are gone");
  const m = /const extModeOf = (\(s\) => [^;]+);/.exec(page); assert.ok(m);
  const extModeOf = vm.runInNewContext(m![1]);
  assert.equal(extModeOf({ extScope: "cluster", extOn: true }), "cluster");
  assert.equal(extModeOf({ extScope: "global", extOn: true }), "all");
  assert.equal(extModeOf({ extScope: "global", extOn: false }), "none");
  assert.equal(extModeOf({}), "none");
  assert.match(page, /S\.extScope = v === "cluster" \? "cluster" : "global"; S\.extOn = v === "all";/);
});

test("Fleet card pass: deployment profile, Log Management and VCF Automation per fleet; nothing set sizes as before", () => {
  const hb = { sizeBy: "hosts", hbLayout: [[4, 8], [4, 8]], envRole: { "2": "fleet" } };
  const r0 = evs.hostCapacity(S(hb));
  assert.deepStrictEqual(r0.sddcs.map((x: any) => x.mgmt.profile), ["HA Small", "HA Small"]);
  const r = evs.hostCapacity(S({ ...hb, fleetProfile: { "2": "HA Large" }, fleetLog: { "2": false }, fleetAuto: { "2": true } }));
  assert.deepStrictEqual(r.sddcs.map((x: any) => x.mgmt.profile), ["HA Small", "HA Large"], "fleet 2 on HA Large, fleet 1 still Auto");
  const items = (i: number) => r.sddcs[i].mgmt.items.map((q: any) => q.name).join(" | ");
  assert.match(items(0), /Log Management/); assert.doesNotMatch(items(1), /Log Management/, "Log Management off in fleet 2 only");
  assert.match(items(0), /without VCF Automation/); assert.match(items(1), /VCF Automation included/, "VCF Automation (off by default) on in fleet 2 only");
  // a saved design's design-wide profile is every fleet's starting value
  assert.deepStrictEqual(evs.hostCapacity(S({ ...hb, profile: "HA Medium" })).sddcs.map((x: any) => x.mgmt.profile), ["HA Medium", "HA Medium"]);
  // the fleet card: a Deployment profile select and the two toggles on every fleet's row; the design keeps them
  for (const a of ["data-fprof", "data-flog", "data-fauto"]) assert.ok(page.includes(a), a);
  assert.match(page, /fleetProfile: \{\}, fleetLog: \{\}, fleetAuto: \{\}/);
  assert.match(page, /S\.fleetProfile = fm\(src\.fleetProfile/);
});

test("Fleet card pass: the notes are gone, host-based hides environment and cluster counts, the environments box shows any count", () => {
  for (const id of ["fleetnote", "mgmtnote", "profhint", "addonload"]) assert.doesNotMatch(page, new RegExp(`id="${id}"`), id);
  assert.doesNotMatch(page, /no room to grow/);
  assert.doesNotMatch(page, /set per fleet below/);
  assert.match(page, /<label class="f wl-only" id="sddcCountWrap">/); assert.match(page, /<label class="f wl-only" id="wlClustersWrap">/);
  assert.match(page, /Array\.from\(\{ length: 64 \}, \(_, i\) => `<option value="\$\{i \+ 1\}">/, "a count past 12 (from + Workload domain) shows instead of a blank box");
  assert.match(page, /\$\("edgeSize"\)\.options\[0\]\.textContent = `Auto \(\$\{EDGE_NAME\[e\.size\]\}\)`/, "Edge size names what Auto picks");
});

test("Fleet card pass: memory tiering is ticked per cluster; a policy with tiering On tiers its clusters, Off keeps them untiered", () => {
  assert.doesNotMatch(page, /id="tiersel"/); assert.match(page, /data-tiercl="\$\{k\}:\$\{c\}"/);
  const G = [{ id: 1, name: "Apps", include: true, opts: { place: "auto" }, values: { vms: 800, vcpu: 3200, vramGiB: 12800, usedTiB: 80, allocTiB: 80, templTiB: 0 } },
    { id: 2, name: "SQL", include: true, opts: { place: "sddc:2" }, values: { vms: 40, vcpu: 320, vramGiB: 2560, usedTiB: 20, allocTiB: 20, templTiB: 0 } }];
  const pol = (tier: string) => ({ id: "c-t", name: "Tiered", ver: 0, tier, values: { ...Object.fromEntries([...Object.keys(evs.CLASSIC), "growth", "protection"].map(k => [k, evs.DEFAULTS[k]])) } });
  const on = evs.size(S({ tierOn: true, policyEnv: { "2": pol("on") } }), G);
  const sql = on.sddcs[1].clusters.filter((c: any) => c.groups.includes("SQL"));
  assert.ok(sql.length && sql.every((c: any) => c.tier), "On: tiered without a pick");
  assert.ok(!on.sddcs[0].clusters.some((c: any) => c.tier), "other clusters aren't");
  assert.ok(!evs.size(S({ tierOn: false, policyEnv: { "2": pol("on") } }), G).sddcs.some((x: any) => x.clusters.some((c: any) => c.tier)), "only with memory tiering on");
});

test("Fleet card pass (host-based): a fleet grows and shrinks at its tail; edited domains keep their clusters", () => {
  // fleetGrow from the page, on stand-ins for the page's layout helpers (environments in S.hbLayout, a fleet starts at envRole "fleet")
  const ctx: any = { S: { hbLayout: [] as number[][], envRole: {} as any, maxCluster: 32, hostsPerInstance: 32 }, SDDC_MAX_CLUSTER: 32, Math };
  vm.createContext(ctx);
  vm.runInContext(`
    const envMax = (s) => Math.max(1, Math.min(32, Math.round(+s.hostsPerInstance || 32)));
    const hbLayout = () => S.hbLayout.map(l => l.slice());
    const setLayout = (L) => { S.hbLayout = L.filter(x => x.length).map(x => x.map(n => Math.max(1, Math.round(+n)))); };
    const fleetEnvs = (n) => { const out = []; let f = 0; for (let k = 1; k <= n; k++) { if (k === 1 || S.envRole[k] === "fleet") f++; (out[f - 1] || (out[f - 1] = [])).push(k); } return out; };
    const renumber = (fn) => { const o = {}; for (const [k, v] of Object.entries(S.envRole)) { const n = fn(+k); if (n > 0) o[n] = v; } S.envRole = o; };
    const insertEnv = (at) => renumber(k => k >= at ? k + 1 : k);
    const removeEnv = (at) => renumber(k => k === at ? 0 : k > at ? k - 1 : k);
    const setRole = (k, role) => { if (role === "wld") delete S.envRole[k]; else S.envRole[k] = role; };
    ${fnSrc("fleetGrow")}
    globalThis.fleetGrow = fleetGrow;`, ctx);
  const J = (v: any) => JSON.parse(JSON.stringify(v));   // plain copies (the vm context has its own Array)
  const set = (L: number[][], roles: any = {}) => { ctx.S.hbLayout = L; ctx.S.envRole = roles; };
  // fleet 1: Management 4 + 28, WLD-01 at 10 (edited to 6 + 4); fleet 2 after it
  set([[4, 28], [6, 4], [4, 8]], { 3: "fleet" });
  ctx.fleetGrow(1, 30);   // WLD-01 fills to 32 (22 more), then a new WLD-02 takes 8
  assert.deepStrictEqual(J(ctx.S.hbLayout), [[4, 28], [6, 26], [8], [4, 8]]);
  assert.deepStrictEqual(J(ctx.S.envRole), { 4: "fleet" }, "fleet 2 moves along");
  ctx.fleetGrow(1, -12);   // fewer: WLD-02 goes (8), then 4 come off WLD-01's last cluster
  assert.deepStrictEqual(J(ctx.S.hbLayout), [[4, 28], [6, 22], [4, 8]]);
  assert.deepStrictEqual(J(ctx.S.envRole), { 3: "fleet" });
  ctx.fleetGrow(2, 40);   // fleet 2: its management domain fills to 32 (last cluster first), then WLD-01 for the rest
  assert.deepStrictEqual(J(ctx.S.hbLayout), [[4, 28], [6, 22], [4, 28], [20]]);
  ctx.fleetGrow(1, -1000);   // a fleet never loses its management cluster
  assert.deepStrictEqual(J(ctx.S.hbLayout[0]), [1]); assert.equal(ctx.S.hbLayout.length, 3);
  // the page: a cluster typed past its environment's hosts grows the fleet's tail; the fleet's host total does the same
  assert.match(page, /if \(v > mx - others\) \{ const fit = Math\.max\(1, mx - others\); L\[i\]\[j\] = fit; setLayout\(L\); fleetGrow\(fleetOf\(S, i \+ 1\), v - fit\); return true; \}/);
  assert.match(page, /if \(hbEmpty\(\) \|\| !cur\) setFleetHosts\(f, v, fleetSplitOf\(f\)\); else fleetGrow\(f, v - cur\);/);
});

test("Fleet card: each cluster row is its name line, then labelled settings that wrap (the name never shares a grid with five columns)", () => {
  // 1 Dec: with external storage per cluster, a five-column grid squeezed the cluster name column to 0 px in the 668 px card
  assert.doesNotMatch(page, /grid-template-columns: minmax\(0, 1fr\) 150px 170px minmax\(150px, 260px\) 74px/);
  assert.match(page, /\.advr \.cs \{ display: flex; flex-wrap: wrap;/);
  assert.match(page, /<div class="advr" data-clrow="\$\{k\}:\$\{c\}"><div class="cn"><b>\$\{CN\(k, c\)\}<\/b>/);
  assert.match(page, /cc\("Host type", hostSel\(c\)\)\}\$\{cc\("Sizing policy", polCell\(c, cl\)\)\}\$\{exC \? `<span class="cc">\$\{extCell\(c\)\}<\/span>` : ""\}/);
});

test("Fleet card: domain settings are labelled above their controls; host-based fleets lead with their hosts", () => {
  // 1 Dec (David): the domain row mixed labels beside and above controls, so they sat at different heights
  assert.match(page, /<div class="dc">\s*<label class="cc"><span>Region<\/span><select data-reg=/);
  assert.match(page, /<label class="cc"><span>Sizing policy<\/span>\$\{polSelect\(`data-poldom=/);
  assert.match(page, /<label class="cc" data-edgecc="\$\{k\}"><span>Edge pairs<\/span><input type="number" data-epairs=/);
  assert.match(page, /<label class="cc"><span>Edge size<\/span><select data-esize=/);
  assert.match(page, /\.envh \.dc \.cc > select, \.envh \.dc \.cc > input, \.advr \.cc > select, \.advr \.cc > input[^{]*\{ height: 34px;/);
  // the fleet's hosts decide its environments, so they come first, named after the fleet, with the layout they give
  const i = page.indexOf('<div class="fhosts">'), j = page.indexOf('<div class="row fleetctl"');
  assert.ok(i > 0 && i < j, "hosts band before the fleet's name, policy and profile");
  assert.match(page, /<span>Hosts in \$\{esc\(fleetLabel\(S, f\)\)\}<\/span><input type="number"[^>]*data-fhosts=/);
  assert.match(page, /→ \$\{ks\.length\} EVS environment/);
  assert.doesNotMatch(page, /Hosts in fleet \$\{f\}/);
});

test("Fleet card: fleet, domain and cluster names are told apart by size and colour (domains by role), in both themes", () => {
  assert.match(page, /\.fleetb > summary > b \{ font-size: 17px; color: var\(--accent\); \}/);
  assert.match(page, /\.envb\.dmgmt input\.ename \{ font-size: 15px; font-weight: 700; color: var\(--accent\); \}/);
  assert.match(page, /\.envb\.dwld input\.ename \{ font-size: 15px; font-weight: 700; color: var\(--wld\); \}/);
  assert.match(page, /\.advr \.cn > b \{ font-family: var\(--mono/);
  assert.match(page, /--wld: #0f8b8d;/); assert.match(page, /\[data-theme="dark"\] \{[^}]*--wld: #3cc4c6;/, "teal in light and dark");
  assert.match(page, /<div class="envb \$\{roleOf\(SV\(\), k\) === "wld" \? "dwld" : "dmgmt"\}" data-env="\$\{k\}">/);
});

test("Topology: fleets, domains, clusters and Edge clusters link to their place in the VCF fleet design card (page only)", () => {
  assert.match(page, /const go = \(to, label\) => opts\.print \? "" : ` data-goto="\$\{to\}" class="tgo" tabindex="0" role="link"/, "links only on the page, never in the report");
  for (const to of ["env:\\$\\{i \\+ 1\\}", "edge:\\$\\{i \\+ 1\\}", "cl:\\$\\{i \\+ 1\\}:\\$\\{k \\+ 1\\}", "fleet:\\$\\{f\\}"]) assert.match(page, new RegExp(`go\\(\`${to}\``), to);
  // the targets in the left pane, and the handler: the topology, the enlarged view and the keyboard
  for (const a of ['data-env="${k}"', 'data-clrow="${k}:${c}"', 'data-edgecc="${k}"', 'data-fleet="${f}"']) assert.ok(page.includes(a), a);
  assert.match(page, /function goFleet\(to\) \{/);
  assert.match(page, /\$\("diagram"\)\.addEventListener\("click", e => \{ const t = e\.target\.closest\("\[data-goto\]"\); if \(t\) goFleet\(t\.dataset\.goto\); else openOv\(\); \}\);/);
  assert.match(page, /\$\("ovvp"\)\.addEventListener\("click", e => \{ const t = e\.target\.closest\("\[data-goto\]"\); if \(t\) goFleet\(t\.dataset\.goto\); \}\);/);
  assert.match(page, /if \(e\.key !== "Enter" && e\.key !== " "\) return;/);
  assert.match(page, /scroll-margin-top: 84px;/, "lands clear of the site banner");
});

test("Regions inherit: project, then fleet, then domain; clusters are in their domain's region", () => {
  // 2 Dec (David): a fleet's region applies to every domain in it unless a domain picks its own
  const regionOf = (s: any, k: number) => evs.sddcRegionOf ? evs.sddcRegionOf(s, k) : null;
  const m = /const fleetRegionOf = [^\n]+\nconst sddcRegionOf = [^\n]+\nconst otherRegion = [^\n]+/.exec(page); assert.ok(m, "the three helpers");
  const ctx: any = { fleetOf: (s: any, k: number) => (k >= 3 ? 2 : 1) }; vm.createContext(ctx); vm.runInContext(m![0] + "; globalThis.r = { fleetRegionOf, sddcRegionOf, otherRegion };", ctx);
  const s = { region: "us-east-1", fleetRegion: { 2: "eu-central-1" }, sddcRegion: { 4: "eu-central-2" } };
  assert.equal(ctx.r.sddcRegionOf(s, 1), "us-east-1", "fleet 1: the project's");
  assert.equal(ctx.r.sddcRegionOf(s, 3), "eu-central-1", "fleet 2's domains: the fleet's");
  assert.equal(ctx.r.sddcRegionOf(s, 4), "eu-central-2", "a domain's own beats its fleet's");
  assert.equal(ctx.r.otherRegion(s, 1), false); assert.equal(ctx.r.otherRegion(s, 3), true);
  assert.equal(ctx.r.sddcRegionOf({ region: "" }, 1), "");
  void regionOf;
  // the page: a Region select on each fleet; a domain's select inherits its fleet's (or the project's) and says which
  assert.match(page, /<label class="f">Region<select data-freg="\$\{f\}"/);
  assert.match(page, /\$\{regionOpts\(reg, fleetRegionOf\(S, nm\.fleet\), \(S\.fleetRegion \|\| \{\}\)\[String\(nm\.fleet\)\] \? "fleet" : "project"\)\}/);
  assert.match(page, />Inherit from \$\{from\}\$\{ri \? ": " \+ esc\(ri\.name\) : ""\}<\/option>/);
  assert.match(page, /if \(rg\.value && rg\.value !== fleetRegionOf\(S, fleetOf\(S, \+k\)\)\) t\[k\] = rg\.value; else delete t\[k\];/, "a domain stores only a region that differs from what it inherits");
  assert.match(page, /S\.fleetRegion = Object\.fromEntries\(Object\.entries\(src\.fleetRegion/, "saved and loaded");
});

test("External storage on diskless hosts (r7i): the cluster rows show 100%, the service and the protocol; None can't apply", () => {
  // 2 Dec (David): with Chosen clusters, a diskless cluster showed only "all (diskless)", hiding its service and protocol
  assert.doesNotMatch(page, /<span class="hint">all \(diskless\)<\/span>/);
  // no share box on a diskless cluster (2 Dec, David): its tick is on and locked, and it shows the amount (TiB, GiB on hover)
  assert.match(page, /const on = dl \|\| extClOn\(o\), tib = cl \? \+cl\.extTiB \|\| 0 : 0;/);
  assert.match(page, /<span class="hint" title="\$\{nf\(tib \* 1024\)\} GiB">\$\{dl \? "" : "% → "\}\$\{nf\(tib, 1\)\} TiB<\/span>/);
  assert.match(page, /const share = dl \? amt/);
  assert.match(page, /data-exon="\$\{k\}:\$\{c\}" \$\{on \? "checked" : ""\} \$\{dl \? "disabled" : ""\}> External storage\$\{dl \? " \(no local disks\)" : ""\}/);
  assert.doesNotMatch(page, /value="100%" disabled/);
  assert.match(page, /\$\("extGlobal"\)\.style\.display = mode === "all" && anyDisks \? "" : "none";/, "no share slider when every cluster is diskless");
  assert.match(page, /const mgmtNfs = dl && c === 1 && roleOf\(SV\(\), k\) !== "wld";/);
  // a diskless management Cluster-1 keeps every protocol (another than NFS v3 means the Converge workflow, which the checks say); the
  // row says NFS v3 is what the VCF Installer deploys
  assert.match(page, />NFS v3 for the VCF Installer<\/span>/);
  // the Storage card: None disabled with a diskless host type, Service and Protocol stay in use, a line says why
  assert.match(page, /nOpt\.disabled = disk0;/); assert.match(page, /const mode = extModeOf\(S\), none = mode === "none" && !disk0;/);
  assert.match(page, /<p class="hint" id="extDl" hidden/);
});

test("External storage per cluster is ticked on each cluster, off by default; saved shares still count", () => {
  const G = [{ id: 1, name: "Apps", include: true, source: "manual", opts: { place: "auto" }, values: { vms: 800, vcpu: 3200, vramGiB: 12800, usedTiB: 300, allocTiB: 300, templTiB: 0 } }];
  const at = (o: any) => evs.size(S({ extScope: "cluster", extOn: true, extPct: 60, extCl: { 1: { 2: o } } }), G);
  const legacy = at({ pct: 50 }), ticked = at({ on: true, pct: 50 }), off = at({ on: false, pct: 50 }), none = evs.size(S({ extScope: "cluster", extOn: true, extPct: 60 }), G);
  assert.ok(legacy.fsxTiB > 0, "a saved share with no tick counts as ticked");
  assert.equal(ticked.fsxTiB, legacy.fsxTiB); assert.equal(ticked.hosts, legacy.hosts);
  assert.equal(off.fsxTiB, 0, "unticked keeps its share but uses none of it"); assert.equal(off.hosts, none.hosts);
  assert.equal(none.fsxTiB, 0, "Chosen clusters turns nothing on by itself");
  // unticked clusters show only the tick; a first tick starts at 100%
  assert.match(page, /if \(!on\) return `<span class="row excell" style="gap:4px">\$\{tick\}<\/span>`;/);
  assert.match(page, /if \(xo\) \{ o\.on = xo\.checked; if \(xo\.checked && !\(\+o\.pct > 0\)\) o\.pct = 100;/);
});

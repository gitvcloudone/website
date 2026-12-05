// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// The AI assistant's tools in VCF Design Studio Pro: read the design, read the architect's files, size a workload with the engine,
// check the design, and propose changes. A proposal is a list of the same operations the form sends (ops.ts), applied to a draft
// copy so the architect sees the result before anything changes. Host counts, licensing and checks always come from the engine.
// No DOM; tested with a stand-in API.
                                           
import { walk, fleetName, instName, domName, clName, hostSites, rackOf, siteAt, storageOf, hostTypeOf, newPlan } from "../design.js";
import { apply } from "../ops.js";
                                    
import { design as run, hostsFor } from "../engine.js";
                                           
import { layout } from "../network.js";
                                                                    
                                         
import { describe } from "./files.js";

/** One batch of changes the assistant proposed, as the architect sees it. */
                                                                        
                          
                                                                                                             
                                                                 
 
                                                                                                       

const r1 = (n        ) => Math.round(n * 10) / 10;

/** The design as the assistant reads it: ids to name things by, every choice that shapes sizing, and the engine's numbers. */
export function designView(d        , r         = run(d)) {
  const L = layout(d, r), byCl = new Map(r.clusters.map(c => [c.id, c])), P = { ...newPlan(), ...d.plan };
  return {
    project: { customer: d.project.customer || "", dns_domain: P.domain || "" },
    average_vm: d.avgVm, sizing_policy: d.policy.name,
    host_types: d.hostTypes.map(h => ({ id: h.id, name: h.name, sockets: h.sockets, cores_per_socket: h.cores, ram_gb: h.ramGB, nics: `${h.nics} × ${h.nicGbps} GbE`, vsan_drives: h.nvme ? `${h.nvme} × ${h.nvmeTB} TB NVMe` : "none", default: h.id === d.defaultHost })),
    sites: d.sites.map(s => { const R = rackOf(s, d), x = L.sites.find(y => y.id === s.id);
      return { id: s.id, name: s.name, witness_site: !!s.witness, dns_code: s.code || "", topology: s.topology || "auto", hosts_per_rack: s.hostsPerRack || "auto", rack_u: R.u,
        racks_as_fault_domains: s.fdRacks ?? "auto", racks_now: x?.racks.length || 0 }; }),
    storage_systems: d.arrays.map(a => ({ id: a.id, name: a.name, protocol: a.protocol, usable_tib: a.usableTiB, reduction: a.reduction, site: a.site || "" })),
    fleets: d.fleets.map((f, fi) => ({ id: f.id, name: fleetName(f, fi), site: f.site || "", profile: f.profile, vcf_automation: f.automation, log_management: f.logs, racks_of_its_own: !!f.ownRacks,
      instances: f.instances.map((inst, ii) => ({ id: inst.id, name: instName(inst, ii), site: inst.site || "", racks_of_its_own: !!inst.ownRacks,
        domains: inst.domains.map(dm => ({ id: dm.id, kind: dm.kind, name: domName(f, ii, dm), site: dm.site || "",
          clusters: dm.clusters.map((cl, ci) => { const o = byCl.get(cl.id);
            return { id: cl.id, name: clName(f, fi, ii, dm, ci), hosts: cl.hosts, engine_needs: o?.need ?? null, limited_by: o?.limiter || "", average_vms_that_fit: o?.vms ?? 0,
              host_type: hostTypeOf(d, cl).id, storage: storageOf(d, cl), fault_domains: cl.fd || 0, stretched: !!cl.stretched, edge_cluster: !!cl.edge,
              site: siteAt(d, f, inst, dm, cl) }; }) })) })) })),
    totals: { hosts: r.hosts, clusters: r.clusters.length, licensed_cores: r.lic.licCores, vsan_raw_tib: r.lic.rawVsan, average_vms_that_fit: r.vmsWld },
    must_fix: r.warnings.filter(w => w.lvl === "crit").map(w => w.t).slice(0, 20),
    to_review: r.warnings.filter(w => w.lvl === "warn").map(w => w.t).slice(0, 20),
  };
}

/** What a proposal changes, from the engine: hosts and racks before and after, the clusters, and anything that must be fixed. */
export function impact(before        , after        ) {
  const a = run(before), b = run(after), La = layout(before, a), Lb = layout(after, b);
  return { hosts: { before: a.hosts, after: b.hosts }, racks: { before: La.racks, after: Lb.racks }, licensed_cores: { before: a.lic.licCores, after: b.lic.licCores },
    clusters: b.clusters.map(c => ({ id: c.id, name: c.name, hosts: c.hosts, engine_needs: c.need, limited_by: c.limiter, short: c.short })),
    must_fix: b.warnings.filter(w => w.lvl === "crit").map(w => w.t).slice(0, 20) };
}

/** Ops whose ids name something added earlier in the same batch: "as" names it, "@name" uses it (in to, id, from or any value). */
function resolve(o                      , names                     )     {
  const swap = (v         )          => typeof v === "string" && v.startsWith("@") ? (names.get(v.slice(1)) ?? v)
    : Array.isArray(v) ? v.map(swap) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, swap(x)])) : v;
  const { as: _a, ...rest } = o; return swap(rest)      ;
}

const OPS_GUIDE = `Operations (each an object in "ops"):
- {"op":"add","kind":"site","name":"Dallas","as":"dal"} a site; {"op":"add","kind":"site","witness":true,"name":"Witness"} a witness site
- {"op":"add","kind":"fleet","as":"f2"} a fleet with its first instance and management domain (4-host management cluster)
- {"op":"add","kind":"instance","to":"<fleet id>","as":"i2"} another VCF instance in a fleet
- {"op":"add","kind":"domain","to":"<instance id>","hosts":8,"as":"w1"} a workload domain with one cluster of that many hosts
- {"op":"add","kind":"cluster","to":"<domain id>","hosts":6,"hostType":"<host type id>"} another cluster in a domain
- {"op":"add","kind":"hostType","template":"S"|"M"|"L"|"MX"} a host type; {"op":"add","kind":"array","name":"PowerStore","protocol":"nfs3"|"fc"|"iscsi"|"nvmetcp"|"nvmefc"|"nfs41"}
- {"op":"add","kind":"federation"} NSX Federation across every instance's management NSX Manager (needs two or more VCF instances; the Global Manager runs in the first, a standby in the second)
- {"op":"remove","id":"<id>"}
- {"op":"update","id":"<id>","values":{...}} with, by what the id names:
  site: name, code (DNS location code, e.g. dfw), block (its address block, a.b.c.d/nn), fdRacks (racks as vSAN fault domains for every vSAN cluster at the site: "auto" (what the clusters' protection needs, e.g. 7 for RAID-6), 0 off, or 3 to 8), topology ("auto","single","l3","l2","threetier"), hostsPerRack ("auto" or 1-64), rackU (4-60), powerKw
  fleet: name, site, profile ("Auto","HA Small","HA Medium","HA Large"), automation (true/false: VCF Automation), logs (true/false), ownRacks (true: racks of its own)
  instance: name, site, profile, ownRacks
  domain: name, site, env
  cluster: hosts, hostType, storage ("esa","osa" or a storage system id), fd (fault domains of this cluster's own, 0 or 3+: only when one cluster needs a different count from its site's fdRacks), stretched (true/false), site, site2 (a stretched cluster's second site), witness (witness site id), edge (true: runs NSX Edges)
  array: name, usableTiB, reduction, site
  "project": customer, notes; "plan": domain (the DNS domain), customer (the naming prefix); "avgVm": vcpu, ram, stor (GB)
Name something you add with "as" and use it later in the same list as "@name" (for example "to":"@f2", "values":{"site":"@dal"}).`;

export const TOOLS           = [
  { name: "get_design", description: "The design as it stands with your proposed changes so far (the draft): sites, host types, storage systems, fleets, instances, domains and clusters with their ids, and the engine's numbers (hosts, what limits each cluster, average VMs that fit, checks that must be fixed). Read it before proposing anything.",
    input_schema: { type: "object", properties: {} },
    run: (_i, ctx) => designView(ctx.draft) },
  { name: "list_files", description: "The files the architect added, each with its id, kind (rvtools, ppw for Broadcom's Planning and Preparation Workbook, table, text, pdf, image) and a one-line summary.",
    input_schema: { type: "object", properties: {} },
    run: (_i, ctx) => ctx.files.map(f => ({ id: f.id, name: f.name, kind: f.kind, note: f.note })) },
  { name: "read_file", description: "One file's contents as this tool can read them: an RVTools export's workload totals (VMs, vCPU, RAM GiB, used and allocated TiB, today's hosts and cores, CPU models, cluster names), a Planning and Preparation Workbook's filled input cells, a spreadsheet's sheets and first rows, or a document's text. VM-level rows of RVTools exports are never sent.",
    input_schema: { type: "object", properties: { id: { type: "string" }, part: { type: "integer", description: "For long text: 1 (default), 2, 3…" } }, required: ["id"] },
    run: (i, ctx) => { const f = ctx.files.find(x => x.id === i.id || x.name === i.id); if (!f) throw new Error(`No file ${i.id}. list_files shows them.`);
      const part = Math.max(1, Number(i.part) || 1); if (part > 1 && f.text) return { id: f.id, text: f.text.slice((part - 1) * 40_000, part * 40_000) || "(no more text)" };
      return describe(f); } },
  { name: "hosts_for_workload", description: "How many hosts a cluster in the draft needs to also run a workload, from the sizing engine (the cluster's policy, host type, storage and what it already runs), and what limits it. Use the totals from an RVTools file. Then set the cluster's hosts with propose_changes.",
    input_schema: { type: "object", properties: { cluster_id: { type: "string" }, vms: { type: "number" }, vcpu: { type: "number" }, ram_gib: { type: "number" }, used_tib: { type: "number" } }, required: ["cluster_id", "vms", "vcpu", "ram_gib", "used_tib"] },
    run: (i, ctx) => { const r = run(ctx.draft), x = hostsFor(r, String(i.cluster_id), { vms: Number(i.vms) || 0, vcpu: Number(i.vcpu) || 0, ramGiB: Number(i.ram_gib) || 0, usedTiB: Number(i.used_tib) || 0 });
      if (!x) throw new Error(`No cluster ${i.cluster_id} in the draft. get_design lists them.`);
      return { cluster_id: i.cluster_id, hosts_needed: x.hosts, limited_by: x.limiter, by_cpu: x.cpuH, by_ram: x.ramH, by_storage: r1(x.storH), minimum: x.floor }; } },
  { name: "check_design", description: "The draft's checks from the engine: what must be fixed, what to review, and notes.",
    input_schema: { type: "object", properties: {} },
    run: (_i, ctx) => { const r = run(ctx.draft); return { must_fix: r.warnings.filter(w => w.lvl === "crit").map(w => w.t), to_review: r.warnings.filter(w => w.lvl === "warn").map(w => w.t), notes: r.warnings.filter(w => w.lvl === "info").map(w => w.t).slice(0, 25) }; } },
  { name: "propose_changes", description: `Propose a batch of changes to the draft. They are checked like any edit; if one fails, nothing in the batch is taken and you get the reason. The architect sees every batch with its effect and applies them together. ${OPS_GUIDE}`,
    input_schema: { type: "object", properties: {
      summary: { type: "string", description: "One plain sentence: what this batch does and why." },
      sources: { type: "array", items: { type: "string" }, description: "Where customer facts came from (a file name, or 'the architect')." },
      ops: { type: "array", items: { type: "object" } } }, required: ["summary", "ops"] },
    run: (i, ctx) => {
      const list = Array.isArray(i.ops) ? i.ops                             : []; if (!list.length) throw new Error("No operations.");
      let d = ctx.draft; const names = new Map                (), done       = [], added                         = {};
      for (const [k, o] of list.entries()) {
        const op = resolve(o, names), a = apply(d, [op]);
        if (a.errors.length) throw new Error(`Operation ${k + 1} (${JSON.stringify(o).slice(0, 160)}): ${a.errors.join(" ")} Nothing in this batch was taken.`);
        if (o.as && a.added[0]) { names.set(o.as, a.added[0]); added[o.as] = a.added[0]; }
        d = a.design; done.push(op);
      }
      const before = ctx.draft; ctx.draft = d;
      ctx.batches.push({ summary: String(i.summary || "Changes"), ops: done, sources: Array.isArray(i.sources) ? i.sources.map(String) : [] });
      return { taken: done.length, new_ids: added, effect: impact(before, d) };
    } },
  { name: "discard_proposal", description: "Throw away every change proposed so far in this conversation and start again from the design as it is.",
    input_schema: { type: "object", properties: {} },
    run: (_i, ctx) => { ctx.draft = ctx.base; ctx.batches.length = 0; return "Discarded. The draft is the design as it is."; } },
  { name: "ask_user", description: "Ask the architect a question when you need something only they know (which file is which site, which site is the main one, names, how many fault-domain racks). Give 2 to 5 short options when there are obvious answers; they can also type their own. Ask one question at a time; the conversation waits for the answer.",
    input_schema: { type: "object", properties: { question: { type: "string" }, options: { type: "array", items: { type: "string" } } }, required: ["question"] },
    run: () => "asked" },
];
export const toolSpecs = ()             => TOOLS.map(({ name, description, input_schema }) => ({ name, description, input_schema }));
export { OPS_GUIDE, hostSites, walk };

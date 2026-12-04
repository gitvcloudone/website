// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// Physical diagram: each site's fabric and its racks as rack elevations, every component at its height in rack units: the rack kit
// (components/catalog.ts, drawn by components/faces.ts) at the top, then each server. Zoom in for each server's name and address and
// the switches' ports, then for each server's network connections and the networks in each rack (semantic zoom). The layout is the
// same at every zoom; deep layers are drawn only where you look. Clicking a server opens its cluster in the Fleet design section.
                                                   
import { visible } from "./types.js";
                                        
import { esc, nf } from "../../ui.js";
import { layout, PAGE, PRINT } from "../../network.js";
                                                            
import { plan, NET_LABEL } from "../../ipplan.js";
                                                         
import { fleetColor } from "../../design.js";
import { STORAGE_PROTOCOLS } from "../../../../engine/src/knowledge.js";
import { kitLines } from "../../components/catalog.js";
import { FC_PAIR } from "../../design.js";
import { FACES, serverFace } from "../../components/faces.js";

const FONT = `"Clarity City", "Segoe UI", Arial, sans-serif`;
/** workload domain colours: the theme's tokens on the page, the light theme's values in downloads */
export const DOM_PAGE = ["var(--dom1)", "var(--dom2)", "var(--dom3)", "var(--dom4)", "var(--dom5)", "var(--dom6)"];
export const DOM_PRINT = ["#096b6d", "#b02a7a", "#256b25", "#7a5230", "#4f5d75", "#5f6b0f"];
const UH = 11, RW = 210, GAP = 30, PER = 8, PAD = 20, LH = 9, HEAD = 30, X0 = PAD + 26;

export const physical          = {
  id: "physical", title: "Physical",
  layers: [
    { id: "racks", name: "Racks", minZoom: 0, hint: "sites, fabric, racks with every component at its height, clusters and storage" },
    { id: "hosts", name: "Servers", minZoom: 1.4, hint: "each server's name, address and host type; switch and patch panel ports; rack units" },
    { id: "network", name: "Network", minZoom: 2.4, hint: "each server's connections, and every rack's networks: VLANs and subnets" },
  ],
  draw: (v, c) => draw(v, c),
};

function draw({ d, r }      , c         )         {
  const C          = c.print ? PRINT : PAGE, L = layout(d, r), P = plan(d, r, L);
  const T = (x        , y        , s        , o                                                                = {}) =>
    `<text x="${x}" y="${y}" font-family='${FONT}' font-size="${o.size || 11}"${o.w ? ` font-weight="${o.w}"` : ""}${o.anchor ? ` text-anchor="${o.anchor}"` : ""} fill="${o.fill || C.ink}">${esc(s)}</text>`;
  const R = (x        , y        , w        , h        , o                                                                                           = {}) =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${o.rx ?? 4}" fill="${o.fill || C.panel}"${o.fo !== undefined ? ` fill-opacity="${o.fo}"` : ""} stroke="${o.stroke || C.line}" stroke-width="${o.sw || 1}"${o.dash ? ` stroke-dasharray="${o.dash}"` : ""}/>`;
  const ln = (x1        , y1        , x2        , y2        , col = C.net, sw = 1.2, dash = "") => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${col}" stroke-width="${sw}"${dash ? ` stroke-dasharray="${dash}"` : ""}/>`;
  const hostsOn = c.on("hosts"), netOn = c.on("network"), fleets = L.fleetNames.length > 1;
  const byName = new Map(r.clusters.map(x => [x.name, x]));
  // each domain's colour: management domains the accent blue, workload domains from the theme's list (--dom1 …) in design order
  const domColour = new Map                (); let wi = 0;
  for (const x of r.clusters) if (!domColour.has(x.domId)) domColour.set(x.domId, x.kind === "mgmt" ? C.mgmt : (c.print ? DOM_PRINT : DOM_PAGE)[wi++ % DOM_PAGE.length]);
  const domCol = (id        ) => domColour.get(id) || C.wld;
  // each cluster's external storage: principal system and external datastores, for the tag on its blocks
  const arrById = new Map(d.arrays.map(a => [a.id, a])), clById = new Map(r.clusters.map(x => [x.id, x]));
  const proto = (id        ) => { const a = arrById.get(id); return a ? (STORAGE_PROTOCOLS[a.protocol].ip ? STORAGE_PROTOCOLS[a.protocol].label.replace(/^VMFS on /, "").replace(/ v\d.*$/, "") : "FC") : ""; };
  const storTag = (id         ) => { const o = id ? clById.get(id) : undefined; if (!o) return "";
    return [...(!o.vsan && o.principal ? [`${proto(o.principal)} principal`] : []), ...(o.ext || []).map(x => `${proto(x.array)} ${nf(x.tib)} TiB`)].join(" · "); };
  const usesFc = (id         ) => { const o = id ? clById.get(id) : undefined; return !!o && [o.vsan ? "" : o.principal, ...(o.ext || []).map(x => x.array)].some(x => { const a = arrById.get(x); return !!a && !STORAGE_PROTOCOLS[a.protocol].ip; }); };
  // each cluster's hosts in order (names and addresses from the IP plan), handed out rack by rack in the layout's order
  const esx = new Map                    ();
  for (const a of P.addrs) if (a.comp === "esx" && a.owner) { const l = esx.get(a.owner) || []; l.push(a); esx.set(a.owner, l); }
  for (const l of esx.values()) l.sort((a, b) => (a.node ?? 0) - (b.node ?? 0));
  const taken = new Map                ();
  const nextHost = (clId        , n        ) => { const i = taken.get(clId) || 0; taken.set(clId, i + n); return (esx.get(clId) || []).slice(i, i + n); };
  // each rack's networks: the host networks whose parts are in it (with Layer 3 racks), else the site's
  const netsAt = (S      , k      )            => P.nets.filter(n => n.site === S.id && (n.parts ? n.parts.some(p => p.rack === k.name) || (!n.rack && n.parts.some(p => !p.rack)) : false));
  const out           = [];
  // vSAN witnesses that run on a cluster here (a third site with hosts), by that cluster
  const witOn = new Map                  (); for (const w of r.witnesses) if (w.onId) witOn.set(w.onId, [...(witOn.get(w.onId) || []), `${w.cluster} (${w.size})`]);
  let y = 46, W = 0;
  for (const S of L.sites) {
    const sname = d.sites.find(x => x.id === S.id)?.name || S.name || "Site";
    // where each rack's ToR and FC switches are, for the storage cabling drawn after the racks
    const rackAt = new Map                                                                ();
    // a rack holding a cluster on Fibre Channel storage has an FC switch pair on top of the site's kit
    const kitFc = kitLines([FC_PAIR, ...S.kit]);
    const kit = kitLines(S.kit), pdus = kit.filter(x => x.u === 0).reduce((a, x) => a + x.count, 0), rows           = [];
    for (let i = 0; i < S.racks.length; i += PER) rows.push(S.racks.slice(i, i + PER));
    const perRow = Math.min(PER, Math.max(1, S.racks.length)), rowW = perRow * RW + (perRow - 1) * GAP;
    W = Math.max(W, X0 + rowW + PAD, 900);
    // the site: its name and fabric; spines (or core and aggregation) over a bus that reaches every rack's ToR pair
    out.push(T(PAD, y, sname, { w: 600, size: 15 }), T(PAD + 8 + sname.length * 8.2, y, `${S.label}${S.auto ? " (Auto)" : ""} · ${nf(S.racks.length)} rack${S.racks.length === 1 ? "" : "s"} · ${S.rack.u}U, ${S.rack.kept}U for the rack kit${S.rack.budgetW ? ` · ${nf(S.rack.budgetW / 1000)} kW a rack` : ""}`, { size: 10.5, fill: C.muted }));
    y += 18;
    const cx = X0 + rowW / 2;
    if (S.topology !== "single") {
      const names = S.topology === "threetier" ? ["Core 1", "Core 2"] : ["Spine 1", "Spine 2"];
      names.forEach((n, i) => out.push(R(cx - 170 + i * 220, y, 120, 24, { stroke: C.net, fill: C.net, fo: 0.08 }), T(cx - 110 + i * 220, y + 16, n, { anchor: "middle", size: 10, w: 600, fill: C.net })));
      y += 24;
    }
    // the fabric: each spine drops straight onto the first row's bus, the bus spans the spines and every rack in the row, and
    // a trunk down the right-hand side carries it to the rows below
    // (a single rack with no spines has nothing to wire: its ToR pair is the whole fabric)
    const spX = S.topology !== "single" ? [cx - 110, cx + 110] : [], spY = y, trunkX = X0 + rowW + 12, wired = spX.length > 0 || S.racks.length > 1;
    if (spX.length) y += 14;
    let prevBus = 0;
    for (const row of rows) {
      const busY = y + 6, xs = row.map((_, i) => X0 + i * (RW + GAP)), more = rows.length > 1;
      const bx1 = Math.min(xs[0] + RW / 2, ...(prevBus ? [] : spX)), bx2 = more ? trunkX : Math.max(xs[xs.length - 1] + RW / 2, ...spX);
      const wires = [ln(bx1, busY, bx2, busY, C.net, 1.6)];
      if (!prevBus) for (const sx of spX) wires.push(ln(sx, spY, sx, busY, C.net, 1.6));
      else wires.push(ln(trunkX, prevBus, trunkX, busY, C.net, 1.6));
      if (wired) out.push(`<g data-net="fabric">${wires.join("")}</g>`);
      prevBus = busY;
      // Fibre Channel: SAN A and SAN B run along under the network bus, with a drop to each rack's FC switch pair
      const top = y + 20, bodyH = S.rack.u * UH;
      // the same VLANs and subnets in every rack: listed once, under the site's first rack
      const shareAll = S.topology !== "l3" && S.racks.length > 1;
      const nets = row.map(k => shareAll && k !== S.racks[0] ? [] : netsAt(S, k)), netH = Math.max(0, ...nets.map(n => n.length ? 16 + n.length * LH : 0));
      // fault-domain racks: a dashed box round each run of them
      for (let i = 0; i < row.length;) { const k = row[i]; let j = i; while (k.fdSet !== undefined && j + 1 < row.length && row[j + 1].fdSet === k.fdSet) j++;
        if (k.fdSet !== undefined) out.push(R(xs[i] - 8, top - 6, xs[j] - xs[i] + RW + 16, HEAD + bodyH + 30, { fill: "none", stroke: C.mgmt, dash: "5 3", rx: 8 }), T(xs[i] - 2, top + HEAD + bodyH + 20, `vSAN fault domains ${row[i].fd}–${row[j].fd}`, { size: 9, w: 600, fill: C.mgmt }));
        i = j + 1; }
      row.forEach((k, i) => {
        const x = xs[i], by = top + HEAD, fc = fleets && k.fi >= 0 ? fleetColor(k.fi) : "";
        if (wired) out.push(ln(x + RW / 2, busY, x + RW / 2, top, C.net));
        const here = { x, ix: x + 12, tor: []            , fc: []             }; rackAt.set(k.name, here);
        // the rack: frame, header, units
        out.push(R(x, top, RW, HEAD + bodyH + 6, { fill: C.bg, stroke: k.edge ? C.edge : C.ink, sw: 1.4, rx: 5 }));
        if (fc) out.push(`<rect x="${x + 1}" y="${top + 1}" width="${RW - 2}" height="4" rx="2" fill="${fc}"/>`);
        out.push(T(x + 8, top + 14, k.name, { w: 600, size: 10.5, fill: k.edge ? C.edge : C.ink }), T(x + RW - 8, top + 14, `${nf(k.hosts)} host${k.hosts === 1 ? "" : "s"}${k.fd ? ` · FD ${k.fd}` : ""}`, { anchor: "end", size: 9.5, fill: C.muted }),
          T(x + 8, top + 25, `${k.u + S.rack.kept + (k.fc ? S.fcU : 0)} of ${S.rack.u}U${k.w ? ` · ${nf(Math.round((k.w + S.rack.kitW + (k.fc ? S.fcW : 0)) / 100) / 10)} kW` : ""}${k.group ? ` · ${k.group}` : ""}`.slice(0, 48), { size: 8, fill: C.muted }));
        const deep = visible(c, x, top, RW, HEAD + bodyH + netH + 40);
        const ix = x + 12, iw = RW - 24;
        // vertical PDUs down both sides
        if (pdus) for (let p = 0; p < Math.min(pdus, 2); p++) out.push(FACES.pdu({ x: p ? x + RW - 9 : x + 3, y: by + 2, w: 5, h: bodyH - 4, label: "PDU", detail: false, C, font: FONT }));
        // rack units: numbered down the left when zoomed in
        if (hostsOn && deep) for (let u = 0; u < S.rack.u; u++) out.push(T(x + 8, by + u * UH + 7.8, String(S.rack.u - u), { size: 4.6, fill: C.muted, anchor: "end" }));
        let uy = by;
        // the rack kit, from the top: each component at its height
        for (const it of k.fc ? kitFc : kit) { if (!it.u) continue;
          for (let n = 0; n < it.count; n++) {
            const lab = it.kind === "tor" ? `ToR ${String.fromCharCode(65 + n)}` : it.kind === "fcsw" ? `FC switch ${String.fromCharCode(65 + n)}` : it.count > 1 ? `${it.short} ${n + 1}` : it.kind === "oob" ? "Mgmt switch" : it.name;
            if (it.kind === "tor") here.tor.push(uy + it.u * UH / 2); if (it.kind === "fcsw") here.fc.push(uy + it.u * UH / 2);
            const face = FACES[it.face] || FACES.box;
            out.push(`<g><title>${esc(`${it.name}${it.auto ? " (added for Fibre Channel storage)" : ""}${it.ports ? `: ${it.ports}` : ""}${it.watts !== null ? ` · ${it.watts} W` : ""}`)}</title>${face({ x: ix, y: uy + 0.5, w: iw, h: it.u * UH - 1, label: lab, detail: hostsOn && deep, C, font: FONT })}</g>`);
            uy += it.u * UH;
          } }
        // the servers: each cluster one outlined block in its domain's colour (a stripe down its left edge, its domain and cluster on
        // top); a domain with more than one cluster in the rack gets a dotted outline round them
        const pos = k.segs.map(g => { const y0 = uy; uy += g.hosts * g.u * UH; return { g, y0, y1: uy, cl: byName.get(g.cluster) }; });
        for (let a = 0; a < pos.length;) { const dId = pos[a].cl?.domId; let b = a; while (b + 1 < pos.length && pos[b + 1].cl?.domId === dId) b++;
          if (b > a) out.push(R(ix - 3, pos[a].y0 - 1, iw + 6, pos[b].y1 - pos[a].y0 + 2, { fill: "none", stroke: domCol(dId || ""), dash: "4 2.5", rx: 3, sw: 1.1 }));
          a = b + 1; }
        for (const { g, y0, y1, cl } of pos) {
          const col = domCol(cl?.domId || ""), hs = cl ? nextHost(cl.id, g.hosts) : [], bh = y1 - y0 - 2, near = hostsOn && deep;
          const short = (cl?.name || g.cluster).split("-").pop() || "", tag = `${cl?.domain || ""} · ${short}`;
          // one hover text per block (not per server: thousands of titles slow the redraw when zoomed in)
          const hover = `${g.cluster} · ${tag}${g.edge ? " · Edge" : ""} · ${g.hosts} host${g.hosts === 1 ? "" : "s"} here · ${cl?.hostType || ""}${storTag(cl?.id) ? ` · ${storTag(cl?.id)}` : ""} · ${g.nics} × ${g.gbps} GbE to ToR A and B${usesFc(cl?.id) ? " · FC HBA to FC switch A and B" : ""} · BMC to mgmt switch${witOn.has(cl?.id || "") ? ` · runs the vSAN witness for ${witOn.get(cl .id) .join(", ")}` : ""}`;
          out.push(`<g data-jump="fleet" data-el="cl:${esc(cl?.id || "")}"><title>${esc(hover)}</title>`,
            R(ix, y0 + 1, iw, bh, { fill: col, fo: 0.1, stroke: g.edge ? C.edge : col, sw: g.edge ? 1.8 : 1.4, rx: 2.5 }), `<rect x="${ix}" y="${y0 + 1}" width="4" height="${bh}" rx="1.5" fill="${col}"/>`);
          if (deep) for (let h = 0; h < g.hosts; h++) {
            const a = hs[h], hy = y0 + h * g.u * UH, hh = g.u * UH - 1;
            if (h) out.push(`<line x1="${ix + 4}" y1="${hy + 0.5}" x2="${ix + iw}" y2="${hy + 0.5}" stroke="${col}" stroke-opacity=".45" stroke-width=".6"/>`);
            if (near) {
              // the line under its name: its cluster, then (zoomed further) its connections; all of it in the hover text
              const conn = `${usesFc(cl?.id) ? "FC HBA to FC switch A and B · " : g.stor ? `${g.stor} over the fabric · ` : ""}${g.nics} × ${g.gbps} GbE to ToR A and B · BMC to mgmt switch`;
              const sub = netOn ? `${tag} · ${conn}` : `${tag}${g.edge ? " · Edge" : ""} · ${cl?.hostType || ""}`;
              out.push(serverFace({ x: ix + 6, y: hy + 1.5, w: iw - 8, h: hh - 2, label: "", detail: true, C, font: FONT, fill: col, first: false,
                name: a?.fqdn ? a.fqdn.split(".")[0] : `${g.cluster}-h${String(h + 1).padStart(2, "0")}`, ip: a?.ip || "", sub: sub.length > 50 ? sub.slice(0, 49) + "…" : sub }));
            }
          }
          if (!near) {
            // the chips (Edge, Witness) at the right; then the full name if there's room, and the tag cut to what's left
            const chips                                     = [...(g.edge ? [["Edge", C.edge, 22, ""]                                    ] : []), ...(witOn.has(cl?.id || "") ? [["Witness", col, 34, "2 1.5"]                                    ] : [])];
            let cx = ix + iw - 4;
            for (const [lab, cc, w, dash] of chips.reverse()) { cx -= w; out.push(R(cx, y0 + 3.5, w, 8.5, { fill: dash ? "none" : cc, fo: dash ? undefined : 0.15, stroke: cc, rx: 2, sw: 0.8, dash }), T(cx + w / 2, y0 + 10, lab, { size: 6, w: 600, fill: cc, anchor: "middle" })); cx -= 3; }
            const room = cx - ix - 8, tagW = tag.length * 4.1, nameW = g.cluster.length * 3.2;
            const tg = tagW <= room ? tag : tag.slice(0, Math.max(4, Math.floor(room / 4.1) - 1)) + "…";
            out.push(T(ix + 8, y0 + 10, tg, { size: 7.5, w: 600, fill: col }));
            if (tagW + nameW + 8 <= room) out.push(T(cx, y0 + 10, g.cluster, { size: 6, fill: C.muted, anchor: "end" }));
            if (g.fd && !k.fd) out.push(T(ix + iw - 4, y0 + 19, `FD ${g.fd}`, { size: 6, fill: C.muted, anchor: "end" }));
            // the external storage it uses: principal storage and each external datastore, in the storage colour
            const st = storTag(cl?.id); if (st && bh >= 18) out.push(T(ix + 8, y0 + 19, st, { size: 6, w: 600, fill: C.stor }));
          }
          out.push("</g>");
        }
        // free units
        if (uy < by + bodyH - 1) out.push(R(ix, uy + 0.5, iw, by + bodyH - uy - 1, { fill: "none", stroke: C.line, dash: "2 3", rx: 1.5 }), ...(by + bodyH - uy > 14 ? [T(ix + iw / 2, uy + Math.min(by + bodyH - uy, 40) / 2 + 3, `${Math.round((by + bodyH - uy) / UH)}U free`, { size: 7, fill: C.muted, anchor: "middle" })] : []));
        // the rack's networks, under it
        const ns = nets[i]; if (ns.length) {
          const ny = top + HEAD + bodyH + 34;
          out.push(T(x, ny, shareAll ? "Networks in every rack (the same VLANs and subnets)" : `Networks in ${k.name}`, { size: 8, w: 600, fill: C.muted }));
          if (netOn && deep) ns.forEach((n, j) => out.push(T(x + 4, ny + 10 + j * LH, NET_LABEL[n.kind], { size: 6.5 }), T(x + RW, ny + 10 + j * LH, `${n.vlan ? `VLAN ${n.vlan} · ` : ""}${n.cidr || "to plan"}`, { size: 6, fill: C.muted, anchor: "end" })));
          else ns.forEach((_, j) => out.push(`<rect x="${x + 4}" y="${ny + 5 + j * LH}" width="${Math.round(RW * (0.5 + ((j * 37) % 40) / 100))}" height="3.5" rx="1.7" fill="${C.line}" fill-opacity=".6"/>`));
        }
      });
      y = top + HEAD + bodyH + 40 + netH + 6;
    }
    // external storage at this site
    if (S.arrays.length) {
      out.push(T(X0, y + 10, "External storage", { size: 10.5, w: 600, fill: C.muted })); y += 30;
      const ay = y;
      S.arrays.forEach((a, i) => { const x = X0 + i * (RW + GAP);
        out.push(R(x, y, RW, 46, { fill: C.stor, fo: 0.08, stroke: C.stor, sw: 1.4 }), T(x + 8, y + 15, a.name, { w: 600, size: 10, fill: C.stor }), T(x + RW - 8, y + 15, a.short, { anchor: "end", size: 9.5, w: 600, fill: C.stor }),
          T(x + 8, y + 30, `${a.protocol}${a.tib ? ` · ${nf(a.tib)} TiB usable` : ""} · ${a.ports} ports`, { size: 8.5, fill: C.muted }), T(x + 8, y + 41, `${a.fc ? "FC switches A and B" : "on the fabric"} · ${a.users.length} cluster${a.users.length === 1 ? "" : "s"}`, { size: 8, fill: C.muted })); });
      // cabling: an IP system's data ports go half to ToR A and half to ToR B of the first rack holding a cluster that uses it; an FC
      // system's ports go half to FC switch A and half to FC switch B in each rack holding a cluster that uses it (a rack whose FC
      // switches were declined gets a red dashed line: nothing to plug into)
      S.arrays.forEach((a, i) => {
        const x = X0 + i * (RW + GAP), off = i * 5;
        if (a.fc) {
          const rk = S.racks.filter(z => z.segs.some(g => a.users.some(u => u.cluster === g.cluster)));
          const ok = rk.filter(z => (z.fc || S.kitFc) && (rackAt.get(z.name)?.fc.length || 0) >= 2), bare = rk.filter(z => !ok.includes(z));
          ok.forEach((z, ri) => { const R0 = rackAt.get(z.name) ;
            R0.fc.slice(0, 2).forEach((ty, j) => { const gx = R0.x - 6 - off - j * 3, sx = x + 20 + ri * 6 + j * 3, lane = ay - 6 - i * 3 - ri * 2 - j * 1.2;
              out.push(`<path d="M ${sx} ${ay} V ${lane} H ${gx} V ${ty} H ${R0.ix}" fill="none" stroke="${C.stor}" stroke-width="1.3" stroke-dasharray="${j ? "2 2" : "6 3"}"/>`, `<circle cx="${R0.ix}" cy="${ty}" r="1.6" fill="${C.stor}"/>`); }); });
          bare.forEach((z, ri) => { const R0 = rackAt.get(z.name); if (!R0) return; const sx = x + RW - 20 - ri * 6, lane = ay - 10 - i * 3 - ri * 2;
            out.push(`<path d="M ${sx} ${ay} V ${lane} H ${R0.x - 4} V ${R0.tor[0] ?? lane}" fill="none" stroke="#c21d00" stroke-width="1.3" stroke-dasharray="3 3"/>`); });
          const pa = ok.length ? Math.max(1, Math.ceil(a.ports / 2 / ok.length)) : 0;
          out.push(T(x + RW, ay + 66, ok.length === 1 ? `${Math.ceil(a.ports / 2)} ports to FC switch A, ${Math.floor(a.ports / 2)} to FC switch B (${ok[0].name})` : ok.length ? `${pa} port${pa > 1 ? "s" : ""} to each FC switch in ${ok.map(z => z.name).join(", ")}` : "", { size: 7, fill: C.muted, anchor: "end" }));
          if (bare.length) out.push(T(x + RW, ay + 76, `no FC switches in ${bare.map(z => z.name).join(", ")}`, { size: 7, w: 600, fill: "#c21d00", anchor: "end" }));
          return;
        }
        const k = S.racks.find(z => z.segs.some(g => a.users.some(u => u.cluster === g.cluster))) || S.racks[0], R0 = k ? rackAt.get(k.name) : undefined;
        if (!R0 || R0.tor.length < 1) return;
        // IP: up from the system, along the lane over the storage row, up the gap left of the rack, into ToR A and ToR B
        R0.tor.slice(0, 2).forEach((ty, j) => { const gx = R0.x - 6 - off - j * 3, sx = x + RW / 2 - 6 + j * 12, lane = ay - 6 - i * 3 - j * 1.5;
          out.push(`<path d="M ${sx} ${ay} V ${lane} H ${gx} V ${ty} H ${R0.ix}" fill="none" stroke="${C.stor}" stroke-width="1.3"/>`, `<circle cx="${R0.ix}" cy="${ty}" r="1.6" fill="${C.stor}"/>`); });
        out.push(T(x + RW, ay + 66, `${Math.ceil(a.ports / 2)} ports to ToR A, ${Math.floor(a.ports / 2)} to ToR B (${k .name})`, { size: 7, fill: C.muted, anchor: "end" }));
      });
      y += 80;
    }
    y += 24;
  }
  // witness sites: the vSAN witness appliances there, on vSphere outside this design
  for (const S of d.sites.filter(x => x.witness)) {
    const ws = r.witnesses.filter(w => w.site === S.id); if (!ws.length) continue;
    const h = 30 + ws.length * 12;
    out.push(T(PAD, y, S.name, { w: 600, size: 15 }), T(PAD + 8 + S.name.length * 8.2, y, "Witness site · vSphere outside this design", { size: 10.5, fill: C.muted }));
    out.push(R(X0, y + 14, RW + 60, h, { fill: "none", stroke: C.muted, dash: "4 3", rx: 5 }), T(X0 + 10, y + 32, "vSAN witness appliances", { size: 9.5, w: 600 }));
    ws.forEach((w, i) => out.push(T(X0 + 10, y + 46 + i * 12, `${w.cluster} · ${w.size}`, { size: 8.5, fill: C.muted })));
    y += h + 40;
  }
  if (!L.sites.length) { W = 900; out.push(T(W / 2, y + 30, "No hosts yet: add a fleet in Fleet design.", { anchor: "middle", fill: C.muted })); y += 60; }
  // legend
  // each domain in its colour (named in full when the design has several fleets or instances), then the rest
  const doms = [...new Map(r.clusters.map(x => [x.domId, x])).values()].map(x => [r.fleets.length > 1 || r.fleets.some(f => f.instances > 1) ? `${L.fleetNames[x.fleet] && r.fleets.length > 1 ? L.fleetNames[x.fleet] + " · " : ""}${x.domain}` : x.domain, domCol(x.domId)]                    );
  const leg                     = [...doms, ["NSX Edge cluster (outline)", C.edge], ["Switches", C.net], ["External storage", C.stor]];
  let lx = PAD; for (const [n, col] of leg) { const w = Math.max(120, n.length * 6 + 30); if (lx + w > W - PAD) { lx = PAD; y += 18; } out.push(R(lx, y, 11, 11, { fill: col, fo: 0.25, stroke: col, rx: 2 }), T(lx + 17, y + 9, n, { size: 9.5, fill: C.muted })); lx += w; }
  const H = y + 24;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Physical design: ${L.racks} racks"><rect width="${W}" height="${H}" fill="${C.panel}"/>${T(PAD, 24, "Physical design", { size: 15, w: 600 })}${T(W - PAD, 24, `${nf(L.racks)} racks · ${nf(r.hosts)} hosts`, { anchor: "end", size: 11, fill: C.muted })}${out.join("")}</svg>`;
}

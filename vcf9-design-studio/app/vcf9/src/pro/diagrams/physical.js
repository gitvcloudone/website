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
import { kitLines } from "../../components/catalog.js";
import { FACES, serverFace } from "../../components/faces.js";

const FONT = `"Clarity City", "Segoe UI", Arial, sans-serif`;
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
  // each cluster's hosts in order (names and addresses from the IP plan), handed out rack by rack in the layout's order
  const esx = new Map                    ();
  for (const a of P.addrs) if (a.comp === "esx" && a.owner) { const l = esx.get(a.owner) || []; l.push(a); esx.set(a.owner, l); }
  for (const l of esx.values()) l.sort((a, b) => (a.node ?? 0) - (b.node ?? 0));
  const taken = new Map                ();
  const nextHost = (clId        , n        ) => { const i = taken.get(clId) || 0; taken.set(clId, i + n); return (esx.get(clId) || []).slice(i, i + n); };
  // each rack's networks: the host networks whose parts are in it (with Layer 3 racks), else the site's
  const netsAt = (S      , k      )            => P.nets.filter(n => n.site === S.id && (n.parts ? n.parts.some(p => p.rack === k.name) || (!n.rack && n.parts.some(p => !p.rack)) : false));
  const out           = [];
  let y = 46, W = 0;
  for (const S of L.sites) {
    const sname = d.sites.find(x => x.id === S.id)?.name || S.name || "Site";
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
      y += 24; out.push(ln(cx - 110, y, cx - 110, y + 14), ln(cx + 110, y, cx + 110, y + 14)); y += 14;
    }
    for (const row of rows) {
      const busY = y + 6, xs = row.map((_, i) => X0 + i * (RW + GAP));
      out.push(ln(xs[0] + RW / 2, busY, xs[xs.length - 1] + RW / 2, busY, C.net, 1.6));
      if (S.topology !== "single") out.push(ln(cx, busY - 14 - (rows.indexOf(row) ? 0 : 0), cx, busY, C.net, 1.6));
      const top = y + 20, bodyH = S.rack.u * UH;
      const nets = row.map(k => netsAt(S, k)), netH = Math.max(0, ...nets.map(n => n.length ? 16 + n.length * LH : 0));
      // fault-domain racks: a dashed box round each run of them
      for (let i = 0; i < row.length;) { const k = row[i]; let j = i; while (k.fdSet !== undefined && j + 1 < row.length && row[j + 1].fdSet === k.fdSet) j++;
        if (k.fdSet !== undefined) out.push(R(xs[i] - 8, top - 6, xs[j] - xs[i] + RW + 16, HEAD + bodyH + 30, { fill: "none", stroke: C.mgmt, dash: "5 3", rx: 8 }), T(xs[i] - 2, top + HEAD + bodyH + 20, `vSAN fault domains ${row[i].fd}–${row[j].fd}`, { size: 9, w: 600, fill: C.mgmt }));
        i = j + 1; }
      row.forEach((k, i) => {
        const x = xs[i], by = top + HEAD, fc = fleets && k.fi >= 0 ? fleetColor(k.fi) : "";
        out.push(ln(x + RW / 2, busY, x + RW / 2, top, C.net));
        // the rack: frame, header, units
        out.push(R(x, top, RW, HEAD + bodyH + 6, { fill: C.bg, stroke: k.edge ? C.edge : C.ink, sw: 1.4, rx: 5 }));
        if (fc) out.push(`<rect x="${x + 1}" y="${top + 1}" width="${RW - 2}" height="4" rx="2" fill="${fc}"/>`);
        out.push(T(x + 8, top + 14, k.name, { w: 600, size: 10.5, fill: k.edge ? C.edge : C.ink }), T(x + RW - 8, top + 14, `${nf(k.hosts)} host${k.hosts === 1 ? "" : "s"}${k.fd ? ` · FD ${k.fd}` : ""}`, { anchor: "end", size: 9.5, fill: C.muted }),
          T(x + 8, top + 25, `${k.u + S.rack.kept} of ${S.rack.u}U${k.w ? ` · ${nf(Math.round((k.w + S.rack.kitW) / 100) / 10)} kW` : ""}${k.group ? ` · ${k.group}` : ""}`.slice(0, 48), { size: 8, fill: C.muted }));
        const deep = visible(c, x, top, RW, HEAD + bodyH + netH + 40);
        const ix = x + 12, iw = RW - 24;
        // vertical PDUs down both sides
        if (pdus) for (let p = 0; p < Math.min(pdus, 2); p++) out.push(FACES.pdu({ x: p ? x + RW - 9 : x + 3, y: by + 2, w: 5, h: bodyH - 4, label: "PDU", detail: false, C, font: FONT }));
        // rack units: numbered down the left when zoomed in
        if (hostsOn && deep) for (let u = 0; u < S.rack.u; u++) out.push(T(x + 10.5, by + u * UH + 7.8, String(S.rack.u - u), { size: 4.6, fill: C.muted, anchor: "end" }));
        let uy = by;
        // the rack kit, from the top: each component at its height
        for (const it of kit) { if (!it.u) continue;
          for (let n = 0; n < it.count; n++) {
            const lab = it.kind === "tor" ? `ToR ${String.fromCharCode(65 + n)}` : it.count > 1 ? `${it.short} ${n + 1}` : it.kind === "oob" ? "Mgmt switch" : it.name;
            const face = FACES[it.face] || FACES.box;
            out.push(`<g><title>${esc(`${it.name}${it.ports ? `: ${it.ports}` : ""}${it.watts !== null ? ` · ${it.watts} W` : ""}`)}</title>${face({ x: ix, y: uy + 0.5, w: iw, h: it.u * UH - 1, label: lab, detail: hostsOn && deep, C, font: FONT })}</g>`);
            uy += it.u * UH;
          } }
        // the servers, cluster by cluster
        for (const g of k.segs) {
          const cl = byName.get(g.cluster), col = g.kind === "mgmt" ? C.mgmt : C.wld, hs = cl ? nextHost(cl.id, g.hosts) : [];
          out.push(`<g data-jump="fleet" data-el="cl:${esc(cl?.id || "")}">`);
          for (let h = 0; h < g.hosts; h++) {
            const a = hs[h], hh = g.u * UH - 1;
            if (deep || h === 0) out.push(serverFace({ x: ix, y: uy + 0.5, w: iw, h: hh, label: `${g.cluster}${g.edge ? " · Edge" : ""}${g.fd && !k.fd ? ` · FD ${g.fd}` : ""}`, detail: hostsOn && deep, C, font: FONT, fill: g.edge ? C.edge : col, first: h === 0,
              name: a?.fqdn ? a.fqdn.split(".")[0] : `${g.cluster}-h${String(h + 1).padStart(2, "0")}`, ip: a?.ip || "", sub: netOn ? `${cl?.hostType || ""} · ${g.nics} × ${g.gbps} GbE to ToR A and B${g.stor ? ` · ${g.stor}` : ""} · BMC to mgmt switch` : cl?.hostType || "" }));
            else out.push(`<rect x="${ix}" y="${uy + 0.5}" width="${iw}" height="${hh}" rx="1.5" fill="${col}" fill-opacity=".13" stroke="${col}" stroke-width=".8"/>`);
            uy += g.u * UH;
          }
          out.push("</g>");
        }
        // free units
        if (uy < by + bodyH - 1) out.push(R(ix, uy + 0.5, iw, by + bodyH - uy - 1, { fill: "none", stroke: C.line, dash: "2 3", rx: 1.5 }), ...(by + bodyH - uy > 14 ? [T(ix + iw / 2, uy + Math.min(by + bodyH - uy, 40) / 2 + 3, `${Math.round((by + bodyH - uy) / UH)}U free`, { size: 7, fill: C.muted, anchor: "middle" })] : []));
        // the rack's networks, under it
        const ns = nets[i]; if (ns.length) {
          const ny = top + HEAD + bodyH + 34;
          out.push(T(x, ny, `Networks in ${k.name}`, { size: 8, w: 600, fill: C.muted }));
          if (netOn && deep) ns.forEach((n, j) => out.push(T(x + 4, ny + 10 + j * LH, NET_LABEL[n.kind], { size: 6.5 }), T(x + RW, ny + 10 + j * LH, `${n.vlan ? `VLAN ${n.vlan} · ` : ""}${n.cidr || "to plan"}`, { size: 6, fill: C.muted, anchor: "end" })));
          else ns.forEach((_, j) => out.push(`<rect x="${x + 4}" y="${ny + 5 + j * LH}" width="${Math.round(RW * (0.5 + ((j * 37) % 40) / 100))}" height="3.5" rx="1.7" fill="${C.line}" fill-opacity=".6"/>`));
        }
      });
      y = top + HEAD + bodyH + 40 + netH + 6;
    }
    // external storage at this site
    if (S.arrays.length) {
      out.push(T(X0, y + 10, "External storage", { size: 10.5, w: 600, fill: C.muted })); y += 18;
      S.arrays.forEach((a, i) => { const x = X0 + i * (RW + GAP);
        out.push(R(x, y, RW, 46, { fill: C.stor, fo: 0.08, stroke: C.stor, sw: 1.4 }), T(x + 8, y + 15, a.name, { w: 600, size: 10, fill: C.stor }), T(x + RW - 8, y + 15, a.short, { anchor: "end", size: 9.5, w: 600, fill: C.stor }),
          T(x + 8, y + 30, `${a.protocol}${a.tib ? ` · ${nf(a.tib)} TiB usable` : ""} · ${a.ports} ports`, { size: 8.5, fill: C.muted }), T(x + 8, y + 41, `${a.fc ? "FC SAN A and B" : "on the fabric"} · ${a.users.length} cluster${a.users.length === 1 ? "" : "s"}`, { size: 8, fill: C.muted })); });
      y += 58;
    }
    y += 24;
  }
  if (!L.sites.length) { W = 900; out.push(T(W / 2, y + 30, "No hosts yet: add a fleet in Fleet design.", { anchor: "middle", fill: C.muted })); y += 60; }
  // legend
  const leg                     = [["Management domain", C.mgmt], ["Workload domain", C.wld], ["NSX Edge cluster", C.edge], ["Switches", C.net], ["External storage", C.stor]];
  leg.forEach(([n, col], i) => out.push(R(PAD + i * 150, y, 11, 11, { fill: col, fo: 0.25, stroke: col, rx: 2 }), T(PAD + 17 + i * 150, y + 9, n, { size: 9.5, fill: C.muted })));
  const H = y + 24;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Physical design: ${L.racks} racks"><rect width="${W}" height="${H}" fill="${C.panel}"/>${T(PAD, 24, "Physical design", { size: 15, w: 600 })}${T(W - PAD, 24, `${nf(L.racks)} racks · ${nf(r.hosts)} hosts`, { anchor: "end", size: 11, fill: C.muted })}${out.join("")}</svg>`;
}

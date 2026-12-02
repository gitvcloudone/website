// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// Sites: the data centers or locations the design uses, defined before Fleet design picks a site for each fleet, instance, domain
// and cluster (each uses its parent's unless set). Each site has its own address block and VLAN range (the IP and DNS plan), its own
// network fabric in the drawing, and optionally its own DNS and NTP servers and first top-of-rack ASN. A witness site holds vSAN
// witness appliances only.
                                     
import { frame, numIn, esc, tip, textIn, button } from "../ui.js";
import { newPlan, hostSites } from "../design.js";

export const sites       = {
  id: "sites", title: "Sites",
  render: (v) => {
    const P = { ...newPlan(), ...v.d.plan }, loc = P.pattern.includes("{location}") || P.objPattern.includes("{location}"), hs = hostSites(v.d);
    const tiles = v.d.sites.map(s => {
      const i = hs.findIndex(x => x.id === s.id), asn = P.asn.tor + 100 * Math.max(0, i);
      return `<div class="hostcard arrcard" data-site="${esc(s.id)}"><div class="row" style="justify-content:space-between;gap:8px"><b>${esc(s.name)}${s.witness ? ` <span class="tag">witness site</span>` : ""}</b>${button("Remove", { "data-remove": s.id }, "link")}</div>
        <div class="grid">${textIn("Name", s.id, "name", s.name, { max: 40 })}
          ${textIn("Address block", s.id, "block", s.block, { placeholder: "10.10.0.0/16", max: 20 })}
          ${s.witness ? "" : numIn("First VLAN", s.id, "vlanStart", s.vlanStart, { min: 1, max: 4094, step: 1, t: "int" }) + numIn("Last VLAN", s.id, "vlanEnd", s.vlanEnd, { min: 1, max: 4094, step: 1, t: "int" })}
          ${loc ? textIn("DNS location code", s.id, "code", s.code, { placeholder: "nyc", max: 12 }) : ""}
          ${textIn("DNS servers", s.id, "dns", s.dns || "", { placeholder: P.dns ? `As the plan: ${P.dns}` : "As the IP and DNS plan", max: 120, aria: `${s.name} DNS servers`, tip: "This site's own DNS servers. Left empty, the IP and DNS plan's servers are used." })}
          ${textIn("NTP servers", s.id, "ntp", s.ntp || "", { placeholder: P.ntp ? `As the plan: ${P.ntp}` : "As the IP and DNS plan", max: 160, aria: `${s.name} NTP servers` })}
          ${s.witness ? "" : `<label class="f"><span>First ToR ASN${tip("The top-of-rack switches' AS number at this site, counting up per rack with Layer 3 at the leaf. Empty: the plan's first ToR ASN, plus 100 for each site after the first.")}</span><input type="number" data-id="${esc(s.id)}" data-key="torAsn" data-t="str" value="${s.torAsn ?? ""}" placeholder="${asn}" min="1" step="1" aria-label="${esc(s.name)} first ToR ASN"></label>`}</div></div>`;
    }).join("");
    return frame("sites", "Sites", `<span class="hint">Data centers and locations${tip("Pick a site for each fleet, instance, domain and cluster in Fleet design: each uses its parent's unless set. A workload domain can be at another site than its management domain (within 100 ms round trip). Each site gets its own network fabric in the drawing.")}</span>`,
      `<div class="hosts arrhosts">${tiles}</div>
      <div class="row" style="gap:8px;flex-wrap:wrap">${button("+ Site", { "data-add": "site" })}${v.r.witnesses.length && !v.d.sites.some(s => s.witness) ? button("+ Witness site", { "data-add": "site", "data-witness": "1" }) : ""}
        <span class="hint">${hs.length > 1 ? "Pick each fleet's site (and override it lower down) in Fleet design." : "One site: everything is there. Add a site to place fleets, domains or clusters elsewhere."}</span></div>`);
  },
};

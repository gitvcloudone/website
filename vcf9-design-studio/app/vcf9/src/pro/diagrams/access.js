// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// Identity and access diagram: how people sign in to VCF. Users and groups at the identity provider (federated over SAML or OIDC, or a
// directory over LDAP), how they reach VCF (SCIM, just-in-time or directory sync), the VCF Identity Broker (on the VCF management
// services, serving the fleet, or embedded in each instance's management vCenter) and the components that sign in through it (vCenter,
// NSX Manager, VCF Operations, VCF Automation). Then the role matrix and the break-glass accounts. Zoom in for connection details,
// then names and addresses. Never shows a password: the design holds none.
                                                   
import { visible } from "./types.js";
                                        
import { esc, nf } from "../../ui.js";
import { instName, domName, fleetName } from "../../design.js";
import { nsxDedicated } from "../../engine.js";
import { PAGE, PRINT, layout } from "../../network.js";
                                                
import { plan } from "../../ipplan.js";
                                                
import { idOf, kindOf, IDENTITY, accessLabel, scopeLabel } from "../../identity.js";
import { FAM_PRINT } from "./logical.js";
                                        

const W = 1400, PAD = 24;
const FONT = `"Clarity City", "Segoe UI", Arial, sans-serif`;
const cut = (s        , n        ) => s.length > n ? s.slice(0, n - 1) + "…" : s;

export const access          = {
  id: "identity", title: "Identity",
  layers: [
    { id: "overview", name: "Sign-in path", minZoom: 0, hint: "identity provider, Identity Broker, the components that use it, roles and break-glass" },
    { id: "connection", name: "Connection details", minZoom: 1.1, hint: "protocols, ports, servers and directory paths" },
    { id: "addresses", name: "Names and addresses", minZoom: 1.7, hint: "the Identity Broker's and components' names and addresses" },
  ],
  draw: (v, c) => draw(v, c),
};

function draw({ d, r }      , c         )         {
  const C          = c.print ? PRINT : PAGE, I = idOf(d), kind = kindOf(I), P = plan(d, r, layout(d, r));
  const fam = (k     ) => c.print ? FAM_PRINT[k] : `var(--fam-${k}, ${FAM_PRINT[k]})`;
  const cn = c.on("connection"), ad = c.on("addresses");
  const T = (x        , y        , s        , o                                                                = {}) =>
    `<text x="${x}" y="${y}" font-family='${FONT}' font-size="${o.size || 11}"${o.w ? ` font-weight="${o.w}"` : ""}${o.anchor ? ` text-anchor="${o.anchor}"` : ""} fill="${o.fill || C.ink}">${esc(s)}</text>`;
  const R = (x        , y        , w        , h        , o                                                                                           = {}) =>
    (o.fo !== undefined && o.fill !== "none" ? `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${o.rx ?? 4}" fill="${C.panel}"/>` : "") + `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${o.rx ?? 4}" fill="${o.fill || C.panel}"${o.fo !== undefined ? ` fill-opacity="${o.fo}"` : ""} stroke="${o.stroke || C.line}" stroke-width="${o.sw || 1.2}"${o.dash ? ` stroke-dasharray="${o.dash}"` : ""}/>`;
  const arrow = (x1        , y1        , x2        , y2        , col        , two = false, dash = "") =>
    `<path d="M ${x1} ${y1} C ${(x1 + x2) / 2} ${y1}, ${(x1 + x2) / 2} ${y2}, ${x2 - 6} ${y2}" fill="none" stroke="${col}" stroke-width="1.4"${dash ? ` stroke-dasharray="${dash}"` : ""}/><path d="M ${x2} ${y2} l -7 -4 v 8 z" fill="${col}"/>${two ? `<path d="M ${x1} ${y1} l 7 -4 v 8 z" fill="${col}"/>` : ""}`;
  const addr = (owner        , comp        ) => P.addrs.find(a => a.owner === owner && a.comp === comp);
  const adrText = (a                               ) => a ? [a.fqdn, a.ip].filter(Boolean).join(" · ") : "";
  const out           = [], sec = fam("sec"), inf = fam("infra");
  const prov = I.idp ? IDENTITY.providers[I.idp] : undefined, pv = I.provisioning ? IDENTITY.provisioning[I.provisioning] : undefined;
  let y = 60;

  // ---------- the sign-in path, one row per fleet ----------
  d.fleets.forEach((f, fi) => {
    // what signs in through the broker: each instance's vCenters and NSX Managers, VCF Operations, VCF Automation
    const groups = f.instances.map((inst, ii) => {
      const items                                             = [];
      for (const dm of inst.domains) items.push({ name: `vCenter · ${domName(f, ii, dm)}`, fam: "infra", a: addr(dm.id, "vcenter") });
      for (const dm of inst.domains) if (dm.kind === "mgmt" || nsxDedicated(f, dm)) items.push({ name: `NSX Manager · ${domName(f, ii, dm)}`, fam: "infra", a: addr(dm.id, "nsxVip") });
      if (ii === 0) { items.push({ name: "VCF Operations", fam: "ops", a: addr(inst.id, "ops") }); if (f.automation) items.push({ name: "VCF Automation", fam: "auto", a: addr(inst.id, "auto") }); }
      return { inst, ii, items };
    });
    const rowsH = groups.map(g => 34 + g.items.length * 26);
    const h = Math.max(230, rowsH.reduce((a, b) => a + b + 12, 0) + 40);
    const embedded = I.mode === "embedded";
    out.push(R(PAD, y, W - 2 * PAD, h, { fill: "none", stroke: C.muted, dash: "5 4", rx: 3 }), T(PAD + 12, y + 20, d.fleets.length > 1 ? fleetName(f, fi) : "Sign-in path", { size: 12.5, w: 600 }));
    // users and groups
    const ux = PAD + 20, uy = y + 50, uw = 170;
    out.push(R(ux, uy, uw, 120, { fill: C.bg, stroke: C.ink, rx: 3 }), T(ux + uw / 2, uy + 22, "Users and groups", { anchor: "middle", size: 11, w: 600 }));
    const gs = I.roles.map(rl => rl.group).filter(Boolean).slice(0, 5);
    (gs.length ? gs : ["Groups not named yet"]).forEach((g, i) => out.push(T(ux + uw / 2, uy + 44 + i * 14, cut(g, 26), { anchor: "middle", size: 9, fill: gs.length ? C.ink : C.muted })));
    if (I.roles.length > 5) out.push(T(ux + uw / 2, uy + 114, `and ${I.roles.length - 5} more`, { anchor: "middle", size: 8.5, fill: C.muted }));
    // the identity provider
    const px = PAD + 230, pw = 270;
    out.push(`<g data-jump="identity" data-el="sec:identity"><title>Identity provider · Click to open Identity and access</title>`, R(px, uy - 10, pw, 140, { fill: sec, fo: 0.06, stroke: sec, rx: 3 }), "</g>", T(px + pw / 2, uy + 12, prov ? prov.label : "Identity provider not chosen yet", { anchor: "middle", size: 11.5, w: 600, fill: prov ? C.ink : C.muted }),
      T(px + pw / 2, uy + 28, kind === "federated" ? "Federated identity provider (SAML 2.0 or OIDC)" : kind === "directory" ? "Directory (LDAP)" : "", { anchor: "middle", size: 9, fill: C.muted }));
    const det           = [];
    if (kind === "directory") det.push(`Servers: ${[I.dir.dc1, I.dir.dc2].filter(Boolean).join(", ") || "to name"}`, `${I.dir.ldaps ? "LDAPS" : "LDAP (not encrypted)"} · port ${I.dir.port}`, `User name: ${I.dir.attr}`);
    if (kind === "federated") det.push(I.url ? `Address: ${I.url}` : "Address to enter");
    if (ad && kind === "directory") det.push(`Base DN: ${I.dir.baseDn || "to enter"}`, `Groups: ${I.dir.groupDn || "to enter"}`, `Bind account: ${I.dir.bindUser || "to enter"}`);
    if (cn && visible(c, px, uy, pw, 140)) det.slice(0, 6).forEach((t, i) => out.push(T(px + 12, uy + 48 + i * 13, cut(t, 46), { size: 8.5, fill: C.muted })));
    else if (!cn) [0, 1, 2].forEach(i => out.push(`<rect x="${px + 12}" y="${uy + 42 + i * 13}" width="${140 + ((i * 37) % 60)}" height="4" rx="2" fill="${C.line}" fill-opacity=".7"/>`));
    out.push(arrow(ux + uw, uy + 60, px, uy + 60, C.ink));
    // the Identity Broker
    const bx = PAD + 700, bw = 270;
    const brokers = embedded ? groups.map(g => ({ label: `in ${instName(g.inst, g.ii)}'s management vCenter`, a: addr(g.inst.domains[0]?.id || "", "vcenter"), gi: [groups.indexOf(g)] })) : [{ label: `on ${instName(f.instances[0], 0)}'s VCF management services`, a: addr(f.instances[0]?.id || "", "idb"), gi: groups.map((_, i) => i) }];
    const bh = 70, by0 = y + 40;
    brokers.forEach((b, i) => {
      const yy = by0 + i * (bh + 16);
      out.push(`<g data-jump="identity" data-el="sec:identity"><title>VCF Identity Broker · Click to open Identity and access</title>`, R(bx, yy, bw, bh, { fill: sec, fo: 0.1, stroke: sec, sw: 1.6, rx: 3 }), "</g>", T(bx + bw / 2, yy + 22, "VCF Identity Broker", { anchor: "middle", size: 11.5, w: 600 }),
        T(bx + bw / 2, yy + 37, cut(`${embedded ? "Embedded" : "Instance mode"}, ${b.label}`, 58), { anchor: "middle", size: 8.5, fill: C.muted }));
      if (ad) out.push(T(bx + bw / 2, yy + 55, cut(adrText(b.a) || "address from the IP plan", 40), { anchor: "middle", size: 8, fill: C.muted }));
      // the provider to the broker: provisioning one way, sign-in both ways
      out.push(arrow(px + pw, uy + 50, bx, yy + bh / 2, sec, true));
    });
    const lx = (px + pw + bx) / 2;
    out.push(T(lx, uy - 4, kind === "directory" ? "LDAP bind and directory sync" : kind === "federated" ? "SAML or OIDC sign-in" : "Sign-in", { anchor: "middle", size: 9, w: 600, fill: sec }),
      T(lx, uy + 9, cut(pv ? pv.label.replace(/ \(.*$/, "") : "Provisioning not chosen yet", 34), { anchor: "middle", size: 8.5, fill: C.muted }));
    if (cn && pv) { const t = pv.label.replace(/^[^(]*\(/, "").replace(/\)$/, ""), wds = t.split(" "), ls           = [""]; for (const w0 of wds) { const z = (ls[ls.length - 1] + " " + w0).trim(); if (z.length > 40 && ls[ls.length - 1]) ls.push(w0); else ls[ls.length - 1] = z; } ls.slice(0, 3).forEach((l, i) => out.push(T(lx, uy + 98 + i * 11, l, { anchor: "middle", size: 7.5, fill: C.muted }))); }
    // the components that sign in through it, by instance
    const cx = PAD + 1040, cw = W - PAD - 20 - cx; let gy = y + 40;
    groups.forEach((g, gi) => {
      const gh = rowsH[gi];
      out.push(R(cx, gy, cw, gh, { fill: "none", stroke: inf, rx: 3 }), T(cx + 10, gy + 18, `VCF ${instName(g.inst, g.ii)}`.replace("VCF VCF", "VCF"), { size: 10.5, w: 600 }));
      g.items.forEach((it, i) => { const iy = gy + 28 + i * 26, col = fam(it.fam);
        const k = it.a?.key;
        out.push(`<g${k ? ` data-jump="ip" data-gt="addrs" data-addr="${esc(JSON.stringify([k]))}" data-label="${esc(it.name)}"` : ""}><title>${esc(`${it.name}${k ? " · Click for its name and address" : ""}`)}</title>`, R(cx + 10, iy, cw - 20, 22, { fill: col, fo: 0.08, stroke: col, rx: 2, sw: 1 }), T(cx + 18, iy + 15, cut(it.name, 34), { size: 9, w: 600 }), "</g>");
        if (ad) out.push(T(cx + cw - 16, iy + 15, cut(adrText(it.a), 30), { size: 7.5, fill: C.muted, anchor: "end" })); });
      const b = brokers.findIndex(x => x.gi.includes(gi)), byy = by0 + b * (bh + 16) + bh / 2;
      out.push(arrow(bx + bw, byy, cx, gy + gh / 2, inf));
      gy += gh + 12;
    });
    out.push(T(bx + bw + 8, y + h - 12, "VCF Single Sign-On: one sign-in for these components", { size: 8.5, fill: C.muted }));
    if (embedded && groups.length > 1) out.push(T(bx, y + h - 26, "Embedded is for labs and proofs of concept, typically one instance", { size: 8.5, fill: "#c21d00" }));
    y += h + 20;
  });

  // ---------- roles ----------
  out.push(T(PAD, y + 16, "Role matrix", { size: 14, w: 600 }), T(PAD, y + 31, "The customer's groups, what they cover and their access (the same role in each component it covers)", { size: 9.5, fill: C.muted }));
  y += 44;
  const cols = [PAD, PAD + 340, PAD + 820], rh = 22;
  out.push(`<g data-jump="identity" data-el="sec:identity"><title>Roles · Click to open Identity and access</title>`, R(PAD, y, W - 2 * PAD, rh, { fill: C.bg, stroke: C.line, rx: 2 }), "</g>", ...["Group", "Covers", "Access"].map((t, i) => T(cols[i] + 10, y + 15, t, { size: 9.5, w: 600 })));
  y += rh;
  const roles = I.roles.length ? I.roles : [];
  if (!roles.length) { out.push(T(PAD + 10, y + 16, "No roles yet: add the customer's groups in Identity and access.", { size: 9.5, fill: C.muted })); y += rh + 6; }
  for (const rl of roles) {
    const col = rl.access === "admin" ? sec : rl.access === "operator" ? inf : C.muted;
    out.push(`<line x1="${PAD}" y1="${y + rh}" x2="${W - PAD}" y2="${y + rh}" stroke="${C.line}" stroke-width=".8"/>`, T(cols[0] + 10, y + 15, cut(rl.group || "(no group)", 46), { size: 9.5 }),
      T(cols[1] + 10, y + 15, cut(scopeLabel(d, rl.scope) || "Part of the design that's gone", 64), { size: 9.5 }), R(cols[2] + 10, y + 4, 90, 15, { fill: col, fo: 0.12, stroke: col, rx: 7, sw: 0.8 }), T(cols[2] + 55, y + 15, accessLabel(rl.access), { size: 8.5, w: 600, anchor: "middle", fill: col }));
    y += rh;
  }
  // ---------- break-glass ----------
  y += 18;
  const B = I.breakGlass;
  out.push(`<g data-jump="identity" data-el="sec:identity"><title>Break-glass accounts · Click to open Identity and access</title>`, R(PAD, y, W - 2 * PAD, 74, { fill: fam("auto"), fo: 0.05, stroke: fam("auto"), dash: "5 3", rx: 3 }), "</g>", T(PAD + 12, y + 20, "Break-glass accounts", { size: 12, w: 600 }),
    T(PAD + 12, y + 36, "Local administrator accounts on each component, for when the identity provider or the Identity Broker is down. Passwords are never kept in the design.", { size: 9, fill: C.muted }),
    T(PAD + 12, y + 56, `Held by ${B.holder || "not named yet"} · kept in ${B.vault || "a vault not named yet"} · ${B.rotationDays ? `rotated every ${nf(B.rotationDays)} days` : "rotation not set"}`, { size: 9.5 }));
  y += 90;
  const H = y + 10;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Identity and access"><rect width="${W}" height="${H}" fill="${C.panel}"/>${T(PAD, 30, "Identity and access", { size: 16, w: 600 })}${T(W - PAD, 30, `${IDENTITY.modes[I.mode]?.label || ""}${prov ? ` · ${prov.label}` : ""}`, { anchor: "end", size: 11, fill: C.muted })}${out.join("")}</svg>`;
}

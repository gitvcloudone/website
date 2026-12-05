// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// Identity and access: VCF Single Sign-On through the Identity Broker (VCF 9.1). The mode, the identity provider and how users and
// groups reach VCF, a directory's connection details (what the Planning and Preparation Workbook asks for), the customer's role
// matrix and break-glass accounts. Pure functions. Sources: engine/knowledge/identity.json (Broadcom TechDocs, VCF 9.1).
import { IDENTITY } from "../../engine/src/knowledge.js";
                                                         
                                                            
import { fleetName, instName, domName, newIdentity, instDomName } from "./design.js";

export { IDENTITY };
export const ACCESS                              = [["admin", "Administrator"], ["operator", "Operator"], ["readonly", "Read-only"]];
export const accessLabel = (a        ) => ACCESS.find(x => x[0] === a)?.[1] || a;
/** Starter roles the user renames to their own groups. */
export const STARTER_ROLES                      = [{ group: "vcf-admins", scope: "all", access: "admin" }, { group: "vcf-operators", scope: "all", access: "operator" }, { group: "vcf-auditors", scope: "all", access: "readonly" }];

export const idOf = (d        )            => {
  const n = newIdentity(), x = d.identity || n;
  return { ...n, ...x, dir: { ...n.dir, ...(x.dir || {}) }, breakGlass: { ...n.breakGlass, ...(x.breakGlass || {}) }, roles: Array.isArray(x.roles) ? x.roles : [] };
};
export const kindOf = (I           ) => I.idp ? IDENTITY.providers[I.idp]?.kind || "" : "";

/** What a role can cover: the whole design, a fleet, an instance or a domain. */
export function scopes(d        )                     {
  const out                     = [["all", "Every fleet"]], many = d.fleets.length > 1;
  d.fleets.forEach((f, fi) => {
    const fn = fleetName(f, fi); if (many) out.push([f.id, fn]);
    f.instances.forEach((inst, ii) => {
      const pre = `${many ? fn + " · " : ""}`;
      if (f.instances.length > 1) out.push([inst.id, `${pre}${instName(inst, ii)}`]);
      inst.domains.forEach(dm => out.push([dm.id, `${pre}${instDomName(f, ii, dm)}`]));
    });
  });
  return out;
}
export const scopeLabel = (d        , s        ) => scopes(d).find(x => x[0] === s)?.[1] || "";

const SRC = "Broadcom TechDocs, VCF 9.1: Identity Broker design";
/** The identity checks, with the rest of the design's checks. */
export function identityChecks(d        )            {
  const I = idOf(d), w            = [], kind = kindOf(I);
  if (I.mode === "embedded") {
    const multi = d.fleets.some(f => f.instances.length > 1);
    w.push({ lvl: multi ? "warn" : "info", t: `Identity Broker embedded in the management vCenter: intended for labs and proofs of concept${multi ? ", typically within one VCF instance, and this design has several" : ""}. Instance mode is Broadcom's recommendation for production; an embedded broker can move to instance mode later (${SRC}).` });
  }
  if (!I.idp) w.push({ lvl: "info", t: "Identity and access: no identity provider chosen yet. VCF Single Sign-On is set up in VCF Operations after deployment." });
  else if (!I.provisioning) w.push({ lvl: "info", t: `Identity and access: choose how users and groups reach VCF from ${IDENTITY.providers[I.idp].label}.` });
  if (kind === "directory") {
    if (!I.dir.dc1) w.push({ lvl: "info", t: "Identity and access: the directory's domain controllers (or LDAP servers) are still needed." });
    else if (!I.dir.dc2) w.push({ lvl: "warn", t: "Identity and access: only one directory server. Sign-in stops when it does; add a second." });
    if (!I.dir.ldaps) w.push({ lvl: "warn", t: "Identity and access: the directory connection isn't encrypted. Without LDAPS the bind account's password and directory data cross the network in clear text." });
  }
  const ok = new Set(scopes(d).map(x => x[0]));
  if (I.roles.some(r => !r.group.trim())) w.push({ lvl: "warn", t: "Identity and access: a role has no identity provider group." });
  for (const r of I.roles) if (!ok.has(r.scope)) w.push({ lvl: "warn", t: `Identity and access: ${r.group || "a role"} covered a part of the design that's gone. Choose its scope again.` });
  if (I.idp && I.roles.length && !I.roles.some(r => r.access === "admin" && r.scope === "all" && r.group.trim()))
    w.push({ lvl: "warn", t: "Identity and access: no group has administrator access to every fleet. Keep one, besides the break-glass accounts." });
  if (I.idp && !I.breakGlass.holder.trim()) w.push({ lvl: "info", t: "Identity and access: name who holds the break-glass accounts (local administrator accounts that work when the identity provider is down)." });
  return w;
}

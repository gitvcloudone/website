// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// Identity and access: VCF Single Sign-On through the Identity Broker. The mode (Broadcom recommends instance mode for production),
// the identity provider and provisioning, a directory's connection (what the Planning and Preparation Workbook asks for; never a
// password), the customer's role matrix and who holds the break-glass accounts.
                                     
import { frame, textIn, selectIn, numIn, checkIn, button, esc, tip } from "../ui.js";
import { idOf, kindOf, IDENTITY, ACCESS, scopes } from "../identity.js";

export const identity       = {
  id: "identity", title: "Identity and access",
  render: (v) => {
    const d = v.d, I = idOf(d), kind = kindOf(I), S = scopes(d);
    const provs = Object.entries(IDENTITY.provisioning).filter(([, p]) => p.for === kind);
    const D = I.dir;
    const dir = kind === "directory" ? `
      <h3 class="sub" style="margin:0">Directory${tip("What the Identity Broker needs to read the directory, as in the Planning and Preparation Workbook. The bind account's password is entered at deployment, never here.")}</h3>
      <div class="grid">
        ${textIn("Directory display name", "identity", "dir.name", D.name, { placeholder: "Acme", max: 120 })}
        ${textIn("Primary domain controller", "identity", "dir.dc1", D.dc1, { placeholder: "ad01.acme.com", max: 255 })}
        ${textIn("Secondary domain controller", "identity", "dir.dc2", D.dc2, { placeholder: "ad02.acme.com", max: 255 })}
        <span>${checkIn("Encrypted (LDAPS)", "identity", "dir.ldaps", D.ldaps, { title: "LDAP over TLS for every connection to the directory" })}</span>
        ${numIn("Port", "identity", "dir.port", D.port, { min: 1, max: 65535, step: 1, t: "int", tip: "636 for LDAPS, 389 for LDAP; 3269 or 3268 for a global catalog." })}
        ${selectIn("Search attribute", "identity", "dir.attr", D.attr, [["sAMAccountName", "sAMAccountName"], ["userPrincipalName", "userPrincipalName"]])}
        <span class="span2">${textIn("Base DN", "identity", "dir.baseDn", D.baseDn, { placeholder: "DC=acme,DC=com", max: 300 })}</span>
        <span class="span2">${textIn("Bind user", "identity", "dir.bindUser", D.bindUser, { placeholder: "CN=svc-vcf-idb,OU=Service Accounts,DC=acme,DC=com", max: 300 })}</span>
        <span class="span2">${textIn("Group base DN", "identity", "dir.groupDn", D.groupDn, { placeholder: "OU=Groups,DC=acme,DC=com", max: 300 })}</span>
        <span class="span2">${textIn("User base DN", "identity", "dir.userDn", D.userDn, { placeholder: "OU=Users,DC=acme,DC=com", max: 300 })}</span>
      </div>` : kind === "federated" ? `<div class="grid"><span class="span2">${textIn("Identity provider address", "identity", "url", I.url, { placeholder: "https://login.acme.com (issuer or metadata URL)", max: 300, tip: "Optional: where the Identity Broker finds the identity provider. Set up the trust in VCF Operations after deployment." })}</span></div>` : "";
    const roleRow = (r                          ) => `<tr>
      <td>${textIn("", r.id, "group", r.group, { placeholder: "Identity provider group", max: 120, aria: "Group" })}</td>
      <td>${selectIn("", r.id, "scope", S.some(x => x[0] === r.scope) ? r.scope : "", [...(S.some(x => x[0] === r.scope) ? [] : [["", "Choose again"]                    ]), ...S], { aria: `${r.group || "Role"} scope` })}</td>
      <td>${selectIn("", r.id, "access", r.access, ACCESS, { aria: `${r.group || "Role"} access` })}</td>
      <td>${button("Remove", { "data-remove": r.id, "aria-label": `Remove ${r.group || "role"}` }, "link")}</td></tr>`;
    const B = I.breakGlass;
    return frame("identity", "Identity and access", "", `
      <div class="grid">
        ${selectIn("Identity Broker", "identity", "mode", I.mode, Object.entries(IDENTITY.modes).map(([k, m]) => [k, m.label]                    ), { tip: "Instance mode runs the broker as a VCF management service in the management domain: Broadcom's recommendation for production. Embedded (in the management vCenter) is for labs and proofs of concept and can move to instance mode later." })}
        ${selectIn("Identity provider", "identity", "idp", I.idp, [["", "Not chosen yet"], ...Object.entries(IDENTITY.providers).map(([k, p]) => [k, p.label]                    )], { tip: "One identity provider per Identity Broker. Federated providers sign users in with SAML 2.0 or OIDC; a directory (AD over LDAP, OpenLDAP) is read directly." })}
        ${kind ? selectIn("Users and groups", "identity", "provisioning", I.provisioning, [["", "Not chosen yet"], ...provs.map(([k, p]) => [k, p.label]                    )], { tip: "SCIM: the identity provider pushes users and groups. Just-in-time: groups come from the sign-in at first login. Directory: selected users and groups sync at intervals; passwords never do." }) : ""}
      </div>
      ${dir}
      <h3 class="sub" style="margin:0">Roles${tip("Which identity provider group gets which access, and where: every fleet, one fleet, one instance or one domain. Use the groups' names as they are in the identity provider.")}</h3>
      ${I.roles.length ? `<div class="tablewrap"><table class="roles"><thead><tr><th>Group</th><th>Scope</th><th>Access</th><th></th></tr></thead><tbody>${I.roles.map(roleRow).join("")}</tbody></table></div>` : `<p class="hint" style="margin:0">No roles yet.</p>`}
      <div class="row" style="gap:8px;flex-wrap:wrap">${button("Add a role", { "data-add": "role" })}${I.roles.length ? "" : button("Start with admins, operators and auditors", { "data-add": "role", "data-starter": "1" }, "link")}</div>
      <h3 class="sub" style="margin:0">Break-glass accounts${tip("Local administrator accounts that still work when the identity provider is down. Record who holds them and where they're kept, never the passwords.")}</h3>
      <div class="grid">
        ${textIn("Held by", "identity", "breakGlass.holder", B.holder, { placeholder: "Infrastructure on-call lead", max: 120 })}
        ${textIn("Kept in", "identity", "breakGlass.vault", B.vault, { placeholder: "The corporate password vault", max: 120 })}
        ${numIn("Rotate every (days, 0 = not set)", "identity", "breakGlass.rotationDays", B.rotationDays, { min: 0, max: 3650, step: 1, t: "int" })}
        <span class="span2">${textIn("Notes", "identity", "breakGlass.notes", B.notes, { placeholder: "How to get access, approvals, audit", max: 1000 })}</span>
      </div>
      ${I.mode === "embedded" ? `<p class="hint" style="margin:0;color:var(--warn)">Embedded is for labs and proofs of concept.</p>` : ""}
      <p class="hint" style="margin:0">${esc(kind === "directory" ? "The workbook fill takes the directory details into Deploy Fleet Management Day-N." : "VCF Single Sign-On is set up in VCF Operations after deployment.")}</p>`);
  },
};

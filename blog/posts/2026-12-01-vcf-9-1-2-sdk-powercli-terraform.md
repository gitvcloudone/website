---
title: VCF 9.1.2 for automation: 65 new APIs, PowerCLI, the SDKs and the vSphere Terraform provider
date: 2026-12-01
type: update
product: vcf
topics: vmware
sources:
  - Broadcom blog: VCF API, SDK and PowerCLI Updates with VCF 9.1.2 Release | https://blogs.vmware.com/cloud-foundation/2026/12/01/vcf-api-sdk-and-powercli-updates-with-vcf-9-1-2-release/
  - Broadcom TechDocs: Changelog for VCF 9.1.2 | https://techdocs.broadcom.com/us/en/vmware-cis/vcf/vcf-9-0-and-later/9-1/release-notes/vmware-cloud-foundation-9-1-2-0-release-notes/vcf-sdks-apis-and-clis-9-1-2/vcf-changelog.html
  - Broadcom TechDocs: VCF PowerCLI 9.1.2 release notes | https://techdocs.broadcom.com/us/en/vmware-cis/vcf/vcf-9-0-and-later/9-1/release-notes/vmware-cloud-foundation-9-1-2-0-release-notes/vcf-sdks-apis-and-clis-9-1-2/vcf-powercli-9-1-2-0-release-notes.html
  - Broadcom TechDocs: VCF SDK 9.1.2 release notes | https://techdocs.broadcom.com/us/en/vmware-cis/vcf/vcf-9-0-and-later/9-1/release-notes/vmware-cloud-foundation-9-1-2-0-release-notes/vcf-sdks-apis-and-clis-9-1-2/vcf-sdks-9-1-2-0-release-notes.html
  - Broadcom Developer: vSphere Automation API 9.1.2 changelog | https://developer.broadcom.com/xapis/vsphere-automation-api/9.1.2/changelog/
  - Broadcom TechDocs: NSX Policy API 9.1.2 changelog | https://techdocs.broadcom.com/us/en/vmware-cis/vcf/vcf-9-0-and-later/9-1/release-notes/vmware-cloud-foundation-9-1-2-0-release-notes/vcf-sdks-apis-and-clis-9-1-2/vcf-changelog/nsx-nsx-policy-changelog.html
  - Broadcom Developer: VCF Operations API 9.1.2 changelog | https://developer.broadcom.com/xapis/vcf-operations-api/9.1.2/changelog/
  - Broadcom Developer: Realtime Metrics API 9.1.2 changelog | https://developer.broadcom.com/xapis/realtime-metrics-api/9.1.2/changelog/
  - Broadcom Developer: VCF Fleet LCM Service APIs 9.1.2 changelog | https://developer.broadcom.com/xapis/vcf-fleet-lcm-service-apis/9.1.2/changelog/
  - Broadcom Developer: VMware Identity Broker 9.1.2 changelog | https://developer.broadcom.com/xapis/vmware-identity-broker/9.1.2/changelog/
  - GitHub: Terraform Provider for vSphere v2.18.0 | https://github.com/vmware/terraform-provider-vsphere/releases/tag/v2.18.0
  - GitHub: vsphere_namespace resource documentation (v2.18.0) | https://github.com/vmware/terraform-provider-vsphere/blob/v2.18.0/docs/resources/namespace.md
---
VCF 9.1.2 shipped on November 24 with AI quickstarts, GitOps and vSAN object storage. The automation side of the release got less attention, but it's where the changes most likely to break an existing script are. This is a rundown of what changed in the APIs, PowerCLI, the SDKs and the vSphere Terraform provider, and what to check before you upgrade any of them.

**The short version.** There are 65 new API operations across 20 VCF APIs, and none deprecated or removed, so existing integrations keep working. PowerCLI 9.1.2 adds Kerberos sign-in and raises the minimum PowerShell version. The Java SDK drops a dependency your build may have relied on. The vSphere Terraform provider changes how storage policies are written for vSphere Namespaces.

**The APIs: additions only.** Broadcom's 9.1.2 changelog counts new, deprecated and removed operations for every VCF API. This release only adds, which is the best kind of release for anyone maintaining integrations. The changelog lists operations by name rather than describing them, so here's what the names show for the APIs with the most change:

- **vSphere Automation API (6 new):** health checks for the vCenter appliance's certificates and services, a call that returns the server identity for backups, and a cluster-level configuration services policy you can get, set and reset.
- **NSX Policy API (13 new):** DNS resolver configuration, resolved IPs and status for Tier-0 gateway firewalls, plus a set of runbook endpoints.
- **VCF Operations API (11 new):** application monitoring templates, IWA keytab validation, password policy constraints, and Salt master and minion management, including minion key rotation.
- **Realtime Metrics API (9 new):** Prometheus-style query endpoints for instant queries, range queries, series, labels and sources.
- **VCF Fleet LCM (3 new):** support bundles generated and retrieved per lifecycle task, and management of legacy component credentials.
- **VMware Identity Broker (2 new):** SCIM schema lookup.

Smaller additions landed in the NSX Manager and NSX Autonomous Edge APIs (5 each), the Virtual Infrastructure JSON API (4), Provider Infrastructure (3), SDDC LCM (2) and Org access control (1 each). The SDDC Manager and VCF Installer APIs didn't change at all.

The Realtime Metrics additions are the ones I'd look at first if you run your own monitoring. Endpoints shaped like Prometheus queries are a familiar pattern for anyone who already writes PromQL, and the per-task support bundles in Fleet LCM are handy if your runbooks collect logs after a failed upgrade.

**PowerCLI 9.1.2: Kerberos sign-in, and a new PowerShell minimum.** `Connect-VIServer` now supports Kerberos integrated authentication. When vCenter is federated with a VMware Identity Broker configured for integrated authentication, a script can connect using your existing Kerberos sign-in instead of a stored password. `New-VcfOAuthSecurityContext` gets the same support plus a `-Port` parameter for identity endpoints on custom ports. `Get-Log` can collect diagnostic logs from encrypted ESX hosts again, which matters if you encrypt hosts and rely on PowerCLI for support bundles.

Two requirements changed, and they're the ones to check first. PowerCLI now needs PowerShell 7.4.0 or later, and the Image Builder cmdlets need Python 3.11 or later, since Python 3.7 to 3.10 are no longer supported for Image Builder. Check your build agents and jump hosts before upgrading:

```powershell
$PSVersionTable.PSVersion
Update-Module VCF.PowerCLI
```

**The SDKs: one change that can break a Java build.** The Java and Python SDKs (build 25947582) are mostly a maintenance release with upgraded open-source dependencies. The Java SDK needs Java 17 or later and supports the LTS releases 17, 21 and 25. The change to watch: the SDK's Maven POMs no longer include `commons-logging`. If your code used it without declaring it, the build will fail until you add it as a direct dependency.

The Python SDK supports Python 3.10 through 3.14 and is now much friendlier to type checkers. It ships `py.typed` markers and Google-style docstrings, and fixes several pyVmomi type hints, including `fault.msg` no longer tripping type checkers. Both SDKs also fix a bug where self-referential SDDC Manager API error definitions caused a `StackOverflowError` in Java or a `RecursionError` in Python.

**Terraform provider for vSphere 2.18.0: namespaces grow up.** Version 2.18.0 came out on November 9, and most of it is about vSphere Namespaces, the slices of a Supervisor that teams deploy Kubernetes clusters and VMs into. You can now:

- assign `OWNER`, `EDIT` or `VIEW` roles to users and groups
- set per-zone CPU and memory limits and reservations, including VM class reservations (vCenter 9.0 or later)
- back a namespace with NSX VPC or vSphere networking
- import namespaces created outside Terraform

There are new `vsphere_supervisor` and `vsphere_content_library_items` data sources too, and a fix for plans that kept showing changes because of attribute ordering.

The breaking change is in how storage policies are written. The `storage_policies` list is gone. Each policy is now its own `storage_policy` block, which can also carry an optional limit in MiB:

```hcl
# Before 2.18.0
storage_policies = ["policy-a", "policy-b"]

# 2.18.0 and later
storage_policy {
  policy = "policy-a"
}

storage_policy {
  policy = "policy-b"
  limit  = 102400 # MiB, optional
}
```

Update any outputs or modules that read `storage_policies` from the namespace data source as well. Pin the provider version if you're not ready to change the configuration yet.

**What I'd do this week.** Check the PowerShell version everywhere PowerCLI runs, search your Java builds for `commons-logging`, and grep your Terraform for `storage_policies` before letting the provider float to 2.18.0. Everything else in this release is new capability you can adopt when you need it.

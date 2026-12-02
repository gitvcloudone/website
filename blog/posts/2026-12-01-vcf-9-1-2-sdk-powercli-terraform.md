---
title: VCF 9.1.2 updates the SDK, PowerCLI and the vSphere Terraform provider
date: 2026-12-01
type: update
product: vcf
topics: vmware
sources:
  - Broadcom blog: VCF API, SDK and PowerCLI Updates with VCF 9.1.2 Release | https://blogs.vmware.com/cloud-foundation/2026/12/01/vcf-api-sdk-and-powercli-updates-with-vcf-9-1-2-release/
  - Broadcom TechDocs: VCF PowerCLI 9.1.2 release notes | https://techdocs.broadcom.com/us/en/vmware-cis/vcf/vcf-9-0-and-later/9-1/release-notes/vmware-cloud-foundation-9-1-2-0-release-notes/vcf-sdks-apis-and-clis-9-1-2/vcf-powercli-9-1-2-0-release-notes.html
  - Broadcom TechDocs: VCF SDK 9.1.2 release notes | https://techdocs.broadcom.com/us/en/vmware-cis/vcf/vcf-9-0-and-later/9-1/release-notes/vmware-cloud-foundation-9-1-2-0-release-notes/vcf-sdks-apis-and-clis-9-1-2/vcf-sdks-9-1-2-0-release-notes.html
  - GitHub: Terraform Provider for vSphere v2.18.0 | https://github.com/vmware/terraform-provider-vsphere/releases/tag/v2.18.0
---
The automation tooling caught up with VCF 9.1.2. VCF PowerCLI 9.1.2 and the VCF SDK 9.1.2 shipped with the release on November 24, and version 2.18.0 of the vSphere Terraform provider came out earlier in the month. Each one has a change worth checking before you upgrade.

**PowerCLI 9.1.2.** `Connect-VIServer` now supports Kerberos integrated authentication, so a script can connect to vCenter using your existing Kerberos sign-in instead of stored credentials, as long as vCenter is federated with a VMware Identity Broker set up for integrated authentication. `New-VcfOAuthSecurityContext` gets the same support plus a `-Port` parameter for custom ports, and `Get-Log` can collect diagnostic logs from encrypted ESX hosts again. Two requirements changed: PowerShell 7.4.0 is now the minimum, and the Image Builder cmdlets need Python 3.11 or later.

**SDK 9.1.2.** The Python SDK supports Python 3.10 through 3.14, adds type hints for static checkers and fixes several pyVmomi type annotations. Both the Java and Python SDKs fix SDDC Manager API errors that could recurse until the client crashed. One change can break a Java build: the SDK's Maven POMs no longer bring in `commons-logging`, so declare it yourself if your code depended on it.

**Terraform provider for vSphere 2.18.0.** Most of this release is about vSphere Namespaces, the slices of a Supervisor that teams deploy Kubernetes clusters and VMs into. You can now assign roles to users and groups, set per-zone placement and limits, back a namespace with NSX VPC or vSphere networking, and import namespaces you created by hand. There are new `vsphere_supervisor` and `vsphere_content_library_items` data sources too. The breaking change: `storage_policies` on `vsphere_namespace` is replaced by one `storage_policy` block per policy, each with an optional storage limit. Update your configuration and any outputs that read the old attribute before you upgrade.

If you run PowerCLI from build agents or jump hosts, check their PowerShell version first. Anything older than 7.4.0 won't install the new release.

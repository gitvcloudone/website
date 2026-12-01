---
title: VMware HyperArmor is now generally available
date: 2026-11-30
type: update
product: vcf
topics: vmware
sources:
  - William Lam on X: VMware HyperArmor has officially GA'ed | https://x.com/lamw/status/2127582764778287196
  - VMware: VMware HyperArmor product page | https://www.vmware.com/products/security/hyperarmor
  - VCF blog: Proactive Defense: Enhancing Hypervisor Security in the AI Era | https://blogs.vmware.com/cloud-foundation/2026/10/13/proactive-hypervisor-defense-introducing-vmware-hyperarmor/
  - Broadcom: Broadcom Introduces VMware HyperArmor, Expanding Hypervisor Security and Protections for VMware Cloud Foundation | https://www.broadcom.com/company/news/product-releases/64761
  - VMware: VMware HyperArmor solution brief | https://www.vmware.com/docs/vmw-hyperarmor-solution-brief
---
VMware HyperArmor is now generally available, as Broadcom's William Lam shared today. It's a security layer for the ESX hypervisor in VCF and VVF environments, first announced in October, and it protects the host itself rather than the VMs running on it. It works with ESX 8.x and later, so it covers vSphere 8 hosts that haven't moved to VCF 9 yet as well as new VCF 9.0 and 9.1 environments.

The headline feature is virtual patching at the host. When a hypervisor vulnerability is disclosed, there's usually a gap of days or weeks before you've tested the patch and rolled it out to every host. HyperArmor closes that gap by watching process execution on the host and blocking the actions an exploit needs, with no reboot and no upgrade. Broadcom points to how fast that window has shrunk: the Cloud Security Alliance put the average time from disclosure to exploitation at 32 days in 2022 and 5 days in 2023. Virtual patching doesn't replace the real patch. It buys your team time to test it properly, and it complements the network-layer virtual patching that vDefend already does.

The second piece is a set of guardrails based on what the host is allowed to run. An ESX host runs a small, predictable set of processes, so HyperArmor inventories what's already there and then blocks unauthorized executables, scripts and file writes. Scripts found during that inventory keep working, and administrators approve new ones. All of this runs on the host, so nothing gets installed inside guest VMs.

The third piece is multi-factor authentication for SSH. HyperArmor adds a time-based one-time password to the ESX SSH login, tied to a separately defined identity. A stolen root password, still one of the most common ways into a hypervisor, is no longer enough to reach the command line on its own.

HyperArmor is an add-on and may need additional licensing on top of VCF or VVF; Broadcom hasn't published pricing. It's worth a look if your hosts are on a slow patch cycle, if SSH stays enabled for operations or tooling, or if you're in a regulated industry. Ask your Broadcom account team about licensing, then start with the guardrails on a test cluster to see which of your existing scripts and tools it flags before you turn on blocking in production.

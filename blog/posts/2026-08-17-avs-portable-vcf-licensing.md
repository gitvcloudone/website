---
title: Azure VMware Solution license dates and core counts for portable VCF
date: 2026-08-17
type: update
product: avs
topics: hyperscalers, vmware
sources:
  - Microsoft Learn: What's new in Azure VMware Solution | https://learn.microsoft.com/en-us/azure/azure-vmware/azure-vmware-solution-platform-updates
  - Microsoft Learn: Portable VMware Cloud Foundation licensing reference for Azure VMware Solution | https://learn.microsoft.com/en-us/azure/azure-vmware/portable-vcf-licensing-reference
---
Since November 1, 2025, new Azure VMware Solution nodes come without a VCF license. You buy the VCF subscription from Broadcom and register it on the private cloud. Azure calls this portable VCF, also known as BYOL. On August 17 a single licensing reference was published that puts the rules, dates and core math in one place. Two dates apply to existing environments:

- **October 31, 2026:** pay-as-you-go deployments that still use included licenses must move to portable VCF to stay compliant.
- **August 30, 2027:** reserved instances for license-included hosts must be exchanged for BYOL reservations, or the workloads moved off AVS. A reservation that expires before then loses its license-included benefit on its own expiry date.

Registration is per private cloud, not per Azure subscription. One VCF key can be split across several private clouds, as long as the total registered cores stay within what you bought. You can also mix licensing within a private cloud. License-included hosts stay covered up to your active license-included reservations, plus pay-as-you-go nodes deployed before October 15, 2025. You register cores only for the BYOL hosts. Cores per host are 36 for AV36 and AV36P, 48 for AV48, 52 for AV52 and 64 for AV64. For example, three license-included AV36P hosts plus four BYOL AV36P hosts need 144 registered cores, not 252.

vDefend Firewall is a separate Broadcom add-on with its own count. Distributed Firewall counts every host core in the private cloud, so 10 AV36P hosts means 360 cores. Gateway Firewall is NSX edges times vCPUs per edge times three. A Gen 2 private cloud has three large edges by default, at 8 vCPUs each, which is 72 cores (four edges if cluster 1 has four or more nodes). Firewall counts as enabled once you set a non-default distributed or gateway firewall policy, or a distributed firewall IPFIX profile. If you had vDefend on with an active license-included reservation before October 16, 2025, you keep that core count until the reservation expires or August 30, 2027, whichever is first.

Being short on cores makes the private cloud noncompliant, and a noncompliant private cloud can be suspended. Trials changed too. A three-node trial lasts 60 days, needs a Broadcom trial key before it deploys, and turns into billed hosts if you don't delete it in time. Registrations made by email before November 2025 had to be redone in the portal by March 31, 2026.

Check the Portable VCF (BYOL) page on each private cloud. Confirm the registered cores match your hosts, and that anything still on pay-as-you-go license-included capacity has moved.

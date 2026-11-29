---
title: VMware on Azure, Google Cloud and Oracle Cloud is now bring-your-own-license
date: 2026-11-24
type: article
product:
topics: hyperscalers, vmware
summary: Azure VMware Solution, Google Cloud VMware Engine and Oracle Cloud VMware Solution have all moved to customer-bought VCF licenses. Here are the dates, how each one counts what you owe, and what I'd check first.
sources:
  - Microsoft Learn: Portable VMware Cloud Foundation licensing reference for Azure VMware Solution | https://learn.microsoft.com/en-us/azure/azure-vmware/portable-vcf-licensing-reference
  - Microsoft Learn: Azure VMware Solution and VMware Cloud Foundation 9.1 | https://learn.microsoft.com/en-us/azure/azure-vmware/architecture-vmware-cloud-foundation
  - Google Cloud: VMware Engine latest service announcements (November 24, 2026) | https://cloud.google.com/vmware-engine/docs/service-announcements
  - Google Cloud: VCF license management | https://cloud.google.com/vmware-engine/docs/vcf-license-management
  - Google Cloud Blog: Introducing VMware solution on Google Cloud | https://cloud.google.com/blog/products/infrastructure-modernization/vmware-solution-on-google-cloud/
  - Oracle blog: Evolving Oracle Cloud VMware Solution for Broadcom's BYOL Model | https://blogs.oracle.com/cloud-infrastructure/ocvs-vcf-byol-guidance
  - Oracle blog: Bring Your Own License (BYOL) for Oracle Cloud VMware Solution is Now Generally Available | https://blogs.oracle.com/cloud-infrastructure/byol-for-ocvs-is-ga
  - Oracle Cloud VMware Solution FAQ | https://www.oracle.com/cloud/compute/vmware/faq/
---
For years, the VMware services on Azure, Google Cloud and Oracle Cloud sold you hosts with the VMware licenses built in. That model is ending on all three. You now buy a VCF subscription from Broadcom and register it with the cloud, and the cloud bills you for the infrastructure. With the Google Cloud VMware Engine announcement on November 24, all three now have firm end dates. I'm dating this article to that announcement, since it's the one that completed the set.

The idea is the same everywhere. The details aren't: the deadlines, what you count and where you register all differ. If you run VMware on more than one of these clouds, or you're choosing between them, those details decide your licensing bill and your calendar for the next year.

## The dates, cloud by cloud

**Oracle Cloud VMware Solution (OCVS)** published its plan on January 21, 2026, then moved the fastest:

- **January 21, 2026:** transition plan published.
- **March 17, 2026:** BYOL generally available. From March 22, monthly, 1-year and 3-year license-included terms ended and new SDDCs needed BYOL.
- **May 21, 2026:** BYOL required for every new SDDC and every new host. Hosts on hourly or monthly license-included pricing must switch. Hosts under an active commitment can run to its end.

**Azure VMware Solution (AVS):**

- **November 1, 2025:** new deployments must use portable VCF (Azure's name for BYOL).
- **October 31, 2026 (passed):** pay-as-you-go deployments on included licenses had to move to portable VCF.
- **August 30, 2027:** reserved instances for license-included hosts must be exchanged for BYOL reservations, or the workloads moved off. A reservation that expires sooner loses the benefit on its own expiry.

**Google Cloud VMware Engine (GCVE):**

- **October 15, 2025:** no new license-included usage.
- **June 30, 2027:** license-included pay-as-you-go ends. Keys must be registered before July 1, 2027.
- License-included committed use discounts run their full term, and you need keys as each one expires.

## How each cloud counts what you owe

The bigger difference is the unit and the scope.

On **AVS** you register cores per private cloud, at the full core count of each host: 36 for AV36 and AV36P, 48 for AV48, 52 for AV52, 64 for AV64. One key can be split across private clouds, and a private cloud can mix license-included and BYOL hosts while the old reservations last. vDefend Firewall is a separate add-on with its own core math.

On **GCVE** the requirement is worked out per Cloud Billing account and covers storage as well as cores. Most ve2 nodes are covered by cores alone. A ve1-standard-72 needs 36 VCF cores, and a ve2-standard-128 needs 64. A few storage-heavy, low-core nodes need extra, such as a ve2-mega-64 at 47 cores, or 32 cores plus 15 TiB of vSAN. Keys are registered once at the billing account level and cover all its projects.

On **OCVS** licenses are bought by OCPU or TiB. You register them in the tenancy's home region and create allocations in each region where you deploy. Once an SDDC is created on BYOL, every host added to it after that must be BYOL too.

On AVS and GCVE, a shortfall makes the environment noncompliant and can end in suspension. On OCVS, keeping your registrations accurate is your job, and a compliance violation restricts service limits and management capabilities.

## The date behind the dates

October 11, 2027 is when Broadcom ends service for vSphere 8, NSX 4 and ESXi 8. That's the date behind every VCF 9 plan here, and VCF 9 means BYOL on every one of them:

- **AVS:** private clouds are planned to move to VCF 9.1 (still pre-GA, planned on 9.1.2), BYOL only. A private cloud not on 9.1 by October 11, 2027 is unsupported. I wrote that up in [this AVS post](/updates/#avs-vcf-9-1-byol).
- **OCVS:** any upgrade to a newer VCF release, including VCF 9, requires moving remaining license-included capacity to BYOL. BYOL deployments run VCF 5.2.x today.
- **Google Cloud:** managed GCVE runs VCF 5.2. The VCF 9.x option is the separate, self-managed VMware solution on Google Cloud, which is BYOL from day one. See [that post](/updates/#gcve-vmware-solution-ga).

So even where the license deadline looks comfortable, the version deadline pulls the decision forward.

## What I'd do now

1. List every host or node, per cloud, with its licensing model and commitment end date. That list is your purchasing schedule.
2. Convert the list into the unit each cloud uses: cores per private cloud on AVS, cores plus vSAN per billing account on GCVE, OCPUs or TiB registered in the tenancy's home region and allocated per region on OCVS.
3. Compare the total with your Broadcom entitlement, including add-ons like vDefend.
4. Tackle pay-as-you-go capacity first (on AVS it should already have moved), since commitments and reservations generally buy you time.
5. Line the licensing work up with the VCF 9 plan for each cloud, so you only go through a renewal and an upgrade window once.

None of this changes how the services run day to day. What changes is who holds the license, and that's now you.

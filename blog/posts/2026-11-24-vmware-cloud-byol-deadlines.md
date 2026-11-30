---
title: AVS, GCVE and OCVS are now bring-your-own-license, and Amazon EVS always was
date: 2026-11-24
type: article
product:
topics: hyperscalers, vmware
summary: AVS, GCVE and OCVS have all moved to customer-bought VCF licenses, and Amazon EVS has required them since launch. Here are the dates, how each one counts what you owe, and what I'd check first.
sources:
  - Microsoft Learn: Portable VMware Cloud Foundation licensing reference for Azure VMware Solution | https://learn.microsoft.com/en-us/azure/azure-vmware/portable-vcf-licensing-reference
  - Microsoft Learn: Azure VMware Solution and VMware Cloud Foundation 9.1 | https://learn.microsoft.com/en-us/azure/azure-vmware/architecture-vmware-cloud-foundation
  - Google Cloud: VMware Engine latest service announcements (November 24, 2026) | https://cloud.google.com/vmware-engine/docs/service-announcements
  - Google Cloud: VCF license management | https://cloud.google.com/vmware-engine/docs/vcf-license-management
  - Google Cloud Blog: Introducing VMware solution on Google Cloud | https://cloud.google.com/blog/products/infrastructure-modernization/vmware-solution-on-google-cloud/
  - Oracle blog: Evolving Oracle Cloud VMware Solution for Broadcom's BYOL Model | https://blogs.oracle.com/cloud-infrastructure/ocvs-vcf-byol-guidance
  - Oracle blog: Bring Your Own License (BYOL) for Oracle Cloud VMware Solution is Now Generally Available | https://blogs.oracle.com/cloud-infrastructure/byol-for-ocvs-is-ga
  - Oracle Cloud VMware Solution FAQ | https://www.oracle.com/cloud/compute/vmware/faq/
  - AWS What's New: AWS announces general availability of Amazon Elastic VMware Service (Amazon EVS) | https://aws.amazon.com/about-aws/whats-new/2025/08/aws-general-availability-amazon-elastic-evs/
  - Amazon EVS User Guide: VCF licensing | https://docs.aws.amazon.com/evs/latest/userguide/vcf-license-mgmt.html
  - Amazon EVS FAQs | https://aws.amazon.com/evs/faqs/
---
For years, Azure VMware Solution (AVS), Google Cloud VMware Engine (GCVE) and Oracle Cloud VMware Solution (OCVS) sold you hosts with the VMware licenses built in. That model is ending on all three. You now buy a VCF subscription from Broadcom and register it with the cloud, and the cloud bills you for the infrastructure. With the Google Cloud VMware Engine announcement on November 24, all three now have firm end dates. I'm dating this article to that announcement, since it's the one that completed the set.

Amazon Elastic VMware Service (Amazon EVS) never had that model. It went GA in August 2025 requiring your own VCF subscription, and you can't buy VCF licenses through AWS. So EVS already works the way the other three now do, which makes it the easiest baseline if you're comparing all four. The AWS bill covers the EC2 hosts, on demand or on 1-year or 3-year terms, plus the VPC Route Server endpoints and the EVS control plane.

The idea is the same everywhere. The details aren't: the deadlines, what you count and where you register all differ. If you run VCF on more than one of these clouds, or you're choosing between them, those details decide your licensing bill and your calendar for the next year.

## The dates, cloud by cloud

**OCVS** published its plan on January 21, 2026, then moved the fastest:

- **January 21, 2026:** transition plan published.
- **March 17, 2026:** BYOL generally available. From March 22, monthly, 1-year and 3-year license-included terms ended and new SDDCs needed BYOL.
- **May 21, 2026:** BYOL required for every new SDDC and every new host. Hosts on hourly or monthly license-included pricing must switch. Hosts under an active commitment can run to its end.

**AVS:**

- **November 1, 2025:** new deployments must use portable VCF (Azure's name for BYOL).
- **October 31, 2026 (passed):** pay-as-you-go deployments on included licenses had to move to portable VCF.
- **August 30, 2027:** reserved instances for license-included hosts must be exchanged for BYOL reservations, or the workloads moved off. A reservation that expires sooner loses the benefit on its own expiry.

**GCVE:**

- **October 15, 2025:** no new license-included usage.
- **June 30, 2027:** license-included pay-as-you-go ends. Keys must be registered before July 1, 2027.
- License-included committed use discounts run their full term, and you need keys as each one expires.

**Amazon EVS:**

- **August 5, 2025:** generally available, with VCF license portability from Broadcom as the only option. There was never a license-included phase, so there's no licensing deadline. Environments on VCF 5.2 still reach end of service on October 11, 2027 (see below).

## How each cloud counts what you owe

The bigger difference is the unit and the scope.

On **AVS** you register cores per private cloud, at the full core count of each host: 36 for AV36 and AV36P, 48 for AV48, 52 for AV52, 64 for AV64. One key can be split across private clouds, and a private cloud can mix license-included and BYOL hosts while the old reservations last. vDefend Firewall is a separate add-on with its own core math.

On **GCVE** the requirement is worked out per Cloud Billing account and covers storage as well as cores. Most ve2 nodes are covered by cores alone. A ve1-standard-72 needs 36 VCF cores, and a ve2-standard-128 needs 64. A few storage-heavy, low-core nodes need extra, such as a ve2-mega-64 at 47 cores, or 32 cores plus 15 TiB of vSAN. Keys are registered once at the billing account level and cover all its projects.

On **OCVS** licenses are bought by OCPU or TiB. You register them in the tenancy's home region and create allocations in each region where you deploy. Once an SDDC is created on BYOL, every host added to it after that must be BYOL too.

On **Amazon EVS** you bring an active VCF subscription with license portability, and perpetual vSphere licenses aren't supported. On VCF 5.2, where EVS deploys VCF for you, you pass a VCF solution key and a vSAN key when you create the environment, sized for the four initial hosts: 256 cores and 110 TiB on i4i.metal, for example. Each key can be used in only one EVS environment. On VCF 9, you install VCF yourself in evaluation mode and add your keys in the VCF management appliance before the evaluation period ends.

On AVS and GCVE, a shortfall makes the environment noncompliant and can end in suspension. On OCVS, keeping your registrations accurate is your job, and a compliance violation restricts service limits and management capabilities. On Amazon EVS, keys aren't validated by the service, and unlicensed hosts aren't supported. On VCF 5.2, removing the keys from SDDC Manager, or swapping in one that's in use elsewhere, fails the environment status check and blocks adding hosts.

## The date behind the dates

October 11, 2027 is when Broadcom ends service for vSphere 8, NSX 4, ESXi 8 and VCF 5.2. That's the date behind every VCF 9 plan here. On AVS, GCVE and OCVS, VCF 9 also means BYOL. On Amazon EVS, every version already does:

- **AVS:** private clouds are planned to move to VCF 9.1 (still pre-GA, planned on 9.1.2), BYOL only. A private cloud not on 9.1 by October 11, 2027 is unsupported. I wrote that up in [this AVS post](/updates/#avs-vcf-9-1-byol).
- **OCVS:** any upgrade to a newer VCF release, including VCF 9, requires moving remaining license-included capacity to BYOL. BYOL deployments run VCF 5.2.x today.
- **GCVE:** managed GCVE runs VCF 5.2. The VCF 9.x option is the separate, self-managed VMware solution on Google Cloud, which is BYOL from day one. See [that post](/updates/#gcve-vmware-solution-ga).
- **Amazon EVS:** VCF 9.0 and 9.1 are already supported, alongside 5.2.1 and 5.2.2, and every version needs your own VCF subscription. There's no license change to make, but environments on VCF 5.2 reach end of service on October 11, 2027, and upgrading the VCF stack is your job, so plan the move to VCF 9. I covered the VCF 9 deployment model in [this EVS post](/updates/#evs-vcf-9).

So even where the license deadline looks comfortable, the version deadline pulls the decision forward.

## What I'd do now

1. List every host or node, per cloud, with its licensing model and commitment end date. That list is your purchasing schedule.
2. Convert the list into the unit each cloud uses: cores per private cloud on AVS, cores plus vSAN per billing account on GCVE, OCPUs or TiB registered in the tenancy's home region and allocated per region on OCVS, and on Amazon EVS, cores and vSAN TiB per environment on VCF 5.2, or the keys your VCF 9 deployment needs.
3. Compare the total with your Broadcom entitlement, including add-ons like vDefend.
4. Tackle pay-as-you-go capacity first (on AVS it should already have moved), since commitments and reservations generally buy you time.
5. Line the licensing work up with the VCF 9 plan for each cloud, so you only go through a renewal and an upgrade window once.

None of this changes how the services run day to day. What changes on AVS, GCVE and OCVS is who holds the license, and that's now you, as it always was on EVS.

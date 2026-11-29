---
title: Oracle Cloud VMware Solution moves to bring-your-own VCF licenses
date: 2026-03-17
type: update
product: ocvs
topics: hyperscalers, vmware
sources:
  - Oracle blog: Bring Your Own License (BYOL) for Oracle Cloud VMware Solution is Now Generally Available | https://blogs.oracle.com/cloud-infrastructure/byol-for-ocvs-is-ga
  - Oracle blog: Evolving Oracle Cloud VMware Solution for Broadcom's BYOL Model | https://blogs.oracle.com/cloud-infrastructure/ocvs-vcf-byol-guidance
  - OCI release notes: Oracle Cloud VMware Solution Supports Broadcom's BYOL Model | https://docs.oracle.com/en-us/iaas/releasenotes/oracle-cloud-vmware-solution/byol.htm
  - OCI release notes: BYOL Capability Enhancements | https://docs.oracle.com/en-us/iaas/releasenotes/oracle-cloud-vmware-solution/byol-update.htm
  - OCI documentation: Managing VMware Licenses | https://docs.oracle.com/en-us/iaas/Content/VMware/Concepts/managing-licenses.htm
---
Oracle Cloud VMware Solution (OCVS) used to bundle VMware licenses with its hosts. BYOL went GA on March 17. Now you buy VCF from Broadcom, sized in OCPUs or TiB, and OCI bills the hosts at its bare-metal compute rates. The transition plan was published on January 21 and runs in three stages:

- **Until March 21, 2026:** license-included SDDCs could still be created on any term, from hourly to 3-year.
- **March 22 to May 20, 2026:** monthly, 1-year and 3-year license-included terms ended. New SDDCs needed BYOL. Existing SDDCs could scale only with hourly license-included hosts, and expiring commitments dropped to hourly.
- **From May 21, 2026:** BYOL is required for every new SDDC and every new host. Hosts on an active license-included commitment can run to its end or switch early. Hosts on hourly or monthly license-included pricing must switch.

Upgrading to a newer VCF release, including VCF 9, also means moving whatever license-included capacity is left to BYOL. At GA, BYOL deployments run the latest VCF 5.2.x.

The mechanics work in two steps. You register your Broadcom licenses once in the tenancy's home region, then create allocations in each OCI region where you'll deploy. When you create an SDDC, add a cluster or add a host, you pick an allocation. An SDDC created on BYOL stays BYOL for every scale-out after that. Existing license-included hosts can be switched by attaching them to an allocation, and the cluster view now shows each host's license model. The vDefend Firewall and Avi Load Balancer add-ons need their own Broadcom licenses through the same process. In June, three enhancements followed: a Broadcom Site ID at registration, a VCF BYOL Allocation ID when replacing or upgrading a host, and add-on reporting in the console.

The operating model doesn't change. OCVS was always customer-managed, with full admin access to the VMware stack, and now license compliance is also yours. List every host with its commitment end date. Those dates now drive when you need Broadcom licenses, and a VCF 9 upgrade needs everything on BYOL anyway.

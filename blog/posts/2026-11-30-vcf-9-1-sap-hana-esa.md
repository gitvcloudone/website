---
title: SAP HANA on VCF 9.1 now supported with vSAN ESA compression and encryption
date: 2026-11-30
type: update
product: vcf
topics: vmware
sources:
  - VCF blog: SAP HANA on VCF 9.1: Upgrading to vSAN ESA and the Impact of Double Encryption and Compression | https://blogs.vmware.com/cloud-foundation/2026/11/30/sap-hana-on-vcf-9-1-upgrading-to-vsan-esa-and-the-impact-of-double-encryption-and-compression/
---
SAP has granted support for running SAP HANA on VCF 9.1 with vSAN 9.1 ESA native datastore compression, with or without data-at-rest encryption. ESA is the Express Storage Architecture, the single-tier vSAN design, unlike the cache-plus-capacity disk groups of the original architecture (OSA). These capabilities are not supported on vSAN 9.0 or on OSA, and the SAP note to read is 3663150.

The part most HANA teams worry about is double encryption: HANA's own database encryption stacked on top of vSAN datastore encryption. The published test used a 3-node cluster with two active hosts and one HA spare, running 8 HANA VMs, and the configuration passed the test suites. Average host CPU stayed at about 54 to 55 percent across compression only, compression plus vSAN encryption, and full double encryption. Synchronous 4K redo-log overwrite latency was 0.59, 0.61 and 0.60 ms across the three runs. These are results from a single test bed and may differ from OEM-certified HCI configurations, so treat them as a guide and not a sizing promise.

Don't expect much from compression on HANA data itself: the measured saving on HANA VM volumes was roughly 3 to 5 percent. OS disks and non-database volumes compress much better, which is where the capacity gain comes from.

On identical Ice Lake hardware, ESA with compression finished the stress suite 26.8 percent faster than uncompressed OSA, even with double the background query threads per VM, and used less host CPU. That test used RAID-1 on both sides. RAID-5 on ESA gives much better capacity efficiency than RAID-1, while the tested OSA setup under RAID-5 struggled to hold sub-millisecond write latency.

If you run HANA on OSA or on vSAN 9.0, the first thing to check is your hardware vendor's certified HCI configuration and the SAP note above, since the support depends on VCF and vSAN 9.1 on ESA.

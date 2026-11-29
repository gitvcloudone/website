---
title: Oracle Cloud VMware Solution adds a 36-core compute host
date: 2026-07-21
type: update
product: ocvs
topics: hyperscalers, vmware
sources:
  - Oracle blog: Introducing BM.Optimized3.36 for Oracle Cloud VMware Solution: A New Compute- Host Option for VMware Workloads | https://blogs.oracle.com/cloud-infrastructure/bm-optimized3-36-ocvs
  - Oracle Cloud VMware Solution FAQ | https://www.oracle.com/cloud/compute/vmware/faq/
  - OCI documentation: Managing VMware Licenses | https://docs.oracle.com/en-us/iaas/Content/VMware/Concepts/managing-licenses.htm
---
Oracle Cloud VMware Solution has a new ESXi host shape, BM.Optimized3.36. It adds to the existing shapes rather than replacing any of them. The specs:

- **CPU:** 36 OCPUs, Intel Xeon 6354
- **Memory:** 512 GB
- **Local storage:** 3.84 TB NVMe
- **Network:** 2 x 50 Gbps, plus 1 x 100 Gbps RDMA

It fills a gap in the lineup. The DenseIO shapes provide local NVMe for vSAN, and the Standard shapes have no local NVMe and use OCI Block Volumes. Optimized3.36 is for workloads limited by CPU rather than storage or memory: application and middleware tiers, Java and web servers, dev/test, Kubernetes worker nodes, and VDI management components. It's a poor fit for clusters that need a lot of local vSAN capacity or very large memory per host. With 3.84 TB of local NVMe per host, confirm which datastore model OCVS supports on this shape before you design around it.

You can mix host shapes in a cluster if they share a processor vendor, so this one goes alongside the other Intel shapes, not the AMD ones. At launch it's available in São Paulo, Frankfurt, Osaka, Tokyo, London, Ashburn and Phoenix, depending on regional capacity. Pricing is on the OCVS price list and in the OCI cost estimator.

Look at it for clusters you've been sizing up just to get CPU. If a tier is CPU-bound and its storage already lives elsewhere, a smaller, faster host can mean fewer OCPUs to run, and under BYOL fewer OCPUs to license from Broadcom, than a bigger shape.

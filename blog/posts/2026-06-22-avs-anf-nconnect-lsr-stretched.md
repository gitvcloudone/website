---
title: Azure VMware Solution adds nconnect for Azure NetApp Files and Live Site Recovery for stretched clusters
date: 2026-06-22
type: update
product: avs
topics: hyperscalers, vmware
sources:
  - Microsoft Learn: What's new in Azure VMware Solution | https://learn.microsoft.com/en-us/azure/azure-vmware/azure-vmware-solution-platform-updates
  - Microsoft Tech Community: Boost performance with NFS nconnect on Azure NetApp Files datastores for Azure VMware Solution | https://techcommunity.microsoft.com/blog/azurestorageblog/boost-performance-with-nfs-nconnect-on-azure-netapp-files-datastores-for-azure-v/4528858
  - Microsoft Learn: Attach Azure NetApp Files datastores to Azure VMware Solution hosts | https://learn.microsoft.com/en-us/azure/azure-vmware/attach-azure-netapp-files-to-azure-vmware-solution-hosts
  - Microsoft Learn: Deploy disaster recovery with VMware Site Recovery Manager | https://learn.microsoft.com/en-us/azure/azure-vmware/disaster-recovery-using-vmware-site-recovery-manager
---
Two changes went GA on Azure VMware Solution in May and June. One is for storage performance, the other for disaster recovery.

By default, each ESXi host reaches an NFS datastore over a single TCP connection, and that one stream caps how much I/O a host can push to the datastore. nconnect, added in vSphere 8.0 U2, lets a host open several connections to the same datastore. On AVS with Azure NetApp Files it's fixed at four connections, and you can't change that. It works on Gen 1 and Gen 2 private clouds. Turning it on doesn't disrupt running workloads. You request it per datastore through a support request, giving the resource group, SDDC, cluster and datastore names. You can go back to a single connection later, and the Get-NFSDatastoreNConnectValue run command shows what's set.

Until now, the way to get more throughput was more datastores. The published AVS figures show 8K IOPS from one host rising from about 156,000 with one datastore to about 389,000 with sixteen, purely from the extra connections. nconnect gives a single datastore four of those connections. AVS-specific nconnect benchmarks weren't published at announcement, so treat that as the pattern, not a promise. Each host supports up to 256 NFS connections, which at four per datastore means up to 64 datastores. Keep the setting the same on every host in a cluster so vMotion behaves predictably.

The second change is VMware Live Site Recovery (formerly Site Recovery Manager) for stretched clusters. You can now protect VMs on an AVS vSAN stretched cluster and recover them in another AVS private cloud, which gives stretched-cluster workloads cross-region DR. It uses vSphere Replication, configured per VM. Array-based replication isn't supported. The current Live Site Recovery version on AVS is 9.0.2.1.

If you run databases on ANF datastores and split them across several datastores just for performance, enable nconnect on the busiest one first and compare. If you run a stretched cluster with no DR copy outside the region, Live Site Recovery is now the supported way to add one.

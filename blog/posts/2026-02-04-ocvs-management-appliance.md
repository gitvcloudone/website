---
title: Oracle Cloud VMware Solution can add hosts and datastores from inside vSphere
date: 2026-02-04
type: update
product: ocvs
topics: hyperscalers, vmware
sources:
  - OCI release notes: Management Appliance for Oracle Cloud VMware Solution | https://docs.oracle.com/en-us/iaas/releasenotes/oracle-cloud-vmware-solution/management-appliance-release.htm
  - OCI documentation: VMware Solution Management Appliance | https://docs.oracle.com/en-us/iaas/Content/VMware/Tasks/ocvs-management-app.htm
---
Adding an ESXi host or a datastore in Oracle Cloud VMware Solution has always taken two consoles. You provision the resource in the OCI Console, then switch to the vSphere Client to finish the job. It works, but it's slow and easy to get wrong halfway through.

The new Management Appliance moves those tasks into vSphere. It's a small Compute instance in your own tenancy (VM.Standard.E5.Flex with 1 OCPU and 12 GB of memory) plus a plugin in vSphere. From vSphere you can add an ESXi host, add a datastore, set up ESXi host metrics for export to the OCI Monitoring service, and watch the appliance's jobs. You install it from the OCI Console or CLI, can terminate it when you're done, and pay for the instance at normal OCI rates.

It's optional for host and datastore work, which still runs the old way through both consoles. Metrics export is the exception, because it only works through the appliance.

Install it if your VMware admins live in vSphere and rarely touch the OCI Console, or if you want ESXi host metrics in OCI Monitoring.

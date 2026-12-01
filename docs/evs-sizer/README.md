# Amazon EVS Advanced Designer

A free, browser-only design and sizing tool for VMware Cloud Foundation on Amazon Elastic VMware Service (EVS). It works in two directions:

- **Workload-based:** import RVTools exports (or type totals) and get the hosts, EVS environments and clusters the workload needs.
- **Host-based:** set the hosts per cluster and an average VM size, and get how many VMs fit.

Live page: <https://vcloudone.com/evs-sizing/> · Source: [`evs-sizing/`](../../evs-sizing/)

Everything runs in the browser. RVTools files and settings are never uploaded; the sizing is kept in the browser's local storage
until you start a new one.

Since December 2026 the page is built on the [VMware Cloud on AWS Advanced Designer](../vmc-sizer/README.md)'s engine, with EVS's
own limits. The [change log](CHANGELOG.md) lists every result that moved in the rebuild.

## Documents

| Document | For | What's in it |
|---|---|---|
| [User guide](user-guide.md) | Architects and sellers using the sizer | Every card, field and result |
| [Architecture](architecture.md) | Anyone changing the code | Files, what differs from the VMC engine, settings format, tests |
| [Change log](CHANGELOG.md) | Everyone | What changed, when, and whether results moved |

## At a glance

- Host types: i4i.metal, i7i.metal-24xl, i7i.metal-48xl (local NVMe, vSAN ESA) and r7i.metal-24xl, r7i.metal-48xl (no local
  drives: VCF 9.x with external principal storage such as FSx for NetApp ONTAP). Clusters can mix host types.
- One Availability Zone per environment, up to 32 hosts per environment; the service quota defaults (5 hosts per environment,
  3 environments per account and Region) are flagged when the design needs more.
- VCF 9.1 deployment profiles (Simple, HA Small, HA Medium, HA Large): the first environment carries the VCF fleet's
  management, each additional environment its own VCF instance.
- Sizing policy defaults follow VCF and industry best practice (4:1 vCPU per core, no memory overcommit, vSAN ESA overheads,
  N+1), every value editable; a VDI preset is one click.
- VCF licensed cores (16 cores minimum per CPU) per environment and in total.
- FSx for NetApp ONTAP as external NFS storage, memory tiering (VCF 9.x), Advanced settings for region per environment and host
  type and hosts per cluster.
- Outputs: results cards, a capacity breakdown, a topology diagram (SVG/PNG), Excel, and a Word or PDF report.

This is an independent tool. It isn't affiliated with or endorsed by AWS or Broadcom; check results against the EVS
documentation and your account team before you quote.

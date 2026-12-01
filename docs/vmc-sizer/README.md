# VMware Cloud on AWS Advanced Designer

A free, browser-only sizing tool for VMware Cloud on AWS (VMC). It works in two directions:

- **Workload-based:** import RVTools exports (or type totals) and get the hosts, SDDCs and clusters the workload needs.
- **Host-based:** set the hosts per cluster and an average VM size, and get how many VMs fit.

Live page: <https://vcloudone.com/vmc-sizing/> · Source: [`vmc-sizing/`](../../vmc-sizing/)

![The sizer with an RVTools export loaded](images/01-overview.png)

Everything runs in the browser. RVTools files and settings are never uploaded; the sizing is kept in the browser's local storage
until you start a new one.

## Documents

| Document | For | What's in it |
|---|---|---|
| [User guide](user-guide.md) | Architects and sellers using the sizer | Every card, field and result, step by step, with screenshots |
| [Architecture](architecture.md) | Anyone changing the code | Files, the sizing engine and its formulas, state and settings format, exports, tests, release process |
| [Change log](CHANGELOG.md) | Everyone | What changed, when, and whether results moved |

## At a glance

- Host types: i4i.metal, i7i.metal-24xl, and i7ie.metal-24xl (not offered on VMC yet: estimate only).
- Single-AZ (vSAN ESA) and stretched (vSAN OSA) SDDCs, stretched clusters picked per SDDC.
- Advanced settings per SDDC and cluster: region per SDDC, host type per cluster, stretched clusters and their hosts.
- Default sizing method matches the Broadcom VMware Cloud Sizer's (checked against its reports), every value editable; a VDI preset is one click.
- Management appliances and add-ons (HCX, VMware Live Recovery, Distributed IDS/IPS, Multi-Edge) are sized into Cluster-1.
- FSx for NetApp ONTAP as external NFS storage, and memory tiering (an estimate: not on VMC yet).
- Outputs: results cards, a capacity breakdown, a topology diagram (SVG/PNG), Excel, and a Word or PDF report.

This is an independent tool. It isn't affiliated with or endorsed by Broadcom or AWS; check results against the official
VMC Sizer and your account team before you quote.

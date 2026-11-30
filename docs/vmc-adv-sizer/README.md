# VMware Cloud on AWS Advanced Sizer (preview)

A separate app at `/vmc-adv-sizer/` for the scope the [VMC sizer](../vmc-sizer/README.md) doesn't cover. The VMC sizer at
`/vmc-sizing/` stays as it is.

**Status:** preview. Unlinked from the site menus, not in the sitemap, and marked `noindex`. It started as an exact copy of
the VMC sizer (29–30 Nov 2026), and a test holds it to the VMC sizer's locked results until a change is made on purpose.

## How it works

- **Simple (default):** one AWS region and one host type, set in the Project and Host type cards, exactly like the VMC sizer.
- **Advanced** (the switch on *Regions, SDDCs and clusters*): the card lists each region in use, its SDDCs and their clusters,
  drawn from the sizing and edited in place. Every change re-sizes.
  - Region: host type and SDDC count per region; move workload groups between regions; add or remove regions. A region gets
    SDDCs only when a workload group runs there (the project region too).
  - SDDC: stretched (two AZs, vSAN OSA) or single AZ (vSAN ESA). Greyed out where the region has no stretched clusters.
  - Cluster: host type (applies to the cluster's workload groups, so it follows them through a re-size), stretched (in a
    stretched SDDC; Cluster-1 always), and hosts for stretched clusters (Auto, or a set minimum that's raised if the workload
    needs more). Single-AZ cluster sizes are automatic.
- VMC rules it applies (Broadcom release notes): an SDDC is in one region; stretched is chosen when the SDDC is created; in a
  stretched SDDC Cluster-1 is stretched and other clusters may be single AZ with 3+ hosts (SDDC 1.24v5+); vSAN ESA only in
  single-AZ SDDCs (1.26); stretched needs a region with 3 AZs; every host in a cluster is one type, and clusters can differ from
  Cluster-1. A host type a region doesn't offer falls back to i4i.metal, with a check.

## Still to do

1. Report and Excel for regions and host types (the on-screen diagram and tables already show them).
2. Host-based mode: a region per SDDC (today host-based sizing is in the project region), host type per cluster.
3. Set host counts for single-AZ clusters; Cluster-1's host type per SDDC.
4. Cross-region DR with VMware Live Cyber Recovery.

## Differences from the VMC sizer

| | VMC sizer | Preview |
|---|---|---|
| Address | `/vmc-sizing/` | `/vmc-adv-sizer/` |
| Saved sizing in the browser | `vmcSizer.session` | `vmcAdvSizer.session` (separate: the preview never overwrites a sizing saved in the VMC sizer) |
| Search engines and site menus | Listed | `noindex`, not linked |

To move a sizing from the VMC sizer to the preview, use *Copy settings* there and *Load settings* here.

The files are copies: `vmc-adv-sizer/index.html`, `regions.js` and `report.js`. They change independently of the VMC
sizer's. After editing `regions.js` or `report.js`, update its `?v=` tag in `index.html` (a test checks it). Tests:
`engine/test/vmc-adv.test.ts`.

The site build (`blog/build.py`) doesn't manage this page, so its menu and footer are the copy's and won't follow site
changes until it's added to `STATIC_PAGES` at launch.

See the [change log](CHANGELOG.md).

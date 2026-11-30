# VMware Cloud on AWS Advanced Sizer (preview)

A separate app at `/vmc-adv-sizer/` for the scope the [VMC sizer](../vmc-sizer/README.md) doesn't cover. The VMC sizer at
`/vmc-sizing/` stays as it is.

**Status:** preview. Unlinked from the site menus, not in the sitemap, and marked `noindex`. It started as an exact copy of
the VMC sizer (29–30 Nov 2026), and a test holds it to the VMC sizer's locked results until a change is made on purpose.

## Planned scope

1. **Host type per cluster** (done 30 Nov, workload mode). Each cluster gets its own host type: VMC requires one host type per cluster, but clusters in
   an SDDC can differ from Cluster-1. Types are set by region default, then Cluster-1 per SDDC, then workload group, then
   (in host-based mode) per cluster. Built so far: region default and workload group; Cluster-1 per SDDC and host-based
   come later.
2. **Multiple regions** (done 30 Nov, workload mode). Each workload group has a region. The engine plans each region separately with its own rules
   (host types offered, stretched clusters, opt-in) and adds them up.
3. Diagram, report and Excel for both (the on-screen diagram and tables already show regions and host types).
4. Host-based mode for both.
5. Cross-region DR with VMware Live Cyber Recovery.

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

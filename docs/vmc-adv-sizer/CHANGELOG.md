# Change log: VMware Cloud on AWS Advanced Sizer (preview)

Every change to the preview (`vmc-adv-sizer/`), newest first, with whether **results** move compared with the VMC sizer.

## 30 Nov 2026

**Added**
- **Regions, SDDCs and clusters** card with an **Advanced** switch. Off (the default), the sizer works like the VMC sizer: one
  region, one host type. On, the card shows each region, its SDDCs and clusters, and you set them there: each region's host type
  and SDDC count, each SDDC stretched or single AZ, each cluster's host type and whether it's stretched, and stretched
  clusters' hosts. Groups move between regions from the card. It replaces the *Other regions* card; a group's Region and Host
  type show only in Advanced.
- Stretched SDDCs, stretched clusters and set hosts work in every region (before: SDDC 1 only, outside the project region).

**Fixed**
- The project region got an SDDC even when every workload group ran in other regions (a 2-host SDDC with only management).
  A region now gets SDDCs only when a workload group runs there.
- The project region's note sat inside the region field, squeezed into five short lines and pushing Customer down. It's now
  a line of its own under the fields; the region list is wider and every dropdown uses the body font.
- The vSAN policy note listed a 2-host policy for single-AZ clusters in a stretched SDDC; VMC needs 3 or more (the sizing
  already used 3).

**Results**: unchanged with Advanced off, and for any sizing that uses the project region with workload in it. Sizings with
groups only in other regions lose the empty project-region SDDC (2 hosts each). Preview sizings saved with group regions or
host types open with Advanced on and size as before.

**Added**
- **Regions per workload group.** Each group can run in another AWS region (Region, in the group's options). Each region is
  sized on its own with its own facts (i7i offered or not, stretched clusters supported or not, opt-in) and the results add
  up: SDDCs are numbered across regions, and Results shows a *By region* strip. An *Other regions* card sets each other
  region's host type, whether its SDDC 1 is stretched, and its SDDC count.
- **Host type per cluster.** A group can use its own host type (Host type, in the group's options); its workload clusters use
  that type, as VMC allows (every host in a cluster is one type; clusters in an SDDC may differ). Cluster-1 keeps the SDDC's
  host type. Results show the hosts by type, the diagram and SDDC table mark clusters whose type differs from their SDDC's.
- If a region doesn't offer the chosen host type (i7i in Hong Kong today), that region uses i4i.metal and the checks say so.
  Stretched clusters are switched off in regions that don't support them (N. California), with a check.

**Added**
- The preview app at `/vmc-adv-sizer/`: a copy of the VMC sizer as of this date, marked *Preview*, `noindex` and unlinked,
  with its own saved sizing in the browser.

**Results**: identical to the VMC sizer for every sizing that uses one region and one host type (a test runs all 25 locked
cases against the preview, and one checks that setting a group to the project's own region changes nothing).

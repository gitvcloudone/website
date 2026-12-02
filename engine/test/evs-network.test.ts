// The EVS network diagrams (1 Dec 2026, David): an overview of every VPC on the Transit Gateway and each VPC's routing, wide in the
// report and narrow in the right panel, in light and dark; the panel's Network card has Overview and VPC detail tabs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const page = readFileSync(new URL("../../evs-sizing/index.html", import.meta.url), "utf8");
const report = readFileSync(new URL("../../evs-sizing/report.js", import.meta.url), "utf8");

test("Network: two diagrams, each drawn wide (report) or narrow (panel), from one set of data", () => {
  assert.match(page, /function netData\(r\) \{/); assert.match(page, /function netOverviewSvg\(r, width, opts = \{\}\) \{/); assert.match(page, /function netDetailSvg\(r, k, width, opts = \{\}\) \{/);
  assert.match(page, /const W = Math\.max\(360, Math\.round\(width \|\| 660\)\), wide = W >= 900;/);
  // Route Server: every Edge node peers with both endpoints, so 2 sessions per Edge pair per endpoint, of 20
  assert.match(page, /const RS_SESSIONS = 20;/); assert.match(page, /sessions: e\.pairs \* 2,/);
  // checks shown on the overview: no Edge pair (critical), near the session limit (warning)
  assert.match(page, /has no NSX Edge pair: its overlay networks can't reach the VPC\./);
  assert.match(page, /else if \(v\.sessions >= RS_SESSIONS \* 0\.8\)/);
  // route tables as tables, the Transit Gateway's overlay summary marked as a static route to add
  assert.match(page, /\[`\$\{pre\} overlay summary`, `VPC \$\{k\} attachment`, "static: add it"\]/);
  assert.match(page, /\["0\.0\.0\.0\/0", "NAT gateway", "static"\]/);
  // colours from the page's theme (light and dark), never fixed: chartColors(opts.print)
  assert.match(page, /function netKit\(opts\) \{\s*const C = chartColors\(opts\.print\)/);
});

test("Network: the panel card has Overview and VPC detail tabs, a VPC picker, SVG and PNG downloads; a VPC row opens its detail", () => {
  assert.equal((page.match(/\$\{netCardHead\(r\)\}/g) || []).length, 2, "both sizing modes");
  assert.match(page, /tab\("ov", "Overview"\)\}\$\{tab\("vpc", "VPC detail"\)\}/);
  assert.match(page, /<select data-netpick aria-label="VPC to show"/);
  assert.match(page, /data-dlnet="svg">SVG<\/button><button type="button" class="link" data-dlnet="png">PNG<\/button>/);
  assert.match(page, /const row = e\.target\.closest\("#netdiagram \[data-netvpc\]"\); if \(row\) netShow\("vpc", \+row\.dataset\.netvpc\);/);
  assert.match(page, /const vpcLink = \(opts, k, label\) => opts\.print \? "" :/, "links only on the page");
});

test("Network: the report shows the overview, then each VPC's routing, drawn at 1000 px", () => {
  assert.match(page, /network: netOverviewSvg\(r, 1000, \{ print: true \}\)/);
  assert.match(page, /out\[`net-\$\{i \+ 1\}`\] = netDetailSvg\(r, i \+ 1, 1000, \{ print: true \}\)/);
  assert.match(page, /netFigs: r\.sddcs\.map\(\(x, i\) => \(\{ id: `net-\$\{i \+ 1\}`/);
  assert.match(report, /\.\.\.\(design\.netFigs \|\| \[\]\)\.map\(q => fig\(q\.id, q\.caption\)\)/);
});

test("Network: on a phone the route tables stack each row (destination, then target and how) instead of cutting columns", () => {
  assert.match(page, /if \(w < 480\) \{   \/\/ narrow \(a phone\): each row on two lines/);
  assert.match(page, /cut\(`→ \$\{row\[1\]\} · \$\{row\[2\]\}`/);
  assert.doesNotMatch(page, /function networkSvg\(/, "the old single drawing is gone");
});

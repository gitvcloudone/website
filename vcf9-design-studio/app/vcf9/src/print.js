// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// The design document as a printable page (the PDF is the browser printing it): the same page styles as the EVS designer's reports,
// with the vCloudOne header and "Page X of Y" footer on every page. Copied from evs-sizing/report.js (reportPage), typed.
// a CSS string for content: "…"
const cssStr = (t         ) => `"${String(t).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/[\n\r]+/g, " ").replace(/</g, "\\3C ")}"`;   // \3C: a "<" can't end the style element
// the wordmark as a small SVG picture, so it keeps its two colours in the page header
const markSvg = (mark                                   ) => "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="74" height="13"><text x="0" y="13" font-family="Segoe UI, Arial, sans-serif" font-size="12" font-weight="700">${mark.map(m => `<tspan fill="${m.color}">${m.text}</tspan>`).join("")}</text></svg>`);

/** A standalone HTML page for the report, styled for screen and print (the PDF is the browser printing it).
 *  opts.brand and opts.footer: a header and footer on every printed page (page margin boxes: Chrome and Edge; elsewhere the cover line still credits it). */
export function reportPage(bodyHtml        , title        , opts                                                                                                                   = {}) {
  const B = opts.brand, mbox = "font: 7.5pt \"Segoe UI\", Arial, sans-serif; color: #5b6b7c;";
  const margins = B ? `
    @top-left { content: url("${markSvg(B.mark)}"); vertical-align: bottom; padding-bottom: 2.5mm; margin-bottom: 4mm; border-bottom: 0.75pt solid #0b6fb8; }
    @top-center { content: ""; margin-bottom: 4mm; border-bottom: 0.75pt solid #0b6fb8; }
    @top-right { content: ${cssStr(`${B.credit} ${B.link.text}`)}; ${mbox} vertical-align: bottom; padding-bottom: 2.5mm; margin-bottom: 4mm; border-bottom: 0.75pt solid #0b6fb8; }
    @bottom-left { content: ${cssStr(opts.footer || title)}; ${mbox} vertical-align: top; padding-top: 2.5mm; margin-top: 4mm; border-top: 0.5pt solid #cfd8e3; }
    @bottom-center { content: ""; margin-top: 4mm; border-top: 0.5pt solid #cfd8e3; }
    @bottom-right { content: "Page " counter(page) " of " counter(pages); ${mbox} vertical-align: top; padding-top: 2.5mm; margin-top: 4mm; border-top: 0.5pt solid #cfd8e3; }` : "";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title.replace(/</g, "&lt;")}</title>
<style>
  @page { size: A4; margin: ${B ? "24mm 14mm 22mm" : "16mm 14mm"};${margins}
  }
  body { font: 10.5pt/1.45 "Segoe UI", Arial, sans-serif; color: #1a2430; margin: 0; }
  .hld { max-width: 180mm; margin: 0 auto; }
  .hld-cover { border-bottom: 2px solid #1f5fa6; padding-bottom: 10px; margin-bottom: 14px; }
  .hld-kicker { color: #1f5fa6; font-weight: 600; text-transform: uppercase; letter-spacing: .04em; font-size: 9pt; margin: 0; }
  .hld-cover h2 { font-size: 20pt; margin: 4px 0 8px; }
  .hld-cover dl { display: grid; grid-template-columns: max-content 1fr; gap: 2px 12px; margin: 0 0 8px; }
  .hld-cover dt { color: #5b6b7c; } .hld-cover dd { margin: 0; }
  .hint { color: #5b6b7c; font-size: 9pt; }
  .hld-toc ol { margin: 4px 0 12px; padding-left: 20px; columns: 2; }
  .hld-toc h3 { font-size: 11pt; margin: 8px 0 0; }
  .hld-sec h3 { font-size: 13pt; color: #1f5fa6; margin: 16px 0 6px; break-after: avoid; }
  .hld-sec h4 { font-size: 11pt; margin: 12px 0 4px; break-after: avoid; }
  table.hld-table { border-collapse: collapse; width: 100%; font-size: 9pt; margin: 6px 0 10px; }
  .hld-table th { background: #eef3f9; text-align: left; font-weight: 600; }
  .hld-table th, .hld-table td { border: 1px solid #cfd8e3; padding: 3px 6px; vertical-align: top; }
  .hld-table .n { text-align: right; font-variant-numeric: tabular-nums; }
  .hld-table tr { break-inside: avoid; }
  ul { margin: 4px 0 8px; padding-left: 18px; }
  .hld-fig { margin: 8px 0 12px; break-inside: avoid; page-break-inside: avoid; }
  thead { display: table-header-group; } tr { break-inside: avoid; } h2, h3 { break-after: avoid; }
  .hld-fig svg { width: 100%; height: auto; display: block; }
  .hld-fig figcaption { color: #5b6b7c; font-size: 9pt; margin-top: 4px; }
</style></head><body>${bodyHtml}</body></html>`;
}
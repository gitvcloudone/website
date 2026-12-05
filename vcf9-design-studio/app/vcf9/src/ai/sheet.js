// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// A workbook through SheetJS, as the AI assistant's file reader wants it (files.ts Book). SheetJS is passed in: the page loads this
// site's own copy (assets/vendor) when the first spreadsheet is added; tests use the npm package.
                                       

                                           
                   
                                                                                                                                                                  
                                                           
 

/** One workbook: rows by sheet (first row as keys), a grid of values, defined names and single cells by reference ('Sheet'!$C$5). */
export function bookFrom(X         , bytes            )       {
  // an RVTools export reads only the sheets sizing uses (a big export has many more, and they're slow); other books whole
  const names = X.read(bytes, { type: "array", bookSheets: true }).SheetNames;
  const rv = names.includes("vInfo") ? { sheets: ["vInfo", "vHost", "vDisk", "vPartition", "vCPU", "vMemory"], dense: true } : {};
  const wb = X.read(bytes, { type: "array", cellFormula: false, cellHTML: false, cellText: false, ...rv });
  if (rv.sheets) wb.SheetNames = names;
  const sheet = (n        ) => wb.Sheets[n];
  return {
    sheets: wb.SheetNames,
    rows: n => (sheet(n) ? X.utils.sheet_to_json(sheet(n), { defval: null })                              : null),
    grid: n => (sheet(n) ? (X.utils.sheet_to_json(sheet(n), { header: 1, defval: null, blankrows: false })               ) : []),
    // workbook-wide names only (a name scoped to one sheet is that sheet's own)
    names: (wb.Workbook?.Names || []).filter(x => x.Sheet === undefined && /!/.test(x.Ref)).map(x => ({ name: x.Name, ref: x.Ref })),
    cell: ref => {
      const m = ref.match(/^'?(.+?)'?!\$?([A-Z]+)\$?(\d+)/); if (!m) return null;
      const c = sheet(m[1])?.[`${m[2]}${m[3]}`]                               ; return c ? c.v ?? null : null;
    },
  };
}

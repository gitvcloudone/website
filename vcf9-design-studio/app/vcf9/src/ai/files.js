// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.
// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.
// What the AI assistant can read: files the architect adds, read in this browser and kept for this visit only. Each becomes something
// the assistant's tools can describe without sending the file: an RVTools export (its workload totals, worked out here by the
// engine's own RVTools reader), Broadcom's Planning and Preparation Workbook (the values in its named input cells), any other
// spreadsheet or CSV (its sheets and first rows), text, JSON and Word documents (their text), and PDFs and images (sent to the model
// as an attachment, only when the provider takes them and the architect asks). No DOM: the spreadsheet reader is passed in.
import { parseRVTools, buildGroups } from "../../../engine/src/rvtools.js";
                                                             
import { readZip, itemText } from "../../../studio/src/export/zipedit.js";

/** A workbook as a spreadsheet reader gives it: each sheet's rows (first row as keys) and as a grid, and its defined names. */
                                                                                                                                                                                                       
                                                   

                                                                                        
/** Workload totals of one RVTools export: what sizing needs (the engine's RVTools reader, powered-off VMs counted, templates as storage) */
                                                                                                                                         
                                                                                                                                                                  
                         
                                                                        
                                 
                                                           
                                                         
                                                                    
                                                               
                
                                             
                               
 

const SHEETS = ["vInfo", "vHost", "vDisk", "vPartition", "vCPU", "vMemory"];
const TEXT_MAX = 200_000, HEAD = 40;
const ext = (n        ) => (n.toLowerCase().match(/\.([a-z0-9]+)$/) || [])[1] || "";
const r1 = (n        ) => Math.round(n * 10) / 10;

/** The workload totals of an RVTools export, read the way the sizing pages read it (by file, powered-off VMs in, templates as storage). */
export function rvTotals(f        )           {
  const g = buildGroups([{ ...f, include: true }], { includeOff: true, templatesStorage: true, exVcls: true, patterns: "" }, "file").groups[0];
  const e = f.est;
  return { vms: g?.vms || 0, off: (g                    )?.off || 0, vcpu: g?.vcpu || 0, ramGiB: r1(g?.vramGiB || 0), usedTiB: r1(g?.usedTiB || 0), allocTiB: r1(g?.allocTiB || 0),
    templates: (g                          )?.templates || 0, hosts: e?.hosts || 0, cores: e?.cores || 0, hostRamGiB: Math.round(e?.ramGiB || 0),
    cpuModels: e ? Object.entries(e.models).sort((a, b) => b[1] - a[1]).map(([m, n]) => `${m} × ${n}`).slice(0, 5) : [],
    clusters: [...new Set(f.vms.map(v => v.cluster).filter(Boolean))].slice(0, 30), vcenter: f.vcenter || "",
    maxVcpu: (g                        )?.maxVcpu || 0, maxRamGiB: r1((g                          )?.maxRamGiB || 0), bigVms: (g                       )?.big?.length || 0 };
}

const b64 = (b            ) => { let s = ""; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
const csvRows = (t        ) => t.split(/\r?\n/).filter(l => l.trim()).map(l => { const sep = l.includes("\t") ? "\t" : ","; const out           = []; let cur = "", q = false;
  for (const ch of l) { if (ch === '"') q = !q; else if (ch === sep && !q) { out.push(cur); cur = ""; } else cur += ch; } out.push(cur); return out.map(x => x.trim()); });

/** Read one file the architect added. `readBook` reads spreadsheets (SheetJS in the page). */
export async function intake(id        , name        , bytes            , mime        , readBook                 )                  {
  const e = ext(name), base         = { id, name, kind: "other", bytes: bytes.length, note: "" };
  if (["xlsx", "xlsm", "xls", "xlsb"].includes(e)) {
    if (!readBook) return { ...base, note: "The spreadsheet reader didn't load. Reload the page and add it again." };
    let book      ; try { book = readBook(bytes); } catch (x) { return { ...base, note: `Couldn't read it as a spreadsheet (${(x         ).message}).` }; }
    // an RVTools export: the engine's own reader, then its totals
    if (book.sheets.includes("vInfo")) {
      const f = parseRVTools(book.rows("vInfo")         , book.rows("vHost")         , book.rows("vDisk")         , book.rows("vPartition")         , name, book.rows("vCPU")         , book.rows("vMemory")         );
      if (f.error) return { ...base, kind: "rvtools", note: f.error };
      const t = rvTotals(f);
      return { ...base, kind: "rvtools", rv: t, rvFile: f, note: `RVTools export: ${t.vms} VMs, ${t.vcpu} vCPU, ${t.ramGiB} GiB RAM, ${t.usedTiB} TiB used${t.hosts ? `; today ${t.hosts} hosts, ${t.cores} cores` : ""}.` };
    }
    // Broadcom's Planning and Preparation Workbook: its input cells are named (input_mgmt_vc_fqdn and the like)
    const inputs = book.names.filter(n => /^input_|_chosen$|^mgmt_|^wld_/i.test(n.name));
    if (inputs.length >= 10) {
      const vals = inputs.map(n => { const v = book.cell(n.ref); return { name: n.name, sheet: (n.ref.match(/^'?([^'!]+)'?!/) || [])[1] || "", value: v === null || v === undefined ? "" : String(v).trim() }; })
        .filter(x => x.value && !/^(value missing|n\/a|-|tbd)$/i.test(x.value) && !/password/i.test(x.name));
      return { ...base, kind: "ppw", ppw: vals, note: `Planning and Preparation Workbook: ${vals.length} filled input cells of ${inputs.length}. Passwords are never read.` };
    }
    const sheets = book.sheets.slice(0, 8).map(s => { const g = book.grid(s); return { name: s, rows: g.length, head: g.slice(0, HEAD) }; });
    return { ...base, kind: "table", sheets, note: `Spreadsheet: ${sheets.map(s => `${s.name} (${s.rows} rows)`).join(", ")}.` };
  }
  if (["csv", "tsv"].includes(e)) { const g = csvRows(new TextDecoder().decode(bytes)); return { ...base, kind: "table", sheets: [{ name: name, rows: g.length, head: g.slice(0, HEAD) }], note: `Table: ${g.length} rows.` }; }
  if (["txt", "md", "json", "yaml", "yml", "log", "xml", "html", "htm", "ini", "conf", "cfg"].includes(e) || /^text\//.test(mime)) {
    const t = new TextDecoder().decode(bytes);
    return { ...base, kind: "text", text: t.slice(0, TEXT_MAX), note: `Text: ${t.length.toLocaleString("en-US")} characters${t.length > TEXT_MAX ? " (the first 200,000 are read)" : ""}.` };
  }
  if (e === "docx") {
    try {
      const it = readZip(bytes).find(z => z.name === "word/document.xml"); if (!it) throw new Error("no document body");
      const xml = await itemText(it), t = xml.replace(/<\/w:p>/g, "\n").replace(/<w:tab\/>/g, "\t").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'");
      return { ...base, kind: "text", text: t.slice(0, TEXT_MAX), note: `Word document: ${t.length.toLocaleString("en-US")} characters.` };
    } catch (x) { return { ...base, note: `Couldn't read the Word document (${(x         ).message}).` }; }
  }
  if (e === "pdf") return { ...base, kind: "pdf", data: b64(bytes), mime: "application/pdf", note: "PDF: sent to the AI as an attachment when you ask about it (Claude reads PDFs; other providers may not)." };
  if (["png", "jpg", "jpeg", "gif", "webp"].includes(e)) return { ...base, kind: "image", data: b64(bytes), mime: e === "jpg" ? "image/jpeg" : `image/${e}`, note: "Image: sent to the AI as an attachment when you ask about it." };
  return { ...base, note: "This kind of file can't be read here. Spreadsheets, CSV, text, JSON, Word, PDF and images can." };
}

/** What a tool says about a file: never the raw rows of an RVTools export (VM names stay here). */
export function describe(f        , maxRows = 20) {
  const out                          = { id: f.id, name: f.name, kind: f.kind, note: f.note };
  if (f.rv) out.workload = f.rv;
  if (f.ppw) out.cells = f.ppw.slice(0, 400);
  if (f.sheets) out.sheets = f.sheets.map(s => ({ name: s.name, rows: s.rows, first_rows: s.head.slice(0, maxRows) }));
  if (f.text !== undefined) out.text = f.text.slice(0, 40_000) + (f.text.length > 40_000 ? "\n[… more: ask read_file with part 2]" : "");
  return out;
}
export { SHEETS };

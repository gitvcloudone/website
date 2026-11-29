// RVTools inputs for the golden cases: the fake exports, and (on David's Mac only) real .xlsx
// files listed in engine/test/private.local.json, read the same way the page reads them.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { basename } from "node:path";
import { fakeExports } from "../fixtures/fake-rvtools.mjs";
import { PRIVATE_DESIGNS } from "../fixtures/cases.mjs";

export const PRIVATE_CONFIG = fileURLToPath(new URL("../test/private.local.json", import.meta.url));
export const SHEETS = ["vInfo", "vHost", "vDisk", "vPartition", "vCPU", "vMemory"];

export async function readXlsx(path) {
  let XLSX;
  try { XLSX = (await import("xlsx")).default; } catch { throw new Error("SheetJS (xlsx) isn't installed: run npm install"); }
  const wb = XLSX.read(new Uint8Array(readFileSync(path)), { type: "array", sheets: SHEETS, dense: true });
  const rows = (n) => wb.Sheets[n] ? XLSX.utils.sheet_to_json(wb.Sheets[n], { defval: null }) : null;
  return { fileName: basename(path), ...Object.fromEntries(SHEETS.map(n => [n, rows(n)])) };
}

// each file alone and all together, through each private design
function casesFrom(files, prefix) {
  const labels = Object.keys(files), sets = labels.map(l => [l]);
  if (labels.length > 1) sets.push(labels);
  const cases = [];
  for (const set of sets) for (const d of PRIVATE_DESIGNS) cases.push({ name: `${prefix}-${set.join("+")}-${d.suffix}`, settings: d.settings, hostTypes: d.hostTypes, topo: d.topo,
    rvtools: { files: set, scope: d.scope } });
  return { files, cases };
}

// { "rvtools": { "<label>": "/absolute/path.xlsx", ... } } → cases (outputs kept locally, git-ignored)
export async function privateCases() {
  if (!existsSync(PRIVATE_CONFIG)) return null;
  const cfg = JSON.parse(readFileSync(PRIVATE_CONFIG, "utf8"));
  const files = {};
  for (const [label, path] of Object.entries(cfg.rvtools || {})) files[label] = await readXlsx(path);
  return casesFrom(files, "private");
}

// Real RVTools exports, sanitized by David (names, domains, users and addresses replaced), committed in
// engine/fixtures/_rvtools/ (the "_" keeps them off the published site) with locked outputs in engine/fixtures/_rvtools/golden/.
export const SANITIZED_DIR = fileURLToPath(new URL("../fixtures/_rvtools/", import.meta.url));
let sanitized = null;
export async function sanitizedCases() {
  if (sanitized) return sanitized;
  const files = {};
  for (const f of readdirSync(SANITIZED_DIR).filter(f => /\.xls[xm]$/i.test(f)).sort()) {
    const label = (f.match(/vCenter\d+/i) || [f.replace(/\.\w+$/, "")])[0].replace(/^vCenter/i, "vc");
    files[label] = await readXlsx(SANITIZED_DIR + f);
  }
  return sanitized = casesFrom(files, "rv");
}

export const fakeFiles = () => fakeExports();

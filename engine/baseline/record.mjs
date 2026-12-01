// Records golden outputs from the LIVE page engine (vcf-sizing/index.html).
// Run only when the page's sizing intentionally changes, and call the change out in the commit.
//   npm run golden:record
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { loadLegacy } from "./legacy.mjs";
import { runCase, units } from "./harness.mjs";
import { CASES } from "../fixtures/cases.mjs";
import { fakeFiles, privateCases, sanitizedCases } from "./rvtools-files.mjs";

const dir = (p) => fileURLToPath(new URL(p, import.meta.url));
const write = (d, name, data) => writeFileSync(`${d}/${name}.json`, JSON.stringify(data, null, 1) + "\n");

const api = loadLegacy();
const GOLD = dir("../golden");
rmSync(GOLD, { recursive: true, force: true }); mkdirSync(GOLD, { recursive: true });
const fake = fakeFiles();
for (const c of CASES) write(GOLD, c.name, runCase(api, c, fake));
write(GOLD, "_units", units(api));
console.log(`golden: ${CASES.length} cases + units → engine/golden/`);

const san = await sanitizedCases(), SG = dir("../fixtures/_rvtools/golden");
rmSync(SG, { recursive: true, force: true }); mkdirSync(SG, { recursive: true });
for (const c of san.cases) write(SG, c.name, runCase(api, c, san.files));
console.log(`sanitized RVTools: ${Object.keys(san.files).length} files, ${san.cases.length} cases → engine/fixtures/_rvtools/golden/`);

let priv = null;
try { priv = await privateCases(); } catch (e) { console.log(`private: skipped (${e.message})`); priv = false; }
if (priv) {
  const PG = dir("../golden-private");
  rmSync(PG, { recursive: true, force: true }); mkdirSync(PG, { recursive: true });
  for (const c of priv.cases) write(PG, c.name, runCase(api, c, priv.files));
  console.log(`private: ${priv.cases.length} cases → engine/golden-private/ (git-ignored)`);
} else if (priv === null) console.log("private: no engine/test/private.local.json, skipped");

// The VMC Sizing page: its own engine, the sanitized RVTools exports, locked outputs
{
  const { loadVmc, vmcCases, runVmc } = await import("./vmc.mjs");
  const vapi = loadVmc(), VG = dir("../fixtures/_rvtools/golden-vmc");
  rmSync(VG, { recursive: true, force: true }); mkdirSync(VG, { recursive: true });
  const vc = vmcCases(san.files);
  for (const c of vc) write(VG, c.name, runVmc(vapi, c, san.files));
  console.log(`VMC Sizing page: ${vc.length} cases → engine/fixtures/_rvtools/golden-vmc/`);
}

// The EVS Sizing page before its Dec 2026 rebuild: its own engine, the sanitized RVTools exports, locked outputs
{
  const { loadEvs, evsCases, runEvs } = await import("./evs.mjs");
  const eapi = loadEvs(), EG = dir("../fixtures/_rvtools/golden-evs");
  rmSync(EG, { recursive: true, force: true }); mkdirSync(EG, { recursive: true });
  const ec = evsCases(san.files);
  for (const c of ec) write(EG, c.name, runEvs(eapi, c, san.files));
  console.log(`EVS Sizing page: ${ec.length} cases → engine/fixtures/_rvtools/golden-evs/`);
}

// The EVS Sizing page after its Dec 2026 rebuild, at its own defaults (VCF best practice)
{
  const { loadEvs, loadEvsNew, evsCases, runEvsNew } = await import("./evs.mjs");
  const oapi = loadEvs(), napi = loadEvsNew(), NG = dir("../fixtures/_rvtools/golden-evs-new");
  rmSync(NG, { recursive: true, force: true }); mkdirSync(NG, { recursive: true });
  const ec = evsCases(san.files);
  for (const c of ec) write(NG, c.name, runEvsNew(napi, c, san.files, oapi));
  console.log(`EVS Sizing page (rebuilt): ${ec.length} cases → engine/fixtures/_rvtools/golden-evs-new/`);
}

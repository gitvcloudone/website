// Builds VCF Design Studio for the browser with no dependencies: Node strips the TypeScript types
// (positions kept, so browser errors point at the same line as the source), ".ts" imports become
// ".js", and the knowledge JSON is copied. Two apps, both committed and served as is:
//   studio: the guided VCF Design Studio -> vcf-design-studio/app/
//   vcf9:   VCF Design Studio (VCF 9.1, design from hardware) -> vcf9-design-studio/app/
//   npm run build          write both
//   npm run build -- --to <dir> --app vcf9   write one somewhere else (the up-to-date tests use this)
import { stripTypeScriptTypes } from "node:module";
import { readdirSync, readFileSync, writeFileSync, mkdirSync, rmSync, statSync } from "node:fs";
import { join, dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
export const APPS = {
  studio: { sources: ["engine/src", "engine/knowledge", "studio/src"], out: "vcf-design-studio/app" },
  vcf9: { sources: ["engine/src", "engine/knowledge", "studio/src/export", "studio/src/ai/connector.ts", "studio/src/ai/providers.ts", "vcf9/src"], out: "vcf9-design-studio/app" },
};
const BANNER = "// Copyright (c) 2026 David Chung (vCloudOne). All rights reserved. Not to be copied or redistributed; see LICENSE at https://vcloudone.com.\n// Built from TypeScript by studio/build.mjs. Edit the .ts source, then run npm run build.\n";

// a source is a folder (every file in it) or one file
const walk = (d) => statSync(d).isFile() ? [d] : readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });

export function build(out, app = "studio") {
  const A = APPS[app]; out = out || join(ROOT, A.out);
  rmSync(out, { recursive: true, force: true });
  const written = [];
  for (const src of A.sources) for (const file of walk(join(ROOT, src))) {
    const rel = relative(ROOT, file);
    let target = join(out, rel), text = readFileSync(file, "utf8");
    if (file.endsWith(".ts")) {
      target = target.replace(/\.ts$/, ".js");
      text = BANNER + stripTypeScriptTypes(text, { mode: "strip" })
        .replace(/(\bfrom\s*["'])(\.{1,2}\/[^"']+)\.ts(["'])/g, "$1$2.js$3")
        .replace(/(\bimport\s*\(\s*["'])(\.{1,2}\/[^"']+)\.ts(["']\s*\))/g, "$1$2.js$3");
    } else if (!file.endsWith(".json")) continue;
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, text);
    written.push(relative(out, target));
  }
  return written.sort();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf("--to"), j = process.argv.indexOf("--app");
  for (const app of j > 0 ? [process.argv[j + 1]] : Object.keys(APPS)) {
    const files = build(i > 0 ? process.argv[i + 1] : undefined, app);
    console.log(`${app}: built ${files.length} files`);
  }
}

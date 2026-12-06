// Copies the small set of three.js files the orrery needs into ./vendor,
// rewriting bare `three` imports to relative paths so the page runs as plain
// ES modules from any static server (no build step, no import maps, offline).
//
//   npm run vendor      (needs `npm install` once; three is pinned in package.json)
import { mkdirSync, readFileSync, writeFileSync, rmSync, existsSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const three = join(root, "node_modules", "three");
const out = join(root, "vendor", "three");

if (!existsSync(join(three, "package.json"))) {
  console.error("three is not installed; run `npm install` first.");
  process.exit(1);
}

// entry points, relative to node_modules/three/examples/jsm
const entries = [
  "postprocessing/EffectComposer.js",
  "postprocessing/RenderPass.js",
  "postprocessing/UnrealBloomPass.js",
  "postprocessing/OutputPass.js",
  "postprocessing/GTAOPass.js",
  "utils/BufferGeometryUtils.js",
];

const version = JSON.parse(readFileSync(join(three, "package.json"), "utf8")).version;

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, "build"), { recursive: true });

const copies = new Map(); // absolute source path -> dest path
function rel(dest) {
  return "./" + relative(dirname(dest), "").replace(/^\.\//, "");
}
function pathTo(fromFile, toFile) {
  let r = relative(dirname(fromFile), toFile).split("/").join("/");
  if (!r.startsWith(".")) r = "./" + r;
  return r;
}

// three build files: three.module.js imports ./three.core.js
for (const f of ["three.module.js", "three.core.js"]) {
  const src = join(three, "build", f);
  if (existsSync(src)) {
    const dest = join(out, "build", f);
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, readFileSync(src, "utf8"));
    copies.set(src, dest);
  }
}
const threeBuildPath = join(out, "build", "three.module.js");

function rewrite(code, srcAbs, destAbs) {
  // any `from '...'` / `import '...'` / `export ... from '...'` specifier
  return code.replace(/(\bfrom\s*|\bimport\s*|\brequire\s*\()(['"])([^'"]*)\2/g,
    (m, head, q, spec) => {
      if (spec === "three") return head + q + pathTo(destAbs, threeBuildPath) + q;
      if (spec.startsWith("three/addons/")) {
        const target = join(three, "examples", "jsm", spec.replace("three/addons/", ""));
        if (!existsSync(target)) throw new Error("missing addon " + spec);
        return head + q + pathTo(destAbs, walk(target)) + q;
      }
      if (!spec.startsWith(".")) return m;
      const target = resolve(dirname(srcAbs), spec);
      if (!existsSync(target)) throw new Error("missing " + spec + " (from " + srcAbs + ")");
      return head + q + pathTo(destAbs, walk(target)) + q;
    });
}

function walk(srcAbs) {
  if (copies.has(srcAbs)) return copies.get(srcAbs);
  const destAbs = join(out, relative(join(three, "examples", "jsm"), srcAbs));
  mkdirSync(dirname(destAbs), { recursive: true });
  copies.set(srcAbs, destAbs); // before recursing: cycles are fine
  let code = rewrite(readFileSync(srcAbs, "utf8"), srcAbs, destAbs);
  writeFileSync(destAbs, code);
  return destAbs;
}

for (const e of entries) walk(join(three, "examples", "jsm", e));

const license = `three.js r${version} (MIT License) - https://github.com/mrdoob/three.js
Vendored by tools/vendor.mjs from node_modules/three (npm package "three@${version}").
Only the modules listed in tools/vendor.mjs are copied; imports rewritten to relative paths.
`;
writeFileSync(join(out, "LICENSE.txt"), license);
console.log(`vendored three.js r${version} -> vendor/three (${copies.size} files)`);
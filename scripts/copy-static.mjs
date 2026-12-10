import { copyFile, cp, mkdir, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url));
const out = fileURLToPath(new URL("../dist/", import.meta.url));
const rootFiles = await readdir(root, { withFileTypes: true });
const excluded = new Set([
  "index.html",
  "batch-compress.html",
  "image-metadata-viewer.html",
  "remove-c2pa.html",
  "image-size-checker.html",
  "resize-image-to-1024x1024.html",
  // Internal docs and build tooling: producing these into dist/ publishes
  // DESIGN.md, PRODUCT.md and the build scripts to the live site.
  "DESIGN.md",
  "PRODUCT.md",
  "README.md",
  "scripts",
  "resize-image-for-instagram.html",
  "resize-image-for-youtube.html",
  "compress-image.html",
  "compress-image-to-50kb.html",
  "compress-image-to-100kb.html",
  "image-resizer.html",
  "remove-background-from-image.html",
  "resize-image-for-passport-photo.html",
  "node_modules",
  "dist",
  "zh",
  ".git",
  "src",
  "package.json",
  "package-lock.json",
  "tsconfig.json",
  "vite.config.ts",
  "script.js",
]);

await mkdir(out, { recursive: true });
for (const entry of rootFiles) {
  if (excluded.has(entry.name)) continue;
  const source = join(root, entry.name);
  const target = join(out, entry.name);
  if (entry.isDirectory()) await cp(source, target, { recursive: true });
  else await copyFile(source, target);
}

// Run with Node 24 from web/platform, passing the extracted SlideForge root.
// Uses the same XML projection as the in-browser picker. No third-party code runs.
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { JSDOM } from "jsdom";
import { openTemplate } from "../src/features/presentations/template-package.ts";
import { importTemplate } from "../src/features/presentations/template-import.ts";

const source = "https://github.com/fanquanpp/slide-forge/tree/4d6bf3ea06e883ffb4956148b82c633310d8e02e";
const root = process.argv[2];
if (!root) throw new Error("Provide the extracted directory from " + source);
const license = (await readFile(join(root, "LICENSE"), "utf8")).trim();
if (!license.startsWith("MIT License\n\nCopyright (c) 2026 SlideForge Contributors")) throw new Error("Check upstream license");

const files = [
  "bauhaus", "blueprint", "organic", "luxury", "glass", "editorial", "terminal", "corporate", "pastel", "memphis",
  "brockmann", "retropixel", "academic", "bubble", "chalk", "build", "darkneon", "gradient", "isometric", "monochrome",
  "newspaper", "nordic", "risograph", "takram", "vaporwave",
].map(name => "_potx/slideforge-" + name + ".potx");
files.push(
  "08-promo-event-promo/08__memphis.pptx",
  "09-dashboard-data-dashboard/09__glass.pptx",
  "10-creative-pitch-creative-pitch/10__darkneon.pptx",
  "11-product-launch-product-launch/11__luxury.pptx",
  "24-tech-review-tech-architecture-review/24__blueprint.pptx",
);
const window = new JSDOM("").window;
globalThis.DOMParser = window.DOMParser;
const templates = [];
for (const file of files) {
  const id = file.split("/").pop().split(".")[0].replace("slideforge-", "").replace("__", "-");
  const buffer = await readFile(join(root, "templates", file));
  const result = await importTemplate(openTemplate(Uint8Array.from(buffer).buffer));
  templates.push({ id, file, ...result });
}
window.close();
const unique = new Set(templates.map(t => JSON.stringify([t.cover, t.content])));
if (unique.size !== files.length) throw new Error("Duplicate layouts");
const output = new URL("../src/features/presentations/slideforge.json", import.meta.url);
await writeFile(output, JSON.stringify({ source, license, templates }, null, 2) + "\n");

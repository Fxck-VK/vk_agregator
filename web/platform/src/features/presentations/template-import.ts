import type { openTemplate } from "./template-package";
import type { DeckTemplate, TemplateBox, TemplatePage } from "./deck-template";

type Package = ReturnType<typeof openTemplate>;
type Node = XMLDocument | Element | undefined;
const all = (node: Node, name: string) => Array.from(node?.getElementsByTagNameNS("*", name) ?? []);
const first = (node: Node, name: string) => node?.getElementsByTagNameNS("*", name)[0];
const value = (node?: Element) => node?.getAttribute("val") ?? "";
const child = (node: Node, name: string) => Array.from(node?.children ?? []).find(el => el.localName === name);
const hex = (s: string) => /^[\da-f]{6}$/i.test(s) ? "#" + s : undefined;
function invalid(): never { throw new Error("Unsupported PowerPoint template"); }

// Follow internal slide, layout, master and theme references in presentation order.
async function links(pkg: Package, part: string, kind: string) {
  const slash = part.lastIndexOf("/");
  const rels = await pkg.read(part.slice(0, slash + 1) + "_rels/" + part.slice(slash + 1) + ".rels");
  const result = new Map<string, string>();
  for (const rel of all(rels, "Relationship")) {
    if (!rel.getAttribute("Type")?.endsWith("/" + kind) || rel.getAttribute("TargetMode") === "External") continue;
    const target = rel.getAttribute("Target") ?? "";
    const path = "ppt/" + target.replace(/^(?:\.\.\/|\/ppt\/)/, "");
    if (/^ppt\/(?:slides\/slide|slideLayouts\/slideLayout|slideMasters\/slideMaster|theme\/theme)\d+\.xml$/.test(path)
      && pkg.paths.includes(path)) result.set(rel.getAttribute("Id") ?? "", path);
  }
  return result;
}

function readPalette(theme: Node) {
  const palette = new Map<string, string>();
  for (const node of first(theme, "clrScheme")?.children ?? []) {
    const color = hex(value(first(node, "srgbClr"))) ?? hex(first(node, "sysClr")?.getAttribute("lastClr") ?? "");
    if (color) palette.set(node.localName, color);
  }
  for (const [alias, key] of [["bg1","lt1"], ["bg2","lt2"], ["tx1","dk1"], ["tx2","dk2"]]) {
    const color = palette.get(key);
    if (color) palette.set(alias, color);
  }
  function color(node: Node) {
    return hex(value(first(node, "srgbClr"))) ?? palette.get(value(first(node, "schemeClr")));
  }
  return { color, palette };
}

function luminance(hex: string) {
  return [.2126, .7152, .0722].reduce((sum, weight, i) => {
    const v = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
    return sum + weight * (v <= .04 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
  }, 0);
}

function textColor(ink: string | undefined, bg: string) {
  const b = luminance(bg) + .05, i = luminance(ink ?? bg) + .05;
  return ink && Math.max(b / i, i / b) >= 4.5 ? ink : b > .23 ? "#000000" : "#ffffff";
}

function box(node: Node, width: number, height: number) {
  const xfrm = first(node, "xfrm");
  const off = first(xfrm, "off"), ext = first(xfrm, "ext");
  if (!off || !ext) return;
  const x = Math.round(Number(off.getAttribute("x")) * 10000 / width);
  const y = Math.round(Number(off.getAttribute("y")) * 10000 / height);
  const w = Math.round(Number(ext.getAttribute("cx")) * 10000 / width);
  const h = Math.round(Number(ext.getAttribute("cy")) * 10000 / height);
  if (!(Math.abs(x) <= 10000 && Math.abs(y) <= 10000 && w > 0 && h > 0 && w <= 20000 && h <= 20000)) return;
  return { x, y, width: w, height: h };
}

type TextBox = TemplateBox & { role: string; size: number; font?: string; ink?: string; center: boolean };
function pageData(layers: Node[], theme: Node, width: number, height: number) {
  const { color, palette } = readPalette(theme);
  let background = palette.get("lt1") ?? "#ffffff";
  let picture: TemplateBox | undefined;
  const art: TemplatePage["art"] = [];
  const text: TextBox[] = [];
  const inherited = new Map<string, TextBox>();
  const font = first(first(theme, "majorFont"), "latin")?.getAttribute("typeface") ?? "Arial";
  for (const layer of layers) {
    if (!layer) continue;
    background = color(first(layer, "bg")) ?? background;
    for (const node of first(layer, "spTree")?.children ?? []) {
      if (node.localName !== "sp" && node.localName !== "pic") continue;
      const ph = first(node, "ph");
      const role = ph?.getAttribute("type") ?? (ph ? "obj" : "");
      if (["dt","ftr","hdr","sldNum"].includes(role)) continue;
      const key = ph?.getAttribute("idx") ?? "0";
      const base = ph ? inherited.get(key) : undefined;
      const bounds = box(node, width, height) ?? base;
      if (!bounds) continue;
      const { x, y, width: w, height: h } = bounds;
      const rect = { x, y, width: w, height: h };
      if (node.localName === "pic" || role === "pic") {
        if (x >= 0 && y >= 0 && w >= 1500 && w <= 7000 && h >= 1600 && x + w <= 10000 && y + h <= 10000) picture = rect;
        continue;
      }
      const props = first(node, "spPr");
      const fill = child(props, "solidFill") ?? child(props, "gradFill");
      const paint = color(fill);
      if (paint && !ph) {
        const shape = first(props, "prstGeom")?.getAttribute("prst") ?? "rect";
        const opacity = Math.max(0, Math.min(1, Number(value(first(fill, "alpha")) || 100000) / 100000));
        if (shape === "rect" && x <= 10 && y <= 10 && w >= 9980 && h >= 9980 && opacity === 1) {
          background = paint;
          art.length = 0;
        } else if (art.length < 48 && (shape === "rect" || shape === "roundRect" || shape === "ellipse")) {
          art.push({ ...rect, shape, opacity, color: paint });
        }
      }
      if (!ph && !first(node, "t")?.textContent?.trim()) continue;
      const runs = [...all(node, "rPr"), ...all(node, "defRPr")];
      const run = runs.sort((a,b) => Number(b.getAttribute("sz")) - Number(a.getAttribute("sz")))[0];
      const field = {
        ...rect, role: role === "obj" && base ? base.role : role,
        size: Number(run?.getAttribute("sz")) || base?.size || 0,
        ink: color(run) ?? base?.ink, font: first(run, "latin")?.getAttribute("typeface") ?? base?.font,
        center: (first(node, "pPr")?.getAttribute("algn") ?? (base?.center ? "ctr" : "")) === "ctr",
      };
      if (ph) inherited.set(key, field);
      if (layer === layers.at(-1)) text.push(field);
    }
  }
  const slots = text.length ? text : [...inherited.values()];
  const candidates = slots.filter(s => s.width >= 3000 && s.x >= 0 && s.x < 8000 && s.y >= 0 && s.y < 8000);
  const title = candidates.find(s => /^(?:ctrTitle|title)$/.test(s.role)) ??
    candidates.filter(s => s.y < 5800).sort((a,b) => Number(b.width >= 4000) - Number(a.width >= 4000) || b.size - a.size || a.y - b.y)[0];
  const body = candidates.find(s => s !== title && s.y > (title?.y ?? 0) && ["body","obj","subTitle"].includes(s.role))
    ?? candidates.find(s => s !== title && s.y > (title?.y ?? 0));
  const accent = art.find(a => a.color !== background && a.opacity > .65 && a.width >= 400)?.color ?? palette.get("accent1") ?? "#7459c9";
  const family = title?.font && !title.font.startsWith("+") ? title.font : font;
  const ink = textColor(title?.ink ?? palette.get("dk1"), background);
  return { art, slots, title, body, picture, ink, accent, background,
    font: /^[\p{L}\d ._-]{1,60}$/u.test(family) ? family : "Arial" };
}

function layout(data: ReturnType<typeof pageData>, cover: boolean): TemplatePage {
  const { art, background, font, ink, accent, picture } = data;
  const title = data.title;
  const x = title?.x ?? 700;
  const y = Math.min(title?.y ?? (cover ? 2900 : 1050), 5400);
  const width = Math.min(9800 - x, title?.width ?? 8600);
  const bodyY = Math.max(y + 1250, Math.min(data.body?.y ?? y + (cover ? 2200 : 1800), 7200));
  const rule = art.find(a => a.y > y + 700 && a.y < bodyY && a.height < 180);
  const bodyX = data.body?.x ?? x;
  const bodyWidth = Math.min(9800 - bodyX, data.body?.width ?? width);
  const titleBox = { x, y, width, height: (rule?.y ?? bodyY) - y - 100 };
  const bodyBox = { x: bodyX, y: bodyY, width: bodyWidth, height: 9400 - bodyY };
  // Leave the text clear of opaque decorations along the right edge.
  if (cover && !title?.center) {
    for (const slot of [titleBox, bodyBox]) {
      for (const item of art) {
        if (item.x >= 7000 && item.x - slot.x >= 3100 && item.opacity >= .7 && item.width >= 400 &&
            item.height > 500 && item.y < slot.y + slot.height && item.y + item.height > slot.y) {
          slot.width = Math.min(slot.width, item.x - slot.x - 175);
        }
      }
    }
  }
  return {
    background, ink, accent, font, art, picture, center: title?.center ?? false,
    numbered: data.slots.filter(s => s.width < 1200 && s.y > 2500).length >= 3,
    title: titleBox, body: bodyBox,
  };
}

export async function importTemplate(pkg: Package): Promise<DeckTemplate> {
  const types = await pkg.read("[Content_Types].xml");
  const mime = all(types, "Override").find(e => e.getAttribute("PartName") === "/ppt/presentation.xml")?.getAttribute("ContentType");
  if (!/^application\/vnd\.openxmlformats-officedocument\.presentationml\.(presentation|template)\.main\+xml$/.test(mime ?? "")) invalid();
  const root = "ppt/presentation.xml";
  const doc = await pkg.read(root);
  const size = first(doc, "sldSz");
  const width = Number(size?.getAttribute("cx")), height = Number(size?.getAttribute("cy"));
  if (doc?.documentElement.localName !== "presentation" || !(width > 0 && height > 0 && width / height <= 4 && height / width <= 4)) invalid();
  const slides = await links(pkg, root, "slide");
  const ids = all(first(doc, "sldIdLst"), "sldId").slice(0, 6);
  const parts = ids.map(node => slides.get(Array.from(node.attributes).find(a => a.localName === "id" && a.prefix)?.value ?? "") ?? invalid());
  if (parts.length < 2) {
    // A native POTX may have just a cover or only a master with layouts.
    const layouts = pkg.paths.filter(p => /^ppt\/slideLayouts\/slideLayout\d+\.xml$/.test(p));
    parts.push(...layouts.sort((a,b) => a.localeCompare(b, "en", { numeric: true })).slice(0, 6 - parts.length));
  }
  if (!parts.length) invalid();
  const pages = [];
  for (const part of parts) {
    const isLayout = part.startsWith("ppt/slideLayouts/");
    const layoutPath = isLayout ? part : (await links(pkg, part, "slideLayout")).values().next().value;
    const masterPath = layoutPath && (await links(pkg, layoutPath, "slideMaster")).values().next().value;
    const themePath = masterPath && (await links(pkg, masterPath, "theme")).values().next().value;
    const master = await pkg.read(masterPath || "ppt/slideMasters/slideMaster1.xml");
    const theme = await pkg.read(themePath || "ppt/theme/theme1.xml");
    const current = await pkg.read(part);
    if (current?.documentElement.localName !== (isLayout ? "sldLayout" : "sld")) invalid();
    const parent = !isLayout && layoutPath ? await pkg.read(layoutPath) : undefined;
    pages.push(pageData([master, parent, current], theme, width, height));
  }
  const [cover, ...rest] = pages;
  const body = rest.find(p => p.title && p.body && p.body.width > 5500 && p.title.y < 2400 && p.body.y < 5000)
    ?? rest.find(p => p.body && p.body.width > 5500 && p.body.height >= 2500)
    ?? rest.find(p => p.title && p.body && p.body.width > 5500)
    ?? rest.find(p => p.title) ?? cover;
  const description = first(await pkg.read("docProps/core.xml"), "description")?.textContent;
  const licensed = description?.startsWith("https://github.com/fanquanpp/slide-forge/tree/") &&
    description.includes("Copyright (c) 2026 SlideForge Contributors");
  return { cover: layout(cover, true), content: layout(body, false),
    ...(licensed && { attribution: "slideforge" as const }) };

}

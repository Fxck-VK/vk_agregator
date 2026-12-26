import { expect, it } from "vitest";
import { Blob as NodeBlob } from "node:buffer";
import { defaultDeckAppearance, parseDeckAppearance } from "./deck-appearance";
import { templateSchema } from "./deck-template";
import { powerpoint } from "./deck-powerpoint";
import { openTemplate } from "./template-package";
import { importTemplate } from "./template-import";
import { signatureAssets, signatureExamples } from "@/i18n/presentation-templates";
import { composeScene, signatureIds, signatureTemplate, type SceneAsset } from "./signature-scenes";
import gallery from "./slideforge.json";

const slides = [
  { title: "Космическая связь", points: ["Обложка"] },
  { title: "Орбита & Земля", points: ["Точка А", "Точка Б"] },
];
async function read(blob: Blob) {
  if (blob instanceof NodeBlob) return blob.arrayBuffer();
  const reader = new FileReader();
  const data = new Promise<ArrayBuffer>((resolve, reject) => {
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = reject;
  });
  reader.readAsArrayBuffer(blob);
  return data;
}

it("validates 30 different normalized PowerPoint layouts, including the 5 PPTX sources", () => {
  const layouts = gallery.templates.map(item => templateSchema.parse(item));
  expect(layouts).toHaveLength(30);
  expect(new Set(layouts.map(t => JSON.stringify([t.cover, t.content]))).size).toBe(30);
  expect(gallery.templates.filter(t => t.file.endsWith(".pptx"))).toHaveLength(5);
  for (const template of layouts) expect(parseDeckAppearance({ ...defaultDeckAppearance, template })?.template).toEqual(template);
});

it("imports an editable PowerPoint without copying slide text or losing shapes and fonts", async () => {
  const template = templateSchema.parse(gallery.templates.find(t => t.id === "bauhaus"));
  const file = await read(powerpoint(slides, "Учебный", [], { ...defaultDeckAppearance, template }));
  const pkg = openTemplate(file);
  const theme = templateSchema.parse(await importTemplate(pkg));
  expect(JSON.stringify(theme)).not.toContain(slides[0].title);
  expect(theme.attribution).toBe("slideforge");
  expect(theme.cover.font).toBe(template.cover.font);
  expect(theme.cover.art).toEqual(template.cover.art);
  expect(theme.cover.background).toBe(template.cover.background);
  expect((await pkg.read("docProps/core.xml"))?.documentElement.textContent).toContain(gallery.license);
  const xml = await pkg.read("ppt/slides/slide2.xml");
  expect(xml?.documentElement.textContent).toContain(slides[1].title);
  expect(xml?.getElementsByTagNameNS("*", "pic")).toHaveLength(0);
});

it("keeps a safe default for unsupported values in the local appearance draft", () => {
  const { cover, content } = gallery.templates[0];
  for (const change of [{ font: 'Bad" />' }, { ink: "url(example)" }, { art: new Array(60).fill(cover.art[0]) }]) {
    expect(parseDeckAppearance({ ...defaultDeckAppearance, template: { cover: { ...cover, ...change }, content } })).toEqual(defaultDeckAppearance);
  }
});

it("rejects malformed, oversized and corrupted package parts", async () => {
  expect(() => openTemplate(new ArrayBuffer(33))).toThrow();
  expect(() => openTemplate(new ArrayBuffer(21 * 1024 * 1024))).toThrow();
  const bytes = new Uint8Array(await read(powerpoint(slides, "Учебный")));
  const pos = new TextDecoder().decode(bytes).indexOf("<Relationships");
  expect(pos).toBeGreaterThan(0);
  bytes[pos] = 0;
  await expect(openTemplate(bytes.buffer).read("_rels/.rels")).rejects.toThrow();
});

it("reads native slide layouts with master colors even when the file has no sample slides", async () => {
  const parts: Record<string, string> = {
    "[Content_Types].xml": '<Types><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.template.main+xml"/></Types>',
    "ppt/presentation.xml": '<presentation><sldSz cx="16000" cy="9000"/></presentation>',
    "ppt/theme/theme1.xml": '<theme><clrScheme><accent1><srgbClr val="192F41"/></accent1></clrScheme><majorFont><latin typeface="Cambria"/></majorFont></theme>',
    "ppt/slideMasters/slideMaster1.xml": '<sldMaster><bg><schemeClr val="accent1"/></bg></sldMaster>',
    "ppt/slideLayouts/slideLayout2.xml": '<sldLayout><bg><srgbClr val="FFFFFE"/></bg><spTree><sp><ph type="title"/><xfrm><off x="1600" y="900"/><ext cx="8000" cy="900"/></xfrm></sp></spTree></sldLayout>',
    "ppt/slideLayouts/slideLayout1.xml": '<sldLayout><spTree/></sldLayout>',
  };
  const pkg = {
    paths: Object.keys(parts),
    read: async (name: string) => parts[name] ? new DOMParser().parseFromString(parts[name], "application/xml") : undefined,
  };
  const result = templateSchema.parse(await importTemplate(pkg));
  expect(result.cover).toMatchObject({ font: "Cambria", ink: "#ffffff", background: "#192F41" });
  expect(result.content).toMatchObject({ title: { x: 1000, y: 1000 }, background: "#FFFFFE" });
  const clean = openTemplate(await read(powerpoint(slides, "Учебный", [], { ...defaultDeckAppearance, template: result })));
  expect(await clean.read("docProps/core.xml")).toBeUndefined();
  parts["ppt/presentation.xml"] = '<presentation xmlns:r="urn:r"><sldIdLst><sldId r:id="rId3"/></sldIdLst><sldSz cx="16000" cy="9000"/></presentation>';
  parts["ppt/_rels/presentation.xml.rels"] = '<Relationships><Relationship Id="rId3" Type="urn:doc/slide" Target="slides/slide1.xml" TargetMode="External"/></Relationships>';
  parts["ppt/slides/slide1.xml"] = "<sld/>";
  await expect(importTemplate({ ...pkg, paths: Object.keys(parts) })).rejects.toThrow();
});

it.each(signatureIds)("exports %s as editable text, pictures and native drawing objects", async id => {
  const appearance = { ...defaultDeckAppearance, template: signatureTemplate(id), animation: "off" as const };
  expect(parseDeckAppearance(appearance)).toEqual(appearance);
  const media = new Map((Object.keys(signatureAssets) as SceneAsset[]).map(key => [key, new Uint8Array([1])]));
  const slides = signatureExamples[id];
  const file = await read(powerpoint(slides, "Учебный", [], appearance, media));
  const pkg = openTemplate(file);
  expect(await pkg.read("docProps/core.xml")).toBeUndefined();
  for (const [i, slide] of slides.entries()) {
    const xml = await pkg.read("ppt/slides/slide" + (i + 1) + ".xml");
    const count = (name: string) => xml!.getElementsByTagNameNS("*", name).length;
    expect(count("pic")).toBeGreaterThan(0);
    expect(count("timing")).toBe(0);
    expect(xml?.documentElement.textContent?.toLowerCase().replace(/\s/g,"")).toContain(slide.title.toLowerCase().replace(/\s/g,""));
    if (i === 1) {
      expect(count("cxnSp")).toBe(id === "archive" ? 7 : 3);
      expect(count("txBody")).toBe(4);
    }
    if (i === 2) {
      if (id === "motor") {
        expect(count("chart")).toBe(1);
        expect(pkg.paths).toContain("ppt/embeddings/values3.xlsx");
        const chart = await pkg.read("ppt/charts/chart3.xml");
        expect(chart?.documentElement.textContent).toContain("250205");
        expect(chart?.getElementsByTagNameNS("*", "externalData")).toHaveLength(1);
      } else {
        expect(count("pic")).toBe(id === "scent" ? 3 : 4);
        if (id === "scent") expect(pkg.paths.filter(path => path.endsWith("bottle.png"))).toHaveLength(1);
      }
    }
  }
});

it.each(signatureIds)("keeps the user's own content across long %s decks without inserting example data", id => {
  const appearance = { ...defaultDeckAppearance, template: signatureTemplate(id) };
  for (let i = 0; i < 10; i++) {
    const slide = { title: "Тема " + i, points: i % 2 ? ["Город", "Море", "Берег"] : ["Описание проекта ".repeat(17), "Итоги".repeat(20)] };
    const { layers } = composeScene(id, slide, i, 10, appearance);
    expect(layers.flatMap(layer => layer.kind === "text" ? [layer.text.replace(/\s/g,"").toLowerCase()] : []))
      .toEqual([slide.title, ...slide.points].map(s => s.toLowerCase().replace(/\s/g,"")));
    for (const layer of layers) {
      expect(layer.kind).not.toBe("chart");
      expect(layer.x + layer.w).toBeLessThanOrEqual(960);
      expect(layer.y + layer.h).toBeLessThanOrEqual(540);
    }
  }
});

it("only charts comparable numbers from the current slide", () => {
  const graph = (...points: string[]) => composeScene("motor", { title: "А & Б", points }, 2, 4, defaultDeckAppearance)
    .layers.find(layer => layer.kind === "chart");
  expect(graph("100,5 м", "75 м")).toMatchObject({ values: [100.5, 75], unit: "м" });
  expect(graph("1 км", "300 м")).toBeUndefined();
  expect(graph("8 кг", "12 кг", "Пояснение")).toBeUndefined();
});

import { storyCopy } from "@/i18n/presentation-story";
import { signatureAssets, signatureObjectNames as names } from "@/i18n/presentation-templates";
import { powerpointObjectTiming, storyTiming } from "./deck-powerpoint-motion";
import { cropPhoto, sceneAssetPath, type Rect, type Scene, type SceneAsset, type SceneText } from "./signature-scenes";
import { embedChart } from "./signature-chart";

const toEmu = (pt: number) => Math.round(pt * 12700);
const coords = (box: Rect) => `<a:off x="${toEmu(box.x)}" y="${toEmu(box.y)}"/><a:ext cx="${toEmu(box.w)}" cy="${toEmu(box.h)}"/>`;
const color = (ink: string) => `<a:solidFill><a:srgbClr val="${ink.slice(1)}"/></a:solidFill>`;
const escape = (text: string) => text.replace(/[^\u0009\u000a\u000d\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

function textBox(layer: SceneText, id: number) {
  const props = `<a:rPr lang="ru-RU" sz="${layer.size*100}" b="${Number(!!layer.bold)}" i="${Number(!!layer.italic)}">${color(layer.ink)}<a:latin typeface="${layer.face}"/><a:cs typeface="${layer.face}"/></a:rPr>`;
  const lines = layer.text.split("\n").map(line =>
    `<a:p><a:pPr algn="${layer.center ? "ctr" : "l"}"><a:lnSpc><a:spcPts val="${Math.round(layer.size*100*layer.leading)}"/></a:lnSpc></a:pPr><a:r>${props}<a:t>${escape(line)}</a:t></a:r></a:p>`
  ).join("");
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${layer.title ? names.title : names.label + " " + ((layer.step ?? 0)+1)}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>
    <p:spPr><a:xfrm>${coords(layer)}</a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr>
    <p:txBody><a:bodyPr wrap="square" lIns="0" rIns="0" tIns="0" bIns="0" anchor="t"><a:normAutofit/></a:bodyPr><a:lstStyle/>${lines}</p:txBody></p:sp>`;
}

export function sceneObjects(scene: Scene, n: number, media: ReadonlyMap<SceneAsset, Uint8Array<ArrayBuffer>>,
  parts: Map<string, string | Uint8Array<ArrayBuffer>>, types: Map<string,string>, animated: boolean, directed = false, photo?: Uint8Array<ArrayBuffer>) {
  const relationships: [string, string][] = [["slideLayout", "../slideLayouts/slideLayout1.xml"]];
  const steps: number[] = [];
  const entrances: { id: number; delay: number; effect: string }[] = [];
  const xml = scene.layers.map((item, index) => {
    const id = index + 2;
    if (directed && item.kind !== "panel") {
      const step = item.kind === "text" ? item.step : undefined;
      const delay = item.kind === "illustration" ? 0 : item.kind === "text" && item.title ? 160 : 400 + (step ?? 0) * 210;
      entrances.push({ id, delay, effect: item.kind === "line" ? "wipe(right)" : "fade" });
    }
    if (item.kind === "text") {
      if (item.step !== undefined) steps.push(id);
      return textBox(item, id);
    }
    const position = coords(item);
    if (item.kind === "panel") {
      const stops = [[0,100000],[42000,94000],[83000,0],[100000,0]].map(([p,a]) =>
        `<a:gs pos="${p}"><a:srgbClr val="${item.color.slice(1)}"><a:alpha val="${a}"/></a:srgbClr></a:gs>`).join("");
      const fill = item.gradient
        ? `<a:gradFill rotWithShape="1"><a:gsLst>${stops}</a:gsLst><a:lin ang="${item.gradient === "right" ? 0 : 16200000}" scaled="1"/></a:gradFill>`
        : color(item.color);
      return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${storyCopy.panel} ${id}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
        <p:spPr><a:xfrm>${position}</a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom>${fill}<a:ln><a:noFill/></a:ln></p:spPr></p:sp>`;
    }
    if (item.kind === "illustration") {
      if (!photo?.byteLength) throw Error("Missing slide illustration");
      const file = "scene-" + n + ".jpg";
      parts.set("ppt/media/" + file, photo);
      const ref = relationships.push(["image","../media/" + file]);
      return `<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="${storyCopy.photo} ${n}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr>
        <p:blipFill><a:blip r:embed="rId${ref}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>
        <p:spPr><a:xfrm>${position}</a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;
    }
    if (item.kind === "photo") {
      const file = item.key + (sceneAssetPath(item.key).endsWith(".png") ? ".png" : ".jpg");
      const data = media.get(item.key);
      if (!data?.byteLength) throw Error("Missing presentation artwork");
      parts.set("ppt/media/" + file, data);
      const ref = relationships.push(["image","../media/" + file]);
      const crop = cropPhoto(item.key, item);
      return `<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="${signatureAssets[item.key]} ${id}"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr>
        <p:blipFill><a:blip r:embed="rId${ref}"/>${crop ? `<a:srcRect l="${crop.x}" r="${crop.x}" t="${crop.y}" b="${crop.y}"/>` : ""}<a:stretch><a:fillRect/></a:stretch></p:blipFill>
        <p:spPr><a:xfrm rot="${item.rotation*60000}">${position}</a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;
    }
    if (item.kind === "chart") {
      embedChart(item, n, parts, types);
      const ref = relationships.push(["chart","../charts/chart" + n + ".xml"]);
      const chartNS = "http://schemas.openxmlformats.org/drawingml/2006/chart";
      return `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${id}" name="${names.comparison}"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>
        <p:xfrm>${position}</p:xfrm><a:graphic><a:graphicData uri="${chartNS}"><c:chart xmlns:c="${chartNS}" r:id="rId${ref}"/></a:graphicData></a:graphic></p:graphicFrame>`;
    }
    if (item.kind === "line") {
      return `<p:cxnSp><p:nvCxnSpPr><p:cNvPr id="${id}" name="${names.line} ${id}"/><p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr>
        <p:spPr><a:xfrm flipV="${item.up ? 1 : 0}">${position}</a:xfrm><a:prstGeom prst="line"><a:avLst/></a:prstGeom><a:ln w="${toEmu(item.weight)}" cap="rnd">${color(item.color)}</a:ln></p:spPr></p:cxnSp>`;
    }
    return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${names.mark} ${id}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm>${position}</a:xfrm><a:prstGeom prst="ellipse"><a:avLst/></a:prstGeom>
      ${item.hollow ? `<a:noFill/><a:ln w="50800">${color(item.color)}</a:ln>` : color(item.color) + "<a:ln><a:noFill/></a:ln>"}</p:spPr></p:sp>`;
  }).join("");
  return { xml, relationships, timing: !animated ? "" : directed ? storyTiming(entrances) : powerpointObjectTiming(steps) };
}

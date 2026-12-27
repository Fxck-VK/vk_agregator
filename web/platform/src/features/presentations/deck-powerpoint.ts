import { storyCopy } from "@/i18n/presentation-story";
import type { DeckSlide } from "./deck-content";
import { resolveDeckAppearance, type DeckAppearance } from "./deck-appearance";
import { powerpointParagraphTiming, powerpointTransition } from "./deck-powerpoint-motion";
import { presentationDeckCopy, presentationStyles } from "@/i18n/presentation-deck";
import { defaultSlideImageFrame, isSlideImageFrame, slideImageFrameScale } from "./slide-image-frame";

import { templateLayout, type TemplateBox, type TemplatePage } from "./deck-template";
import { officeParts } from "./office-package";
import { composeScene, signatureId, type SceneAsset } from "./signature-scenes";
import { sceneObjects } from "./signature-powerpoint";
import { composeStory, directed } from "./story-scene";
import gallery from "./slideforge.json";

const doc = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const drawing = "http://schemas.openxmlformats.org/drawingml/2006/main";
const presentation = "http://schemas.openxmlformats.org/presentationml/2006/main";
const slideWidth = 12192000;
const slideHeight = 6858000;
const namespaces = `xmlns:a="${drawing}" xmlns:r="${doc}" xmlns:p="${presentation}"`;
const group = '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>';
const colors = 'accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" bg1="lt1" bg2="lt2" tx1="dk1" tx2="dk2" hlink="hlink" folHlink="folHlink"';
const xml = (text: string) => text.replace(/[^\u0009\u000a\u000d\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

function relationships(entries: [string, string][]) {
  return `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${entries.map(([kind, target], i) => `<Relationship Id="rId${i + 1}" Type="${doc}/${kind}" Target="${target}"/>`).join("")}</Relationships>`;
}
function textShape(id: number, x: number, y: number, width: number, height: number, lines: string[], size: number, color: string, typeface: string, bold = false, format?: { center: boolean; spacing?: number }) {
  const space = format?.spacing ? `<a:spcAft><a:spcPts val="${Math.round(format.spacing * 100 - size * 1.22)}"/></a:spcAft>` : "";
  const paragraph = format ? `<a:pPr algn="${format.center ? "ctr" : "l"}">${space}</a:pPr>` : "";
  const inset = format ? ' lIns="0" rIns="0" tIns="0" bIns="0"' : "";
  const paragraphs = lines.map(line => `<a:p>${paragraph}<a:r><a:rPr lang="ru-RU" sz="${size}" b="${bold ? 1 : 0}"><a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:latin typeface="${typeface}"/></a:rPr><a:t>${xml(line)}</a:t></a:r></a:p>`).join("");
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${presentationDeckCopy.powerpoint.textShapeName(id)}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${width}" cy="${height}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr wrap="square"${inset}><a:normAutofit/></a:bodyPr><a:lstStyle/>${paragraphs}</p:txBody></p:sp>`;
}

const unitX = (v: number) => Math.round(v * slideWidth / slideImageFrameScale);
const unitY = (v: number) => Math.round(v * slideHeight / slideImageFrameScale);
function templateText(id: number, box: TemplateBox, lines: string[], size: number, ink: string, font: string, center: boolean, spacing?: number) {
  return textShape(id, unitX(box.x), unitY(box.y), unitX(box.width), unitY(box.height), lines, size * 100,
    ink.slice(1), font, id === 3 || id === 2, { center, spacing });
}

function artwork(art: TemplatePage["art"]) {
  return art.map((shape, index) => {
    const color = `<a:srgbClr val="${shape.color.slice(1)}"><a:alpha val="${Math.round(shape.opacity * 100000)}"/></a:srgbClr>`;
    const geometry = `<a:xfrm><a:off x="${unitX(shape.x)}" y="${unitY(shape.y)}"/><a:ext cx="${unitX(shape.width)}" cy="${unitY(shape.height)}"/></a:xfrm>`;
    return `<p:sp><p:nvSpPr><p:cNvPr id="${index + 6}" name="Фигура ${index + 1}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${geometry}<a:prstGeom prst="${shape.shape}"><a:avLst/></a:prstGeom><a:solidFill>${color}</a:solidFill><a:ln><a:noFill/></a:ln></p:spPr></p:sp>`;
  }).join("");
}

export function powerpoint(
  slides: readonly DeckSlide[],
  style: string,
  photos: ReadonlyArray<Uint8Array<ArrayBuffer> | undefined> = [],
  appearance?: DeckAppearance,
  media: ReadonlyMap<SceneAsset, Uint8Array<ArrayBuffer>> = new Map(),
) {
  const parts = new Map<string, string | Uint8Array<ArrayBuffer>>();
  const entries: [string, string][] = [["slideMaster", "slideMasters/slideMaster1.xml"]];
  const types = new Map<string, string>();
  function part(path: string, kind: string, content: string) {
    parts.set(path, content);
    types.set(path, `application/vnd.openxmlformats-officedocument.${kind}+xml`);
  }
  parts.set("_rels/.rels", relationships([["officeDocument", "ppt/presentation.xml"]]));
  const signature = signatureId(appearance?.template);
  if (!signature && (appearance?.template?.id || appearance?.template?.attribution)) {
    // Keep the license with derived, editable slides, including re-imported themes.
    const license = xml(gallery.source + "\n" + gallery.license);
    parts.set("docProps/core.xml", `<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:description>${license}</dc:description></cp:coreProperties>`);
    types.set("docProps/core.xml", "application/vnd.openxmlformats-package.core-properties+xml");
    parts.set("_rels/.rels", relationships([["officeDocument", "ppt/presentation.xml"]]).replace("</Relationships>",
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>'));
  }
  let ids = "";
  const transition = powerpointTransition(appearance?.transition);
  const coverAppearance = appearance && resolveDeckAppearance(appearance, style, true);
  const slideAppearance = appearance && resolveDeckAppearance(appearance, style, false);
  const typeface = coverAppearance?.typeface ?? "Aptos";
  slides.forEach((slide, i) => {
    const n = i + 1;
    entries.push(["slide", `slides/slide${n}.xml`]);
    ids += `<p:sldId id="${255 + n}" r:id="rId${n + 1}"/>`;
    const notes: [string, string][] = [];
    if (slide.notes) {
      notes.push(["notesSlide", `../notesSlides/notesSlide${n}.xml`]);
      part(`ppt/notesSlides/notesSlide${n}.xml`, "presentationml.notesSlide", `<p:notes ${namespaces}><p:cSld><p:spTree>${group}
        <p:sp><p:nvSpPr><p:cNvPr id="2" name="${storyCopy.slide}"/><p:cNvSpPr/><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr><p:spPr/></p:sp>
        <p:sp><p:nvSpPr><p:cNvPr id="3" name="${storyCopy.notes}"/><p:cNvSpPr/><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr>
        <p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="ru-RU"/><a:t>${xml(slide.notes)}</a:t></a:r></a:p></p:txBody></p:sp>
        </p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>`);
      parts.set(`ppt/notesSlides/_rels/notesSlide${n}.xml.rels`, relationships([["notesMaster", "../notesMasters/notesMaster1.xml"], ["slide", `../slides/slide${n}.xml`]]));
    }
    const story = appearance && directed(slide, appearance);
    if (appearance && (story || signature && !photos[i])) {
      const scene = story ? composeStory(slide, i, slides.length, appearance) : composeScene(signature!, slide, i, slides.length, appearance);
      const objects = sceneObjects(scene, n, media, parts, types, appearance.animation === "on", story, photos[i]);
      part(`ppt/slides/slide${n}.xml`, "presentationml.slide",
        `<p:sld ${namespaces}><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="${scene.background.slice(1)}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg><p:spTree>${group}${objects.xml}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>${transition}${objects.timing}</p:sld>`);
      parts.set(`ppt/slides/_rels/slide${n}.xml.rels`, relationships([...objects.relationships, ...notes]));
      return;
    }
    const cover = i === 0;
    const palette = cover ? coverAppearance : slideAppearance;
    const originalBackground = cover ? (style === presentationStyles.business ? "173C3A" : "322A56") : "F8F7F2";
    const view = appearance?.template ? templateLayout(cover ? appearance.template.cover : appearance.template.content, appearance, slide, cover, !!photos[i]) : undefined;
    const bg = view?.background.slice(1) ?? palette?.background.slice(1).toUpperCase() ?? originalBackground;
    const ink = palette?.text.slice(1).toUpperCase() ?? (cover ? "FFFFFF" : "201E29");
    const folioInk = palette ? ink : cover ? "E4DAFF" : "575463";
    const photo = photos[i];
    const width = photo ? 5350000 : 10800000;
    const folio = view ? (view.marker ? templateText(2, view.marker, ["01"], 125, view.marker.ink, view.font, true) : "") : textShape(2, 650000, 360000, width, 480000, [presentationDeckCopy.powerpoint.folio(style, n, slides.length)], 1600, folioInk, typeface);
    const title = view ? templateText(3, view.title, [slide.title], view.titleSize, view.ink, view.font, view.center) : textShape(3, 650000, 1250000, width, 1800000, [slide.title], slide.title.length > 70 ? 3200 : 4200, ink, typeface, true);
    const bodyId = 4;
    const body = view ? templateText(bodyId, view.body, view.lines, view.bodySize, view.ink, view.font, view.center, view.spacing) : textShape(bodyId, 650000, 3180000, width, 3120000, slide.points.map(p => slide.points.length > 1 ? `•  ${p}` : p), 2300, ink, typeface);
    const timing = appearance?.animation === "on" ? powerpointParagraphTiming(bodyId, slide.points.length) : "";
    const rels: [string, string][] = [["slideLayout", "../slideLayouts/slideLayout1.xml"]];
    let picture = "";
    if (photo) {
      const filename = cover ? "cover.jpg" : `slide${n}.jpg`;
      const name = cover ? presentationDeckCopy.powerpoint.coverShapeName : presentationDeckCopy.powerpoint.slideImageShapeName;
      parts.set(`ppt/media/${filename}`, photo);
      rels.push(["image", `../media/${filename}`]);
      const frame = slide.imageFrame && isSlideImageFrame(slide.imageFrame) ? slide.imageFrame : view?.picture ?? defaultSlideImageFrame;
      const x = Math.round(frame.x / slideImageFrameScale * slideWidth);
      const y = Math.round(frame.y / slideImageFrameScale * slideHeight);
      const cx = Math.round((frame.x + frame.width) / slideImageFrameScale * slideWidth) - x;
      const cy = Math.round((frame.y + frame.height) / slideImageFrameScale * slideHeight) - y;
      picture = `<p:pic><p:nvPicPr><p:cNvPr id="5" name="${name}"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;
    }
    part(`ppt/slides/slide${n}.xml`, "presentationml.slide", `<p:sld ${namespaces}><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="${bg}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg><p:spTree>${group}${view ? artwork(view.art) : ""}${picture}${folio}${title}${body}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>${transition}${timing}</p:sld>`);
    parts.set(`ppt/slides/_rels/slide${n}.xml.rels`, relationships([...rels, ...notes]));
  });
  let notesMaster = "";
  if (slides.some(slide => slide.notes)) {
    const ref = entries.push(["notesMaster", "notesMasters/notesMaster1.xml"]);
    notesMaster = `<p:notesMasterIdLst><p:notesMasterId r:id="rId${ref}"/></p:notesMasterIdLst>`;
    part("ppt/notesMasters/notesMaster1.xml", "presentationml.notesMaster", `<p:notesMaster ${namespaces}>
      <p:cSld><p:spTree>${group}
      <p:sp><p:nvSpPr><p:cNvPr id="2" name="${storyCopy.slide}"/><p:cNvSpPr/><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr>
      <p:spPr><a:xfrm><a:off x="457200" y="457200"/><a:ext cx="5943600" cy="3343275"/></a:xfrm></p:spPr></p:sp>
      <p:sp><p:nvSpPr><p:cNvPr id="3" name="${storyCopy.notes}"/><p:cNvSpPr/><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr>
      <p:spPr><a:xfrm><a:off x="457200" y="4000500"/><a:ext cx="5943600" cy="4572000"/></a:xfrm></p:spPr></p:sp>
      </p:spTree></p:cSld><p:clrMap ${colors}/></p:notesMaster>`);
    // Desktop PowerPoint rejects a theme part shared by slide and notes masters.
    parts.set("ppt/notesMasters/_rels/notesMaster1.xml.rels", relationships([["theme", "../theme/theme2.xml"]]));
  }
  part("ppt/presentation.xml", "presentationml.presentation.main", `<p:presentation ${namespaces}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>${notesMaster}<p:sldIdLst>${ids}</p:sldIdLst><p:sldSz cx="${slideWidth}" cy="${slideHeight}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`);
  parts.set("ppt/_rels/presentation.xml.rels", relationships(entries));
  part("ppt/slideMasters/slideMaster1.xml", "presentationml.slideMaster", `<p:sldMaster ${namespaces}><p:cSld><p:spTree>${group}</p:spTree></p:cSld><p:clrMap ${colors}/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>`);
  parts.set("ppt/slideMasters/_rels/slideMaster1.xml.rels", relationships([["slideLayout", "../slideLayouts/slideLayout1.xml"], ["theme", "../theme/theme1.xml"]]));
  part("ppt/slideLayouts/slideLayout1.xml", "presentationml.slideLayout", `<p:sldLayout ${namespaces} type="blank" preserve="1"><p:cSld name="${presentationDeckCopy.powerpoint.emptyLayoutName}"><p:spTree>${group}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`);
  parts.set("ppt/slideLayouts/_rels/slideLayout1.xml.rels", relationships([["slideMaster", "../slideMasters/slideMaster1.xml"]]));
  const palette = { dk1: "201E29", lt1: "FFFFFF", dk2: "322A56", lt2: "F8F7F2", accent1: "AD97EA", accent2: "91CFB8", accent3: "DFAE83", accent4: "728FC8", accent5: "BD8CAB", accent6: "F4DF91", hlink: "435FA8", folHlink: "79599C" };
  if (appearance?.template) {
    palette.accent1 = appearance.template.cover.accent.slice(1);
    palette.accent2 = appearance.template.content.accent.slice(1);
  }
  const scheme = Object.entries(palette).map(([k, v]) => `<a:${k}><a:srgbClr val="${v}"/></a:${k}>`).join("");
  const font = `<a:latin typeface="${typeface}"/><a:ea typeface=""/><a:cs typeface=""/>`;
  const fill = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>';
  const lines = [6350, 12700, 19050].map(n => `<a:ln w="${n}">${fill}</a:ln>`).join("");
  part("ppt/theme/theme1.xml", "theme", `<a:theme xmlns:a="${drawing}" name="Epifera"><a:themeElements><a:clrScheme name="Epifera">${scheme}</a:clrScheme><a:fontScheme name="${typeface}"><a:majorFont>${font}</a:majorFont><a:minorFont>${font}</a:minorFont></a:fontScheme><a:fmtScheme name="Epifera"><a:fillStyleLst>${fill.repeat(3)}</a:fillStyleLst><a:lnStyleLst>${lines}</a:lnStyleLst><a:effectStyleLst>${"<a:effectStyle><a:effectLst/></a:effectStyle>".repeat(3)}</a:effectStyleLst><a:bgFillStyleLst>${fill.repeat(3)}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`);
  if (notesMaster) part("ppt/theme/theme2.xml", "theme", parts.get("ppt/theme/theme1.xml") as string);
  const overrides = [...types].map(([path, type]) => `<Override PartName="/${path}" ContentType="${type}"/>`).join("");
  parts.set("[Content_Types].xml", `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpg" ContentType="image/jpeg"/><Default Extension="png" ContentType="image/png"/>${overrides}</Types>`);
  return new Blob(officeParts(parts), { type: "application/vnd.openxmlformats-officedocument.presentationml.presentation" });
}

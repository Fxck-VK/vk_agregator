import { signatureObjectNames as names } from "@/i18n/presentation-templates";
import { officeBytes } from "./office-package";
import type { SceneChart } from "./signature-scenes";

type Parts = Map<string, string | Uint8Array<ArrayBuffer>>;
const rels = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const drawing = "http://schemas.openxmlformats.org/drawingml/2006/";
function relation(kind: string, target: string) {
  return `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rels}/${kind}" Target="${target}"/></Relationships>`;
}

// A chart is backed by a real, self-contained workbook. Both caches use the same two source numbers.
export function embedChart(chart: SceneChart, n: number, parts: Parts, types: Map<string, string>) {
  const workbook: Parts = new Map();
  const ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const sheet = names.comparison;
  const categories = names.categories;
  // Only numeric values and an allowlisted unit from comparison() can reach the workbook.
  const title = names.value + (chart.unit ? ", " + chart.unit : "");
  const cell = (ref: string, text: string) => `<c r="${ref}" t="inlineStr"><is><t>${text}</t></is></c>`;
  const rows = chart.values.map((v,i) => `<row r="${i+2}">${cell("A"+(i+2),categories[i])}<c r="B${i+2}"><v>${v}</v></c></row>`).join("");
  workbook.set("[Content_Types].xml", '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>');
  workbook.set("_rels/.rels", relation("officeDocument","xl/workbook.xml"));
  workbook.set("xl/workbook.xml", `<workbook xmlns="${ns}" xmlns:r="${rels}"><sheets><sheet name="${sheet}" sheetId="1" r:id="rId1"/></sheets></workbook>`);
  workbook.set("xl/_rels/workbook.xml.rels",relation("worksheet","worksheets/sheet1.xml"));
  workbook.set("xl/worksheets/sheet1.xml",`<worksheet xmlns="${ns}"><cols><col min="1" max="2" width="25" customWidth="1"/></cols><sheetData><row r="1">${cell("A1",names.metric)}${cell("B1",title)}</row>${rows}</sheetData></worksheet>`);
  const data = "ppt/embeddings/values" + n + ".xlsx", file = "ppt/charts/chart" + n + ".xml";
  parts.set(data, officeBytes(workbook));
  types.set(data, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  types.set(file, "application/vnd.openxmlformats-officedocument.drawingml.chart+xml");
  parts.set(`ppt/charts/_rels/chart${n}.xml.rels`,relation("package","../embeddings/values"+n+".xlsx"));
  const cache = (values: (string|number)[]) => '<c:ptCount val="2"/>' + values.map((v,i) => `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>`).join("");
  const fill = ["DADADA","FF231D"].map((color, i) => `<c:dPt><c:idx val="${i}"/><c:spPr><a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:ln><a:noFill/></a:ln></c:spPr></c:dPt>`).join("");
  const empty = "<c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>";
  const format = "0" + (chart.values.some(v => !Number.isInteger(v)) ? ".###" : "") + (chart.unit ? " &quot;" + chart.unit + "&quot;" : "");
  parts.set(file, [
    `<c:chartSpace xmlns:c="${drawing}chart" xmlns:a="${drawing}main" xmlns:r="${rels}"><c:lang val="ru-RU"/><c:chart><c:autoTitleDeleted val="1"/><c:plotArea><c:layout/>`,
    '<c:barChart><c:barDir val="bar"/><c:grouping val="clustered"/><c:varyColors val="0"/><c:ser><c:idx val="0"/><c:order val="0"/>',
    `<c:tx><c:v>${title}</c:v></c:tx>${fill}`,
    `<c:cat><c:strRef><c:f>'${sheet}'!$A$2:$A$3</c:f><c:strCache>${cache(categories)}</c:strCache></c:strRef></c:cat>`,
    `<c:val><c:numRef><c:f>'${sheet}'!$B$2:$B$3</c:f><c:numCache><c:formatCode>General</c:formatCode>${cache(chart.values)}</c:numCache></c:numRef></c:val></c:ser>`,
    `<c:dLbls><c:numFmt formatCode="${format}" sourceLinked="0"/><c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="2300" b="1"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:latin typeface="Arial"/></a:defRPr></a:pPr><a:endParaRPr lang="ru-RU"/></a:p></c:txPr><c:dLblPos val="outEnd"/><c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/></c:dLbls>`,
    '<c:gapWidth val="250"/><c:axId val="1"/><c:axId val="2"/></c:barChart>',
    '<c:catAx><c:axId val="1"/><c:scaling><c:orientation val="maxMin"/></c:scaling><c:delete val="1"/><c:axPos val="l"/><c:crossAx val="2"/><c:crosses val="autoZero"/></c:catAx>',
    '<c:valAx><c:axId val="2"/><c:scaling><c:orientation val="minMax"/><c:min val="0"/></c:scaling><c:delete val="1"/><c:axPos val="b"/><c:crossAx val="1"/><c:crosses val="autoZero"/><c:crossBetween val="between"/></c:valAx>',
    `${empty}</c:plotArea><c:plotVisOnly val="1"/></c:chart>${empty}<c:externalData r:id="rId1"><c:autoUpdate val="0"/></c:externalData></c:chartSpace>`,
  ].join(""));
}

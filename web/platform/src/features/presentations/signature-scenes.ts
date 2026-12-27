import { signatureAssets } from "@/i18n/presentation-templates";
import type { DeckSlide } from "./deck-content";
import type { DeckTemplate, TemplatePage } from "./deck-template";
import type { DeckAppearance } from "./deck-appearance";
import { readableInk } from "./presentation-colors";

export const signatureIds = ["motor", "archive", "scent"] as const;
export type SignatureId = typeof signatureIds[number];

export function signatureId(template?: DeckTemplate) {
  return signatureIds.find(id => id === template?.id);
}

// The persisted descriptor holds no URLs, artwork or XML. Scene assets are a fixed local inventory.
const colors = {
  motor: ["#000000", "#ffffff", "#ff231d", "Impact"],
  archive: ["#092846", "#fcecd4", "#fc6030", "Georgia"],
  scent: ["#f5c5b7", "#520317", "#911837", "Times New Roman"],
};

export function signatureTemplate(id: SignatureId): DeckTemplate {
  const [background, ink, accent, font] = colors[id];
  const base: TemplatePage = {
    background, ink, accent, font, art: [], numbered: false, center: false,
    title: { x: 510, y: 840, width: 8900, height: 2100 },
    body: { x: 510, y: 3210, width: 8900, height: 6130 },
  };
  return { id, cover: base, content: base };
}


export type SceneAsset = keyof typeof signatureAssets;
const cutouts = new Set<SceneAsset>(["shell", "chassis", "battery", "compass", "explorer", "bell", "tent", "bottle", "peel", "iris", "amber"]);
export function sceneAssetPath(key: SceneAsset) {
  return "/assets/images/presentations/" + key + (cutouts.has(key) ? ".png" : ".webp");
}

// All positions are in PowerPoint points on a 960 × 540 slide. The HTML renderer scales the same objects.
export type Rect = { x: number; y: number; w: number; h: number };
// Rectangular photo frames use center-crop in both renderers.
const aspects: Partial<Record<SceneAsset, number>> = {
  motor: 1672/941, archive: 1672/941, scent: 1672/941, snow: 831/465,
  carbon: 833/434, air: 832/434, pedestal: 832/465, drop: 830/465, map: 830/464,
};
export function cropPhoto(key: SceneAsset, frame: Rect) {
  const ratio = aspects[key];
  if (!ratio) return;
  const scale = frame.w / frame.h / ratio;
  return { x: Math.round(Math.max(0, 1-scale) * 50000), y: Math.round(Math.max(0, 1-1/scale) * 50000) };
}

export type SceneText = Rect & {
  kind: "text"; text: string; size: number; face: string; ink: string; leading: number;
  bold?: boolean; italic?: boolean; center?: boolean; title?: boolean; step?: number;
};
export type SceneChart = Rect & { kind: "chart"; values: [number, number]; labels: [string, string]; unit: string };
export type Layer = SceneText | SceneChart
  | (Rect & { kind: "illustration" })
  | (Rect & { kind: "panel"; color: string; gradient?: "right" | "up" })
  | (Rect & { kind: "photo"; key: SceneAsset; rotation: number })
  | (Rect & { kind: "oval"; color: string; hollow?: boolean })
  | (Rect & { kind: "line"; color: string; weight: number; up: boolean });
export type Scene = { background: string; layers: Layer[] };

export function sceneIndex(index: number, total: number) {
  return index === 0 ? 0 : index === total - 1 ? 3 : 1 + (index - 1) % 2;
}

function widthAtOne(text: string, face: string, bold?: boolean) {
  const factor = face === "Impact" ? .515 : face === "Times New Roman" ? .49 : face === "Georgia" ? .64 : .54;
  let width = 0;
  for (const c of text) {
    width += /[ .,!«»:1тг]/.test(c) ? .32 : /[ШЩЖЮМФшщжюм]/.test(c) ? .82 :
      /[А-ЯЁA-Z]/.test(c) && face !== "Impact" ? .71 : factor;
  }
  return width * (bold ? 1.07 : 1);
}

// Use the same intentional line breaks in the editor and PowerPoint, including long unbroken words.
export function typeset(value: string, face: string, max: number, w: number, h: number, leading: number, bold?: boolean) {
  const longest = Math.max(...value.split(/\s+/).map(w => widthAtOne(w, face, bold)));
  const limit = Math.max(12, Math.floor(w * .94 / (longest || 1)));
  for (let size = Math.min(max, limit); size >= 4; size--) {
    const lines: string[] = [];
    for (const para of value.split("\n")) {
      let line = "";
      for (const word of para.split(/\s+/)) {
        const next = line ? line + " " + word : word;
        if (widthAtOne(next, face, bold) * size <= w * .97) { line = next; continue; }
        if (line) lines.push(line);
        line = "";
        for (const c of word) {
          if (widthAtOne(line + c, face, bold) * size > w * .97 && line) { lines.push(line); line = ""; }
          line += c;
        }
      }
      lines.push(line);
    }
    if (lines.length * size * leading <= h || size === 4) return { text: lines.join("\n"), size };
  }
  return { text: value, size: 4 };
}

export function comparison(points: string[]) {
  if (points.length !== 2 && points.length !== 3) return;
  const [a, b] = points.map(t => /^(\d{1,9}(?:[.,]\d{1,3})?)\s*([а-яёa-z%₽²³]{0,8})$/iu.exec(t.trim()));
  if (!a || !b || a[2] !== b[2] || (points[2] && !/^[+−-]?\d{1,4}([.,]\d+)?\s*%$/.test(points[2]))) return;
  const x = Number(a[1].replace(",", ".")), y = Number(b[1].replace(",", "."));
  if (x + y === 0) return;
  return { values: [x,y] as [number,number], unit: a[2], labels: [points[0], points[1]] as [string,string] };
}

export function composeScene(id: SignatureId, slide: DeckSlide, index: number, total: number, appearance: DeckAppearance): Scene {
  const page = sceneIndex(index, total);
  const [base, foreground, accent, headline] = colors[id];
  const layers: Layer[] = [];
  const { title, points } = slide;
  const scene: Scene = { background: base, layers };
  const face = appearance.font === "geist" ? headline : appearance.font === "georgia" ? "Georgia" : "Arial";
  const bodyFace = face === "Impact" ? "Arial" : face;
  const short = (limit: number) => points.every(p => p.length <= limit);
  function photo(key: SceneAsset, x = 0, y = 0, w = 960, h = 540, rotation = 0) {
    layers.push({ kind: "photo", key, x, y, w, h, rotation });
  }
  function text(value: string, x: number, y: number, w: number, h: number, max: number, ink: string,
    options: Partial<Pick<SceneText, "step" | "bold" | "italic" | "center" | "leading" | "face" | "title">> = {}) {
    const family = options.face ?? (options.title ? face : bodyFace);
    const leading = options.leading ?? (options.title ? 1.02 : 1.16);
    const fitted = typeset(value, family, max, w, h, leading, options.bold);
    layers.push({ kind: "text", x, y, w, h, ink: appearance.colors.text ?? ink, face: family, leading, ...options, ...fitted });
  }
  function heading(x: number, y: number, w: number, h: number, size: number, ink: string, label = title, italic = false) {
    text(label, x, y, w, h, size, ink, { title: true, bold: id === "archive", italic, leading: id === "motor" ? 1.04 : 1 });
  }
  function line(x: number, y: number, end: number, bottom: number, color: string, weight: number) {
    layers.push({ kind: "line", x, y: Math.min(y, bottom), w: end - x, h: Math.abs(bottom - y), up: bottom < y, weight, color });
  }
  function dot(x: number, y: number, color: string, r = 4) {
    layers.push({ kind: "oval", x: x-r, y: y-r, w: r*2, h: r*2, color });
  }
  function body(x: number, y: number, w: number, h: number, size: number, ink: string) {
    const rows = points.map(p => Math.max(1, Math.ceil(widthAtOne(p, bodyFace) * size / w)));
    const sum = rows.reduce((a,b) => a+b, 0);
    for (const [step, p] of points.entries()) {
      const row = h * rows[step] / sum;
      text(p, x, y, w, row * .92, size, ink, { step });
      y += row;
    }
  }

  const override = appearance.colors.background ?? (appearance.background === "light" ? "#f6f4ef" : appearance.background === "dark" ? "#151b23" : undefined);
  const dense = points.join(" ").length > 320 || title.length > 84;
  if (dense || override) {
    scene.background = override ?? base;
    const ink = readableInk(override) ?? foreground;
    if (!override) photo(id === "motor" ? "carbon" : id === "archive" ? "paper" : "pedestal", 696, 0, 264, 540);
    const width = override ? 875 : 610;
    heading(42, 34, width, 108, 48, ink);
    body(44, 168, width, 339, 25, ink);
    return scene;
  }
  if (page === 0 || page === 3) {
    const cover = page === 0;
    const intro = points.length > 0;
    const compact = points.length < 3 && points.join(" ").length < 85;
    const image = cover ? id : id === "motor" ? "air" : id === "archive" ? "snow" : "drop";
    if (!compact || title.length > 46) {
      // A split treatment keeps longer user content clear of the subject.
      const right = id === "scent" && !cover;
      if (right) scene.background = "#360109";
      photo(image, 493, 0, 467, 540);
      const ink = right ? "#ffeede" : foreground;
      heading(36, 44, 427, intro ? 152 : 430, 62, ink);
      body(38, 218, 418, 286, 24, ink);
      return scene;
    }
    photo(image);
    const label = cover && title.trim().split(/\s+/).length === 2 ? title.trim().replace(/\s+/, "\n") : title;
    if (id === "motor") {
      heading(29, 6, 904, intro ? 145 : 213, cover ? 109 : 67, foreground, cover ? label.toUpperCase() : title);
      body(36, 159, 830, 56, 24, foreground);
    } else if (id === "archive") {
      const ink = cover ? foreground : "#112c49";
      heading(41, cover ? 55 : 39, cover ? 496 : 672, intro ? 156 : 258, cover ? 74 : 79, ink);
      body(44, cover ? 225 : 201, 396, 114, 23, ink);
    } else {
      const ink = cover ? foreground : "#fff3de";
      heading(32, 13, cover ? 449 : 824, intro ? 136 : 231, cover ? 113 : 88, ink, label, !cover);
      body(38, 154, 390, 95, 23, ink);
    }
    return scene;
  }
  if (page === 1 && id === "archive" && points.length === 3 && short(13) && title.length < 33) {
    photo("map");
    photo("compass", 725, 247, 185, 243, 17);
    heading(45, 28, 608, 159, 74, "#19120c");
    const route = [[104,461],[201,364],[285,344],[391,280],[498,250],[547,207],[642,154],[744,88]];
    route.slice(1).forEach(([x,y], i) => line(route[i][0],route[i][1],x,y,"#cf130c",3.3));
    [0,4,7].forEach((n, step) => {
      const [x,y] = route[n];
      dot(x,y,"#c61309",10);
      text(points[step],x+17,y-24,step === 2 ? 181 : 285,51,36,"#211508",{ step, bold:true });
    });
    return scene;
  }
  if (page === 1 && id !== "archive" && points.length === 3 && short(18)) {
    const car = id === "motor";
    const ink = car ? "#0a0a0a" : "#ffeedb";
    if (car) {
      scene.background = "#dddcdc";
      photo("shell",338,34,592,172);
      photo("chassis",338,194,587,245);
      photo("battery",389,400,388,131);
    } else {
      photo("velvet");
      photo("peel",625,18,153,196,10);
      photo("amber",570,389,126,129,10);
      photo("iris",525,135,333,304,-9);
    }
    heading(33, 17, car ? 460 : 588, 97, car ? 60 : 66, ink);
    points.forEach((value, step) => {
      const y = (car ? [169,320,466] : [169,298,462])[step];
      const width = Math.min(car ? 272 : 402, widthAtOne(value, bodyFace, car) * (car ? 30 : 43) + 35);
      text(value,39,y-26,width,58,car ? 30 : 43,ink,{step,bold:car});
      const end = (car ? [389,456,486] : [633,596,605])[step];
      line(52+width,y,end,y,car ? accent : ink,1.8);
      dot(end,y,car ? accent : ink);
    });
    return scene;
  }
  if (page === 2 && id === "scent" && points.length === 2 && short(18)) {
    photo("pedestal");
    photo("bottle",144,194,239,217);
    photo("bottle",489,59,347,315);
    heading(42,28,508,125,82,foreground);
    text(points[0],105,424,317,76,53,foreground,{step:0,center:true});
    text(points[1],464,389,407,88,64,foreground,{step:1,center:true});
    return scene;
  }
  if (id === "motor") {
    const data = comparison(points);
    if (data) {
      photo("carbon");
      heading(34, 18, 660, 89, 61, foreground);
      layers.push({kind:"chart",x:34,y:119,w:467,h:185,...data});
      if (points[2]) text(points[2],29,321,438,189,168,accent,{face,step:2,leading:1.04});
    } else {
      photo(page === 1 ? "air" : "carbon", 521, 0, 439, 540);
      heading(34,36,461,130,54,foreground);
      body(36,188,448,324,26,foreground);
    }
  } else if (id === "archive") {
    if (page === 1) {
      photo("map");
      photo("compass",675,158,236,310,16);
      heading(43,26,598,126,56,"#26190f");
      body(45,174,576,315,28,"#26190f");
    } else {
      photo("paper");
      photo("bell",324,33,226,214,9);
      photo("tent",58,210,444,319,2);
      photo("explorer",29,21,349,264,-6);
      layers.push({kind:"oval",x:262,y:346,w:195,h:101,color:"#ff6326",hollow:true});
      const single = points.length <= 1 && short(16);
      heading(551,single ? 133 : 39,388,single ? 172 : 125,65,foreground);
      if (single && points[0]) text(points[0],564,312,355,85,56,accent,{face:"Courier New",bold:true,step:0});
      else body(563,183,365,327,25,foreground);
    }
  } else {
    if (page === 1) {
      photo("velvet");
      photo("iris",532,55,419,382,-8);
      heading(39,30,472,129,61,"#ffefd8");
      body(42,190,453,315,28,"#ffefd8");
    } else {
      photo("pedestal");
      photo("bottle",558,77,315,286);
      heading(39,27,487,124,62,foreground);
      body(44,177,470,315,27,foreground);
    }
  }
  return scene;
}

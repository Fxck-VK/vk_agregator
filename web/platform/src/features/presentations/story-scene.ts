import type { DeckSlide } from "./deck-content";
import type { DeckAppearance } from "./deck-appearance";
import { readableInk } from "./presentation-colors";
import { comparison, signatureId, typeset, type Rect, type Scene, type SceneText } from "./signature-scenes";

export function directed(slide: DeckSlide, appearance: DeckAppearance) {
  // A manually positioned picture and an imported master retain their exact geometry.
  return Boolean(slide.visual && !slide.imageFrame && (!appearance.template || appearance.template.id));
}

const rhythms = {
  motor: ["parts", "spread", "sequence", "detail", "focus", "parts", "detail", "sequence"],
  archive: ["sequence", "detail", "parts", "spread", "focus", "detail", "sequence", "parts"],
  scent: ["detail", "parts", "spread", "focus", "sequence", "parts", "spread", "detail"],
} as const;

export function composition(slide: DeckSlide, index: number, total: number, appearance: DeckAppearance) {
  if (!index) return "cover";
  if (index === total - 1) return "final";
  if (comparison(slide.points)) return "comparison";
  if (slide.shot) return slide.shot;
  const id = appearance.template?.id;
  const signature = signatureId(appearance.template);
  const rhythm = rhythms[signature ?? "motor"];
  const offset = !id || signature ? 0 : [...id].reduce((n, c) => n + c.charCodeAt(0), 0);
  return rhythm[(index - 1 + offset) % rhythm.length];
}

export function pictureArea(slide: DeckSlide, index: number, total: number, appearance: DeckAppearance): Rect {
  if (appearance.template && !appearance.template.id) {
    const p = (index ? appearance.template.content : appearance.template.cover).picture;
    return p ? { x: p.x * .096, y: p.y * .054, w: p.width * .096, h: p.height * .054 }
      : { x: 509, y: 0, w: 451, h: 540 };
  }
  switch (composition(slide, index, total, appearance)) {
    case "detail": return { x: 0, y: 0, w: 478, h: 540 };
    case "parts": return { x: 415, y: 0, w: 545, h: 540 };
    case "sequence": return { x: 0, y: 0, w: 960, h: 290 };
    case "comparison": return { x: 520, y: 0, w: 440, h: 540 };
    case "focus": return { x: 40, y: 141, w: 373, h: 359 };
    default: return { x: 0, y: 0, w: 960, h: 540 };
  }
}

export function sceneFrame(slide: DeckSlide, index: number, total: number, appearance: DeckAppearance) {
  const box = pictureArea(slide, index, total, appearance);
  return { x: Math.round(box.x / .096), y: Math.round(box.y / .054),
    width: Math.round(box.w / .096), height: Math.round(box.h / .054) };
}

export function composeStory(slide: DeckSlide, index: number, total: number, appearance: DeckAppearance): Scene {
  const kind = composition(slide, index, total, appearance);
  const template = appearance.template;
  const theme = index === 0 || kind === "final" ? template?.cover : template?.content;
  const signature = signatureId(template);
  const isLight = signature === "motor" && ["parts", "sequence"].includes(kind);
  const base = isLight ? "#f0efed" : theme?.background ?? (index % 2 ? "#efece4" : "#101c2a");
  const background = appearance.colors.background ?? (appearance.background === "light" ? "#f6f4ef" :
    appearance.background === "dark" ? "#151b23" : base);
  const ink = appearance.colors.text ?? (theme && background === theme.background ? theme.ink : readableInk(background)) ?? "#ffffff";
  const accent = theme?.accent ?? (index % 2 ? "#bc361b" : "#fa714b");
  const face = appearance.font === "geist" ? theme?.font ?? "Arial" : appearance.font === "georgia" ? "Georgia" : "Arial";
  const bodyFace = signature === "archive" || signature === "scent" ? "Georgia" : "Arial";
  const scene: Scene = { background, layers: [] };
  const add = scene.layers.push.bind(scene.layers);
  const photo = pictureArea(slide, index, total, appearance);
  const num = (i: number) => String(i + 1).padStart(2, "0");
  function label(value: string, x: number, y: number, w: number, h: number, max: number,
    options: Partial<Pick<SceneText, "bold" | "italic" | "center" | "title" | "step" | "ink" | "face">> = {}) {
    const family = options.face ?? (options.title ? face : bodyFace);
    const leading = options.title ? 1.04 : 1.16;
    const fitted = typeset(value, family, max, w * (family === "Impact" ? .92 : .95), h * .97, leading, options.bold);
    add({ kind: "text", x, y, w, h, face: family, ink, leading, ...options, ...fitted });
  }
  function title(x: number, y: number, w: number, h: number, size: number) {
    label(slide.title, x, y, w, h, size, { title: true, bold: signature !== "scent" && face !== "Impact", italic: signature === "scent" && kind === "final" });
  }
  const rule = (x: number, y: number, w: number, color = accent, weight = 2) =>
    add({ kind: "line", x, y, w, h: 0, weight, color, up: false });
  function stack(x: number, y: number, w: number, h: number, size: number, numbered = false) {
    const row = h / slide.points.length;
    slide.points.forEach((value, step) => {
      const top = y + step * row;
      if (numbered) {
        rule(x, top - 8, w, accent, 1);
        label(num(step), x, top, 42, 31, 19, { bold: true, step });
      }
      const inset = numbered ? 50 : 0;
      label(value, x + inset, top, w - inset, row * .86, size, { step });
    });
  }
  const full = photo.h === 540 && photo.w === 960;
  if (slide.image) {
    add({ kind: "illustration", ...photo });
    if (full || kind === "sequence") add({ kind: "panel", ...photo, color: background,
      gradient: kind === "spread" || kind === "sequence" ? "up" : "right" });
  } else {
    // A native typographic plate while the user is deciding whether to order art.
    const tx = full || kind === "sequence" ? 578 : photo.x;
    const tw = full || kind === "sequence" ? 364 : photo.w;
    const ty = kind === "spread" ? 0 : photo.y;
    const th = kind === "spread" ? 265 : photo.h;
    const r = Math.min(tw, th) * .42;
    const cx = tx + tw / 2, cy = ty + th / 2;
    add({ kind: "oval", hollow: true, x: cx-r, y: cy-r, w: r*2, h: r*2, color: accent });
    label(num(index), tx, cy-r*.65, tw, r*1.35, r*1.15, { center: true, bold: true, face });
    rule(tx + 14, cy + r * .8, tw - 28, accent, 2);
  }
  if (kind === "cover" || kind === "final") {
    rule(41, 54, 74, accent, 6);
    title(38, 89, 522, 231, index ? 70 : 83);
    stack(42, 346, 489, 164, 25);
  } else if (kind === "parts") {
    title(32, 24, 361, 125, 48);
    const row = 350 / slide.points.length;
    slide.points.forEach((p, step) => {
      const top = 168 + step * row;
      label(p, 34, top, 334, row * .86, 27, { step, bold: true });
      const y = top + row * .21;
      const end = 490 + (step % 2) * 55;
      rule(378, y, end - 378);
      add({ kind: "oval", color: accent, x: end - 6, y: y - 6, w: 12, h: 12 });
    });
  } else if (kind === "spread" || kind === "sequence") {
    const sequence = kind === "sequence";
    title(38, sequence ? 160 : 268, sequence && !slide.image ? 315 : 885, 106, 52);
    const col = 886 / slide.points.length;
    const top = sequence ? 318 : 391;
    rule(39, top, 880);
    slide.points.forEach((p, step) => {
      const x = 39 + col * step;
      add({ kind: "oval", color: accent, x: x-5, y: top-5, w: 10, h: 10 });
      label(p, x, top + 20, col - 24, 496 - top, 25, { step });
    });
  } else if (kind === "comparison") {
    title(37, 28, 453, 121, 51);
    add({ kind: "panel", x: 35, y: 167, w: 451, h: 183, color: "#16191e" });
    add({ kind: "chart", x: 47, y: 182, w: 422, h: 153, ...comparison(slide.points)! });
    if (slide.points[2]) label(slide.points[2], 37, 368, 444, 142, 106, { bold: true, step: 2 });
  } else if (kind === "detail") {
    rule(521, 44, 75, accent, 5);
    title(520, 74, 408, 159, 56);
    stack(523, 259, 390, 249, 24, true);
  } else {
    title(39, 24, 880, 97, 57);
    stack(455, 157, 462, 339, 30, true);
  }
  return scene;
}

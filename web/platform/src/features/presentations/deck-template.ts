import { z } from "zod";
import type { DeckSlide } from "./deck-content";
import type { DeckAppearance } from "./deck-appearance";
import { readableInk } from "./presentation-colors";
import { defaultSlideImageFrame, isSlideImageFrame } from "./slide-image-frame";

const color = z.string().regex(/^#[0-9a-f]{6}$/i);
const length = z.number().int().min(1).max(20000);
const offset = z.number().int().min(-10000).max(10000);
const frame = z.object({ x: offset, y: offset, width: length, height: length });
const slot = frame.refine(isSlideImageFrame);
const art = frame.extend({
  color, opacity: z.number().min(0).max(1),
  shape: z.enum(["rect", "roundRect", "ellipse"]),
});
const page = z.object({
  background: color, ink: color, accent: color,
  font: z.string().regex(/^[\p{L}\d ._-]{1,60}$/u),
  title: slot, body: slot, picture: slot.optional(),
  center: z.boolean(), numbered: z.boolean(),
  art: z.array(art).max(48),
});

// Browser storage and imported files share the same finite, data-only format.
export const templateSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,40}$/).optional(),
  attribution: z.literal("slideforge").optional(),
  cover: page, content: page,
});
export type DeckTemplate = z.infer<typeof templateSchema>;
export type TemplatePage = DeckTemplate["cover"];
export type TemplateBox = TemplatePage["title"];

function fit(lines: string[], box: TemplateBox, max: number) {
  // Estimate lines in the 960 × 540 pt export canvas, reserving room for wrapping.
  for (let size = max; size > 7; size--) {
    const cols = Math.max(1, Math.floor(box.width * .096 / (size * .59)));
    let rows = 0;
    for (const text of lines) {
      let used = 0;
      rows++;
      for (const word of text.split(/\s+/)) {
        if (used && used + word.length + 1 > cols) { rows++; used = 0; }
        used += word.length + Number(used > 0);
        while (used > cols) { rows++; used -= cols; }
      }
    }
    if (rows * size * 1.24 <= box.height * .054) return size;
  }
  return 7;
}

export function templateLayout(page: TemplatePage, appearance: DeckAppearance, slide: DeckSlide, cover: boolean, photo: boolean) {
  const override = appearance.colors.background ?? (appearance.background === "light" ? "#f6f4ef" : appearance.background === "dark" ? "#151b23" : undefined);
  const background = override ?? page.background;
  const ink = appearance.colors.text ?? readableInk(override) ?? page.ink;
  const font = appearance.font === "geist" ? page.font : appearance.font === "georgia" ? "Georgia" : "Arial";
  let { title, body, center } = page;
  const picture = slide.imageFrame ?? page.picture ?? defaultSlideImageFrame;
  if (photo) {
    // Preserve user placement and keep the two text boxes together on the free side.
    const left = picture.x;
    const right = 10000 - picture.x - picture.width;
    const side = Math.max(left, right);
    const x = left >= right ? 500 : 10500 - right;
    const width = side - 1000;
    if (width >= 1800) {
      title = { x, y: 1200, width, height: 2800 };
      body = { x, y: 4200, width, height: 4900 };
    } else {
      const top = picture.y, bottom = 10000 - picture.y - picture.height;
      const y = top >= bottom ? 200 : 10200 - bottom;
      const height = Math.max(1000, Math.max(top, bottom) - 400);
      title = { x: 550, y, width: 8900, height: Math.round(height * .4) };
      body = { x: 550, y: y + title.height, width: 8900, height: height - title.height };
      if (height === 1000) { title = page.title; body = page.body; }
    }
    center = false;
  }
  const lines = slide.points.map((text, i) => slide.points.length < 2 ? text :
    (page.numbered ? String(i + 1).padStart(2, "0") + "    " : "•  ") + text);
  const stripe = page.art.find(a => a.x === 0 && a.height >= 9900 && a.width >= 3000 && a.width <= title.x);
  const marker = cover && stripe && !photo ? {
    x: 300, y: 3350, width: stripe.width - 600, height: 3300, ink: readableInk(stripe.color)!,
  } : undefined;
  const rows = page.art.filter(a => a.shape === "roundRect" && a.width >= 7000 && a.height < 1300);
  const useRows = lines.length > 0 && !override && !photo && rows.length >= lines.length && rows.length > 1 &&
    rows[1].y - rows[0].y >= 850 && rows.every((r, i) => r.y >= title.y + title.height && r.y + r.height <= 10000 &&
      r.x >= 0 && r.x + r.width <= 10000 && r.height >= 650 && r.x === rows[0].x && r.width === rows[0].width &&
      Math.abs(r.y - rows[0].y - i * (rows[1].y - rows[0].y)) < 30) &&
    lines.every(t => t.length < 54);
  const art = page.art.filter(item => {
    if (photo) return item.width < 1200 || item.height < 500;
    if (rows.includes(item)) return useRows && rows.indexOf(item) < lines.length;
    return true;
  });
  const spacing = useRows ? (rows[1].y - rows[0].y) * .054 : undefined;
  if (useRows) body = { x: rows[0].x + 250, y: rows[0].y + 195, width: rows[0].width - 500, height: 9800 - rows[0].y };
  return {
    background, ink, font, center, title, body, lines, picture, marker, art, spacing,
    titleSize: fit([slide.title], title, cover ? 46 : 36),
    bodySize: fit(lines, body, cover ? 23 : 21),
  };
}

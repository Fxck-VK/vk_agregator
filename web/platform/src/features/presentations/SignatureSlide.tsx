import NextImage from "next/image";
import type { DeckSlide } from "./deck-content";
import type { DeckAppearance } from "./deck-appearance";
import { composeScene, cropPhoto, sceneAssetPath, type SignatureId } from "./signature-scenes";
import { composeStory } from "./story-scene";
import styles from "./DeckResult.module.css";

const size = (points: number) => points / 9.6 + "cqw";

export function SignatureSlide({ id, slide, index, total, appearance, revealed, heading, thumbnail }: {
  id?: SignatureId; slide: DeckSlide; index: number; total: number; appearance: DeckAppearance;
  revealed?: number; heading: "h2" | "h3" | "span"; thumbnail: boolean;
}) {
  const view = id ? composeScene(id, slide, index, total, appearance) : composeStory(slide, index, total, appearance);
  const Root = thumbnail ? "span" : "article";
  return <Root className={styles.sheet} data-template={id ?? "story"} style={{
    display: "block", width: "100%", padding: 0, background: view.background, textAlign: "left",
  }}>
    {view.layers.map((item, i) => {
      const box = { position: "absolute", left: size(item.x), top: size(item.y), width: size(item.w), height: size(item.h) } as const;
      if (item.kind === "illustration") return <span key={i} style={box} data-layer="picture">
        <NextImage src={slide.image!} alt="" fill unoptimized style={{ objectFit: "cover" }} />
      </span>;
      if (item.kind === "panel") return <span aria-hidden="true" key={i} style={{ ...box,
        background: item.gradient ? "linear-gradient(to " + (item.gradient === "up" ? "top" : "right") + ", " + item.color + " 0%, " + item.color + "ef 42%, " + item.color + "00 83%)" : item.color,
      }} />;
      if (item.kind === "text") {
        const Tag = item.title ? heading : "span";
        const visible = revealed === undefined || item.step === undefined ? undefined : item.step < revealed;
        const serif = item.face === "Georgia" || item.face === "Times New Roman";
        return <Tag key={i} data-layer={item.title ? "title" : "copy"} aria-label={item.title && !thumbnail ? slide.title : undefined}
          data-reveal={visible} aria-hidden={visible === false || undefined} style={{
            ...box, animationDelay: item.step === undefined ? undefined : (400 + item.step * 210) + "ms", margin: 0, whiteSpace: "pre", color: item.ink, fontSize: size(item.size), lineHeight: item.leading,
            fontFamily: '"' + item.face + '", ' + (serif ? "serif" : "sans-serif"),
            fontWeight: item.face !== "Impact" && item.bold ? 700 : 400, fontStyle: item.italic ? "italic" : "normal",
            textAlign: item.center ? "center" : "left", letterSpacing: "normal",
          }}>{item.text}</Tag>;
      }
      if (item.kind === "photo") return <span key={i} style={{ ...box, transform: "rotate(" + item.rotation + "deg)" }}>
        <NextImage src={sceneAssetPath(item.key)} alt="" fill unoptimized style={{ objectFit: cropPhoto(item.key, item) ? "cover" : "fill" }} />
      </span>;
      if (item.kind === "line") {
        const angle = Math.atan2(item.up ? -item.h : item.h, item.w);
        return <span key={i} data-layer="line" aria-hidden="true" style={{
          ...box, top: size(item.up ? item.y + item.h : item.y), width: size(Math.hypot(item.w, item.h)),
          height: size(item.weight), transformOrigin: "0 50%", backgroundColor: item.color,
          transform: "translateY(-50%) rotate(" + angle + "rad)",
        }} />;
      }
      if (item.kind === "oval") return <span key={i} aria-hidden="true" style={{
        ...box, borderRadius: "50%", backgroundColor: item.hollow ? undefined : item.color,
        border: item.hollow ? size(4) + " solid " + item.color : undefined,
      }} />;
      return <span key={i} style={{ ...box, display: "grid", gridTemplateRows: "1fr 1fr", padding: size(9) }}>
        {item.values.map((value, row) => <span key={row} style={{ display: "flex", alignItems: "center",
          gap: size(7), color: "#fff", font: "bold " + size(23) + " Arial", whiteSpace: "nowrap" }}>
          <span style={{ width: value / Math.max(...item.values) * 82 + "%", height: size(23),
            background: row ? "#ff231d" : "#dadada" }} />{item.labels[row]}
        </span>)}
      </span>;
    })}
  </Root>;
}

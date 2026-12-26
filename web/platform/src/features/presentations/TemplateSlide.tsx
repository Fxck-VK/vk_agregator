import NextImage from "next/image";
import type { DeckSlide } from "./deck-content";
import type { DeckAppearance } from "./deck-appearance";
import { templateLayout, type TemplateBox, type TemplatePage } from "./deck-template";
import { signatureId } from "./signature-scenes";
import { SignatureSlide } from "./SignatureSlide";
import styles from "./DeckResult.module.css";

function position(box: TemplateBox) {
  return { left: box.x / 100 + "%", top: box.y / 100 + "%", width: box.width / 100 + "%", height: box.height / 100 + "%" };
}

export function TemplateSlide({ page, slide, cover, index = cover ? 0 : 1, total = 4, appearance, revealed, choosingImage, heading: Heading = "h3", thumbnail = false }: {
  page: TemplatePage; slide: DeckSlide; cover: boolean; appearance: DeckAppearance;
  index?: number; total?: number; revealed?: number; choosingImage?: boolean; heading?: "h2" | "h3" | "span"; thumbnail?: boolean;
}) {
  const id = signatureId(appearance.template);
  if (id && !slide.image && !choosingImage) return <SignatureSlide id={id} slide={slide} index={index} total={total}
    appearance={appearance} revealed={revealed} heading={Heading} thumbnail={thumbnail} />;
  const view = templateLayout(page, appearance, slide, cover, !!(slide.image || choosingImage));
  const Root = thumbnail ? "span" : "article";
  const family = view.font === "Georgia" ? "serif" : view.font === "Consolas" ? "monospace" : "sans-serif";
  return <Root className={styles.sheet} data-template="" style={{
    display: "block", width: "100%", padding: 0, background: view.background, color: view.ink,
    fontFamily: '"' + view.font + '", ' + family, textAlign: view.center ? "center" : "left",
  }}>
    {view.art.map((shape, i) => <span key={i} aria-hidden="true" style={{
      ...position(shape), position: "absolute", backgroundColor: shape.color, opacity: shape.opacity,
      borderRadius: shape.shape === "ellipse" ? "50%" : shape.shape === "roundRect" ? "1cqw" : 0,
    }} />)}
    {slide.image && !choosingImage && <span style={{ ...position(view.picture), position: "absolute" }}>
      <NextImage src={slide.image} fill unoptimized alt="" style={{ objectFit: "cover" }} />
    </span>}
    {view.marker && <span aria-hidden="true" style={{ ...position(view.marker), position: "absolute",
      color: view.marker.ink, fontSize: "13cqw", fontWeight: 700, textAlign: "center", lineHeight: 1.15 }}>01</span>}
    <Heading style={{ ...position(view.title), position: "absolute", font: "inherit", color: "inherit", margin: 0,
      fontWeight: 700, fontSize: view.titleSize / 9.6 + "cqw", lineHeight: 1.12, overflowWrap: "anywhere", textAlign: "inherit" }}>
      {slide.title}
    </Heading>
    <span style={{ ...position(view.body), position: "absolute", fontSize: view.bodySize / 9.6 + "cqw",
      lineHeight: 1.22, overflowWrap: "anywhere", whiteSpace: "pre-wrap", overflow: thumbnail ? "hidden" : "auto" }}>
      {view.lines.map((line, i) => <span key={i} style={{ display: "block", minHeight: view.spacing ? view.spacing / 9.6 + "cqw" : undefined }}
        data-reveal={revealed === undefined ? undefined : i < revealed} aria-hidden={revealed !== undefined && i >= revealed || undefined}>{line}</span>)}
    </span>
  </Root>;
}

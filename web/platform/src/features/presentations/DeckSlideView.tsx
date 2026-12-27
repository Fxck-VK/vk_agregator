import NextImage from "next/image";
import { HomePicture } from "@/features/landing-variants/third/HomeMedia";
import { presentationDeckCopy, type PresentationStyle } from "@/i18n/presentation-deck";
import { type DeckAppearance, resolveDeckAppearance } from "./deck-appearance";
import type { DeckSlide } from "./deck-content";
import { slideImageFrameCSS } from "./slide-image-frame";
import styles from "./DeckResult.module.css";
import { directed } from "./story-scene";
import { SignatureSlide } from "./SignatureSlide";
import { TemplateSlide } from "./TemplateSlide";

export function slideNumber(index: number) {
  return String(index + 1).padStart(2, "0");
}

export function DeckSlideView({ slide, index, total, style, appearance, revealed, choosingImage = false, heading: Heading = "h3" }: {
  slide: DeckSlide; index: number; total: number; style: PresentationStyle; appearance: DeckAppearance; revealed?: number; choosingImage?: boolean; heading?: "h2" | "h3";
}) {
  const cover = index === 0;
  if (!choosingImage && directed(slide, appearance)) return <SignatureSlide slide={slide} index={index} total={total}
    appearance={appearance} revealed={revealed} heading={Heading} thumbnail={false} />;
  if (appearance.template) return <TemplateSlide page={cover ? appearance.template.cover : appearance.template.content}
    slide={slide} index={index} total={total} cover={cover} appearance={appearance} revealed={revealed} choosingImage={choosingImage} heading={Heading} />;
  const photo = cover || Boolean(slide.image);
  const frame = slide.imageFrame;
  const { background, text, fontFamily } = resolveDeckAppearance(appearance, style, cover);
  const textLength = slide.title.length + slide.points.reduce((length, point) => length + point.length, 0);
  const split = photo || choosingImage;
  const dense = textLength > (split ? 220 : 450) || slide.title.length > 90;
  return (
    <article className={styles.sheet} data-cover={cover} data-photo={split} data-style={style} data-dense={dense}
      style={{ backgroundColor: background, color: text, fontFamily }}>
      {photo && !choosingImage && (
        <div className={styles.slidePhoto} data-custom-frame={frame ? true : undefined} style={frame ? slideImageFrameCSS(frame) : undefined}>
          {slide.image
            ? <NextImage src={slide.image} fill unoptimized alt="" />
            : <HomePicture photo="workflowStart" original sizes="(max-width: 680px) 40vw, 460px" />}
        </div>
      )}
      <div className={styles.slideContent}>
        <span className={styles.folio}>{style} · {slideNumber(index)} / {slideNumber(total - 1)}</span>
        <Heading className={styles.slideHeading}>{slide.title || presentationDeckCopy.result.titleLabel}</Heading>
        {slide.points.length > 0 && <ul>{slide.points.map((point, i) => {
          const visible = revealed === undefined ? undefined : i < revealed;
          return <li key={i} data-reveal={visible} aria-hidden={visible === false || undefined}>{point}</li>;
        })}</ul>}
      </div>
    </article>
  );
}

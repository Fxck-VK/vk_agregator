import { homePhotoSource } from "@/features/landing-variants/third/photos";
import type { PresentationStyle } from "@/i18n/presentation-deck";
import type { DeckAppearance } from "./deck-appearance";
import { downloadFile, type DeckSlide } from "./deck-content";
import { powerpoint } from "./deck-powerpoint";
import { renderSlideImage, slideImageBytes } from "./slide-image";

export async function downloadDeck(slides: readonly DeckSlide[], style: PresentationStyle, appearance: DeckAppearance) {
  const images = slides.map(slide => slide.image ? slideImageBytes(slide.image) : undefined);
  if (!images[0]) {
    const cover = await renderSlideImage(homePhotoSource("workflowStart")).catch(() => undefined);
    if (cover) images[0] = new Uint8Array(await cover.arrayBuffer());
  }
  downloadFile(powerpoint(slides, style, images, appearance), "epifera-slides.pptx");
  return Boolean(images[0]);
}

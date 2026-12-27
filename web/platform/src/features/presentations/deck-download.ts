import { homePhotoSource } from "@/features/landing-variants/third/photos";
import type { PresentationStyle } from "@/i18n/presentation-deck";
import type { DeckAppearance } from "./deck-appearance";
import { downloadFile, type DeckSlide } from "./deck-content";
import { composeScene, sceneAssetPath, signatureId, type SceneAsset } from "./signature-scenes";
import { directed } from "./story-scene";
import { powerpoint } from "./deck-powerpoint";
import { renderSlideImage, slideImageBytes } from "./slide-image";

async function artwork(key: SceneAsset) {
  const url = sceneAssetPath(key);
  // PNGs keep their alpha. Convert WebP photography at native resolution for older PowerPoint versions.
  if (url.endsWith(".png")) {
    const response = await fetch(url);
    if (!response.ok || !response.headers.get("content-type")?.startsWith("image/png")) throw Error("Presentation image unavailable");
    return new Uint8Array(await response.arrayBuffer());
  }
  const image = new Image();
  image.src = url;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const context = canvas.getContext("2d");
  if (!context) throw Error("Presentation image unavailable");
  context.drawImage(image, 0, 0);
  const jpeg = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/jpeg", .95));
  if (!jpeg) throw Error("Presentation image unavailable");
  return new Uint8Array(await jpeg.arrayBuffer());
}

export async function downloadDeck(slides: readonly DeckSlide[], style: PresentationStyle, appearance: DeckAppearance, filename = "epifera-slides.pptx") {
  const signature = signatureId(appearance.template);
  const keys = new Set<SceneAsset>();
  if (signature) slides.forEach((slide, i) => {
    if (slide.image || directed(slide, appearance)) return;
    for (const layer of composeScene(signature, slide, i, slides.length, appearance).layers) {
      if (layer.kind === "photo") keys.add(layer.key);
    }
  });
  const media = new Map(await Promise.all(Array.from(keys, async key => [key, await artwork(key)] as const)));
  const images = slides.map(slide => slide.image ? slideImageBytes(slide.image) : undefined);
  if (!images[0] && !appearance.template && !slides[0]?.visual) {
    const cover = await renderSlideImage(homePhotoSource("workflowStart")).catch(() => undefined);
    if (cover) images[0] = new Uint8Array(await cover.arrayBuffer());
  }
  downloadFile(powerpoint(slides, style, images, appearance, media), filename);
  return Boolean(images[0] || appearance.template || slides[0]?.visual);
}

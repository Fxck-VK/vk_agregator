"use client";

import type { CSSProperties, ReactNode } from "react";
import { MediaState } from "@/components/ui/AsyncState/AsyncState";
import { useMessages } from "@/i18n/LocaleProvider";
import styles from "./ImageGenerationGrid.module.css";

export type PendingImagePreview = { count: number; aspectRatio: string };
export const imageFanLimit = 3;

export function imageAspectRatio(value: string) {
  const parts = /^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/.exec(value);
  const ratio = parts ? Number(parts[1]) / Number(parts[2]) : 1;
  return Number.isFinite(ratio) && ratio > 0 ? ratio : 1;
}

export function ImageGenerationGrid({ count, aspectRatio = "1:1", children, fan = false, onOpenMore }: Readonly<{
  count: number; aspectRatio?: string; children: ReactNode; fan?: boolean;
  onOpenMore?: (trigger: HTMLButtonElement) => void;
}>) {
  const msg = useMessages();
  const remaining = fan ? count - imageFanLimit : 0;
  return <div className={styles.grid} data-ui="image-generation-grid" data-count={count}
    data-layout={fan && count > 1 ? "fan" : undefined}
    style={{ "--generation-aspect-ratio": imageAspectRatio(aspectRatio) } as CSSProperties}>
    {children}
    {remaining > 0 && (onOpenMore ? (
      <button type="button" className={styles.more}
        aria-label={msg("conversationImageGallery.morePhotos", { value1: remaining })}
        onClick={event => onOpenMore(event.currentTarget)}
      >+{remaining}</button>
    ) : <span className={styles.more}>+{remaining}</span>)}
  </div>;
}

export function ImageGenerationPlaceholders({ count, aspectRatio, fan = false }: Readonly<PendingImagePreview & { fan?: boolean }>) {
  const msg = useMessages();
  const slots = fan ? Math.min(count, imageFanLimit) : count;
  return <ImageGenerationGrid count={count} aspectRatio={aspectRatio} fan={fan}>
    {Array.from({ length: slots }, (_, index) => <div className={styles.placeholder} key={index}>
      <MediaState label={msg("imageGeneration.pendingImage", { value1: index + 1, value2: count })} />
    </div>)}
  </ImageGenerationGrid>;
}

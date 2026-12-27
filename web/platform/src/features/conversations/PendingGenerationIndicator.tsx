"use client";

import { AssistantTypingIndicator } from "@/components/chat/AssistantTypingIndicator/AssistantTypingIndicator";
import { ImageGenerationPlaceholders, type PendingImagePreview } from "@/features/image-generation/ImageGenerationGrid/ImageGenerationGrid";
import { useDictionary } from "@/i18n/LocaleProvider";

export function PendingGenerationIndicator({ image, thinking = false }: Readonly<{ image?: PendingImagePreview; thinking?: boolean }>) {
  const t = useDictionary();
  return image ? <ImageGenerationPlaceholders {...image} fan /> : <AssistantTypingIndicator
    label={t.conversations.composerAwaitingResponse}
    text={thinking ? t.conversations.firstAnswerThinking : undefined}
  />;
}

"use client";

import { useCallback, useMemo } from "react";
import { useAudioEditorModelSelection } from "@/features/models/WorkspaceModelSelection/WorkspaceModelSelection";
import { ModelSelector, type ModelSelectorModel } from "@/features/models/WorkspaceModelSelector/ModelSelector";
import { useMessages } from "@/i18n/LocaleProvider";
import type { MusicModelID, MusicWorkspaceModel } from "./MusicWorkspace";

export function MusicModelSelector({ models, selectedModelId, disabled, onSelect }: {
  models: readonly MusicWorkspaceModel[];
  selectedModelId: MusicModelID;
  disabled: boolean;
  onSelect: (id: MusicModelID) => void;
}) {
  const msg = useMessages();
  const choices = useMemo<ModelSelectorModel[]>(() => models.map(model => ({
    id: model.id,
    name: model.name,
    category: "audio",
    categories: ["video-audio"],
    description: [model.description, model.statusReason].filter(Boolean).join(" "),
    disabled: !model.enabled || model.availability !== "available",
  })), [models]);
  const selectModel = useCallback((id: string) => {
    const model = models.find(item => item.id === id);
    if (model?.enabled && model.availability === "available" && !disabled) onSelect(model.id);
  }, [disabled, models, onSelect]);
  useAudioEditorModelSelection({ pathname: "/app/music", models: choices, selectedModelId, selectModel, disabled });

  return <ModelSelector
    categoryModelIds={{ popular: [], audio: choices.map(model => model.id) }}
    dialogLabel={msg("music.studio.modelAria")}
    disabled={disabled || choices.length === 0}
    models={choices}
    onSelect={choice => selectModel(choice.id)}
    renderInPortal
    scaleWithRootFont
    selectedModelId={selectedModelId}
    triggerAriaLabel={() => msg("music.studio.modelAria")}
    variant="composer"
  />;
}

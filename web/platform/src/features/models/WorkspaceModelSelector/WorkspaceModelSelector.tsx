"use client";

import { useDictionary } from "@/i18n/LocaleProvider";
import { usePathname, useRouter, useSearchParams } from "@/i18n/navigation";
import { useState } from "react";

import { useGenerationCatalog } from "../GenerationCatalogProvider";
import { modelWorkspaceHref } from "../ModelCard/model-card-content";
import { resolveNewChatModel } from "../resolve-new-chat-model";
import { RetryAction } from "@/components/ui/AsyncState/RetryAction";
import { presentationChatOption } from "@/features/presentations/presentation-chat-option";
import { presentationChatModelId, presentationChatPath, presentationWorkspacePath } from "@/features/presentations/route";
import { useReleaseView } from "@/features/release/ReleaseViewProvider";

import { useWorkspaceModelSelection } from "../WorkspaceModelSelection/WorkspaceModelSelection";
import {
  ModelSelector,
  type ModelSelectorModel,
} from "./ModelSelector";

export function WorkspaceModelSelector() {
  const t = useDictionary();
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const release = useReleaseView();
  const requestedModelId = searchParams.get("model");
  const workspaceSelection = useWorkspaceModelSelection();
  const imageEditor = pathname === "/app/image" ? workspaceSelection?.imageEditorSelection : null;
  const registeredAudioEditor = workspaceSelection?.audioEditorSelection;
  const audioEditor = registeredAudioEditor?.pathname === pathname ? registeredAudioEditor : null;
  const conversationModel = workspaceSelection?.conversationModel;
  const conversationModelId = conversationModel && pathname === `/app/chat/${conversationModel.conversationId}`
    ? conversationModel.modelId
    : null;
  const workspaceSelectedModelId = workspaceSelection?.selectedModelId ?? null;
  const setWorkspaceModelId = workspaceSelection?.setSelectedModelId;
  const { catalog, status, failed, retry, enabled } = useGenerationCatalog();
  const newChatModelId = pathname === "/app/chats" ? resolveNewChatModel(catalog, requestedModelId)?.id : undefined;
  const catalogModels = catalog?.items ?? [];
  const localAudioModels = new Map(audioEditor?.models.map(model => [model.id, model]));
  const models = imageEditor?.models ?? (audioEditor ? [
    ...catalogModels,
    ...audioEditor.models.filter(model => !catalogModels.some(option => option.id === model.id)),
  ].map(model => {
    const localModel = localAudioModels.get(model.id);
    return localModel ? { ...model, name: localModel.name, disabled: audioEditor.disabled || localModel.disabled } : model;
  }) : catalogModels);
  const [selectedModelId, setSelectedModelId] = useState("");

  const presentationAvailable = !imageEditor && release.allowsPath(presentationWorkspacePath);
  const presentationSelected = presentationAvailable && (conversationModelId === presentationChatModelId
    || (pathname === "/app/chats" && requestedModelId === presentationChatModelId));
  const activeSelectedModelId = presentationSelected ? presentationChatModelId
    : [imageEditor?.selectedModelId, audioEditor?.selectedModelId, conversationModelId, newChatModelId, requestedModelId, workspaceSelectedModelId, selectedModelId]
      .find((id) => models.some((model) => model.id === id)) ?? models[0]?.id ?? "";

  const selectModel = (model: ModelSelectorModel) => {
    if (model.id === presentationChatModelId) {
      router.push(presentationChatPath);
      return;
    }
    if (imageEditor) {
      imageEditor.selectModel(model.id);
      return;
    }
    if (audioEditor && localAudioModels.has(model.id)) {
      audioEditor.selectModel(model.id);
      return;
    }
    setSelectedModelId(model.id);
    if (model.category === "images") setWorkspaceModelId?.(model.id);
    router.push(modelWorkspaceHref(model));
  };

  if (enabled === false) return null;

  return (
    <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)", minWidth: 0 }}>
      <ModelSelector
        additionalOption={presentationAvailable ? presentationChatOption : undefined}
        dialogId="workspace-model-selector-dialog"
        categoryErrors={imageEditor ? undefined : catalog?.categoryErrors}
        disabled={imageEditor?.disabled}
        models={models}
        onSelect={selectModel}
        selectedModelId={activeSelectedModelId}
        status={imageEditor?.status ?? (audioEditor ? "ready" : status)}
        triggerAriaLabel={(name) => t.modelSelector.triggerLabel(name)}
      />
      {failed && !imageEditor ? <RetryAction iconOnly label={`${t.modelsCatalog.loadFailure} ${t.files.retry}`} onClick={retry} /> : null}
    </div>
  );
}

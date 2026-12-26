"use client";

import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ModelSelectorModel, ModelSelectorStatus } from "../WorkspaceModelSelector/ModelSelector";

export type ImageEditorModelSelection = {
  models: readonly ModelSelectorModel[];
  selectedModelId: string;
  disabled: boolean;
  status: ModelSelectorStatus;
  selectModel: (modelId: string) => void;
};

type AudioEditorModelSelection = Pick<ImageEditorModelSelection, "models" | "selectedModelId" | "selectModel"> & {
  pathname: "/app/music" | "/app/speech";
  disabled: boolean;
};

type WorkspaceModelSelection = {
  conversationModel: { conversationId: string; modelId: string } | null;
  selectedModelId: string | null;
  imageEditorSelection: ImageEditorModelSelection | null;
  audioEditorSelection: AudioEditorModelSelection | null;
  setAudioEditorSelection: (selection: AudioEditorModelSelection | null) => void;
  setImageEditorSelection: (selection: ImageEditorModelSelection | null) => void;
  setConversationModel: (conversationId: string, modelId: string | null) => void;
  setSelectedModelId: (modelId: string) => void;
};

const WorkspaceModelSelectionContext = createContext<WorkspaceModelSelection | null>(null);

export function WorkspaceModelSelectionProvider({ children }: Readonly<{ children: ReactNode }>) {
  const [conversationModel, setConversationModelState] = useState<WorkspaceModelSelection["conversationModel"]>(null);
  const [selectedModelId, setSelectedModelIdState] = useState<string | null>(null);
  const [imageEditorSelection, setImageEditorSelection] = useState<ImageEditorModelSelection | null>(null);
  const [audioEditorSelection, setAudioEditorSelection] = useState<AudioEditorModelSelection | null>(null);
  const setConversationModel = useCallback((conversationId: string, modelId: string | null) => {
    setConversationModelState((current) => modelId === null
      ? (current?.conversationId === conversationId ? null : current)
      : { conversationId, modelId });
  }, []);
  const setSelectedModelId = useCallback((modelId: string) => {
    setSelectedModelIdState(modelId);
  }, []);
  const value = useMemo(
    () => ({ conversationModel, selectedModelId, imageEditorSelection, audioEditorSelection, setImageEditorSelection, setAudioEditorSelection, setConversationModel, setSelectedModelId }),
    [conversationModel, selectedModelId, imageEditorSelection, audioEditorSelection, setConversationModel, setSelectedModelId],
  );

  return (
    <WorkspaceModelSelectionContext.Provider value={value}>
      {children}
    </WorkspaceModelSelectionContext.Provider>
  );
}

export function useWorkspaceModelSelection() {
  return useContext(WorkspaceModelSelectionContext);
}

export function useAudioEditorModelSelection({ pathname, models, selectedModelId, selectModel, disabled }: AudioEditorModelSelection) {
  const setSelection = useWorkspaceModelSelection()?.setAudioEditorSelection;
  useEffect(() => {
    if (!setSelection || !models.some(model => model.id === selectedModelId)) return;
    setSelection({ pathname, models, selectedModelId, selectModel, disabled });
    return () => setSelection(null);
  }, [setSelection, pathname, models, selectedModelId, selectModel, disabled]);
}

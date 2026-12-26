"use client";

import { useMessages, useDictionary } from "@/i18n/LocaleProvider";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "@/i18n/navigation";

import { loadImageModelCatalog } from "@/features/models/image-model-catalog-cache";
import { useReleaseView } from "@/features/release/ReleaseViewProvider";
import { imagePrice } from "@/features/models/image-price";
import { resolveImageResolution } from "@/features/image-generation/image-resolution-options";
import { useWorkspaceModelSelection, type ImageEditorModelSelection } from "@/features/models/WorkspaceModelSelection/WorkspaceModelSelection";
import {
  parseAccountBalance,
  parseImageJobActivation,
  parseImageJobPreparation,
  type ImageJob,
  type ImageJobPreparation,
  type ImageJobResult,
  type ImageModel,
} from "@/lib/web-api/contracts";
import { webBrowserFetch, webBrowserMutation } from "@/lib/web-api/browser";


type PanelStage = "loading" | "loadFailure" | "editor" | "preparing" | "confirmation" | "activating" | "tracking" | "result";

type PrepareIntent = {
  prompt: string;
  modelID: string;
  imageQuality: string;
  aspectRatio: string;
  outputCount: number;
  idempotencyKey: string;
};

type QualitySelection = {
  modelID: string;
  value: string;
};

type OutputCountSelection = {
  modelID: string;
  value: number;
};

export type ImageGenerationOptions = {
  initialValues?: { modelID: string | null; imageQuality: string | null; prompt: string };
  access?: "authenticated" | "guest";
  model?: ImageModel | null;
  promptValue?: string;
  aspectRatioValue?: string;
  onPromptChange?: (prompt: string) => void;
  onBusyChange?: (busy: boolean) => void;
  onJobChange?: (job: ImageJob) => void;
};

export function useImageGeneration({ access = "authenticated", model, promptValue, aspectRatioValue, onPromptChange, onBusyChange, onJobChange, initialValues }: Readonly<ImageGenerationOptions>) {
  const msg = useMessages();
  const t = useDictionary();
  const router = useRouter();
  const { view } = useReleaseView();
  const workspaceModelSelection = useWorkspaceModelSelection();
  const setWorkspaceModelId = workspaceModelSelection?.setSelectedModelId;
  const selectedWorkspaceModelID = workspaceModelSelection?.selectedModelId ?? null;
  const initialRequest = useRef({
    modelID: initialValues?.modelID ?? null,
    imageQuality: initialValues?.imageQuality ?? null,
    prompt: initialValues?.prompt ?? "",
    workspaceModelID: selectedWorkspaceModelID,
  });
  const [panelStage, setStage] = useState<PanelStage>(model === undefined ? "loading" : "editor");
  const [catalogLoadAttempt, setCatalogLoadAttempt] = useState(0);
  const [catalog, setCatalog] = useState<{ view: typeof view; items: ImageModel[] } | null>(null);
  // Discard the snapshot so a quick switch back still waits for the current read.
  if (catalog && catalog.view !== view) setCatalog(null);
  const stage = model === undefined && catalog?.view !== view ? "loading" : panelStage;
  const initialized = useRef(false);
  const promptEdited = useRef(false);
  const lastSelectedModelID = useRef<string | null>(null);
  const [fallbackModelID, setFallbackModelID] = useState("");
  const [qualitySelection, setQualitySelection] = useState<QualitySelection>({ modelID: "", value: "" });
  const [localPrompt, setLocalPrompt] = useState("");
  const prompt = promptValue ?? localPrompt;
  const setPrompt = useCallback((value: string) => {
    setLocalPrompt(value);
    onPromptChange?.(value);
  }, [onPromptChange]);
  const [requestedAspectRatio, setAspectRatio] = useState<string | null>(null);
  const [outputCountSelection, setOutputCountSelection] = useState<OutputCountSelection>({ modelID: "", value: 1 });
  const [prepareIntent, setPrepareIntent] = useState<PrepareIntent | null>(null);
  const [preparation, setPreparation] = useState<ImageJobPreparation | null>(null);
  const [confirmationBalanceKnown, setConfirmationBalanceKnown] = useState(true);
  const [activeJob, setActiveJob] = useState<ImageJob | null>(null);
  const [result, setResult] = useState<ImageJobResult | null>(null);
  const [error, setError] = useState<"load" | "noModels" | "prepare" | "activation" | "insufficient" | null>(null);

  const selectedModel = useMemo(() => {
    if (model !== undefined) return model;
    if (catalog?.view !== view) return null;
    const models = catalog.items;
    const workspaceModel = selectedWorkspaceModelID === null
      ? undefined
      : models.find((model) => model.id === selectedWorkspaceModelID);
    return workspaceModel ?? models.find((model) => model.id === fallbackModelID) ?? null;
  }, [fallbackModelID, model, catalog, selectedWorkspaceModelID, view]);
  useEffect(() => {
    if (selectedModel) lastSelectedModelID.current = selectedModel.id;
  }, [selectedModel]);
  const imageQuality = selectedModel === null
    ? ""
    : resolveImageResolution(selectedModel.quality_options,
      qualitySelection.modelID === selectedModel.id ? qualitySelection.value : "", selectedModel.default_quality);
  const maxOutputCount = selectedModel?.max_output_count ?? 1;
  const allowedAspectRatios = selectedModel?.allowed_aspect_ratios?.filter(ratio =>
    !selectedModel.price_by_variant || selectedModel.price_by_variant[`${imageQuality}:${ratio}`] > 0);
  const selectedAspectRatio = aspectRatioValue ?? requestedAspectRatio;
  const aspectRatio = selectedAspectRatio && allowedAspectRatios?.includes(selectedAspectRatio)
    ? selectedAspectRatio
    : allowedAspectRatios?.includes(selectedModel?.default_aspect_ratio ?? "")
      ? selectedModel!.default_aspect_ratio!
      : allowedAspectRatios?.[0] ?? "";
  const outputCount = selectedModel !== null && outputCountSelection.modelID === selectedModel.id
    ? Math.min(Math.max(1, outputCountSelection.value), Math.max(1, maxOutputCount))
    : 1;
  const selectedPrice = imagePrice(selectedModel,imageQuality,aspectRatio,outputCount) ?? null;
  const promptByteLimit = selectedModel?.max_prompt_bytes ?? null;
  const promptByteLength = useMemo(() => new TextEncoder().encode(prompt).length, [prompt]);
  const promptTooLong = promptByteLimit !== null && promptByteLength > promptByteLimit;
  const canPrepare = stage === "editor"
    && prompt.trim() !== ""
    && selectedModel !== null
    && imageQuality !== ""
    && selectedPrice !== null
    && !promptTooLong;

  const busy = stage === "preparing" || stage === "confirmation" || stage === "activating" || stage === "tracking";
  useEffect(() => {
    onBusyChange?.(busy);
  }, [busy, onBusyChange]);

  useEffect(() => {
    // A parent can supply a model from the shared catalogue for an inline composer.
    // In that case route parameters and the header's selection do not override it.
    if (model !== undefined) return;
    let active = true;

    const loadModels = async () => {
      try {
        const catalog = await loadImageModelCatalog();
        if (!active) {
          return;
        }
        const requestedModel = initialRequest.current.modelID === null
          ? undefined
          : catalog.items.find((model) => model.id === initialRequest.current.modelID);
        const workspaceModel = initialRequest.current.workspaceModelID === null
          ? undefined
          : catalog.items.find((model) => model.id === initialRequest.current.workspaceModelID);
        const retainedModel = catalog.items.find((item) => item.id === lastSelectedModelID.current);
        const initialModel = initialized.current
          ? retainedModel ?? catalog.items[0]
          : requestedModel ?? workspaceModel ?? catalog.items[0];
        setCatalog({ view, items: catalog.items });
        if (!initialModel) {
          setError("noModels");
          setStage("loadFailure");
          return;
        }
        setFallbackModelID(initialModel.id);
        setWorkspaceModelId?.(initialModel.id);
        if (!initialized.current) {
          setQualitySelection({
            modelID: initialModel.id,
            value: resolveImageResolution(initialModel.quality_options, initialRequest.current.imageQuality ?? "", initialModel.default_quality),
          });
          if (!promptEdited.current) setPrompt(initialRequest.current.prompt);
          initialized.current = true;
        }
        setError(null);
        setStage("editor");
      } catch {
        if (active) {
          setCatalog({ view, items: [] });
          setError("load");
          setStage("loadFailure");
        }
      }
    };

    void loadModels();
    return () => {
      active = false;
    };
  }, [catalogLoadAttempt, model, setPrompt, setWorkspaceModelId, view]);

  const retryModelCatalog = () => {
    setError(null);
    setStage("loading");
    setCatalogLoadAttempt((current) => current + 1);
  };

  const resetExpiredPreparation = useCallback(() => {
    setPrepareIntent(null);
    setPreparation(null);
    setError("prepare");
    setStage("editor");
  }, []);

  const changeImageQuality = useCallback((nextQuality: string) => {
    if (selectedModel === null) {
      return;
    }
    setQualitySelection({ modelID: selectedModel.id, value: nextQuality });
    setPrepareIntent(null);
    setError(null);
  }, [selectedModel]);

  const changeAspectRatio = useCallback((nextAspectRatio: string) => {
    setAspectRatio(nextAspectRatio);
    setPrepareIntent(null);
    setError(null);
  }, []);

  const changePrompt = useCallback((nextPrompt: string) => {
    promptEdited.current = true;
    setPrompt(nextPrompt);
    setPrepareIntent(null);
    setError(null);
  }, [setPrompt]);

  const changeOutputCount = useCallback((nextOutputCount: number) => {
    if (selectedModel === null) {
      return;
    }
    setOutputCountSelection({
      modelID: selectedModel.id,
      value: Math.min(Math.max(1, nextOutputCount), Math.max(1, maxOutputCount)),
    });
    setPrepareIntent(null);
    setError(null);
  }, [maxOutputCount, selectedModel]);

  const prepareImage = useCallback(async () => {
    if (!canPrepare || selectedModel === null) {
      return;
    }

    if (access === "guest") {
      router.push("/login");
      return;
    }

    const normalizedPrompt = prompt.trim();
    const intent = prepareIntentMatches(prepareIntent, normalizedPrompt, selectedModel.id, imageQuality, aspectRatio, outputCount)
      ? prepareIntent
      : {
          prompt: normalizedPrompt,
          modelID: selectedModel.id,
          imageQuality,
          aspectRatio,
          outputCount,
          idempotencyKey: crypto.randomUUID(),
        };
    setPrepareIntent(intent);
    setError(null);
    setStage("preparing");
    try {
      const response = await webBrowserMutation("/web/v1/image-jobs/prepare", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Idempotency-Key": intent.idempotencyKey,
        },
        body: JSON.stringify({
          prompt: intent.prompt,
          model_id: intent.modelID,
          image_quality: intent.imageQuality,
          aspect_ratio: intent.aspectRatio,
          output_count: intent.outputCount,
        }),
      });
      if (response.status === 409) {
        resetExpiredPreparation();
        return;
      }
      if (response.status !== 201) {
        throw new Error("Unable to prepare image generation.");
      }
      setPreparation(parseImageJobPreparation(await response.json()));
      setConfirmationBalanceKnown(true);
      setStage("confirmation");
    } catch {
      setError("prepare");
      setStage("editor");
    }
  }, [access, aspectRatio, canPrepare, imageQuality, outputCount, prepareIntent, prompt, resetExpiredPreparation, router, selectedModel]);

  const handleJobUpdate = useCallback((nextJob: ImageJob) => {
    setActiveJob(nextJob);
    onJobChange?.(nextJob);
  }, [onJobChange]);

  const activateImage = useCallback(async () => {
    if (preparation === null || stage === "activating") {
      return;
    }

    setError(null);
    setStage("activating");
    try {
      const response = await webBrowserMutation(`/web/v1/image-jobs/${preparation.job.id}/activate`, {
        method: "POST",
      });
      if (response.status === 409) {
        resetExpiredPreparation();
        return;
      }
      if (response.status !== 200 && response.status !== 402) {
        throw new Error("Unable to activate image generation.");
      }
      if (response.status === 402) setConfirmationBalanceKnown(false);
      const activation = parseImageJobActivation(await response.json());
      if (response.status === 402) {
        setPreparation((current) => (current === null ? null : { ...current, job: activation.job, can_afford: false }));
        setError("insufficient");
        try {
          const balanceResponse = await webBrowserFetch("/web/v1/balance", { cache: "no-store" });
          if (balanceResponse.status !== 200) throw new Error("Balance unavailable.");
          const balance = parseAccountBalance(await balanceResponse.json()).balance;
          setPreparation(current => current?.job.id === activation.job.id
            ? { ...current, balance, can_afford: balance >= current.job.cost_estimate }
            : current);
          setConfirmationBalanceKnown(true);
        } catch {
          // Keep unknown figures hidden; the frozen job price remains visible.
        }
        setStage("confirmation");
        return;
      }
      handleJobUpdate(activation.job);
      setResult(null);
      setStage("tracking");
    } catch {
      setError("activation");
      setStage("confirmation");
    }
  }, [handleJobUpdate, preparation, resetExpiredPreparation, stage]);

  const showResult = useCallback((nextResult: ImageJobResult) => {
    setResult(nextResult);
    setStage("result");
  }, []);

  const createAnother = useCallback((nextPrompt: string) => {
    setPrompt(nextPrompt);
    setPrepareIntent(null);
    setPreparation(null);
    setActiveJob(null);
    setResult(null);
    setError(null);
    setStage("editor");
  }, [setPrompt]);

  const editorError = promptTooLong && promptByteLimit !== null
    ? msg("useImageGeneration.promptForValueValueValueUtf8", { value1: selectedModel?.name ?? "", value2: promptByteLength.toLocaleString(msg.locale), value3: promptByteLimit.toLocaleString(msg.locale) })
    : error === "prepare" ? t.imageGeneration.prepareFailure : null;
  const confirmationError = error === "insufficient"
    ? t.imageGeneration.insufficientBalance
    : error === "activation"
      ? t.imageGeneration.activationFailure
      : null;
  const loadFailure = error === "noModels" ? t.imageGeneration.noModels : t.imageGeneration.loadingFailure;

  const reset = useCallback(() => {
    if (busy) return;
    setQualitySelection({ modelID: "", value: "" });
    setAspectRatio(null);
    setOutputCountSelection({ modelID: "", value: 1 });
    setPrepareIntent(null);
    setPreparation(null);
    setActiveJob(null);
    setResult(null);
    setError(null);
    setStage("editor");
  }, [busy]);

  const modelChoices = useMemo(() => catalog?.view === view
    ? catalog.items.map(item => ({ ...item, category: "images" as const }))
    : [], [catalog, view]);
  const selectImageModel = useCallback((modelId: string) => {
    if (model !== undefined || stage !== "editor") return;
    const nextModel = modelChoices.find(item => item.id === modelId);
    if (!nextModel || nextModel.id === selectedModel?.id) return;
    setFallbackModelID(nextModel.id);
    setWorkspaceModelId?.(nextModel.id);
    setQualitySelection({ modelID: nextModel.id, value: resolveImageResolution(nextModel.quality_options, imageQuality, nextModel.default_quality) });
    setOutputCountSelection({ modelID: nextModel.id, value: Math.min(outputCount, Math.max(1, nextModel.max_output_count ?? 1)) });
    setPrepareIntent(null);
    setPreparation(null);
    setError(null);
  }, [imageQuality, model, modelChoices, outputCount, selectedModel?.id, setWorkspaceModelId, stage]);
  const modelSelection = useMemo<ImageEditorModelSelection | null>(() => model === undefined ? {
    models: modelChoices,
    selectedModelId: selectedModel?.id ?? "",
    disabled: stage !== "editor",
    status: stage === "loading" ? "loading" : stage === "loadFailure" ? "failure" : "ready",
    selectModel: selectImageModel,
  } : null, [model, modelChoices, selectedModel?.id, selectImageModel, stage]);

  return {
    modelSelection,
    stage, busy, selectedModel, canPrepare, prompt, preparation, confirmationBalanceKnown, activeJob, result,
    editorError, confirmationError, loadFailure,
    retryModelCatalog, prepareImage, activateImage, handleJobUpdate, showResult, createAnother, changePrompt, reset,
    composerProps: {
      access,
      modelID: selectedModel?.id,
      qualityLabel: selectedModel?.quality_label,
      showOutputCount: selectedModel?.show_output_count,
      allowedAspectRatios,
      aspectRatio,
      canSubmit: canPrepare,
      errorMessage: editorError,
      imageQuality,
      isSubmitting: stage === "preparing",
      maxOutputCount,
      onAspectRatioChange: changeAspectRatio,
      onImageQualityChange: changeImageQuality,
      onOutputCountChange: changeOutputCount,
      onPromptChange: changePrompt,
      onSubmit: () => void prepareImage(),
      price: selectedPrice,
      priceNote: undefined,
      outputCount,
      prompt,
      qualityOptions: selectedModel?.quality_options ?? [],
    },
  };
}

export type ImageGenerationController = ReturnType<typeof useImageGeneration>;

function prepareIntentMatches(
  intent: PrepareIntent | null,
  prompt: string,
  modelID: string,
  imageQuality: string,
  aspectRatio: string,
  outputCount: number,
): intent is PrepareIntent {
  return intent !== null
    && intent.prompt === prompt
    && intent.modelID === modelID
    && intent.imageQuality === imageQuality
    && intent.aspectRatio === aspectRatio
    && intent.outputCount === outputCount;
}

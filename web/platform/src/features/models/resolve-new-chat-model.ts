import type { GenerationModel, GenerationModelCatalog } from "./generation-model-catalog";

export function resolveNewChatModel(
  catalog: GenerationModelCatalog | null,
  requestedModelId?: string | null,
): GenerationModel | null {
  if (catalog === null) return null;
  if (requestedModelId) {
    return catalog.items.find((model): model is GenerationModel =>
      model.id === requestedModelId && model.category !== "audio" && !model.disabled,
    ) ?? null;
  }

  const textModels = catalog.items.filter((model): model is Extract<GenerationModel, { category: "text" }> =>
    model.category === "text" && !model.disabled,
  );
  return textModels.find(model => model.id === catalog.default_model_id) ?? textModels[0] ?? null;
}

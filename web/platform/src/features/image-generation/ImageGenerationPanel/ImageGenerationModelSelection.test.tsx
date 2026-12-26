import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: vi.fn(), useRouter: vi.fn(), useSearchParams: vi.fn() }));
vi.mock("@/features/models/image-model-catalog-cache", () => ({ loadImageModelCatalog: vi.fn() }));
vi.mock("@/features/models/GenerationCatalogProvider", () => ({ useGenerationCatalog: vi.fn() }));
vi.mock("@/lib/web-api/browser", () => ({ webBrowserFetch: vi.fn(), webBrowserMutation: vi.fn() }));

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useGenerationCatalog } from "@/features/models/GenerationCatalogProvider";
import { loadImageModelCatalog } from "@/features/models/image-model-catalog-cache";
import { WorkspaceModelSelector } from "@/features/models/WorkspaceModelSelector/WorkspaceModelSelector";
import { WorkspaceModelSelectionProvider } from "@/features/models/WorkspaceModelSelection/WorkspaceModelSelection";
import { ru } from "@/i18n/ru";
import { webBrowserMutation } from "@/lib/web-api/browser";
import { imageModelFixture } from "@/test/model-catalog";
import { ImageGenerationPanel } from "./ImageGenerationPanel";

const models = [
  imageModelFixture({ id: "gpt_image_2_5_flare", name: "GPT Image 2.5 Flare", quality_options: ["1K", "2K"],
    default_quality: "1K", price_by_quality: { "1K": 52, "2K": 80 }, allowed_aspect_ratios: ["16:9", "1:1"], max_output_count: 4,
    supports_reference_image: false, max_reference_images: 0 }),
  imageModelFixture({ id: "seedream_5_0_lite", name: "Seedream 5.0 Lite", quality_options: ["2K", "4K"],
    default_quality: "2K", price_by_quality: { "2K": 30, "4K": 60 }, allowed_aspect_ratios: ["1:1"], default_aspect_ratio: "1:1", max_output_count: 15,
    supports_reference_image: true, max_reference_images: 4 }),
];
const prompt = "Synthetic recreated image\n\nKeep this complete draft when changing models.";
const push = vi.fn();

function renderEditor() {
  return render(<WorkspaceModelSelectionProvider>
    <header><WorkspaceModelSelector /></header>
    <ImageGenerationPanel />
  </WorkspaceModelSelectionProvider>);
}

function chooseModel(name: string) {
  const dialog = within(screen.getByRole("dialog"));
  fireEvent.click(within(dialog.getByRole("region", { name: "Изображения" })).getByRole("button", { name: new RegExp(name) }));
}

describe("image editor model selection", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(usePathname).mockReturnValue("/ru/app/image");
    vi.mocked(useRouter).mockReturnValue({ push } as never);
    vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams({ model: models[0].id, quality: "2K", prompt }) as never);
    vi.mocked(loadImageModelCatalog).mockResolvedValue({ items: models });
    vi.mocked(useGenerationCatalog).mockReturnValue({ enabled: true, status: "ready", failed: false, pending: false, retry: vi.fn(),
      catalog: { default_model_id: models[0].id, categoryErrors: {}, items: [...models.map(model => ({ ...model, category: "images" as const })),
        { id: "text-only", name: "Text only", category: "text" }] } });
  });
  afterEach(cleanup);

  it("switches from both selectors in place, keeping the recreated draft and ignoring the old URL model", async () => {
    renderEditor();
    const input = await screen.findByRole("textbox", { name: ru.imageGeneration.promptLabel });
    const editor = within(screen.getByRole("region", { name: ru.imageGeneration.title }));
    const header = within(screen.getByRole("banner"));
    expect(input).toHaveValue(prompt);
    expect(editor.getByRole("button", { name: "Разрешение: 2K" })).toBeVisible();
    input.focus();
    (input as HTMLTextAreaElement).setSelectionRange(4, 12);
    fireEvent.click(editor.getByRole("button", { name: /GPT Image 2.5 Flare/ }));
    expect(screen.queryByRole("button", { name: /Text only/ })).not.toBeInTheDocument();
    chooseModel("Seedream 5.0 Lite");

    await waitFor(() => expect(header.getByRole("button", { name: /Seedream 5.0 Lite/ })).toBeVisible());
    expect(screen.getByRole("textbox", { name: ru.imageGeneration.promptLabel })).toBe(input);
    expect(input).toHaveValue(prompt);
    expect((input as HTMLTextAreaElement).selectionStart).toBe(4);
    expect((input as HTMLTextAreaElement).selectionEnd).toBe(12);
    expect(editor.getByRole("button", { name: "Соотношение сторон: 1:1" })).toBeVisible();
    expect(screen.getByLabelText("Стоимость: 30 звёзд")).toBeVisible();
    expect(push).not.toHaveBeenCalled();
    expect(webBrowserMutation).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    fireEvent.click(header.getByRole("button", { name: /Seedream 5.0 Lite/ }));
    chooseModel("GPT Image 2.5 Flare");
    await waitFor(() => expect(editor.getByRole("button", { name: /GPT Image 2.5 Flare/ })).toBeVisible());
    expect(editor.getByRole("button", { name: "Разрешение: 2K" })).toBeVisible();
    expect(screen.getByLabelText("Стоимость: 80 звёзд")).toBeVisible();
    expect(input).toHaveValue(prompt);
    expect(push).not.toHaveBeenCalled();
    expect(webBrowserMutation).not.toHaveBeenCalled();
    expect(loadImageModelCatalog).toHaveBeenCalledTimes(1);
  });

  it("locks both selectors while preparing the existing model quote", async () => {
    vi.mocked(webBrowserMutation).mockReturnValue(new Promise(() => {}));
    renderEditor();
    await screen.findByRole("textbox", { name: ru.imageGeneration.promptLabel });
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${ru.imageGeneration.generate}`) }));
    await waitFor(() => expect(webBrowserMutation).toHaveBeenCalledTimes(1));
    expect(screen.getAllByRole("button", { name: /GPT Image 2.5 Flare/ })).toHaveLength(2);
    for (const button of screen.getAllByRole("button", { name: /GPT Image 2.5 Flare/ })) expect(button).toBeDisabled();
    expect(push).not.toHaveBeenCalled();
  });

  it("normalizes incompatible resolution, ratio and count to the new catalogue without sending a job", async () => {
    vi.mocked(loadImageModelCatalog).mockResolvedValue({ items: [models[0], {
      ...models[1], quality_options: ["4K"], default_quality: "4K", max_output_count: 1,
    }] });
    renderEditor();
    const input = await screen.findByRole("textbox", { name: ru.imageGeneration.promptLabel });
    const editor = within(screen.getByRole("region", { name: ru.imageGeneration.title }));
    fireEvent.click(editor.getByRole("button", { name: ru.imageGeneration.increaseOutputCount }));
    fireEvent.click(editor.getByRole("button", { name: /GPT Image 2.5 Flare/ }));
    chooseModel("Seedream 5.0 Lite");
    await waitFor(() => expect(editor.getByRole("button", { name: /Seedream 5.0 Lite/ })).toBeVisible());
    expect(editor.queryByRole("button", { name: /^Разрешение:/ })).not.toBeInTheDocument();
    expect(editor.getByRole("button", { name: "Соотношение сторон: 1:1" })).toBeVisible();
    expect(screen.getByLabelText("Стоимость: 60 звёзд")).toBeVisible();
    expect(editor.getByRole("button", { name: ru.imageGeneration.increaseOutputCount })).toBeDisabled();
    expect(editor.getByRole("group", { name: ru.imageGeneration.outputCountLabel })).toHaveTextContent("1 / 1");
    expect(input).toHaveValue(prompt);
    expect(webBrowserMutation).not.toHaveBeenCalled();
  });
});

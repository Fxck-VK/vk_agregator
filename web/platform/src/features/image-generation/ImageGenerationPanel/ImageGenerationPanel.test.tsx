import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/web-api/browser", () => ({
  webBrowserFetch: vi.fn(),
  webBrowserMutation: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: vi.fn(() => ({ push: vi.fn() })),
  useSearchParams: vi.fn(),
}));

vi.mock("@/features/models/image-model-catalog-cache", () => ({
  loadImageModelCatalog: vi.fn(),
}));

import { ru } from "@/i18n/ru";
import { webBrowserFetch, webBrowserMutation } from "@/lib/web-api/browser";
import { parseImageModelList as parseImageModels, type ImageModelList } from "@/lib/web-api/contracts";
import { imageModelFixture } from "@/test/model-catalog";
import { useSearchParams } from "next/navigation";

import { loadImageModelCatalog } from "@/features/models/image-model-catalog-cache";
import {
  useWorkspaceModelSelection,
  WorkspaceModelSelectionProvider,
} from "@/features/models/WorkspaceModelSelection/WorkspaceModelSelection";

import { ImageGenerationPanel } from "./ImageGenerationPanel";
import { clearImagePrompt, readImagePrompt, stageImagePrompt } from "../image-prompt-draft";

function parseImageModelList(value: unknown): ImageModelList {
  return { items: parseImageModels(value).items.map(imageModelFixture) };
}

const job = {
  id: "d7c979f5-24e5-4f88-924b-a592d6e5a906",
  status: "prepared",
  prompt: "night city after rain",
  model_id: "nano-banana-2",
  model_name: "Nano Banana 2",
  image_quality: "2K",
  cost_estimate: 60,
  created_at: "2026-08-01T12:00:00Z",
  updated_at: "2026-08-01T12:00:00Z",
};

const modelsResponse: ImageModelList = {
  items: [
    {
      id: "nano-banana-2",
      name: "Nano Banana 2",
      quality_options: ["1K", "2K"],
      price_by_quality: { "1K": 16, "2K": 60 },
      default_quality: "1K",
      supports_reference_image: true,
      max_reference_images: 4,
      max_output_count: 4,
      allowed_aspect_ratios: ["16:9", "1:1", "9:16", "4:3", "4:5"],
    },
  ],
};

const multipleModelsResponse: ImageModelList = {
  items: [
    {
      id: "first-model",
      name: "First model",
      quality_options: ["1K", "2K"],
      price_by_quality: { "1K": 12, "2K": 24 },
      default_quality: "1K",
      supports_reference_image: false,
      max_reference_images: 0,
      max_output_count: 4,
    },
    {
      id: "nano-banana-2",
      name: "Nano Banana 2",
      quality_options: ["2K", "4K"],
      allowed_aspect_ratios: ["16:9", "1:1", "4:5"],
      price_by_quality: { "2K": 60, "4K": 120 },
      default_quality: "2K",
      supports_reference_image: true,
      max_reference_images: 4,
      max_output_count: 4,
    },
  ],
};

const gptImage25QualityOptions = [
  "1K-low",
  "1K-medium",
  "1K-high",
  "1K-xhigh",
  "1K-max",
  "2K-low",
  "2K-medium",
  "2K-high",
  "2K-xhigh",
  "2K-max",
  "4K-low",
  "4K-medium",
  "4K-high",
  "4K-xhigh",
  "4K-max",
];

modelsResponse.items = modelsResponse.items.map(imageModelFixture);
multipleModelsResponse.items = multipleModelsResponse.items.map(imageModelFixture);

const gptImage25Prices = Object.fromEntries(
  gptImage25QualityOptions.map((quality, index) => [quality, 30 + index]),
) as Record<string, number>;

function renderReadyEditor() {
  vi.mocked(loadImageModelCatalog).mockResolvedValueOnce(modelsResponse);
  render(<ImageGenerationPanel />);
  return screen.findByRole("textbox", { name: ru.imageGeneration.promptLabel });
}

function getGenerateButton() {
  return screen.getByRole("button", { name: new RegExp(`^${ru.imageGeneration.generate}`) });
}

function getQualityButton(value: string) {
  return screen.getByRole("button", { name: `Разрешение: ${value}` });
}

function selectQuality(value: string) {
  fireEvent.click(screen.getByRole("button", { name: /^Разрешение:/ }));
  fireEvent.click(screen.getByRole("radio", { name: value }));
}

function WorkspaceModelSelectionProbe({ nextModelID = "nano-banana-2" }: { nextModelID?: string }) {
  const selection = useWorkspaceModelSelection();

  return (
    <>
      <output>{selection?.selectedModelId ?? "none"}</output>
      <button onClick={() => selection?.setSelectedModelId(nextModelID)} type="button">
        Выбрать Nano Banana 2
      </button>
    </>
  );
}

describe("ImageGenerationPanel", () => {
  beforeEach(() => {
	vi.resetAllMocks();
    vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams() as never);
    vi.stubGlobal("crypto", {
      randomUUID: vi.fn().mockReturnValue("11111111-1111-4111-8111-111111111111"),
    });
  });

  afterEach(() => {
    clearImagePrompt(readImagePrompt());
    cleanup();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  it("receives a transient landing prompt without preparing or submitting a job", async () => {
    stageImagePrompt("A paper bird above a cloud");
    const editor = await renderReadyEditor();
    expect(editor).toHaveValue("A paper bird above a cloud");
    expect(readImagePrompt()).toBe("");
    expect(webBrowserMutation).not.toHaveBeenCalled();
  });

  it("reuses the shared model selector inside the composer without a native select", async () => {
    vi.mocked(loadImageModelCatalog).mockResolvedValueOnce(modelsResponse);
    render(<ImageGenerationPanel />);

    expect(await screen.findByRole("textbox", { name: ru.imageGeneration.promptLabel })).toBeEnabled();
    expect(screen.queryByRole("combobox", { name: ru.imageGeneration.modelLabel })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Выбрана нейросеть Nano Banana 2/ })).toBeVisible();
    expect(getQualityButton("1K")).toBeVisible();
    expect(loadImageModelCatalog).toHaveBeenCalledTimes(1);
  });

  it.each(["grok_image_1_5", "grok_image_2_0"])("prepares %s at the server price with only supported settings", async (modelID) => {
    const ratios = modelID === "grok_image_1_5"
      ? ["16:9", "1:1", "2:3", "3:2", "9:16"]
      : ["16:9", "1:1", "2:3", "3:2", "3:4", "4:3", "9:16"];
    vi.mocked(loadImageModelCatalog).mockResolvedValueOnce(parseImageModelList({ items: [{
      id: modelID, name: "Grok Imagine", quality_options: ["standard"], default_quality: "standard",
      price_by_quality: { standard: 10 }, max_output_count: 1, max_reference_images: 0,
      supports_reference_image: false, allowed_aspect_ratios: ratios,
    }] }));
    vi.mocked(webBrowserMutation).mockResolvedValueOnce(Response.json({
      job: { ...job, model_id: modelID, image_quality: "standard", cost_estimate: 10 }, balance: 104, can_afford: true,
    }, { status: 201 }));
    render(<ImageGenerationPanel />);
    const promptInput = await screen.findByRole("textbox", { name: ru.imageGeneration.promptLabel });
    expect(screen.queryByRole("button", { name: /^Разрешение:/ })).not.toBeInTheDocument();
    expect(screen.getByLabelText(`${ru.imageGeneration.priceLabel}: 10 звёзд`)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Соотношение сторон: 16:9" }));
    expect(screen.getAllByRole("radio").map((option) => option.getAttribute("aria-label"))).toEqual(ratios);
    fireEvent.click(screen.getByRole("radio", { name: "1:1" }));
    fireEvent.change(promptInput, { target: { value: "Synthetic test image" } });
    fireEvent.click(getGenerateButton());
    await waitFor(() => expect(webBrowserMutation).toHaveBeenCalledWith("/web/v1/image-jobs/prepare", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Idempotency-Key": "11111111-1111-4111-8111-111111111111" },
      body: JSON.stringify({ prompt: "Synthetic test image", model_id: modelID, image_quality: "standard", aspect_ratio: "1:1", output_count: 1 }),
    }));
  });

  it("quotes Midjourney Fast and prepares exactly one Imagine call", async () => {
    vi.mocked(loadImageModelCatalog).mockResolvedValueOnce(parseImageModelList({ items: [{
      id: "midjourney_v7", name: "Midjourney V7", quality_options: ["relax", "fast", "turbo"], default_quality: "relax",
      quality_label: "Режим", show_output_count: false,
      price_by_quality: { relax: 30, fast: 35, turbo: 60 }, max_output_count: 1, max_reference_images: 4,
      supports_reference_image: true, allowed_aspect_ratios: ["16:9", "1:1"],
    }] }));
    vi.mocked(webBrowserMutation).mockResolvedValueOnce(Response.json({
      job: { ...job, model_id: "midjourney_v7", image_quality: "fast", cost_estimate: 35 }, balance: 104, can_afford: true,
    }, { status: 201 }));
    render(<ImageGenerationPanel />);
    const promptInput = await screen.findByRole("textbox", { name: ru.imageGeneration.promptLabel });
    fireEvent.click(screen.getByRole("button", { name: "Режим: Relax" }));
    fireEvent.click(screen.getByRole("radio", { name: "Fast" }));
    expect(screen.getByLabelText(`${ru.imageGeneration.priceLabel}: 35 звёзд`)).toBeVisible();
    expect(screen.queryByRole("group", { name: "Количество изображений" })).not.toBeInTheDocument();
    fireEvent.change(promptInput, { target: { value: "Synthetic scene" } });
    fireEvent.click(getGenerateButton());
    await waitFor(() => expect(webBrowserMutation).toHaveBeenCalledWith("/web/v1/image-jobs/prepare", expect.objectContaining({
      body: JSON.stringify({ prompt: "Synthetic scene", model_id: "midjourney_v7", image_quality: "fast", aspect_ratio: "16:9", output_count: 1 }),
    })));
  });

  it("quotes FLUX.2 MP tiers and prepares one 4MP image with its supported portrait ratio", async () => {
    vi.mocked(loadImageModelCatalog).mockResolvedValueOnce(parseImageModelList({ items: [{
      id: "flux_2_pro", name: "FLUX.2 Pro", quality_options: ["1MP", "2MP", "3MP", "4MP"], default_quality: "1MP",
      price_by_quality: { "1MP": 15, "2MP": 25, "3MP": 30, "4MP": 40 }, max_output_count: 1, max_reference_images: 0,
      supports_reference_image: false, allowed_aspect_ratios: ["16:9", "1:1", "9:21"],
    }] }));
    vi.mocked(webBrowserMutation).mockResolvedValueOnce(Response.json({
      job: { ...job, model_id: "flux_2_pro", image_quality: "4MP", aspect_ratio: "9:21", cost_estimate: 40 }, balance: 104, can_afford: true,
    }, { status: 201 }));
    render(<ImageGenerationPanel />);
    const promptInput = await screen.findByRole("textbox", { name: ru.imageGeneration.promptLabel });
    expect(screen.getByLabelText(`${ru.imageGeneration.priceLabel}: 15 звёзд`)).toBeVisible();
    selectQuality("4MP");
    expect(screen.getByLabelText(`${ru.imageGeneration.priceLabel}: 40 звёзд`)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Соотношение сторон: 16:9" }));
    fireEvent.click(screen.getByRole("radio", { name: "9:21" }));
    fireEvent.change(promptInput, { target: { value: "Synthetic scene" } });
    fireEvent.click(getGenerateButton());
    await waitFor(() => expect(webBrowserMutation).toHaveBeenCalledWith("/web/v1/image-jobs/prepare", expect.objectContaining({
      body: JSON.stringify({ prompt: "Synthetic scene", model_id: "flux_2_pro", image_quality: "4MP", aspect_ratio: "9:21", output_count: 1 }),
    })));
  });

  it("offers unique sizes and prepares the retained catalogue tier with its actual price", async () => {
    vi.mocked(loadImageModelCatalog).mockResolvedValueOnce(parseImageModelList({ items: [{
      id: "gpt_image_2_5_flare", name: "GPT Image 2.5 Flare", quality_options: gptImage25QualityOptions, default_quality: "1K-medium",
      price_by_quality: gptImage25Prices, max_output_count: 4, max_reference_images: 0,
      supports_reference_image: false, allowed_aspect_ratios: ["16:9", "1:1"],
    }] }));
    vi.mocked(webBrowserMutation).mockResolvedValueOnce(Response.json({
      job: { ...job, model_id: "gpt_image_2_5_flare", image_quality: "4K-medium", aspect_ratio: "1:1", cost_estimate: 82 }, balance: 300, can_afford: true,
    }, { status: 201 }));
    render(<ImageGenerationPanel />);
    const promptInput = await screen.findByRole("textbox", { name: ru.imageGeneration.promptLabel });
    expect(screen.getByRole("button", { name: "Разрешение: 1K" })).toBeVisible();
    expect(screen.queryByText(ru.imageGeneration.priceDependsOnAspectRatio)).not.toBeInTheDocument();
    expect(screen.getByLabelText(`${ru.imageGeneration.priceLabel}: 31 звезда`)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Разрешение: 1K" }));
    expect(screen.getAllByRole("radio")).toHaveLength(3);
    expect(screen.getByRole("radio", { name: "1K" })).toBeVisible();
    expect(screen.getByRole("radio", { name: "2K" })).toBeVisible();
    fireEvent.click(screen.getByRole("radio", { name: "4K" }));
    fireEvent.click(screen.getByRole("button", { name: ru.imageGeneration.increaseOutputCount }));
    expect(screen.getByLabelText(`${ru.imageGeneration.priceLabel}: 82 звезды`)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Соотношение сторон: 16:9" }));
    fireEvent.click(screen.getByRole("radio", { name: "1:1" }));
    fireEvent.change(promptInput, { target: { value: "Synthetic scene" } });
    fireEvent.click(getGenerateButton());
    await waitFor(() => expect(webBrowserMutation).toHaveBeenCalledWith("/web/v1/image-jobs/prepare", expect.objectContaining({
      body: JSON.stringify({ prompt: "Synthetic scene", model_id: "gpt_image_2_5_flare", image_quality: "4K-medium", aspect_ratio: "1:1", output_count: 2 }),
    })));
  });

  it("blocks GPT Image 2.5 prompts above 4096 UTF-8 bytes before prepare", async () => {
    vi.mocked(loadImageModelCatalog).mockResolvedValueOnce(parseImageModelList({ items: [{
      id: "gpt_image_2_5_sunburst", name: "GPT Image 2.5 Sunburst", quality_options: ["1K-medium"], default_quality: "1K-medium",
      max_prompt_bytes: 4096,
      price_by_quality: { "1K-medium": 30 }, max_output_count: 4, max_reference_images: 0,
      supports_reference_image: false, allowed_aspect_ratios: ["16:9"],
    }] }));
    render(<ImageGenerationPanel />);
    const promptInput = await screen.findByRole("textbox", { name: ru.imageGeneration.promptLabel });
    fireEvent.change(promptInput, { target: { value: "а".repeat(2049) } });

    expect(screen.getByRole("alert")).toHaveTextContent(/4\s098 \/ 4\s096 байт UTF-8/);
    expect(getGenerateButton()).toBeDisabled();
    expect(webBrowserMutation).not.toHaveBeenCalled();
  });

  it("prepares the real standard size and price when the catalog default is fractional", async () => {
    vi.mocked(loadImageModelCatalog).mockResolvedValueOnce(parseImageModelList({items:[{
      id:"fractional",name:"Fractional",quality_options:["1K","1.5K","2K"],default_quality:"1.5K",
      price_by_quality:{"1K":12,"1.5K":18,"2K":24},max_output_count:1,max_reference_images:0,supports_reference_image:false,
      allowed_aspect_ratios:["1:1"],default_aspect_ratio:"1:1",
    }]}));
    vi.mocked(webBrowserMutation).mockResolvedValueOnce(Response.json({job:{...job,model_id:"fractional",image_quality:"1K",aspect_ratio:"1:1",cost_estimate:12},balance:300,can_afford:true},{status:201}));
    render(<ImageGenerationPanel />);
    const promptInput=await screen.findByRole("textbox",{name:ru.imageGeneration.promptLabel});
    expect(screen.getByRole("button",{name:"Разрешение: 1K"})).toBeVisible();
    expect(screen.getByLabelText(`${ru.imageGeneration.priceLabel}: 12 звёзд`)).toBeVisible();
    fireEvent.change(promptInput,{target:{value:"Synthetic scene"}});
    fireEvent.click(getGenerateButton());
    await waitFor(()=>expect(webBrowserMutation).toHaveBeenCalledWith("/web/v1/image-jobs/prepare",expect.objectContaining({
      body:JSON.stringify({prompt:"Synthetic scene",model_id:"fractional",image_quality:"1K",aspect_ratio:"1:1",output_count:1}),
    })));
  });

  it("keeps Seedream 5 defaults from the backend catalog", async () => {
    vi.mocked(loadImageModelCatalog).mockResolvedValueOnce(parseImageModelList({ items: [{
      id: "seedream_5_0_lite", name: "Seedream 5.0 Lite", quality_options: ["2K", "3K", "4K"], default_quality: "2K",
      price_by_quality: { "2K": 15, "3K": 20, "4K": 30 }, max_output_count: 15, max_reference_images: 14,
      supports_reference_image: true, allowed_aspect_ratios: ["16:9"],
    }] }));
    vi.mocked(webBrowserMutation).mockResolvedValueOnce(Response.json({
      job: { ...job, model_id: "seedream_5_0_lite", image_quality: "2K", cost_estimate: 30 }, balance: 300, can_afford: true,
    }, { status: 201 }));
    render(<ImageGenerationPanel />);
    const promptInput = await screen.findByRole("textbox", { name: ru.imageGeneration.promptLabel });
    expect(getQualityButton("2K")).toBeVisible();
    expect(screen.getByText("1 / 15")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: ru.imageGeneration.increaseOutputCount }));
    fireEvent.change(promptInput, { target: { value: "Synthetic scene" } });
    fireEvent.click(getGenerateButton());
    await waitFor(() => expect(webBrowserMutation).toHaveBeenCalledWith("/web/v1/image-jobs/prepare", expect.objectContaining({
      body: JSON.stringify({ prompt: "Synthetic scene", model_id: "seedream_5_0_lite", image_quality: "2K", aspect_ratio: "16:9", output_count: 2 }),
    })));
  });

  it("replaces an unsupported aspect ratio when switching to Grok", async () => {
    const grok = {
      id: "grok_image_1_5", name: "Grok Imagine 1.5", quality_options: ["standard"], default_quality: "standard",
      price_by_quality: { standard: 10 }, max_output_count: 1, max_reference_images: 1,
      supports_reference_image: true, allowed_aspect_ratios: ["16:9", "1:1", "2:3", "3:2", "9:16"],
    };
    vi.mocked(loadImageModelCatalog).mockResolvedValueOnce({ items: [...modelsResponse.items, grok] });
    render(<WorkspaceModelSelectionProvider>
      <ImageGenerationPanel />
      <WorkspaceModelSelectionProbe nextModelID={grok.id} />
    </WorkspaceModelSelectionProvider>);
    await screen.findByRole("textbox", { name: ru.imageGeneration.promptLabel });
    fireEvent.click(screen.getByRole("button", { name: "Соотношение сторон: 16:9" }));
    fireEvent.click(screen.getByRole("radio", { name: "4:3" }));
    expect(screen.getByRole("button", { name: "Соотношение сторон: 4:3" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Выбрать Nano Banana 2" }));
    expect(await screen.findByRole("button", { name: "Соотношение сторон: 16:9" })).toBeVisible();
    expect(screen.queryByRole("button", { name: /^Разрешение:/ })).not.toBeInTheDocument();
    expect(screen.getByLabelText(`${ru.imageGeneration.priceLabel}: 10 звёзд`)).toBeVisible();
  });

  it("shows the selected model and quality price immediately without preparing a job", async () => {
    vi.mocked(loadImageModelCatalog).mockResolvedValueOnce(modelsResponse);
    render(<ImageGenerationPanel />);

    await screen.findByRole("textbox", { name: ru.imageGeneration.promptLabel });
    expect(screen.getByLabelText(`${ru.imageGeneration.priceLabel}: 16 звёзд`)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: ru.imageGeneration.generate })).toBeDisabled();
    expect(webBrowserMutation).not.toHaveBeenCalled();
  });

  it("updates the preview price for a quality change but not for a prompt edit", async () => {
    vi.mocked(loadImageModelCatalog).mockResolvedValueOnce(multipleModelsResponse);
    render(<ImageGenerationPanel />);

    await screen.findByRole("textbox", { name: ru.imageGeneration.promptLabel });
    expect(screen.getByLabelText(`${ru.imageGeneration.priceLabel}: 12 звёзд`)).toBeInTheDocument();

    selectQuality("2K");
    expect(screen.getByLabelText(`${ru.imageGeneration.priceLabel}: 24 звезды`)).toBeInTheDocument();

    fireEvent.change(screen.getByRole("textbox", { name: ru.imageGeneration.promptLabel }), { target: { value: "new prompt" } });
    expect(screen.getByLabelText(`${ru.imageGeneration.priceLabel}: 24 звезды`)).toBeInTheDocument();
    expect(webBrowserMutation).not.toHaveBeenCalled();
  });

  it("updates the total price and sends the selected output count", async () => {
    const promptInput = await renderReadyEditor();
    vi.mocked(webBrowserMutation).mockResolvedValue(
      Response.json({ job: { ...job, cost_estimate: 32 }, balance: 104, can_afford: true }, { status: 201 }),
    );

    expect(screen.getByText("1 / 4")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: ru.imageGeneration.increaseOutputCount }));
    expect(screen.getByText("2 / 4")).toBeVisible();
    expect(screen.getByLabelText(`${ru.imageGeneration.priceLabel}: 32 звезды`)).toBeVisible();

    fireEvent.change(promptInput, { target: { value: job.prompt } });
    fireEvent.click(getGenerateButton());

    await screen.findByRole("heading", { name: ru.imageGeneration.confirmationTitle });
    expect(webBrowserMutation).toHaveBeenCalledWith(
      "/web/v1/image-jobs/prepare",
      expect.objectContaining({
        body: JSON.stringify({
          prompt: job.prompt,
          model_id: "nano-banana-2",
          image_quality: "1K",
          aspect_ratio: "16:9",
          output_count: 2,
        }),
      }),
    );
  });

  it("publishes the initial image model to the persistent workspace selection", async () => {
    vi.mocked(loadImageModelCatalog).mockResolvedValueOnce(multipleModelsResponse);
    render(
      <WorkspaceModelSelectionProvider>
        <ImageGenerationPanel />
        <WorkspaceModelSelectionProbe />
      </WorkspaceModelSelectionProvider>,
    );
    await screen.findByRole("textbox", { name: ru.imageGeneration.promptLabel });
    expect(screen.getByText("first-model", { selector: "output" })).toBeInTheDocument();
  });

  it("adopts a valid model selected from the floating workspace selector", async () => {
    vi.mocked(loadImageModelCatalog).mockResolvedValueOnce(multipleModelsResponse);
    render(
      <WorkspaceModelSelectionProvider>
        <ImageGenerationPanel />
        <WorkspaceModelSelectionProbe />
      </WorkspaceModelSelectionProvider>,
    );
    await screen.findByRole("textbox", { name: ru.imageGeneration.promptLabel });

    fireEvent.click(screen.getByRole("button", { name: "Выбрать Nano Banana 2" }));

    await waitFor(() => {
      expect(getQualityButton("2K")).toBeVisible();
    });
    expect(screen.getByLabelText(`${ru.imageGeneration.priceLabel}: 60 звёзд`)).toBeInTheDocument();
  });

  it("selects a known requested model when the direct editor loads", async () => {
    vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams("model=nano-banana-2") as never);
    vi.mocked(loadImageModelCatalog).mockResolvedValueOnce(multipleModelsResponse);
    render(<ImageGenerationPanel />);

    await screen.findByRole("textbox", { name: ru.imageGeneration.promptLabel });
    expect(getQualityButton("2K")).toBeVisible();
    expect(screen.getByLabelText(`${ru.imageGeneration.priceLabel}: 60 звёзд`)).toBeInTheDocument();
  });

  it("restores every image setting from an expired-generation retry link", async () => {
    vi.mocked(useSearchParams).mockReturnValue(
      new URLSearchParams("model=nano-banana-2&quality=2K&prompt=night+city+after+rain") as never,
    );
    vi.mocked(loadImageModelCatalog).mockResolvedValueOnce(modelsResponse);
    render(<ImageGenerationPanel />);

    expect(await screen.findByRole("textbox", { name: ru.imageGeneration.promptLabel })).toHaveValue("night city after rain");
    expect(getQualityButton("2K")).toBeVisible();
  });

  it("falls back to the first model and its default quality for an unknown requested model", async () => {
    vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams("model=unknown-model") as never);
    vi.mocked(loadImageModelCatalog).mockResolvedValueOnce(multipleModelsResponse);
    render(<ImageGenerationPanel />);

    await screen.findByRole("textbox", { name: ru.imageGeneration.promptLabel });
    expect(getQualityButton("1K")).toBeVisible();
    expect(screen.getByLabelText(`${ru.imageGeneration.priceLabel}: 12 звёзд`)).toBeInTheDocument();
  });

  it("uses only explicit public inputs and shows the server-calculated confirmation", async () => {
    const promptInput = await renderReadyEditor();
    vi.mocked(webBrowserMutation).mockResolvedValue(
      Response.json({ job, balance: 104, can_afford: true }, { status: 201 }),
    );

    fireEvent.change(promptInput, { target: { value: job.prompt } });
    selectQuality("2K");
    fireEvent.click(screen.getByRole("button", { name: "Соотношение сторон: 16:9" }));
    fireEvent.click(screen.getByRole("radio", { name: "4:5" }));
    fireEvent.click(getGenerateButton());

    await screen.findByRole("heading", { name: ru.imageGeneration.confirmationTitle });
    expect(webBrowserMutation).toHaveBeenCalledWith("/web/v1/image-jobs/prepare", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Idempotency-Key": "11111111-1111-4111-8111-111111111111",
      },
      body: JSON.stringify({
        prompt: job.prompt,
        model_id: "nano-banana-2",
        image_quality: "2K",
        aspect_ratio: "4:5",
        output_count: 1,
      }),
    });
    expect(screen.getAllByLabelText("60 звёзд").length).toBeGreaterThan(0);
    expect(screen.getByLabelText("104 звезды")).toBeInTheDocument();
    expect(screen.queryByText(/provider|model_code|pricing_snapshot/i)).not.toBeInTheDocument();
  });

  it("preserves the prepared job and shows a neutral balance state after a 402", async () => {
    const promptInput = await renderReadyEditor();
    vi.mocked(webBrowserMutation)
      .mockResolvedValueOnce(Response.json({ job, balance: 10, can_afford: false }, { status: 201 }))
      .mockResolvedValueOnce(Response.json({ job: { ...job, status: "awaiting_payment" } }, { status: 402 }));

    fireEvent.change(promptInput, { target: { value: job.prompt } });
    fireEvent.click(getGenerateButton());
    await screen.findByRole("heading", { name: ru.imageGeneration.confirmationTitle });
    fireEvent.click(screen.getByRole("button", { name: new RegExp(ru.imageGeneration.confirm) }));

    expect(await screen.findByRole("alert")).toHaveTextContent(ru.imageGeneration.insufficientBalance);
    expect(screen.getAllByLabelText("60 звёзд").length).toBeGreaterThan(0);
    expect(webBrowserMutation).toHaveBeenCalledTimes(2);
  });

  it("hides the stale balance during a 402 refresh and then shows the current balance", async () => {
    let finish!: (response: Response) => void;
    const promptInput = await renderReadyEditor();
    vi.mocked(webBrowserMutation)
      .mockResolvedValueOnce(Response.json({ job, balance: 104, can_afford: true }, { status: 201 }))
      .mockResolvedValueOnce(Response.json({ job: { ...job, status: "awaiting_payment" } }, { status: 402 }));
    vi.mocked(webBrowserFetch).mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    fireEvent.change(promptInput, { target: { value: job.prompt } });
    fireEvent.click(getGenerateButton());
    await screen.findByRole("heading", { name: ru.imageGeneration.confirmationTitle });
    fireEvent.click(screen.getByRole("button", { name: new RegExp(ru.imageGeneration.confirm) }));
    await waitFor(() => expect(screen.queryByLabelText("104 звезды")).toBeNull());
    expect(screen.queryByLabelText("44 звезды")).toBeNull();
    expect(screen.getAllByLabelText("60 звёзд").length).toBeGreaterThan(0);
    finish(Response.json({ balance: 10 }));
    expect(await screen.findByRole("alert")).toHaveTextContent(ru.imageGeneration.insufficientBalance);
    expect(screen.getByLabelText("10 звёзд")).toBeVisible();
    expect(webBrowserFetch).toHaveBeenCalledWith("/web/v1/balance", { cache: "no-store" });
  });

  it.each([503, 200])("keeps an unknown balance after a failed or malformed 402 balance refresh (%i)", async status => {
    const promptInput = await renderReadyEditor();
    vi.mocked(webBrowserMutation)
      .mockResolvedValueOnce(Response.json({ job, balance: 104, can_afford: true }, { status: 201 }))
      .mockResolvedValueOnce(Response.json({ job: { ...job, status: "awaiting_payment" } }, { status: 402 }));
    vi.mocked(webBrowserFetch).mockResolvedValueOnce(Response.json({ balance: "invalid" }, { status }));
    fireEvent.change(promptInput, { target: { value: job.prompt } });
    fireEvent.click(getGenerateButton());
    await screen.findByRole("heading", { name: ru.imageGeneration.confirmationTitle });
    fireEvent.click(screen.getByRole("button", { name: new RegExp(ru.imageGeneration.confirm) }));
    await screen.findByRole("alert");
    expect(screen.queryByLabelText("104 звезды")).toBeNull();
    expect(screen.queryByLabelText("44 звезды")).toBeNull();
    expect(screen.getAllByText("—")).toHaveLength(2);
  });

  it("invalidates old balance figures even if the activation402 body is malformed", async () => {
    const promptInput = await renderReadyEditor();
    vi.mocked(webBrowserMutation)
      .mockResolvedValueOnce(Response.json({ job, balance: 104, can_afford: true }, { status: 201 }))
      .mockResolvedValueOnce(Response.json({ error: "insufficient credits" }, { status: 402 }));
    fireEvent.change(promptInput, { target: { value: job.prompt } });
    fireEvent.click(getGenerateButton());
    await screen.findByRole("heading", { name: ru.imageGeneration.confirmationTitle });
    fireEvent.click(screen.getByRole("button", { name: new RegExp(ru.imageGeneration.confirm) }));
    expect(await screen.findByRole("alert")).toHaveTextContent(ru.imageGeneration.activationFailure);
    expect(screen.queryByLabelText("104 звезды")).toBeNull();
    expect(screen.queryByLabelText("44 звезды")).toBeNull();
    expect(screen.getAllByText("—")).toHaveLength(2);
  });

  it("clears an expired preparation intent after a 409 so the next prepare uses a new key", async () => {
    vi.mocked(crypto.randomUUID)
      .mockReturnValueOnce("11111111-1111-4111-8111-111111111111")
      .mockReturnValueOnce("22222222-2222-4222-8222-222222222222");
    const promptInput = await renderReadyEditor();
    vi.mocked(webBrowserMutation)
      .mockResolvedValueOnce(Response.json({ error: "image generation preparation conflict" }, { status: 409 }))
      .mockResolvedValueOnce(Response.json({ job, balance: 104, can_afford: true }, { status: 201 }));

    fireEvent.change(promptInput, { target: { value: job.prompt } });
    fireEvent.click(getGenerateButton());
    await screen.findByRole("alert");
    fireEvent.click(getGenerateButton());

    await screen.findByRole("heading", { name: ru.imageGeneration.confirmationTitle });
    expect(webBrowserMutation).toHaveBeenNthCalledWith(1, "/web/v1/image-jobs/prepare", expect.objectContaining({
      headers: expect.objectContaining({ "X-Idempotency-Key": "11111111-1111-4111-8111-111111111111" }),
    }));
    expect(webBrowserMutation).toHaveBeenNthCalledWith(2, "/web/v1/image-jobs/prepare", expect.objectContaining({
      headers: expect.objectContaining({ "X-Idempotency-Key": "22222222-2222-4222-8222-222222222222" }),
    }));
  });

  it("keeps a preparation intent after a transient prepare failure", async () => {
    const promptInput = await renderReadyEditor();
    vi.mocked(webBrowserMutation)
      .mockResolvedValueOnce(Response.json({ error: "temporarily unavailable" }, { status: 503 }))
      .mockResolvedValueOnce(Response.json({ job, balance: 104, can_afford: true }, { status: 201 }));

    fireEvent.change(promptInput, { target: { value: job.prompt } });
    fireEvent.click(getGenerateButton());
    await screen.findByRole("alert");
    fireEvent.click(getGenerateButton());

    await screen.findByRole("heading", { name: ru.imageGeneration.confirmationTitle });
    expect(webBrowserMutation).toHaveBeenNthCalledWith(1, "/web/v1/image-jobs/prepare", expect.objectContaining({
      headers: expect.objectContaining({ "X-Idempotency-Key": "11111111-1111-4111-8111-111111111111" }),
    }));
    expect(webBrowserMutation).toHaveBeenNthCalledWith(2, "/web/v1/image-jobs/prepare", expect.objectContaining({
      headers: expect.objectContaining({ "X-Idempotency-Key": "11111111-1111-4111-8111-111111111111" }),
    }));
  });

  it("clears an expired confirmation after a 409 and starts a new preparation", async () => {
    vi.mocked(crypto.randomUUID)
      .mockReturnValueOnce("11111111-1111-4111-8111-111111111111")
      .mockReturnValueOnce("22222222-2222-4222-8222-222222222222");
    const promptInput = await renderReadyEditor();
    vi.mocked(webBrowserMutation)
      .mockResolvedValueOnce(Response.json({ job, balance: 104, can_afford: true }, { status: 201 }))
      .mockResolvedValueOnce(Response.json({ error: "image generation preparation conflict" }, { status: 409 }))
      .mockResolvedValueOnce(Response.json({ job, balance: 104, can_afford: true }, { status: 201 }));

    fireEvent.change(promptInput, { target: { value: job.prompt } });
    fireEvent.click(getGenerateButton());
    await screen.findByRole("heading", { name: ru.imageGeneration.confirmationTitle });
    fireEvent.click(screen.getByRole("button", { name: new RegExp(ru.imageGeneration.confirm) }));

    await screen.findByRole("textbox", { name: ru.imageGeneration.promptLabel });
    fireEvent.click(getGenerateButton());

    await screen.findByRole("heading", { name: ru.imageGeneration.confirmationTitle });
    expect(webBrowserMutation).toHaveBeenNthCalledWith(1, "/web/v1/image-jobs/prepare", expect.objectContaining({
      headers: expect.objectContaining({ "X-Idempotency-Key": "11111111-1111-4111-8111-111111111111" }),
    }));
    expect(webBrowserMutation).toHaveBeenNthCalledWith(3, "/web/v1/image-jobs/prepare", expect.objectContaining({
      headers: expect.objectContaining({ "X-Idempotency-Key": "22222222-2222-4222-8222-222222222222" }),
    }));
  });

  it("keeps the confirmation after a transient activation failure", async () => {
    const promptInput = await renderReadyEditor();
    vi.mocked(webBrowserMutation)
      .mockResolvedValueOnce(Response.json({ job, balance: 104, can_afford: true }, { status: 201 }))
      .mockResolvedValueOnce(Response.json({ error: "temporarily unavailable" }, { status: 503 }));

    fireEvent.change(promptInput, { target: { value: job.prompt } });
    fireEvent.click(getGenerateButton());
    await screen.findByRole("heading", { name: ru.imageGeneration.confirmationTitle });
    fireEvent.click(screen.getByRole("button", { name: new RegExp(ru.imageGeneration.confirm) }));

    expect(await screen.findByRole("alert")).toHaveTextContent(ru.imageGeneration.activationFailure);
    expect(screen.getByRole("heading", { name: ru.imageGeneration.confirmationTitle })).toBeInTheDocument();
  });

  it("emits the activated job without reloading the workspace", async () => {
    const onJobChange = vi.fn();
    vi.mocked(loadImageModelCatalog).mockResolvedValueOnce(modelsResponse);
    vi.mocked(webBrowserMutation)
      .mockResolvedValueOnce(Response.json({ job, balance: 104, can_afford: true }, { status: 201 }))
      .mockResolvedValueOnce(Response.json({ job: { ...job, status: "queued" } }, { status: 200 }));
    render(<ImageGenerationPanel onJobChange={onJobChange} />);

    fireEvent.change(await screen.findByRole("textbox", { name: ru.imageGeneration.promptLabel }), {
      target: { value: job.prompt },
    });
    fireEvent.click(getGenerateButton());
    await screen.findByRole("heading", { name: ru.imageGeneration.confirmationTitle });
    fireEvent.click(screen.getByRole("button", { name: new RegExp(ru.imageGeneration.confirm) }));

    await vi.waitFor(() => expect(onJobChange).toHaveBeenCalledWith(expect.objectContaining({ status: "queued" })));
  });

  it("reads the submitted job until it succeeds and renders only a platform artifact URL", async () => {
    const promptInput = await renderReadyEditor();
    vi.mocked(webBrowserMutation)
      .mockResolvedValueOnce(Response.json({ job, balance: 104, can_afford: true }, { status: 201 }))
      .mockResolvedValueOnce(Response.json({ job: { ...job, status: "queued" } }, { status: 200 }));
    vi.mocked(webBrowserFetch)
      .mockResolvedValueOnce(Response.json({ job: { ...job, status: "succeeded" } }))
      .mockResolvedValueOnce(
        Response.json({
          job_id: job.id,
          status: "succeeded",
          artifacts: [
            {
              id: "4e9defcb-59d7-4d45-bc2e-7cdb770ad729",
              mime_type: "image/png",
              size_bytes: 42,
              width: 1024,
              height: 1024,
            },
          ],
        }),
      );

    fireEvent.change(promptInput, { target: { value: job.prompt } });
    fireEvent.click(getGenerateButton());
    await screen.findByRole("heading", { name: ru.imageGeneration.confirmationTitle });
    fireEvent.click(screen.getByRole("button", { name: new RegExp(ru.imageGeneration.confirm) }));
    await screen.findByRole("heading", { name: ru.imageGeneration.statusTitle });
    fireEvent.click(screen.getByRole("button", { name: ru.imageGeneration.statusRefresh }));

    const image = await screen.findByRole("img", { name: ru.imageGeneration.resultImageAlt });
    expect(image).toHaveAttribute("src", "/web/v1/image-artifacts/4e9defcb-59d7-4d45-bc2e-7cdb770ad729");
    expect(screen.queryByRole("button", { name: ru.imageGeneration.statusRefresh })).not.toBeInTheDocument();
    expect(screen.queryByText("https://objects.example.test/private-key")).not.toBeInTheDocument();
  });

  it("keeps manual refresh available when a successful job result fails schema validation", async () => {
    const promptInput = await renderReadyEditor();
    const artifact = {
      id: "4e9defcb-59d7-4d45-bc2e-7cdb770ad729",
      mime_type: "image/png",
      size_bytes: 42,
      width: 1024,
      height: 1024,
    };
    vi.mocked(webBrowserMutation)
      .mockResolvedValueOnce(Response.json({ job, balance: 104, can_afford: true }, { status: 201 }))
      .mockResolvedValueOnce(Response.json({ job: { ...job, status: "queued" } }, { status: 200 }));
    vi.mocked(webBrowserFetch)
      .mockResolvedValueOnce(Response.json({ job: { ...job, status: "succeeded" } }))
      .mockResolvedValueOnce(Response.json({ job_id: job.id, status: "succeeded", artifacts: [] }))
      .mockResolvedValueOnce(Response.json({ job: { ...job, status: "succeeded" } }))
      .mockResolvedValueOnce(Response.json({ job_id: job.id, status: "succeeded", artifacts: [artifact] }));

    fireEvent.change(promptInput, { target: { value: job.prompt } });
    fireEvent.click(getGenerateButton());
    await screen.findByRole("heading", { name: ru.imageGeneration.confirmationTitle });
    fireEvent.click(screen.getByRole("button", { name: new RegExp(ru.imageGeneration.confirm) }));
    await screen.findByRole("heading", { name: ru.imageGeneration.statusTitle });
    fireEvent.click(screen.getByRole("button", { name: ru.imageGeneration.statusRefresh }));

    expect(await screen.findByRole("alert")).toHaveTextContent(ru.imageGeneration.resultFailure);
    await waitFor(() => expect(webBrowserFetch).toHaveBeenCalledTimes(2));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(webBrowserFetch).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("button", { name: ru.imageGeneration.statusRefresh })).toBeInTheDocument();
    expect(screen.queryByText(ru.imageGeneration.statusFailure)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: ru.imageGeneration.statusRefresh }));

    expect(await screen.findByRole("img", { name: ru.imageGeneration.resultImageAlt })).toHaveAttribute(
      "src",
      "/web/v1/image-artifacts/4e9defcb-59d7-4d45-bc2e-7cdb770ad729",
    );
  });
});

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { GenerationCatalogProvider } from "@/features/models/GenerationCatalogProvider";
import { WorkspaceModelSelectionProvider } from "@/features/models/WorkspaceModelSelection/WorkspaceModelSelection";
import { WorkspaceModelSelector } from "@/features/models/WorkspaceModelSelector/WorkspaceModelSelector";
import { MusicModelSelector } from "./MusicModelSelector";
import type { MusicModelID, MusicWorkspaceModel } from "./MusicWorkspace";

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/ru/app/music",
  useSearchParams: () => new URLSearchParams("model=suno_v6"),
  useRouter: () => ({ push }),
}));

afterEach(cleanup);

const models: readonly MusicWorkspaceModel[] = [
  { id: "suno_v6", name: "Suno V6", enabled: true, availability: "available" },
  { id: "suno_v6_wild", name: "Suno V6 Wild", enabled: false, availability: "unverified", statusReason: "Проверяем модель" },
  { id: "lyria_3_5", name: "Lyria 3.5", enabled: true, availability: "available" },
];

it("searches the supplied music catalogue and selects an available model by its original ID", () => {
  const select = vi.fn();
  render(<MusicModelSelector models={models} selectedModelId="suno_v6" disabled={false} onSelect={select} />);
  fireEvent.click(screen.getByRole("button", { name: "Модель генерации музыки" }));
  const dialog = screen.getByRole("dialog", { name: "Модель генерации музыки" });
  const unavailable = within(dialog).getByRole("button", { name: /Suno V6 Wild/ });
  expect(unavailable).toBeDisabled();
  fireEvent.click(unavailable);
  expect(select).not.toHaveBeenCalled();
  fireEvent.change(within(dialog).getByRole("searchbox"), { target: { value: "Lyria" } });
  expect(within(dialog).queryByRole("button", { name: /Suno/ })).not.toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole("button", { name: /Lyria 3.5/ }));
  expect(select).toHaveBeenCalledExactlyOnceWith("lyria_3_5");
});

it("blocks opening the selector while the workspace is busy or has no music models", () => {
  const select = vi.fn();
  const view = render(<MusicModelSelector models={models} selectedModelId="suno_v6" disabled onSelect={select} />);
  expect(screen.getByRole("button")).toBeDisabled();
  fireEvent.click(screen.getByRole("button"));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  view.rerender(<MusicModelSelector models={[]} selectedModelId="suno_v6" disabled={false} onSelect={select} />);
  expect(screen.getByRole("button")).toBeDisabled();
  expect(select).not.toHaveBeenCalled();
});

it("synchronizes the header with both music pickers while keeping the general catalog in the header", async () => {
  function Editor() {
    const [selectedModelId, setSelectedModelId] = useState<MusicModelID>("suno_v6");
    return <MusicModelSelector models={models} selectedModelId={selectedModelId} disabled={false} onSelect={setSelectedModelId} />;
  }
  render(<GenerationCatalogProvider initial={{
    categoryErrors: {}, default_model_id: "gpt-image-2",
    items: [{ id: "gpt-image-2", name: "GPT Image 2", category: "images", categories: ["images"], description: "",
      quality_options: ["1K"], price_by_quality: { "1K": 5 }, default_quality: "1K",
      supports_reference_image: false, max_reference_images: 0 }],
  }}>
    <WorkspaceModelSelectionProvider>
      <header><WorkspaceModelSelector /></header>
      <Editor />
    </WorkspaceModelSelectionProvider>
  </GenerationCatalogProvider>);
  const header = within(screen.getByRole("banner"));
  const music = screen.getByRole("button", { name: "Модель генерации музыки" });
  fireEvent.click(music);
  const musicMenu = within(screen.getByRole("dialog", { name: "Модель генерации музыки" }));
  expect(musicMenu.queryByRole("button", { name: /GPT Image/ })).not.toBeInTheDocument();
  fireEvent.click(musicMenu.getByRole("button", { name: /Lyria 3.5/ }));
  expect(music).toHaveTextContent("Lyria 3.5");

  fireEvent.click(await header.findByRole("button", { name: /Lyria 3.5/ }));
  const headerMenu = within(screen.getByRole("dialog", { name: "Выбор нейросети" }));
  expect(headerMenu.getByRole("button", { name: /GPT Image 2/ })).toBeVisible();
  const audio = within(headerMenu.getByRole("region", { name: "Аудио" }));
  expect(audio.getByRole("button", { name: /Suno V6 Wild/ })).toBeDisabled();
  fireEvent.click(audio.getByRole("button", { name: /^Suno V6(?! Wild)/ }));
  expect(music).toHaveTextContent("Suno V6");
  expect(await header.findByRole("button", { name: /Выбрана нейросеть Suno V6/ })).toBeVisible();
  expect(push).not.toHaveBeenCalled();
});

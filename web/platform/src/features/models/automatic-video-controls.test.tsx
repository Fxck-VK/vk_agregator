import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import catalog from "@/features/session/model-catalog.preview.json";
import { parseModelCatalog } from "./model-catalog-contract";
import { resolveGenerationOptions, useGenerationControls } from "./generation-options";
import type { GenerationModel } from "./generation-model-catalog";

afterEach(cleanup);

it("shows automatic duration with a fixed quote and repairs a saved manual duration", () => {
  const candidate = parseModelCatalog(catalog).items.find(item => item.id === "gemini_omni_flash_preview")!;
  const video = { ...candidate.operations[0].video!, id: candidate.id, name: candidate.name, description: candidate.description, category: "video" } as GenerationModel;
  const resolved = resolveGenerationOptions(video, { duration_sec: 5 });
  expect(resolved.options.duration_sec).toBe(10);
  expect(resolved.cost).toBe(530);
  function Controls() { return useGenerationControls(video, false, () => {}).controls; }
  render(<Controls />);
  expect(screen.getByRole("button", { name: /Авто, 3–10 с · фиксированная цена/ })).toBeDisabled();
  expect(screen.queryByRole("button", { name: "Длительность: 10 с" })).not.toBeInTheDocument();
});

it("hides resolution choices for automatic video resolution while ordinary video keeps them", () => {
  const base = {
    category: "video" as const,
    description: "Video",
    id: "runway_gen4_5",
    name: "Runway",
    allowed_resolutions: ["720p"],
    allowed_durations_sec: [5],
    allowed_aspect_ratios: ["16:9"],
    default_resolution: "720p",
    default_duration_sec: 5,
    default_aspect_ratio: "16:9",
    price_by_option: { "720p:5": 40 },
    variants: [{ resolution: "720p", duration_sec: 5, aspect_ratio: "16:9", fps: null, audio: null }],
  } satisfies Extract<GenerationModel, { category: "video" }>;
  function Controls({ model }: { model: GenerationModel }) {
    return useGenerationControls(model, false, () => {}).controls;
  }

  const { rerender } = render(<Controls model={{ ...base, automatic_resolution: true }} />);

  expect(resolveGenerationOptions({ ...base, automatic_resolution: true }, { resolution: "1080p" }).options).toMatchObject({ resolution: "720p" });
  expect(screen.queryByRole("button", { name: /^Разрешение:/ })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Длительность: 5 с" })).toBeEnabled();

  rerender(<Controls model={{ ...base, id: "veo_manual", allowed_resolutions: ["720p", "1080p"] }} />);

  expect(screen.getByRole("button", { name: "Разрешение: 720p" })).toBeEnabled();
});

it("scrolls through priced durations and recomputes the allowed set when resolution changes", () => {
  const model = {
    category: "video", id: "test-video", name: "Video", description: "Video",
    allowed_resolutions: ["720p", "1080p"], allowed_durations_sec: [8, 2, 4, 6], allowed_aspect_ratios: ["16:9"],
    default_resolution: "720p", default_duration_sec: 4, default_aspect_ratio: "16:9",
    price_by_option: { "720p:2": 10, "720p:4": 20, "720p:6": 0, "720p:8": 40, "1080p:8": 80 },
  } satisfies GenerationModel;
  function Controls() {
    const { controls, cost } = useGenerationControls(model, false, () => {});
    return <>{controls}<output>{cost}</output></>;
  }
  render(<Controls />);

  fireEvent.click(screen.getByRole("button", { name: "Длительность: 4 с" }));
  const wheel = screen.getByRole("listbox", { name: "Длительность" });
  expect(wheel).toHaveFocus();
  expect(within(wheel).getAllByRole("option").map(item => item.textContent)).toEqual(["2 с", "4 с", "8 с"]);
  fireEvent.keyDown(wheel, { key: "ArrowDown" });
  expect(within(wheel).getByRole("option", { selected: true, name: "8 с" })).toBeVisible();
  expect(screen.getByRole("status")).toHaveTextContent("40");
  fireEvent.keyDown(wheel, { key: "Enter" });
  expect(screen.getByRole("button", { name: "Длительность: 8 с" })).toHaveFocus();

  fireEvent.click(screen.getByRole("button", { name: "Разрешение: 720p" }));
  fireEvent.click(screen.getByRole("radio", { name: "1080p" }));
  fireEvent.click(screen.getByRole("button", { name: "Длительность: 8 с" }));
  expect(within(screen.getByRole("listbox", { name: "Длительность" })).getAllByRole("option").map(item => item.textContent)).toEqual(["8 с"]);
});

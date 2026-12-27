import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ru } from "@/i18n/ru";
import previewCatalog from "@/features/session/model-catalog.preview.json";
import { parseModelCatalog, projectChatModelCatalog } from "../model-catalog-contract";

import { ModelSelector, type ModelSelectorModel } from "./ModelSelector";
import { chatModelForSelector } from "../chat-model-selector";
import { LocaleProvider } from "@/i18n/LocaleProvider";

const taskModels: readonly ModelSelectorModel[] = [
  {
    categories: ["popular", "video-audio"],
    category: "video",
    id: "video-generator",
    name: "Генератор видео",
  },
  {
    categories: ["popular", "video-audio"],
    category: "video",
    id: "google-veo-3-1",
    name: "Google Veo 3.1",
  },
  {
    categories: ["popular", "video-audio"],
    category: "video",
    id: "kling-3",
    name: "Kling 3.0",
  },
];

function popularOptions(dialog = screen.getByRole("dialog")) {
  return within(within(dialog).getByRole("region", { name: "Популярные" }));
}

describe("ModelSelector", () => {
  afterEach(cleanup);

  it.each(["ru", "en"] as const)("accepts Russian search with a localized results heading (%s)", locale => {
    const model: ModelSelectorModel = { id: "nano_banana_pro", name: "Nano Banana Pro", category: "images", categories: ["images"] };
    render(<LocaleProvider locale={locale}><ModelSelector models={[model]} selectedModelId={model.id} onSelect={vi.fn()} /></LocaleProvider>);
    fireEvent.click(screen.getByRole("button"));
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "нана банана про" } });
    expect(screen.getByRole("heading", { name: locale === "ru" ? "Результаты поиска" : "Search results" })).toBeInTheDocument();
    expect(within(screen.getByRole("dialog")).getByRole("button", { name: /^Nano Banana Pro/ })).toBeInTheDocument();
  });

  it("cycles through the search and enabled results in both directions", () => {
    const onSelect = vi.fn();
    const models: ModelSelectorModel[] = [
      { id: "nano_banana_2", name: "Nano Banana 2", category: "images", categories: ["images"] },
      { id: "nano_banana_archived", name: "Nano Banana Archived", category: "images", categories: ["images"], disabled: true },
      { id: "nano_banana_pro", name: "Nano Banana Pro", category: "images", categories: ["images"] },
    ];
    render(<ModelSelector models={models} onSelect={onSelect} selectedModelId={models[0].id} renderInPortal />);
    const trigger = screen.getByRole("button");
    fireEvent.click(trigger);
    const search = screen.getByRole("searchbox");
    fireEvent.change(search, { target: { value: "nano banana" } });
    const results = within(screen.getByRole("region", { name: "Результаты поиска" }));
    const first = results.getByRole("button", { name: /^Nano Banana 2/ });
    const last = results.getByRole("button", { name: /^Nano Banana Pro/ });
    const viewport = screen.getByRole("region", { name: ru.modelSelector.feedLabel });

    fireEvent.keyDown(search, { key: "ArrowDown" });
    expect(first).toHaveFocus();
    fireEvent.keyDown(first, { key: "ArrowDown" });
    expect(last).toHaveFocus();
    viewport.scrollTop = 180;
    fireEvent.keyDown(last, { key: "ArrowDown" });
    expect(search).toHaveFocus();
    expect(viewport.scrollTop).toBe(0);
    expect(search).toHaveValue("nano banana");
    fireEvent.keyDown(search, { key: "ArrowDown" });
    expect(first).toHaveFocus();

    fireEvent.keyDown(first, { key: "ArrowUp" });
    expect(search).toHaveFocus();
    fireEvent.keyDown(search, { key: "ArrowUp" });
    expect(last).toHaveFocus();
    fireEvent.keyDown(last, { key: "ArrowUp" });
    expect(first).toHaveFocus();
    fireEvent.keyDown(first, { key: "ArrowUp" });
    expect(search).toHaveFocus();

    fireEvent.keyDown(search, { key: "Enter" });
    expect(onSelect).not.toHaveBeenCalled();
    fireEvent.keyDown(search, { key: "ArrowUp" });
    fireEvent.click(last);
    expect(onSelect).toHaveBeenCalledExactlyOnceWith(models[2]);
    expect(trigger).toHaveFocus();
  });

  it.each(["ru", "en"] as const)("renders fallback prices with the shared star in inline and tooltip descriptions (%s)", locale => {
    const model = chatModelForSelector({ id: "priced-model", name: "Priced model", categories: ["text"], estimate_credits: 20, max_output_tokens: 2048 });
    const props = { models: [model], onSelect: vi.fn(), selectedModelId: model.id };
    const view = render(<LocaleProvider locale={locale}><ModelSelector {...props} /></LocaleProvider>);
    fireEvent.click(screen.getByRole("button"));
    const option = within(screen.getByRole("dialog")).getAllByRole("button", { name: /^Priced model/ })[0];
    expect(within(option).getByTestId("credit-star-icon")).toBeVisible();
    expect(option).toHaveTextContent(locale === "ru" ? "20 за ответ · до 2 048 токенов ответа" : "20 per response · up to 2,048 output tokens");
    expect(option).not.toHaveTextContent(locale === "ru" ? "20 токенов" : "20 tokens");
    view.rerender(<LocaleProvider locale={locale}><ModelSelector {...props} descriptionMode="tooltip" /></LocaleProvider>);
    fireEvent.pointerEnter(option, { pointerType: "mouse" });
    expect(within(screen.getByRole("tooltip")).getByTestId("credit-star-icon")).toBeVisible();
  });

  it("omits technical capability details even when the selected model has them", () => {
    const text = projectChatModelCatalog(parseModelCatalog(previewCatalog)).items.find((model) => model.id === "gpt_5_6_terra")!;
    const model: ModelSelectorModel = { ...text, category: "text" };
    render(<ModelSelector models={[model]} onSelect={vi.fn()} selectedModelId={model.id} />);
    fireEvent.click(screen.getByRole("button", { name: /Выбрана нейросеть/ }));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.queryByText("Возможности модели")).not.toBeInTheDocument();
    expect(dialog.queryByText("В этом интерфейсе")).not.toBeInTheDocument();
    expect(dialog.queryByText("В API провайдера")).not.toBeInTheDocument();
    expect(popularOptions().getByRole("button", { name: new RegExp(model.name) })).toBeVisible();
  });

  it("keeps descriptions inline by default, including on hover", () => {
    const model = { ...taskModels[0], description: "Описание возможностей модели" };
    render(<ModelSelector models={[model]} onSelect={vi.fn()} selectedModelId={model.id} />);
    fireEvent.click(screen.getByRole("button", { name: /Выбрана нейросеть/ }));
    const option = popularOptions().getByRole("button", { name: /Генератор видео/ });
    expect(within(option).getByText(model.description)).toBeVisible();
    fireEvent.pointerEnter(option, { pointerType: "mouse" });
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("shows tooltip descriptions outside the scrolling dialog without changing selection", () => {
    const model = { ...taskModels[0], description: "Описание возможностей модели" };
    const onSelect = vi.fn();
    render(<ModelSelector descriptionMode="tooltip" models={[model]} onSelect={onSelect} selectedModelId={model.id} renderInPortal />);
    fireEvent.click(screen.getByRole("button", { name: /Выбрана нейросеть/ }));
    const dialog = screen.getByRole("dialog");
    const option = popularOptions(dialog).getByRole("button", { name: model.name });
    expect(option).toHaveAccessibleDescription(model.description);
    expect(within(option).getByText(model.description)).not.toBeVisible();
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();

    fireEvent.pointerEnter(option, { pointerType: "mouse" });
    const tooltip = screen.getByRole("tooltip");
    expect(tooltip).toHaveTextContent(model.description);
    expect(dialog).not.toContainElement(tooltip);
    expect(onSelect).not.toHaveBeenCalled();
    fireEvent.pointerLeave(option, { pointerType: "mouse" });
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();

    fireEvent.focus(option);
    expect(screen.getByRole("tooltip")).toHaveTextContent(model.description);
    fireEvent.scroll(within(dialog).getByRole("region", { name: ru.modelSelector.feedLabel }));
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    fireEvent.blur(option);
    fireEvent.focus(option);
    expect(screen.getByRole("tooltip")).toBeInTheDocument();
    fireEvent.click(option);
    expect(onSelect).toHaveBeenCalledExactlyOnceWith(model);
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("dismisses a model description when filtering or closing the selector", () => {
    const model = { ...taskModels[0], description: "Описание возможностей модели" };
    render(<ModelSelector descriptionMode="tooltip" models={[model]} onSelect={vi.fn()} selectedModelId={model.id} />);
    const trigger = screen.getByRole("button", { name: /Выбрана нейросеть/ });
    fireEvent.click(trigger);
    fireEvent.pointerEnter(popularOptions().getByRole("button", { name: model.name }));
    expect(screen.getByRole("tooltip")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "missing" } });
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "" } });
    fireEvent.focus(popularOptions().getByRole("button", { name: model.name }));
    expect(screen.getByRole("tooltip")).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
  });

  it("shows only the latest description when pointer hover follows keyboard focus", () => {
    render(<ModelSelector descriptionMode="tooltip" models={taskModels} onSelect={vi.fn()} selectedModelId={taskModels[0].id} />);
    fireEvent.click(screen.getByRole("button", { name: /Выбрана нейросеть/ }));
    const dialog = screen.getByRole("dialog");
    fireEvent.focus(popularOptions(dialog).getByRole("button", { name: taskModels[0].name }));
    fireEvent.pointerEnter(popularOptions(dialog).getByRole("button", { name: taskModels[1].name }));
    expect(screen.getAllByRole("tooltip")).toHaveLength(1);
    expect(screen.getByRole("tooltip")).toHaveTextContent(taskModels[1].name);
  });

  it("keeps categories available for an empty search, supports keyboard selection and isolates instances", () => {
    render(<>
      <ModelSelector models={taskModels} onSelect={vi.fn()} selectedModelId="video-generator" />
      <ModelSelector models={taskModels} onSelect={vi.fn()} selectedModelId="kling-3" />
    </>);
    const triggers = screen.getAllByRole("button", { name: /Выбрана нейросеть/ });
    fireEvent.click(triggers[0]);
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "missing" } });
    const popular = screen.getByRole("button", { name: "Популярные" });
    expect(within(screen.getByRole("toolbar")).getAllByRole("button")).toHaveLength(2);
    fireEvent.keyDown(popular, { key: "ArrowRight" });
    const video = screen.getByRole("button", { name: "Видео" });
    expect(video).toHaveFocus();
    expect(video).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("status")).toHaveTextContent(ru.modelSelector.empty);
    const firstPanelId = screen.getByRole("region", { name: ru.modelSelector.feedLabel }).id;
    fireEvent.click(triggers[1]);
    expect(screen.getAllByRole("region", { name: ru.modelSelector.feedLabel }).at(-1)?.id).not.toBe(firstPanelId);
  });

  it("exposes the panel variant on the shared selector root", () => {
    render(
      <ModelSelector
        models={taskModels}
        onSelect={vi.fn()}
        selectedModelId="video-generator"
        variant="panel"
      />,
    );

    expect(screen.getByRole("button", { name: /Генератор видео/ }).parentElement).toHaveAttribute(
      "data-variant",
      "panel",
    );
  });

  it.each([
    ["М".repeat(40), "М".repeat(40)],
    ["М".repeat(41), `${"М".repeat(39)}…`],
    ["🧠".repeat(41), `${"🧠".repeat(39)}…`],
  ])("limits the compact label while keeping the full accessible name: %s", (name, visibleName) => {
    render(<ModelSelector models={[{ ...taskModels[0], name }]} onSelect={vi.fn()} selectedModelId="video-generator" />);

    const trigger = screen.getByRole("button", { name: `Выбрана нейросеть ${name}. Открыть список` });
    expect(trigger.textContent).toBe(visibleName);
    fireEvent.click(trigger);
    expect(popularOptions().getByText(name, { exact: true })).toBeInTheDocument();
  });

  it("keeps the complete name in the file editor panel variant", () => {
    const name = "Полное название модели для редактора фотографий длиннее сорока символов";
    render(<ModelSelector models={[{ ...taskModels[0], name }]} onSelect={vi.fn()} selectedModelId="video-generator" variant="panel" />);

    expect(screen.getByRole("button", { name: `Выбрана нейросеть ${name}. Открыть список` }).textContent).toBe(name);
  });

  it("uses the workspace selector view for a controlled task-specific model set", () => {
    const onSelect = vi.fn();

    render(
      <ModelSelector
        dialogLabel="Выбор нейросети для «Оживить»"
        models={taskModels}
        onSelect={onSelect}
        selectedModelId="video-generator"
        triggerAriaLabel={(name, isOpen) => (
          `Выбрана модель ${name}. ${isOpen ? "Закрыть" : "Открыть"} список`
        )}
      />,
    );

    const trigger = screen.getByRole("button", {
      name: "Выбрана модель Генератор видео. Открыть список",
    });
    fireEvent.click(trigger);

    const dialog = screen.getByRole("dialog", { name: "Выбор нейросети для «Оживить»" });
    expect(screen.getByRole("searchbox", { name: ru.modelSelector.searchLabel })).toHaveFocus();
    expect(within(within(dialog).getByRole("toolbar")).getAllByRole("button").map((button) => button.textContent)).toEqual(
      ["Популярные", "Видео"],
    );
    expect(popularOptions(dialog).getByRole("button", { name: /Генератор видео/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(popularOptions(dialog).getByRole("button", { name: /Kling 3.0/ })).toHaveAttribute(
      "aria-pressed",
      "false",
    );

    fireEvent.change(screen.getByRole("searchbox", { name: ru.modelSelector.searchLabel }), {
      target: { value: "Veo" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: /Google Veo 3.1/ }));

    expect(onSelect).toHaveBeenCalledExactlyOnceWith(taskModels[1]);
    expect(trigger).toHaveAttribute("aria-expanded", "false");
  });
});

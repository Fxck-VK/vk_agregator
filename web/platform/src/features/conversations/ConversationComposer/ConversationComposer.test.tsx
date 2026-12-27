import { brandName } from "@/config/brand";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ru } from "@/i18n/ru";
import catalog from "@/features/session/model-catalog.preview.json";
import { parseModelCatalog, projectImageModelCatalog } from "@/features/models/model-catalog-contract";

import { ConversationComposer } from "./ConversationComposer";

const chatScrollProps = {
  contentVersion: "",
  forceScrollRequest: 0,
  scrollContainer: null,
};
const textGenerationModel = {
  category: "text" as const,
  categories: ["popular", "text", "free", "study-work"],
  description: "Text model",
  estimate_credits: 0,
  id: "chatgpt",
  name: `${brandName} Chat`,
};
const parsedCatalog = parseModelCatalog(catalog);
const referenceModel = {
  ...projectImageModelCatalog(parsedCatalog).items.find(model => model.id === "seedream_5_0_pro")!,
  category: "images" as const,
  operations: parsedCatalog.items.find(model => model.id === "seedream_5_0_pro")!.operations,
};

describe("ConversationComposer", () => {
  it("does not show an unknown price or quote failure on entry", () => {
    render(<ConversationComposer {...chatScrollProps} generationModel={{ ...referenceModel, price_by_quality: undefined, price_by_variant: undefined }} onSubmit={vi.fn()} />);
    expect(screen.queryByText(/Стоимость: —/)).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("button", { name: ru.conversations.composerSubmit })).toBeDisabled();
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("exposes the shared upload menu only for models with enabled reference inputs, preserving the draft", () => {
    const rendered = render(<ConversationComposer {...chatScrollProps} generationModel={textGenerationModel} onSubmit={vi.fn()} />);
    const textarea = screen.getByLabelText(ru.conversations.composerLabel);
    fireEvent.change(textarea, { target: { value: "Опиши изменения" } });
    expect(screen.queryByRole("button", { name: ru.conversations.composerMediaUpload })).toBeNull();
    rendered.rerender(<ConversationComposer {...chatScrollProps} generationModel={referenceModel} onSubmit={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: ru.conversations.composerMediaUpload }));
    expect(screen.getByRole("menuitem", { name: ru.conversations.composerMediaUploadFile })).toBeVisible();
    expect(textarea).toHaveValue("Опиши изменения");
    rendered.rerender(<ConversationComposer {...chatScrollProps} generationModel={{ ...referenceModel, operations: referenceModel.operations.map(op => ({ ...op, inputs: { ...op.inputs, images: { ...op.inputs.images, enabled: false } } })) }} onSubmit={vi.fn()} />);
    expect(screen.queryByRole("button", { name: ru.conversations.composerMediaUpload })).toBeNull();
  });

  it("keeps the chosen image ratio across models and submits the current valid ratio", () => {
    const models = projectImageModelCatalog(parsedCatalog).items;
    const banana = { ...models.find(model => model.id === "nano_banana_2")!, category: "images" as const };
    const withoutPortrait = {
      ...banana,
      id: "landscape-only",
      allowed_aspect_ratios: ["16:9"],
      default_aspect_ratio: "16:9",
    };
    const onSubmit = vi.fn(() => false);
    const rendered = render(<ConversationComposer {...chatScrollProps} generationModel={referenceModel} onSubmit={onSubmit} />);
    const input = screen.getByRole("textbox");
    fireEvent.change(input, { target: { value: "Портрет" } });
    fireEvent.click(screen.getByRole("button", { name: "Соотношение сторон: 16:9" }));
    fireEvent.click(screen.getByRole("radio", { name: "3:4" }));

    rendered.rerender(<ConversationComposer {...chatScrollProps} generationModel={banana} onSubmit={onSubmit} />);
    expect(screen.getByRole("button", { name: "Соотношение сторон: 3:4" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: ru.conversations.composerSubmit }));
    expect(onSubmit).toHaveBeenLastCalledWith("Портрет", expect.objectContaining({ aspect_ratio: "3:4" }));

    rendered.rerender(<ConversationComposer {...chatScrollProps} generationModel={withoutPortrait} onSubmit={onSubmit} />);
    expect(screen.getByRole("button", { name: "Соотношение сторон: 16:9" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: ru.conversations.composerSubmit }));
    expect(onSubmit).toHaveBeenLastCalledWith("Портрет", expect.objectContaining({ aspect_ratio: "16:9" }));

    rendered.rerender(<ConversationComposer {...chatScrollProps} generationModel={textGenerationModel} onSubmit={onSubmit} />);
    rendered.rerender(<ConversationComposer {...chatScrollProps} generationModel={referenceModel} onSubmit={onSubmit} />);
    expect(screen.getByRole("button", { name: "Соотношение сторон: 3:4" })).toBeVisible();
    expect(input).toHaveValue("Портрет");
  });

  it(`uses the exact ${brandName} question placeholder`, () => {
    render(<ConversationComposer {...chatScrollProps} onSubmit={vi.fn()} />);

    expect(screen.getByLabelText(ru.conversations.composerLabel)).toHaveAttribute(
      "placeholder",
      `Задайте вопрос ${brandName}`,
    );
  });

  it("renders one compact composer surface with embedded controls and a note below", () => {
    render(<ConversationComposer {...chatScrollProps} onSubmit={vi.fn()} />);

    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Черновик" } });
    const mediaControls = screen.getByRole("group", { name: "Медиа и настройки" });
    const submitButton = screen.getByRole("button", { name: ru.conversations.composerSubmit });

    expect(within(mediaControls).queryByRole("button", { name: "Загрузить медиа" })).toBeNull();
    expect(submitButton.querySelector("img")).toHaveAttribute(
      "src",
      "/assets/icons/ui/send-message-white.svg",
    );
    expect(screen.getByText("Стоимость зависит от выбранной нейросети. Нейросеть может ошибаться")).toBeVisible();
  });

  it("clears a normalized draft after acceptance when Enter is pressed", async () => {
    const onSubmit = vi.fn();
    render(<ConversationComposer {...chatScrollProps} generationModel={textGenerationModel} onSubmit={onSubmit} />);

    const textarea = screen.getByLabelText(ru.conversations.composerLabel);
    fireEvent.change(textarea, { target: { value: "  Вопрос с клавиатуры  " } });
    const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "Enter" });
    fireEvent(textarea, event);

    expect(event.defaultPrevented).toBe(true);
    expect(onSubmit).toHaveBeenCalledWith("Вопрос с клавиатуры");
    await waitFor(() => expect(textarea).toHaveValue(""));
  });

  it("clears an accepted submission from the button", async () => {
    const onSubmit = vi.fn();
    render(<ConversationComposer {...chatScrollProps} generationModel={textGenerationModel} onSubmit={onSubmit} />);

    const textarea = screen.getByLabelText(ru.conversations.composerLabel);
    fireEvent.change(textarea, { target: { value: "Продолжи диалог" } });
    fireEvent.click(screen.getByRole("button", { name: ru.conversations.composerSubmit }));

    expect(onSubmit).toHaveBeenCalledWith("Продолжи диалог");
    await waitFor(() => expect(textarea).toHaveValue(""));
  });

  it("retains a draft while sending and after a rejected submission", async () => {
    let finish!: (accepted: boolean) => void;
    const onSubmit = vi.fn(() => new Promise<boolean>(resolve => { finish = resolve; }));
    render(<ConversationComposer {...chatScrollProps} generationModel={textGenerationModel} onSubmit={onSubmit} />);
    const input = screen.getByLabelText(ru.conversations.composerLabel);
    fireEvent.change(input, { target: { value: "Сохранённый черновик" } });
    fireEvent.click(screen.getByRole("button", { name: ru.conversations.composerSubmit }));
    expect(input).toHaveValue("Сохранённый черновик");
    await act(async () => finish(false));
    expect(input).toHaveValue("Сохранённый черновик");
  });

  it("leaves Shift+Enter to the textarea without submitting", () => {
    const onSubmit = vi.fn();
    render(<ConversationComposer {...chatScrollProps} generationModel={textGenerationModel} onSubmit={onSubmit} />);

    const textarea = screen.getByLabelText(ru.conversations.composerLabel);
    fireEvent.change(textarea, { target: { value: "Первая строка" } });
    const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "Enter", shiftKey: true });
    fireEvent(textarea, event);

    expect(event.defaultPrevented).toBe(false);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(textarea).toHaveValue("Первая строка");
  });

  it("does not submit blank or disabled input", () => {
    const onSubmit = vi.fn();
    const rendered = render(<ConversationComposer {...chatScrollProps} generationModel={textGenerationModel} onSubmit={onSubmit} />);

    expect(screen.getByRole("button", { name: ru.conversations.composerSubmit })).toBeDisabled();
    fireEvent.keyDown(screen.getByLabelText(ru.conversations.composerLabel), { key: "Enter" });
    expect(onSubmit).not.toHaveBeenCalled();

    rendered.rerender(<ConversationComposer {...chatScrollProps} disabled generationModel={textGenerationModel} initialDraft="Не отправлять" onSubmit={onSubmit} />);
    fireEvent.keyDown(screen.getByLabelText(ru.conversations.composerLabel), { key: "Enter" });
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("enforces image prompt character maximums by Unicode codepoint", async () => {
    const onSubmit = vi.fn();
    const limitedModel = { ...referenceModel, max_prompt_chars: 2 };
    render(<ConversationComposer {...chatScrollProps} generationModel={limitedModel} onSubmit={onSubmit} />);

    const input = screen.getByLabelText(ru.conversations.composerLabel);
    fireEvent.change(input, { target: { value: " 🙂🙂 " } });
    fireEvent.submit(input.closest("form")!);
    expect(onSubmit).toHaveBeenCalledWith("🙂🙂", expect.any(Object));
    await waitFor(() => expect(input).toHaveValue(""));

    fireEvent.change(input, { target: { value: "🙂🙂🙂" } });
    fireEvent.submit(input.closest("form")!);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("alert")).toHaveTextContent("Сообщение слишком длинное");
    expect(input).toHaveValue("🙂🙂🙂");
  });

  it("enforces video prompt character minimums before submit", () => {
    const onSubmit = vi.fn();
    const video = {
      category: "video" as const,
      id: "seedance_2_fast",
      name: "Seedance",
      description: "Video",
      allowed_resolutions: ["720p"],
      allowed_durations_sec: [8],
      allowed_aspect_ratios: ["16:9"],
      default_resolution: "720p",
      default_duration_sec: 8,
      default_aspect_ratio: "16:9",
      price_by_option: { "720p:8": 100 },
      min_prompt_chars: 3,
      max_prompt_chars: 2000,
    };
    render(<ConversationComposer {...chatScrollProps} generationModel={video} onSubmit={onSubmit} />);

    const input = screen.getByLabelText(ru.conversations.composerLabel);
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.change(input, { target: { value: " аб " } });
    expect(screen.getByRole("button", { name: ru.conversations.composerSubmit })).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent("Сообщение слишком короткое");
    fireEvent.submit(input.closest("form")!);
    expect(onSubmit).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: "абв" } });
    fireEvent.submit(input.closest("form")!);
    expect(onSubmit).toHaveBeenCalledWith("абв", { resolution: "720p", duration_sec: 8, aspect_ratio: "16:9" });
  });

  it("passes the active reply state to the circular scroll control", () => {
    const scrollContainer = document.createElement("main");
    Object.defineProperties(scrollContainer, {
      clientHeight: { configurable: true, value: 400 },
      scrollHeight: { configurable: true, value: 1600 },
      scrollTo: { configurable: true, value: vi.fn() },
      scrollTop: { configurable: true, writable: true, value: 100 },
    });

    const rendered = render(
      <ConversationComposer
        {...chatScrollProps}
        isAwaitingResponse
        onSubmit={vi.fn()}
        scrollContainer={scrollContainer}
      />,
    );

    expect(screen.getByRole("status", { name: ru.conversations.composerAwaitingResponse })).toBeVisible();
    expect(screen.getByRole("button", { name: ru.conversations.scrollToLatest })).toBeVisible();

    rendered.rerender(
      <ConversationComposer
        {...chatScrollProps}
        isAwaitingResponse={false}
        onSubmit={vi.fn()}
        scrollContainer={scrollContainer}
      />,
    );

    expect(screen.queryByRole("status", { name: ru.conversations.composerAwaitingResponse })).toBeNull();
    expect(screen.getByRole("button", { name: ru.conversations.scrollToLatest })).toBeVisible();
  });
});

it("keeps one input while switching text, image and video controls and submits video options", () => {
 const send = vi.fn();
 const {rerender,unmount} = render(<ConversationComposer {...chatScrollProps} onSubmit={send} />);
 const input = screen.getByLabelText(ru.conversations.composerLabel);
 fireEvent.change(input,{target:{value:"Движущийся журавль"}});
 const video = {category:"video" as const,id:"video_veo_3_1_fast",name:"Veo",description:"Video",allowed_resolutions:["720p"],allowed_durations_sec:[8],allowed_aspect_ratios:["16:9"],default_resolution:"720p",default_duration_sec:8,default_aspect_ratio:"16:9",price_by_option:{"720p:8":100}};
 rerender(<ConversationComposer {...chatScrollProps} generationModel={video} onSubmit={send} />);
 expect(screen.getByLabelText(ru.conversations.composerLabel)).toBe(input);
 expect(input).toHaveValue("Движущийся журавль");
 expect(screen.getByRole("button",{name:"Длительность: 8 с"})).toBeEnabled();
 expect(screen.getByLabelText("Стоимость: 100 звёзд")).toBeVisible();
 expect(screen.getByText("Стоимость: 100")).toBeVisible();
 expect(screen.getByTestId("credit-star-icon")).toBeVisible();
 fireEvent.submit(input.closest("form")!);
 expect(send).toHaveBeenCalledWith("Движущийся журавль",{resolution:"720p",duration_sec:8,aspect_ratio:"16:9"});
 unmount();
});

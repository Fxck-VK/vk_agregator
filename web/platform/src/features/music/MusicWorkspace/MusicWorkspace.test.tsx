import { useState } from "react";

import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import {
  MusicWorkspace,
  type MusicCreationMode,
  type MusicOperationID,
  type MusicTrack,
  type MusicWorkspaceDraft,
  type MusicWorkspaceModel,
  type MusicWorkspaceOperation,
  type MusicWorkspaceProps,
} from "./MusicWorkspace";

const readyModels: readonly MusicWorkspaceModel[] = [
  {
    availability: "available",
    description: "Основная музыкальная модель",
    enabled: true,
    id: "suno_v6",
    name: "Suno V6",
  },
  {
    availability: "unverified",
    enabled: false,
    id: "suno_v6_wild",
    name: "Suno V6 Wild",
    operationDetails: ["Ожидает live verification"],
    statusReason: "Модель ждёт отдельной проверки",
  },
];

const baseDraft: MusicWorkspaceDraft = {
  actionParameters: {},
  descriptionPrompt: "",
  instrumental: false,
  lyrics: "",
  maxMode: false,
  outputFormat: "mp3",
  promptWeight: 0.6,
  style: "",
  styleWeight: 0.5,
  suggestedLyrics: "Первый куплет\nПрипев",
  targetDurationMode: "auto",
  targetDurationSec: 120,
  title: "",
  variety: 0.4,
};

const generateOperation: MusicWorkspaceOperation = {
  enabled: true,
  estimateCredits: 25,
  id: "generate",
  supportsAudioFormat: true,
  supportsMaxMode: true,
};

describe("Suno tool prerequisites", () => {
  it("always shows the shared send arrow, disables empty drafts and keeps price outside the input", () => {
    const prepare = vi.fn();
    render(<StatefulWorkspace onRequestConfirmation={prepare} />);
    expect(screen.getByRole("button", { name: "Создать песню" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Создать песню" }));
    const input = screen.getByRole("textbox", { name: "Описание трека" });
    fireEvent.change(input, { target: { value: "ambient piano" } });
    const submit = screen.getByRole("button", { name: "Создать песню" });
    expect(submit).toBeEnabled();
    expect(submit).toHaveTextContent(/^$/);
    expect(submit.closest('[data-ui="chat-composer-trailing-controls"]')).toContainElement(
      screen.getByRole("button", { name: "Модель генерации музыки" }),
    );
    const price = screen.getByTestId("music-generation-price");
    expect(within(price).getByLabelText(/25/)).toBeInTheDocument();
    expect(price.closest('[data-ui="input-surface"]')).toBeNull();
    fireEvent.change(input, { target: { value: " " } });
    expect(screen.getByRole("button", { name: "Создать песню" })).toBeDisabled();
    expect(prepare).not.toHaveBeenCalled();
  });

  it("shows preparation errors beside the active tool controls", () => {
    render(<StatefulWorkspace activeOperationId="extend" tracks={[tracks[0]]} initialSelectedTrackIds={[tracks[0].id]}
      operations={[{ id: "extend", enabled: true }]} state={{ errorMessage: "Quote failed" }} />);
    expect(screen.getByRole("alert").closest("section")).toBe(screen.getByRole("heading", { name: "Продлить" }).closest("section"));
    expect(screen.getByRole("textbox", { name: "Как продолжить трек" })).toHaveAttribute("maxLength", "3000");
  });

  it("requires an explicit continuation point before preparing a track", () => {
    const confirm = vi.fn();
    render(<StatefulWorkspace activeOperationId="extend" tracks={[tracks[0]]} initialSelectedTrackIds={[tracks[0].id]}
      operations={[{ id: "extend", enabled: true, requirement: { minTracks: 1, maxTracks: 1 } }]} onRequestConfirmation={confirm} />);
    expect(screen.getByRole("button", { name: "Продолжить трек" })).toBeDisabled();
    expect(screen.getByText("Выберите точку продолжения на шкале или введите секунды.")).toBeVisible();
    fireEvent.change(screen.getByRole("slider", { name: "Момент продолжения" }), { target: { value: "20" } });
    fireEvent.click(screen.getByRole("button", { name: "Продолжить трек" }));
    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ parameters: expect.objectContaining({ seekSec: 20 }) }));
  });

  it("separates continuation ideas from literal lyrics and keeps each draft", () => {
    render(<StatefulWorkspace activeOperationId="extend" tracks={[tracks[0]]} initialSelectedTrackIds={[tracks[0].id]}
      operations={[{ id: "extend", enabled: true, requirement: { minTracks: 1, maxTracks: 1 } }]} />);
    const mode = screen.getByRole("combobox", { name: "Режим продолжения" });
    fireEvent.change(screen.getByRole("textbox", { name: "Как продолжить трек" }), { target: { value: "A dramatic rap verse" } });
    fireEvent.change(mode, { target: { value: "lyrics" } });
    const lyrics = screen.getByRole("textbox", { name: "Текст продолжения" });
    expect(lyrics).toHaveAttribute("maxLength", "3000");
    expect(lyrics).toHaveValue("");
    fireEvent.change(lyrics, { target: { value: "New verse" } });
    fireEvent.change(mode, { target: { value: "description" } });
    expect(screen.getByRole("textbox", { name: "Как продолжить трек" })).toHaveValue("A dramatic rap verse");
    fireEvent.change(mode, { target: { value: "lyrics" } });
    expect(screen.getByRole("textbox", { name: "Текст продолжения" })).toHaveValue("New verse");
  });

  it("labels direct MP3 continuation as lyrics and offers preparation for ideas", () => {
    render(<StatefulWorkspace activeOperationId="upload_extend" operations={[
      { id: "upload_extend", enabled: true, supportsUploads: true }, { id: "upload", enabled: true, supportsUploads: true },
    ]} />);
    expect(screen.getByRole("textbox", { name: "Текст продолжения" })).toBeVisible();
    expect(screen.queryByRole("textbox", { name: "Промпт операции" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Подготовить запись для продолжения по идее" }));
    expect(screen.getByRole("heading", { name: "Загрузить" })).toBeVisible();
  });

  it("names the running action near the form and permits editing while it runs", () => {
    render(<StatefulWorkspace activeOperationId="extend" tracks={[tracks[0]]} initialSelectedTrackIds={[tracks[0].id]}
      operations={[{ id: "extend", enabled: true, requirement: { minTracks: 1, maxTracks: 1 } }]}
      state={{ polling: true, activity: { operationId: "upload_extend", modelId: "suno_v6", stage: "generating" } }} />);
    expect(screen.queryByText("Дождитесь завершения текущего действия")).not.toBeInTheDocument();
    expect(screen.getAllByText(/Продлить загрузку · Suno V6/).length).toBeGreaterThan(0);
    expect(screen.getByRole("textbox", { name: "Как продолжить трек" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Продолжить трек" })).toBeDisabled();
  });

  it("lets an uploaded continuation time be cleared, typed and selected on a timeline", () => {
    const confirm = vi.fn();
    render(<StatefulWorkspace activeOperationId="upload_extend" initialMode="upload"
      initialDraft={{ ...baseDraft, ownedUploads: [{ id: "33333333-3333-4333-8333-333333333333", label: "synthetic.mp3", durationSec: 61.344 }], actionParameters: { upload_extend: { prompt: "synthetic continuation" } } }}
      operations={[{ id: "upload_extend", enabled: true, supportsUploads: true, requirement: { minTracks: 0, maxTracks: 0, minUploads: 1, maxUploads: 1 } }]}
      onRequestConfirmation={confirm} />);
    const seconds = screen.getByRole("spinbutton", { name: "Старт, сек." });
    fireEvent.focus(seconds);
    fireEvent.change(seconds, { target: { value: "" } });
    expect(seconds).toHaveValue(null);
    fireEvent.change(seconds, { target: { value: "30" } });
    fireEvent.blur(seconds);
    expect(seconds).toHaveValue(30);
    const timeline = screen.getByRole("slider", { name: "Момент продолжения" });
    expect(timeline).toHaveValue("30");
    expect(Number(timeline.getAttribute("max"))).toBeLessThan(61.344);
    fireEvent.change(timeline, { target: { value: "45" } });
    expect(seconds).toHaveValue(45);
    expect(screen.getByText("0:45 / 1:01")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Продолжить трек" }));
    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ operationId: "upload_extend", parameters: expect.objectContaining({ seekSec: 45 }) }));
  });

  it("offers preparation and only imported tracks for adding vocals", () => {
    const upload = vi.fn();
    render(<StatefulWorkspace activeOperationId="add_vocals" uploadsEnabled onRequestOwnedUpload={upload}
      operations={[{ id: "add_vocals", enabled: true }, { id: "upload", enabled: true, estimateCredits: 5, supportsUploads: true, requirement: { minTracks: 0, maxTracks: 0, minUploads: 1, maxUploads: 1 } }]}
      tracks={[
        { ...tracks[0], title: "Generated source", modelId: "suno_v6", sourceAction: "generate" },
        { ...tracks[1], title: "Imported source", modelId: "suno_v6", sourceAction: "upload" },
      ]} />);
    expect(screen.queryByRole("heading", { name: "Generated source" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Imported source" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Подготовить запись/ }));
    fireEvent.click(screen.getByRole("button", { name: "Выбрать аудио" }));
    expect(upload).toHaveBeenCalledTimes(1);
  });
  it("requires a lyrics topic before preparation", () => {
    const confirm = vi.fn();
    render(<StatefulWorkspace operations={[{ id: "lyrics", enabled: true, requirement: { minTracks: 0, maxTracks: 0 } }]} activeOperationId="lyrics" onRequestConfirmation={confirm} />);
    expect(screen.getByRole("button", { name: "Подготовить Текст песни" })).toBeDisabled();
  });
});

const mashupOperation: MusicWorkspaceOperation = {
  details: ["Исходные треки: 2", "Результат: аудио"],
  enabled: true,
  estimateCredits: 30,
  id: "mashup",
  requirement: { maxTracks: 2, minTracks: 2 },
};

const tracks: readonly MusicTrack[] = [
  {
    artifactPlaybackUrl: "/web/v1/music-artifacts/11111111-1111-4111-8111-111111111111",
    durationSec: 121,
    id: "track-a",
    lyrics: "lyrics a",
    originalIndex: 0,
    sourceJobId: "job-a",
    title: "First",
  },
  {
    artifactPlaybackUrl: "/web/v1/music-artifacts/22222222-2222-4222-8222-222222222222",
    durationSec: 98,
    id: "track-b",
    originalIndex: 1,
    sourceJobId: "job-b",
    title: "Second",
  },
  {
    artifactPlaybackUrl: "https://cdn.example.invalid/private.mp3",
    durationSec: 64,
    id: "track-c",
    originalIndex: 5,
    sourceJobId: "job-c",
    title: "Remote",
  },
];

type HarnessProps = Partial<MusicWorkspaceProps> & {
  initialDraft?: MusicWorkspaceDraft;
  initialMode?: MusicCreationMode;
  initialSelectedTrackIds?: readonly string[];
};

function StatefulWorkspace({
  activeOperationId: initialActiveOperationId = null,
  initialDraft = baseDraft,
  initialMode = "description",
  initialSelectedTrackIds = [],
  ...props
}: HarnessProps) {
  const [draft, setDraft] = useState(initialDraft);
  const [mode, setMode] = useState<MusicCreationMode>(initialMode);
  const [selectedTrackIds, setSelectedTrackIds] = useState<readonly string[]>(initialSelectedTrackIds);
  const [activeOperationId, setActiveOperationId] = useState<MusicOperationID | null>(
    initialActiveOperationId,
  );

  return (
    <MusicWorkspace
      activeOperationId={activeOperationId}
      draft={draft}
      mode={mode}
      models={readyModels}
      onActiveOperationChange={setActiveOperationId}
      onCancelConfirmation={vi.fn()}
      onConfirmAction={vi.fn()}
      onDraftChange={setDraft}
      onModeChange={setMode}
      onModelChange={vi.fn()}
      onRequestConfirmation={vi.fn()}
      onSelectedTrackIdsChange={setSelectedTrackIds}
      operations={[generateOperation]}
      selectedModelId="suno_v6"
      selectedTrackIds={selectedTrackIds}
      tracks={[]}
      {...props}
    />
  );
}

describe("MusicWorkspace", () => {
  it("reuses the shared long-text editor without preparing a song while editing or expanding", () => {
    const onRequestConfirmation = vi.fn();
    render(<StatefulWorkspace onRequestConfirmation={onRequestConfirmation} />);
    const textarea = screen.getByRole("textbox", { name: "Описание трека" }) as HTMLTextAreaElement;
    const input = textarea.closest('[data-ui="chat-text-input"]');
    expect(input).not.toBeNull();
    expect(textarea).toHaveAttribute("data-scroll-area-viewport", "true");

    const draft = Array.from({ length: 14 }, (_, index) => `Куплет ${index + 1}`).join("\n");
    fireEvent.change(textarea, { target: { value: draft } });
    expect(screen.getByRole("textbox", { name: "Описание трека" })).toBe(textarea);
    textarea.focus();
    textarea.setSelectionRange(7, 7);
    fireEvent.click(screen.getByRole("button", { name: "Развернуть поле ввода" }));
    expect(input).toHaveAttribute("data-manually-expanded", "true");
    expect(textarea).toHaveValue(draft);
    expect(textarea.selectionStart).toBe(7);
    fireEvent.click(screen.getByRole("button", { name: "Свернуть поле ввода" }));
    expect(input).toHaveAttribute("data-manually-expanded", "false");
    const enter = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "Enter" });
    fireEvent(textarea, enter);
    expect(enter.defaultPrevented).toBe(false);
    expect(onRequestConfirmation).not.toHaveBeenCalled();

    fireEvent.change(textarea, { target: { value: "" } });
    expect(screen.queryByRole("button", { name: "Развернуть поле ввода" })).not.toBeInTheDocument();
  });

  it("keeps the chosen playback second when opening continuation for the first time", () => {
    const source: MusicTrack = { ...tracks[0], modelId: "suno_v6" };
    render(<StatefulWorkspace tracks={[source]} results={[{ id: "source-result", tracks: [source], artifacts: [], lyrics: [] }]}
      operations={[generateOperation, { id: "extend", enabled: true, requirement: { minTracks: 1, maxTracks: 1 } }]} />);
    fireEvent.change(screen.getByRole("slider", { name: "Перемотка: First" }), { target: { value: "45" } });
    fireEvent.click(screen.getByRole("button", { name: "Действия: First" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Продолжить трек" }));
    expect(screen.getByRole("spinbutton", { name: "Старт, сек." })).toHaveValue(45);
    expect(screen.getByRole("button", { name: "Продолжить трек" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Использовать 0:45" }));
    expect(screen.getByRole("button", { name: "Продолжить трек" })).toBeEnabled();
  });

  it("describes its own pending preparation without warning about a previous action", () => {
    render(<StatefulWorkspace activeOperationId="extend" tracks={[tracks[0]]} initialSelectedTrackIds={[tracks[0].id]}
      operations={[{ id: "extend", enabled: true, requirement: { minTracks: 1, maxTracks: 1 } }]} state={{ preparing: true }} />);
    expect(screen.queryByText("Дождитесь завершения текущего действия")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Подождите…" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Подождите…" })).toHaveAttribute("aria-busy", "true");
  });

  it("reveals song settings without losing the idea", () => {
    const onRequestConfirmation = vi.fn();
    render(<StatefulWorkspace onRequestConfirmation={onRequestConfirmation} />);
    expect(screen.getByPlaceholderText("Новый трек")).toBeVisible();
    expect(screen.queryByRole("textbox", { name: "Название" })).not.toBeInTheDocument();
    expect(screen.queryByRole("slider", { name: "Вес описания" })).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox", { name: "Описание трека" }), {
      target: { value: "A song about coming home" },
    });
    const trigger = screen.getByRole("button", { name: "Настройки трека" });
    fireEvent.click(trigger);
    const panel = within(screen.getByRole("dialog", { name: "Настройки трека" }));
    fireEvent.click(panel.getByRole("tab", { name: "Свой текст" }));
    expect(panel.getByRole("textbox", { name: "Свой текст песни" })).toBeVisible();
    fireEvent.click(panel.getByRole("button", { name: "WAV" }));
    expect(screen.getByRole("textbox", { name: "Описание трека" })).toHaveValue("A song about coming home");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("textbox", { name: "Название" })).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    fireEvent.click(trigger);
    expect(within(screen.getByRole("dialog", { name: "Настройки трека" })).getByRole("button", { name: "WAV" })).toHaveAttribute("aria-pressed", "true");
    expect(onRequestConfirmation).not.toHaveBeenCalled();
  });

  it("shows only the remaining cards in the music workspace", () => {
    const hiddenOperations: MusicWorkspaceOperation[] = [
      { id: "lyrics", label: "Написать текст песни", enabled: true },
      { id: "sounds", label: "Создать звук", enabled: true },
      { id: "cover", label: "Сделать кавер", enabled: true },
      { id: "upsample_tags", label: "Улучшить описание стиля", enabled: true },
      { id: "voice", label: "Создать голос", enabled: false },
      { id: "persona", label: "Создать персону", enabled: false },
    ];
    const operations: MusicWorkspaceOperation[] = [
      generateOperation, ...hiddenOperations,
      { id: "inspo", label: "Вдохновение", enabled: true },
      { id: "upload_cover", label: "Кавер из загрузки", enabled: true },
      { id: "remaster", label: "Ремастеринг", enabled: true },
    ];
    render(<StatefulWorkspace operations={operations} />);
    const tools = screen.getByRole("region", { name: "Все инструменты" });
    within(tools).getAllByRole("group").forEach(group => fireEvent.click(group.querySelector("summary")!));
    for (const { label } of hiddenOperations) {
      expect(screen.queryByRole("button", { name: label })).not.toBeInTheDocument();
    }
    expect(screen.queryByRole("button", { name: "Песня по своему тексту" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Инструментал" })).not.toBeInTheDocument();
    expect(within(tools).getByRole("button", { name: "Кавер из загрузки" })).toBeVisible();
    expect(within(tools).getByRole("button", { name: "Ремастеринг" })).toBeVisible();
  });

  it("preserves selected sources when the tool is reopened", () => {
    render(<StatefulWorkspace tracks={tracks} operations={[generateOperation, mashupOperation]} />);
    const trigger = screen.getByRole("button", { name: /^Mashup/ });
    fireEvent.click(trigger);
    const panel = screen.getByRole("dialog", { name: "Mashup" });
    expect(trigger).toHaveAttribute("aria-controls", panel.id);
    fireEvent.click(within(panel).getByRole("button", { name: "Выбрать трек 1" }));
    fireEvent.click(within(panel).getByRole("button", { name: "Закрыть инструмент" }));
    expect(screen.queryByRole("dialog", { name: "Mashup" })).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    fireEvent.click(trigger);
    expect(within(screen.getByRole("dialog", { name: "Mashup" })).getByRole("button", { name: "Убрать трек 1" })).toBeVisible();
  });

  it("edits one style field with genre shortcuts without replacing custom text or submitting", () => {
    const onRequestConfirmation = vi.fn();
    render(<StatefulWorkspace initialDraft={{ ...baseDraft, style: "warm synth" }} onRequestConfirmation={onRequestConfirmation} />);
    const settings = screen.getByRole("button", { name: "Настройки трека" });
    const styleControl = screen.getByRole("button", { name: "Стиль" });
    expect(styleControl.closest('[data-ui="input-surface"]')).toBe(settings.closest('[data-ui="input-surface"]'));
    expect(settings).toHaveAttribute("data-ui", "input-control-chip");
    expect(screen.queryByRole("button", { name: "Жанры" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Поп" })).not.toBeInTheDocument();
    fireEvent.click(styleControl);
    const menu = within(screen.getByRole("dialog", { name: "Стиль" }));
    const styleField = menu.getByRole("textbox", { name: "Стиль" });
    expect(styleField).toHaveValue("warm synth");
    fireEvent.change(styleField, { target: { value: "warm synth, soft vocals" } });
    fireEvent.click(menu.getByRole("button", { name: "Поп" }));
    fireEvent.click(menu.getByRole("button", { name: "Рок" }));
    expect(styleControl).toHaveAccessibleName("Стиль (2)");
    expect(menu.getByRole("button", { name: "Поп" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(menu.getByRole("button", { name: "Поп" }));
    expect(styleField).toHaveValue("warm synth, soft vocals, rock");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(styleControl).toHaveFocus();
    fireEvent.click(settings);
    expect(within(screen.getByRole("dialog", { name: "Настройки трека" })).queryByRole("textbox", { name: "Стиль" })).not.toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(styleControl);
    expect(screen.getByRole("textbox", { name: "Стиль" })).toHaveValue("warm synth, soft vocals, rock");
    expect(onRequestConfirmation).not.toHaveBeenCalled();
  });

  it("opens upload selection inside the chosen audio tool without enabling an unavailable operation", () => {
    const onRequestOwnedUpload = vi.fn();
    const onRequestConfirmation = vi.fn();
    render(<StatefulWorkspace uploadsEnabled onRequestOwnedUpload={onRequestOwnedUpload} onRequestConfirmation={onRequestConfirmation} operations={[generateOperation, { id: "upload_cover", enabled: false, requirement: { ownedUpload: true, minUploads: 1, maxUploads: 1, minTracks: 0, maxTracks: 0 } }]} />);
    const fromAudio = screen.getByText("Из вашего аудио");
    const group = fromAudio.closest("details");
    expect(screen.getByRole("region", { name: "Все инструменты" }).querySelector("details")).toBe(group);
    expect(group).not.toHaveAttribute("open");
    fireEvent.click(fromAudio);
    expect(group).toHaveAttribute("open");
    const card = screen.getByRole("button", { name: "Кавер из загрузки" });
    expect(within(card).queryByText("Пока недоступно", { exact: true })).not.toBeInTheDocument();
    fireEvent.click(card);
    fireEvent.click(screen.getByRole("button", { name: "Выбрать аудио" }));
    expect(onRequestOwnedUpload).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Подготовить Кавер из загрузки" })).toBeDisabled();
    expect(onRequestConfirmation).not.toHaveBeenCalled();
  });

  it("keeps less common catalog tools reachable and hides model diagnostics on the landing screen", () => {
    render(<StatefulWorkspace models={[{ ...readyModels[0], operationDetails: ["internal verification details"] }]} operations={[generateOperation, { id: "bpm", enabled: true }]} />);
    expect(screen.queryByText("internal verification details")).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Все инструменты" })).toBeVisible();
    expect(screen.queryByRole("link", { name: "Все инструменты" })).not.toBeInTheDocument();
    const group = screen.getByText("Разбор и экспорт");
    const disclosure = group.closest("details");
    expect(disclosure).not.toHaveAttribute("open");
    fireEvent.click(group);
    expect(disclosure).toHaveAttribute("open");
    expect(screen.getByRole("button", { name: "BPM" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "BPM" }));
    expect(screen.getByRole("button", { name: "Подготовить BPM" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Закрыть инструмент" }));
    expect(screen.queryByRole("button", { name: "Подготовить BPM" })).not.toBeInTheDocument();
  });

  it("shows Lyria controls without cached Suno options or duration above 240 seconds", () => {
    render(<StatefulWorkspace
      selectedModelId="lyria_3_5"
      models={[{ id: "lyria_3_5", name: "Lyria 3.5", enabled: true, availability: "available" }]}
      operations={[{ id: "generate", enabled: true, estimateCredits: 40 }]}
      initialDraft={{ ...baseDraft, descriptionPrompt: "synthetic piano", maxMode: true, targetDurationMode: "custom", targetDurationSec: 360 }}
    />);
    fireEvent.click(screen.getByRole("button", { name: "Настройки трека" }));
    expect(screen.queryByRole("checkbox", { name: "Max mode" })).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: "Инструментал" })).not.toBeInTheDocument();
    expect(screen.queryByRole("toolbar", { name: "Формат файла" })).not.toBeInTheDocument();
    expect(screen.queryByRole("slider", { name: "Вес описания" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Целевая длительность: 240 с" }));
    const duration = screen.getByRole("listbox", { name: "Целевая длительность" });
    expect(within(duration).getByRole("option", { name: "240 с", selected: true })).toBeVisible();
    expect(within(duration).queryByRole("option", { name: "241 с" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Создать песню" })).toBeEnabled();
  });

  it("shows mode-specific fields and preserves controlled drafts across modes", () => {
    const onRequestOwnedUpload = vi.fn();
    render(<StatefulWorkspace onRequestOwnedUpload={onRequestOwnedUpload} uploadsEnabled operations={[generateOperation, { id: "upload_cover", enabled: true, supportsUploads: true, requirement: { minTracks: 0, maxTracks: 0, minUploads: 1, maxUploads: 1 } }]} />);
    fireEvent.click(screen.getByRole("button", { name: "Настройки трека" }));

    fireEvent.change(screen.getByRole("textbox", { name: "Описание трека" }), {
      target: { value: "dark synth pop with a dry vocal" },
    });
    fireEvent.click(screen.getByRole("tab", { name: "Свой текст" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Свой текст песни" }), {
      target: { value: "verse one\nchorus" },
    });
    fireEvent.click(screen.getByText("Из вашего аудио"));
    fireEvent.click(screen.getByRole("button", { name: "Кавер из загрузки" }));
    fireEvent.click(screen.getByRole("button", { name: "Выбрать аудио" }));

    expect(onRequestOwnedUpload).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Закрыть инструмент" }));

    fireEvent.click(screen.getByRole("button", { name: "Настройки трека" }));
    fireEvent.click(screen.getByRole("tab", { name: "Описание" }));
    expect(screen.getByRole("textbox", { name: "Описание трека" })).toHaveValue(
      "dark synth pop with a dry vocal",
    );

    fireEvent.click(screen.getByRole("tab", { name: "Свой текст" }));
    expect(screen.getByRole("textbox", { name: "Свой текст песни" })).toHaveValue("verse one\nchorus");
  });

  it("requests server preparation without guessing the confirmation price", () => {
    const onRequestConfirmation = vi.fn();
    render(
      <StatefulWorkspace
        initialDraft={{ ...baseDraft, descriptionPrompt: "make a chorus" }}
        onRequestConfirmation={onRequestConfirmation}
        operations={[{ ...generateOperation, estimateCredits: 25, maxEstimateCredits: 40, quote: null }]}
      />,
    );

    const submit = screen.getByRole("button", { name: "Создать песню" });
    expect(submit).not.toHaveTextContent("40");
    const price = within(screen.getByTestId("music-generation-price")).getByLabelText("до 40 звёзд");
    expect(price.closest('[data-ui="input-surface"]')).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Создать песню" }));

    expect(onRequestConfirmation).toHaveBeenCalledTimes(1);
    expect(onRequestConfirmation.mock.calls[0]).toHaveLength(1);
    expect(onRequestConfirmation.mock.calls[0][0]).toMatchObject({
      modelId: "suno_v6",
      operationId: "generate",
    });
  });

  it("blocks custom-only generation controls in description mode unless lyrics or instrumental mode is used", () => {
    const onRequestConfirmation = vi.fn();
    render(
      <StatefulWorkspace
        initialDraft={{ ...baseDraft, descriptionPrompt: "anthem idea", maxMode: true }}
        onRequestConfirmation={onRequestConfirmation}
        operations={[{ ...generateOperation, supportsMaxMode: true }]}
      />,
    );

    expect(screen.getByText("Max mode, persona и пользовательская модель требуют свой текст или инструментал")).toBeVisible();
    expect(screen.getByRole("button", { name: "Создать песню" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Создать песню" }));
    expect(onRequestConfirmation).not.toHaveBeenCalled();
  });

  it("presents unavailable catalog states without enabling model actions", () => {
    const onRequestConfirmation = vi.fn();
    render(
      <StatefulWorkspace
        initialDraft={{ ...baseDraft, descriptionPrompt: "make a chorus" }}
        models={[]}
        onRequestConfirmation={onRequestConfirmation}
        state={{ modelsMessage: "Аудиомодели ждут verification", modelsStatus: "empty" }}
      />,
    );

    expect(screen.getByRole("status")).toHaveTextContent("Аудиомодели ждут verification");
    expect(screen.getByRole("button", { name: "Создать песню" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Создать песню" }));
    expect(onRequestConfirmation).not.toHaveBeenCalled();
  });

  it("renders every provided track and only plays same-origin artifact URLs", () => {
    render(<StatefulWorkspace tracks={tracks} operations={[generateOperation, mashupOperation]} />);
    fireEvent.click(screen.getByRole("button", { name: /^Mashup/ }));

    expect(screen.getByRole("heading", { name: "First" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Second" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Remote" })).toBeVisible();
    expect(screen.getByText("0:00 / 2:01")).toBeVisible();
    expect(screen.getByText("0:00 / 1:38")).toBeVisible();
    expect(screen.getByText("0:00 / 1:04")).toBeVisible();
    expect(screen.queryByText(/job-a/)).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Mashup" }).querySelectorAll("audio")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Воспроизвести: Remote" })).toBeDisabled();
  });

  it("shows text tool results and safe artifact downloads", () => {
    render(
      <StatefulWorkspace
        results={[
          {
            artifacts: [
              {
                format: "txt",
                kind: "lyrics",
                label: "Скачать файл TXT",
                url: "/web/v1/music-artifacts/33333333-3333-4333-8333-333333333333",
              },
            ],
            bpm: { average: 126, maximum: 130, minimum: 122 },
            id: "result-a",
            lyrics: [{ tags: "verse, chorus", text: "Первый куплет\nПрипев", title: "Текст песни" }],
            tags: "dream pop, bright drums",
          },
        ]}
      />,
    );

    expect(screen.getByText("Результаты")).toBeVisible();
    expect(screen.getByText("Теги: dream pop, bright drums")).toBeVisible();
    expect(screen.getByText("BPM: 126 · диапазон 122–130")).toBeVisible();
    expect(screen.getByText((_, element) => element?.textContent === "Первый куплет\nПрипев")).toBeVisible();
    expect(screen.getByRole("link", { name: "Скачать файл TXT" })).toHaveAttribute(
      "href",
      "/web/v1/music-artifacts/33333333-3333-4333-8333-333333333333",
    );
  });

  it("requires a second source track for mashup and sends stable source IDs", () => {
    const onRequestConfirmation = vi.fn();
    render(
      <StatefulWorkspace
        onRequestConfirmation={onRequestConfirmation}
        operations={[generateOperation, mashupOperation]}
        tracks={tracks}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /^Mashup/ }));
    expect(screen.getByText("Нужен второй трек")).toBeVisible();
    expect(screen.getByRole("button", { name: "Подготовить Mashup" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Выбрать трек 1" }));
    expect(screen.getByRole("button", { name: "Подготовить Mashup" })).toBeDisabled();

    fireEvent.change(screen.getByRole("combobox", { name: "Второй трек для mashup" }), { target: { value: "track-b" } });
    const actionForm = screen.getByRole("button", { name: "Подготовить Mashup" }).closest("div");
    expect(actionForm).not.toBeNull();
    expect(within(actionForm!).getByLabelText("Второй трек для mashup")).toHaveValue("track-b");
    fireEvent.change(within(actionForm!).getByRole("textbox", { name: "Промпт операции" }), {
      target: { value: "blend these hooks" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Подготовить Mashup" }));

    expect(onRequestConfirmation).toHaveBeenCalledTimes(1);
    const [request] = onRequestConfirmation.mock.calls[0];
    expect(request.operationId).toBe("mashup");
    expect(request.sourceTrackIds).toEqual(["track-a", "track-b"]);
    expect(request.sourceJobIds).toEqual(["job-a", "job-b"]);
  });

  it("ignores retained tracks and uploads for zero-input helper operations", () => {
    const onRequestConfirmation = vi.fn();
    render(
      <StatefulWorkspace
        activeOperationId="lyrics"
        initialDraft={{
          ...baseDraft,
          actionParameters: { lyrics: { prompt: "write a sunrise chorus" } },
          ownedUploads: [{
            durationSec: 42,
            id: "33333333-3333-4333-8333-333333333333",
            label: "stale.wav",
          }],
        }}
        initialMode="upload"
        initialSelectedTrackIds={["track-a"]}
        onRequestConfirmation={onRequestConfirmation}
        operations={[
          generateOperation,
          {
            enabled: true,
            id: "lyrics",
            requirement: { maxTracks: 0, maxUploads: 0, minTracks: 0, minUploads: 0 },
          },
        ]}
        tracks={tracks}
      />,
    );

    expect(screen.queryByText(/Источник:/)).not.toBeInTheDocument();
    const runButton = screen.getByRole("button", { name: "Подготовить Текст песни" });
    expect(runButton).toBeEnabled();

    fireEvent.click(runButton);

    expect(onRequestConfirmation).toHaveBeenCalledTimes(1);
    const [request] = onRequestConfirmation.mock.calls[0];
    expect(request.operationId).toBe("lyrics");
    expect(request.sourceTrackIds).toEqual([]);
    expect(request.sourceJobIds).toEqual([]);
  });
});

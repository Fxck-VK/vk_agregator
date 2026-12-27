import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("@/features/release/ReleaseViewProvider", () => ({ useReleaseView: () => ({ enabled: () => true, allowsPath: () => true }) }));

vi.mock("@/lib/web-api/browser", () => ({ webBrowserFetch: vi.fn() }));

import { ru } from "@/i18n/ru";
import { webBrowserFetch } from "@/lib/web-api/browser";
import { parseConversationMessageList, type ConversationImage, type ConversationMessage } from "@/lib/web-api/contracts";
import { ConversationAssistantMessage, ConversationImageGallery } from "./ConversationImageGallery";
import { collectConversationImages } from "./conversation-images";

const conversationID = "20000000-0000-4000-8000-000000000001";
const image: ConversationImage = {
  job: {
    id: "30000000-0000-4000-8000-000000000001", status: "succeeded", prompt: "Журавль",
    model_id: "nano-banana-2", model_name: "Nano Banana 2", image_quality: "2K", cost_estimate: 70,
    created_at: "2026-09-01T12:00:00Z", updated_at: "2026-09-01T12:01:00Z",
  },
  artifact: {
    id: "40000000-0000-4000-8000-000000000001", width: 1024, height: 1536, mime_type: "image/png", size_bytes: 1024,
  },
};
const secondImage: ConversationImage = {
  job: { ...image.job, id: "30000000-0000-4000-8000-000000000002", prompt: "Облако" },
  artifact: { ...image.artifact, id: "40000000-0000-4000-8000-000000000002" },
};
const imagePath = `/web/v1/image-artifacts/${image.artifact.id}`;
const message: ConversationMessage = {
  id: "24000000-0000-4000-8000-000000000001", seq: 2, role: "assistant", rating: null,
  created_at: "2026-09-01T12:01:00Z",
  text: `Готово.\n\n![Журавль](${imagePath})\n\n[Скачать изображение](${imagePath})`,
  images: [image],
};
const secondMessage: ConversationMessage = { ...message, id: "24000000-0000-4000-8000-000000000002", seq: 4, text: "Второе фото.", images: [secondImage] };

function Gallery({ messages = [message], hasMoreBefore = false, id = conversationID }: {
  messages?: ConversationMessage[]; hasMoreBefore?: boolean; id?: string;
}) {
  return (
    <ConversationImageGallery conversationID={id} hasMoreBefore={hasMoreBefore} key={id} messages={messages}>
      {messages.map((item) => <ConversationAssistantMessage key={item.id} message={item} />)}
    </ConversationImageGallery>
  );
}

function closePreview() {
  fireEvent.click(screen.getByRole("button", { name: ru.files.closePreview }));
  fireEvent.animationEnd(screen.getByTestId("file-preview-backdrop"), { animationName: "modalBackdropOut" });
}

describe("conversation image gallery", () => {
  afterEach(() => { cleanup(); vi.resetAllMocks(); });

  it("shows only the shared card for an image reply, without caption or duplicate Markdown media", () => {
    render(<Gallery />);
    expect(screen.queryByText("Готово.")).toBeNull();
    const card = screen.getByRole("article");
    expect(within(card).getByRole("img", { name: ru.files.generatedImageAlt })).toHaveAttribute("src", `${imagePath}?preview=1`);
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(screen.getByRole("link")).toHaveAttribute("href", imagePath);
    const trigger = within(card).getByRole("button", { name: "Открыть файл: Журавль" });
    fireEvent.click(trigger);
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("img", { name: "Журавль" })).toHaveAttribute("src", imagePath);
    expect(within(dialog).getByRole("link", { name: ru.files.previewDownloadLabel })).toHaveAttribute("href", imagePath);
    expect(within(dialog).getByText("Nano Banana 2")).toBeVisible();
    expect(within(dialog).getByRole("button", { name: "Редактировать" })).toBeVisible();
    expect(within(dialog).queryByRole("button", { name: ru.files.previewNextFile })).toBeNull();
    expect(within(dialog).queryByTestId("file-preview-thumbnail")).toBeNull();
    closePreview();
    expect(trigger).toHaveFocus();
    expect(webBrowserFetch).not.toHaveBeenCalled();
  });

  it("hides the caption for a batch and keeps Markdown in a text-only reply", () => {
    const { container } = render(<Gallery messages={[
      { ...message, text: "Служебная подпись", images: [image, secondImage] },
      { ...secondMessage, text: "## Ответ на вопрос", images: [] },
    ]} />);
    expect(screen.getAllByRole("article")).toHaveLength(2);
    expect(container.querySelector('[data-layout="fan"]')).toHaveAttribute("data-count", "2");
    expect(screen.queryByRole("button", { name: /Открыть ещё/ })).toBeNull();
    expect(screen.queryByText("Служебная подпись")).toBeNull();
    expect(screen.getByRole("heading", { name: "Ответ на вопрос" })).toBeVisible();
  });

  it("shows three cards and opens the first hidden photo with the counter after deduplication and deletion", () => {
    const batch = Array.from({ length: 6 }, (_, index) => ({
      ...image, artifact: { ...image.artifact, id: `40000000-0000-4000-8000-00000000001${index}`, deleted: index === 1 },
    }));
    const { container } = render(<Gallery messages={[{ ...message, images: [batch[0], ...batch] }]} />);
    expect(container.querySelector('[data-layout="fan"]')).toHaveAttribute("data-count", "5");
    expect(screen.getAllByRole("article")).toHaveLength(3);
    expect(screen.getAllByRole("link")).toHaveLength(3);
    expect(screen.getByText(ru.files.deleted)).toBeVisible();
    const counter = screen.getByRole("button", { name: "Открыть ещё 2 фото" });
    expect(counter).toHaveTextContent("+2");
    fireEvent.click(counter);
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getAllByTestId("file-preview-thumbnail")).toHaveLength(5);
    expect(dialog.getByRole("link", { name: ru.files.previewDownloadLabel })).toHaveAttribute("href", `/web/v1/image-artifacts/${batch[4].artifact.id}`);
    fireEvent.click(dialog.getByRole("button", { name: ru.files.previewNextFile }));
    expect(dialog.getByRole("link", { name: ru.files.previewDownloadLabel })).toHaveAttribute("href", `/web/v1/image-artifacts/${batch[5].artifact.id}`);
    closePreview();
    expect(counter).toHaveFocus();
  });

  it.each([[0, 0], [0, 1600], [900, 0]])("uses the requested ratio for missing dimensions (%i × %i)", (width, height) => {
    const portrait = {
      job: { ...image.job, aspect_ratio: "9:16" },
      artifact: { ...image.artifact, width, height },
    };
    const { container } = render(<Gallery messages={[{ ...message, images: [portrait] }]} />);
    expect(container.querySelector('[data-ui="image-generation-grid"]')).toHaveStyle({ "--generation-aspect-ratio": "0.5625" });
  });

  it("uses the decoded preview when the stored ratio is wrong and ignores the download icon", () => {
    const { container } = render(<Gallery />);
    const grid = container.querySelector('[data-ui="image-generation-grid"]');
    const preview = screen.getByRole("img", { name: ru.files.generatedImageAlt });
    const icon = screen.getByRole("link").querySelector("img")!;
    Object.defineProperties(preview, { naturalWidth: { value: 360 }, naturalHeight: { value: 640 } });
    Object.defineProperties(icon, { naturalWidth: { value: 20 }, naturalHeight: { value: 20 } });
    fireEvent.load(preview);
    fireEvent.load(icon);
    expect(grid).toHaveStyle({ "--generation-aspect-ratio": "0.5625" });
  });

  it("orders and deduplicates images from assistant messages only", () => {
    expect(collectConversationImages([
      secondMessage, message, { ...message, seq: 6 },
      { ...message, seq: 1, role: "user", images: [secondImage] },
    ])).toEqual([image, secondImage]);
  });

  it("keeps the selected file when more messages arrive and isolates a different conversation", () => {
    const view = render(<Gallery messages={[secondMessage]} />);
    fireEvent.click(screen.getByRole("button", { name: "Открыть файл: Облако" }));
    view.rerender(<Gallery messages={[message, secondMessage]} />);
    let dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAccessibleName(`${ru.files.previewDialogLabel}: Облако`);
    expect(within(dialog).getAllByTestId("file-preview-thumbnail")).toHaveLength(2);
    fireEvent.click(within(dialog).getByRole("button", { name: ru.files.previewPreviousFile }));
    expect(dialog).toHaveAccessibleName(`${ru.files.previewDialogLabel}: Журавль`);
    fireEvent.click(within(dialog).getByRole("button", { name: ru.files.previewNextFile }));
    expect(dialog).toHaveAccessibleName(`${ru.files.previewDialogLabel}: Облако`);
    view.rerender(<Gallery id="20000000-0000-4000-8000-000000000002" messages={[message]} />);
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Открыть файл: Журавль" }));
    dialog = screen.getByRole("dialog");
    expect(within(dialog).queryByText("Облако")).toBeNull();
    expect(within(dialog).queryByRole("button", { name: ru.files.previewNextFile })).toBeNull();
  });

  it("loads all older pages of this conversation before opening and reuses them on the next open", async () => {
    vi.mocked(webBrowserFetch)
      .mockResolvedValueOnce(Response.json({ items: [secondMessage], has_more_before: true }))
      .mockResolvedValueOnce(Response.json({ items: [message], has_more_before: false }));
    const latest = { ...secondMessage, seq: 104 };
    render(<Gallery messages={[latest]} hasMoreBefore />);
    fireEvent.click(screen.getByRole("button", { name: "Открыть файл: Облако" }));
    expect(screen.getByRole("status")).toHaveTextContent(ru.conversations.imagesLoading);
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getAllByTestId("file-preview-thumbnail")).toHaveLength(2);
    expect(dialog).toHaveAccessibleName(`${ru.files.previewDialogLabel}: Облако`);
    expect(vi.mocked(webBrowserFetch).mock.calls.map(([path]) => path)).toEqual([
      `/web/v1/conversations/${conversationID}/messages?before_seq=104&limit=100`,
      `/web/v1/conversations/${conversationID}/messages?before_seq=4&limit=100`,
    ]);
    closePreview();
    fireEvent.click(screen.getByRole("button", { name: "Открыть файл: Облако" }));
    expect(screen.getByRole("dialog")).toBeVisible();
    expect(webBrowserFetch).toHaveBeenCalledTimes(2);
  });

  it("allows retry after a failed gallery load without silently opening an incomplete gallery", async () => {
    vi.mocked(webBrowserFetch).mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(Response.json({ items: [message], has_more_before: false }));
    render(<Gallery messages={[secondMessage]} hasMoreBefore />);
    fireEvent.click(screen.getByRole("button", { name: "Открыть файл: Облако" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(ru.conversations.imagesLoadFailure);
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Открыть файл: Облако" }));
    expect(await screen.findByRole("dialog")).toBeVisible();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("aborts an unfinished request when leaving the conversation", async () => {
    let signal: AbortSignal | undefined;
    vi.mocked(webBrowserFetch).mockImplementation((_path, init) => {
      signal = init?.signal as AbortSignal;
      return new Promise(() => {});
    });
    const view = render(<Gallery messages={[secondMessage]} hasMoreBefore />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Открыть файл: Облако" })));
    view.unmount();
    expect(signal?.aborted).toBe(true);
  });

  it("stops pagination if the API repeats a page without moving the cursor", async () => {
    vi.mocked(webBrowserFetch).mockResolvedValue(Response.json({ items: [secondMessage], has_more_before: true }));
    render(<Gallery messages={[secondMessage]} hasMoreBefore />);
    fireEvent.click(screen.getByRole("button", { name: "Открыть файл: Облако" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(ru.conversations.imagesLoadFailure);
    expect(webBrowserFetch).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("accepts safe shared metadata and rejects private URLs or unfinished jobs", () => {
    expect(parseConversationMessageList({ items: [message] }).items[0].images).toEqual([image]);
    expect(() => parseConversationMessageList({ items: [{ ...message, images: [{ ...image, url: "https://private.invalid/file" }] }] })).toThrow();
    expect(() => parseConversationMessageList({ items: [{ ...message, images: [{ ...image, job: { ...image.job, status: "queued" } }] }] })).toThrow();
    expect(parseConversationMessageList({ items: [{ ...message, images: undefined }] }).items[0].images).toBeUndefined();
  });
});

it("renders video outputs from safe artifact IDs within the assistant message", () => {
  const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  const { unmount } = render(<ConversationAssistantMessage message={{
    ...message, images: undefined, videos: [{ id: image.artifact.id, mime_type: "video/mp4", width: 1280, height: 720 }],
  }} />);
  const video = screen.getByLabelText("Сгенерированное видео");
  const start = screen.getByRole("button", { name: "Воспроизвести: Сгенерированное видео" });
  expect(video).toHaveAttribute("src", `/web/v1/video-artifacts/${image.artifact.id}`);
  expect(video).not.toHaveAttribute("controls");
  expect(video).not.toHaveAttribute("autoplay");
  expect(start).toBeVisible();
  fireEvent.mouseEnter(start);
  expect(screen.queryByRole("slider", { name: "Позиция воспроизведения" })).toBeNull();
  expect(screen.queryByRole("link", { name: "Скачать видео" })).toBeNull();

  fireEvent.click(start);
  expect(play).toHaveBeenCalledOnce();
  expect(screen.getByRole("button", { name: "Пауза" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Скорость воспроизведения" })).toBeVisible();
  expect(screen.getByRole("link", { name: "Скачать видео" })).toHaveAttribute("download");
  unmount();
  play.mockRestore();
});

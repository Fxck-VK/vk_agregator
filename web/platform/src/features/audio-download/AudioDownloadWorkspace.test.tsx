import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import { webBrowserFetch, webBrowserMutation } from "@/lib/web-api/browser";
import { AudioDownloadWorkspace } from "./AudioDownloadWorkspace";

vi.mock("@/lib/web-api/browser", () => ({ webBrowserFetch: vi.fn(), webBrowserMutation: vi.fn() }));

const jobId = "11111111-1111-4111-8111-111111111111";
const artifactId = "22222222-2222-4222-8222-222222222222";
const sourceURL = "https://soundcloud.com/artist/track";

beforeEach(() => {
  vi.resetAllMocks();
  sessionStorage.clear();
});

it("submits a trimmed link once, then offers the MP3 only after the owned job succeeds", async () => {
  vi.mocked(webBrowserMutation).mockResolvedValue(Response.json({ id: jobId, status: "queued" }, { status: 201 }));
  vi.mocked(webBrowserFetch).mockResolvedValue(Response.json({ id: jobId, status: "succeeded", artifact_id: artifactId }));
  const { unmount } = render(<AudioDownloadWorkspace />);
  const field = screen.getByRole("textbox", { name: "Ссылка" });
  const submit = screen.getByRole("button", { name: "Подготовить MP3" });
  expect(field).toHaveAttribute("type", "url");
  expect(field).toHaveAttribute("placeholder", "Вставьте ссылку на YouTube или SoundCloud");
  expect(submit).toHaveAttribute("data-ui", "chat-submit-button");
  expect(submit).toBeDisabled();
  fireEvent.change(field, { target: { value: ` ${sourceURL} ` } });
  fireEvent.click(submit);
  fireEvent.click(submit);
  expect(screen.queryByRole("link", { name: "Скачать MP3" })).not.toBeInTheDocument();

  const download = await screen.findByRole("link", { name: "Скачать MP3" });
  expect(download).toHaveAttribute("href", `/web/v1/audio-download-artifacts/${artifactId}`);
  expect(download).toHaveAttribute("download");
  expect(webBrowserMutation).toHaveBeenCalledTimes(1);
  expect(webBrowserMutation).toHaveBeenCalledWith("/web/v1/audio-download-jobs", expect.objectContaining({
    method: "POST", body: JSON.stringify({ url: sourceURL }),
    headers: expect.objectContaining({ "X-Idempotency-Key": expect.any(String) }),
  }));
  expect(webBrowserFetch).toHaveBeenCalledWith(`/web/v1/audio-download-jobs/${jobId}`, expect.objectContaining({ signal: expect.any(AbortSignal) }));

  unmount();
  vi.mocked(webBrowserFetch).mockResolvedValue(Response.json({ id: jobId, status: "succeeded", artifact_id: artifactId }));
  render(<AudioDownloadWorkspace />);
  expect(await screen.findByRole("link", { name: "Скачать MP3" })).toBeVisible();
  expect(webBrowserMutation).toHaveBeenCalledTimes(1);
});

it("reuses the idempotency key after an ambiguous submit failure", async () => {
  vi.mocked(webBrowserMutation).mockRejectedValueOnce(new TypeError("offline"))
    .mockResolvedValueOnce(Response.json({ id: jobId, status: "succeeded", artifact_id: artifactId }));
  render(<AudioDownloadWorkspace />);
  fireEvent.change(screen.getByRole("textbox", { name: "Ссылка" }), { target: { value: sourceURL } });
  const submit = screen.getByRole("button", { name: "Подготовить MP3" });
  fireEvent.click(submit);
  expect(await screen.findByRole("alert")).toHaveTextContent("Не удалось начать обработку");
  fireEvent.click(submit);
  expect(await screen.findByRole("link", { name: "Скачать MP3" })).toBeVisible();

  const [first, second] = vi.mocked(webBrowserMutation).mock.calls;
  expect(first).toEqual(second);
});

it("keeps counting across submission, polling and reload before showing the download", async () => {
  vi.useFakeTimers();
  try {
    let accept: (response: Response) => void = () => {};
    vi.mocked(webBrowserMutation).mockImplementation(() => new Promise(resolve => { accept = resolve; }));
    vi.mocked(webBrowserFetch).mockImplementation(async () => Response.json({ id: jobId, status: "queued" }));
    const timer = () => screen.getByRole("timer", { name: "Прошло времени" });
    const { unmount } = render(<AudioDownloadWorkspace />);
    fireEvent.change(screen.getByRole("textbox", { name: "Ссылка" }), { target: { value: sourceURL } });
    fireEvent.click(screen.getByRole("button", { name: "Подготовить MP3" }));
    expect(timer()).toHaveTextContent("0:00");
    await act(async () => vi.advanceTimersByTimeAsync(2000));
    expect(timer()).toHaveTextContent("0:02");
    await act(async () => accept(Response.json({ id: jobId, status: "queued" })));
    await act(async () => vi.advanceTimersByTimeAsync(1000));
    expect(timer()).toHaveTextContent("0:03");

    unmount();
    render(<AudioDownloadWorkspace />);
    await act(async () => vi.advanceTimersByTimeAsync(1));
    expect(timer()).toHaveTextContent("0:03");
    vi.mocked(webBrowserFetch).mockResolvedValueOnce(Response.json({ id: jobId, status: "succeeded", artifact_id: artifactId }));
    await act(async () => vi.advanceTimersByTimeAsync(2500));
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Скачать MP3" })).toBeVisible();
  } finally {
    vi.useRealTimers();
  }
});

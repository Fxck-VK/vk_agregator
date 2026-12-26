import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ComponentPropsWithoutRef, ReactNode } from "react";
import { PresentationWorkspace } from "./PresentationWorkspace";
import { emptyBrief, presentationPrompt } from "./deck-content";
import { getDeckAppearance, saveDeckDraft } from "./deck-run";

const client = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock("@/lib/web-api/browser", () => ({ webBrowserFetch: client.read, webBrowserMutation: vi.fn() }));
vi.mock("@/features/account/WorkspaceAccount/WorkspaceAccount", () => ({
  useWorkspaceAccountSnapshot: () => ({ profile: { account_id: "account" } }),
}));
vi.mock("@/components/layout/WorkspacePageFrame/WorkspacePageFrame", () => ({
  WorkspacePageFrame: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));
vi.mock("@/i18n/LocaleProvider", () => ({
  useLocale: () => "ru",
  useDictionary: () => ({ navigation: { presentations: "Презентации" } }),
}));
vi.mock("@/i18n/Link", () => ({
  default: (props: ComponentPropsWithoutRef<"a"> & { prefetch?: boolean }) => {
    const anchor = { ...props };
    delete anchor.prefetch;
    return <a {...anchor} />;
  },
}));
vi.mock("./PresentationStudio", () => ({
  PresentationStudio: ({ initialRun }: { initialRun?: { job: string } }) =>
    <p>{initialRun?.job ?? "Новый бриф"}</p>,
}));

const conversation = "12345678-0000-4000-8000-012345678901";
const job = "12345678-0000-4000-8000-012345678902";
const entry = {
  conversation_id: conversation, job_id: job, title: "Alfa Romeo",
  status: "provider_processing", created_at: "2026-11-25T14:00:00Z", model_name: "Модель",
};

afterEach(() => { cleanup(); vi.resetAllMocks(); vi.useRealTimers(); });

describe("workspace presentation history", () => {
  it("opens the list from the workspace and links each status to the exact job", async () => {
    client.read.mockResolvedValueOnce(Response.json({ items: [{ ...entry, title: "Презентация · Alfa Romeo" }] }));
    render(<PresentationWorkspace preview={false} />);
    expect(screen.getByRole("link", { name: "Новая презентация" })).toHaveAttribute("href", "/app/presentations?new=1");
    const presentation = await screen.findByRole("link", { name: "Alfa Romeo" });
    expect(presentation).toHaveAttribute(
      "href", `/app/presentations?run=${conversation}&job=${job}`,
    );
    expect(presentation).toHaveAccessibleDescription(/Модель пишет слайды/);
    expect(screen.getByText("Модель пишет слайды")).toBeVisible();
    expect(screen.getByText("Alfa Romeo")).toBeVisible();
    expect(screen.queryByRole("button", { name: /Обновить|Повторить/ })).not.toBeInTheDocument();
  });

  it("offers retry when the history read fails and removes it after recovery", async () => {
    client.read.mockResolvedValueOnce(new Response(null, { status: 503 }));
    client.read.mockResolvedValueOnce(Response.json({ items: [{ ...entry, status: "succeeded" }] }));
    render(<PresentationWorkspace preview={false} />);

    const retry = await screen.findByRole("button", { name: "Повторить" });
    expect(screen.getByRole("alert")).toHaveTextContent("Не удалось загрузить презентации.");
    fireEvent.click(retry);

    expect(await screen.findByText("Готово")).toBeVisible();
    expect(screen.getByRole("link", { name: "Alfa Romeo" })).toHaveAttribute(
      "href", `/app/presentations?run=${conversation}&job=${job}&view=1`,
    );
    expect(retry).not.toBeInTheDocument();
    expect(client.read).toHaveBeenCalledTimes(2);
  });

  it("refreshes active items and stops polling after completion", async () => {
    vi.useFakeTimers();
    client.read.mockResolvedValueOnce(Response.json({ items: [entry] }));
    client.read.mockResolvedValueOnce(Response.json({ items: [{ ...entry, status: "succeeded" }] }));
    render(<PresentationWorkspace preview={false} />);
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(screen.getByText("Модель пишет слайды")).toBeVisible();
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(screen.getByText("Готово")).toBeVisible();
    await act(() => vi.advanceTimersByTimeAsync(30_000));
    expect(client.read).toHaveBeenCalledTimes(2);
  });

  it("keeps an explicit route back to the list when reopening a job", () => {
    render(<PresentationWorkspace preview={false} run={{ conversation, job }} />);
    expect(screen.getByRole("link", { name: "Мои презентации" })).toHaveAttribute("href", "/app/presentations");
    expect(screen.getByText(job)).toBeVisible();
    expect(client.read).not.toHaveBeenCalled();
  });

  it("opens a ready result with its saved slides only after reading the exact job", async () => {
    const prompt = presentationPrompt({ ...emptyBrief, topic: "Alfa Romeo" });
    const slides = [{ title: "Титульный слайд", points: ["Вступление"] }, { title: "История", points: ["Первый автомобиль"] }];
    saveDeckDraft("account", job, slides);
    try {
      client.read.mockResolvedValueOnce(new Response(null, { status: 503 }));
      client.read.mockResolvedValueOnce(Response.json({ job_id: job, status: "succeeded", prompt, answer: "Исходный результат" }));
      render(<PresentationWorkspace preview={false} viewPresentation run={{ conversation, job }} />);

      const retry = await screen.findByRole("button", { name: "Повторить" });
      expect(screen.queryByText("Титульный слайд")).not.toBeInTheDocument();
      fireEvent.click(retry);

      expect(await screen.findByRole("heading", { name: "Титульный слайд" })).toBeVisible();
      expect(screen.getByRole("button", { name: "Скачать в PowerPoint" })).toHaveTextContent("Скачать в PowerPoint");
      expect(client.read).toHaveBeenLastCalledWith(`/web/v1/presentations/${conversation}?job_id=${job}`,
        expect.objectContaining({ cache: "no-store", signal: expect.any(AbortSignal) }));
      expect(screen.getByRole("link", { name: "Мои презентации" })).toHaveAttribute("href", "/app/presentations");
      expect(screen.queryByText(job)).not.toBeInTheDocument();
      expect(screen.queryByText("Новый бриф")).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Шаблон · Базовый" }));
      fireEvent.click(screen.getByRole("button", { name: "Слайды" }));
      expect(screen.getAllByRole("button", { name: /^Скачать образец PPTX/ })).toHaveLength(3);
      fireEvent.click(screen.getByRole("button", { name: "Живой архив" }));
      expect(getDeckAppearance("account", job)?.template?.id).toBe("archive");
      expect(screen.getByRole("heading", { name: "Титульный слайд" })).toBeVisible();
      fireEvent.click(screen.getByRole("button", { name: "Шаблон · Живой архив" }));
      fireEvent.click(screen.getByRole("button", { name: "Чертёж" }));
      expect(getDeckAppearance("account", job)?.template?.id).toBe("blueprint");
      expect(getDeckAppearance("other", job)).toBeUndefined();
      expect(screen.getByRole("heading", { name: "Титульный слайд" })).toBeVisible();
      fireEvent.click(screen.getByRole("button", { name: "Шаблон · Чертёж" }));
      const upload = screen.getByLabelText("Загрузить шаблон");
      fireEvent.change(upload, { target: { files: [new File(["bad"], "sample.pptm")] } });
      expect(screen.getByRole("alert")).toHaveTextContent("Не удалось прочитать оформление");
      expect(getDeckAppearance("account", job)?.template?.id).toBe("blueprint");
      fireEvent.click(screen.getByRole("button", { name: "Сбросить шаблон" }));
      expect(getDeckAppearance("account", job)?.template).toBeUndefined();
      expect(client.read).toHaveBeenCalledTimes(2);
      fireEvent.click(screen.getByRole("button", { name: "Следующий слайд" }));
      expect(screen.getByRole("heading", { name: "История" })).toBeVisible();
      expect(screen.getByRole("button", { name: "Следующий слайд" })).toBeDisabled();
    } finally {
      sessionStorage.removeItem(`epifera:deck-draft:account:${job}`);
      sessionStorage.removeItem(`epifera:deck-draft:account:${job}:appearance`);
    }
  });

  it("uses the server cursor for older pages and allows returning to the latest page", async () => {
    client.read.mockResolvedValueOnce(Response.json({ items: [{ ...entry, status: "succeeded" }], next_cursor: "opaque" }));
    client.read.mockResolvedValueOnce(Response.json({ items: [{ ...entry, title: "Прежняя тема", status: "failed_terminal" }] }));
    client.read.mockResolvedValueOnce(Response.json({ items: [{ ...entry, status: "succeeded" }], next_cursor: "opaque" }));
    render(<PresentationWorkspace preview={false} />);
    fireEvent.click(await screen.findByRole("button", { name: "Старее" }));
    expect(await screen.findByText("Прежняя тема")).toBeVisible();
    expect(screen.getByText("Ошибка генерации")).toBeVisible();
    expect(client.read.mock.calls[1][0]).toBe("/web/v1/presentations?cursor=opaque");
    fireEvent.click(screen.getByRole("button", { name: "Новее" }));
    expect(await screen.findByText("Alfa Romeo")).toBeVisible();
  });
});

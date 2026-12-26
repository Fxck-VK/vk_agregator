import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PresentationStudio } from "./PresentationStudio";
import { emptyBrief, presentationPrompt } from "./deck-content";

const client = vi.hoisted(() => ({ read: vi.fn(), write: vi.fn(), replace: vi.fn(), search: "" }));
vi.mock("@/lib/web-api/browser", () => ({ webBrowserFetch: client.read, webBrowserMutation: client.write }));
vi.mock("@/i18n/navigation", () => ({
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(client.search),
}));
const router = { replace: client.replace };
vi.mock("@/i18n/Link", () => ({
  default: ({ children, href }: { children: string; href: string }) => <a href={href}>{children}</a>,
}));

const conversation = "12345678-0000-4000-8000-012345678901";
const job = "12345678-0000-4000-8000-012345678902";

afterEach(() => { cleanup(); vi.resetAllMocks(); vi.useRealTimers(); client.search = ""; });

it("resumes the exact URL job when browser Back restores the new presentation view", async () => {
  client.search = `run=${conversation}&job=${job}`;
  client.read.mockResolvedValue(Response.json({ job_id: job, status: "provider_processing", prompt: "" }));
  render(<PresentationStudio accountId="account" local={false} />);
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Модель пишет слайды"));
  expect(client.read).toHaveBeenCalledWith(`/web/v1/presentations/${conversation}?job_id=${job}`, expect.any(Object));
  expect(client.write).not.toHaveBeenCalled();
});

it("opens the shared example viewer after the local generation indicator", async () => {
  vi.useFakeTimers();
  render(<PresentationStudio workspace local localApiUnavailable />);
  fireEvent.change(screen.getByRole("textbox", { name: "Тема презентации" }), { target: { value: "Проверка" } });
  fireEvent.click(screen.getByRole("button", { name: "Продолжить" }));

  expect(screen.getByRole("listitem", { current: "step" })).toHaveTextContent("Генерация");
  expect(screen.getByRole("status")).toHaveTextContent("Готовим локальный пример презентации");
  expect(screen.queryByRole("textbox", { name: "Ответ нейросети" })).not.toBeInTheDocument();
  expect(client.replace).not.toHaveBeenCalled();

  await act(() => vi.advanceTimersByTimeAsync(2400));

  expect(client.replace).toHaveBeenCalledExactlyOnceWith("/app/presentations?example=1");
  expect(client.read).not.toHaveBeenCalled();
  expect(client.write).not.toHaveBeenCalled();
});

it("takes a completed workspace run to the viewer for that exact job", async () => {
  const answer = Array.from({ length: 5 }, (_, index) => `## Слайд ${index + 1}\n- Тезис`).join("\n\n");
  client.read.mockImplementation(async () => Response.json({
    job_id: job, status: "succeeded", prompt: presentationPrompt({ ...emptyBrief, topic: "Проверка" }), answer,
  }));
  render(<PresentationStudio workspace accountId="account" local={false} initialRun={{ conversation, job }} />);

  await waitFor(() => expect(client.replace).toHaveBeenCalledExactlyOnceWith(
    `/app/presentations?run=${conversation}&job=${job}&view=1`,
  ));
  expect(screen.queryByRole("button", { name: "Изменить слайд" })).not.toBeInTheDocument();
  expect(client.write).not.toHaveBeenCalled();
});

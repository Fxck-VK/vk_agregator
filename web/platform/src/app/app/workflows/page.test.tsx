import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { getRequestReleaseState } from "@/features/release/server";
import { webServerFetch } from "@/lib/web-api/server";

import WorkflowsPage from "./page";

vi.mock("server-only", () => ({}));
vi.mock("@/features/release/server", () => ({ getRequestReleaseState: vi.fn() }));
vi.mock("@/features/release/ReleaseViewProvider", async () => {
  const { allowsReleasePath } = await import("@/features/release/policy");
  return { useReleaseView: () => ({ allowsPath: (href: string) => allowsReleasePath(href, "dev") }) };
});
vi.mock("@/lib/web-api/server", () => ({ webServerFetch: vi.fn() }));
vi.mock("@/i18n/server", async () => {
  const { getDictionary } = await import("@/i18n/dictionary");
  return { getRequestDictionary: async () => getDictionary("ru"), getRequestLocale: async () => "ru" };
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it("shows the catalogue estimate locally and links the whole card to presentations", async () => {
  vi.mocked(getRequestReleaseState).mockResolvedValue({ view: "dev", canSwitch: true, localSimulation: true });
  render(await WorkflowsPage());

  const card = screen.getByRole("link", { name: "Презентации" });
  expect(card).toHaveAttribute("href", "/ru/app/presentations");
  expect(card).toHaveTextContent("Создавайте слайды по описанию и скачивайте их в PowerPoint.");
  expect(card).toHaveTextContent("≈ 5");
  expect(within(card).getByTestId("credit-star-icon")).toBeInTheDocument();
  expect(webServerFetch).not.toHaveBeenCalled();
});

it("displays the current server quote and keeps the link usable if the quote is unavailable", async () => {
  vi.mocked(getRequestReleaseState).mockResolvedValue({ view: "dev", canSwitch: true, localSimulation: false });
  vi.mocked(webServerFetch).mockResolvedValueOnce(Response.json({ model_id: "model", model_name: "Модель", credits: 15 }))
    .mockResolvedValueOnce(new Response(null, { status: 503 }));
  const { rerender } = render(await WorkflowsPage());

  expect(screen.getByRole("link", { name: "Презентации" })).toHaveTextContent("15");
  expect(webServerFetch).toHaveBeenCalledWith("/web/v1/presentations/quote", expect.objectContaining({ redirect: "error" }));

  rerender(await WorkflowsPage());
  const card = screen.getByRole("link", { name: "Презентации" });
  expect(card).toHaveTextContent("Цена недоступна");
  expect(card).toHaveAttribute("href", "/ru/app/presentations");
  expect(within(card).queryByTestId("credit-star-icon")).toBeNull();
});

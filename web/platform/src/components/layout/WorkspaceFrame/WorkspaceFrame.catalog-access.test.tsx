import { act, cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/ru/app",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/lib/web-api/browser", () => ({ webBrowserFetch: vi.fn(), webBrowserMutation: vi.fn() }));

import { webBrowserFetch } from "@/lib/web-api/browser";
import { clearModelCatalogCache } from "@/features/models/model-catalog-cache";
import { WorkspaceHome } from "@/features/workspace/WorkspaceHome/WorkspaceHome";
import { GuestWorkspaceFrame } from "./WorkspaceFrame";

afterEach(() => { cleanup(); clearModelCatalogCache(); vi.resetAllMocks(); vi.unstubAllGlobals(); });

it("keeps the real guest header and home from requesting or displaying the private catalogue", async () => {
  vi.stubGlobal("matchMedia", (media: string) => ({ matches: false, media, onchange: null, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn(), dispatchEvent: vi.fn() }));
  vi.mocked(webBrowserFetch).mockResolvedValue(Response.json({ error: "unauthorized" }, { status: 401 }));
  render(<GuestWorkspaceFrame><WorkspaceHome access="guest" /></GuestWorkspaceFrame>);
  await act(async () => {});
  expect(vi.mocked(webBrowserFetch).mock.calls.some(([path]) => path === "/web/v1/models")).toBe(false);
  expect(screen.queryByText(/Каталог нейросетей временно недоступен/)).not.toBeInTheDocument();
  expect(screen.queryByText(/Нейросети временно недоступны/)).not.toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "Популярные нейросети" })).not.toBeInTheDocument();
  expect(within(screen.getByTestId("workspace-header")).getByRole("link", { name: "Войти" })).toHaveAttribute("href", "/ru/login");
});

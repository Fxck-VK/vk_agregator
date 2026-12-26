import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { brandLogoPath } from "@/config/brand";
import Link from "next/link";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

const releaseView = vi.hoisted(() => ({ view: "dev" }));
afterEach(() => {
  releaseView.view = "dev";
  vi.mocked(usePathname).mockReturnValue("/app");
  vi.mocked(useSearchParams).mockReset();
  cleanup();
  vi.unstubAllGlobals();
});
vi.mock("@/features/release/ReleaseViewProvider", () => ({ useReleaseView: () => ({
  ...releaseView,
  allowsPath: (href: string) => releaseView.view === "dev" || !["/app/music", "/app/speech", "/app/presentations", "/app/workflows"].includes(href),
}) }));

it("keeps Audio linked to MP3 downloads when music and speech are unavailable", () => {
  mockNarrowViewport();
  releaseView.view = "prod";
  const view = render(<Sidebar />);
  expect(view.container.querySelector('a[href="/ru/app/music"]')).toBeNull();
  expect(view.container.querySelector('a[href="/ru/app/audio-download"]')).toHaveTextContent("Аудио");
  expect(view.container.querySelector('a[href="/ru/app/workflows"]')).toBeNull();
  releaseView.view = "dev";
});

vi.mock("next/navigation", () => ({
  usePathname: vi.fn(() => "/app"),
  useSearchParams: vi.fn(),
  useRouter: vi.fn(),
}));

vi.mock("@/lib/web-api/browser", () => ({
  webBrowserMutation: vi.fn(),
}));

import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { ru } from "@/i18n/ru";
import { SidebarConversations } from "@/features/conversations/SidebarConversations/SidebarConversations";
import { webBrowserMutation } from "@/lib/web-api/browser";
import type { ConversationItem } from "@/lib/web-api/contracts";

import { Sidebar, workspaceNavigationItems } from "./Sidebar";
import sidebarStyles from "./Sidebar.module.css";

const recentConversations: ConversationItem[] = Array.from({ length: 20 }, (_, index) => ({
  id: `d7c979f5-24e5-4f88-924b-a592d6e5a${String(index).padStart(3, "0")}`,
  title: `Recent chat ${index + 1}`,
  created_at: "2026-07-31T09:00:00Z",
  updated_at: "2026-07-31T09:05:00Z",
}));

function mockNarrowViewport() {
  vi.stubGlobal("matchMedia", (query: string): MediaQueryList => ({
    matches: query === "(max-width: 47.99rem)",
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
  }));
}

function mockWideViewport() {
  vi.stubGlobal("matchMedia", (query: string): MediaQueryList => ({
    matches: query === "(min-width: 48rem)",
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
  }));
}

function mockResponsiveViewport(initialDesktop: boolean) {
  let isDesktop = initialDesktop;
  const listeners = new Set<(event: MediaQueryListEvent) => void>();
  vi.stubGlobal("matchMedia", (): MediaQueryList => ({
    get matches() { return isDesktop; },
    media: "(min-width: 48rem)",
    onchange: null,
    addEventListener: (_type: string, listener: EventListenerOrEventListenerObject) => { listeners.add(listener as (event: MediaQueryListEvent) => void); },
    removeEventListener: (_type: string, listener: EventListenerOrEventListenerObject) => { listeners.delete(listener as (event: MediaQueryListEvent) => void); },
    dispatchEvent: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
  }));

  return {
    setDesktop(nextIsDesktop: boolean) {
      isDesktop = nextIsDesktop;
      for (const listener of listeners) listener({ matches: isDesktop } as MediaQueryListEvent);
    },
  };
}

function renderNarrowSidebar({
  account,
  conversations,
}: {
  account?: ReactNode;
  conversations?: ReactNode;
} = {}) {
  mockNarrowViewport();
  render(<Sidebar account={account} conversations={conversations} />);

  const trigger = screen.getByRole("button", { name: ru.navigation.openMenuLabel });
  const panel = screen.getByTestId("sidebar-panel");

  return { panel, trigger };
}

function openNavigation(trigger: HTMLElement) {
  fireEvent.click(trigger);

  return screen.getByRole("link", { name: ru.brand.name });
}

function submitVisibleRename() {
  const input = screen.getByRole("textbox", { name: ru.conversations.renameInputLabel });
  fireEvent.keyDown(input, { key: "Enter" });
  return input;
}

async function expectPendingConversation(title: string) {
  const actionsLabel = `${ru.conversations.actionsLabel}: ${title}`;
  await vi.waitFor(() => expect(screen.getByRole("button", { name: actionsLabel })).toBeDisabled());
}

describe("Sidebar", () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  it("defines the fixed workspace routes with the requested icon order", () => {
    expect(workspaceNavigationItems).toEqual([
      { href: "/app/chats", icon: "edit", label: ru.navigation.chats, prefetch: true },
      { href: "/app/files", icon: "file", label: ru.navigation.files, prefetch: true },
      { href: "/app/models", icon: "grid", label: ru.navigation.models, prefetch: true },
      { href: "/app/music", icon: "music", label: "Аудио", prefetch: true },
      { href: "/app/inspiration", icon: "image", label: ru.navigation.inspiration, prefetch: true },
      { href: "/app/workflows", icon: "workflow", label: "Воркфлоу", prefetch: true },
    ]);
  });

  it("uses the NeiroHub brand as the workspace-home link and renders navigation icons in order", () => {
    mockWideViewport();
    render(<Sidebar />);

    const brandLink = screen.getByRole("link", { name: ru.brand.name });
    expect(brandLink).toHaveAttribute("href", "/ru/app");
    expect(decodeURIComponent(within(brandLink).getByTestId("neirohub-brand-chip").getAttribute("src") ?? "")).toContain(brandLogoPath);
    expect(within(brandLink).queryByText(ru.brand.monogram)).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: ru.navigation.workspace })).not.toBeInTheDocument();

    const navigation = screen.getByRole("navigation", { name: ru.navigation.label });
    const links = within(navigation).getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual([
      ru.navigation.chats,
      ru.navigation.files,
      ru.navigation.models,
      "Аудио",
      ru.navigation.inspiration,
      "Воркфлоу",
    ]);
    expect(links.map((link) => link.querySelector("[data-icon]")?.getAttribute("data-icon"))).toEqual([
      "edit",
      "file",
      "grid",
      "music",
      "image",
      "workflow",
    ]);
  });

  it.each(["/app/workflows", "/app/presentations"])("keeps Воркфлоу active on %s and links to the catalogue", pathname => {
    mockWideViewport();
    vi.mocked(usePathname).mockReturnValue(pathname);
    render(<Sidebar />);
    const link = screen.getByRole("link", { name: "Воркфлоу" });
    expect(link).toHaveAttribute("href", "/ru/app/workflows");
    expect(link).toHaveAttribute("aria-current", "page");
  });

  it("keeps the workspace navigation and chats when opening MP3 from Воркфлоу", () => {
    mockWideViewport();
    vi.mocked(usePathname).mockReturnValue("/app/audio-download");
    vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams("from=workflows") as ReturnType<typeof useSearchParams>);
    render(<Sidebar conversations={<p>Список чатов</p>} />);

    expect(screen.getByRole("link", { current: "page" })).toHaveAccessibleName("Воркфлоу");
    expect(screen.getByRole("link", { name: "Аудио" })).toHaveAttribute("href", "/ru/app/music");
    expect(screen.getByText("Список чатов")).toBeVisible();
    expect(screen.queryByRole("link", { name: "Вернуться в Epifera" })).not.toBeInTheDocument();
  });

  it.each(["/app/music", "/app/speech", "/app/audio-download"])("shows the audio section menu and a return link on %s", pathname => {
    vi.mocked(usePathname).mockReturnValue(pathname);
    mockWideViewport();
    render(<Sidebar />);

    const navigation = screen.getByRole("navigation", { name: ru.navigation.label });
    const links = within(navigation).getAllByRole("link");
    expect(links.map(link => link.textContent)).toEqual(["Вернуться в Epifera", "Музыка", "Речь", "Скачать MP3"]);
    expect(links[0]).toHaveAttribute("href", "/ru/app");
    expect(links[1]).toHaveAttribute("href", "/ru/app/music");
    expect(links[2]).toHaveAttribute("href", "/ru/app/speech");
    expect(links[2].querySelector('[data-icon="sound-waves"]')).toHaveAttribute("aria-hidden", "true");
    expect(links[3]).toHaveAttribute("href", "/ru/app/audio-download");
    expect(links.filter(link => link.hasAttribute("aria-current"))).toEqual([
      links.find(link => link.getAttribute("href") === `/ru${pathname}`),
    ]);
    expect(screen.queryByRole("link", { name: "Аудио" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: ru.navigation.chats })).not.toBeInTheDocument();
  });

  it("closes the mobile audio drawer when returning to Epifera", () => {
    vi.mocked(usePathname).mockReturnValue("/app/music");
    const { panel, trigger } = renderNarrowSidebar();
    openNavigation(trigger);
    fireEvent.click(screen.getByRole("link", { name: "Вернуться в Epifera" }));
    expect(panel).toHaveAttribute("data-open", "false");
  });

  it("keeps return and audio destinations accessible in the collapsed rail", () => {
    vi.mocked(usePathname).mockReturnValue("/app/speech");
    mockWideViewport();
    render(<Sidebar isDesktopCollapsed onDesktopToggle={vi.fn()} />);
    expect(screen.getByRole("link", { name: "Вернуться в Epifera" })).toHaveAttribute("data-sidebar-tooltip", "Вернуться в Epifera");
    expect(screen.getByRole("link", { name: "Вернуться в Epifera" })).toHaveAttribute("aria-label", "Вернуться в Epifera");
    expect(screen.getByRole("link", { name: "Речь" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Скачать MP3" })).toHaveAttribute("data-sidebar-tooltip", "Скачать MP3");
  });

  it("keeps the narrow drawer closed and inaccessible until its trigger opens it", () => {
    const serverMarkup = renderToStaticMarkup(
      <Sidebar
        account={<button type="button">Выйти</button>}
        conversations={<Link href="/app/chat/recent">Недавний чат</Link>}
      />,
    );
    const { panel, trigger } = renderNarrowSidebar({
      account: <button type="button">Выйти</button>,
      conversations: <Link href="/app/chat/recent">Недавний чат</Link>,
    });

    expect(serverMarkup).toContain('data-open="false"');
    expect(serverMarkup).toContain('aria-expanded="false"');
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(panel).toHaveAttribute("data-open", "false");
    expect(panel).toHaveAttribute("aria-hidden", "true");
    expect(panel).toHaveAttribute("inert");
    expect(screen.queryByRole("link", { name: ru.brand.name })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Выйти" })).not.toBeInTheDocument();
    expect(screen.queryByText(ru.accountPreview.title)).not.toBeInTheDocument();
  });

  it("replaces the burger with a close arrow and restores the burger and focus after closing", () => {
    const { panel, trigger } = renderNarrowSidebar();

    const firstLink = openNavigation(trigger);

    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(trigger).not.toBeVisible();
    expect(panel).toHaveAttribute("data-open", "true");
    expect(firstLink).toHaveFocus();
    expect(screen.getByRole("dialog", { name: ru.navigation.label })).toHaveAttribute("aria-modal", "true");

    const closeControl = within(panel).getByRole("button", { name: ru.navigation.collapseSidebarLabel });
    expect(closeControl.querySelector('img[src="/assets/icons/ui/faq-arrow.svg"]')).toBeInTheDocument();
    fireEvent.click(closeControl);

    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(trigger).toBeVisible();
    expect(panel).toHaveAttribute("aria-hidden", "true");
    expect(trigger).toHaveFocus();
  });

  it("keeps Tab focus in the opened drawer and restores it after Escape", () => {
    const { panel, trigger } = renderNarrowSidebar({
      account: <button type="button">Выйти</button>,
      conversations: <Link href="/app/chat/recent">Недавний чат</Link>,
    });
    const firstLink = openNavigation(trigger);
    const lastControl = screen.getByRole("button", { name: "Выйти" });

    expect(panel).toContainElement(screen.getByRole("link", { name: "Недавний чат" }));
    expect(panel).toContainElement(lastControl);

    fireEvent.keyDown(firstLink, { key: "Tab", shiftKey: true });
    expect(lastControl).toHaveFocus();

    fireEvent.keyDown(lastControl, { key: "Tab" });
    expect(firstLink).toHaveFocus();

    fireEvent.keyDown(window, { key: "Escape" });

    expect(trigger).toHaveFocus();
    expect(screen.queryByRole("link", { name: ru.brand.name })).not.toBeInTheDocument();
  });

  it("closes the narrow drawer after a recent chat selection without restoring trigger focus", () => {
    const { panel, trigger } = renderNarrowSidebar({
      conversations: <Link href="/app/chat/recent">Recent chat</Link>,
    });

    openNavigation(trigger);
    const recentChat = screen.getByRole("link", { name: "Recent chat" });
    recentChat.addEventListener("click", (event) => event.preventDefault(), { once: true });

    fireEvent.click(recentChat);

    expect(panel).toHaveAttribute("data-open", "false");
    expect(panel).toHaveAttribute("aria-hidden", "true");
    expect(panel).toHaveAttribute("inert");
    expect(trigger).not.toHaveFocus();
  });

  it("does not close the narrow drawer when an action inside the conversations slot is clicked", () => {
    const onAction = vi.fn();
    const { panel, trigger } = renderNarrowSidebar({
      conversations: <button onClick={onAction} type="button">Chat action</button>,
    });

    openNavigation(trigger);
    fireEvent.click(screen.getByRole("button", { name: "Chat action" }));

    expect(onAction).toHaveBeenCalledTimes(1);
    expect(panel).toHaveAttribute("data-open", "true");
    expect(trigger).not.toHaveFocus();
  });

  it("uses the chats navigation link as the single new-chat action", () => {
    const { panel, trigger } = renderNarrowSidebar({
      conversations: <SidebarConversations conversations={recentConversations} />,
    });
    openNavigation(trigger);
    const chatsLink = screen.getByRole("link", { name: ru.navigation.chats });

    expect(chatsLink).toHaveAttribute("href", "/ru/app/chats");
    expect(chatsLink).toHaveAttribute("id", "sidebar-new-chat");
    expect(chatsLink).toHaveTextContent(ru.navigation.chats);
    expect(screen.queryByRole("button", { name: ru.conversations.createLabel })).not.toBeInTheDocument();
    chatsLink.addEventListener("click", (event) => event.preventDefault(), { once: true });
    fireEvent.click(chatsLink);

    expect(panel).toHaveAttribute("data-open", "false");
    expect(trigger).toHaveFocus();
  });

  it("closes the narrow drawer after deleting the active chat changes the pathname without restoring trigger focus", async () => {
    mockNarrowViewport();
    let pathname = "/app/chat/d7c979f5-24e5-4f88-924b-a592d6e5a000";
    vi.mocked(usePathname).mockImplementation(() => pathname);
    vi.mocked(webBrowserMutation).mockResolvedValue(new Response(null, { status: 204 }));

    let conversations = recentConversations;
    let rerenderSidebar: (ui: ReactNode) => void = () => {};
    const refresh = vi.fn(() => {
      conversations = conversations.slice(1);
      rerenderSidebar(<Sidebar conversations={<SidebarConversations conversations={conversations} />} />);
    });
    const replace = vi.fn((nextPath: string) => {
      pathname = nextPath;
      rerenderSidebar(<Sidebar conversations={<SidebarConversations conversations={conversations} />} />);
    });
    vi.mocked(useRouter).mockReturnValue({ refresh, replace } as never);

    const rendered = render(<Sidebar conversations={<SidebarConversations conversations={conversations} />} />);
    rerenderSidebar = rendered.rerender;
    const trigger = screen.getByRole("button", { name: ru.navigation.openMenuLabel });
    const panel = screen.getByTestId("sidebar-panel");
    openNavigation(trigger);

    fireEvent.click(screen.getAllByRole("button", { name: new RegExp(ru.conversations.actionsLabel) })[0]);
    fireEvent.click(screen.getByRole("button", { name: ru.conversations.archiveLabel }));
    fireEvent.click(screen.getByRole("button", { name: ru.conversations.archiveConfirmLabel }));

    await vi.waitFor(() => expect(panel).toHaveAttribute("data-open", "false"));
    expect(panel).toHaveAttribute("aria-hidden", "true");
    expect(panel).toHaveAttribute("inert");
    expect(trigger).not.toHaveFocus();
    expect(replace).toHaveBeenCalledWith("/ru/app");
    expect(refresh).not.toHaveBeenCalled();
    expect(screen.queryByRole("link", { name: "Recent chat 1" })).not.toBeInTheDocument();
    expect(panel.contains(document.activeElement)).toBe(false);

    fireEvent.click(trigger);
    expect(screen.queryByRole("link", { name: "Recent chat 1" })).not.toBeInTheDocument();
  }, 10_000);

  it("closes only an open conversation panel on Escape inside the narrow drawer", () => {
    const { panel, trigger } = renderNarrowSidebar({
      conversations: <SidebarConversations conversations={recentConversations} />,
    });

    openNavigation(trigger);
    const actions = screen.getByRole("button", { name: `${ru.conversations.actionsLabel}: Recent chat 1` });
    fireEvent.click(actions);
    fireEvent.click(screen.getByRole("button", { name: ru.conversations.renameLabel }));
    const titleInput = screen.getByRole("textbox", { name: ru.conversations.renameInputLabel });

    fireEvent.keyDown(titleInput, { key: "Escape" });

    expect(screen.queryByRole("textbox", { name: ru.conversations.renameInputLabel })).not.toBeInTheDocument();
    expect(panel).toHaveAttribute("data-open", "true");
    expect(actions).toHaveFocus();
    expect(trigger).not.toHaveFocus();
  });

  it("closes a non-pending row panel before the narrow drawer when Escape starts on another drawer control", () => {
    const { panel, trigger } = renderNarrowSidebar({
      conversations: <SidebarConversations conversations={recentConversations} />,
    });
    const workspace = openNavigation(trigger);
    const actions = screen.getByRole("button", { name: `${ru.conversations.actionsLabel}: Recent chat 1` });
    fireEvent.click(actions);
    workspace.focus();

    fireEvent.keyDown(workspace, { key: "Escape" });

    expect(actions).toHaveAttribute("aria-expanded", "false");
    expect(panel).toHaveAttribute("data-open", "true");
    expect(workspace).toHaveFocus();
    expect(trigger).not.toHaveFocus();
  });

  it("closes a non-pending row panel on desktop when Escape starts outside its action container", () => {
    mockWideViewport();
    render(<Sidebar conversations={<SidebarConversations conversations={recentConversations} />} />);
    const workspace = screen.getByRole("link", { name: ru.brand.name });
    const actions = screen.getByRole("button", { name: `${ru.conversations.actionsLabel}: Recent chat 1` });
    fireEvent.click(actions);
    workspace.focus();

    fireEvent.keyDown(workspace, { key: "Escape" });

    expect(actions).toHaveAttribute("aria-expanded", "false");
    expect(workspace).toHaveFocus();
  });

  it("closes the current row rather than a prior owner when Escape follows an ownership change", () => {
    const { panel, trigger } = renderNarrowSidebar({
      conversations: <SidebarConversations conversations={recentConversations} />,
    });
    openNavigation(trigger);
    const [firstActions, secondActions] = screen.getAllByRole("button", { name: new RegExp(ru.conversations.actionsLabel) });
    fireEvent.click(firstActions);

    act(() => {
      secondActions.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
      window.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "Escape" }));
    });

    expect(firstActions).toHaveAttribute("aria-expanded", "false");
    expect(secondActions).toHaveAttribute("aria-expanded", "false");
    expect(panel).toHaveAttribute("data-open", "true");
  });

  it("clears nested conversation panels while the narrow drawer is inactive", () => {
    const { trigger } = renderNarrowSidebar({
      conversations: <SidebarConversations conversations={recentConversations} />,
    });
    openNavigation(trigger);

    fireEvent.click(screen.getByRole("button", { name: `${ru.conversations.actionsLabel}: Recent chat 1` }));
    fireEvent.click(screen.getByRole("button", { name: ru.conversations.renameLabel }));
    expect(screen.getByRole("textbox", { name: ru.conversations.renameInputLabel })).toBeInTheDocument();

    fireEvent.click(trigger);
    fireEvent.click(trigger);

    expect(screen.queryByRole("textbox", { name: ru.conversations.renameInputLabel })).not.toBeInTheDocument();
  });

  it("invalidates row panels when the desktop sidebar becomes narrow and then reactivates", () => {
    const viewport = mockResponsiveViewport(true);
    render(<Sidebar conversations={<SidebarConversations conversations={recentConversations} />} />);
    const actions = screen.getByRole("button", { name: `${ru.conversations.actionsLabel}: Recent chat 1` });
    fireEvent.click(actions);
    fireEvent.click(screen.getByRole("button", { name: ru.conversations.renameLabel }));
    expect(screen.getByRole("textbox", { name: ru.conversations.renameInputLabel })).toBeInTheDocument();

    act(() => viewport.setDesktop(false));
    expect(screen.getByTestId("sidebar-panel")).toHaveAttribute("data-open", "false");

    act(() => viewport.setDesktop(true));
    expect(screen.getByTestId("sidebar-panel")).toHaveAttribute("data-open", "true");
    expect(screen.queryByRole("textbox", { name: ru.conversations.renameInputLabel })).not.toBeInTheDocument();
  });

  it.each(["trigger", "backdrop", "navigation"] as const)("invalidates row panels after the narrow drawer closes through %s", (closeMethod) => {
    const { trigger } = renderNarrowSidebar({
      conversations: <SidebarConversations conversations={recentConversations} />,
    });
    openNavigation(trigger);
    fireEvent.click(screen.getByRole("button", { name: `${ru.conversations.actionsLabel}: Recent chat 1` }));
    fireEvent.click(screen.getByRole("button", { name: ru.conversations.renameLabel }));

    if (closeMethod === "trigger") fireEvent.click(trigger);
    else if (closeMethod === "backdrop") fireEvent.click(screen.getByRole("button", { name: ru.navigation.closeMenuLabel }));
    else {
      const workspace = screen.getByRole("link", { name: ru.brand.name });
      workspace.addEventListener("click", (event) => event.preventDefault(), { once: true });
      fireEvent.click(workspace);
    }

    fireEvent.click(trigger);
    expect(screen.queryByRole("textbox", { name: ru.conversations.renameInputLabel })).not.toBeInTheDocument();
  });

  it("invalidates row panels when the desktop sidebar collapses and expands", () => {
    mockWideViewport();
    const onDesktopToggle = vi.fn();
    const rendered = render(
      <Sidebar conversations={<SidebarConversations conversations={recentConversations} />} isDesktopCollapsed={false} onDesktopToggle={onDesktopToggle} />,
    );
    fireEvent.click(screen.getByRole("button", { name: `${ru.conversations.actionsLabel}: Recent chat 1` }));
    fireEvent.click(screen.getByRole("button", { name: ru.conversations.renameLabel }));

    rendered.rerender(
      <Sidebar conversations={<SidebarConversations conversations={recentConversations} />} isDesktopCollapsed onDesktopToggle={onDesktopToggle} />,
    );
    rendered.rerender(
      <Sidebar conversations={<SidebarConversations conversations={recentConversations} />} isDesktopCollapsed={false} onDesktopToggle={onDesktopToggle} />,
    );

    expect(screen.queryByRole("textbox", { name: ru.conversations.renameInputLabel })).not.toBeInTheDocument();
  });

  it("does not revive or refocus a pending mutation from a closed drawer session", async () => {
    mockNarrowViewport();
    let settleRequest: (response: Response) => void = () => {};
    vi.mocked(usePathname).mockReturnValue("/app");
    vi.mocked(useRouter).mockReturnValue({ refresh: vi.fn(), replace: vi.fn() } as never);
    vi.mocked(webBrowserMutation).mockReturnValue(new Promise<Response>((resolve) => { settleRequest = resolve; }));

    render(<Sidebar conversations={<SidebarConversations conversations={recentConversations} />} />);
    const trigger = screen.getByRole("button", { name: ru.navigation.openMenuLabel });
    const panel = screen.getByTestId("sidebar-panel");
    openNavigation(trigger);

    fireEvent.click(screen.getByRole("button", { name: `${ru.conversations.actionsLabel}: Recent chat 1` }));
    fireEvent.click(screen.getByRole("button", { name: ru.conversations.renameLabel }));
    submitVisibleRename();
    await expectPendingConversation("Recent chat 1");

    fireEvent.click(trigger);
    fireEvent.click(trigger);
    const focusBeforeSettlement = document.activeElement;
    expect(screen.queryByRole("textbox", { name: ru.conversations.renameInputLabel })).not.toBeInTheDocument();

    settleRequest(new Response(null, { status: 500 }));

    await Promise.resolve();
    await Promise.resolve();
    expect(screen.queryByRole("textbox", { name: ru.conversations.renameInputLabel })).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(document.activeElement).toBe(focusBeforeSettlement);

    fireEvent.keyDown(focusBeforeSettlement as HTMLElement, { key: "Escape" });
    expect(panel).toHaveAttribute("data-open", "false");
  });

  it("keeps the drawer open when Escape is pressed in a visible pending row", async () => {
    mockNarrowViewport();
    vi.mocked(usePathname).mockReturnValue("/app");
    vi.mocked(useRouter).mockReturnValue({ refresh: vi.fn(), replace: vi.fn() } as never);
    vi.mocked(webBrowserMutation).mockReturnValue(new Promise<Response>(() => {}));

    render(<Sidebar conversations={<SidebarConversations conversations={recentConversations} />} />);
    const trigger = screen.getByRole("button", { name: ru.navigation.openMenuLabel });
    const panel = screen.getByTestId("sidebar-panel");
    openNavigation(trigger);
    fireEvent.click(screen.getByRole("button", { name: `${ru.conversations.actionsLabel}: Recent chat 1` }));
    fireEvent.click(screen.getByRole("button", { name: ru.conversations.renameLabel }));
    const titleInput = submitVisibleRename();
    await expectPendingConversation("Recent chat 1");

    fireEvent.keyDown(titleInput, { key: "Escape" });
    expect(panel).toHaveAttribute("data-open", "true");
  });

  it("keeps the drawer open when Escape is pressed on another control while a row is pending", async () => {
    mockNarrowViewport();
    vi.mocked(usePathname).mockReturnValue("/app");
    vi.mocked(useRouter).mockReturnValue({ refresh: vi.fn(), replace: vi.fn() } as never);
    vi.mocked(webBrowserMutation).mockReturnValue(new Promise<Response>(() => {}));

    render(<Sidebar conversations={<SidebarConversations conversations={recentConversations} />} />);
    const trigger = screen.getByRole("button", { name: ru.navigation.openMenuLabel });
    const panel = screen.getByTestId("sidebar-panel");
    const workspace = openNavigation(trigger);
    fireEvent.click(screen.getByRole("button", { name: `${ru.conversations.actionsLabel}: Recent chat 1` }));
    fireEvent.click(screen.getByRole("button", { name: ru.conversations.renameLabel }));
    submitVisibleRename();
    await expectPendingConversation("Recent chat 1");

    workspace.focus();
    fireEvent.keyDown(workspace, { key: "Escape" });
    expect(panel).toHaveAttribute("data-open", "true");
  });

  it("keeps the drawer open for pending A after pending B settles", async () => {
    mockNarrowViewport();
    let settleA: (response: Response) => void = () => {};
    let settleB: (response: Response) => void = () => {};
    vi.mocked(usePathname).mockReturnValue("/app");
    vi.mocked(useRouter).mockReturnValue({ refresh: vi.fn(), replace: vi.fn() } as never);
    vi.mocked(webBrowserMutation)
      .mockReturnValueOnce(new Promise<Response>((resolve) => { settleA = resolve; }))
      .mockReturnValueOnce(new Promise<Response>((resolve) => { settleB = resolve; }));

    render(<Sidebar conversations={<SidebarConversations conversations={recentConversations} />} />);
    const trigger = screen.getByRole("button", { name: ru.navigation.openMenuLabel });
    const panel = screen.getByTestId("sidebar-panel");
    const workspace = openNavigation(trigger);
    const [firstActions, secondActions] = screen.getAllByRole("button", { name: new RegExp(ru.conversations.actionsLabel) });
    fireEvent.click(firstActions);
    fireEvent.click(screen.getByRole("button", { name: ru.conversations.renameLabel }));
    submitVisibleRename();
    await expectPendingConversation("Recent chat 1");
    fireEvent.click(secondActions);
    fireEvent.click(screen.getByRole("button", { name: ru.conversations.renameLabel }));
    submitVisibleRename();
    await expectPendingConversation("Recent chat 2");

    settleB(Response.json(recentConversations[1], { status: 200 }));
    await vi.waitFor(() => expect(firstActions).toBeDisabled());
    await vi.waitFor(() => expect(secondActions).toBeEnabled());
    workspace.focus();
    fireEvent.keyDown(workspace, { key: "Escape" });
    expect(panel).toHaveAttribute("data-open", "true");
    settleA(new Response(null, { status: 500 }));
  });

  it("does not refocus the first row when a second row owns the panel after a rename settles", async () => {
    mockNarrowViewport();
    let settleRequest: (response: Response) => void = () => {};
    const refresh = vi.fn();
    vi.mocked(usePathname).mockReturnValue("/app");
    vi.mocked(useRouter).mockReturnValue({ refresh, replace: vi.fn() } as never);
    vi.mocked(webBrowserMutation).mockReturnValue(new Promise<Response>((resolve) => { settleRequest = resolve; }));

    render(<Sidebar conversations={<SidebarConversations conversations={recentConversations} />} />);
    const trigger = screen.getByRole("button", { name: ru.navigation.openMenuLabel });
    openNavigation(trigger);
    const firstActions = screen.getByRole("button", { name: `${ru.conversations.actionsLabel}: Recent chat 1` });
    const secondActions = screen.getByRole("button", { name: `${ru.conversations.actionsLabel}: Recent chat 2` });
    fireEvent.click(firstActions);
    fireEvent.click(screen.getByRole("button", { name: ru.conversations.renameLabel }));
    submitVisibleRename();
    await expectPendingConversation("Recent chat 1");
    fireEvent.click(secondActions);
    secondActions.focus();

    settleRequest(Response.json(recentConversations[0], { status: 200 }));

    await vi.waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(secondActions).toHaveAttribute("aria-expanded", "true");
    expect(document.activeElement).toBe(secondActions);
  });

  it("keeps the second row panel and focus when a background first-row rename fails", async () => {
    mockNarrowViewport();
    let settleRequest: (response: Response) => void = () => {};
    vi.mocked(usePathname).mockReturnValue("/app");
    vi.mocked(useRouter).mockReturnValue({ refresh: vi.fn(), replace: vi.fn() } as never);
    vi.mocked(webBrowserMutation).mockReturnValue(new Promise<Response>((resolve) => { settleRequest = resolve; }));

    render(<Sidebar conversations={<SidebarConversations conversations={recentConversations} />} />);
    const trigger = screen.getByRole("button", { name: ru.navigation.openMenuLabel });
    openNavigation(trigger);
    const firstActions = screen.getByRole("button", { name: `${ru.conversations.actionsLabel}: Recent chat 1` });
    const secondActions = screen.getByRole("button", { name: `${ru.conversations.actionsLabel}: Recent chat 2` });
    fireEvent.click(firstActions);
    fireEvent.click(screen.getByRole("button", { name: ru.conversations.renameLabel }));
    submitVisibleRename();
    await expectPendingConversation("Recent chat 1");
    fireEvent.click(secondActions);
    secondActions.focus();

    settleRequest(new Response(null, { status: 500 }));

    await vi.waitFor(() => expect(firstActions).toBeEnabled());
    expect(secondActions).toHaveAttribute("aria-expanded", "true");
    expect(document.activeElement).toBe(secondActions);
  });

  it("preserves the second row panel when a first-row archive settles in the background", async () => {
    mockNarrowViewport();
    let settleRequest: (response: Response) => void = () => {};
    vi.mocked(usePathname).mockReturnValue("/app");
    vi.mocked(useRouter).mockReturnValue({ refresh: vi.fn(), replace: vi.fn() } as never);
    vi.mocked(webBrowserMutation).mockReturnValue(new Promise<Response>((resolve) => { settleRequest = resolve; }));

    render(<Sidebar conversations={<SidebarConversations conversations={recentConversations} />} />);
    const trigger = screen.getByRole("button", { name: ru.navigation.openMenuLabel });
    openNavigation(trigger);
    const firstActions = screen.getByRole("button", { name: `${ru.conversations.actionsLabel}: Recent chat 1` });
    const secondActions = screen.getByRole("button", { name: `${ru.conversations.actionsLabel}: Recent chat 2` });
    fireEvent.click(firstActions);
    fireEvent.click(screen.getByRole("button", { name: ru.conversations.archiveLabel }));
    fireEvent.click(screen.getByRole("button", { name: ru.conversations.archiveConfirmLabel }));
    expect(screen.queryByRole("link", { name: "Recent chat 1" })).not.toBeInTheDocument();
    fireEvent.click(secondActions);
    secondActions.focus();

    settleRequest(new Response(null, { status: 204 }));

    await vi.waitFor(() => expect(screen.queryByRole("link", { name: "Recent chat 1" })).not.toBeInTheDocument());
    expect(secondActions).toHaveAttribute("aria-expanded", "true");
    expect(document.activeElement).toBe(secondActions);
  });

  it("focuses the stable new-chat navigation link after two deferred archives remove their stale successor", async () => {
    mockNarrowViewport();
    let settleA: (response: Response) => void = () => {};
    let settleB: (response: Response) => void = () => {};
    vi.mocked(usePathname).mockReturnValue("/app");
    vi.mocked(useRouter).mockReturnValue({ refresh: vi.fn(), replace: vi.fn() } as never);
    vi.mocked(webBrowserMutation)
      .mockReturnValueOnce(new Promise<Response>((resolve) => { settleA = resolve; }))
      .mockReturnValueOnce(new Promise<Response>((resolve) => { settleB = resolve; }));

    render(<Sidebar conversations={<SidebarConversations conversations={recentConversations.slice(0, 2)} />} />);
    const trigger = screen.getByRole("button", { name: ru.navigation.openMenuLabel });
    openNavigation(trigger);
    const [firstActions, secondActions] = screen.getAllByRole("button", { name: new RegExp(ru.conversations.actionsLabel) });
    fireEvent.click(firstActions);
    fireEvent.click(screen.getByRole("button", { name: ru.conversations.archiveLabel }));
    fireEvent.click(screen.getByRole("button", { name: ru.conversations.archiveConfirmLabel }));
    fireEvent.click(secondActions);
    fireEvent.click(screen.getByRole("button", { name: ru.conversations.archiveLabel }));
    fireEvent.click(screen.getByRole("button", { name: ru.conversations.archiveConfirmLabel }));

    settleA(new Response(null, { status: 204 }));
    await vi.waitFor(() => expect(screen.queryByRole("link", { name: "Recent chat 1" })).not.toBeInTheDocument());
    settleB(new Response(null, { status: 204 }));

    await vi.waitFor(() => expect(screen.queryByRole("link", { name: "Recent chat 2" })).not.toBeInTheDocument());
    expect(screen.getByRole("link", { name: ru.navigation.chats })).toHaveAttribute("id", "sidebar-new-chat");
    expect(screen.getByRole("link", { name: ru.navigation.chats })).toHaveFocus();
  });

  it("focuses the stable new-chat navigation link when the current second archive settles before the background first archive", async () => {
    mockNarrowViewport();
    let settleA: (response: Response) => void = () => {};
    let settleB: (response: Response) => void = () => {};
    vi.mocked(usePathname).mockReturnValue("/app");
    vi.mocked(useRouter).mockReturnValue({ refresh: vi.fn(), replace: vi.fn() } as never);
    vi.mocked(webBrowserMutation)
      .mockReturnValueOnce(new Promise<Response>((resolve) => { settleA = resolve; }))
      .mockReturnValueOnce(new Promise<Response>((resolve) => { settleB = resolve; }));

    render(<Sidebar conversations={<SidebarConversations conversations={recentConversations.slice(0, 2)} />} />);
    const trigger = screen.getByRole("button", { name: ru.navigation.openMenuLabel });
    openNavigation(trigger);
    const [firstActions, secondActions] = screen.getAllByRole("button", { name: new RegExp(ru.conversations.actionsLabel) });
    fireEvent.click(firstActions);
    fireEvent.click(screen.getByRole("button", { name: ru.conversations.archiveLabel }));
    fireEvent.click(screen.getByRole("button", { name: ru.conversations.archiveConfirmLabel }));
    fireEvent.click(secondActions);
    fireEvent.click(screen.getByRole("button", { name: ru.conversations.archiveLabel }));
    fireEvent.click(screen.getByRole("button", { name: ru.conversations.archiveConfirmLabel }));

    settleB(new Response(null, { status: 204 }));
    await vi.waitFor(() => expect(screen.queryByRole("link", { name: "Recent chat 2" })).not.toBeInTheDocument());
    settleA(new Response(null, { status: 204 }));

    await vi.waitFor(() => expect(screen.queryByRole("link", { name: "Recent chat 1" })).not.toBeInTheDocument());
    expect(screen.getByRole("link", { name: ru.navigation.chats })).toHaveAttribute("id", "sidebar-new-chat");
    expect(screen.getByRole("link", { name: ru.navigation.chats })).toHaveFocus();
  });

  it("keeps the second row panel and focus when a background first-row archive fails", async () => {
    mockNarrowViewport();
    let settleRequest: (response: Response) => void = () => {};
    vi.mocked(usePathname).mockReturnValue("/app");
    vi.mocked(useRouter).mockReturnValue({ refresh: vi.fn(), replace: vi.fn() } as never);
    vi.mocked(webBrowserMutation).mockReturnValue(new Promise<Response>((resolve) => { settleRequest = resolve; }));

    render(<Sidebar conversations={<SidebarConversations conversations={recentConversations} />} />);
    const trigger = screen.getByRole("button", { name: ru.navigation.openMenuLabel });
    openNavigation(trigger);
    const firstActions = screen.getByRole("button", { name: `${ru.conversations.actionsLabel}: Recent chat 1` });
    const secondActions = screen.getByRole("button", { name: `${ru.conversations.actionsLabel}: Recent chat 2` });
    fireEvent.click(firstActions);
    fireEvent.click(screen.getByRole("button", { name: ru.conversations.archiveLabel }));
    fireEvent.click(screen.getByRole("button", { name: ru.conversations.archiveConfirmLabel }));
    expect(screen.queryByRole("link", { name: "Recent chat 1" })).not.toBeInTheDocument();
    fireEvent.click(secondActions);
    secondActions.focus();

    settleRequest(new Response(null, { status: 500 }));

    await screen.findByRole("link", { name: "Recent chat 1" });
    expect(secondActions).toHaveAttribute("aria-expanded", "true");
    expect(document.activeElement).toBe(secondActions);
  });

  it("dismisses a non-pending row panel on an outside click without stealing the target focus", () => {
    const { trigger } = renderNarrowSidebar({
      conversations: <SidebarConversations conversations={recentConversations} />,
    });
    const workspace = openNavigation(trigger);
    const actions = screen.getByRole("button", { name: `${ru.conversations.actionsLabel}: Recent chat 1` });
    fireEvent.click(actions);
    expect(actions).toHaveAttribute("aria-expanded", "true");

    fireEvent.pointerDown(workspace);
    workspace.focus();

    expect(actions).toHaveAttribute("aria-expanded", "false");
    expect(workspace).toHaveFocus();
  });

  it("does not refocus an old drawer session after a successful pending rename", async () => {
    mockNarrowViewport();
    let settleRequest: (response: Response) => void = () => {};
    const refresh = vi.fn();
    vi.mocked(usePathname).mockReturnValue("/app");
    vi.mocked(useRouter).mockReturnValue({ refresh, replace: vi.fn() } as never);
    vi.mocked(webBrowserMutation).mockReturnValue(new Promise<Response>((resolve) => { settleRequest = resolve; }));

    render(<Sidebar conversations={<SidebarConversations conversations={recentConversations} />} />);
    const trigger = screen.getByRole("button", { name: ru.navigation.openMenuLabel });
    openNavigation(trigger);
    fireEvent.click(screen.getByRole("button", { name: `${ru.conversations.actionsLabel}: Recent chat 1` }));
    fireEvent.click(screen.getByRole("button", { name: ru.conversations.renameLabel }));
    submitVisibleRename();
    await expectPendingConversation("Recent chat 1");

    fireEvent.click(trigger);
    fireEvent.click(trigger);
    const focusBeforeSettlement = document.activeElement;
    settleRequest(Response.json(recentConversations[0], { status: 200 }));

    await vi.waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(document.activeElement).toBe(focusBeforeSettlement);
  });

  it("does not focus a successor when a pending archive settles after the drawer closes", async () => {
    mockNarrowViewport();
    let settleRequest: (response: Response) => void = () => {};
    vi.mocked(usePathname).mockReturnValue("/app");
    vi.mocked(useRouter).mockReturnValue({ refresh: vi.fn(), replace: vi.fn() } as never);
    vi.mocked(webBrowserMutation).mockReturnValue(new Promise<Response>((resolve) => { settleRequest = resolve; }));

    render(<Sidebar conversations={<SidebarConversations conversations={recentConversations} />} />);
    const trigger = screen.getByRole("button", { name: ru.navigation.openMenuLabel });
    const panel = screen.getByTestId("sidebar-panel");
    openNavigation(trigger);

    fireEvent.click(screen.getByRole("button", { name: `${ru.conversations.actionsLabel}: Recent chat 1` }));
    fireEvent.click(screen.getByRole("button", { name: ru.conversations.archiveLabel }));
    fireEvent.click(screen.getByRole("button", { name: ru.conversations.archiveConfirmLabel }));
    expect(screen.queryByRole("link", { name: "Recent chat 1" })).not.toBeInTheDocument();

    fireEvent.click(trigger);
    const focusBeforeSettlement = document.activeElement;
    settleRequest(new Response(null, { status: 204 }));

    await vi.waitFor(() => expect(document.getElementById("sidebar-conversation-d7c979f5-24e5-4f88-924b-a592d6e5a000")).not.toBeInTheDocument());
    expect(document.activeElement).toBe(focusBeforeSettlement);
    expect(panel.contains(document.activeElement)).toBe(false);
  });

  it("clears an unmounted conversation panel before the next Escape", () => {
    mockNarrowViewport();
    const rendered = render(<Sidebar conversations={<SidebarConversations conversations={recentConversations} />} />);
    const trigger = screen.getByRole("button", { name: ru.navigation.openMenuLabel });
    const panel = screen.getByTestId("sidebar-panel");
    openNavigation(trigger);

    fireEvent.click(screen.getByRole("button", { name: `${ru.conversations.actionsLabel}: Recent chat 1` }));
    rendered.rerender(<Sidebar conversations={<SidebarConversations conversations={recentConversations.slice(1)} />} />);
    fireEvent.keyDown(window, { key: "Escape" });

    expect(panel).toHaveAttribute("data-open", "false");
    expect(trigger).toHaveFocus();
  });

  it("closes the first row panel when a second row panel opens", () => {
    const { panel, trigger } = renderNarrowSidebar({
      conversations: <SidebarConversations conversations={recentConversations} />,
    });
    openNavigation(trigger);
    const firstActions = screen.getByRole("button", { name: `${ru.conversations.actionsLabel}: Recent chat 1` });
    const secondActions = screen.getByRole("button", { name: `${ru.conversations.actionsLabel}: Recent chat 2` });

    fireEvent.click(firstActions);
    fireEvent.click(secondActions);
    fireEvent.keyDown(secondActions, { key: "Escape" });

    expect(panel).toHaveAttribute("data-open", "true");
    expect(firstActions).toHaveAttribute("aria-expanded", "false");
    expect(secondActions).toHaveAttribute("aria-expanded", "false");
    expect(trigger).not.toHaveFocus();
  });

  it("keeps only the chat list scrollable between fixed navigation and account controls", () => {
    mockWideViewport();
    render(
      <Sidebar
        account={<button type="button">{ru.account.logoutLabel}</button>}
        conversations={<SidebarConversations conversations={recentConversations} />}
      />,
    );

    const recentLinks = screen.getAllByRole("link", { name: /Recent chat/ });
    const finalRecentLink = screen.getByRole("link", { name: "Recent chat 20" });
    const logoutControl = screen.getByRole("button", { name: ru.account.logoutLabel });
    const conversationSection = screen.getByRole("heading", { name: ru.conversations.recentHeading }).closest("section");
    const conversationsSlot = conversationSection?.parentElement;
    const contentArea = conversationsSlot?.parentElement;

    expect(recentLinks).toHaveLength(20);
    expect(finalRecentLink).toHaveAttribute("href", "/ru/app/chat/d7c979f5-24e5-4f88-924b-a592d6e5a019");
    expect(logoutControl).toBeInTheDocument();
    logoutControl.focus();
    expect(logoutControl).toHaveFocus();
    expect(contentArea).toHaveClass(sidebarStyles.scrollArea);
    expect(conversationsSlot).toHaveClass(sidebarStyles.conversationsSlot);
  });

  it("fades the current desktop sidebar content before starting the layout transition", () => {
    vi.useFakeTimers();
    mockWideViewport();
    const onDesktopToggle = vi.fn();

    render(<Sidebar isDesktopCollapsed={false} onDesktopToggle={onDesktopToggle} />);

    const control = screen.getByRole("button", { name: ru.navigation.collapseSidebarLabel });
    const collapseIcon = control.querySelector('img[src="/assets/icons/ui/faq-arrow.svg"]');

    expect(control).toHaveAttribute("aria-controls", "sidebar-panel");
    expect(control).toHaveAttribute("aria-expanded", "true");
    expect(collapseIcon).toHaveAttribute("width", "14");
    expect(collapseIcon).toHaveAttribute("height", "8");

    fireEvent.click(control);

    expect(screen.getByTestId("sidebar-panel")).toHaveAttribute("data-desktop-transition", "out");
    expect(onDesktopToggle).not.toHaveBeenCalled();

    act(() => vi.advanceTimersByTime(100));

    expect(onDesktopToggle).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("sidebar-panel")).toHaveAttribute("data-desktop-transition", "in");

    act(() => vi.advanceTimersByTime(400));

    expect(screen.getByTestId("sidebar-panel")).not.toHaveAttribute("data-desktop-transition");
  });

  it("toggles immediately when reduced motion is preferred", () => {
    vi.stubGlobal("matchMedia", (query: string): MediaQueryList => ({
      matches: query === "(min-width: 48rem)" || query === "(prefers-reduced-motion: reduce)",
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
    }));
    const onDesktopToggle = vi.fn();

    render(<Sidebar isDesktopCollapsed={false} onDesktopToggle={onDesktopToggle} />);
    fireEvent.click(screen.getByRole("button", { name: ru.navigation.collapseSidebarLabel }));

    expect(onDesktopToggle).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("sidebar-panel")).not.toHaveAttribute("data-desktop-transition");
  });

  it("does not render a no-op desktop toggle when no toggle handler is supplied", () => {
    mockWideViewport();

    render(<Sidebar />);

    expect(screen.queryByRole("button", { name: ru.navigation.collapseSidebarLabel })).not.toBeInTheDocument();
  });

  it("derives narrow drawer behavior by inverting the exact desktop breakpoint query", () => {
    const matchMedia = vi.fn((query: string): MediaQueryList => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
    }));
    vi.stubGlobal("matchMedia", matchMedia);

    render(<Sidebar />);

    expect(matchMedia).toHaveBeenCalledWith("(min-width: 48rem)");
  });

  it("keeps the collapsed desktop rail accessible with labelled icon controls", () => {
    vi.useFakeTimers();
    mockWideViewport();
    const onDesktopToggle = vi.fn();

    render(
      <Sidebar
        account={<button data-sidebar-account-trigger="true" data-sidebar-tooltip="Profile" type="button">Profile</button>}
        conversations={<SidebarConversations conversations={recentConversations.slice(0, 2)} />}
        isDesktopCollapsed
        onDesktopToggle={onDesktopToggle}
      />,
    );

    const expandControl = screen.getByRole("button", { name: ru.navigation.expandSidebarLabel });
    const expandIcon = expandControl.querySelector('img[src="/assets/icons/ui/faq-arrow.svg"]');
    const panel = screen.getByTestId("sidebar-panel");
    const chatsLink = screen.getByRole("link", { name: ru.navigation.chats });
    const conversationLink = screen.getByRole("link", { name: "Recent chat 1" });

    expect(expandControl).toHaveAttribute("aria-expanded", "false");
    expect(expandIcon).toHaveAttribute("width", "14");
    expect(expandIcon).toHaveAttribute("height", "8");
    expect(decodeURIComponent(within(expandControl).getByTestId("neirohub-brand-chip").getAttribute("src") ?? "")).toContain(brandLogoPath);
    expect(within(expandControl).queryByText(ru.brand.monogram)).not.toBeInTheDocument();
    expect(panel).toHaveAttribute("data-desktop-collapsed", "true");
    expect(panel).not.toHaveAttribute("aria-hidden");
    expect(panel).not.toHaveAttribute("inert");
    expect(chatsLink).toHaveAttribute("data-sidebar-tooltip", ru.navigation.chats);
    expect(conversationLink).toHaveAttribute("data-sidebar-tooltip", "Recent chat 1");
    expect(conversationLink.querySelector('[data-sidebar-conversation-icon="true"]')).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Profile" })).toHaveAttribute("data-sidebar-tooltip", "Profile");

    fireEvent.mouseOver(conversationLink);
    expect(screen.getByRole("tooltip")).toHaveTextContent("Recent chat 1");
    expect(screen.getByRole("tooltip")).toHaveAttribute("data-ui", "tooltip-bubble");
    fireEvent.mouseOut(conversationLink);
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();

    fireEvent.click(expandControl);

    expect(onDesktopToggle).not.toHaveBeenCalled();

    act(() => vi.advanceTimersByTime(100));

    expect(onDesktopToggle).toHaveBeenCalledTimes(1);
  });

  it("keeps the final recent chat and account control in the narrow drawer focus trap", () => {
    const { panel, trigger } = renderNarrowSidebar({
      account: <button type="button">{ru.account.logoutLabel}</button>,
      conversations: <SidebarConversations conversations={recentConversations} />,
    });
    const firstLink = openNavigation(trigger);
    const finalRecentLink = screen.getByRole("link", { name: "Recent chat 20" });
    const logoutControl = screen.getByRole("button", { name: ru.account.logoutLabel });

    expect(panel).toContainElement(finalRecentLink);
    expect(panel).toContainElement(logoutControl);

    fireEvent.keyDown(firstLink, { key: "Tab", shiftKey: true });
    expect(logoutControl).toHaveFocus();

    fireEvent.keyDown(logoutControl, { key: "Tab" });
    expect(firstLink).toHaveFocus();
  });

  it("closes from the backdrop and navigation links", () => {
    const { panel, trigger } = renderNarrowSidebar();
    openNavigation(trigger);

    fireEvent.click(screen.getByRole("button", { name: ru.navigation.closeMenuLabel }));

    expect(panel).toHaveAttribute("aria-hidden", "true");
    expect(trigger).toHaveFocus();

    const firstLink = openNavigation(trigger);
    firstLink.addEventListener("click", (event) => event.preventDefault(), { once: true });
    fireEvent.click(firstLink);

    expect(panel).toHaveAttribute("aria-hidden", "true");
    expect(trigger).toHaveFocus();
    expect(screen.queryByRole("link", { name: ru.brand.name })).not.toBeInTheDocument();
  });
});

import { brandName } from "@/config/brand";
const brandedChatLabel = (name: string) => name.startsWith(`Выбрана нейросеть ${brandName} Chat.`);
import { StrictMode } from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/web-api/browser", () => ({
  webBrowserFetch: vi.fn(),
  webBrowserMutation: vi.fn(),
}));

vi.mock("@/features/models/generation-model-catalog", () => ({
  loadGenerationModelCatalog: vi.fn(() => new Promise(() => {})),
}));

import { ru } from "@/i18n/ru";
import { chatModelForSelector } from "@/features/models/chat-model-selector";
import {
  parseModelCatalog,
  projectChatModelCatalog,
  projectImageModelCatalog,
} from "@/features/models/model-catalog-contract";
import {
  loadGenerationModelCatalog,
  type GenerationModelCatalog,
} from "@/features/models/generation-model-catalog";
import { savePendingConversationPrompt } from "@/features/conversations/pending-conversation-prompt";
import { savePendingConversationTitleSync } from "@/features/conversations/pending-conversation-title-sync";
import { WorkspaceConversationListProvider, useWorkspaceConversationList } from "@/features/conversations/WorkspaceConversationList/WorkspaceConversationList";
import { webBrowserFetch, webBrowserMutation } from "@/lib/web-api/browser";
import type { ImageModel } from "@/lib/web-api/contracts";
import { makeModelCatalogFixture } from "@/test/model-catalog";

import { ConversationHistory } from "./ConversationHistory";

const conversationId = "d7c979f5-24e5-4f88-924b-a592d6e5a906";
const queuedJob = {
  job_id: "a2a006fc-4457-4bb5-bc4d-4f553d51766b",
  status: "queued",
};

const chatModels = {
  default_model_id: "chatgpt",
  items: [
    { id: "chatgpt", name: `${brandName} Chat` },
    { id: "test-chat", name: "Тестовая модель" },
  ],
};

function makeGenerationModelCatalog({ images = [] }: { images?: ImageModel[] } = {}): GenerationModelCatalog {
  const catalog = parseModelCatalog(makeModelCatalogFixture({
    defaultModelId: chatModels.default_model_id,
    images,
    text: chatModels.items,
  }));
  const imageModels = projectImageModelCatalog(catalog).items.map((model) => ({
    ...model,
    category: "images" as const,
  }));
  const textModels = projectChatModelCatalog(catalog).items.map((model) => ({
    ...model,
    ...chatModelForSelector(model),
    category: "text" as const,
  }));
  return {
    items: [...imageModels, ...textModels],
    default_model_id: catalog.default_model_id,
    categoryErrors: {},
  };
}

function mockModelCatalog({ images = [] }: { images?: ImageModel[] } = {}) {
  vi.mocked(loadGenerationModelCatalog).mockResolvedValueOnce(makeGenerationModelCatalog({ images }));
}

beforeEach(() => {
  vi.mocked(webBrowserFetch).mockReset();
  vi.mocked(webBrowserMutation).mockReset();
  vi.mocked(loadGenerationModelCatalog).mockReset();
  vi.mocked(loadGenerationModelCatalog).mockResolvedValue(makeGenerationModelCatalog());
});

async function setComposerPrompt(value: string) {
  await act(async () => {});
  const textarea = screen.getByLabelText(ru.conversations.composerLabel);
  fireEvent.change(textarea, { target: { value } });
  await act(async () => {});
  expect(screen.getByRole("button", { name: ru.conversations.composerSubmit })).toBeEnabled();
  return textarea;
}

function WorkspaceConversationTitleProbe() {
  const { conversations } = useWorkspaceConversationList();

  return <output data-testid="workspace-conversation-titles">{conversations.map((conversation) => conversation.title).join(",")}</output>;
}

const initialHistory = {
  kind: "ready" as const,
  conversationId,
  hasMoreBefore: true,
  messages: [
    {
      id: "11111111-1111-4111-8111-111111111111",
      seq: 102,
      role: "user" as const,
      text: "message 102",
      created_at: "2026-08-01T12:00:00Z",
    },
    {
      id: "22222222-2222-4222-8222-222222222222",
      seq: 103,
      role: "assistant" as const,
      text: "message 103",
      created_at: "2026-08-01T12:00:01Z",
    },
  ],
};

describe("ConversationHistory", () => {
  afterEach(() => {
    cleanup();
    document.querySelector("main[data-testid=\"workspace-scroll-region\"]")?.remove();
    window.sessionStorage.clear();
    vi.useRealTimers();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  it("reveals the model control after the first submission, not while drafting", async () => {
    mockModelCatalog();
    vi.mocked(webBrowserMutation).mockReturnValueOnce(new Promise(() => {}));
    render(<ConversationHistory history={{ ...initialHistory, messages: [], hasMoreBefore: false }} />);
    await act(async () => {});
    const modelLabel = brandedChatLabel;
    expect(screen.queryByRole("button", { name: modelLabel })).not.toBeInTheDocument();
    await setComposerPrompt("Первое сообщение");
    expect(screen.queryByRole("button", { name: modelLabel })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: ru.conversations.composerSubmit }));
    expect(screen.getByRole("button", { name: modelLabel })).toBeDisabled();
  });

  it("places the existing selector before send and captures its model on retries without losing the dialogue or draft", async () => {
    mockModelCatalog();
    vi.mocked(webBrowserMutation)
      .mockRejectedValueOnce(new Error("network"))
      .mockReturnValueOnce(new Promise(() => {}));
    render(<ConversationHistory history={initialHistory as never} />);
    const trigger = await screen.findByRole("button", { name: brandedChatLabel });
    expect(screen.getByRole("button", { name: ru.conversations.composerSubmit })).toBeDisabled();
    const input = await setComposerPrompt("Сохрани черновик");
    const submit = screen.getByRole("button", { name: ru.conversations.composerSubmit });
    expect(trigger.closest('[data-ui="chat-composer-trailing-controls"]')).toContainElement(submit);
    expect(trigger.compareDocumentPosition(submit) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    const currentURL = window.location.href;
    fireEvent.click(trigger);
    const picker = screen.getByRole("dialog", { name: "Выбор модели для диалога" });
    expect(within(picker).getByRole("searchbox", { name: "Поиск нейросети" })).toHaveFocus();
    expect(within(picker).queryByText("Скоро появятся")).not.toBeInTheDocument();
    fireEvent.click(within(within(picker).getByRole("region", { name: "Текст" })).getByRole("button", { name: /Тестовая модель/ }));
    expect(input).toHaveValue("Сохрани черновик");
    expect(window.location.href).toBe(currentURL);
    expect(screen.getByText("message 103")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Выбрана нейросеть Тестовая модель/ })).toBeEnabled();
    fireEvent.click(submit);
    const retry = await screen.findByRole("button", { name: ru.conversations.messageRetryLabel });
    fireEvent.click(retry);
    await vi.waitFor(() => expect(webBrowserMutation).toHaveBeenCalledTimes(2));
    const calls = vi.mocked(webBrowserMutation).mock.calls;
    for (const [path, init] of calls) {
      expect(path).toBe(`/web/v1/conversations/${conversationId}/messages`);
      expect(JSON.parse(init.body as string)).toEqual({ prompt: "Сохрани черновик", model_id: "test-chat" });
    }
    expect(new Headers(calls[0][1].headers).get("X-Idempotency-Key"))
      .toBe(new Headers(calls[1][1].headers).get("X-Idempotency-Key"));
  });

  it("restores only this conversation's available public model preference", async () => {
    window.sessionStorage.setItem(`neirohub:conversation-model:${conversationId}`, "test-chat");
    mockModelCatalog();
    const view = render(<ConversationHistory history={initialHistory as never} />);
    expect(await screen.findByRole("button", { name: /Выбрана нейросеть Тестовая модель/ })).toBeEnabled();
    mockModelCatalog();
    view.rerender(<ConversationHistory history={{ ...initialHistory, conversationId: "another-conversation" } as never} />);
    expect(await screen.findByRole("button", { name: brandedChatLabel })).toBeEnabled();
  });

  it("renders conversation messages without visible role labels", () => {
    render(<ConversationHistory history={initialHistory as never} />);

    expect(screen.queryByText("Диалог", { exact: true })).toBeNull();
    expect(screen.queryByRole("heading", { name: ru.conversations.historyTitle })).toBeNull();
    const messageItems = within(screen.getByRole("list")).getAllByRole("listitem");

    expect(within(messageItems[0]).queryByText(ru.conversations.userRole)).toBeNull();
    expect(within(messageItems[1]).queryByText(ru.conversations.assistantRole)).toBeNull();
    expect(within(messageItems[1]).getByText("message 103")).toBeVisible();
  });

  it("renders Markdown structure only for assistant messages", () => {
    const markdownHistory = {
      ...initialHistory,
      messages: [
        { ...initialHistory.messages[0], text: "**Текст пользователя**" },
        {
          ...initialHistory.messages[1],
          text: "## Ответ\n\n1. **Первый пункт**\n2. Второй пункт",
        },
      ],
    };

    render(<ConversationHistory history={markdownHistory as never} />);

    const [userMessage, assistantMessage] = Array.from(screen.getAllByRole("list")[0].children);
    expect(within(userMessage as HTMLElement).getByText("**Текст пользователя**")).toBeVisible();
    expect(within(userMessage as HTMLElement).queryByText("Текст пользователя")).toBeNull();
    expect(within(assistantMessage as HTMLElement).getByRole("heading", { level: 2, name: "Ответ" })).toBeVisible();
    expect(within(assistantMessage as HTMLElement).getAllByRole("listitem")).toHaveLength(2);
  });

  it("copies the exact text for user and assistant messages while keeping role-specific actions", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    render(<ConversationHistory history={initialHistory as never} />);

    const messageItems = within(screen.getByRole("list")).getAllByRole("listitem");
    const userMessage = within(messageItems[0]);
    const assistantMessage = within(messageItems[1]);

    fireEvent.click(userMessage.getByRole("button", { name: "Копировать сообщение" }));

    await vi.waitFor(() => expect(writeText).toHaveBeenCalledWith("message 102"));
    fireEvent.click(assistantMessage.getByRole("button", { name: "Копировать сообщение" }));
    await vi.waitFor(() => expect(writeText).toHaveBeenLastCalledWith("message 103"));

    expect(userMessage.queryByRole("button", { name: "Лайк" })).toBeNull();
    expect(userMessage.queryByRole("button", { name: "Дизлайк" })).toBeNull();
    expect(assistantMessage.queryByRole("button", { name: "Пересоздать сообщение" })).toBeNull();
  });

  it(`shows ${brandName} copy feedback and restores the copy action after two seconds`, async () => {
    vi.useFakeTimers();
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    render(<ConversationHistory history={initialHistory as never} />);

    const userMessage = within(within(screen.getByRole("list")).getAllByRole("listitem")[0]);
    const copyButton = userMessage.getByRole("button", { name: ru.conversations.copyMessage });

    expect(copyButton).not.toHaveAttribute("title");
    expect(copyButton).toHaveAttribute("data-tooltip", ru.conversations.copyMessage);
    expect(copyButton.querySelector('[data-icon="copy"]')).not.toBeNull();

    await act(async () => {
      fireEvent.click(copyButton);
      await Promise.resolve();
    });

    expect(writeText).toHaveBeenCalledWith("message 102");
    expect(copyButton).toHaveAccessibleName("Скопировано");
    expect(copyButton).toHaveAttribute("data-tooltip", "Скопировано");
    expect(copyButton.querySelector('[data-icon="check"]')).not.toBeNull();

    act(() => {
      vi.advanceTimersByTime(2_000);
    });

    expect(copyButton).toHaveAccessibleName(ru.conversations.copyMessage);
    expect(copyButton).toHaveAttribute("data-tooltip", ru.conversations.copyMessage);
    expect(copyButton.querySelector('[data-icon="copy"]')).not.toBeNull();
  });

  it(`uses the ${brandName} tooltip contract for every message action`, () => {
    render(<ConversationHistory history={initialHistory as never} />);

    const messageItems = within(screen.getByRole("list")).getAllByRole("listitem");
    const userMessage = within(messageItems[0]);
    const assistantMessage = within(messageItems[1]);
    const actions = [
      userMessage.getByRole("button", { name: ru.conversations.copyMessage }),
      userMessage.getByRole("button", { name: ru.conversations.recreateMessage }),
      assistantMessage.getByRole("button", { name: ru.conversations.likeMessage }),
      assistantMessage.getByRole("button", { name: ru.conversations.dislikeMessage }),
    ];
    const labels = [
      ru.conversations.copyMessage,
      ru.conversations.recreateMessage,
      ru.conversations.likeMessage,
      ru.conversations.dislikeMessage,
    ];

    actions.forEach((button, index) => {
      expect(button).toHaveAttribute("data-tooltip", labels[index]);
      expect(button).not.toHaveAttribute("title");
    });
  });

  it("keeps like and dislike mutually exclusive and clears a repeated rating", () => {
    render(<ConversationHistory history={initialHistory as never} />);

    const assistantMessage = within(within(screen.getByRole("list")).getAllByRole("listitem")[1]);
    const likeButton = assistantMessage.getByRole("button", { name: "Лайк" });
    const dislikeButton = assistantMessage.getByRole("button", { name: "Дизлайк" });

    expect(likeButton).toHaveAttribute("aria-pressed", "false");
    expect(dislikeButton).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(likeButton);
    expect(likeButton).toHaveAttribute("aria-pressed", "true");
    expect(dislikeButton).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(dislikeButton);
    expect(likeButton).toHaveAttribute("aria-pressed", "false");
    expect(dislikeButton).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(dislikeButton);
    expect(likeButton).toHaveAttribute("aria-pressed", "false");
    expect(dislikeButton).toHaveAttribute("aria-pressed", "false");
  });

  it("moves a user message into the draft without focusing the composer or sending it", () => {
    render(<ConversationHistory history={initialHistory as never} />);

    const textarea = screen.getByLabelText(ru.conversations.composerLabel);
    fireEvent.change(textarea, { target: { value: "Черновик, который будет заменён" } });
    const userMessage = within(screen.getByRole("list")).getAllByRole("listitem")[0];
    const recreateButton = within(userMessage).getByRole("button", {
      name: "Пересоздать сообщение",
    });
    recreateButton.focus();
    fireEvent.click(recreateButton);

    expect(screen.getByLabelText(ru.conversations.composerLabel)).toHaveValue("message 102");
    expect(document.activeElement).toBe(recreateButton);
    expect(webBrowserMutation).not.toHaveBeenCalled();
  });

  it("smoothly scrolls the workspace after an accepted Enter send", async () => {
    const { region, scrollTo } = addWorkspaceScrollRegion();
    vi.mocked(webBrowserMutation).mockResolvedValueOnce(Response.json(queuedJob, { status: 201 }));
    vi.mocked(webBrowserFetch).mockReturnValueOnce(new Promise<Response>(() => {}));
    render(<ConversationHistory history={initialHistory as never} />);

    const textarea = await setComposerPrompt("Pending stream prompt");
    fireEvent.keyDown(textarea, { key: "Enter" });

    await screen.findByText("Pending stream prompt");
    await vi.waitFor(() =>
      expect(scrollTo).toHaveBeenCalledWith({ behavior: "smooth", top: region.scrollHeight }),
    );
  });

  it("keeps the workspace position when a polling reply arrives above the bottom", async () => {
    const { region, scrollTo, setScrollHeight } = addWorkspaceScrollRegion();
    let resolveRefresh: (response: Response) => void = () => {};
    const refreshResponse = new Promise<Response>((resolve) => {
      resolveRefresh = resolve;
    });
    vi.mocked(webBrowserMutation).mockResolvedValueOnce(Response.json(queuedJob, { status: 201 }));
    vi.mocked(webBrowserFetch).mockImplementation((path) => {
      if (String(path) === `/web/v1/conversations/${conversationId}/messages?after_seq=103&limit=100`) {
        return refreshResponse;
      }
      return Promise.resolve(Response.json({ items: [] }));
    });
    render(<ConversationHistory history={initialHistory as never} />);

    await setComposerPrompt("Pending stream prompt");
    fireEvent.click(screen.getByRole("button", { name: ru.conversations.composerSubmit }));
    await screen.findByText("Pending stream prompt");
    await vi.waitFor(() =>
      expect(scrollTo).toHaveBeenCalledWith({ behavior: "smooth", top: region.scrollHeight }),
    );
    await vi.waitFor(() =>
      expect(webBrowserFetch).toHaveBeenCalledWith(
        `/web/v1/conversations/${conversationId}/messages?after_seq=103&limit=100`,
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      ),
    );
    await act(async () => {});
    scrollTo.mockClear();

    region.scrollTop = 100;
    fireEvent.scroll(region);
    setScrollHeight(1_800);
    await act(async () => {
      resolveRefresh(
        Response.json({
          items: [
            {
              id: "77777777-7777-4777-8777-777777777777",
              seq: 104,
              role: "assistant",
              text: "assistant reply while scrolled away",
              created_at: "2026-08-01T12:00:04Z",
            },
          ],
        }),
      );
    });

    await screen.findByText("assistant reply while scrolled away");
    expect(scrollTo).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: ru.conversations.scrollToLatest })).toBeVisible();
  });

  it("follows a polling reply while the workspace is already at the bottom", async () => {
    const { region, scrollTo, setScrollHeight } = addWorkspaceScrollRegion();
    let resolveRefresh: (response: Response) => void = () => {};
    const refreshResponse = new Promise<Response>((resolve) => {
      resolveRefresh = resolve;
    });
    vi.mocked(webBrowserMutation).mockResolvedValueOnce(Response.json(queuedJob, { status: 201 }));
    vi.mocked(webBrowserFetch).mockImplementation((path) => {
      if (String(path) === `/web/v1/conversations/${conversationId}/messages?after_seq=103&limit=100`) {
        return refreshResponse;
      }
      return Promise.resolve(Response.json({ items: [] }));
    });
    render(<ConversationHistory history={initialHistory as never} />);

    await setComposerPrompt("Pending stream prompt");
    fireEvent.click(screen.getByRole("button", { name: ru.conversations.composerSubmit }));
    await screen.findByText("Pending stream prompt");
    await vi.waitFor(() =>
      expect(scrollTo).toHaveBeenCalledWith({ behavior: "smooth", top: region.scrollHeight }),
    );
    scrollTo.mockClear();
    await vi.waitFor(() =>
      expect(webBrowserFetch).toHaveBeenCalledWith(
        `/web/v1/conversations/${conversationId}/messages?after_seq=103&limit=100`,
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      ),
    );

    setScrollHeight(1_800);
    await act(async () => {
      resolveRefresh(
        Response.json({
          items: [
            {
              id: "77777777-7777-4777-8777-777777777777",
              seq: 104,
              role: "assistant",
              text: "assistant reply while following latest",
              created_at: "2026-08-01T12:00:04Z",
            },
          ],
        }),
      );
    });

    await screen.findByText("assistant reply while following latest");
    await vi.waitFor(() =>
      expect(scrollTo).toHaveBeenCalledWith({ behavior: "smooth", top: region.scrollHeight }),
    );
    region.scrollTop = 1_400;
    fireEvent.scroll(region);
    expect(screen.queryByRole("button", { name: ru.conversations.scrollToLatest })).toBeNull();
  });

  it("prepends a bounded older page and keeps its next cursor on the first loaded message", async () => {
    vi.mocked(webBrowserFetch).mockImplementation((path) => {
      if (String(path) === `/web/v1/conversations/${conversationId}/messages?before_seq=102&limit=100`) {
        return Promise.resolve(Response.json({
          items: [
            {
              id: "99999999-9999-4999-8999-999999999999",
              seq: 100,
              role: "user",
              text: "message 100",
              created_at: "2026-08-01T11:59:58Z",
            },
            {
              id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
              seq: 101,
              role: "assistant",
              text: "message 101",
              created_at: "2026-08-01T11:59:59Z",
            },
          ],
          has_more_before: true,
        }));
      }
      return Promise.resolve(Response.json({ items: [] }));
    });

    render(<ConversationHistory history={initialHistory as never} />);

    fireEvent.click(screen.getByRole("button", { name: ru.conversations.historyLoadEarlier }));

    await vi.waitFor(() =>
      expect(webBrowserFetch).toHaveBeenCalledWith(
        `/web/v1/conversations/${conversationId}/messages?before_seq=102&limit=100`,
      ),
    );
    await screen.findByText("message 100");
    expect(screen.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      expect.stringContaining("message 100"),
      expect.stringContaining("message 101"),
      expect.stringContaining("message 102"),
      expect.stringContaining("message 103"),
    ]);
  });

  it("resets local paging state when the user opens a different chat", () => {
    const { rerender } = render(<ConversationHistory history={initialHistory as never} />);

    rerender(
      <ConversationHistory
        history={{
          kind: "ready",
          conversationId: "4e9defcb-59d7-4d45-bc2e-7cdb770ad729",
          hasMoreBefore: false,
          messages: [
            {
              id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
              seq: 1,
              role: "user",
              text: "message from another chat",
              created_at: "2026-08-01T12:01:00Z",
            },
          ],
        } as never}
      />,
    );

    expect(screen.getByText("message from another chat")).toBeTruthy();
    expect(screen.queryByText("message 102")).toBeNull();
  });

  it("does not poll for newer messages before a user message is accepted", () => {
    render(<ConversationHistory history={initialHistory as never} />);

    expect(webBrowserFetch).not.toHaveBeenCalled();
  });

  it("starts a bounded initial refresh from the current last sequence and appends a delayed first reply", async () => {
    vi.useFakeTimers();
    const firstPromptHistory = {
      kind: "ready" as const,
      conversationId,
      hasMoreBefore: false,
      messages: [initialHistory.messages[0]],
    };
    vi.mocked(webBrowserFetch)
      .mockResolvedValueOnce(Response.json({ items: [] }))
      .mockResolvedValueOnce(
        Response.json({
          items: [
            {
              id: "77777777-7777-4777-8777-777777777777",
              seq: 103,
              role: "assistant",
              text: "delayed first reply",
              created_at: "2026-08-01T12:00:02Z",
            },
          ],
        }),
      );

    render(<ConversationHistory history={firstPromptHistory as never} initialRefresh />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(webBrowserFetch).toHaveBeenNthCalledWith(
      1,
      `/web/v1/conversations/${conversationId}/messages?after_seq=102&limit=100`,
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_000);
    });

    expect(screen.getByText("delayed first reply")).toBeTruthy();
    expect(webBrowserFetch).toHaveBeenCalledTimes(2);
  });

  it("starts an initial refresh from zero when server-rendered history is empty", async () => {
    vi.mocked(webBrowserFetch).mockResolvedValueOnce(Response.json({ items: [] }));

    render(
      <ConversationHistory
        history={{ kind: "ready", conversationId, hasMoreBefore: false, messages: [] } as never}
        initialRefresh
      />,
    );

    await vi.waitFor(() =>
      expect(webBrowserFetch).toHaveBeenCalledWith(
        `/web/v1/conversations/${conversationId}/messages?after_seq=0&limit=100`,
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      ),
    );
  });

  it("does not start an initial refresh when the server-rendered history already has an assistant reply", () => {
    render(<ConversationHistory history={initialHistory as never} initialRefresh />);

    expect(webBrowserFetch).not.toHaveBeenCalled();
    expect(screen.getByLabelText(ru.conversations.composerLabel)).not.toBeDisabled();
  });

  it("places a pending assistant indicator below the optimistic user message and replaces it with server history", async () => {
    let resolveRefresh: (response: Response) => void = () => {};
    vi.mocked(webBrowserMutation).mockResolvedValueOnce(Response.json(queuedJob, { status: 201 }));
    vi.mocked(webBrowserFetch).mockReturnValueOnce(
      new Promise<Response>((resolve) => {
        resolveRefresh = resolve;
      }),
    );
    render(<ConversationHistory history={initialHistory as never} />);

    await setComposerPrompt("Pending stream prompt");
    fireEvent.click(screen.getByRole("button", { name: ru.conversations.composerSubmit }));

    const messageList = screen.getByRole("list");
    await within(messageList).findByText("Pending stream prompt");
    const messageItems = within(messageList).getAllByRole("listitem");
    expect(messageItems.at(-2)).toHaveTextContent("Pending stream prompt");
    expect(messageItems.at(-1)).toHaveAttribute("data-chat-pending", "assistant");
    expect(
      within(messageItems.at(-1) as HTMLElement).getByRole("status", { name: ru.conversations.composerAwaitingResponse }),
    ).toBeTruthy();

    resolveRefresh(
      Response.json({
        items: [
          {
            id: "66666666-6666-4666-8666-666666666666",
            seq: 104,
            role: "user",
            text: "Pending stream prompt",
            created_at: "2026-08-01T12:00:04Z",
          },
          {
            id: "77777777-7777-4777-8777-777777777777",
            seq: 105,
            role: "assistant",
            text: "assistant completion",
            created_at: "2026-08-01T12:00:05Z",
          },
        ],
      }),
    );

    await screen.findByText("assistant completion");
    expect(screen.getAllByText("Pending stream prompt")).toHaveLength(1);
    expect(screen.queryByRole("status", { name: ru.conversations.composerAwaitingResponse })).toBeNull();
  });

  it("shows dock typing dots only above the bottom and restores the arrow after the reply", async () => {
    const workspaceScroll = addWorkspaceScrollRegion();
    let resolveRefresh: (response: Response) => void = () => {};
    vi.mocked(webBrowserMutation).mockResolvedValueOnce(Response.json(queuedJob, { status: 201 }));
    vi.mocked(webBrowserFetch).mockReturnValueOnce(
      new Promise<Response>((resolve) => {
        resolveRefresh = resolve;
      }),
    );
    render(<ConversationHistory history={initialHistory as never} />);

    const textarea = await setComposerPrompt("Покажи индикатор");
    fireEvent.keyDown(textarea, { key: "Enter" });

    await vi.waitFor(() => {
      expect(screen.getAllByRole("status", { name: ru.conversations.composerAwaitingResponse })).toHaveLength(1);
    });
    expect(screen.queryByRole("button", { name: ru.conversations.scrollToLatest })).toBeNull();
    workspaceScroll.region.scrollTop = 100;
    fireEvent.scroll(workspaceScroll.region);
    expect(screen.getAllByRole("status", { name: ru.conversations.composerAwaitingResponse })).toHaveLength(2);
    expect(screen.getByRole("button", { name: ru.conversations.scrollToLatest })).toBeVisible();

    resolveRefresh(
      Response.json({
        items: [
          {
            id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
            seq: 104,
            role: "assistant",
            text: "Готовый ответ",
            created_at: "2026-08-01T12:00:05Z",
          },
        ],
      }),
    );

    await screen.findByText("Готовый ответ");
    workspaceScroll.region.scrollTop = 100;
    fireEvent.scroll(workspaceScroll.region);

    expect(screen.queryByRole("status", { name: ru.conversations.composerAwaitingResponse })).toBeNull();
    expect(screen.getByRole("button", { name: ru.conversations.scrollToLatest })).toBeVisible();
  });

  it("renders a sent turn immediately and retries an in-place failure with the same idempotency key", async () => {
    const idempotencyKey = "55555555-5555-4555-8555-555555555555";
    let rejectMutation: (reason?: unknown) => void = () => {};
    vi.stubGlobal("crypto", { randomUUID: vi.fn().mockReturnValue(idempotencyKey) });
    vi.mocked(webBrowserMutation)
      .mockReturnValueOnce(new Promise<Response>((_resolve, reject) => { rejectMutation = reject; }))
      .mockResolvedValueOnce(Response.json(queuedJob, { status: 201 }));
    vi.mocked(webBrowserFetch).mockReturnValueOnce(new Promise<Response>(() => {}));
    render(<ConversationHistory history={initialHistory as never} />);

    const textarea = await setComposerPrompt("Оптимистичный вопрос");
    fireEvent.keyDown(textarea, { key: "Enter" });

    expect(textarea).toHaveValue("Оптимистичный вопрос");
    expect(screen.getByText("Оптимистичный вопрос", { selector: "p" })).toBeVisible();
    expect(screen.getByRole("status", { name: ru.conversations.composerAwaitingResponse })).toBeVisible();

    rejectMutation(new Error("network detail"));

    expect(await screen.findByText("Не отправлено")).toBeVisible();
    expect(screen.queryByRole("status", { name: ru.conversations.composerAwaitingResponse })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Повторить" }));

    await vi.waitFor(() => expect(webBrowserMutation).toHaveBeenCalledTimes(2));
    expect(screen.getByRole("status", { name: ru.conversations.composerAwaitingResponse })).toBeVisible();
    expect(vi.mocked(webBrowserMutation).mock.calls.map(([, init]) => new Headers(init.headers).get("X-Idempotency-Key"))).toEqual([
      idempotencyKey,
      idempotencyKey,
    ]);
    expect(crypto.randomUUID).toHaveBeenCalledTimes(1);
  });

  it("shows the first pending prompt in the stream after the workspace opens its new chat", async () => {
    vi.mocked(webBrowserFetch).mockReturnValueOnce(new Promise<Response>(() => {}));
    savePendingConversationPrompt(conversationId, "First workspace prompt");

    render(
      <ConversationHistory
        history={{ kind: "ready", conversationId, hasMoreBefore: false, messages: [] } as never}
        initialRefresh
      />,
    );

    const messageList = await screen.findByRole("list");
    expect(await within(messageList).findByText("First workspace prompt")).toBeTruthy();
    expect(within(messageList).getAllByRole("listitem").at(-1)).toHaveAttribute("data-chat-pending", "assistant");
    expect(within(messageList).getByText("Думаю…")).toBeVisible();
  });

  it("keeps the first prompt and thinking status visible while the permanent route loads", () => {
    savePendingConversationPrompt(conversationId, "First workspace prompt");

    render(<ConversationHistory history={{ kind: "loading" }} conversationId={conversationId} initialRefresh />);

    const messageList = screen.getByRole("list");
    expect(within(messageList).getByText("First workspace prompt")).toBeVisible();
    expect(within(messageList).getByText("Думаю…")).toBeVisible();
    expect(screen.getByRole("textbox", { name: ru.conversations.composerLabel })).toBeDisabled();
  });

  it("restores the pending fallback title into the workspace list after a page reload", () => {
    savePendingConversationTitleSync(conversationId, "First workspace prompt");

    render(
      <WorkspaceConversationListProvider
        accountId="0ce06a6a-16d8-4b16-b9df-5e63175a4a0c"
        initialConversations={[
          {
            id: conversationId,
            title: "",
            created_at: "2026-08-01T12:00:00Z",
            updated_at: "2026-08-01T12:00:00Z",
          },
        ]}
      >
        <ConversationHistory history={{ kind: "ready", conversationId, hasMoreBefore: false, messages: [] } as never} />
        <WorkspaceConversationTitleProbe />
      </WorkspaceConversationListProvider>,
    );

    expect(screen.getByTestId("workspace-conversation-titles")).toHaveTextContent("First workspace prompt");
  });

  it("does not duplicate the first prompt when the server already rendered it", async () => {
    vi.mocked(webBrowserFetch).mockReturnValueOnce(new Promise<Response>(() => {}));
    savePendingConversationPrompt(conversationId, "Already persisted prompt");

    render(
      <ConversationHistory
        history={{
          kind: "ready",
          conversationId,
          hasMoreBefore: false,
          messages: [
            {
              id: "88888888-8888-4888-8888-888888888888",
              seq: 1,
              role: "user",
              text: "Already persisted prompt",
              created_at: "2026-08-01T12:00:00Z",
            },
          ],
        } as never}
        initialRefresh
      />,
    );

    await act(async () => {
      await Promise.resolve();
    });

    const messageList = screen.getByRole("list");
    expect(within(messageList).getAllByText("Already persisted prompt")).toHaveLength(1);
    expect(within(messageList).getAllByRole("listitem").at(-1)).toHaveAttribute("data-chat-pending", "assistant");
  });

  it("keeps the first pending prompt through Strict Mode effect replay", async () => {
    vi.mocked(webBrowserFetch).mockReturnValue(new Promise<Response>(() => {}));
    savePendingConversationPrompt(conversationId, "Strict Mode prompt");

    render(
      <StrictMode>
        <ConversationHistory
          history={{ kind: "ready", conversationId, hasMoreBefore: false, messages: [] } as never}
          initialRefresh
        />
      </StrictMode>,
    );

    const messageList = await screen.findByRole("list");
    expect(await within(messageList).findByText("Strict Mode prompt")).toBeTruthy();
  });

  it("places the optimistic prompt after server messages that arrive while it is pending", async () => {
    vi.mocked(webBrowserMutation).mockResolvedValueOnce(Response.json(queuedJob, { status: 201 }));
    vi.mocked(webBrowserFetch).mockResolvedValueOnce(
      Response.json({
        items: [
          {
            id: "99999999-9999-4999-8999-999999999999",
            seq: 104,
            role: "user",
            text: "Earlier server message",
            created_at: "2026-08-01T12:00:04Z",
          },
        ],
      }),
    );
    render(<ConversationHistory history={initialHistory as never} />);

    await setComposerPrompt("My pending prompt");
    fireEvent.click(screen.getByRole("button", { name: ru.conversations.composerSubmit }));

    await screen.findByText("Earlier server message");
    const messageItems = within(screen.getByRole("list")).getAllByRole("listitem");
    const itemTexts = messageItems.map((item) => item.textContent);
    expect(itemTexts.findIndex((text) => text?.includes("Earlier server message") ?? false)).toBeLessThan(
      itemTexts.findIndex((text) => text?.includes("My pending prompt") ?? false),
    );
    expect(messageItems.at(-1)).toHaveAttribute("data-chat-pending", "assistant");
  });

  it("keeps the composer disabled until the accepted message refresh observes its assistant reply", async () => {
    let resolveRefresh: (response: Response) => void = () => {};
    vi.mocked(webBrowserMutation).mockResolvedValueOnce(Response.json(queuedJob, { status: 201 }));
    vi.mocked(webBrowserFetch).mockReturnValueOnce(
      new Promise<Response>((resolve) => {
        resolveRefresh = resolve;
      }),
    );
    render(<ConversationHistory history={initialHistory as never} />);

    const textarea = await setComposerPrompt("Первый запрос");
    fireEvent.click(screen.getByRole("button", { name: ru.conversations.composerSubmit }));

    await vi.waitFor(() => expect(webBrowserFetch).toHaveBeenCalledTimes(1));
    expect(textarea).toBeDisabled();
    expect(textarea).toHaveValue("");
    expect(screen.getByRole("button", { name: ru.conversations.composerSubmit })).toBeDisabled();
    expect(screen.getByRole("status", { name: ru.conversations.composerAwaitingResponse })).toHaveAttribute(
      "aria-live",
      "polite",
    );
    expect(webBrowserMutation).toHaveBeenCalledTimes(1);

    resolveRefresh(
      Response.json({
        items: [
          {
            id: "66666666-6666-4666-8666-666666666666",
            seq: 104,
            role: "assistant",
            text: "ответ на первый запрос",
            created_at: "2026-08-01T12:00:05Z",
          },
        ],
      }),
    );

    await screen.findByText("ответ на первый запрос");
    await vi.waitFor(() => expect(textarea).not.toBeDisabled());
    await vi.waitFor(() => expect(screen.queryByRole("status", { name: ru.conversations.composerAwaitingResponse })).toBeNull());
    fireEvent.change(textarea, { target: { value: "Второй запрос" } });
    expect(screen.getByRole("button", { name: ru.conversations.composerSubmit })).toBeEnabled();
    expect(webBrowserMutation).toHaveBeenCalledTimes(1);
  });

  it("appends strictly newer records in order and deduplicates after an accepted send", async () => {
    vi.mocked(webBrowserMutation).mockResolvedValueOnce(Response.json(queuedJob, { status: 201 }));
    vi.mocked(webBrowserFetch).mockResolvedValueOnce(
      Response.json({
        items: [
          initialHistory.messages[1],
          {
            id: "33333333-3333-4333-8333-333333333333",
            seq: 104,
            role: "user",
            text: "Продолжить",
            created_at: "2026-08-01T12:00:02Z",
          },
          {
            id: "33333333-3333-4333-8333-333333333333",
            seq: 104,
            role: "user",
            text: "Продолжить",
            created_at: "2026-08-01T12:00:02Z",
          },
          {
            id: "44444444-4444-4444-8444-444444444444",
            seq: 105,
            role: "assistant",
            text: "message 105",
            created_at: "2026-08-01T12:00:03Z",
          },
        ],
      }),
    );
    render(<ConversationHistory history={initialHistory as never} />);

    await setComposerPrompt("Продолжить");
    fireEvent.click(screen.getByRole("button", { name: ru.conversations.composerSubmit }));

    await screen.findByText("message 105");
    expect(webBrowserFetch).toHaveBeenCalledWith(
      `/web/v1/conversations/${conversationId}/messages?after_seq=103&limit=100`,
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(screen.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      expect.stringContaining("message 102"),
      expect.stringContaining("message 103"),
      expect.stringContaining("Продолжить"),
      expect.stringContaining("message 105"),
    ]);
    expect(screen.getAllByText("Продолжить")).toHaveLength(1);
    expect(webBrowserFetch).toHaveBeenCalledTimes(1);
  });

  it("keeps polling after a neutral refresh failure and can still observe completion", async () => {
    vi.useFakeTimers();
    vi.mocked(webBrowserMutation).mockResolvedValueOnce(Response.json(queuedJob, { status: 201 }));
    vi.mocked(webBrowserFetch)
      .mockRejectedValueOnce(new Error("private backend detail"))
      .mockResolvedValueOnce(
        Response.json({
          items: [
            {
              id: "55555555-5555-4555-8555-555555555555",
              seq: 104,
              role: "assistant",
              text: "message after retry",
              created_at: "2026-08-01T12:00:04Z",
            },
          ],
        }),
      );
    render(<ConversationHistory history={initialHistory as never} />);

    await setComposerPrompt("Продолжить");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: ru.conversations.composerSubmit }));
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(screen.getByText(ru.conversations.refreshDelayed)).toBeTruthy();
    expect(screen.queryByText("private backend detail")).toBeNull();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_000);
    });

    expect(screen.getByText("message after retry")).toBeTruthy();
    expect(webBrowserFetch).toHaveBeenCalledTimes(2);
  });

  it("never overlaps polling requests", async () => {
    vi.useFakeTimers();
    vi.mocked(webBrowserMutation).mockResolvedValueOnce(Response.json(queuedJob, { status: 201 }));
    vi.mocked(webBrowserFetch).mockImplementationOnce(
      (_path, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
        }),
    );
    const { unmount } = render(<ConversationHistory history={initialHistory as never} />);

    await setComposerPrompt("Продолжить");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: ru.conversations.composerSubmit }));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(webBrowserFetch).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(webBrowserFetch).toHaveBeenCalledTimes(1);

    unmount();
  });

  it("preserves the pending response and waiting budget offline, then checks immediately online", async () => {
    vi.useFakeTimers();
    vi.mocked(webBrowserMutation).mockResolvedValueOnce(Response.json(queuedJob, { status: 201 }));
    vi.mocked(webBrowserFetch).mockImplementation(async path => path.includes("/jobs/")
      ? Response.json(queuedJob)
      : Response.json({ items: [] }));
    const { unmount } = render(<ConversationHistory history={initialHistory as never} />);
    await setComposerPrompt("Продолжить");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: ru.conversations.composerSubmit }));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(webBrowserFetch).toHaveBeenCalledTimes(2);
    try {
      await act(async () => {
        Object.defineProperty(navigator, "onLine", { configurable: true, value: false });
        window.dispatchEvent(new Event("offline"));
        await vi.advanceTimersByTimeAsync(900000);
      });
      expect(webBrowserFetch).toHaveBeenCalledTimes(2);
      expect(screen.getByRole("status", { name: ru.conversations.composerAwaitingResponse })).toBeVisible();
      expect(screen.queryByText(ru.conversations.refreshDelayed)).toBeNull();
      vi.mocked(webBrowserFetch).mockResolvedValueOnce(Response.json({ items: [{
        id: "55555555-5555-4555-8555-555555555555", seq: 104, role: "assistant",
        text: "Ответ после восстановления сети", created_at: "2026-08-01T12:00:04Z",
      }] }));
      await act(async () => {
        Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
        window.dispatchEvent(new Event("online"));
        window.dispatchEvent(new Event("online"));
      });
      expect(webBrowserFetch).toHaveBeenCalledTimes(3);
      expect(screen.getByText("Ответ после восстановления сети")).toBeVisible();
      expect(webBrowserMutation).toHaveBeenCalledTimes(1);
    } finally {
      unmount();
      Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
    }
  });

  it.each(["failed_terminal", "cancelled", "expired", "refunded", "rejected", "awaiting_payment"])("shows the owned text job's %s status and releases the composer without resubmitting", async (status) => {
    vi.useFakeTimers();
    window.sessionStorage.setItem(`neirohub:conversation-model:${conversationId}`, "test-chat");
    vi.mocked(webBrowserMutation).mockResolvedValueOnce(Response.json(queuedJob, { status: 201 }));
    vi.mocked(webBrowserFetch).mockImplementation(async path => path.includes("/jobs/")
      ? Response.json({ ...queuedJob, status })
      : Response.json({ items: [] }));
    const view = render(<ConversationHistory history={initialHistory as never} />);

    await setComposerPrompt("status check");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: ru.conversations.composerSubmit }));
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(webBrowserFetch).toHaveBeenCalledWith(`/web/v1/conversations/${conversationId}/jobs/${queuedJob.job_id}`, expect.anything());
    expect(screen.getByRole("alert")).toHaveTextContent(ru.imageGeneration.statusAttention);
    expect(screen.getByText("status check")).toBeVisible();
    expect(screen.queryByRole("status", { name: ru.conversations.composerAwaitingResponse })).toBeNull();
    expect(screen.getByLabelText(ru.conversations.composerLabel)).toBeEnabled();
    expect(screen.getByRole("button", { name: /Выбрана нейросеть Тестовая модель/ })).toBeEnabled();
    await act(async () => { await vi.advanceTimersByTimeAsync(62_000); });
    expect(webBrowserMutation).toHaveBeenCalledTimes(1);

    view.unmount();
    render(<ConversationHistory history={initialHistory as never} />);
    await act(async () => {});
    expect(screen.getByRole("button", { name: /Выбрана нейросеть Тестовая модель/ })).toBeEnabled();
  });

  it("resumes an accepted text job after reload even when an earlier assistant reply exists", async () => {
    const key = `neirohub:conversation-pending-text:${conversationId}`;
    window.sessionStorage.setItem(key, JSON.stringify({ jobID: queuedJob.job_id, baselineSeq: 103, startedAt: Date.now() }));
    vi.mocked(webBrowserFetch).mockImplementation(async path => path.includes("/jobs/")
      ? Response.json({ ...queuedJob, status: "failed_terminal" })
      : Response.json({ items: [] }));
    render(<ConversationHistory history={initialHistory as never} />);

    expect(await screen.findByRole("alert")).toHaveTextContent(ru.imageGeneration.statusAttention);
    expect(webBrowserFetch).toHaveBeenCalledWith(`/web/v1/conversations/${conversationId}/jobs/${queuedJob.job_id}`, expect.anything());
    expect(window.sessionStorage.getItem(key)).toBeNull();
    expect(webBrowserMutation).not.toHaveBeenCalled();
  });

  it("keeps accepted text metadata after a polling timeout and resumes it on the next visit", async () => {
    vi.useFakeTimers();
    const key = `neirohub:conversation-pending-text:${conversationId}`;
    const saved = JSON.stringify({ jobID: queuedJob.job_id, baselineSeq: 103, startedAt: Date.now() });
    window.sessionStorage.setItem(key, saved);
    vi.mocked(webBrowserFetch).mockImplementation(async path => path.includes("/jobs/")
      ? Response.json(queuedJob)
      : Response.json({ items: [] }));
    const view = render(<ConversationHistory history={initialHistory as never} />);
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    await act(async () => { await vi.advanceTimersByTimeAsync(32_000); });
    expect(screen.getByText(ru.conversations.refreshDelayed)).toBeVisible();
    expect(window.sessionStorage.getItem(key)).toBe(saved);
    view.unmount();

    vi.mocked(webBrowserFetch).mockImplementation(async path => path.includes("/jobs/")
      ? Response.json({ ...queuedJob, status: "failed_terminal" })
      : Response.json({ items: [] }));
    render(<ConversationHistory history={initialHistory as never} />);
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(screen.getByRole("alert")).toHaveTextContent(ru.imageGeneration.statusAttention);
    expect(window.sessionStorage.getItem(key)).toBeNull();
    expect(webBrowserMutation).not.toHaveBeenCalled();
  });

  it("removes completed text metadata when the ready history already contains its assistant reply", async () => {
    const key = `neirohub:conversation-pending-text:${conversationId}`;
    window.sessionStorage.setItem(key, JSON.stringify({ jobID: queuedJob.job_id, baselineSeq: 102, startedAt: Date.now() }));
    render(<ConversationHistory history={initialHistory as never} />);
    await act(async () => {});
    expect(window.sessionStorage.getItem(key)).toBeNull();
    expect(webBrowserFetch).not.toHaveBeenCalled();
  });

  it("stores only safe text job metadata after an accepted follow-up turn", async () => {
    vi.mocked(webBrowserMutation).mockResolvedValueOnce(Response.json(queuedJob, { status: 201 }));
    vi.mocked(webBrowserFetch).mockReturnValueOnce(new Promise(() => {}));
    render(<ConversationHistory history={initialHistory as never} />);
    await setComposerPrompt("follow-up check");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: ru.conversations.composerSubmit })); });
    expect(JSON.parse(window.sessionStorage.getItem(`neirohub:conversation-pending-text:${conversationId}`)!)).toEqual({
      jobID: queuedJob.job_id, baselineSeq: 103, startedAt: expect.any(Number),
    });
  });

  it("shows a delayed-response notice and releases the composer when text polling expires", async () => {
    vi.useFakeTimers();
    vi.mocked(webBrowserMutation).mockResolvedValueOnce(Response.json(queuedJob, { status: 201 }));
    vi.mocked(webBrowserFetch).mockImplementation(async path => path.includes("/jobs/")
      ? Response.json(queuedJob)
      : Response.json({ items: [] }));
    render(<ConversationHistory history={{ ...initialHistory, messages: [], hasMoreBefore: false }} />);

    await setComposerPrompt("timeout check");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: ru.conversations.composerSubmit }));
      await vi.advanceTimersByTimeAsync(0);
    });
    await act(async () => { await vi.advanceTimersByTimeAsync(32_000); });

    expect(screen.getByText(ru.conversations.refreshDelayed)).toBeVisible();
    expect(screen.getByText("timeout check")).toBeVisible();
    expect(screen.queryByText(ru.conversations.historyEmpty)).toBeNull();
    expect(screen.queryByRole("status", { name: ru.conversations.composerAwaitingResponse })).toBeNull();
    expect(screen.getByLabelText(ru.conversations.composerLabel)).toBeEnabled();
    expect(window.sessionStorage.getItem(`neirohub:conversation-pending-text:${conversationId}`)).not.toBeNull();
    expect(webBrowserMutation).toHaveBeenCalledTimes(1);
  });

  it("stops polling at fifteen attempts and never fetches after the thirty-second deadline", async () => {
    vi.useFakeTimers();
    vi.mocked(webBrowserMutation).mockResolvedValueOnce(Response.json(queuedJob, { status: 201 }));
    vi.mocked(webBrowserFetch).mockImplementation(async path => path.includes("/jobs/")
      ? Response.json(queuedJob)
      : Response.json({ items: [] }));
    render(<ConversationHistory history={initialHistory as never} />);

    await setComposerPrompt("Продолжить");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: ru.conversations.composerSubmit }));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(webBrowserFetch).toHaveBeenCalledTimes(2);

    for (let attempt = 1; attempt < 15; attempt += 1) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2_000);
      });
    }
    expect(webBrowserFetch).toHaveBeenCalledTimes(30);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(62_000);
    });
    expect(webBrowserFetch).toHaveBeenCalledTimes(30);
  });
});

function addWorkspaceScrollRegion() {
  const region = document.createElement("main");
  const scrollTo = vi.fn();
  region.dataset.testid = "workspace-scroll-region";
  Object.defineProperties(region, {
    clientHeight: { configurable: true, value: 400 },
    scrollHeight: { configurable: true, writable: true, value: 1_600 },
    scrollTo: { configurable: true, value: scrollTo },
    scrollTop: { configurable: true, writable: true, value: 1_200 },
  });
  document.body.append(region);

  return {
    region,
    scrollTo,
    setScrollHeight: (scrollHeight: number) => {
      Object.defineProperty(region, "scrollHeight", { configurable: true, value: scrollHeight });
    },
  };
}

afterEach(() => { cleanup(); vi.clearAllMocks(); window.sessionStorage.clear(); vi.useRealTimers(); });

it("keeps the four-photo fan through acceptance, persisted prompt, reload and results", async () => {
  vi.useFakeTimers();
  const history = { ...initialHistory, messages: initialHistory.messages.map(message => ({ ...message, rating: null })) };
  const model = { id: "nano_banana_2", name: "Nano Banana 2", default_quality: "2K", quality_options: ["2K"], price_by_quality: { "2K": 60 }, supports_reference_image: false, max_reference_images: 0, max_output_count: 4, allowed_aspect_ratios: ["9:16"] };
  vi.mocked(loadGenerationModelCatalog).mockResolvedValue(makeGenerationModelCatalog({ images: [model] }));
  window.sessionStorage.setItem(`neirohub:conversation-model:${conversationId}`, model.id);
  let accept!: (response: Response) => void;
  vi.mocked(webBrowserMutation).mockReturnValueOnce(new Promise(resolve => { accept = resolve; }));
  const user = { id: "55555555-5555-4555-8555-555555555555", seq: 104, role: "user" as const, text: "Четыре кадра", rating: null, created_at: "2026-09-20T09:00:00Z" };
  const images = Array.from({ length: 4 }, (_, index) => ({
    job: { id: queuedJob.job_id, status: "succeeded", prompt: user.text, model_id: model.id, model_name: model.name, image_quality: "2K", cost_estimate: 240, created_at: user.created_at, updated_at: user.created_at },
    artifact: { id: `40000000-0000-4000-8000-00000000000${index + 1}`, width: 900, height: 1600, mime_type: "image/png", size_bytes: 1024 },
  }));
  const assistant = { ...user, id: "66666666-6666-4666-8666-666666666666", seq: 105, role: "assistant", text: "Готово", images };
  let ready = false;
  vi.mocked(webBrowserFetch).mockImplementation(async path => path.includes("/jobs/")
    ? Response.json({ ...queuedJob, status: ready ? "succeeded" : "queued" })
    : Response.json({ items: ready ? [user, assistant] : [user], has_more_before: false }));
  const view = render(<ConversationHistory history={history} />);
  await setComposerPrompt(user.text);
  for (let index = 0; index < 3; index++) fireEvent.click(screen.getByRole("button", { name: ru.imageGeneration.increaseOutputCount }));
  fireEvent.click(screen.getByRole("button", { name: ru.conversations.composerSubmit }));
  expect(screen.getAllByRole("progressbar", { name: /Генерируем изображение/ })).toHaveLength(3);
  expect(screen.getByText("+1")).toBeVisible();
  await act(async () => { accept(Response.json(queuedJob, { status: 201 })); });
  expect(view.container.querySelector('[data-chat-pending="user"]')).toBeNull();
  expect(screen.getAllByRole("progressbar", { name: /Генерируем изображение/ })).toHaveLength(3);
  view.unmount();
  const resumed = render(<ConversationHistory history={{ ...history, messages: [...history.messages, user] }} />);
  await act(async () => {});
  expect(screen.getAllByRole("progressbar", { name: /Генерируем изображение/ })).toHaveLength(3);
  expect(resumed.container.querySelector('[data-layout="fan"]')).toHaveAttribute("data-count", "4");
  expect(resumed.container.querySelector('[data-ui="image-generation-grid"]')).toHaveStyle({ "--generation-aspect-ratio": "0.5625" });
  ready = true;
  await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
  expect(screen.queryByRole("progressbar", { name: /Генерируем изображение/ })).toBeNull();
  expect(screen.getAllByRole("img", { name: ru.files.generatedImageAlt })).toHaveLength(3);
  expect(screen.getByRole("button", { name: "Открыть ещё 1 фото" })).toHaveTextContent("+1");
  expect(window.sessionStorage.getItem(`neirohub:conversation-pending-media:${conversationId}`)).toBeNull();
});

it("removes a resumed image grid when the server reports terminal failure", async () => {
  window.sessionStorage.setItem(`neirohub:conversation-pending-media:${conversationId}`, JSON.stringify({ jobID: queuedJob.job_id, baselineSeq: 103, startedAt: Date.now(), image: { count: 4, aspectRatio: "1:1" } }));
  vi.mocked(webBrowserFetch).mockResolvedValueOnce(Response.json({ ...queuedJob, status: "failed_terminal" }));
  const { container } = render(<ConversationHistory history={{ ...initialHistory, messages: initialHistory.messages.map(message => ({ ...message, rating: null })) }} />);
  await act(async () => {});
  expect(container.querySelector('[data-ui="image-generation-grid"]')).toBeNull();
  expect(window.sessionStorage.getItem(`neirohub:conversation-pending-media:${conversationId}`)).toBeNull();
});

it.each([false, true])("shows a failed video by the same prompt after polling and reload (prompt already loaded: %s)", async (promptLoaded) => {
  const failure = { job_id: queuedJob.job_id, reason: "model_unavailable" as const, uncharged: true };
  const user = {
    id: "55555555-5555-4555-8555-555555555555", seq: 104, role: "user" as const, text: "Движение камеры",
    rating: null, created_at: "2026-09-20T09:00:00Z", video_failure: failure,
  };
  const history = { ...initialHistory, messages: initialHistory.messages.map(message => ({ ...message, rating: null })) };
  window.sessionStorage.setItem(`neirohub:conversation-pending-media:${conversationId}`, JSON.stringify({
    jobID: queuedJob.job_id, baselineSeq: 103, startedAt: Date.now(),
  }));
  vi.mocked(webBrowserFetch).mockImplementation(async path => path.includes("/jobs/")
    ? Response.json({ ...queuedJob, status: "failed_terminal", video_failure: failure })
    : Response.json({ items: [user] }));

  const view = render(<ConversationHistory history={promptLoaded
    ? { ...history, messages: [...history.messages, { ...user, video_failure: undefined }] }
    : history} />);
  const prompt = await screen.findByText(user.text);
  expect(await within(prompt.closest("li")!).findByRole("alert")).toHaveTextContent(
    `${ru.conversations.videoFailure.model_unavailable} ${ru.conversations.videoFailure.uncharged}`,
  );
  expect(screen.getAllByRole("alert")).toHaveLength(1);
  expect(webBrowserMutation).not.toHaveBeenCalled();

  view.unmount();
  render(<ConversationHistory history={{ ...history, messages: [...history.messages, user] }} />);
  expect(screen.getByRole("alert")).toHaveTextContent(ru.conversations.videoFailure.uncharged);
  expect(screen.queryByText(ru.imageGeneration.statusAttention)).not.toBeInTheDocument();
  expect(webBrowserMutation).not.toHaveBeenCalled();
});

it("switches the existing dialogue to an image model, keeps the draft, and freezes image options on retry", async () => {
 mockModelCatalog({ images: [{id:"nano_banana_2",name:"Nano Banana 2",default_quality:"2K",quality_options:["2K"],price_by_quality:{"2K":60},supports_reference_image:false,max_reference_images:0,max_output_count:4,allowed_aspect_ratios:["16:9","9:16"]}] });
 vi.mocked(webBrowserMutation).mockRejectedValueOnce(new Error("offline")).mockReturnValueOnce(new Promise(()=>{}));
 render(<ConversationHistory history={{...initialHistory,messages:initialHistory.messages.map(message=>({...message,rating:null}))}} />);
 const trigger = await screen.findByRole("button", {name:brandedChatLabel});
 const input = screen.getByLabelText(ru.conversations.composerLabel);
 await setComposerPrompt("Журавль на облаке");
 const url = window.location.href;
 fireEvent.click(trigger);
 const picker = screen.getByRole("dialog",{name:"Выбор модели для диалога"});
 fireEvent.click(within(within(picker).getByRole("region",{name:"Изображения"})).getByRole("button",{name:/Nano Banana 2/}));
 expect(screen.getByLabelText(ru.conversations.composerLabel)).toBe(input);
 expect(input).toHaveValue("Журавль на облаке");
 expect(window.location.href).toBe(url);
 expect(screen.getByText("message 103")).toBeVisible();
 expect(screen.getByLabelText("Стоимость: 60 звёзд")).toBeVisible();
 fireEvent.click(screen.getByRole("button",{name:ru.conversations.composerSubmit}));
 fireEvent.click(await screen.findByRole("button",{name:ru.conversations.messageRetryLabel}));
 const calls = vi.mocked(webBrowserMutation).mock.calls;
 expect(calls).toHaveLength(2);
 expect(calls[0][0]).toBe(`/web/v1/conversations/${conversationId}/messages`);
 expect(calls[1]).toEqual(calls[0]);
 expect(JSON.parse(calls[0][1].body as string)).toEqual({prompt:"Журавль на облаке",model_id:"nano_banana_2",image_quality:"2K",aspect_ratio:"16:9",output_count:1});
});

import { webcrypto } from "node:crypto";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { webBrowserFetch, webBrowserMutation } from "@/lib/web-api/browser";
import { PresentationChat } from "./PresentationChat";

vi.mock("@/lib/web-api/browser", () => ({ webBrowserFetch: vi.fn(), webBrowserMutation: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }));
vi.mock("@/features/release/ReleaseViewProvider", () => ({ useReleaseView: () => ({ allowsPath: () => true }) }));
vi.mock("@/features/account/WorkspaceAccount/WorkspaceAccount", () => ({
  useWorkspaceAccountSnapshot: () => ({ profile: { account_id: "20000000-0000-4000-8000-000000000007" } }),
}));

const chat = "20000000-0000-4000-8000-000000000001";
const firstTurn = "30000000-0000-4000-8000-000000000001";
const secondTurn = "30000000-0000-4000-8000-000000000002";
const deckConversation = "20000000-0000-4000-8000-000000000003";
const deckJob = "30000000-0000-4000-8000-000000000003";
const endpoint = `/web/v1/presentation-chats/${chat}`;
const quote = { model_id: "gpt_6_luna", model_name: "GPT-6 Luna", credits: 5, turn_credits: 3 };
const acceptedConsent = { model_id: quote.model_id, presentation_credits: 5, turn_credits: 3 };
const generated = { conversation_id: deckConversation, job_id: deckJob, status: "succeeded" };

beforeEach(() => vi.stubGlobal("crypto", webcrypto));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

async function send(prompt: string) {
  const textbox = screen.getByRole("textbox");
  fireEvent.change(textbox, { target: { value: prompt } });
  const button = screen.getByRole("button", { name: "Отправить" });
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
}

describe("presentation chat", () => {
  const create = async () => fireEvent.click(await screen.findByRole("button", { name: /^Создать (5|10) слайдов/ }));

  it("lists clarification in the chat and starts exactly one deck only after the server reports a complete brief", async () => {
    let deckCreated = false;
    vi.mocked(webBrowserFetch).mockImplementation(async path => {
      if (path === "/web/v1/presentation-chats/quote") return Response.json(quote);
      if (path === endpoint) return Response.json({});
      if (path === `${endpoint}/turns/${firstTurn}`) {
        return Response.json({ ...acceptedConsent, job_id: firstTurn, status: "succeeded", reply: "Какую тему раскрыть?", missing: ["topic"] });
      }
      if (path === `${endpoint}/turns/${secondTurn}`) {
        return Response.json({
          ...acceptedConsent, job_id: secondTurn, status: "succeeded", reply: "Бриф готов.", missing: [],
          ...(deckCreated ? { presentation: generated } : {}),
        });
      }
      if (path.startsWith(`/web/v1/conversations/${chat}/messages`)) return Response.json({ kind: "presentation", items: [] });
      throw new Error("Unexpected request");
    });
    vi.mocked(webBrowserMutation).mockImplementation(async path => {
      if (path === `${endpoint}/messages`) {
        const messageCount = vi.mocked(webBrowserMutation).mock.calls.filter(([route]) => route === path).length;
        return Response.json({ job_id: messageCount === 1 ? firstTurn : secondTurn, status: "queued" }, { status: 201 });
      }
      if (path === `${endpoint}/turns/${secondTurn}/generate`) {
        deckCreated = true;
        return Response.json(generated, { status: 201 });
      }
      throw new Error("Unexpected mutation");
    });

    render(<PresentationChat conversationId={chat} />);
    await screen.findByLabelText("Ответ в чате: 3 звезды");
    await screen.findByLabelText("Презентация после брифа: 5 звёзд");
    await send("Сделай презентацию.");
    expect(await screen.findByText("Какую тему раскрыть?")).toBeVisible();
    expect(vi.mocked(webBrowserMutation).mock.calls.map(([path]) => path)).toEqual([`${endpoint}/messages`]);

    await send("Школьный музей");
    await create();
    const result = await screen.findByRole("link", { name: "Открыть презентацию" });
    expect(result).toHaveAttribute("href", `/ru/app/presentations?run=${deckConversation}&job=${deckJob}&view=1`);
    const [turnPath, turnArgs] = vi.mocked(webBrowserMutation).mock.calls.at(-1)!;
    expect(turnPath).toBe(`${endpoint}/turns/${secondTurn}/generate`);
    expect(JSON.parse(String(turnArgs.body))).toEqual({ model_id: "gpt_6_luna", expected_presentation_credits: 5, confirm_generation: true });
    expect(vi.mocked(webBrowserMutation)).toHaveBeenCalledTimes(3);
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("starts one deck after a bare topic, with no second paid chat message", async () => {
    vi.mocked(webBrowserFetch).mockImplementation(async path => {
      if (path === "/web/v1/presentation-chats/quote") return Response.json(quote);
      if (path === endpoint) return Response.json({});
      if (path === `${endpoint}/turns/${firstTurn}`) {
        return Response.json({ ...acceptedConsent, job_id: firstTurn, status: "succeeded", missing: [], reply: "Предлагаю 5 слайдов." });
      }
      if (path.startsWith(`/web/v1/conversations/${chat}/messages`)) return Response.json({ kind: "presentation", items: [] });
      throw new Error("Unexpected request");
    });
    vi.mocked(webBrowserMutation)
      .mockResolvedValueOnce(Response.json({ job_id: firstTurn, status: "queued" }, { status: 201 }))
      .mockResolvedValueOnce(Response.json(generated, { status: 201 }));
    render(<PresentationChat conversationId={chat} />);
    await screen.findByLabelText("Презентация после брифа: 5 звёзд");
    await send("чёрные дыры");
    await screen.findByText("Кто будет смотреть презентацию?");
    expect(vi.mocked(webBrowserMutation)).toHaveBeenCalledTimes(1);
    await create();
    await screen.findByRole("link", { name: "Открыть презентацию" });
    expect(vi.mocked(webBrowserMutation).mock.calls.map(([path]) => path)).toEqual([
      `${endpoint}/messages`, `${endpoint}/turns/${firstTurn}/generate`,
    ]);
  });

  it("reopens the earlier quote without automatically charging for a deck", async () => {
    vi.mocked(webBrowserFetch).mockImplementation(async path => {
      if (path === "/web/v1/presentation-chats/quote") return Response.json({ ...quote, credits: 40, model_id: "updated_model" });
      if (path === endpoint) return Response.json({ ...acceptedConsent, job_id: secondTurn, status: "succeeded", missing: [] });
      if (path.startsWith(`/web/v1/conversations/${chat}/messages`)) return Response.json({ kind: "presentation", items: [] });
      throw new Error("Unexpected request");
    });
    vi.mocked(webBrowserMutation).mockResolvedValue(Response.json(generated, { status: 200 }));
    render(<PresentationChat conversationId={chat} />);
    await screen.findByText("Кто будет смотреть презентацию?");
    expect(vi.mocked(webBrowserMutation)).not.toHaveBeenCalled();
    await create();
    await screen.findByRole("link", { name: "Открыть презентацию" });
    expect(vi.mocked(webBrowserMutation)).toHaveBeenCalledTimes(1);
    const [path, args] = vi.mocked(webBrowserMutation).mock.calls[0];
    expect(path).toBe(`${endpoint}/turns/${secondTurn}/generate`);
    expect(JSON.parse(String(args.body))).toEqual({ model_id: "gpt_6_luna", expected_presentation_credits: 5, confirm_generation: true });
  });

  it("requires approval for an updated deck quote without submitting another paid chat turn", async () => {
    const revisedQuote = { ...quote, model_id: "new_model", credits: 40 };
    vi.mocked(webBrowserFetch).mockImplementation(async path => {
      if (path === "/web/v1/presentation-chats/quote") return Response.json(revisedQuote);
      if (path === endpoint) return Response.json({ ...acceptedConsent, job_id: secondTurn, status: "succeeded", missing: [] });
      if (path.startsWith(`/web/v1/conversations/${chat}/messages`)) return Response.json({ kind: "presentation", items: [] });
      throw new Error("Unexpected request");
    });
    vi.mocked(webBrowserMutation)
      .mockResolvedValueOnce(Response.json({ error: "presentation quote changed" }, { status: 409 }))
      .mockResolvedValueOnce(Response.json(generated, { status: 201 }));
    render(<PresentationChat conversationId={chat} />);
    fireEvent.click(await screen.findByRole("button", { name: "Студенты" }));
    await create();
    await screen.findByLabelText("Новая стоимость: 40 звёзд");
    expect(vi.mocked(webBrowserMutation)).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Запустить по новой стоимости" }));
    await screen.findByRole("link", { name: "Открыть презентацию" });
    expect(vi.mocked(webBrowserMutation)).toHaveBeenCalledTimes(2);
    const [path, args] = vi.mocked(webBrowserMutation).mock.calls[1];
    expect(path).toBe(`${endpoint}/turns/${secondTurn}/generate`);
    expect(JSON.parse(String(args.body))).toEqual({ model_id: "new_model", expected_presentation_credits: 40, accept_updated_quote: true, confirm_generation: true, clarifications: { audience: "Студенты" } });
  });

  it("lets a user explore and edit answers before one confirmed deck request", async () => {
    vi.mocked(webBrowserFetch).mockImplementation(async path => {
      if (path === "/web/v1/presentation-chats/quote") return Response.json(quote);
      if (path === endpoint) return Response.json({
        ...acceptedConsent, job_id: firstTurn, status: "succeeded", missing: ["slide_count"],
        brief: { topic: "Космос", slide_count: 0, suggested_audience: "Ученики 8 класса", purpose: "Защита проекта" },
      });
      if (path.startsWith(`/web/v1/conversations/${chat}/messages`)) return Response.json({ kind: "presentation", items: [] });
      throw new Error("Unexpected request");
    });
    vi.mocked(webBrowserMutation).mockResolvedValueOnce(Response.json(generated, { status: 201 }));
    render(<PresentationChat conversationId={chat} />);
    await screen.findByText("Сколько слайдов подготовить?");
    expect(screen.getByRole("button", { name: /^Создать/ })).toBeDisabled();
    const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
    click("10 слайдов");
    click("Кому");
    click("Ученики 8 класса");
    click("Дальше");
    expect(screen.getByRole("textbox")).toHaveValue("Защита проекта");
    click("Подача");
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Понятно и с примерами" } });
    click("Детали");
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Сравни две планеты" } });
    click("Назад");
    expect(screen.getByRole("button", { name: "10 слайдов" })).toHaveAttribute("aria-pressed", "true");
    expect(vi.mocked(webBrowserMutation)).not.toHaveBeenCalled();
    await create();
    await screen.findByRole("link", { name: "Открыть презентацию" });
    expect(vi.mocked(webBrowserMutation)).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(vi.mocked(webBrowserMutation).mock.calls[0][1].body))).toEqual({
      model_id: quote.model_id, expected_presentation_credits: 5, confirm_generation: true,
      clarifications: { slide_count: 10, audience: "Ученики 8 класса", style: "Понятно и с примерами", details: "Сравни две планеты" },
    });
  });

  it("resumes the same parked intake job only after an explicit retry", async () => {
    vi.mocked(webBrowserFetch).mockImplementation(async path => {
      if (path === "/web/v1/presentation-chats/quote") return Response.json(quote);
      if (path === endpoint) return Response.json({ ...acceptedConsent, job_id: firstTurn, status: "awaiting_payment" });
      if (path === `${endpoint}/turns/${firstTurn}`) {
        return Response.json({ ...acceptedConsent, job_id: firstTurn, status: "succeeded", reply: "Сделать 5 или 10 слайдов?", missing: ["slide_count"] });
      }
      if (path.startsWith(`/web/v1/conversations/${chat}/messages`)) return Response.json({ kind: "presentation", items: [] });
      throw new Error("Unexpected request");
    });
    vi.mocked(webBrowserMutation).mockResolvedValueOnce(Response.json({ job_id: firstTurn, status: "queued" }, { status: 201 }));
    render(<PresentationChat conversationId={chat} />);
    const retry = await screen.findByRole("button", { name: "Повторить отправку" });
    expect(vi.mocked(webBrowserMutation)).not.toHaveBeenCalled();
    fireEvent.click(retry);
    expect(await screen.findByText("Сделать 5 или 10 слайдов?")).toBeVisible();
    expect(vi.mocked(webBrowserMutation)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(webBrowserMutation)).toHaveBeenCalledWith(`${endpoint}/turns/${firstTurn}/resume`, expect.objectContaining({ method: "POST" }));
  });
});

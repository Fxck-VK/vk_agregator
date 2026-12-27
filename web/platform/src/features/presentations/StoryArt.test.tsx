import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { loadImageModelCatalog } from "@/features/models/image-model-catalog-cache";
import { webBrowserFetch, webBrowserMutation } from "@/lib/web-api/browser";
import { defaultDeckAppearance } from "./deck-appearance";
import { prepareSlideImage } from "./slide-image";
import { signatureTemplate } from "./signature-scenes";
import { activateArt, planArt, readArt } from "./story-images";
import { StoryArt } from "./StoryArt";

vi.mock("@/lib/web-api/browser", () => ({ webBrowserFetch: vi.fn(), webBrowserMutation: vi.fn() }));
vi.mock("@/features/models/image-model-catalog-cache", () => ({ loadImageModelCatalog: vi.fn() }));
vi.mock("./slide-image", () => ({ prepareSlideImage: vi.fn(), slideImageTypes: ["image/jpeg"] }));
const model = {
  id: "fixture", name: "Fixture", default_quality: "1K", quality_options: ["1K"],
  price_by_variant: { "1K:16:9": 6, "1K:1:1": 4 }, allowed_aspect_ratios: ["16:9", "1:1"],
  max_reference_images: 0, supports_reference_image: false,
};
const slides = Array.from({ length: 5 }, (_, i) => ({ title: "Тема " + i, points: ["Мысль " + i], visual: "Кадр " + i }));
const slots = slides.map(() => ({ key: crypto.randomUUID() }));
const appearance = { ...defaultDeckAppearance, template: signatureTemplate("motor") };
const plan = planArt(model, slides, slots, "Марсоход", appearance)!;
const when = "2026-12-01T10:00:00Z";
const jobs = plan.requests.map(r => ({ ...r.intent, id: crypto.randomUUID(), model_name: model.name, status: "succeeded" as const,
  cost_estimate: r.cost, created_at: when, updated_at: when }));
const props = { slides, slots, topic: "Марсоход", appearance, onPhoto: vi.fn(), onBusy: vi.fn(), refresh: vi.fn(), completed: 0 };
const files = jobs.map(() => ({ id: crypto.randomUUID(), mime_type: "image/jpeg", width: 900, height: 900, size_bytes: 3 }));
const signal = new AbortController().signal;

beforeEach(() => {
  vi.mocked(loadImageModelCatalog).mockResolvedValue({ items: [model] });
  vi.mocked(prepareSlideImage).mockResolvedValue("picture");
  vi.mocked(webBrowserMutation).mockImplementation(async (path, init) => {
    if (path.endsWith("/prepare")) {
      const index = slots.findIndex(slot => slot.key === new Headers(init.headers).get("X-Idempotency-Key"));
      expect(JSON.parse(String(init.body))).toEqual(plan.requests[index].intent);
      return Response.json({ job: { ...jobs[index], status: "prepared" }, balance: 100, can_afford: true }, { status: 201 });
    }
    const job = jobs.find(j => path === "/web/v1/image-jobs/" + j.id + "/activate");
    return Response.json({ job });
  });
  vi.mocked(webBrowserFetch).mockImplementation(async path => {
    const index = jobs.findIndex(j => path === "/web/v1/image-jobs/" + j.id + "/result");
    if (index >= 0) return Response.json({ job_id: jobs[index].id, artifacts: [files[index]], status: "succeeded" });
    if (!files.some(f => path === "/web/v1/image-artifacts/" + f.id)) throw new Error("Unbound image");
    return new Response("jpg", { headers: { "Content-Type": "image/jpeg" } });
  });
});
afterEach(() => { cleanup(); vi.resetAllMocks(); });

it("binds the topic, distinct shots, style, frame and exact catalogue cost to each request", () => {
  expect(new Set(plan.requests.map(r => r.intent.prompt)).size).toBe(5);
  expect(plan.requests[0].intent.prompt).toContain("Марсоход");
  expect(plan.requests[1].intent.prompt).toContain("графит");
  expect(plan.requests.map(r => r.cost)).toEqual([6, 4, 6, 6, 6]);
  expect(plan.cost).toBe(28);
  expect(planArt({ ...model, max_prompt_bytes: 2 }, slides, slots, "Марсоход", appearance)).toBeUndefined();
  expect(planArt(model, slides, slots.map(() => slots[0]), "Марсоход", appearance)).toBeUndefined();
});

async function review() {
  fireEvent.click(await screen.findByRole("button", { name: /Проверить промпт/ }));
  return screen.getByRole("textbox", { name: "Промпт для изображения" });
}

it("offers the admitted models, prices the selected one and never silently substitutes Banana 2", async () => {
  const featured = [
    { ...model, id: "nano_banana_2", name: "Nano Banana 2" },
    { ...model, id: "nano_banana_3", name: "Nano Banana 3", price_by_variant: { "1K:16:9": 20, "1K:1:1": 20 } },
    { ...model, id: "nano_banana_pro", name: "Nano Banana Pro" },
    { ...model, id: "gpt_image_2", name: "GPT Image 2" },
  ];
  vi.mocked(loadImageModelCatalog).mockResolvedValueOnce({ items: featured });
  render(<StoryArt {...props} />);
  expect(await screen.findByRole("button", { name: "GPT Image 2" })).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(screen.getByRole("button", { name: "Nano Banana Pro" }));
  expect(screen.getByRole("button", { name: "Nano Banana Pro" })).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(screen.getByRole("button", { name: "Nano Banana 3" }));
  await review();
  expect(screen.getByRole("dialog")).toHaveTextContent("Nano Banana 3");
  expect(screen.getByRole("button", { name: /Создать серию/ })).toHaveAccessibleName(/100/);
  expect(screen.getByRole("button", { name: /Создать кадр 1/ })).toHaveAccessibleName(/20/);
  fireEvent.click(screen.getByRole("button", { name: "Отмена" }));
  expect(webBrowserMutation).not.toHaveBeenCalled();
  cleanup();
  vi.mocked(loadImageModelCatalog).mockResolvedValueOnce({ items: [featured[0]] });
  render(<StoryArt {...props} />);
  expect(await screen.findByRole("combobox")).toHaveValue("nano_banana_2");
  expect(screen.queryByRole("button", { name: "Nano Banana 3" })).toBeNull();
});

it.each(["gpt_image_2", "nano_banana_pro", "nano_banana_3"])("sends the selected %s only after the current frame is confirmed", async modelID => {
  const choices = ["gpt_image_2", "nano_banana_pro", "nano_banana_3"].map(id => ({ ...model, id, name: id }));
  vi.mocked(loadImageModelCatalog).mockResolvedValueOnce({ items: choices });
  vi.mocked(webBrowserMutation).mockResolvedValueOnce(new Response(null, { status: 409 }));
  render(<StoryArt {...props} />);
  fireEvent.click(await screen.findByRole("button", { name: modelID }));
  const shown = await review();
  expect(webBrowserMutation).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: /Создать кадр 1/ }));
  await screen.findByRole("alert");
  expect(webBrowserMutation).toHaveBeenCalledTimes(1);
  const [[url, options]] = vi.mocked(webBrowserMutation).mock.calls;
  expect(url).toBe("/web/v1/image-jobs/prepare");
  expect(JSON.parse(String(options.body))).toMatchObject({ model_id: modelID, prompt: (shown as HTMLTextAreaElement).value });
});

it("requires review of each full prompt before a batch, and invalidates approval after edits", async () => {
  render(<StoryArt {...props} />);
  await review();
  expect(webBrowserMutation).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Отмена" }));
  expect(webBrowserMutation).not.toHaveBeenCalled();
  await review();
  const confirm = screen.getByRole("button", { name: /Создать серию/ });
  for (const request of plan.requests) {
    expect(confirm).toBeDisabled();
    expect(screen.getByRole("textbox")).toHaveValue(request.intent.prompt);
    fireEvent.click(screen.getByRole("button", { name: /Одобрить/ }));
  }
  expect(confirm).toBeEnabled();
  fireEvent.change(screen.getByRole("textbox"), { target: { value: " " } });
  expect(confirm).toBeDisabled();
  expect(screen.getByRole("button", { name: /Создать кадр/ })).toBeDisabled();
  fireEvent.change(screen.getByRole("textbox"), { target: { value: plan.requests[4].intent.prompt } });
  expect(confirm).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: /Одобрить/ }));
  expect(webBrowserMutation).not.toHaveBeenCalled();
  fireEvent.click(confirm);
  fireEvent.click(confirm);
  await waitFor(() => expect(props.onPhoto).toHaveBeenCalledTimes(5));
  expect(props.onPhoto.mock.calls.map(call => call[0]).sort()).toEqual([0,1,2,3,4]);
  expect(webBrowserMutation).toHaveBeenCalledTimes(10);
  expect(prepareSlideImage).toHaveBeenCalledWith(expect.anything(), plan.requests[0].frame, true);
});

it("runs just the reviewed frame with the edited text and skips its slot on the next quote", async () => {
  const { rerender } = render(<StoryArt {...props} currentSlide={1} />);
  expect(await review()).toHaveValue(plan.requests[1].intent.prompt);
  const prompt = "Красный марсоход на закате";
  fireEvent.change(screen.getByRole("textbox"), { target: { value: prompt } });
  const selected = { ...jobs[1], prompt };
  vi.mocked(webBrowserMutation)
    .mockResolvedValueOnce(Response.json({ job: { ...selected, status: "prepared" }, balance: 4, can_afford: true }, { status: 201 }))
    .mockResolvedValueOnce(Response.json({ job: selected }));
  fireEvent.click(screen.getByRole("button", { name: /Создать кадр 2/ }));
  await waitFor(() => expect(props.onPhoto).toHaveBeenCalledTimes(1));
  expect(props.onPhoto.mock.calls[0][0]).toBe(1);
  expect(webBrowserMutation).toHaveBeenCalledTimes(2);
  const init = vi.mocked(webBrowserMutation).mock.calls[0][1];
  expect(new Headers(init.headers).get("X-Idempotency-Key")).toBe(slots[1].key);
  expect(JSON.parse(String(init.body))).toEqual({ ...plan.requests[1].intent, prompt });
  rerender(<StoryArt {...props} completed={1} pictures={{1: "attached"}} />);
  await review();
  expect(screen.queryByRole("button", { name: "Слайд 2" })).toBeNull();
  expect(screen.getByRole("button", { name: /Создать серию/ })).toHaveAccessibleName(/24/);
});

it("shows the actual immutable prompt when resuming an existing preparation", async () => {
  const saved = { ...jobs[0], status: "prepared" as const, prompt: "Сохранённый кадр" };
  render(<StoryArt {...props} slots={[{ ...slots[0], job: saved }, ...slots.slice(1)]} />);
  const field = await review();
  expect(field).toHaveValue(saved.prompt);
  expect(field).toHaveAttribute("readonly");
  expect(webBrowserMutation).not.toHaveBeenCalled();
});

it("restores finished images from account jobs without another activation", async () => {
  render(<StoryArt {...props} slots={slots.map((slot,i) => ({ ...slot, job: jobs[i] }))} />);
  await waitFor(() => expect(props.onPhoto).toHaveBeenCalledTimes(5));
  expect(webBrowserMutation).not.toHaveBeenCalled();
  expect(loadImageModelCatalog).not.toHaveBeenCalled();
});

it("never charges after a price change, insufficient funds or a mismatched model", async () => {
  for (const [balance, patch] of [[100, {cost_estimate: 71}], [8, {}], [100, {model_id:"other"}], [100, {prompt:"changed"}]] as const) {
    vi.mocked(webBrowserMutation).mockResolvedValueOnce(Response.json({
      job: {...jobs[0], status:"prepared", ...patch}, balance, can_afford:true,
    },{status:201}));
    await expect(activateArt(plan.requests[0], plan.cost, signal)).rejects.toThrow();
  }
  expect(webBrowserMutation).toHaveBeenCalledTimes(4);
  expect(vi.mocked(webBrowserMutation).mock.calls.every(([url]) => url.endsWith("/prepare"))).toBe(true);
});

it("refuses other jobs and unavailable or deleted artifacts", async () => {
  for (const [job_id, file] of [[jobs[1].id,files[0]], [jobs[0].id,{ ...files[0], deleted:true }]] as const) {
    vi.mocked(webBrowserFetch).mockResolvedValueOnce(Response.json({job_id,status:"succeeded",artifacts:[file]}));
    await expect(readArt(jobs[0],plan.requests[0].frame,signal)).rejects.toThrow();
  }
  expect(webBrowserFetch).toHaveBeenCalledTimes(2);
  expect(prepareSlideImage).not.toHaveBeenCalled();
});

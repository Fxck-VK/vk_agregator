import { sceneDirection } from "@/i18n/presentation-story";
import { resolveImageResolution } from "@/features/image-generation/image-resolution-options";
import { isTerminalImageJobStatus, nextImageJobPollDelay } from "@/features/image-generation/ImageJobTracker/image-job-polling";
import { imagePrice } from "@/features/models/image-price";
import { webBrowserFetch, webBrowserMutation } from "@/lib/web-api/browser";
import { parseImageJobActivation, parseImageJobPreparation, parseImageJobResult, type ImageJob, type ImageModel } from "@/lib/web-api/contracts";
import type { DeckSlide } from "./deck-content";
import type { DeckAppearance } from "./deck-appearance";
import type { IllustrationSlot } from "./deck-generation";
import { prepareSlideImage, slideImageTypes } from "./slide-image";
import { nearestSlideImageRatio, type SlideImageFrame } from "./slide-image-frame";
import { composition, sceneFrame } from "./story-scene";
import { signatureId } from "./signature-scenes";

type Intent = { prompt: string; model_id: string; image_quality: string; aspect_ratio: string; output_count: 1 };
type Request = { index: number; key: string; frame: SlideImageFrame; cost: number; intent: Intent; existing?: ImageJob };
export type ArtPlan = { model: ImageModel; cost: number; requests: Request[] };
export class ArtFailure extends Error {
  constructor(readonly reason: "balance" | "changed" | "failed" | "unavailable") { super(reason); }
}

export function needsActivation(slot: IllustrationSlot) {
  return !slot.job || slot.job.status === "prepared" || slot.job.status === "awaiting_payment";
}

export function validArtPrompt(model: ImageModel, prompt: string) {
  const chars = [...prompt].length;
  return !!prompt.trim() && chars >= (model.min_prompt_chars ?? 1) && chars <= (model.max_prompt_chars ?? Infinity)
    && new TextEncoder().encode(prompt).length <= (model.max_prompt_bytes ?? Infinity);
}

export function planArt(model: ImageModel, slides: readonly DeckSlide[], slots: IllustrationSlot[], topic: string,
  appearance: DeckAppearance, pictures?: Readonly<Record<number, string>>): ArtPlan | undefined {
  const quality = resolveImageResolution(model.quality_options, "", model.default_quality);
  if (!quality || slots.length !== slides.length || new Set(slots.map(s => s.key)).size !== slots.length) return;
  const requests: Request[] = [];
  let cost = 0;
  for (const [index, slot] of slots.entries()) {
    const slide = slides[index];
    if (slide.image || pictures?.[index] || !needsActivation(slot)) continue;
    const frame = sceneFrame(slide, index, slots.length, appearance);
    const ratio = nearestSlideImageRatio(frame, model);
    const prompt = sceneDirection(topic, slide.visual || slide.title, composition(slide, index, slots.length, appearance),
      signatureId(appearance.template), appearance.template?.cover.accent);
    const approved = slot.job;
    if (approved && (approved.model_id !== model.id || !approved.aspect_ratio || (approved.output_count ?? 1) !== 1)) return;
    if (!ratio || !approved && !validArtPrompt(model, prompt)) return;
    const price = approved?.cost_estimate ?? imagePrice(model, quality, ratio, 1);
    if (!price || price <= 0 || !Number.isSafeInteger(cost + price)) return;
    cost += price;
    requests.push({ index, key: slot.key, frame, cost: price, existing: approved, intent: {
      prompt: approved?.prompt ?? prompt, model_id: model.id, aspect_ratio: approved?.aspect_ratio ?? ratio,
      image_quality: approved?.image_quality ?? quality, output_count: 1,
    } });
  }
  if (requests.length) return { model, requests, cost };
}

function check(job: ImageJob, request: Request, id?: string) {
  const intent = request.intent;
  if (id && job.id !== id || job.prompt !== intent.prompt || job.model_id !== intent.model_id ||
    job.image_quality !== intent.image_quality || job.aspect_ratio !== intent.aspect_ratio ||
    (job.output_count ?? 1) !== 1 || job.cost_estimate !== request.cost) throw new ArtFailure("changed");
}

// Only entered after review of one frame or the entire series. Each preparation
// uses the server-issued slot key; an uncertain activation is never replaced.
export async function activateArt(request: Request, remaining: number, signal: AbortSignal) {
  signal.throwIfAborted();
  let job = request.existing;
  if (!job) {
    const response = await webBrowserMutation("/web/v1/image-jobs/prepare", {
      method: "POST", signal, headers: { "Content-Type": "application/json", "X-Idempotency-Key": request.key },
      body: JSON.stringify(request.intent),
    });
    if (response.status !== 201) throw new ArtFailure(response.status === 409 ? "changed" : "unavailable");
    const prepared = parseImageJobPreparation(await response.json());
    job = prepared.job;
    check(job, request);
    if (!prepared.can_afford || prepared.balance < remaining) throw new ArtFailure("balance");
  } else {
    check(job, request);
  }
  if (!needsActivation({ key: request.key, job })) throw new ArtFailure("changed");
  signal.throwIfAborted();
  const response = await webBrowserMutation(`/web/v1/image-jobs/${job.id}/activate`, { method: "POST", signal });
  if (response.status === 402) throw new ArtFailure("balance");
  if (response.status !== 200) throw new ArtFailure("changed");
  const active = parseImageJobActivation(await response.json()).job;
  check(active, request, job.id);
  return active;
}

async function pause(ms: number, signal: AbortSignal) {
  signal.throwIfAborted();
  await new Promise<void>((resolve, reject) => {
    const cancel = () => { clearTimeout(timer); reject(signal.reason); };
    const timer = setTimeout(() => { signal.removeEventListener("abort", cancel); resolve(); }, ms);
    signal.addEventListener("abort", cancel, { once: true });
  });
}

export async function readArt(job: ImageJob, frame: SlideImageFrame, signal: AbortSignal) {
  const path = `/web/v1/image-jobs/${job.id}` as const;
  let active = job;
  for (let attempt = 0; !isTerminalImageJobStatus(active.status); attempt++) {
    if (attempt > 52 || active.status === "awaiting_payment" || active.status === "prepared") throw new ArtFailure("unavailable");
    await pause(nextImageJobPollDelay(attempt), signal);
    const response = await webBrowserFetch(path, { signal, cache: "no-store" });
    if (response.status !== 200) throw new ArtFailure("unavailable");
    active = parseImageJobActivation(await response.json()).job;
    if (active.id !== job.id) throw new ArtFailure("changed");
  }
  if (active.status !== "succeeded") throw new ArtFailure("failed");
  const response = await webBrowserFetch(`${path}/result`, { signal, cache: "no-store" });
  if (response.status !== 200) throw new ArtFailure("unavailable");
  const result = parseImageJobResult(await response.json());
  const [file] = result.artifacts;
  const limit = 20 * 1024 * 1024;
  if (result.job_id !== job.id || result.artifacts.length !== 1 || file.deleted || file.size_bytes > limit ||
    !slideImageTypes.includes(file.mime_type)) throw new ArtFailure("unavailable");
  const download = await webBrowserFetch(`/web/v1/image-artifacts/${file.id}`, { signal, cache: "no-store", redirect: "error" });
  if (download.status !== 200) throw new ArtFailure("unavailable");
  const blob = await download.blob();
  if (blob.type !== file.mime_type || !blob.size || blob.size > limit) throw new ArtFailure("unavailable");
  signal.throwIfAborted();
  return prepareSlideImage(blob, frame, true);
}

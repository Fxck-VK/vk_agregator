import type { BrowserRequestInit } from "@/lib/web-api/development-transport";
import { previewMp3ArtifactId } from "./audio-download-preview";

const jobPath = "/web/v1/audio-download-jobs";
const supportedHosts = new Set([
  "youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be",
  "soundcloud.com", "www.soundcloud.com", "m.soundcloud.com", "on.soundcloud.com", "soundcloud.app.goo.gl",
]);

function readPreviewLink(body: BrowserRequestInit["body"]) {
  if (typeof body !== "string") return null;
  try {
    const link: unknown = JSON.parse(body)?.url;
    if (typeof link !== "string" || link.length > 2048) return null;
    const parsed = new URL(link);
    if (!supportedHosts.has(parsed.hostname) || !["http:", "https:"].includes(parsed.protocol)) return null;
    return link;
  } catch {
    return null;
  }
}

export function createAudioDownloadSimulator(json: (payload: unknown, status?: number) => Response) {
  const jobs = new Map<string, { link: string; readyAt: number }>();

  function readJob(id: string) {
    const job = jobs.get(id);
    if (!job) return json({ error: "Preview job expired" }, 404);
    return Date.now() >= job.readyAt
      ? json({ id, status: "succeeded", artifact_id: previewMp3ArtifactId, local_preview: true })
      : json({ id, status: "queued", local_preview: true });
  }

  function handle(path: string, method: string, init: BrowserRequestInit) {
    if (method === "GET" && path.startsWith(`${jobPath}/`)) return readJob(path.slice(jobPath.length + 1));
    if (method !== "POST" || path !== jobPath) return undefined;

    const id = new Headers(init.headers).get("X-Idempotency-Key");
    const link = readPreviewLink(init.body);
    if (!id || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id) || !link) {
      return json({ error: "Invalid preview request" }, 400);
    }
    const existing = jobs.get(id);
    if (existing) return existing.link === link ? readJob(id) : json({ error: "Conflicting preview request" }, 409);

    const oldest = jobs.keys().next().value;
    if (jobs.size >= 50 && oldest) jobs.delete(oldest);
    jobs.set(id, { link, readyAt: Date.now() + 6500 });
    return readJob(id);
  }

  return { handle, dispose: () => jobs.clear() };
}

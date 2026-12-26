import "server-only";

import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { parseConversationItem, parseConversationMessageList } from "@/lib/web-api/contracts";
import { isLocalWorkspacePreviewEnabled, localWorkspacePreviewModels } from "@/features/session/local-workspace-preview";
import { previewDeletedArtifactIDs } from "./preview-artifact-deletion.server";
import type { VideoJob, VideoJobResult } from "@/features/files/VideoFiles/video-data";

const directory = join(process.cwd(), ".cache", "local-conversation");
const videoDurations = z.record(z.string().uuid(), z.number().int().positive());

export async function readImportedPreviewConversation() {
  if (!isLocalWorkspacePreviewEnabled()) return null;
  try {
    const snapshot = JSON.parse(await readFile(join(directory, "conversation.json"), "utf8"));
    return {
      conversation: parseConversationItem(snapshot.conversation),
      history: parseConversationMessageList(snapshot.history),
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

export async function readImportedPreviewVideoFiles() {
  const snapshot = await readImportedPreviewConversation();
  if (!snapshot) return [];

  let durations: z.infer<typeof videoDurations>;
  try {
    durations = videoDurations.parse(JSON.parse(await readFile(join(directory, "video-durations.json"), "utf8")));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }

  const modelID = snapshot.conversation.first_model_id;
  if (!modelID) return [];
  const model = localWorkspacePreviewModels.items.find(item => item.id === modelID);
  const messages = [...snapshot.history.items].sort((a, b) => a.seq - b.seq);
  const files: { job: VideoJob; result: VideoJobResult }[] = [];
  let prompt = snapshot.conversation.title;
  for (const message of messages) {
    if (message.role === "user" && message.text.trim()) prompt = message.text;
    for (const video of message.videos ?? []) {
      const duration = durations[video.id];
      if (video.deleted || video.mime_type !== "video/mp4" || !duration) continue;

      const file = await stat(join(directory, `${video.id}.mp4`)).catch(error => {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
        throw error;
      });
      if (!file?.isFile() || !file.size) continue;

      const job: VideoJob = {
        id: video.id,
        model_id: modelID,
        model_name: model?.name ?? modelID,
        prompt,
        duration_sec: Math.max(1, Math.round(duration / 1000)),
        resolution: video.height ? `${video.height}p` : "auto",
        aspect_ratio: video.width * 9 === video.height * 16 && video.width > 0 ? "16:9" : "auto",
        cost_estimate: 0,
        status: "succeeded",
        created_at: message.created_at,
        updated_at: message.created_at,
      };
      files.push({
        job,
        result: {
          job_id: job.id,
          status: "succeeded",
          artifacts: [{ ...video, duration_ms: duration, size_bytes: file.size }],
        },
      });
    }
  }
  return files.reverse();
}

export async function importedPreviewVideo(request: Request, id: string): Promise<Response | null> {
  const snapshot = await readImportedPreviewConversation();
  const video = snapshot?.history.items.flatMap(message => message.videos ?? []).find(item => item.id === id);
  if (!video || video.deleted || video.mime_type !== "video/mp4" || (await previewDeletedArtifactIDs()).includes(id)) return null;

  const bytes = new Uint8Array(await readFile(join(directory, `${video.id}.mp4`)));
  const headers = new Headers({ "Cache-Control": "no-store", "Content-Type": video.mime_type, "Accept-Ranges": "bytes" });
  const range = request.headers.get("Range");
  if (!range) {
    headers.set("Content-Length", String(bytes.length));
    return new Response(request.method === "HEAD" ? null : bytes, { headers });
  }

  const match = /^bytes=(\d*)-(\d*)$/.exec(range);
  const start = match?.[1] ? Number(match[1]) : Math.max(0, bytes.length - Number(match?.[2]));
  const end = match?.[1] && match[2] ? Math.min(Number(match[2]), bytes.length - 1) : bytes.length - 1;
  if (!match || (!match[1] && !match[2]) || !Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end) {
    headers.set("Content-Range", `bytes */${bytes.length}`);
    return new Response(null, { status: 416, headers });
  }
  headers.set("Content-Range", `bytes ${start}-${end}/${bytes.length}`);
  headers.set("Content-Length", String(end - start + 1));
  return new Response(request.method === "HEAD" ? null : bytes.subarray(start, end + 1), { status: 206, headers });
}

import "server-only";

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parseConversationItem, parseConversationMessageList } from "@/lib/web-api/contracts";
import { isLocalWorkspacePreviewEnabled } from "@/features/session/local-workspace-preview";

const directory = join(process.cwd(), ".cache", "local-conversation");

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

export async function importedPreviewVideo(request: Request, id: string): Promise<Response | null> {
  const snapshot = await readImportedPreviewConversation();
  const video = snapshot?.history.items.flatMap(message => message.videos ?? []).find(item => item.id === id);
  if (!video || video.deleted || video.mime_type !== "video/mp4") return null;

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

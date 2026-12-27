import { readFile } from "node:fs/promises";
import { join } from "node:path";

import {
  isLocalWorkspacePreviewEnabled,
  localWorkspacePreviewConversations,
  localWorkspacePreviewModels,
  localWorkspacePreviewConversationMessages,
  localWorkspacePreviewImageArtifactPaths,
  localWorkspacePreviewImageJobResults,
  localWorkspacePreviewImageJobs,
  localWorkspacePreviewPaymentProducts,
} from "../../../../features/session/local-workspace-preview";
import { getWebApiInternalOrigin } from "../../../../lib/web-api/internal-origin";
import { proxyWebApiRequest } from "../../../../lib/web-api/proxy";
import { previewAuthMethods } from "@/lib/auth/methods";
import { localWorkspacePreviewProfile } from "@/features/session/local-workspace-preview";
import { markPreviewArtifactDeleted, previewDeletedArtifactIDs, previewWithTombstones } from "@/features/local-development/preview-artifact-deletion.server";
import { decodePreviewImageID } from "@/features/local-development/preview-image";
import { previewMp3ArtifactId } from "@/features/local-development/audio-download-preview";
import { releaseStateForRequest } from "@/features/release/server";
import { featureEnabled, filterReleaseCatalog } from "@/features/release/policy";
import { projectChatModelCatalog, projectImageModelCatalog, projectVideoModelCatalog } from "@/features/models/model-catalog-contract";

export const runtime = "nodejs";

async function handle(request: Request): Promise<Response> {
  const url = new URL(request.url);
  if (request.method === "GET" && url.searchParams.get("preview") === "1" && /^\/web\/v1\/image-artifacts\/[0-9a-f-]{36}$/i.test(url.pathname)) {
    if (!isLocalWorkspacePreviewEnabled()) {
      const thumbnail = await handleSource(request);
      if (thumbnail.status !== 503) return thumbnail;
      // Preserve the existing image UX during backend conversion/storage outages.
      // The fallback original still passes the full owner/moderation checks.
      await thumbnail.body?.cancel().catch(() => undefined);
    }
    // Reuse normal authorization. The browser cannot supply an upstream URL.
    url.search = "";
    const headers = new Headers(request.headers);
    headers.delete("Range"); headers.delete("If-Range");
    const source = await handleSource(new Request(url, { headers, signal: request.signal }));
    const { imagePreviewResponse } = await import("@/features/files/image-preview.server");
    return imagePreviewResponse(source, request.signal);
  }
  return handleSource(request);
}

async function handleSource(request: Request): Promise<Response> {
  const requestURL = new URL(request.url);
  const release = releaseStateForRequest(request.headers);
  if (!["GET", "HEAD", "OPTIONS"].includes(request.method)) {
    const music = /^\/web\/v1\/music(?:-|\/)/.test(requestURL.pathname), speech = /^\/web\/v1\/speech(?:-|\/)/.test(requestURL.pathname);
    if (music && !featureEnabled("music", release.view) || speech && !featureEnabled("transcription", release.view) && !featureEnabled("tts", release.view)) return previewJsonError(404);
  }
  const rawPath = `${requestURL.pathname}${requestURL.search}`;
  if (isLocalWorkspacePreviewEnabled() && request.method === "DELETE") {
    const match = requestURL.pathname.match(/^\/web\/v1\/artifacts\/([a-f0-9-]{36})$/i);
    if (match) {
      if (request.headers.get("Origin") !== requestURL.origin) return previewJsonError(403);
      const id = match[1];
      if (!localWorkspacePreviewImageArtifactPaths[id] && !decodePreviewImageID(id)) {
        const { readImportedPreviewVideoFiles } = await import("@/features/local-development/imported-conversation.server");
        if (!(await readImportedPreviewVideoFiles()).some(({ job }) => job.id === id)) return previewJsonError(404);
      }
      await markPreviewArtifactDeleted(id);
      return new Response(null, { status: 202, headers: { "Cache-Control": "no-store" } });
    }
  }
  if (isLocalWorkspacePreviewEnabled() && !["GET", "HEAD", "OPTIONS"].includes(request.method)) {
    return Response.json({ error: "Local preview does not forward writes to a backend" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  if (isLocalWorkspacePreviewEnabled() && requestURL.pathname.startsWith("/web/v1/payments/")) {
    return Response.json({ error: "Payments require a real authenticated backend" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  if (isLocalWorkspacePreviewEnabled() && (request.method === "GET" || request.method === "HEAD")) {
    if (requestURL.pathname === `/web/v1/audio-download-artifacts/${previewMp3ArtifactId}`) {
      const fixture = await readFile(join(process.cwd(), "src/features/local-development/fixtures/audio-download-preview.mp3"));
      return new Response(request.method === "HEAD" ? null : new Uint8Array(fixture), {
        headers: {
          "Cache-Control": "no-store",
          "Content-Type": "audio/mpeg",
          "Content-Length": String(fixture.length),
          "Content-Disposition": 'attachment; filename="epifera-demo.mp3"',
        },
      });
    }
    const videoID = requestURL.pathname.match(/^\/web\/v1\/video-artifacts\/([a-f0-9-]{36})$/i)?.[1];
    if (videoID) {
      const { importedPreviewVideo } = await import("@/features/local-development/imported-conversation.server");
      return await importedPreviewVideo(request, videoID) ?? previewJsonError(404);
    }
    const conversationID = requestURL.pathname.match(/^\/web\/v1\/conversations\/([^/]+)\/messages$/)?.[1];
    if (request.method === "GET" && (conversationID || requestURL.pathname === "/web/v1/conversations")) {
      const { readImportedPreviewConversation } = await import("@/features/local-development/imported-conversation.server");
      const imported = await readImportedPreviewConversation();
      if (imported && conversationID === imported.conversation.id) return previewJson(imported.history);
      if (imported && !conversationID) return previewJson({ items: [imported.conversation, ...localWorkspacePreviewConversations] });
    }
  }
  if (isLocalWorkspacePreviewEnabled() && request.method === "GET") {
    if (requestURL.pathname === "/web/v1/presentations") return previewJson({ items: [] });
    if (requestURL.pathname === "/web/v1/billing/history") return previewJson({ items: [], next_cursor: null });
    if (requestURL.pathname === "/web/v1/conversations") return previewJson({ items: localWorkspacePreviewConversations });
    if (requestURL.pathname === "/web/v1/auth/methods") return previewJson(previewAuthMethods);
    if (requestURL.pathname === "/web/v1/account/sessions") return previewJson({ items: [{ id: "31000000-0000-4000-8000-000000000001", account_id: localWorkspacePreviewProfile.account_id, created_at: "2026-10-01T12:00:00Z", updated_at: "2026-10-01T12:00:00Z", expires_at: "2026-10-31T12:00:00Z", revoked: false, current: true }] });
    if (requestURL.pathname === "/web/v1/payment-products") return previewJson(localWorkspacePreviewPaymentProducts);
    if (requestURL.pathname === "/web/v1/subscription") return previewJson({ subscription: null, balances: [], checkout_available: false, recurring_available: false });
    const models = filterReleaseCatalog(localWorkspacePreviewModels, release.view);
    if (rawPath === "/web/v1/models") return previewJson(models);
    if (rawPath === "/web/v1/video-models") return previewJson(projectVideoModelCatalog(models));
    if (rawPath === "/web/v1/chat-models") {
      return previewJson(projectChatModelCatalog(models));
    }
    if (rawPath === "/web/v1/image-models") {
      return previewJson(projectImageModelCatalog(models));
    }
    if (requestURL.pathname === "/web/v1/image-jobs") {
      return previewJson(localWorkspacePreviewImageJobs);
    }
    const videoResultID = requestURL.pathname.match(/^\/web\/v1\/video-jobs\/([a-f0-9-]{36})\/result$/i)?.[1];
    if (requestURL.pathname === "/web/v1/video-jobs" || videoResultID) {
      const { readImportedPreviewVideoFiles } = await import("@/features/local-development/imported-conversation.server");
      const files = await readImportedPreviewVideoFiles();
      if (!videoResultID) return previewJson({ items: files.map(({ job }) => job), has_more: false, next_cursor: null });
      const file = files.find(({ job }) => job.id === videoResultID);
      return file ? previewJson(file.result) : previewJsonError(404);
    }
    if (requestURL.pathname === "/web/v1/music-jobs") {
      return previewJson({ items: [], has_more: false, next_cursor: null });
    }

    const conversationMessagesMatch = requestURL.pathname.match(
      /^\/web\/v1\/conversations\/([^/]+)\/messages$/,
    );
    const conversationMessages = conversationMessagesMatch === null
      ? undefined
      : localWorkspacePreviewConversationMessages[conversationMessagesMatch[1]];
    if (conversationMessages !== undefined) {
      return previewJson(conversationMessages);
    }

    const resultMatch = requestURL.pathname.match(/^\/web\/v1\/image-jobs\/([^/]+)\/result$/);
    const result = resultMatch === null ? undefined : localWorkspacePreviewImageJobResults[resultMatch[1]];
    if (result !== undefined) {
      return previewJson(result);
    }

    const artifactMatch = requestURL.pathname.match(/^\/web\/v1\/image-artifacts\/([^/]+)$/);
    if (artifactMatch && (await previewDeletedArtifactIDs()).includes(artifactMatch[1])) return previewJsonError(404);
    if (artifactMatch?.[1].startsWith("f1000000-")) {
      const { previewImageResponse } = await import("@/features/local-development/preview-image.server");
      return await previewImageResponse(artifactMatch[1]) ?? Response.json({ error: "Invalid preview image" }, { status: 404 });
    }
    const artifactPath = artifactMatch === null ? undefined : localWorkspacePreviewImageArtifactPaths[artifactMatch[1]];
    if (artifactPath !== undefined) {
      const artifact = await readFile(join(process.cwd(), "public", artifactPath.slice(1)));
      return new Response(new Uint8Array(artifact), {
        headers: {
          "Cache-Control": "no-store",
          "Content-Type": artifactPath.endsWith(".webp") ? "image/webp" : "image/png",
        },
      });
    }
  }
  if (isLocalWorkspacePreviewEnabled()) {
    return Response.json({ error: "This endpoint is not available in local preview" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  return proxyWebApiRequest(request, rawPath, getWebApiInternalOrigin());
}

function previewJsonError(status: number) { return Response.json({ error: "Preview file unavailable" }, { status, headers: { "Cache-Control": "no-store" } }); }
async function previewJson(payload: unknown): Promise<Response> {
  return Response.json(await previewWithTombstones(payload), {
    headers: { "Cache-Control": "no-store" },
  });
}

export {
  handle as DELETE,
  handle as GET,
  handle as HEAD,
  handle as OPTIONS,
  handle as PATCH,
  handle as POST,
  handle as PUT,
};

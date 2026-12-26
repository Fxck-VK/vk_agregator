"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import { MediaState, SkeletonGrid, StateNotice } from "@/components/ui/AsyncState/AsyncState";
import { Button } from "@/components/ui/Button/Button";
import { MasonryGrid } from "@/components/ui/MasonryGrid/MasonryGrid";
import { useOptionalWorkspaceDataCache } from "@/features/workspace/WorkspaceDataCache/WorkspaceDataCache";
import { useDictionary, useMessages } from "@/i18n/LocaleProvider";

import type { Dictionary } from "@/i18n/dictionary";
import type { Translator } from "@/i18n/messages";

import fileCardStyles from "../FileCard/FileCard.module.css";
import { ArtifactDeleteButton } from "../ArtifactDeleteButton";
import { useArtifactDeletion } from "../artifact-deletion";
import styles from "./VideoFiles.module.css";
import { VideoFilePreviewButton, VideoFilePreviewDialog, type VideoPreviewItem } from "./VideoFilePreview";
import {
  createVideoFilePreviewQueue,
  fetchVideoFilesPage,
  type VideoJob,
  type VideoJobList,
  type VideoJobResult,
} from "./video-data";

type ResultState = "idle" | "loading" | "error";
type PageState = "idle" | "loading" | "ready" | "error";

type VideoFilesProps = {
  visible: boolean;
  renderGrid?: (videoCards: readonly ReactNode[]) => ReactNode;
  showEmpty?: boolean;
  onHasFilesChange?: (hasFiles: boolean) => void;
};

export function VideoFiles({ showEmpty = true, visible, onHasFilesChange, renderGrid }: Readonly<VideoFilesProps>) {
  const { deletedIDs } = useArtifactDeletion();
  const t = useDictionary();
  const msg = useMessages();
  const cache = useOptionalWorkspaceDataCache();
  const [cachedFirstPage] = useState(() => cache?.getVideoFilesFirstPage());
  const [jobs, setJobs] = useState<VideoJob[]>(cachedFirstPage?.items ?? []);
  const [nextCursor, setNextCursor] = useState<string | null>(cachedFirstPage?.next_cursor ?? null);
  const [hasLoaded, setHasLoaded] = useState(cachedFirstPage !== undefined);
  const [pageState, setPageState] = useState<PageState>(cachedFirstPage === undefined ? "idle" : "ready");
  const [loadMoreState, setLoadMoreState] = useState<ResultState>("idle");
  const [results, setResults] = useState<Record<string, VideoJobResult>>(() => cache?.getVideoResults() ?? {});
  const [resultStates, setResultStates] = useState<Record<string, ResultState>>({});
  const [preview, setPreview] = useState<{ id: string; trigger: HTMLButtonElement } | null>(null);
  const mounted = useRef(false);
  const initialRequestStarted = useRef(false);
  const listRequestID = useRef(0);
  const listRequest = useRef<AbortController | null>(null);
  const queue = useRef<ReturnType<typeof createVideoFilePreviewQueue> | null>(null);

  useEffect(() => {
    mounted.current = true;
    queue.current = createVideoFilePreviewQueue({
      onStart: (job) => setResultStates((current) => ({ ...current, [job.id]: "loading" })),
      onFailure: (job) => setResultStates((current) => ({ ...current, [job.id]: "error" })),
      onSuccess: (job, result) => {
        cache?.setVideoResult(result);
        setResults((current) => ({ ...current, [job.id]: result }));
        setResultStates((current) => ({ ...current, [job.id]: "idle" }));
      },
    });

    return () => {
      mounted.current = false;
      listRequest.current?.abort();
      listRequest.current = null;
      listRequestID.current += 1;
      initialRequestStarted.current = false;
      queue.current?.dispose();
      queue.current = null;
    };
  }, [cache]);

  const loadFirstPage = useCallback(async () => {
    const requestID = listRequestID.current + 1;
    listRequestID.current = requestID;
    listRequest.current?.abort();
    const request = new AbortController();
    listRequest.current = request;
    setPageState("loading");
    setLoadMoreState("idle");
    try {
      const page = await fetchVideoFilesPage(undefined, request.signal);
      if (!mounted.current || request.signal.aborted || requestID !== listRequestID.current) {
        return;
      }
      applyFirstPage(page, setJobs, setNextCursor);
      cache?.setVideoFilesFirstPage(page);
      setHasLoaded(true);
      setPageState("ready");
    } catch {
      if (!mounted.current || request.signal.aborted || requestID !== listRequestID.current) {
        return;
      }
      setPageState("error");
    } finally {
      if (listRequest.current === request) listRequest.current = null;
    }
  }, [cache]);

  const loadMore = useCallback(async () => {
    if (nextCursor === null || loadMoreState === "loading" || pageState === "loading") {
      return;
    }
    const cursor = nextCursor;
    const requestID = listRequestID.current + 1;
    listRequestID.current = requestID;
    listRequest.current?.abort();
    const request = new AbortController();
    listRequest.current = request;
    setLoadMoreState("loading");
    try {
      const page = await fetchVideoFilesPage(cursor, request.signal);
      if (!mounted.current || request.signal.aborted || requestID !== listRequestID.current) {
        return;
      }
      setJobs((current) => appendDistinctVideoJobs(current, page.items));
      setNextCursor(page.next_cursor);
      setLoadMoreState("idle");
    } catch {
      if (!mounted.current || request.signal.aborted || requestID !== listRequestID.current) {
        return;
      }
      setLoadMoreState("error");
    } finally {
      if (listRequest.current === request) listRequest.current = null;
    }
  }, [loadMoreState, nextCursor, pageState]);

  useEffect(() => {
    if (!visible || initialRequestStarted.current) {
      return;
    }

    initialRequestStarted.current = true;
    void loadFirstPage();
  }, [loadFirstPage, visible]);

  useEffect(() => {
    if (!visible || queue.current === null) {
      return;
    }

    for (const job of jobs) {
      if (job.status !== "succeeded" || results[job.id] !== undefined || (resultStates[job.id] ?? "idle") !== "idle") {
        continue;
      }
      queue.current.enqueue(job);
    }
  }, [jobs, resultStates, results, visible]);

  const requestResult = useCallback((job: VideoJob) => {
    setResultStates((current) => ({ ...current, [job.id]: "idle" }));
    queue.current?.enqueue(job);
  }, []);

  useEffect(() => {
    if (hasLoaded) onHasFilesChange?.(jobs.some(job => !results[job.id] || results[job.id].artifacts.some(artifact => !artifact.deleted && !deletedIDs.includes(artifact.id))));
  }, [hasLoaded, jobs, results, deletedIDs, onHasFilesChange]);

  if (!visible) {
    if (preview) setPreview(null);
    return null;
  }

  const initialLoading = pageState === "loading" && !hasLoaded;
  const cards = jobs.map(job => {
    const result = results[job.id];
    const videos = result?.artifacts.filter(artifact => !artifact.deleted && !deletedIDs.includes(artifact.id)).map((artifact): VideoPreviewItem => ({
      id: artifact.id,
      width: artifact.width,
      height: artifact.height,
      title: job.prompt,
      prompt: job.prompt,
      model: { id: job.model_id, name: job.model_name },
      details: videoJobDetails(job, msg),
      aspectRatio: job.aspect_ratio,
    }));
    return { job, videos };
  }).filter(({ videos }) => videos?.length !== 0);
  const previewItems = cards.flatMap(({ videos }) => videos ?? []);
  const previewIndex = previewItems.findIndex(item => item.id === preview?.id);
  const empty = hasLoaded && cards.length === 0;
  const cardItems = cards.map(({ job, videos }) => (
    <li key={`video-${job.id}`}>
      <VideoFileCard
        job={job}
        onOpenPreview={(id, trigger) => setPreview({ id, trigger })}
        onRequestResult={requestResult}
        resultState={resultStates[job.id] ?? "idle"}
        videos={videos}
      />
    </li>
  ));

  return (
    <section aria-busy={pageState === "loading" || loadMoreState === "loading" || undefined} aria-label={renderGrid ? undefined : t.files.categories.video} className={styles.root}>
      {initialLoading ? <SkeletonGrid count={6} label={t.files.loading} /> : null}
      {pageState === "error" ? (
        <StateNotice action={{ label: t.files.retry, onClick: () => void loadFirstPage() }} kind="error">
          {t.files.loadFailure}
        </StateNotice>
      ) : null}
      {empty && showEmpty ? (
        <StateNotice kind="empty">
          {t.files.emptyVideoDescription}
        </StateNotice>
      ) : null}

      {renderGrid ? renderGrid(cardItems) : cards.length > 0 ? <MasonryGrid>{cardItems}</MasonryGrid> : null}

      {loadMoreState === "error" ? (
        <StateNotice action={{ label: t.files.retry, onClick: () => void loadMore() }} kind="error">
          {t.files.loadFailure}
        </StateNotice>
      ) : null}
      {nextCursor !== null ? (
        <div className={styles.footer}>
          <Button disabled={loadMoreState === "loading" || pageState === "loading"} onClick={() => void loadMore()} variant="outline">
            {loadMoreState === "loading" ? t.files.loadingMore : t.files.loadMore}
          </Button>
        </div>
      ) : null}
      {preview && previewIndex >= 0 ? (
        <VideoFilePreviewDialog
          items={previewItems}
          onClose={() => setPreview(null)}
          onSelect={index => setPreview({ ...preview, id: previewItems[index].id })}
          returnFocusTo={preview.trigger}
          selectedIndex={previewIndex}
        />
      ) : null}
    </section>
  );
}

function VideoFileCard({ job, onOpenPreview, onRequestResult, resultState, videos }: Readonly<{
  job: VideoJob;
  onOpenPreview: (id: string, trigger: HTMLButtonElement) => void;
  onRequestResult: (job: VideoJob) => void;
  resultState: ResultState;
  videos?: VideoPreviewItem[];
}>) {
  const t = useDictionary();

  if (videos) {
    return (
      <article aria-label={job.prompt} className={`${fileCardStyles.card} ${fileCardStyles.mediaCard}`}>
        {videos.map(item => (
          <div className={fileCardStyles.mediaItem} key={item.id}>
            <ArtifactDeleteButton artifactID={item.id} className={fileCardStyles.deleteControl} />
            <VideoFilePreviewButton item={item} onOpen={event => onOpenPreview(item.id, event.currentTarget)} />
          </div>
        ))}
      </article>
    );
  }

  if (job.status === "succeeded") {
    return (
      <article aria-label={job.prompt} className={fileCardStyles.card}>
        <div className={fileCardStyles.pendingMedia} style={videoAspectRatio(job)}>
          <MediaState
            label={resultState === "error" ? t.files.previewFailure : t.files.previewLoading}
            retry={resultState === "error" ? { label: t.files.previewRetry, onClick: () => onRequestResult(job) } : undefined}
            state={resultState === "error" ? "error" : "loading"}
          />
        </div>
        <span className={fileCardStyles.accessibleMetadata}>{job.prompt}</span>
      </article>
    );
  }

  return (
    <article aria-label={job.prompt} className={fileCardStyles.card}>
      <StateNotice kind="info">
        {t.files.noReadyArtifact}
      </StateNotice>
      <VideoJobMetadata job={job} />
    </article>
  );
}

function VideoJobMetadata({ job }: Readonly<{ job: VideoJob }>) {
  const msg = useMessages();
  const t = useDictionary();

  return (
    <div className={styles.meta}>
      <p className={fileCardStyles.status}>{statusLabel(job.status, t)}</p>
      <h2>{job.prompt}</h2>
      <p>{job.model_name} · {videoJobDetails(job, msg)}</p>
    </div>
  );
}

function videoJobDetails(job: VideoJob, msg: Translator) {
  const duration = msg("generationOptions.valueS", { value1: job.duration_sec });
  return job.aspect_ratio === "auto"
    ? `${job.resolution} · ${duration}`
    : `${job.resolution} · ${duration} · ${job.aspect_ratio}`;
}

function applyFirstPage(page: VideoJobList, setJobs: (jobs: VideoJob[]) => void, setNextCursor: (cursor: string | null) => void) {
  setJobs(page.items);
  setNextCursor(page.next_cursor);
}

function appendDistinctVideoJobs(current: VideoJob[], next: VideoJob[]): VideoJob[] {
  const seen = new Set(current.map((job) => job.id));
  return [...current, ...next.filter((job) => !seen.has(job.id))];
}

function videoAspectRatio(job: VideoJob) {
  const [width, height] = job.aspect_ratio.split(":").map(Number);
  if (width > 0 && height > 0) {
    return { aspectRatio: `${width} / ${height}` };
  }
  return undefined;
}

function statusLabel(status: VideoJob["status"], t: Dictionary): string {
  if (status === "succeeded") {
    return t.files.statusReady;
  }
  if (status === "awaiting_payment") {
    return t.files.statusInsufficientTokens;
  }
  if (status === "expired") {
    return t.files.statusRequestNotSent;
  }
  if (["rejected", "failed_terminal", "cancelled", "refunded"].includes(status)) {
    return t.files.statusAttention;
  }
  return t.files.statusInProgress;
}

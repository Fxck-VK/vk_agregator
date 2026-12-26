"use client";

import { type FormEvent, useEffect, useRef, useState, useSyncExternalStore } from "react";

import { ChatSubmitButton } from "@/components/chat/ChatSubmitButton/ChatSubmitButton";
import { AssetIcon } from "@/components/icons/AssetIcon";
import { WorkspaceStartScreen } from "@/components/layout/WorkspaceStartScreen/WorkspaceStartScreen";
import { StateNotice } from "@/components/ui/AsyncState/AsyncState";
import { Button } from "@/components/ui/Button/Button";
import buttonStyles from "@/components/ui/Button/Button.module.css";
import { InputSurface } from "@/components/ui/InputSurface/InputSurface";
import { useMessages } from "@/i18n/LocaleProvider";
import type { MessageKey } from "@/i18n/messages";
import { startGenerationPolling } from "@/lib/generation-polling";

import {
  audioDownloadJobId,
  AudioDownloadRequestError,
  loadAudioDownload,
  submitAudioDownload,
  type AudioDownloadJob,
} from "./audio-download-api";
import styles from "./AudioDownloadWorkspace.module.css";

const lastJobKey = "epifera.audio-download.last-job.v1";
const terminalFailures = new Set(["failed_terminal", "cancelled", "expired", "refunded", "rejected"]);
const subscribeToLastJob = () => () => undefined;
const noLastJob = () => null;

function readLastJob(): string | null {
  try {
    return sessionStorage.getItem(lastJobKey);
  } catch {
    return null;
  }
}

function parseLastJob(value: string | null): { id: string; startedAt?: number } | null {
  if (!value) return null;
  const legacy = audioDownloadJobId.safeParse(value);
  if (legacy.success) return { id: legacy.data };
  try {
    const saved = JSON.parse(value);
    const id = audioDownloadJobId.safeParse(saved?.id);
    if (!id.success) return null;
    return { id: id.data, startedAt: Number.isSafeInteger(saved.startedAt) && saved.startedAt > 0 ? saved.startedAt : undefined };
  } catch {
    return null;
  }
}

function rememberJob(id: string | null, startedAt?: number) {
  try {
    if (id === null) sessionStorage.removeItem(lastJobKey);
    else sessionStorage.setItem(lastJobKey, JSON.stringify({ id, startedAt }));
  } catch {
    // Polling still works when browser storage is unavailable.
  }
}

function submitError(cause: unknown): MessageKey {
  if (!(cause instanceof AudioDownloadRequestError)) return "audioDownload.submitError";
  switch (cause.status) {
    case 400: return "audioDownload.invalidLink";
    case 401:
    case 403: return "audioDownload.signInError";
    case 429: return "audioDownload.tooManyRequests";
    case 503: return "audioDownload.unavailable";
    default: return "audioDownload.submitError";
  }
}

function jobErrorLabel(job: AudioDownloadJob): MessageKey | null {
  if (job.status === "succeeded" && !job.artifact_id) return "audioDownload.notFound";
  if (!terminalFailures.has(job.status)) return null;
  switch (job.error_code) {
    case "download_unavailable": return "audioDownload.unavailable";
    case "download_too_large": return "audioDownload.limitExceeded";
    case "download_timeout": return "audioDownload.conversionTimeout";
    case "content_rejected": return "audioDownload.contentRejected";
    default: return "audioDownload.downloadError";
  }
}

function AudioDownloadProgress({ startedAt }: { startedAt?: number }) {
  const msg = useMessages();
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const start = startedAt ?? Date.now();
    const update = () => setElapsed(Math.max(0, Math.floor((Date.now() - start) / 1000)));
    const interval = window.setInterval(update, 1000);
    const initial = window.setTimeout(update, 0);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearInterval(interval);
      window.clearTimeout(initial);
      document.removeEventListener("visibilitychange", update);
    };
  }, [startedAt]);

  const time = `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, "0")}`;
  return (
    <div className={styles.progress}>
      <div className={styles.progressHeader}>
        <span role="status">{msg("audioDownload.processing")}</span>
        <span className={styles.timer} role="timer" aria-label={msg("audioDownload.elapsed")}>{time}</span>
      </div>
      <div className={styles.progressLine} aria-hidden="true" />
    </div>
  );
}

export function AudioDownloadWorkspace() {
  const msg = useMessages();
  const savedJob = parseLastJob(useSyncExternalStore(subscribeToLastJob, readLastJob, noLastJob));
  const [url, setURL] = useState("");
  const [job, setJob] = useState<AudioDownloadJob | null>(null);
  const [busy, setBusy] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);
  const [startedAt, setStartedAt] = useState<number>();
  const pending = useRef<{ url: string; key: string } | null>(null);
  const submitting = useRef(false);
  const jobFailed = job !== null && terminalFailures.has(job.status);
  const succeeded = job?.status === "succeeded";
  const activeJobId = jobFailed || succeeded ? null : job?.id ?? savedJob?.id;
  const readyArtifact = succeeded ? job.artifact_id : undefined;
  const inputDisabled = busy || Boolean(activeJobId);

  useEffect(() => {
    if (!activeJobId || timedOut) return;
    const polling = startGenerationPolling({
      delayMs: 2500,
      pauseWhenHidden: true,
      timeoutMs: 180_000,
      onExhausted: () => setTimedOut(true),
      poll: async signal => {
        try {
          const latest = await loadAudioDownload(activeJobId, signal);
          if (signal.aborted) return false;
          setJob(latest);
          if (jobErrorLabel(latest)) {
            rememberJob(null);
            return false;
          }
          return latest.status !== "succeeded";
        } catch (cause) {
          if (signal.aborted) return false;
          if (cause instanceof AudioDownloadRequestError && [401, 403, 404].includes(cause.status)) {
            rememberJob(null);
            setJob({ id: activeJobId, status: "expired" });
            setError(cause.status === 404 ? "audioDownload.notFound" : "audioDownload.signInError");
            return false;
          }
          return true;
        }
      },
    });
    return polling.stop;
  }, [activeJobId, timedOut]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedURL = url.trim();
    if (!trimmedURL || submitting.current || activeJobId) return;
    const requestStartedAt = Date.now();
    submitting.current = true;
    setStartedAt(requestStartedAt);
    setBusy(true);
    setError(null);
    try {
      if (pending.current?.url !== trimmedURL) pending.current = { url: trimmedURL, key: crypto.randomUUID() };
      const created = await submitAudioDownload(trimmedURL, pending.current.key);
      rememberJob(created.local_preview || jobErrorLabel(created) ? null : created.id, requestStartedAt);
      setJob(created);
      setURL("");
      pending.current = null;
    } catch (cause) {
      if (cause instanceof AudioDownloadRequestError && cause.status === 409) pending.current = null;
      setError(submitError(cause));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  const visibleError = busy ? null : error ?? (job && jobErrorLabel(job));

  return (
    <WorkspaceStartScreen title={msg("audioDownload.title")}>
      <div>
        <form onSubmit={submit}>
          <InputSurface className={styles.composer} highlightOnFocus={false}>
            <input aria-label={msg("audioDownload.linkLabel")} aria-describedby="audio-download-description"
              type="url" autoComplete="off" spellCheck={false} maxLength={2048} required
              placeholder={msg("audioDownload.placeholder")} value={url} disabled={inputDisabled}
              onChange={event => { setURL(event.target.value); setError(null); }} />
            <ChatSubmitButton disabled={inputDisabled || !url.trim()} label={msg("audioDownload.prepare")} />
          </InputSurface>
          <p className={styles.note} id="audio-download-description">{msg("audioDownload.description")}</p>
        </form>
        <div className={styles.feedback}>
          {visibleError ? <StateNotice kind="error" inline>{msg(visibleError)}</StateNotice> : null}
          {(busy || activeJobId) && !timedOut ? <AudioDownloadProgress startedAt={startedAt ?? savedJob?.startedAt} /> : null}
          {activeJobId && timedOut ? (
            <div className={styles.actions}>
              <StateNotice kind="info" inline>{msg("audioDownload.statusTimeout")}</StateNotice>
              <Button variant="outline" onClick={() => setTimedOut(false)}>{msg("audioDownload.checkStatus")}</Button>
            </div>
          ) : null}
          {readyArtifact && !busy ? (
            <div role="status">
              <a className={`${buttonStyles.button} ${buttonStyles.outline} ${styles.download}`} href={`/web/v1/audio-download-artifacts/${readyArtifact}`} download>
                <AssetIcon iconName="download" source="/assets/icons/ui/download-white.svg" />
                {msg(job?.local_preview ? "audioDownload.downloadPreview" : "audioDownload.download")}
              </a>
            </div>
          ) : null}
        </div>
      </div>
    </WorkspaceStartScreen>
  );
}

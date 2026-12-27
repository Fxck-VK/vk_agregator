"use client";

import { Skeleton, StateNotice } from "@/components/ui/AsyncState/AsyncState";
import { useDictionary } from "@/i18n/LocaleProvider";

import { ConversationInputImages } from "@/features/conversations/ConversationInputImages/ConversationInputImages";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";

import { PendingGenerationIndicator } from "../PendingGenerationIndicator";
import { useOptionalWorkspaceDataCache } from "@/features/workspace/WorkspaceDataCache/WorkspaceDataCache";
import type { PendingImagePreview } from "@/features/image-generation/ImageGenerationGrid/ImageGenerationGrid";
import { ConversationAssistantMessage, ConversationImageGallery } from "@/features/conversations/ConversationImageGallery/ConversationImageGallery";
import { assistantMessageText } from "@/features/conversations/ConversationImageGallery/conversation-images";
import { Button } from "@/components/ui/Button/Button";
import {
  conversationHistoryPageLimit,
  type ConversationHistoryData,
} from "@/features/conversations/conversation-history-contract";
import { ConversationComposer } from "@/features/conversations/ConversationComposer/ConversationComposer";
import { ConversationMessageActions } from "@/features/conversations/ConversationMessageActions/ConversationMessageActions";
import { ConversationModelSelector, useConversationModelSelection } from "@/features/conversations/ConversationModelSelector/ConversationModelSelector";
import { ConversationTitleSync } from "@/features/conversations/ConversationTitleSync/ConversationTitleSync";
import {
  clearPendingConversationPrompt,
  readPendingConversationPrompt,
} from "@/features/conversations/pending-conversation-prompt";
import {
  clearPendingConversationTitleSync,
  fallbackConversationTitle,
  readPendingConversationTitleSync,
  savePendingConversationTitleSync,
} from "@/features/conversations/pending-conversation-title-sync";
import { useOptionalWorkspaceConversationList } from "@/features/conversations/WorkspaceConversationList/WorkspaceConversationList";
import {
  isSafeWebChatAcceptedResponse,
  parseConversationMessageList,
  parseWebChatJob,
  type ConversationItem,
  type ConversationMessage,
  type ConversationVideoFailure,
} from "@/lib/web-api/contracts";
import { webBrowserFetch, webBrowserMutation } from "@/lib/web-api/browser";
import { startGenerationPolling } from "@/lib/generation-polling";

import type { GenerationOptions } from "@/features/models/generation-options";

import { readPendingMediaJob, savePendingMediaJob, clearPendingMediaJob, pendingImagePreview } from "../pending-media-job";
import { readPendingTextJob, savePendingTextJob, clearPendingTextJob } from "../pending-text-job";
import { PresentationReturnLink } from "./PresentationReturnLink";
import styles from "./ConversationHistory.module.css";

type ConversationHistoryProps = {
  history: ConversationHistoryData;
  conversationId?: string;
  initialRefresh?: boolean;
  onRetry?: () => void;
  notice?: ReactNode;
  presentationJobId?: string;
};

type PollRequest = {
  id: number;
  baselineSeq: number;
  jobID?: string;
  media?: boolean;
  image?: PendingImagePreview;
};

type PendingTurn = PollRequest & {
  idempotencyKey: string | null;
  modelId: string;
  generationOptions?: GenerationOptions;
  prompt: string;
  status: "sending" | "accepted" | "failed";
};

type ComposerDraftRequest = {
  id: number;
  text: string;
};

const conversationRefreshIntervalMs = 2_000;
const conversationRefreshDeadlineMs = 30_000;
const conversationRefreshMaxAttempts = 15;
const subscribeToInitialPrompt = () => () => {};
const noInitialPrompt = () => null;

export function ConversationHistory({ history, conversationId, initialRefresh = false, onRetry, notice, presentationJobId }: ConversationHistoryProps) {
  const t = useDictionary();
  const ready = useMemo(() => history.kind === "ready" ? history : conversationId ? {
    kind: "ready" as const, conversationId, messages: [], hasMoreBefore: false,
  } : null, [conversationId, history]);
  if (history.kind === "not_found") return <ConversationHistoryState message={t.conversations.historyUnavailable} />;
  if (!ready) return history.kind === "loading" ? <Skeleton style={{ height: "12rem", width: "100%" }} />
    : <ConversationHistoryState actionLabel={onRetry ? t.conversations.messageRetryLabel : undefined} message={t.conversations.historyLoadFailure} onAction={onRetry} />;
  return <ConversationHistoryReady key={ready.conversationId} history={ready} initialRefresh={initialRefresh}
    loading={history.kind === "loading"} failed={history.kind === "unavailable"} onRetry={onRetry} notice={notice} presentationJobId={presentationJobId} />;
}

function ConversationHistoryReady({
  history,
  initialRefresh, loading = false, failed = false, onRetry, notice, presentationJobId,
}: Readonly<{
  history: Extract<ConversationHistoryData, { kind: "ready" }>;
  initialRefresh: boolean;
  loading?: boolean; failed?: boolean; onRetry?: () => void;
  notice?: ReactNode;
  presentationJobId?: string;
}>) {
  const t = useDictionary();
  const cache = useOptionalWorkspaceDataCache();
  const workspaceConversationList = useOptionalWorkspaceConversationList();
  const modelSelection = useConversationModelSelection(history.conversationId);
  const replaceConversation = workspaceConversationList?.replaceConversation;
  const updateConversationTitle = workspaceConversationList?.updateConversationTitle;
  const [savedMediaJob] = useState(() => readPendingMediaJob(history.conversationId));
  const [savedTextJob] = useState(() => readPendingTextJob(history.conversationId));
  const readInitialPrompt = useCallback(() => loading && initialRefresh
    ? readPendingConversationPrompt(history.conversationId) : null, [history.conversationId, initialRefresh, loading]);
  const initialPrompt = useSyncExternalStore(subscribeToInitialPrompt, readInitialPrompt, noInitialPrompt);
  const resumeMedia = savedMediaJob !== null && !history.messages.some(message => message.role === "assistant" && message.seq > savedMediaJob.baselineSeq);
  const resumeText = savedTextJob !== null && !history.messages.some(message => message.role === "assistant" && message.seq > savedTextJob.baselineSeq);
  const initialRefreshBaselineSeq = resumeMedia ? savedMediaJob.baselineSeq : resumeText ? savedTextJob.baselineSeq : history.messages.at(-1)?.seq ?? 0;
  const shouldStartInitialRefresh = !loading && !failed && (resumeMedia || resumeText || initialRefresh && !history.messages.some((message) => message.role === "assistant"));
  const initialRefreshRequest = shouldStartInitialRefresh
    ? { id: 1, baselineSeq: initialRefreshBaselineSeq, ...(resumeMedia ? {jobID:savedMediaJob.jobID,media:true,image:savedMediaJob.image} : resumeText ? { jobID: savedTextJob.jobID } : {}) }
    : null;
  const [messages, setMessages] = useState(history.messages);
  const [previousHistory, setPreviousHistory] = useState(history);
  const [hasMoreBefore, setHasMoreBefore] = useState(history.hasMoreBefore);
  if (previousHistory !== history) {
    setPreviousHistory(history);
    if (!loading && !failed) {
      const previousIds = new Set(previousHistory.messages.map(message => message.id));
      const byId = new Map(messages.filter(message => !previousIds.has(message.id)).map(message => [message.id, message]));
      history.messages.forEach(message => byId.set(message.id, message));
      setMessages([...byId.values()].sort((a, b) => a.seq - b.seq));
      if (messages.length === 0) setHasMoreBefore(history.hasMoreBefore);
    }
  }
  const [isLoadingEarlier, setIsLoadingEarlier] = useState(false);
  const [loadEarlierFailed, setLoadEarlierFailed] = useState(false);
  const [pollRequest, setPollRequest] = useState<PollRequest | null>(initialRefreshRequest);
  const [activeRefreshID, setActiveRefreshID] = useState<number | null>(initialRefreshRequest?.id ?? null);
  const [initialRefreshStarted, setInitialRefreshStarted] = useState(!!initialRefreshRequest);
  if (!initialRefreshStarted && shouldStartInitialRefresh && initialRefreshRequest) {
    setInitialRefreshStarted(true);
    setPollRequest(initialRefreshRequest);
    setActiveRefreshID(initialRefreshRequest.id);
  }
  const [refreshDelayed, setRefreshDelayed] = useState(false);
  const [generationFailed, setGenerationFailed] = useState(false);
  const [videoFailure, setVideoFailure] = useState<ConversationVideoFailure | null>(null);
  const [pendingTurn, setPendingTurn] = useState<PendingTurn | null>(null);
  const [forceScrollRequest, setForceScrollRequest] = useState(0);
  const [workspaceScrollRegion, setWorkspaceScrollRegion] = useState<HTMLElement | null>(null);
  const [composerDraftRequest, setComposerDraftRequest] = useState<ComposerDraftRequest | null>(null);
  const [titleSyncFallback, setTitleSyncFallback] = useState(() => readPendingConversationTitleSync(history.conversationId));
  const refreshSequenceRef = useRef(initialRefreshRequest?.id ?? 0);
  const composerDraftRequestSequenceRef = useRef(0);

  useEffect(() => {
    if (savedTextJob && !resumeText && !loading && !failed) clearPendingTextJob(history.conversationId);
  }, [failed, history.conversationId, loading, resumeText, savedTextJob]);

  useEffect(() => {
    if (!loading && !failed) cache?.setConversationHistory({
      kind: "ready", conversationId: history.conversationId,
      messages: messages.slice(-conversationHistoryPageLimit),
      hasMoreBefore: hasMoreBefore || messages.length > conversationHistoryPageLimit,
    });
  }, [cache, failed, hasMoreBefore, history.conversationId, loading, messages]);

  const recreateMessage = useCallback((messageText: string) => {
    composerDraftRequestSequenceRef.current += 1;
    setComposerDraftRequest({
      id: composerDraftRequestSequenceRef.current,
      text: messageText,
    });
  }, []);

  const completeTitleSync = useCallback(() => {
    clearPendingConversationTitleSync(history.conversationId);
    setTitleSyncFallback(null);
  }, [history.conversationId]);

  const acceptSyncedConversation = useCallback((conversation: ConversationItem) => {
    replaceConversation?.(conversation);
  }, [replaceConversation]);

  useLayoutEffect(() => {
    if (titleSyncFallback !== null) {
      updateConversationTitle?.(history.conversationId, titleSyncFallback);
    }
  }, [history.conversationId, titleSyncFallback, updateConversationTitle]);

  useEffect(() => {
    const scrollRegion = document.querySelector<HTMLElement>('main[data-testid="workspace-scroll-region"]');
    let active = true;
    queueMicrotask(() => {
      if (active) {
        setWorkspaceScrollRegion(scrollRegion);
      }
    });

    return () => {
      active = false;
    };
  }, []);

  const loadEarlier = async () => {
    const beforeSeq = messages[0]?.seq;
    if (!hasMoreBefore || beforeSeq === undefined || isLoadingEarlier) {
      return;
    }

    setIsLoadingEarlier(true);
    setLoadEarlierFailed(false);
    try {
      const response = await webBrowserFetch(
        `/web/v1/conversations/${history.conversationId}/messages?before_seq=${beforeSeq}&limit=${conversationHistoryPageLimit}` as `/web/v1/${string}`,
      );
      if (response.status !== 200) {
        throw new Error("Unable to load conversation history.");
      }
      const page = parseConversationMessageList(await response.json());
      setMessages((currentMessages) => prependOlderMessages(currentMessages, page.items));
      setHasMoreBefore(page.has_more_before);
    } catch {
      setLoadEarlierFailed(true);
    } finally {
      setIsLoadingEarlier(false);
    }
  };

  const submitPendingTurn = async (turn: PendingTurn) => {
    if (turn.idempotencyKey === null) return false;

    setRefreshDelayed(false);
    setGenerationFailed(false);
    setVideoFailure(null);
    setPendingTurn({ ...turn, status: "sending" });
    setActiveRefreshID(turn.id);
    setForceScrollRequest((currentRequest) => currentRequest + 1);

    try {
      const response = await webBrowserMutation(`/web/v1/conversations/${history.conversationId}/messages`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Idempotency-Key": turn.idempotencyKey,
        },
        body: JSON.stringify({ prompt: turn.prompt, ...turn.generationOptions, ...(turn.modelId ? { model_id: turn.modelId } : {}) }),
      });
      if (response.status !== 200 && response.status !== 201) {
        throw new Error("Unable to complete the request.");
      }
      const job = parseWebChatJob(await response.json());
      if (!isSafeWebChatAcceptedResponse(response.status, job)) {
        throw new Error("Unable to complete the request.");
      }
      workspaceConversationList?.pinConversationModel(history.conversationId, turn.modelId ?? "chatgpt");

      setPendingTurn((currentTurn) => currentTurn?.id === turn.id
        ? { ...currentTurn, status: "accepted" }
        : currentTurn);
      if (turn.generationOptions) {
        clearPendingTextJob(history.conversationId);
        savePendingMediaJob(history.conversationId, job.job_id, turn.baselineSeq, turn.generationOptions);
      } else {
        clearPendingMediaJob(history.conversationId);
        savePendingTextJob(history.conversationId, job.job_id, turn.baselineSeq);
      }
      setPollRequest({ id: turn.id, baselineSeq: turn.baselineSeq, jobID: job.job_id, media: turn.generationOptions !== undefined, image: turn.image });
      return true;
    } catch {
      setActiveRefreshID((currentID) => currentID === turn.id ? null : currentID);
      setPendingTurn((currentTurn) => currentTurn?.id === turn.id
        ? { ...currentTurn, status: "failed" }
        : currentTurn);
      return false;
    }
  };

  const beginMessageSubmission = (prompt: string, generationOptions?: GenerationOptions) => {
    const baselineSeq = messages.at(-1)?.seq ?? 0;
    if (baselineSeq === 0 && titleSyncFallback === null) {
      const fallbackTitle = fallbackConversationTitle(prompt);
      if (fallbackTitle !== "") {
        updateConversationTitle?.(history.conversationId, fallbackTitle);
        savePendingConversationTitleSync(history.conversationId, fallbackTitle);
        setTitleSyncFallback(fallbackTitle);
      }
    }
    refreshSequenceRef.current += 1;
    const request = {
      id: refreshSequenceRef.current,
      baselineSeq,
    };
    return submitPendingTurn({
      ...request,
      idempotencyKey: crypto.randomUUID(),
      modelId: modelSelection.selectedModelId,
      generationOptions,
      image: pendingImagePreview(generationOptions),
      prompt,
      status: "sending",
    });
  };

  const retryPendingTurn = () => {
    if (pendingTurn?.status !== "failed" || pendingTurn.idempotencyKey === null) return;
    void submitPendingTurn(pendingTurn).then(accepted => {
      if (accepted) { composerDraftRequestSequenceRef.current += 1; setComposerDraftRequest({ id: composerDraftRequestSequenceRef.current, text: "" }); }
    });
  };

  useEffect(() => {
    if (!initialRefresh) {
      return;
    }

    const prompt = readPendingConversationPrompt(history.conversationId);
    if (prompt === null) {
      return;
    }

    const persistedPrompt = messages.some(
      (message) => message.role === "user" && message.text.trim() === prompt,
    );
    if (persistedPrompt || pendingTurn !== null) {
      clearPendingConversationPrompt(history.conversationId);
      return;
    }

    if (activeRefreshID === null) {
      return;
    }

    let active = true;
    queueMicrotask(() => {
      if (active) {
        setPendingTurn({
          id: activeRefreshID,
          baselineSeq: initialRefreshBaselineSeq,
          idempotencyKey: null,
          modelId: "",
          prompt,
          status: "accepted",
          image: savedMediaJob?.image,
        });
      }
    });

    return () => {
      active = false;
    };
  }, [activeRefreshID, history.conversationId, initialRefresh, initialRefreshBaselineSeq, messages, pendingTurn, savedMediaJob]);

  useEffect(() => {
    if (pollRequest === null) {
      return;
    }

    const maxAttempts = pollRequest.media ? 450 : conversationRefreshMaxAttempts;
    const deadlineMs = pollRequest.media ? 900_000 : conversationRefreshDeadlineMs;
    let afterSeq = pollRequest.baselineSeq;
    const clearActiveRefresh = () => setActiveRefreshID((currentID) => currentID === pollRequest.id ? null : currentID);
    const checkTerminalJob = async (signal: AbortSignal) => {
      if (!pollRequest.jobID) return false;
      const response = await webBrowserFetch(`/web/v1/conversations/${history.conversationId}/jobs/${pollRequest.jobID}`, { signal });
      if (signal.aborted || response.status !== 200) return false;
      const job = parseWebChatJob(await response.json());
      if (signal.aborted) return false;
      if (job.job_id !== pollRequest.jobID) throw new Error("Unable to refresh job status.");
      if (!["failed_terminal", "cancelled", "expired", "refunded", "rejected", "awaiting_payment"].includes(job.status)) return false;
      clearPendingMediaJob(history.conversationId);
      clearPendingTextJob(history.conversationId);
      const failure = job.video_failure?.job_id === job.job_id ? job.video_failure : undefined;
      if (failure) setVideoFailure(failure);
      else setGenerationFailed(true);
      setRefreshDelayed(false);
      clearActiveRefresh();
      if (failure) {
        try {
          const historyResponse = await webBrowserFetch(
            `/web/v1/conversations/${history.conversationId}/messages?after_seq=${pollRequest.baselineSeq}&limit=${conversationHistoryPageLimit}`,
            { signal },
          );
          if (!signal.aborted && historyResponse.ok) {
            const page = parseConversationMessageList(await historyResponse.json());
            if (!signal.aborted) {
              const failedMessage = page.items.find(message => message.role === "user" &&
                message.seq > pollRequest.baselineSeq && message.video_failure?.job_id === failure.job_id);
              if (failedMessage) {
                setMessages(current => current.some(message => message.id === failedMessage.id)
                  ? current.map(message => message.id === failedMessage.id ? failedMessage : message)
                  : appendNewerMessages(current, [failedMessage], pollRequest.baselineSeq));
                setPendingTurn(current => current?.id === pollRequest.id ? null : current);
              }
            }
          }
        } catch { /* The confirmed failure stays visible if history is unavailable. */ }
      }
      return true;
    };
    const polling = startGenerationPolling({
      delayMs: conversationRefreshIntervalMs, maxAttempts, timeoutMs: deadlineMs,
      onExhausted: () => {
        setRefreshDelayed(true);
        clearActiveRefresh();
      },
      poll: async (signal) => {
      const requestCursor = afterSeq;
      let assistantObserved = false;
      try {
        if (pollRequest.media && await checkTerminalJob(signal)) return false;
        if (signal.aborted) return false;
        const response = await webBrowserFetch(
          `/web/v1/conversations/${history.conversationId}/messages?after_seq=${requestCursor}&limit=${conversationHistoryPageLimit}` as `/web/v1/${string}`,
          { signal },
        );
        if (response.status !== 200) {
          throw new Error("Unable to refresh conversation history.");
        }
        const page = parseConversationMessageList(await response.json());
        if (signal.aborted) return false;

        const newerMessages = page.items
          .filter((message) => message.seq > requestCursor)
          .slice()
          .sort((left, right) => left.seq - right.seq);
        if (newerMessages.length > 0) {
          afterSeq = newerMessages.at(-1)?.seq ?? afterSeq;
          setMessages((currentMessages) => appendNewerMessages(currentMessages, newerMessages, requestCursor));
          assistantObserved = newerMessages.some(
            (message) => message.role === "assistant" && message.seq > pollRequest.baselineSeq,
          );
          setPendingTurn((currentTurn) => {
            if (currentTurn?.id !== pollRequest.id) {
              return currentTurn;
            }

            const persistedPrompt = newerMessages.some(
              (message) => (
                message.role === "user"
                && message.seq > pollRequest.baselineSeq
                && message.text.trim() === currentTurn.prompt
              ),
            );
            return persistedPrompt || assistantObserved ? null : currentTurn;
          });
        }
        if (assistantObserved) {
          clearPendingMediaJob(history.conversationId);
          clearPendingTextJob(history.conversationId);
          setRefreshDelayed(false);
          clearActiveRefresh();
        }
        if (!assistantObserved && !pollRequest.media && await checkTerminalJob(signal)) return false;
      } catch {
        if (!signal.aborted && navigator.onLine !== false) {
          setRefreshDelayed(true);
        }
      }
      return !assistantObserved;
    } });
    return polling.stop;
  }, [history.conversationId, pollRequest]);

  const pendingTurnIsActive = pendingTurn?.id === activeRefreshID && pendingTurn.status !== "failed";
  const isAwaitingResponse = pendingTurnIsActive || (pendingTurn === null && activeRefreshID !== null);
  const composerLocked = initialPrompt !== null || activeRefreshID !== null || pendingTurn?.status === "sending" || pendingTurn?.status === "failed";
  const hasVisibleMessages = initialPrompt !== null || messages.length > 0 || pendingTurn !== null || activeRefreshID !== null;
  const thinking = initialRefresh && !pollRequest?.media && !messages.some(message => message.role === "assistant");
  const contentVersion = `${messages.at(-1)?.id ?? ""}:${pendingTurn?.id ?? ""}:${pendingTurn?.status ?? ""}:${activeRefreshID ?? ""}`;

  return (
    <section aria-label={t.conversations.historyTitle} className={styles.content}>
      <ConversationImageGallery conversationID={history.conversationId} hasMoreBefore={hasMoreBefore} messages={messages}>
      {titleSyncFallback !== null ? (
        <ConversationTitleSync
          conversationId={history.conversationId}
          fallbackTitle={titleSyncFallback}
          onComplete={completeTitleSync}
          onConversation={acceptSyncedConversation}
        />
      ) : null}
      <div className={styles.history}>
        {notice}
        {!loading && !failed ? <PresentationReturnLink conversationId={history.conversationId} jobId={presentationJobId} /> : null}
        {generationFailed ? <StateNotice inline kind="error">{t.imageGeneration.statusAttention}</StateNotice> : null}
      {videoFailure && !messages.some(message => message.video_failure?.job_id === videoFailure.job_id)
        ? <VideoFailureNotice failure={videoFailure} /> : null}
        {refreshDelayed ? (
          <StateNotice inline kind="loading">
            {t.conversations.refreshDelayed}
          </StateNotice>
        ) : null}
        {loading && initialPrompt !== null ? (
          <ol className={styles.messages}>
            <li className={styles.userMessage} data-chat-pending="user"><p dir="auto">{initialPrompt}</p></li>
            <li className={styles.assistantMessage} data-chat-pending="assistant">
              <PendingGenerationIndicator image={savedMediaJob?.image} thinking={!savedMediaJob} />
            </li>
          </ol>
        ) : loading ? <div aria-busy="true" style={{ display: "grid", gap: "1.5rem" }}><Skeleton style={{ height: "5rem", width: "45%", justifySelf: "end" }} /><Skeleton style={{ height: "12rem", width: "75%" }} /></div> : failed ? <ConversationHistoryState message={t.conversations.historyLoadFailure} actionLabel={t.files.retry} onAction={onRetry} /> : !hasVisibleMessages ? (
          <StateNotice inline kind="empty">
            {t.conversations.historyEmpty}
          </StateNotice>
        ) : (
          <>
            {hasMoreBefore ? (
              <div className={styles.loadEarlier}>
                <Button variant="outline" disabled={isLoadingEarlier} onClick={loadEarlier}>
                  {isLoadingEarlier ? t.conversations.historyLoadEarlierPending : t.conversations.historyLoadEarlier}
                </Button>
                {loadEarlierFailed ? (
                  <StateNotice inline kind="error">
                    {t.conversations.historyLoadEarlierFailure}
                  </StateNotice>
                ) : null}
              </div>
            ) : null}
            <ol className={styles.messages}>
              {messages.map((message) => (
                <li
                  className={message.role === "user" ? styles.userMessage : styles.assistantMessage}
                  key={message.id}
                >
                  {message.role === "user" ? (
                    <><ConversationInputImages ids={message.input_images} /><p dir="auto">{message.text}</p>
                      {message.video_failure ? <VideoFailureNotice failure={message.video_failure} /> : null}</>
                  ) : (
                    <ConversationAssistantMessage message={message} />
                  )}
                  {message.role === "user" ? (
                    <ConversationMessageActions kind="user" messageText={message.text} onRecreate={recreateMessage} />
                  ) : (
                    <ConversationMessageActions
                      conversationId={history.conversationId}
                      initialRating={message.rating}
                      kind="assistant"
                      messageId={message.id}
                      messageText={assistantMessageText(message)}
                    />
                  )}
                </li>
              ))}
              {pendingTurn !== null ? (
                <PendingTurnItems
                  onRecreate={recreateMessage}
                  onRetry={retryPendingTurn}
                  pendingTurn={pendingTurn}
                  showIndicator={pendingTurnIsActive}
                  thinking={thinking && pendingTurn.idempotencyKey === null}
                />
              ) : null}
              {pendingTurn === null && activeRefreshID !== null ? (
                <li className={styles.assistantMessage} data-chat-pending="assistant">
                  <PendingGenerationIndicator image={pollRequest?.image} thinking={thinking} />
                </li>
              ) : null}
            </ol>
          </>
        )}
      </div>
      <ConversationComposer
        selectedModel={modelSelection.catalog?.items.find((model) => model.id === modelSelection.selectedModelId && model.category === "text")}
        generationModel={modelSelection.catalog?.items.find((model) => model.id === modelSelection.selectedModelId)}
        contentVersion={contentVersion}
        submitDisabled={loading || failed || modelSelection.status !== "ready"}
        disabled={composerLocked}
        firstConversationId={initialRefresh ? history.conversationId : undefined}
        forceScrollRequest={forceScrollRequest}
        initialDraft={composerDraftRequest?.text}
        isAwaitingResponse={isAwaitingResponse}
        modelSelector={hasVisibleMessages ? (
          <ConversationModelSelector
            disabled={composerLocked}
            selection={modelSelection}
          />
        ) : undefined}
        key={`composer:${composerDraftRequest?.id ?? 0}`}
        onSubmit={beginMessageSubmission}
        scrollContainer={workspaceScrollRegion}
      />
      </ConversationImageGallery>
    </section>
  );
}

function VideoFailureNotice({ failure }: Readonly<{ failure: ConversationVideoFailure }>) {
  const { conversations: { videoFailure } } = useDictionary();
  return <StateNotice inline kind="error">
    {videoFailure[failure.reason]}{failure.uncharged ? ` ${videoFailure.uncharged}` : null}
  </StateNotice>;
}

function PendingTurnItems({
  onRecreate,
  onRetry,
  pendingTurn,
  showIndicator,
  thinking,
}: Readonly<{
  onRecreate: (messageText: string) => void;
  onRetry: () => void;
  pendingTurn: PendingTurn;
  showIndicator: boolean;
  thinking: boolean;
}>) {
  const t = useDictionary();
  return (
    <>
      <li className={styles.userMessage} data-chat-pending="user">
        <ConversationInputImages ids={pendingTurn.generationOptions?.reference_artifact_ids} />
        <p dir="auto">{pendingTurn.prompt}</p>
        <ConversationMessageActions kind="user" messageText={pendingTurn.prompt} onRecreate={onRecreate} />
        {pendingTurn.status === "failed" ? (
          <StateNotice inline kind="error" action={{ label: t.conversations.messageRetryLabel, onClick: onRetry }}>{t.conversations.messageNotSent}</StateNotice>
        ) : null}
      </li>
      {showIndicator ? (
        <li className={styles.assistantMessage} data-chat-pending="assistant">
          <PendingGenerationIndicator image={pendingTurn.image} thinking={thinking} />
        </li>
      ) : null}
    </>
  );
}

function prependOlderMessages(currentMessages: ConversationMessage[], olderMessages: ConversationMessage[]): ConversationMessage[] {
  const knownMessageIDs = new Set(currentMessages.map((message) => message.id));
  return [...olderMessages.filter((message) => !knownMessageIDs.has(message.id)), ...currentMessages];
}

function appendNewerMessages(
  currentMessages: ConversationMessage[],
  newerMessages: ConversationMessage[],
  minimumSeq: number,
): ConversationMessage[] {
  const knownMessageIDs = new Set(currentMessages.map((message) => message.id));
  const appendedMessages = newerMessages.filter((message) => {
    if (message.seq <= minimumSeq || knownMessageIDs.has(message.id)) {
      return false;
    }
    knownMessageIDs.add(message.id);
    return true;
  });
  return [...currentMessages, ...appendedMessages];
}

function ConversationHistoryState({
  actionLabel,
  message,
  onAction,
}: Readonly<{
  actionLabel?: string;
  message: string;
  onAction?: () => void;
}>) {
  const t = useDictionary();
  return (
    <section aria-label={t.conversations.historyTitle} className={`${styles.content} ${styles.state}`}>
      <StateNotice role="status" kind="error" action={actionLabel && onAction ? { label: actionLabel, onClick: onAction } : undefined}>{message}</StateNotice>
    </section>
  );
}

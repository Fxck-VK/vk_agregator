"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChatComposer } from "@/components/chat/ChatComposer/ChatComposer";
import { ChatSubmitButton } from "@/components/chat/ChatSubmitButton/ChatSubmitButton";
import { AssetIcon } from "@/components/icons/AssetIcon";
import { WorkspaceStartScreen } from "@/components/layout/WorkspaceStartScreen/WorkspaceStartScreen";
import { StateNotice } from "@/components/ui/AsyncState/AsyncState";
import { Button } from "@/components/ui/Button/Button";
import buttonStyles from "@/components/ui/Button/Button.module.css";
import { InputControlChip } from "@/components/ui/InputControlChip/InputControlChip";
import { InputSurface } from "@/components/ui/InputSurface/InputSurface";
import { CreditAmount } from "@/components/ui/CreditAmount/CreditAmount";
import { useAudioEditorModelSelection } from "@/features/models/WorkspaceModelSelection/WorkspaceModelSelection";
import { ModelSelector, type ModelSelectorModel } from "@/features/models/WorkspaceModelSelector/ModelSelector";
import { loadModelCatalog } from "@/features/models/model-catalog-cache";
import type { PublicCatalogModel } from "@/features/models/model-catalog-contract";
import { uploadMusicInput } from "@/features/music/music-api";
import { useMessages } from "@/i18n/LocaleProvider";
import { startGenerationPolling } from "@/lib/generation-polling";
import { LocalizedError, renderMessage, type MessageReference } from "@/i18n/errors";
import { activateSpeech, loadSpeechJob, loadSpeechResult, prepareSpeech, type SpeechArtifact, type SpeechPreparation, type SpeechRequest } from "./speech-api";
import { SpeechOptions, SpeechSpeed } from "./SpeechSettings";
import styles from "./SpeechWorkspace.module.css";

const speechModelIds = ["gpt_4o_mini_tts", "whisper_1"] as const;
const speechModelCategories = { popular: [], audio: [...speechModelIds] };
const voiceOptions = ["alloy", "echo", "fable", "onyx", "nova", "shimmer"].map(voice => ({ value: voice, label: voice }));
const textLimit = 4096;
const acceptedRecording = ".mp3,.wav,audio/mpeg,audio/wav";

export function SpeechWorkspace() {
  const msg = useMessages();
  const [models, setModels] = useState<PublicCatalogModel[] | null>(null);
  const [modelId, setModelId] = useState<SpeechRequest["model_id"]>("gpt_4o_mini_tts");
  const [text, setText] = useState("");
  const [voice, setVoice] = useState("alloy");
  const [speed, setSpeed] = useState(1);
  const [language, setLanguage] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [prepared, setPrepared] = useState<SpeechPreparation | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const [results, setResults] = useState<SpeechArtifact[]>([]);
  const [error, setError] = useState<MessageReference | null>(null);
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const inFlight = useRef(false);
  const pending = useRef<{ body: SpeechRequest; key: string } | null>(null);
  const tts = modelId === "gpt_4o_mini_tts";
  const model = models?.find((item) => item.id === modelId);
  const operation = model?.operations.find((item) => item.id === (tts ? "speak" : "transcribe"));
  const enabled = model?.verification !== "pending-verification" && operation?.enabled === true;
  const locked = busy || jobId !== null;
  const maxFileSize = operation?.inputs.audio.max_bytes ?? 25_000_000;
  const canPrepare = enabled && !prepared && (tts ? Boolean(text.trim()) : file !== null && file.size <= maxFileSize);

  useEffect(() => {
    let cancelled = false;
    loadModelCatalog().then((catalog) => {
      if (cancelled) return;
      const speechModels = catalog.items.filter((m) => m.id === "gpt_4o_mini_tts" || m.id === "whisper_1");
      setModels(speechModels);
      setModelId((current) => {
        if (speechModels.some((m) => m.id === current && m.operations.some((op) => op.enabled))) return current;
        return speechModels.find((m) => m.operations.some((op) => op.enabled))?.id as SpeechRequest["model_id"] | undefined ?? current;
      });
    })
      .catch(() => { if (!cancelled) setError({ key: "speech.catalogError" }); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (jobId === null) return;
    const polling = startGenerationPolling({ delayMs: 2500, poll: async (signal) => {
      try {
        const job = await loadSpeechJob(jobId, signal);
        if (signal.aborted) return false;
        if (job.status === "succeeded") {
          const artifacts = await loadSpeechResult(jobId, signal);
          if (!signal.aborted) { setResults(artifacts); setJobId(null); }
          return false;
        }
        if (["failed_terminal", "cancelled", "expired", "refunded", "rejected"].includes(job.status)) {
          setError({ key: "speech.terminalError" }); setJobId(null); return false;
        }
      } catch { if (!signal.aborted && navigator.onLine !== false) setError({ key: "speech.pollError" }); }
      return true;
    } });
    return polling.stop;
  }, [jobId]);

  const change = useCallback((action: () => void) => {
    setPrepared(null);
    pending.current = null;
    setError(null);
    action();
  }, []);
  const prepare = async () => {
    if (!enabled || inFlight.current || jobId !== null) return;
    inFlight.current = true; setBusy(true); setError(null);
    try {
      if (pending.current === null) {
        let body: SpeechRequest;
        if (tts) body = { model_id: modelId, speech: { text, voice, speed, format: "wav" } };
        else {
          if (!file) throw new LocalizedError("speech.chooseAudio");
          const upload = await uploadMusicInput(file);
          body = { model_id: modelId, audio_artifact_id: upload.artifact_id, speech: { format: "json", ...(language ? { language } : {}) } };
        }
        pending.current = { body, key: crypto.randomUUID() };
      }
      setPrepared(await prepareSpeech(pending.current.body, pending.current.key));
    } catch (cause) { setError(cause instanceof LocalizedError ? cause : { key: "speech.prepareError" }); }
    finally { inFlight.current = false; setBusy(false); }
  };
  const activate = async () => {
    if (!prepared || !prepared.can_afford || !enabled || inFlight.current) return;
    inFlight.current = true; setBusy(true); setError(null);
    try { const job = await activateSpeech(prepared.job.id); setJobId(job.id); setPrepared(null); pending.current = null; }
    catch (cause) { setError(cause instanceof LocalizedError ? cause : { key: "speech.activateError" }); }
    finally { inFlight.current = false; setBusy(false); }
  };

  const catalogChoices = useMemo<ModelSelectorModel[]>(() => speechModelIds.map((id) => ({
    id,
    name: models?.find(item => item.id === id)?.name ?? msg(id === "gpt_4o_mini_tts" ? "speech.tts" : "speech.stt"),
    description: msg(id === "gpt_4o_mini_tts" ? "speech.synthesis" : "speech.transcription"),
    category: "audio",
    categories: ["video-audio"],
  })), [models, msg]);
  const selectModel = useCallback((id: string) => {
    const nextModel = speechModelIds.find(model => model === id);
    if (nextModel && nextModel !== modelId && !locked) change(() => setModelId(nextModel));
  }, [change, locked, modelId]);
  useAudioEditorModelSelection({
    pathname: "/app/speech", models: catalogChoices, selectedModelId: modelId, selectModel, disabled: locked,
  });
  const modelSelector = (
    <ModelSelector categoryModelIds={speechModelCategories} dialogLabel={msg("speech.model")} disabled={locked}
      models={catalogChoices} onSelect={choice => selectModel(choice.id)}
      renderInPortal scaleWithRootFont selectedModelId={modelId} variant="composer" />
  );
  const minutePrice = operation?.audio?.credits_per_started_minute;
  const unavailable = models !== null && !enabled;
  const resultNote = tts ? msg("speech.ttsLimits") : (
    <>
      <span>{msg("speech.sttLimits")}</span>
      {enabled && minutePrice ? <span className={styles.rate}><CreditAmount value={minutePrice} /> {msg("speech.perMinute")}</span> : null}
    </>
  );

  return (
    <WorkspaceStartScreen title={msg("speech.title")}>
      <div className={styles.workspace}>
        {tts ? (
          <div className={styles.speechComposer}>
            <ChatComposer additionalControls={modelSelector} canSubmit={canPrepare} disabled={locked}
              leadingControls={<>
                <SpeechOptions label={msg("speech.voice")} value={voice} options={voiceOptions} disabled={locked}
                  onChange={value => change(() => setVoice(value))} />
                <SpeechSpeed label={msg("speech.speed")} value={speed} disabled={locked} locale={msg.locale}
                  onChange={value => change(() => setSpeed(value))} />
              </>} label={msg("speech.text")} mediaLabel={msg("speech.recording")}
              onChange={event => change(() => setText(event.target.value.slice(0, textLimit)))}
              onSend={() => void prepare()} placeholder={msg("speech.textPlaceholder")}
              submitLabel={msg("speech.estimate")} submitOnEnter={false} value={text} variant="conversation" wrapLeadingControls />
          </div>
        ) : (
          <InputSurface className={styles.recording} highlightOnFocus={false}>
            <div className={styles.recordingBody}>
              <input ref={fileInput} aria-label={msg("speech.recording")} type="file" accept={acceptedRecording} hidden
                disabled={locked || !enabled} onChange={event => {
                  const recording = event.target.files?.[0];
                  if (recording) change(() => setFile(recording));
                  event.target.value = "";
                }} />
              <InputControlChip className={styles.upload} onClick={() => fileInput.current?.click()} disabled={locked || !enabled}>
                <AssetIcon iconName="upload-media" source="/assets/icons/ui/upload-media.svg" />
                {msg(file ? "speech.replaceRecording" : "speech.uploadRecording")}
              </InputControlChip>
              {file ? <span className={styles.fileName} title={file.name}>{file.name}</span> : null}
            </div>
            <div className={styles.recordingControls}>
              <SpeechOptions label={msg("speech.language")} value={language} disabled={locked}
                options={[
                  { value: "", label: msg("speech.autoLanguage") },
                  { value: "ru", label: msg("speech.russian") },
                  { value: "en", label: msg("speech.english") },
                ]} onChange={value => change(() => setLanguage(value))} />
              <div className={styles.trailing}>
                {modelSelector}
                <ChatSubmitButton type="button" disabled={locked || !canPrepare} label={msg("speech.estimate")} onClick={() => void prepare()} />
              </div>
            </div>
          </InputSurface>
        )}
        <div className={styles.note}>{resultNote}</div>
        <div className={styles.feedback}>
          {models === null && !error ? <StateNotice inline kind="loading">{msg("speech.loading")}</StateNotice> : null}
          {unavailable && !error ? <StateNotice inline kind="info">{msg("speech.pending")}</StateNotice> : null}
          {error ? <StateNotice inline kind="error">{renderMessage(msg, error)}</StateNotice> : null}
          {!tts && file && file.size > maxFileSize ? <StateNotice inline kind="error">{msg("speech.recordingTooLarge")}</StateNotice> : null}
          {jobId || busy ? <StateNotice inline kind="loading">{msg(jobId ? "speech.running" : "speech.preparing")}</StateNotice> : null}
          {prepared ? (
            <div className={styles.confirmation}>
              <CreditAmount prefix={msg("speech.cost")} value={prepared.job.cost_estimate} />
              <Button variant="outline" disabled={locked || !prepared.can_afford} onClick={() => void activate()}>{msg("speech.confirm")}</Button>
              {!prepared.can_afford ? <span>{msg("speech.insufficientCredits")}</span> : null}
            </div>
          ) : null}
          {results.map((artifact) => (
            <div className={styles.result} key={artifact.id}>
              {artifact.kind === "audio" ? <audio controls preload="none" src={artifact.url} /> : null}
              <a className={`${buttonStyles.button} ${buttonStyles.outline} ${styles.download}`} href={artifact.url} download>
                <AssetIcon iconName="download" source="/assets/icons/ui/download-white.svg" />
                {msg(artifact.kind === "audio" ? "speech.downloadAudio" : "speech.downloadText")}
              </a>
            </div>
          ))}
        </div>
      </div>
    </WorkspaceStartScreen>
  );
}

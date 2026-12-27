"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { ChatComposer } from "@/components/chat/ChatComposer/ChatComposer";
import { InputSurface } from "@/components/ui/InputSurface/InputSurface";
import { Button } from "@/components/ui/Button/Button";
import { LoadingIndicator, StateNotice } from "@/components/ui/AsyncState/AsyncState";
import { PopoverPanel } from "@/components/ui/PopoverPanel/PopoverPanel";
import { LandingArrow } from "@/components/public/landing/LandingPrimitives";
import { WorkspaceStartContent } from "@/components/layout/WorkspaceStartScreen/WorkspaceStartScreen";
import { HomePicture } from "@/features/landing-variants/third/HomeMedia";
import { presentationStyles } from "@/i18n/presentation-deck";
import { presentationPageCopy, presentationStudioCopy as labels } from "@/i18n/presentation-studio";
import { useMessages } from "@/i18n/LocaleProvider";
import { useRouter, useSearchParams } from "@/i18n/navigation";
import Link from "@/i18n/Link";
import { webBrowserFetch } from "@/lib/web-api/browser";
import { parseAccountProfile } from "@/lib/web-api/contracts";
import { PresentationExample } from "./PresentationExample";
import { TemplatePicker } from "./TemplatePicker";
import { storyCopy } from "@/i18n/presentation-story";
import { signatureExamples } from "@/i18n/presentation-templates";
import { signatureId } from "./signature-scenes";
import { TemplateSlide } from "./TemplateSlide";
import { PresentationFieldButton, PresentationSelect } from "./PresentationSelect";
import { DeckRequest } from "./DeckRequest";
import { DeckResult } from "./DeckResult";
import { defaultDeckAppearance, type DeckAppearance, withDeckTemplate } from "./deck-appearance";
import { downloadFile, emptyBrief, presentationPrompt, readDeck, type Brief, type DeckSlide } from "./deck-content";
import { getDeckAppearance, getDeckDraft, parseDeckRun, readDeckBrief, replaceDeckRun, saveDeckAppearance, saveDeckDraft, type DeckRun } from "./deck-run";
import { presentationHistoryExample } from "./presentation-history.preview";
import { presentationRunPath } from "./route";
import styles from "./Studio.module.css";

const scenarios = Object.values(presentationStyles);
const styleOptions = scenarios.map(value => ({ value, label: value }));
const slideCountOptions = (["5", "10"] as const).map(value => ({ value, label: labels.slideCount(Number(value)) }));
// In-memory handoff across the server-verified guest → account remount in this tab.
let loginDraft: { accountId: string; brief: Brief; appearance: DeckAppearance } | null = null;

export function PresentationStudio({ accountId, local, localApiUnavailable = false, initialRun, workspace = false }: {
  accountId?: string;
  local: boolean;
  localApiUnavailable?: boolean;
  initialRun?: DeckRun;
  workspace?: boolean;
}) {
  const router = useRouter();
  const msg = useMessages();
  const searchParams = useSearchParams();
  const [brief, setBrief] = useState<Brief>(() => loginDraft && loginDraft.accountId === accountId ? loginDraft.brief : emptyBrief);
  // Browser Back can restore the cached form props after the job URL was set through history.replaceState.
  const [run, setRun] = useState(() => initialRun ?? (accountId && searchParams ? parseDeckRun(searchParams) : undefined));
  const [step, setStep] = useState(() => run || loginDraft && loginDraft.accountId === accountId ? 1 : 0);
  const [loginOpened, setLoginOpened] = useState(false);
  useEffect(() => { if (accountId === loginDraft?.accountId) loginDraft = null; }, [accountId]);
  const [mode, setMode] = useState<"external" | "account">(!run && (localApiUnavailable || local && !accountId) ? "external" : "account");
  const [source, setSource] = useState("");
  const [slides, setSlides] = useState<DeckSlide[]>([]);
  const [appearance, setAppearance] = useState(() => loginDraft && loginDraft.accountId === accountId ? loginDraft.appearance : defaultDeckAppearance);
  const signature = signatureId(appearance.template);
  const [busy, setBusy] = useState(false);
  const [generationProgress, setGenerationProgress] = useState("");
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState("");
  const [problem, setProblem] = useState("");
  const [copyFallback, setCopyFallback] = useState(false);
  const [audienceOpen, setAudienceOpen] = useState(false);
  const audienceTrigger = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const promptField = useRef<HTMLTextAreaElement>(null);
  const previousStep = useRef(step);
  const prompt = presentationPrompt(brief);
  const generatingExample = workspace && localApiUnavailable && step === 1 && !run;
  const emptyPreview = searchParams?.get("preview") === "empty";
  const progress = generatingExample ? labels.previewGenerating : generationProgress;
  const isGenerating = step === 1 && Boolean(progress);

  useEffect(() => {
    if (!generatingExample) return;
    const timer = window.setTimeout(() => {
      const path = emptyPreview
        ? presentationHistoryExample.path + "&preview=empty"
        : presentationHistoryExample.path;
      saveDeckAppearance("preview", "example", appearance);
      router.replace(path);
    }, 2400);
    return () => window.clearTimeout(timer);
  }, [appearance, emptyPreview, generatingExample, router]);
  useEffect(() => {
    if (previousStep.current !== step) {
      heading.current?.focus({ preventScroll: workspace });
      if (workspace) heading.current?.closest("main[data-scroll-area-viewport]")?.scrollTo({ top: 0 });
    }
    previousStep.current = step;
  }, [step, workspace]);

  function update<K extends keyof Brief>(key: K, value: Brief[K]) {
    setBrief(current => ({ ...current, [key]: value }));
    setProblem("");
  }
  function advance() {
    setAudienceOpen(false);
    setStep(1); setNotice(""); setProblem("");
  }
  function submitBrief(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!brief.topic.trim()) {
      setProblem(labels.topicRequired);
      event.currentTarget.querySelector("textarea")?.focus();
      return;
    }
    advance();
  }
  const rememberRun = useCallback((next: DeckRun) => {
    if (accountId && next.job && appearance.template) saveDeckAppearance(accountId, next.job, appearance);
    setRun(next);
    replaceDeckRun(next);
  }, [accountId, appearance]);

  const restoreBrief = useCallback((original: string) => {
    const restored = readDeckBrief(original);
    if (restored) setBrief(restored);
  }, []);

  const changeSlides = useCallback((next: DeckSlide[]) => {
    setSlides(next);
    if (accountId && run?.job) return saveDeckDraft(accountId, run.job, next);
  }, [accountId, run]);

  function changeAppearance(next: DeckAppearance) {
    setAppearance(next);
    if (accountId && run?.job) return saveDeckAppearance(accountId, run.job, next);
  }

  const receive = useCallback((input: string, original?: string, resultJob?: string) => {
    if (!workspace) setSource(input);
    setBusy(false);
    setGenerationProgress("");
    setNotice("");
    const recovered = original ? readDeckBrief(original) : undefined;
    const count = recovered?.count ?? brief.count;
    if (recovered) setBrief(recovered);
    const job = resultJob ?? run?.job;
    try {
      const draft = original !== undefined && accountId && job ? getDeckDraft(accountId, job) : undefined;
      const next = draft ?? readDeck(input, count);
      if (workspace) {
        if (run && job) router.replace(presentationRunPath(run.conversation, job, true));
        else setProblem(labels.workspaceParseError);
        return;
      }
      if (run && resultJob && run.job !== resultJob) rememberRun({ conversation: run.conversation, job: resultJob });
      if (original === undefined && accountId && job) saveDeckDraft(accountId, job, next);
      setSlides(next);
      if (accountId && job) setAppearance(getDeckAppearance(accountId, job) ?? defaultDeckAppearance);
      setStep(2);
      setEditing(false);
      setProblem("");
    } catch (error) {
      if (workspace) setProblem(labels.workspaceParseError);
      else {
        setEditing(true);
        setProblem(error instanceof Error ? error.message : labels.outlineInvalid);
      }
    }
  }, [accountId, brief.count, rememberRun, router, run, workspace]);
  async function copy() {
    try { await navigator.clipboard.writeText(prompt); setNotice(labels.promptCopied); }
    catch { setCopyFallback(true); setNotice(labels.copyPromptManually); }
  }
  async function returnFromLogin() {
    try {
      const response = await webBrowserFetch("/web/v1/me", { cache: "no-store" });
      if (!response.ok) throw new Error();
      const profile = parseAccountProfile(await response.json());
      loginDraft = { accountId: profile.account_id, brief, appearance };
      router.refresh();
    } catch { setNotice(labels.signInPending); }
  }
  useEffect(() => { if (copyFallback) { promptField.current?.focus(); promptField.current?.select(); } }, [copyFallback]);
  function backToBrief() {
    if (run) replaceDeckRun();
    setRun(undefined);
    setBusy(false);
    setGenerationProgress("");
    setSource("");
    setStep(0);
    setNotice("");
    setProblem("");
    setEditing(false);
    setCopyFallback(false);
  }
  function startOver() {
    backToBrief();
    setBrief(emptyBrief);
    setAppearance(defaultDeckAppearance);
    setSlides([]);
  }

  const templates = <TemplatePicker topic={brief.topic} expanded={workspace} value={appearance.template}
    onChange={template => setAppearance(withDeckTemplate(appearance, template))} />;
  const steps = <ol className={styles.steps} aria-label={labels.stepsLabel}>{labels.steps.map((label, i) =>
    <li key={label} aria-current={i === step ? "step" : undefined} data-done={i < step}>
      <span className={styles.stepBadge} aria-hidden="true" title={workspace && i === 1 && isGenerating ? progress : undefined}>
        {workspace && i === 1 && isGenerating ? <LoadingIndicator label="" /> : i < step ? "✓" : i + 1}
      </span>
      {label}
    </li>)}</ol>;
  const topicField = <textarea id="deck-topic" rows={3} value={brief.topic} required maxLength={240}
    placeholder={labels.topicPlaceholder} onChange={e => update("topic", e.target.value)} />;
  const briefOptions = <div className={styles.options}>
    <fieldset><legend>{labels.countLabel}</legend><div className={styles.choices}>{([5, 10] as const).map(n =>
      <label key={n}><input type="radio" name="count" value={n} checked={brief.count === n} onChange={() => update("count", n)} /><span>{n}</span></label>)}</div></fieldset>
    <fieldset><legend>{labels.styleLabel}</legend><div className={styles.choices}>{scenarios.map(style =>
      <label key={style}><input type="radio" name="style" checked={brief.style === style} onChange={() => update("style", style)} /><span>{style}</span></label>)}</div></fieldset>
  </div>;
  const audienceFields = <>
    <label>{labels.audienceLabel}<input maxLength={160} value={brief.audience} onChange={e => update("audience", e.target.value)} placeholder={labels.audiencePlaceholder} /></label>
    <label>{labels.notesLabel}<textarea rows={3} maxLength={1800} value={brief.notes} onChange={e => update("notes", e.target.value)} placeholder={labels.notesPlaceholder} /></label>
  </>;

  return <section className={workspace ? `${styles.studio} ${styles.workspaceStudio}` : styles.studio}
    data-presentation-surface={workspace ? "workspace" : undefined} aria-label={labels.label}>
    {workspace ? <div className={styles.workspaceSteps}>
      {steps}
      {step < 2 && !isGenerating && (accountId || local) && <PresentationExample outline />}
    </div> : steps}
    {workspace && <span className={styles.sr} role="status">{step === 1 ? progress : ""}</span>}
    {step === 2 ? <div ref={heading} tabIndex={-1} role="group" aria-label={labels.resultLabel}>
      {accountId && run?.job && slides.some(slide => slide.visual) &&
        <Link className={styles.primary} href={presentationRunPath(run.conversation, run.job, true)}>{storyCopy.open}</Link>}
      <DeckResult slides={slides} brief={brief}
        appearance={appearance} onAppearanceChange={changeAppearance}
        canGenerateImage={Boolean(accountId)} onChange={changeSlides} onNew={startOver} />
    </div> : workspace && step === 1 ? <div className={styles.generationBody} ref={heading} tabIndex={-1} role="group" aria-label={labels.steps[1]}>
      {problem ? <StateNotice inline kind="error" action={{ label: labels.back, onClick: backToBrief }}>{problem}</StateNotice> :
        generatingExample ? null :
        accountId ? <>
          {!run && !busy && <button className={styles.back} onClick={backToBrief}>{labels.back}</button>}
          <DeckRequest accountId={accountId} prompt={prompt} run={run} onRun={rememberRun} onPrompt={restoreBrief}
            onResult={receive} onBusy={setBusy} onRestart={backToBrief} onProgress={setGenerationProgress} />
        </> : <StateNotice inline kind="error" action={{ label: labels.back, onClick: backToBrief }}>
          {labels.workspaceUnavailable}
        </StateNotice>}
    </div> :
      <div className={styles.workbench} data-brief={workspace && step === 0 || undefined}>
        <div className={styles.composer}>
          {(!workspace || step !== 0) && <h2 tabIndex={-1} ref={heading}>{step === 0 ? labels.topicHeading : editing ? labels.editingHeading : labels.prepareHeading}</h2>}
          {step === 0 ? workspace ? <WorkspaceStartContent title={labels.topicHeading} as="h2" headingRef={heading}>
            <div className={styles.briefComposer}>
            <ChatComposer label={labels.topicLabel} mediaLabel={msg("chatComposer.uploadFile")}
              value={brief.topic} placeholder={labels.topicPlaceholder}
              onChange={event => update("topic", event.target.value.slice(0, 240))}
              disabled={false} canSubmit={Boolean(brief.topic.trim())} onSend={advance}
              submitLabel={labels.continue} submitDirection="right"
              variant="conversation" wrapLeadingControls leadingControls={<>
                <PresentationSelect label={labels.countLabel} value={brief.count === 5 ? "5" : "10"} options={slideCountOptions}
                  onChange={value => update("count", value === "5" ? 5 : 10)} inComposer />
                <PresentationSelect label={labels.styleLabel} value={brief.style} options={styleOptions}
                  onChange={value => update("style", value)} inComposer />
                <PresentationFieldButton trigger={audienceTrigger} open={audienceOpen}
                  onToggle={() => setAudienceOpen(current => !current)}>{labels.audienceAndNotes}</PresentationFieldButton>
                <PopoverPanel label={labels.audienceAndNotes} anchorRef={audienceTrigger} isOpen={audienceOpen}
                  onClose={() => setAudienceOpen(false)} width={400} observeContentSize>
                  <div className={styles.audiencePanel}>{audienceFields}</div>
                </PopoverPanel>
              </>} />
              {templates}
            </div>
          </WorkspaceStartContent> : <form onSubmit={submitBrief} className={styles.form}>
            <label htmlFor="deck-topic" className={styles.sr}>{labels.topicLabel}</label>
            <InputSurface className={styles.topic}>{topicField}</InputSurface>
            {briefOptions}
            <details className={styles.details}>
              <summary>{labels.audienceAndNotes}</summary>
              <div className={styles.more}>{audienceFields}</div>
            </details>
            {problem && <p className={styles.error} role="alert">{problem}</p>}
            {templates}
            <Button className={styles.primary} type="submit">{labels.continue} <LandingArrow /></Button>
          </form> : <>
            {!busy && (!run || editing) && <button className={styles.back} onClick={backToBrief}>{labels.back}</button>}
            {!editing && !run && (local || accountId) && <div className={styles.methods} role="group" aria-label={labels.generationMode}>
              <button disabled={busy} aria-pressed={mode === "account"} onClick={() => { setMode("account"); setNotice(""); }}>{labels.inEpifera}</button>
              <button disabled={busy} aria-pressed={mode === "external"} onClick={() => { setMode("external"); setNotice(""); }}>{labels.inAnotherModel}</button>
            </div>}
            {mode === "account" && !editing ? (accountId ? <DeckRequest accountId={accountId} prompt={prompt} run={run} onRun={rememberRun}
              onPrompt={restoreBrief} onResult={receive} onBusy={setBusy} onRestart={backToBrief} /> :
              <div className={styles.request}>{localApiUnavailable
                ? <><p>{labels.serverUnavailable}</p><Button variant="outline" onClick={() => setMode("external")}>{labels.useAnotherModel}</Button></>
                : <><p>{labels.signInHelp}</p><Link className={styles.primary} href="/login" target="_blank" rel="noopener" onClick={() => setLoginOpened(true)}>{presentationPageCopy.signIn}</Link>
                  {loginOpened && <Button variant="outline" onClick={returnFromLogin}>{labels.signInCompleted}</Button>}</>}</div>) : <div className={styles.form}>
              {!editing && <><p className={styles.help}>{labels.externalHelp}</p>
                <div className={styles.actions}><Button variant="outline" onClick={copy}>{labels.copyPrompt}</Button>
                  <button className={styles.textButton} onClick={() => downloadFile(new Blob([prompt], { type: "text/plain;charset=utf-8" }), "epifera-brief.txt")}>{labels.downloadBrief}</button></div>
                {copyFallback && <textarea ref={promptField} className={styles.raw} readOnly aria-label={labels.promptLabel} value={prompt} />}</>}
              <label className={styles.editor}>{editing ? labels.editOutline : labels.modelResponse}<textarea className={styles.raw} rows={editing ? 10 : 5} value={source} maxLength={32000} placeholder={labels.outlinePlaceholder} onChange={e => { setSource(e.target.value); setProblem(""); }} /></label>
              {problem && <p className={styles.error} role="alert">{problem}</p>}
              <Button className={styles.primary} disabled={!source.trim()} onClick={() => receive(source)}>{editing ? labels.saveSlides : labels.buildSlides} <LandingArrow /></Button>
            </div>}
            {notice && <p className={styles.feedback} role="status">{notice}</p>}
          </>}
        </div>
        {!workspace && <aside className={styles.preview} aria-label={labels.previewLabel}>
          <div className={styles.previewHead}><span>{brief.topic.trim() ? labels.coverSketch : labels.exampleDesign}</span><span>16:9</span></div>
          <div className={styles.canvas}>
            {appearance.template ? <TemplateSlide page={appearance.template.cover} cover heading="span" thumbnail
              slide={signature ? { title: brief.topic.trim() || signatureExamples[signature][0].title, points: [] }
                : { title: brief.topic.trim() || labels.exampleTopic, points: [labels.slideCount(brief.count)] }} appearance={appearance} />
              : <div className={styles.cover} data-style={brief.style}>
              <div className={styles.photo}><HomePicture photo="workflowStart" original sizes="(max-width: 767px) 36vw, 215px" /></div>
              <div className={styles.coverText}><span>{brief.style === presentationStyles.educational ? labels.educationalDeck : labels.businessDeck}</span><strong>{brief.topic.trim() || labels.exampleTopic}</strong><i aria-hidden="true" /></div>
            </div>}
          </div>
          <div className={styles.previewFoot}><span>{labels.slideCount(brief.count)}</span>
            {(accountId || local) && <PresentationExample />}
          </div>
        </aside>}
      </div>}
  </section>;
}

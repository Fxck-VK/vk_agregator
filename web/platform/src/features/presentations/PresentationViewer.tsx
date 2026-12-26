"use client";

import { useEffect, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react";
import { AssetIcon } from "@/components/icons/AssetIcon";
import { LandingArrow } from "@/components/public/landing/LandingPrimitives";
import { StateNotice } from "@/components/ui/AsyncState/AsyncState";
import { Button } from "@/components/ui/Button/Button";
import { presentationDeckCopy } from "@/i18n/presentation-deck";
import { presentationHistoryCopy } from "@/i18n/presentation-studio";
import { defaultDeckAppearance, type DeckAppearance, withDeckTemplate } from "./deck-appearance";
import { emptyBrief, readDeck, type Brief, type DeckSlide } from "./deck-content";
import { downloadDeck } from "./deck-download";
import { readDeckJob } from "./deck-generation";
import { getDeckAppearance, getDeckDraft, readDeckBrief, saveDeckAppearance, type DeckRun } from "./deck-run";
import { TemplatePicker } from "./TemplatePicker";
import { DeckSlideView, slideNumber } from "./DeckSlideView";
import styles from "./PresentationViewer.module.css";

const copy = presentationDeckCopy.result;
const subscribe = () => () => {};

type Deck = { brief: Brief; slides: readonly DeckSlide[]; appearance: DeckAppearance };

export function PresentationViewer({ back, accountId, run, example }: {
  back: ReactNode;
  accountId?: string;
  run?: DeckRun;
  example?: Pick<Deck, "brief" | "slides">;
}) {
  const [current, setDeck] = useState<Deck | null>(null);
  const hydrated = useSyncExternalStore(subscribe, () => true, () => false);
  const deck = current ?? (example && {
    ...example, appearance: hydrated ? getDeckAppearance("preview", "example") ?? defaultDeckAppearance : defaultDeckAppearance,
  });
  const [failed, setFailed] = useState(false);
  const [revision, retry] = useState(0);
  const [index, setIndex] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [exportNotice, setExportNotice] = useState("");
  const conversation = run?.conversation;
  const job = run?.job;

  useEffect(() => {
    if (example || !accountId || !conversation || !job) return;
    const controller = new AbortController();
    readDeckJob({ conversation, job }, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      if (result.kind !== "ready") {
        setFailed(true);
        return;
      }
      const brief = readDeckBrief(result.prompt) ?? emptyBrief;
      setDeck({
        brief,
        slides: getDeckDraft(accountId, job) ?? readDeck(result.text, brief.count),
        appearance: getDeckAppearance(accountId, job) ?? defaultDeckAppearance,
      });
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [accountId, conversation, example, job, revision]);

  const slideCount = deck?.slides.length ?? 0;
  function move(offset: -1 | 1) {
    setIndex(current => Math.max(0, Math.min(slideCount - 1, current + offset)));
  }

  function navigate(event: KeyboardEvent<HTMLElement>) {
    if (!deck || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    move(event.key === "ArrowLeft" ? -1 : 1);
  }

  async function save() {
    if (!deck || exporting) return;
    setExporting(true);
    setExportNotice("");
    try {
      const hasCover = await downloadDeck(deck.slides, deck.brief.style, deck.appearance);
      setExportNotice(hasCover ? copy.exportReady : copy.exportReadyWithoutPhoto);
    } catch {
      setExportNotice(copy.exportFailed);
    } finally {
      setExporting(false);
    }
  }

  const unavailable = !example && (!accountId || !conversation || !job);
  return <section className={styles.viewer} aria-labelledby="presentation-view-title" onKeyDown={navigate}>
    <header className={styles.header}>
      {back}
      {deck && <TemplatePicker value={deck.appearance.template} topic={deck.brief.topic} onChange={template => {
        const appearance = withDeckTemplate(deck.appearance, template);
        const saved = example ? saveDeckAppearance("preview", "example", appearance)
          : accountId && job && saveDeckAppearance(accountId, job, appearance);
        setDeck({ ...deck, appearance });
        setExportNotice(saved ? "" : copy.appearanceDraftUnavailable);
      }} />}
      {deck && <Button variant="outline" className={styles.downloadButton} disabled={exporting} onClick={save}>
        <AssetIcon iconName="download" source="/assets/icons/ui/download-white.svg" />
        {exporting ? copy.exportPending : copy.downloadPowerPoint}
      </Button>}
    </header>
    <h1 className={styles.srOnly} id="presentation-view-title">{deck?.brief.topic || deck?.slides[0]?.title || copy.heading}</h1>
    {deck ? <>
      <DeckSlideView slide={deck.slides[index]} index={index} total={slideCount} heading="h2"
        style={deck.brief.style} appearance={deck.appearance} />
      {slideCount > 1 && <div className={styles.pager}>
        <Button variant="outline" className={styles.iconButton} aria-label={copy.previousSlide} disabled={index === 0} onClick={() => move(-1)}>
          <LandingArrow direction="left" />
        </Button>
        <span className={styles.position} aria-hidden="true">{slideNumber(index)} / {slideNumber(slideCount - 1)}</span>
        <span className={styles.srOnly} role="status">{copy.showPosition(index + 1, slideCount)}</span>
        <Button variant="outline" className={styles.iconButton} aria-label={copy.nextSlide} disabled={index === slideCount - 1} onClick={() => move(1)}>
          <LandingArrow />
        </Button>
      </div>}
      {exportNotice && <StateNotice inline kind={exportNotice === copy.exportFailed || exportNotice === copy.appearanceDraftUnavailable ? "error" : "success"}>{exportNotice}</StateNotice>}
    </> : failed || unavailable ? (
      <StateNotice kind="error" action={unavailable ? undefined : { label: presentationHistoryCopy.retry, onClick: () => {
        setFailed(false);
        retry(value => value + 1);
      } }}>{presentationHistoryCopy.presentationUnavailable}</StateNotice>
    ) : <StateNotice kind="loading">{presentationHistoryCopy.loadingPresentation}</StateNotice>}
  </section>;
}

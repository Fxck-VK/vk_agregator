"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button/Button";
import { CreditAmount } from "@/components/ui/CreditAmount/CreditAmount";
import { loadImageModelCatalog } from "@/features/models/image-model-catalog-cache";
import { storyCopy as copy } from "@/i18n/presentation-story";
import { browserSessionSnapshot } from "@/lib/web-api/browser-session-state";
import type { ImageModel } from "@/lib/web-api/contracts";
import type { DeckSlide } from "./deck-content";
import type { DeckAppearance } from "./deck-appearance";
import type { IllustrationSlot } from "./deck-generation";
import { activateArt, ArtFailure, needsActivation, planArt, readArt, type ArtPlan } from "./story-images";
import { byPresentationModel, PresentationImageModels } from "./PresentationImageModels";
import { StoryReview } from "./StoryReview";
import { sceneFrame } from "./story-scene";
import styles from "./PresentationViewer.module.css";

type Props = {
  slots: IllustrationSlot[];
  slides: readonly DeckSlide[];
  topic: string;
  currentSlide?: number;
  completed: number;
  pictures?: Readonly<Record<number, string>>;
  appearance: DeckAppearance;
  onPhoto: (index: number, photo: string) => void;
  onBusy: (busy: boolean) => void;
  refresh: () => void;
};

export function StoryArt({ slots, slides, topic, currentSlide, completed, pictures, appearance, onPhoto, onBusy, refresh }: Props) {
  const [models, setModels] = useState<ImageModel[]>();
  const [selection, select] = useState("");
  const [consent, setConsent] = useState<ArtPlan>();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [queued, setQueued] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const plans = useMemo(() => (models ?? []).flatMap(model => {
    const plan = planArt(model, slides, slots, topic, appearance, pictures);
    return plan ? [plan] : [];
  }).sort((a, b) => byPresentationModel(a, b) || a.cost - b.cost),
  [models, slides, slots, topic, appearance, pictures]);
  const chosen = plans.find(plan => plan.model.id === selection) ?? plans[0];

  useEffect(() => {
    const stop = new AbortController();
    controller.current = stop;
    const signal = AbortSignal.any([stop.signal, browserSessionSnapshot().signal]);
    async function restore() {
      const tasks = slots.flatMap((slot, index) => !needsActivation(slot) && slot.job ? [{ job: slot.job, index }] : []);
      if (tasks.length) {
        setBusy(true);
        onBusy(true);
        for (const { index, job } of tasks) {
          if (signal.aborted) return;
          try {
            const image = await readArt(job, sceneFrame(slides[index], index, slides.length, appearance), signal);
            if (!signal.aborted) onPhoto(index, image);
          } catch (reason) {
            if (!signal.aborted) setError(reason instanceof ArtFailure ? copy[reason.reason] : copy.unavailable);
          }
        }
        if (!signal.aborted) { setBusy(false); onBusy(false); }
      }
      if (!signal.aborted && slots.some(needsActivation)) {
        try {
          const catalog = await loadImageModelCatalog();
          if (!signal.aborted) setModels(catalog.items);
        } catch { if (!signal.aborted) setError(copy.unavailable); }
      }
    }
    void restore();
    return () => { stop.abort(); controller.current = null; };
  }, [appearance, onBusy, onPhoto, slides, slots]);

  const lock = useRef(false);
  async function run(plan: ArtPlan) {
    if (!controller.current || lock.current || busy) return;
    lock.current = true;
    const signal = AbortSignal.any([controller.current.signal, browserSessionSnapshot().signal]);
    setConsent(undefined);
    setQueued(false);
    setBusy(true);
    onBusy(true);
    let remaining = plan.cost;
    const pending: Array<Promise<void>> = [];
    const report = (reason: unknown) => {
      if (!signal.aborted) setError(reason instanceof ArtFailure ? copy[reason.reason] : copy.unavailable);
    };
    try {
      for (const request of plan.requests) {
        signal.throwIfAborted();
        const active = await activateArt(request, remaining, signal);
        remaining -= request.cost;
        // Admit one job at a time; let workers render accepted frames in parallel.
        pending.push(readArt(active, request.frame, signal).then(image => {
          if (!signal.aborted) onPhoto(request.index, image);
        }).catch(report));
      }
      if (!signal.aborted) setQueued(true);
    } catch (reason) {
      report(reason);
    } finally {
      await Promise.all(pending);
      lock.current = false;
      if (!signal.aborted) { setBusy(false); onBusy(false); }
    }
  }

  return <section className={styles.art} aria-label={copy.art}>
    <strong>{copy.art}</strong>
    {busy ? <span role="status">{copy.progress(completed, slides.length)} {queued && copy.background}</span>
      : error ? <><span role="alert">{error}</span><Button variant="outline" onClick={refresh}>{copy.restore}</Button></>
      : completed === slides.length ? <span role="status">{copy.complete}</span>
      : !slots.some(needsActivation) ? <span>{copy.empty}</span>
      : !models ? <span>{copy.loading}</span>
      : !chosen ? <><span>{copy.noModels}</span><Button variant="outline" onClick={refresh}>{copy.restore}</Button></>
      : <>
        <CreditAmount prefix={copy.total(chosen.requests.length)} value={chosen.cost} />
        <div className={styles.artActions}>
          <PresentationImageModels models={plans.map(plan => plan.model)} label={copy.model}
            selected={chosen.model.id} onChange={select} />
          <Button onClick={() => setConsent(chosen)}>{copy.start(chosen.requests.length)}</Button>
        </div>
        {consent && <StoryReview plan={consent} slides={slides} currentSlide={currentSlide} drafts={drafts}
          onEdit={(key, value) => setDrafts(current => ({ ...current, [key]: value }))}
          onClose={() => setConsent(undefined)}
          onRun={plan => void run(plan)} />}
      </>}
  </section>;
}
